// Keeps a bot "online" in Discord with an optional custom status, and (when server logs are on)
// receives the server events those logs need. Without logs no intents are requested.
const WebSocket = require('ws');
const { noteBlock, blockedFor } = require('./discord');

// Reconnecting waits longer after each failed try (5 s, 10 s, 20 s… up to 5 minutes), so a
// connection that keeps failing doesn't knock on Discord's door every few seconds.
const RETRY_FIRST_MS = 5000;
const RETRY_MAX_MS = 5 * 60e3;
// A connection that hasn't opened, or hasn't been let in (READY), by then is given up and tried again.
const OPEN_TIMEOUT_MS = 15e3;
const READY_TIMEOUT_MS = 60e3;

// Intents Discord only allows when they're switched on in the Developer Portal.
const PRIVILEGED = (1 << 1) | (1 << 8) | (1 << 15);

const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';
const FATAL_CODES = {
  4004: 'Authentication failed — the token was rejected.',
  4010: 'Invalid shard.',
  4011: 'Sharding required — this bot is in too many servers for a single connection.',
  4012: 'Invalid gateway API version.',
  4013: 'Invalid intents.',
  4014: 'Disallowed intents.',
};

class PresenceConnection {
  // onEvent(type, data) receives every dispatched gateway event.
  constructor(token, onState, onEvent = null) {
    this.token = token;
    this.onState = onState;
    this.onEvent = onEvent;
    this.intents = 0;
    this.enabled = false;
    this.ws = null;
    this.heartbeat = null;
    this.retryTimer = null;
    this.seq = null;
    this.acked = true;
    this.ready = false;
    this.failures = 0; // tries since the last READY
    this.url = GATEWAY_URL; // tests point it elsewhere
    this.presence = { status: 'online', text: '' };
  }

  // Tries again later: once a block on this address lifts, or after a wait that grows each time.
  retryLater(why = '') {
    const blocked = blockedFor();
    const ms = blocked > 0 ? blocked + Math.random() * 30e3 : Math.min(RETRY_FIRST_MS * 2 ** this.failures, RETRY_MAX_MS);
    this.failures++;
    const wait = ms >= 60e3 ? `${Math.round(ms / 60e3)} min` : `${Math.round(ms / 1000)} s`;
    const detail = blocked > 0 ? `Discord is blocking this internet address for a while. Trying again in ${wait}.` : `${why ? `${why} ` : ''}Reconnecting in ${wait}…`;
    console.warn(`Gateway: ${detail}`);
    this.onState('connecting', detail);
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), ms);
    this.retryTimer.unref?.();
  }

  start(presence) {
    this.presence = { ...this.presence, ...presence };
    // Already connected, connecting or waiting to try again: leave it be (restarting a connection
    // that's still starting up could keep it from ever getting in).
    if (this.enabled && (this.ready || this.ws || this.retryTimer)) {
      if (this.ready) this.sendPresence();
      return;
    }
    this.enabled = true;
    this.connect();
  }

  stop() {
    this.enabled = false;
    this.teardown();
    this.onState('offline');
  }

  update(presence) {
    this.presence = { ...this.presence, ...presence };
    if (this.ready) this.sendPresence();
  }

  // Changing intents needs a fresh connection.
  setIntents(intents) {
    if (intents === this.intents) return;
    this.intents = intents;
    if (this.enabled) this.connect();
  }

  presencePayload() {
    const { status, text } = this.presence;
    return {
      since: null,
      afk: false,
      status: status || 'online',
      activities: text ? [{ name: 'Custom Status', type: 4, state: text.slice(0, 128) }] : [],
    };
  }

  sendPresence() {
    this.send({ op: 3, d: this.presencePayload() });
  }

  send(payload) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  connect() {
    this.teardown();
    if (blockedFor() > 0) return this.retryLater();
    this.onState('connecting');
    const ws = new WebSocket(this.url, { handshakeTimeout: OPEN_TIMEOUT_MS });
    this.ws = ws;
    let why = "Discord's connection closed.";
    this.readyTimer = setTimeout(() => {
      why = "Discord didn't let the bot in within a minute.";
      ws.terminate();
    }, READY_TIMEOUT_MS);
    this.readyTimer.unref?.();
    // Refused before it opened. A 429 here is Discord (Cloudflare) blocking this address.
    ws.on('unexpected-response', (req, res) => {
      if (res.statusCode === 429) noteBlock(res.headers['retry-after']);
      why = `Discord refused the connection (HTTP ${res.statusCode}).`;
      res.resume?.();
      ws.terminate();
    });
    ws.on('message', (raw) => {
      try {
        this.handle(JSON.parse(raw.toString()));
      } catch {
        // ignore malformed frames
      }
    });
    ws.on('error', () => {});
    ws.on('close', (code, reason) => {
      if (this.ws !== ws) return;
      if (code !== 1006 || why === "Discord's connection closed.") why = `${why.replace(/\.$/, '')} (code ${code}${reason?.length ? `: ${reason}` : ''}).`;
      this.teardown();
      // A privileged intent was switched off in the Developer Portal: keep going without them.
      if (code === 4014 && this.intents & PRIVILEGED) {
        this.intents &= ~PRIVILEGED;
        this.onState('connecting', 'Server Members or Message Content Intent is off; reconnecting without it.');
        this.connect();
        return;
      }
      if (FATAL_CODES[code]) {
        this.enabled = false;
        this.onState('error', FATAL_CODES[code]);
        return;
      }
      if (this.enabled) this.retryLater(why);
    });
  }

  handle(packet) {
    if (packet.s != null) this.seq = packet.s;
    switch (packet.op) {
      case 10: {
        const interval = packet.d.heartbeat_interval;
        this.acked = true;
        setTimeout(() => this.beat(), Math.random() * interval);
        this.heartbeat = setInterval(() => this.beat(), interval);
        this.send({
          op: 2,
          d: {
            token: this.token,
            intents: this.intents,
            properties: { os: 'windows', browser: 'DiscordServerBuilder', device: 'DiscordServerBuilder' },
            presence: this.presencePayload(),
          },
        });
        break;
      }
      case 11:
        this.acked = true;
        break;
      case 1:
        this.beat(true);
        break;
      case 7: // server asked us to reconnect
      case 9: // invalid session
        this.ws?.close(4000);
        break;
      case 0:
        if (packet.t === 'READY') {
          this.ready = true;
          this.failures = 0;
          clearTimeout(this.readyTimer);
          console.log('Gateway: connected.');
          this.onState('online');
        }
        if (this.onEvent) {
          try {
            this.onEvent(packet.t, packet.d);
          } catch {
            // a logging problem must never drop the connection
          }
        }
        break;
      default:
        break;
    }
  }

  beat(force = false) {
    if (!force && !this.acked) {
      this.ws?.close(4000); // zombie connection, reconnect
      return;
    }
    this.acked = false;
    this.send({ op: 1, d: this.seq });
  }

  teardown() {
    clearInterval(this.heartbeat);
    clearTimeout(this.retryTimer);
    clearTimeout(this.readyTimer);
    this.heartbeat = null;
    this.retryTimer = null;
    this.readyTimer = null;
    this.ready = false;
    this.seq = null;
    const ws = this.ws;
    this.ws = null;
    if (ws && ws.readyState <= WebSocket.OPEN) {
      try {
        ws.close(1000);
      } catch {
        ws.terminate();
      }
    }
  }
}

module.exports = { PresenceConnection, PRIVILEGED };
