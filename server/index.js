// Mod portal for Discord Server Builder.
// Holds the bot token so moderators can use the desktop app by signing in with Discord instead.
// Mods only get moderation actions, and only those their own Discord permissions allow.
// No dependencies beyond Node 20+. Start with: node server/index.js
const http = require('http');
const { DiscordRest, DiscordError } = require('../src/main/discord');
const { deleteMessagesFrom } = require('../src/main/cleanup');
const DeleteWindows = require('../src/shared/deletewindows');
const { fetchAllMembers, purgeMessages, setChannelLock, lockWithNotice } = require('../src/main/builder');
const { loadConfig } = require('./config');
const { createAuth } = require('./auth');
const { createGuard, auditReason } = require('./guard');
const { createInteractions, once } = require('./interactions');
const { createCases, caseFromCall, warnMember, avatarUrl, notifyUser, tellBanned, unbanMessage } = require('../src/main/cases');
const { createTickets, transcriptSignature, checkTranscriptSignature } = require('../src/main/tickets');
const { createVerify } = require('../src/main/autoroles');
const Always = require('../src/main/always');
const { createAlways } = require('./always');
const { createCards } = require('./cards');
const { createSysbot } = require('./sysbot');

const MAX_BODY = 64 * 1024;
const MAX_INTERACTION_BODY = 1024 * 1024;
const CLEAN_WAIT_MS = 20e3;

const httpError = (status, message) => Object.assign(new Error(message), { status });

// Discord turned down the portal's own bot token. Not the mod's fault, so it isn't passed on as a 401.
const BAD_BOT_TOKEN = "This mod portal's bot token doesn't work anymore (it was probably reset in the Discord Developer Portal). The server owner needs to copy the bot's current token into DISCORD_BOT_TOKEN on Render (portal → Environment) and wait for the deploy to finish.";

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(httpError(413, 'Request too large.'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw httpError(400, 'Invalid JSON.');
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function sendPage(res, status, title, message) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
    'Cache-Control': 'no-store',
  });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f0c22;color:#fbf9fc;font:16px/1.5 system-ui,'Segoe UI',sans-serif}
main{max-width:440px;margin:24px;padding:32px;border-radius:16px;background:#1c173d;border:1px solid rgba(203,196,215,.15);text-align:center}
h1{font-size:22px;margin:0 0 8px;background:linear-gradient(90deg,#0bbfbc,#7f8cf0,#fc354c);-webkit-background-clip:text;background-clip:text;color:transparent}
p{margin:0;color:#b8aecb}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></main></body></html>`);
}

// Small fixed-window limiter so one account or address can't hammer the bot.
function createLimiter(limit, windowMs) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
      return;
    }
    if (++entry.count > limit) throw httpError(429, 'Slow down — too many requests. Try again in a minute.');
  };
}

// A ticket transcript is an HTML file on a message in the ticket log channel. Shown here so the log's
// "View transcript" button opens it in a browser; the link's signature proves the bot made it.
// Transcripts can't run anything: no scripts are allowed on the page.
const TRANSCRIPT_CSP = "default-src 'none'; img-src data: https://cdn.discordapp.com https://media.discordapp.net; style-src 'unsafe-inline'";

