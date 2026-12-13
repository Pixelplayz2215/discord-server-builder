// Minimal Discord REST client (API v10) with per-route rate-limit handling.
const API = 'https://discord.com/api/v10';
const USER_AGENT = 'DiscordBot (https://pixelplayz.org, 1.0.0) DiscordServerBuilder';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FRIENDLY = {
  10003: 'Unknown channel.',
  10004: 'Unknown server.',
  10007: 'Unknown member — they may have left the server.',
  10011: 'Unknown role.',
  10013: 'Unknown user.',
  10026: 'That user is not banned.',
  30005: 'This server has hit the maximum number of roles (250).',
  30013: 'This server has hit the maximum number of channels (500).',
  50001: 'Missing Access — the bot cannot see this.',
  50013: 'Missing Permissions — give the bot Administrator or move its role higher.',
  50024: 'Cannot do that on this channel type.',
  50034: 'Messages older than 14 days cannot be bulk deleted.',
  50074: 'Discord will not delete a channel required for Community servers (rules / updates).',
};

function flattenErrors(obj, prefix = '') {
  const out = [];
  for (const [key, value] of Object.entries(obj || {})) {
    if (key === '_errors') out.push(`${prefix || 'body'}: ${value.map((e) => e.message).join(', ')}`);
    else if (value && typeof value === 'object') out.push(...flattenErrors(value, prefix ? `${prefix}.${key}` : key));
  }
  return out;
}

class DiscordError extends Error {
  constructor(status, body) {
    let message;
    if (status === 401) message = 'Invalid bot token (401 Unauthorized).';
    else message = FRIENDLY[body?.code] || body?.message || `Discord returned HTTP ${status}.`;
    if (body?.code === 50035 && body.errors) message = `Invalid request — ${flattenErrors(body.errors).join('; ')}`;
    super(message);
    this.status = status;
    this.code = body?.code ?? 0;
  }
}

// Discord (through Cloudflare) blocks a whole internet address for a while when too many requests
// from it are refused. On shared hosts like Render's free plan, other apps on the same address can
// cause it. Retrying only makes it last longer, so every client in this process (all bots share
// the address) stops asking until it lifts.
const BLOCKED_MESSAGE =
  "Discord is blocking requests from this internet address for a while, because too many requests from it were refused. On Render's free plan this is usually caused by other apps sharing the portal's address. It clears by itself, usually within an hour, and things start again on their own.";
const BLOCK_DEFAULT_MS = 15 * 60e3;
let blockedUntil = 0;

// A 429 that isn't one of Discord's own rate limits (those always say their scope and come as
// JSON) means the address is blocked.
function isAddressBlock(res, data) {
  if (/being blocked/i.test(data?.message || '')) return true;
  return !res.headers.get('x-ratelimit-scope') && (data === null || typeof data.retry_after !== 'number');
}

function blockedError() {
  const err = new DiscordError(429, { message: BLOCKED_MESSAGE });
  err.blocked = true;
  err.until = blockedUntil;
  return err;
}

class DiscordRest {
  constructor(token) {
    this.token = token;
    this.buckets = new Map();
    this.globalUntil = 0;
  }

  // Rate limits are scoped per route + major parameter, so keep the first ID and collapse the rest.
  routeKey(method, path) {
    let seenMajor = false;
    const route = path.split('?')[0].replace(/\d{15,21}/g, (id) => {
      if (seenMajor) return ':id';
      seenMajor = true;
      return id;
    });
    return `${method} ${route}`;
  }

  // files: [{ name, data: Buffer, type }] sends the body as a multipart form with those files
  // attached (as attachments 0, 1, …), e.g. an image for a message.
  async request(method, path, { body, reason, query, files } = {}) {
    const key = this.routeKey(method, path);
    let url = API + path;
    if (query) {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) params.set(k, String(v));
      const qs = params.toString();
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }

    for (let attempt = 0; attempt < 6; attempt++) {
      if (Date.now() < blockedUntil) throw blockedError();
      const wait = Math.max(this.globalUntil, this.buckets.get(key) || 0) - Date.now();
      if (wait > 0) await sleep(wait);

      const headers = { Authorization: `Bot ${this.token}`, 'User-Agent': USER_AGENT };
      let payload;
      if (files?.length) {
        // fetch sets the multipart Content-Type (with its boundary) itself.
        payload = new FormData();
        payload.append('payload_json', JSON.stringify({ ...body, attachments: files.map((f, id) => ({ id, filename: f.name })) }));
        files.forEach((f, i) => payload.append(`files[${i}]`, new Blob([f.data], { type: f.type || 'application/octet-stream' }), f.name));
      } else if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
      }
      if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(reason.slice(0, 512));

      let res;
      try {
        res = await fetch(url, { method, headers, body: payload });
      } catch (err) {
        if (attempt < 2) {
          await sleep(1000);
          continue;
        }
        throw new Error(`Network error — ${err.cause?.code || err.message}`);
      }

      const remaining = res.headers.get('x-ratelimit-remaining');
      const resetAfter = parseFloat(res.headers.get('x-ratelimit-reset-after'));
      if (remaining === '0' && resetAfter) this.buckets.set(key, Date.now() + resetAfter * 1000);

      if (res.status === 429) {
        const text = await res.text().catch(() => '');
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = null; // Cloudflare's own page, not Discord's JSON
        }
        if (isAddressBlock(res, data)) {
          noteBlock(res.headers.get('retry-after'));
          throw blockedError();
        }
        const ms = (data.retry_after ?? 1) * 1000 + 50;
        if (data.global) this.globalUntil = Date.now() + ms;
        else this.buckets.set(key, Date.now() + ms);
        continue;
      }
      if (res.status >= 500 && attempt < 2) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      if (res.status === 204) return null;

      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { message: text.slice(0, 200) };
      }
      if (!res.ok) throw new DiscordError(res.status, data);
      return data;
    }
    throw new Error('Rate limited repeatedly by Discord — wait a moment and try again.');
  }
}

// Discord blocked this address: everything that talks to Discord (requests and the gateway) waits.
// retryAfter is the Retry-After header in seconds, if there was one.
function noteBlock(retryAfter) {
  const after = parseFloat(retryAfter);
  const ms = after > 0 ? Math.min(Math.max(after * 1000, 60e3), 3600e3) : BLOCK_DEFAULT_MS;
  blockedUntil = Math.max(blockedUntil, Date.now() + ms);
  console.warn(`Discord is blocking this address (HTTP 429 without rate-limit headers). Pausing Discord requests for ${Math.round(ms / 60e3)} min.`);
  return ms;
}

// How long until a block lifts (0 when there's none).
const blockedFor = () => Math.max(0, blockedUntil - Date.now());

// For tests: forget a block, as if it had lifted.
const resetBlock = () => {
  blockedUntil = 0;
};

module.exports = { DiscordRest, DiscordError, sleep, noteBlock, blockedFor, resetBlock, BLOCKED_MESSAGE };