// interactions is optional: without it the portal doesn't answer slash commands. always (24/7) is
// optional too: without it /always/* isn't there. So is sysbot (a Pixel's Sysbot stand-in): without it
// /sysbot isn't there. bots: more bots sharing the portal ([{ token, rest, interactions, always }]),
// each with its own slash commands and 24/7. Mods sign in through the first bot only.
function createPortal({ config, rest, auth, guard, interactions, always = null, sysbot = null, bots = [], fetchImpl = fetch, caseLog = createCases(rest, { botId: once(async () => (await rest.request('GET', '/users/@me')).id) }) }) {
  const limitUser = createLimiter(120, 60000);
  const limitIp = createLimiter(30, 60000);
  // Log in with Instagram: codes Instagram sent here, waiting for the app to collect them by state.
  const instagramCodes = new Map(); // state -> { code, error, at }
  const INSTAGRAM_CODE_MS = 10 * 60 * 1000;
  const fresh = (entry) => entry && Date.now() - entry.at < INSTAGRAM_CODE_MS;
  let botUser = null;
  const allBots = [{ token: config.botToken, rest, interactions, always }, ...bots];

  // Which bot an interaction is for. The body says (its application_id); that bot then checks
  // Discord's signature with its own key, so naming another bot gets an unsigned request nowhere.
  async function interactionsFor(body) {
    if (!bots.length) return interactions;
    let appId = '';
    try {
      appId = String(JSON.parse(body.toString('utf8')).application_id || '');
    } catch {
      return interactions; // not JSON: the first bot refuses it
    }
    for (const bot of bots) {
      if (bot.interactions && (await bot.interactions.applicationId().catch(() => null)) === appId) return bot.interactions;
    }
    return interactions;
  }

  // A member for a case: their name and avatar, or just the ID if Discord doesn't say.
  const caseMember = async (id) => {
    const u = await rest.request('GET', `/users/${id}`).catch(() => null);
    return { id, label: u ? u.global_name || u.username : id, avatar: u ? avatarUrl(u) : null, bot: !!u?.bot };
  };
  const snowflake = (value, what) => {
    if (!/^\d{15,21}$/.test(String(value))) throw httpError(400, `Invalid ${what}.`);
    return String(value);
  };

  // A ban, kick, timeout or unban a mod made in the app becomes a case, like the slash commands' ones
  // (and a ban is posted publicly when that's on). An unbanned user is told in a DM with the reason,
  // like /unban does.
  async function recordCall(user, call, reason) {
    const found = caseFromCall(call.method, call.path, call.body);
    if (!found) return;
    const actor = await guard.actorIn(found.guildId, user);
    const member = await caseMember(found.memberId);
    if (found.type === 'unban' && !member.bot) await notifyUser(rest, member.id, unbanMessage(actor.guild.name, reason));
    const done = await caseLog.record(actor.guild, actor.roles, {
      type: found.type,
      member,
      moderator: user,
      reason,
      duration: found.duration,
    });
    if (done.announceError) console.error('Posting a ban publicly failed:', done.announceError);
  }

  const sessionUser = (req) => {
    const header = req.headers.authorization || '';
    const user = auth.sessions.verify(header.startsWith('Bearer ') ? header.slice(7) : '');
    if (!user) throw httpError(401, 'Your sign-in expired. Sign in with Discord again.');
    limitUser(user.id);
    return user;
  };

  const channelGuild = async (channelId) => {
    if (!/^\d{15,21}$/.test(String(channelId))) throw httpError(400, 'Invalid channel.');
    const channel = await rest.request('GET', `/channels/${channelId}`);
    if (!channel.guild_id) throw httpError(400, 'That channel is not in a server.');
    return channel.guild_id;
  };

  const api = {
    'GET /api/me': async (req) => {
      const user = sessionUser(req);
      botUser ??= await rest.request('GET', '/users/@me');
      return { user, bot: { id: botUser.id, username: botUser.username, global_name: botUser.global_name || null, avatar: botUser.avatar } };
    },

    'POST /api/discord': async (req) => {
      const user = sessionUser(req);
      const request = await readJson(req);
      const call = await guard.authorize(user, request);
      if (call.special === 'guilds') return guard.modGuilds(user);
      const reason = typeof request.reason === 'string' ? request.reason.slice(0, 400) : '';
      // A ban from the app DMs them the reason first, like /ban. Bulk raid bans don't.
      const found = request.noCase ? null : caseFromCall(call.method, call.path, call.body);
      if (found?.type === 'ban') await tellBanned(rest, (await guard.actorIn(found.guildId, user)).guild, found.memberId, reason).catch(() => null);
      const result = await rest.request(call.method, call.path, { query: call.query, body: call.body, reason: call.reason });
      // Recorded in the background so the app isn't kept waiting; bulk raid actions opt out.
      if (!request.noCase) recordCall(user, call, reason).catch((err) => console.error('Recording a case failed:', err.message));
      return result;
    },

    'POST /api/cases': async (req) => {
      const user = sessionUser(req);
      const { guildId, userId } = await readJson(req);
      await guard.actorIn(snowflake(guildId, 'server'), user);
      return caseLog.list({ id: String(guildId) }, snowflake(userId, 'user'));
    },

    'POST /api/warn': async (req) => {
      const user = sessionUser(req);
      const { guildId, userId, reason } = await readJson(req);
      const actor = await guard.actorIn(snowflake(guildId, 'server'), user);
      const memberId = snowflake(userId, 'user');
      await guard.requireTarget(actor, memberId);
      const member = await rest.request('GET', `/guilds/${actor.guild.id}/members/${memberId}`).catch(() => null);
      if (!member) throw httpError(400, "They aren't in this server.");
      if (member.user.bot) throw httpError(400, "Bots can't be warned.");
      const text = String(reason || '').trim().slice(0, 400);
      if (!text) throw httpError(400, 'Give a reason for the warning.');
      return warnMember(rest, caseLog, {
        guild: actor.guild,
        roles: actor.roles,
        member: { id: memberId, label: member.nick || member.user.global_name || member.user.username },
        moderator: user,
        reason: text,
      });
    },

    'POST /api/members-all': async (req) => {
      const user = sessionUser(req);
      const { guildId, max } = await readJson(req);
      await guard.actorIn(String(guildId), user);
      return fetchAllMembers(rest, String(guildId), Math.min(Math.max(1, Number(max) || 10000), 10000));
    },

    'POST /api/purge': async (req) => {
      const user = sessionUser(req);
      const { channelId, count, reason } = await readJson(req);
      const actor = await guard.actorIn(await channelGuild(channelId), user);
      guard.requirePermission(actor, guard.P.MANAGE_MESSAGES);
      return purgeMessages(rest, String(channelId), Math.min(Math.max(1, Number(count) || 0), 1000), auditReason(reason, user));
    },

    // Deletes the messages of someone just kicked or banned, as far back as the mod picked. Answers when
    // it's done, or after 20 seconds that it's still going (it carries on either way).
    'POST /api/clean': async (req) => {
      const user = sessionUser(req);
      const { guildId, userId, window, kind, reason } = await readJson(req);
      const actor = await guard.actorIn(snowflake(guildId, 'server'), user);
      guard.requirePermission(actor, kind === 'ban' ? guard.P.BAN_MEMBERS : guard.P.KICK_MEMBERS);
      guard.requirePermission(actor, guard.P.MANAGE_MESSAGES);
      const targetId = snowflake(userId, 'user');
      await guard.requireTarget(actor, targetId);
      if (!DeleteWindows.isChoice(window) || !['kick', 'ban'].includes(kind)) throw httpError(400, 'Pick how many messages to delete from the list.');
      const span = DeleteWindows.botSpan(window, kind);
      if (!span) return { deleted: 0, skipped: 0, partial: false, error: null };
      const work = deleteMessagesFrom({ rest, guildId: actor.guild.id, userId: targetId, ...span, reason: auditReason(typeof reason === 'string' ? reason.slice(0, 400) : '', user) });
      let timer;
      const waited = new Promise((resolve) => {
        timer = setTimeout(resolve, CLEAN_WAIT_MS, { running: true });
      });
      return Promise.race([work, waited]).finally(() => clearTimeout(timer));
    },

    'POST /api/lock': async (req) => {
      const user = sessionUser(req);
      const { guildId, channelId, locked, reason, notice } = await readJson(req);
      const realGuild = await channelGuild(channelId);
      if (realGuild !== String(guildId)) throw httpError(400, 'That channel is not in this server.');
      const actor = await guard.actorIn(realGuild, user);
      guard.requirePermission(actor, guard.P.MANAGE_CHANNELS);
      // notice: tell members in the channel, with the reason (a single lock; not a server lockdown).
      if (notice) return (await lockWithNotice(rest, realGuild, String(channelId), !!locked, auditReason(reason, user), reason)).channel;
      return setChannelLock(rest, realGuild, String(channelId), !!locked, auditReason(reason, user));
    },
  };

  async function sendTranscript(res, channelId, messageId, signature) {
    if (!checkTranscriptSignature(config.sessionSecret, channelId, messageId, signature)) return sendPage(res, 403, 'This link is not valid', 'Open transcripts with the View transcript button in your ticket log channel.');
    try {
      // Read by whichever of the portal's bots made it (the one that can see its log channel).
      let message = null;
      let failed = null;
      for (const bot of allBots) {
        try {
          message = await bot.rest.request('GET', `/channels/${channelId}/messages/${messageId}`);
          break;
        } catch (err) {
          failed = err;
        }
      }
      if (!message) throw failed;
      const file = (message.attachments || []).find((a) => /\.html$/i.test(a.filename || ''));
      if (!file) return sendPage(res, 404, 'Transcript not found', 'That log message has no transcript attached.');
      const page = await fetchImpl(file.url);
      if (!page.ok) throw new Error(`Discord's file server returned HTTP ${page.status}.`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': TRANSCRIPT_CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, max-age=300' });
      return res.end(Buffer.from(await page.arrayBuffer()));
    } catch (err) {
      if (err.code === 10008 || err.code === 10003 || err.status === 404) return sendPage(res, 404, 'Transcript deleted', 'This transcript was deleted from the ticket log channel.');
      if (err.code === 50001 || err.code === 50013) return sendPage(res, 403, "Can't read the transcript", "The bot can't see the ticket log channel any more.");
      console.error('GET /transcripts:', err);
      return sendPage(res, 502, 'Transcript unavailable', "Discord didn't hand over the transcript just now. Try again in a minute.");
    }
  }

  async function handle(req, res) {
    const url = new URL(req.url, config.publicUrl);
    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;

    const transcript = req.method === 'GET' && url.pathname.match(/^\/transcripts\/(\d{15,21})\/(\d{15,21})$/);
    if (transcript) {
      try {
        limitIp(`transcript:${ip}`);
      } catch (err) {
        return sendPage(res, 429, 'Slow down', err.message);
      }
      return sendTranscript(res, transcript[1], transcript[2], url.searchParams.get('sig'));
    }

    // always: the app checks this before turning 24/7 on, to know the portal is new enough.
    if (req.method === 'GET' && url.pathname === '/health') return sendJson(res, 200, { ok: true, always: always ? Always.VERSION : 0, bots: allBots.length, instagramLogin: 1 });

    // 24/7: the app asks how it's going, or to read the settings again after saving them. Only
    // requests signed with one of this portal's bot tokens are answered, by that bot's 24/7.
    if (req.method === 'POST' && (url.pathname === '/always/status' || url.pathname === '/always/reload') && always) {
      try {
        limitIp(`always:${ip}`);
        const raw = (await readBody(req)).toString('utf8');
        const bot = allBots.find((b) => b.always && Always.checkSigned(b.token, raw, req.headers));
        if (!bot) return sendJson(res, 401, { error: "That request wasn't signed with one of this portal's bot tokens." });
        let body = {};
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch {
          throw httpError(400, 'Invalid JSON.');
        }
        if (url.pathname === '/always/reload') {
          const ids = Array.isArray(body.guildIds) ? body.guildIds.map(String).filter((id) => /^\d{15,21}$/.test(id)) : null;
          await bot.always.reload(ids?.length ? ids : null);
          // Saved now, so the app reads the latest XP when it takes 24/7 back.
          await bot.always.flush?.();
        }
        return sendJson(res, 200, bot.always.status());
      } catch (err) {
        if (err.status !== 429) console.error(`POST ${url.pathname}:`, err);
        return sendJson(res, err.status || 500, { error: err.message || 'Something went wrong.' });
      }
    }

    // Pixel's Sysbot: its check-ins, signed with its own bot token (server/sysbot.js).
    if (req.method === 'POST' && url.pathname === '/sysbot' && sysbot) {
      try {
        limitIp(`sysbot:${ip}`);
        const result = await sysbot.receive(await readBody(req, sysbot.MAX_BODY), req.headers);
        return sendJson(res, result.status, result.body);
      } catch (err) {
        if (err.status !== 429) console.error('POST /sysbot:', err);
        return sendJson(res, err.status || 500, { error: err.message || 'Something went wrong.' });
      }
    }
    if (req.method === 'GET' && url.pathname === '/') {
      return sendPage(res, 200, 'Mod portal is running', 'Moderators: open Discord Server Builder, choose "Sign in with Discord" and paste this page\'s address.');
    }

    if (req.method === 'GET' && url.pathname === '/auth/login') {
      try {
        limitIp(ip);
        const target = auth.loginUrl(url.searchParams.get('id'), url.searchParams.get('challenge'));
        res.writeHead(302, { Location: target, 'Cache-Control': 'no-store' });
        return res.end();
      } catch (err) {
        return sendPage(res, err.status || 400, 'Sign-in failed', err.message);
      }
    }

    if (req.method === 'GET' && url.pathname === '/auth/callback') {
      if (url.searchParams.get('error')) return sendPage(res, 200, 'Sign-in cancelled', 'You can close this tab and try again from the app.');
      try {
        const user = await auth.handleCallback(url.searchParams.get('code'), url.searchParams.get('state'));
        return sendPage(res, 200, `Signed in as ${user.global_name || user.username}`, 'You can close this tab and go back to Discord Server Builder.');
      } catch (err) {
        return sendPage(res, err.status || 500, 'Sign-in failed', err.message);
      }
    }

    // Log in with Instagram (Social alerts in the app): Instagram sends the owner here with a code,
    // which waits until the app collects it with the same state. The code is no use without the app's
    // Instagram secret, which never comes here.
    if (req.method === 'GET' && url.pathname === '/instagram/callback') {
      const state = url.searchParams.get('state') || '';
      if (!/^[\w-]{20,100}$/.test(state)) return sendPage(res, 400, 'Instagram login failed', 'This link is missing its sign-in details. Start again from the app.');
      for (const [key, entry] of instagramCodes) if (!fresh(entry)) instagramCodes.delete(key);
      if (instagramCodes.size > 500) return sendPage(res, 429, 'Instagram login failed', 'Too many logins are waiting. Try again in a few minutes.');
      const error = url.searchParams.get('error');
      if (error) {
        instagramCodes.set(state, { error: url.searchParams.get('error_reason') === 'user_denied' ? 'The login was cancelled in Instagram.' : `Instagram said: ${url.searchParams.get('error_description') || error}`, at: Date.now() });
        return sendPage(res, 200, 'Instagram login cancelled', 'You can close this tab and try again from the app.');
      }
      const code = (url.searchParams.get('code') || '').replace(/#_?$/, '');
      if (!/^[\w.-]{20,1000}$/.test(code)) return sendPage(res, 400, 'Instagram login failed', "Instagram didn't send a login code. Try again from the app.");
      instagramCodes.set(state, { code, at: Date.now() });
      return sendPage(res, 200, 'Instagram is connected', 'You can close this tab and go back to Discord Server Builder: it finishes connecting your account by itself.');
    }

    if (req.method === 'POST' && url.pathname === '/instagram/poll') {
      try {
        limitIp(`igpoll:${ip}`);
        const { state } = await readJson(req);
        const entry = instagramCodes.get(String(state || ''));
        if (!fresh(entry)) return sendJson(res, 200, { waiting: true });
        instagramCodes.delete(String(state));
        return sendJson(res, 200, entry.error ? { error: entry.error } : { code: entry.code });
      } catch (err) {
        return sendJson(res, err.status || 500, { error: err.message });
      }
    }

    if (req.method === 'POST' && url.pathname === '/auth/poll') {
      try {
        limitIp(`poll:${ip}`);
        const { id, verifier } = await readJson(req);
        return sendJson(res, 200, auth.poll(id, verifier));
      } catch (err) {
        return sendJson(res, err.status || 500, { error: err.message });
      }
    }

    // Slash commands, sent by Discord once the bot's Interactions Endpoint URL points here.
    if (req.method === 'POST' && url.pathname === '/interactions' && interactions) {
      try {
        const body = await readBody(req, MAX_INTERACTION_BODY);
        const result = await (await interactionsFor(body)).receive(body, req.headers);
        sendJson(res, result.status, result.body);
        if (result.after) await result.after();
      } catch (err) {
        console.error('POST /interactions:', err);
        if (!res.headersSent) sendJson(res, err.status || 500, { error: 'Something went wrong.' });
      }
      return;
    }

    const route = api[`${req.method} ${url.pathname}`];
    if (!route) return sendJson(res, 404, { error: 'Not found.' });
    try {
      return sendJson(res, 200, await route(req));
    } catch (err) {
      if (err instanceof DiscordError && err.status === 401) {
        console.error(`${req.method} ${url.pathname}: Discord rejected DISCORD_BOT_TOKEN (401). Update it in the Render environment.`);
        return sendJson(res, 503, { error: BAD_BOT_TOKEN, code: 'bot-token' });
      }
      // Discord's own errors carry a status and code; pass them through so the app can explain them.
      const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
      if (status >= 500) console.error(`${req.method} ${url.pathname}:`, err);
      return sendJson(res, status, { error: err.message || 'Something went wrong.', code: err.code ?? null });
    }
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error(err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Something went wrong.' });
    });
  });
}

// One bot's part of the portal: its REST client, mod checks, case log, tickets, 24/7 and slash commands.
function startBot(token, config) {
  const rest = new DiscordRest(token);
  const guard = createGuard(rest);
  const botId = once(async () => (await rest.request('GET', '/users/@me')).id);
  const caseLog = createCases(rest, { botId });
  const tickets = createTickets({ rest, botId, transcriptLink: (channelId, messageId) => `${config.publicUrl}/transcripts/${channelId}/${messageId}?sig=${transcriptSignature(config.sessionSecret, channelId, messageId)}` });
  // 24/7: reads its settings when started, and runs if the owner turned it on in the app.
  let always = null;
  const cards = createCards({ fileData: (name) => always.fileData(name) });
  always = createAlways({ rest, token, publicUrl: config.publicUrl, cards });
  const interactions = createInteractions({ rest, guard, caseLog, tickets, always, verify: createVerify({ rest }) });
  return { token, rest, guard, caseLog, always, interactions };
}

if (require.main === module) {
  const config = loadConfig();
  const first = startBot(config.botToken, config);
  const more = config.extraBotTokens.map((token) => startBot(token, config));
  // Pixel's Sysbot (optional): answers for its bot while that bot's PC is off.
  const sysbotToken = process.env.SYSBOT_BOT_TOKEN?.trim().replace(/^Bot\s+/i, '');
  const sysbot = sysbotToken ? createSysbot({ token: sysbotToken, publicUrl: config.publicUrl }) : null;
  const server = createPortal({ config, rest: first.rest, auth: createAuth(config), guard: first.guard, caseLog: first.caseLog, always: first.always, interactions: first.interactions, bots: more, sysbot });
  server.listen(config.port, () => {
    console.log(`Mod portal listening on port ${config.port} (${config.publicUrl})${more.length ? `, running ${more.length + 1} bots` : ''}`);
    [first, ...more].forEach((bot, i) => bot.always.start().catch((err) => console.error(`24/7${i ? ` (bot ${i + 1})` : ''}: reading the settings failed:`, err.message)));
    sysbot?.start();
  });
  // Render stops the portal on a deploy or when it sleeps: save what 24/7 did first.
  process.on('SIGTERM', () => {
    sysbot?.close();
    Promise.all([first, ...more].map((bot) => bot.always.close().catch(() => {}))).finally(() => process.exit(0));
  });
}

module.exports = { createPortal };
