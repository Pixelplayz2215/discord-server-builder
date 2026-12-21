// Answers the slash commands (src/main/commands.js) for a bot whose Interactions Endpoint URL
// points at this portal's /interactions. Discord signs every request; unsigned ones are refused.
// Each mod command goes through the same checks as the app (guard.js): the mod's own Discord
// permissions, and only members ranked below them. Member actions are recorded in #mod-cases.
// /poll is for anyone who can post polls in the channel. /announce and /giveaway are for members
// with Manage Messages there, and /reactionroles for members with Manage Roles (only roles below
// their own). Giveaways and reaction roles made with a command are handed to 24/7 (server/always.js),
// which draws them or hands out the roles and tells the app. Ticket buttons go to
// src/main/tickets.js and Verify buttons to src/main/autoroles.js.
const crypto = require('crypto');
const { purgeMessages, lockWithNotice } = require('../src/main/builder');
const { deleteMessagesFrom, cleanupText } = require('../src/main/cleanup');
const DeleteWindows = require('../src/shared/deletewindows');
const { DURATIONS, SLOWMODES, MAX_ROLE_PAIRS, labelFor, REPLY_TRANSLATED, MESSAGE_COMMAND } = require('../src/main/commands');
const Translate = require('../src/main/translate');
const { auditReason, P } = require('./guard');
const Levels = require('../src/main/levels');
const { createCases, notifyUser, banMessage, unbanMessage, UNBAN_UNTOLD, warnMember, TYPES, escapeMarkdown, avatarUrl } = require('../src/main/cases');
const { normalizePoll, pollMessage, parseEmojiInput, emojiChoices, MAX_OPTIONS } = require('../src/main/polls');
const { emojiPath, normalizePanel, panelMessage } = require('../src/main/reactionroles');
const announce = require('../src/main/announce');
const giveaways = require('../src/main/giveaways');

const INTERACTION = { PING: 1, COMMAND: 2, COMPONENT: 3, AUTOCOMPLETE: 4, MODAL: 5 };
const RESPONSE = { PONG: 1, MESSAGE: 4, DEFERRED: 5, CHOICES: 8, MODAL: 9 };
const EPHEMERAL = 1 << 6;
const THREAD_TYPES = new Set([10, 11, 12]);
const MAX_CLOCK_SKEW_S = 300;
const SHOWN_CASES = 15;
const REPLY_LIFE_MS = 14.5 * 60e3;
const DMS_CLOSED = "Their DMs are closed, so they weren't told.";
const EMOJI_CACHE_MS = 60000;
// Channel permissions /poll, /announce, /giveaway and /reactionroles read from the interaction itself
// (the member's and the bot's).
const CAN = { ADD_REACTIONS: 1n << 6n, VIEW_CHANNEL: 1n << 10n, SEND_MESSAGES: 1n << 11n, MANAGE_MESSAGES: 1n << 13n, EMBED_LINKS: 1n << 14n, READ_HISTORY: 1n << 16n, MENTION_EVERYONE: 1n << 17n, MANAGE_ROLES: 1n << 28n, SEND_IN_THREADS: 1n << 38n, SEND_POLLS: 1n << 49n };
// The commands whose emoji boxes suggest emojis as you type, and which boxes.
const EMOJI_BOXES = { poll: /^emoji\d$/, giveaway: /^emoji$/, reactionroles: /^emoji\d$/ };

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const num = (n) => Number(n || 0).toLocaleString('en-US');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const lines = (...parts) => parts.filter(Boolean).join(' ');

function publicKey(hex) {
  return crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(hex, 'hex').toString('base64url') }, format: 'jwk' });
}

// Discord signs timestamp + body with the application's Ed25519 key.
function verifySignature(key, signature, timestamp, body, now = Date.now()) {
  if (!/^[0-9a-f]{128}$/i.test(String(signature || '')) || !/^\d{1,12}$/.test(String(timestamp || ''))) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_CLOCK_SKEW_S) return false;
  try {
    return crypto.verify(null, Buffer.concat([Buffer.from(timestamp, 'utf8'), body]), key, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

// Caches a lookup, but tries again next time if it failed.
const once = (fn) => {
  let promise = null;
  return () =>
    (promise ??= fn().catch((err) => {
      promise = null;
      throw err;
    }));
};

const reply = (content) => ({ status: 200, body: { type: RESPONSE.MESSAGE, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } } });

// caseLog: the portal's shared case log (one is made if it isn't passed). tickets and verify answer
// ticket buttons and forms and Verify buttons, when given. always: 24/7, which keeps giveaways and
// reaction roles made with commands; without it those two commands say to turn 24/7 on.
function createInteractions({ rest, guard, tickets = null, verify = null, always = null, fetchImpl = fetch, caseLog = createCases(rest, { botId: once(async () => (await rest.request('GET', '/users/@me')).id) }) }) {
  const application = once(async () => {
    const app = await rest.request('GET', '/applications/@me');
    return { id: app.id, key: publicKey(app.verify_key) };
  });
  const botUserId = once(async () => (await rest.request('GET', '/users/@me')).id);

  function contextFor(interaction) {
    const u = interaction.member.user;
    return {
      command: interaction.data.name,
      guildId: interaction.guild_id,
      channelId: interaction.channel_id,
      channelType: interaction.channel?.type,
      channelName: interaction.channel?.name || '',
      user: { id: u.id, username: u.username, global_name: u.global_name || null },
      memberRoles: interaction.member.roles || [],
      shownAs: { name: interaction.member.nick || u.global_name || u.username, icon: avatarUrl(u, 64) },
      // The member's and the bot's permissions in this channel, as Discord worked them out.
      permissions: BigInt(interaction.member.permissions || 0),
      appPermissions: BigInt(interaction.app_permissions || 0),
      options: Object.fromEntries((interaction.data.options || []).map((o) => [o.name, o.value])),
      resolved: interaction.data.resolved || {},
    };
  }

  // A server's own emojis, for /poll, kept for a minute.
  const emojiCache = new Map();
  async function serverEmojis(guildId) {
    const hit = emojiCache.get(guildId);
    if (hit && hit.expires > Date.now()) return hit.list;
    const list = await rest.request('GET', `/guilds/${guildId}/emojis`);
    emojiCache.set(guildId, { list, expires: Date.now() + EMOJI_CACHE_MS });
    return list;
  }

  const audit = (ctx) => auditReason(ctx.options.reason, ctx.user, `/${ctx.command}`);
  const reasonLine = (ctx) => (ctx.options.reason ? `\n**Reason:** ${ctx.options.reason}` : '');

  async function actorFor(ctx, need) {
    const actor = await guard.actorIn(ctx.guildId, ctx.user);
    guard.requirePermission(actor, need);
    return actor;
  }

  // The user chosen in a user option, and whether they are in this server.
  function picked(ctx, name = 'member') {
    const id = String(ctx.options[name] || '');
    if (!/^\d{15,21}$/.test(id)) throw fail('Pick a member.');
    const u = ctx.resolved.users?.[id];
    return { id, label: u ? u.global_name || u.username : id, avatar: u ? avatarUrl(u) : null, bot: !!u?.bot, inServer: !!ctx.resolved.members?.[id] };
  }

  async function memberTarget(ctx, need) {
    const actor = await actorFor(ctx, need);
    const target = picked(ctx);
    if (!target.inServer) throw fail(`<@${target.id}> isn't in this server.`);
    await guard.requireTarget(actor, target.id);
    return { actor, target };
  }

  const notify = (userId, content) => notifyUser(rest, userId, content);

  // Records a case after an action that already happened, so a logging problem is reported, not thrown.
  // With public bans on, a ban is also posted for everyone.
  async function logCase(actor, ctx, entry) {
    try {
      const { number, announced, announceError } = await caseLog.record(actor.guild, actor.roles, { moderator: ctx.user, reason: ctx.options.reason, ...entry });
      return lines(`Recorded as case ${number}.`, announced ? `Posted publicly in <#${announced}>.` : null, announceError ? `It couldn't be posted publicly: ${announceError}` : null);
    } catch (err) {
      return `It couldn't be recorded in #mod-cases: ${err.message}`;
    }
  }

  // How far back /kick and /ban should delete messages. Discord lets anyone who can ban delete 7 days
  // with it; more than that, or anything with a kick, takes Manage Messages, as it would by hand.
  function deleteWindow(ctx, actor, kind) {
    const window = Number(ctx.options.delete_messages || 0);
    if (!DeleteWindows.isChoice(window)) throw fail('Pick how many messages to delete from the list.');
    if (DeleteWindows.botSpan(window, kind)) guard.requirePermission(actor, P.MANAGE_MESSAGES);
    return window;
  }

  // The reply to a kick or ban. When the bot has messages to delete itself, that comes after this
  // reply (it can take minutes) and the reply is updated once it's done.
  function withCleanup(ctx, target, window, kind, content) {
    const span = DeleteWindows.botSpan(window, kind);
    if (!span) return content;
    return {
      content: `${content}\n🧹 Deleting ${DeleteWindows.describe(window)}. This can take a while; it carries on even if this message stops updating.`,
      later: async () => `${content}\n🧹 ${kind === 'ban' ? 'Discord deleted the past 7 days with the ban. Older messages: ' : ''}${cleanupText(await deleteMessagesFrom({ rest, guildId: ctx.guildId, userId: target.id, ...span, reason: audit(ctx) }))}`,
    };
  }

  function channelFor(ctx) {
    const id = String(ctx.options.channel || ctx.channelId);
    const type = ctx.options.channel ? ctx.resolved.channels?.[id]?.type : ctx.channelType;
    return { id, thread: THREAD_TYPES.has(type) };
  }

  /* ---------- /announce, /giveaway and /reactionroles ---------- */
  // Command boxes are one line, so \n in the text starts a new one.
  const text = (value) => String(value ?? '').replace(/\\n/g, '\n').trim();
  const messageLink = (ctx, id) => `https://discord.com/channels/${ctx.guildId}/${ctx.channelId}/${id}`;

  function staffOnly(ctx, need, permission, what) {
    if (!(ctx.permissions & need)) throw fail(`You need the ${permission} permission to ${what}.`, 403);
  }

  // What the bot needs in this channel to post a card (and react to it).
  function botCanPost(ctx, what, { react = false } = {}) {
    const send = THREAD_TYPES.has(ctx.channelType) ? CAN.SEND_IN_THREADS : CAN.SEND_MESSAGES;
    const needs = [[CAN.VIEW_CHANNEL, 'View Channel'], [send, 'Send Messages'], [CAN.EMBED_LINKS, 'Embed Links'], ...(react ? [[CAN.ADD_REACTIONS, 'Add Reactions'], [CAN.READ_HISTORY, 'Read Message History']] : [])];
    const missing = needs.filter(([bit]) => !(ctx.appPermissions & bit)).map(([, name]) => name);
    if (missing.length) throw fail(`The bot needs ${missing.join(', ')} in this channel to post ${what}.`);
  }

  // Giveaways and reaction roles need 24/7 on for the server, so the portal can look after them.
  function needs247(ctx, what) {
    if (!always?.runs(ctx.guildId)) throw fail(`Turn on Run 24/7 for this server first (on the app's Home page), so the bot can ${what} while the app is closed. You can also make it in the app.`);
  }

  // The ping box: a role, or @everyone (the server's own id). Pinging @everyone, or a role members
  // can't mention, needs Mention Everyone, as in Discord.
  function pingOf(ctx) {
    const id = ctx.options.ping ? String(ctx.options.ping) : '';
    if (!id) return { ping: 'none', pingName: '' };
    const everyone = id === ctx.guildId;
    const role = ctx.resolved.roles?.[id];
    if ((everyone || !role?.mentionable) && !(ctx.permissions & CAN.MENTION_EVERYONE)) {
      throw fail(`You can't ping ${everyone ? '@everyone' : `@${role?.name || 'that role'}`}: that needs the Mention Everyone permission${everyone ? '' : ', or a role anyone can mention'}.`, 403);
    }
    return everyone ? { ping: 'everyone', pingName: '' } : { ping: id, pingName: role?.name || '' };
  }

  // Field 1 and field 2, side by side unless turned off.
  function fieldsOf(ctx) {
    const inline = ctx.options.side_by_side !== false;
    return [1, 2].map((n) => ({ name: text(ctx.options[`field${n}_title`]), value: text(ctx.options[`field${n}_text`]), inline })).filter((f) => f.name || f.value);
  }

  // A check from the shared code (it throws plain errors) as an answer to the member.
  const checked = (fn) => {
    try {
      return fn();
    } catch (err) {
      throw err.status ? err : fail(err.message);
    }
  };

  async function lock(ctx, locked) {
    await actorFor(ctx, P.MANAGE_CHANNELS);
    const channel = channelFor(ctx);
    if (channel.thread) throw fail("Threads can't be locked this way. Pick the channel instead.");
    // Everyone in the channel is told, with the reason; this reply stays with the mod.
    const { told } = await lockWithNotice(rest, ctx.guildId, channel.id, locked, audit(ctx), ctx.options.reason);
    return lines(`${locked ? '🔒 Locked' : '🔓 Unlocked'} <#${channel.id}>.`, told === false ? "The bot couldn't post the notice there, so members weren't told." : null);
  }

  const handlers = {
    async warn(ctx) {
      const { actor, target } = await memberTarget(ctx);
      if (target.bot) throw fail("Bots can't be warned.");
      const { number, warnings, told } = await warnMember(rest, caseLog, { guild: actor.guild, roles: actor.roles, member: target, moderator: ctx.user, reason: ctx.options.reason });
      return lines(`⚠️ Warned <@${target.id}> (case ${number}). They have ${plural(warnings, 'warning')} now.`, told ? null : DMS_CLOSED);
    },

    async timeout(ctx) {
      const { actor, target } = await memberTarget(ctx, P.MODERATE_MEMBERS);
      const seconds = Number(ctx.options.duration);
      if (!DURATIONS.some((d) => d.value === seconds)) throw fail('Pick a duration from the list.');
      await rest.request('PATCH', `/guilds/${ctx.guildId}/members/${target.id}`, {
        body: { communication_disabled_until: new Date(Date.now() + seconds * 1000).toISOString() },
        reason: audit(ctx),
      });
      const duration = labelFor(DURATIONS, seconds);
      const told = target.bot ? null : await notify(target.id, `🔇 You were timed out in **${escapeMarkdown(actor.guild.name)}** for ${duration}.${reasonLine(ctx)}`);
      return lines(`🔇 Timed out <@${target.id}> for ${duration}.`, await logCase(actor, ctx, { type: 'timeout', member: target, duration }), told === false ? DMS_CLOSED : null);
    },

    async untimeout(ctx) {
      const { actor, target } = await memberTarget(ctx, P.MODERATE_MEMBERS);
      await rest.request('PATCH', `/guilds/${ctx.guildId}/members/${target.id}`, { body: { communication_disabled_until: null }, reason: audit(ctx) });
      return lines(`🔊 Ended the timeout for <@${target.id}>.`, await logCase(actor, ctx, { type: 'untimeout', member: target }));
    },

    // They're told first: once they're out of the server the bot can't DM them.
    async kick(ctx) {
      const { actor, target } = await memberTarget(ctx, P.KICK_MEMBERS);
      const window = deleteWindow(ctx, actor, 'kick');
      const told = target.bot ? null : await notify(target.id, `👢 You were kicked from **${escapeMarkdown(actor.guild.name)}**.${reasonLine(ctx)}`);
      await rest.request('DELETE', `/guilds/${ctx.guildId}/members/${target.id}`, { reason: audit(ctx) });
      return withCleanup(ctx, target, window, 'kick', lines(`👢 Kicked <@${target.id}>.`, await logCase(actor, ctx, { type: 'kick', member: target }), told === false ? DMS_CLOSED : null));
    },

    async ban(ctx) {
      const actor = await actorFor(ctx, P.BAN_MEMBERS);
      const target = picked(ctx);
      await guard.requireTarget(actor, target.id);
      const window = deleteWindow(ctx, actor, 'ban');
      const told = target.inServer && !target.bot ? await notify(target.id, banMessage(actor.guild.name, ctx.options.reason)) : null;
      await rest.request('PUT', `/guilds/${ctx.guildId}/bans/${target.id}`, { body: { delete_message_seconds: DeleteWindows.banSeconds(window) }, reason: audit(ctx) });
      return withCleanup(ctx, target, window, 'ban', lines(`🔨 Banned <@${target.id}>.`, await logCase(actor, ctx, { type: 'ban', member: target }), told === false ? DMS_CLOSED : null));
    },

    async unban(ctx) {
      const actor = await actorFor(ctx, P.BAN_MEMBERS);
      const target = picked(ctx, 'user');
      await rest.request('DELETE', `/guilds/${ctx.guildId}/bans/${target.id}`, { reason: audit(ctx) });
      const told = target.bot ? null : await notify(target.id, unbanMessage(actor.guild.name, ctx.options.reason));
      return lines(`✅ Unbanned <@${target.id}>.`, await logCase(actor, ctx, { type: 'unban', member: target }), told === false ? UNBAN_UNTOLD : null);
    },

    async cases(ctx) {
      const actor = await actorFor(ctx);
      const target = picked(ctx);
      const found = await caseLog.list(actor.guild, target.id);
      if (!found.length) return `<@${target.id}> has no cases.`;
      const counts = {};
      for (const c of found) counts[c.type] = (counts[c.type] || 0) + 1;
      const summary = Object.entries(counts).map(([type, n]) => `${n} × ${TYPES[type].label}`).join(' · ');
      const entries = found.slice(0, SHOWN_CASES).map((c) => {
        const when = Math.floor(Date.parse(c.at) / 1000);
        const head = [`**#${c.number} ${TYPES[c.type].label}**${c.duration ? ` (${c.duration})` : ''}`, Number.isFinite(when) ? `<t:${when}:R>` : null, `by <@${c.moderatorId}>`];
        return `${head.filter(Boolean).join(' · ')}\n${c.reason.slice(0, 200)}`;
      });
      const older = found.length > SHOWN_CASES ? `\n…and ${found.length - SHOWN_CASES} older.` : '';
      return {
        embeds: [{ title: `Cases for ${target.label}`, color: 0x7f8cf0, description: `${summary}\n\n${entries.join('\n\n')}${older}`.slice(0, 4096) }],
      };
    },

    async purge(ctx) {
      await actorFor(ctx, P.MANAGE_MESSAGES);
      const count = Math.min(Math.max(1, Number(ctx.options.count) || 0), 500);
      const { deleted, skipped } = await purgeMessages(rest, ctx.channelId, count, audit(ctx));
      return lines(`🧹 Deleted ${plural(deleted, 'message')}.`, skipped ? `${skipped} older than 14 days or pinned were left alone.` : null);
    },

    lock: (ctx) => lock(ctx, true),
    unlock: (ctx) => lock(ctx, false),

    async slowmode(ctx) {
      await actorFor(ctx, P.MANAGE_CHANNELS);
      const seconds = Number(ctx.options.interval);
      if (!SLOWMODES.some((s) => s.value === seconds)) throw fail('Pick an interval from the list.');
      const channel = channelFor(ctx);
      await rest.request('PATCH', `/channels/${channel.id}`, { body: { rate_limit_per_user: seconds }, reason: audit(ctx) });
      return seconds ? `🐢 Slowmode in <#${channel.id}> is now ${labelFor(SLOWMODES, seconds)}.` : `Slowmode is off in <#${channel.id}>.`;
    },

    // Posts a reaction poll here as the bot. The app fills in its bars as votes come in.
    async poll(ctx) {
      const send = THREAD_TYPES.has(ctx.channelType) ? CAN.SEND_IN_THREADS : CAN.SEND_MESSAGES;
      if (!(ctx.permissions & send) || !(ctx.permissions & CAN.SEND_POLLS)) throw fail("You can't post polls in this channel.", 403);
      const botNeeds = [[CAN.VIEW_CHANNEL, 'View Channel'], [send, 'Send Messages'], [CAN.EMBED_LINKS, 'Embed Links'], [CAN.ADD_REACTIONS, 'Add Reactions'], [CAN.READ_HISTORY, 'Read Message History']];
      const missing = botNeeds.filter(([bit]) => !(ctx.appPermissions & bit)).map(([, name]) => name);
      if (missing.length) throw fail(`The bot needs ${missing.join(', ')} in this channel to post a poll.`);

      const emojis = await serverEmojis(ctx.guildId).catch(() => []);
      const options = [];
      for (let n = 1; n <= MAX_OPTIONS; n++) {
        const emoji = ctx.options[`emoji${n}`];
        const label = String(ctx.options[`option${n}`] ?? '').trim();
        if (emoji == null && !label) continue;
        if (emoji == null || !label) throw fail(`Option ${n} needs both an emoji and its text.`);
        options.push({ emoji: parseEmojiInput(emoji, emojis), label });
      }
      const poll = normalizePoll({ guildId: ctx.guildId, channelId: ctx.channelId, title: ctx.options.message, multiple: true, by: ctx.shownAs, options });

      const path = `/channels/${ctx.channelId}/messages`;
      const message = await rest.request('POST', path, { body: pollMessage(poll) });
      try {
        for (const o of poll.options) await rest.request('PUT', `${path}/${message.id}/reactions/${emojiPath(o.emoji)}/@me`);
      } catch (err) {
        // A poll missing a reaction can't be voted on properly, so take it down again.
        await rest.request('DELETE', `${path}/${message.id}`).catch(() => {});
        if (err.code === 10014) throw fail("The bot can't use one of those emojis. Use a standard emoji or one from this server.");
        throw err;
      }
      return `📊 Posted your poll: https://discord.com/channels/${ctx.guildId}/${ctx.channelId}/${message.id}`;
    },

    // Posts an announcement card here, like one from the app's Announcements page.
    async announce(ctx) {
      staffOnly(ctx, CAN.MANAGE_MESSAGES, 'Manage Messages', 'post announcements');
      botCanPost(ctx, 'an announcement');
      const a = checked(() => announce.normalize({ guildId: ctx.guildId, channelId: ctx.channelId, ...pingOf(ctx), embed: { on: true, title: text(ctx.options.title), description: text(ctx.options.text), fields: fieldsOf(ctx) } }));
      const message = await rest.request('POST', `/channels/${ctx.channelId}/messages`, { body: announce.buildMessage(a).body });
      return `📣 Posted your announcement: ${messageLink(ctx, message.id)}`;
    },

    // Starts a giveaway here, "Ran by" whoever started it. 24/7 draws it when entries close.
    async giveaway(ctx) {
      staffOnly(ctx, CAN.MANAGE_MESSAGES, 'Manage Messages', 'start giveaways');
      botCanPost(ctx, 'a giveaway', { react: true });
      needs247(ctx, 'pick the winners');
      const startedAt = Date.now();
      const endsAt = startedAt + checked(() => giveaways.parseDuration(ctx.options.ends_in));
      const role = ctx.options.role && String(ctx.options.role) !== ctx.guildId ? String(ctx.options.role) : '';
      const emoji = ctx.options.emoji ? parseEmojiInput(ctx.options.emoji, await serverEmojis(ctx.guildId).catch(() => [])) : null;
      const guild = await rest.request('GET', `/guilds/${ctx.guildId}`).catch(() => null);
      const g = checked(() =>
        giveaways.normalize(
          {
            guildId: ctx.guildId,
            guildName: guild?.name || '',
            channelId: ctx.channelId,
            channelName: ctx.channelName,
            prize: text(ctx.options.prize),
            description: text(ctx.options.text),
            winners: ctx.options.winners ?? 1,
            endsAt,
            requiredRole: role,
            requiredRoleName: ctx.resolved.roles?.[role]?.name || '',
            ...pingOf(ctx),
            emoji,
            ranBy: { name: ctx.shownAs.name },
            fields: fieldsOf(ctx),
          },
          startedAt,
        ),
      );
      const posted = await giveaways.createGiveaways({ restFor: () => rest, list: () => [], update: () => {} }).post(g);
      if (posted.problem) {
        // Members couldn't enter with an emoji the bot can't use, so take it down again.
        await rest.request('DELETE', `/channels/${ctx.channelId}/messages/${posted.messageId}`).catch(() => {});
        throw fail("The bot can't use that emoji. Use a standard emoji or one from this server.");
      }
      always.adopt('giveaway', ctx.guildId, { ...g, ...posted, id: crypto.randomUUID(), source: 'command', createdAt: startedAt });
      return `🎉 Started your giveaway: ${messageLink(ctx, posted.messageId)}\nThe winners are picked <t:${Math.floor(endsAt / 1000)}:R>.`;
    },

    // Posts reaction roles here: members react to give themselves the roles, handed out by 24/7.
    async reactionroles(ctx) {
      staffOnly(ctx, CAN.MANAGE_ROLES, 'Manage Roles', 'post reaction roles');
      botCanPost(ctx, 'reaction roles', { react: true });
      if (!(ctx.appPermissions & CAN.MANAGE_ROLES)) throw fail('The bot needs the Manage Roles permission to hand out roles.');
      needs247(ctx, 'hand out the roles');
      const [guild, roles, botMember, emojis] = await Promise.all([
        rest.request('GET', `/guilds/${ctx.guildId}`),
        rest.request('GET', `/guilds/${ctx.guildId}/roles`),
        botUserId().then((id) => rest.request('GET', `/guilds/${ctx.guildId}/members/${id}`)),
        serverEmojis(ctx.guildId).catch(() => []),
      ]);
      // Same rule as Discord: roles below your own highest role, and below the bot's.
      const highest = (ids) => Math.max(0, ...roles.filter((r) => ids.includes(r.id)).map((r) => r.position));
      const yours = guild.owner_id === ctx.user.id ? Infinity : highest(ctx.memberRoles);
      const bots = highest(botMember.roles || []);
      const pairs = [];
      for (let n = 1; n <= MAX_ROLE_PAIRS; n++) {
        const emoji = ctx.options[`emoji${n}`];
        const roleId = ctx.options[`role${n}`] ? String(ctx.options[`role${n}`]) : '';
        const label = text(ctx.options[`text${n}`]);
        if (emoji == null && !roleId && !label) continue;
        if (emoji == null || !roleId) throw fail(`Role ${n} needs both an emoji and a role.`);
        const role = roles.find((r) => r.id === roleId);
        if (!role || role.id === ctx.guildId) throw fail("@everyone can't be handed out: everyone has it already.");
        if (role.managed) throw fail(`@${role.name} belongs to a bot or an integration, so it can't be handed out.`);
        if (role.position >= yours) throw fail(`@${role.name} is equal to or higher than your highest role.`, 403);
        if (role.position >= bots) throw fail(`The bot's role must be above @${role.name} to hand it out. Move it up in Server Settings → Roles.`);
        pairs.push({ emoji: parseEmojiInput(emoji, emojis), roleId, roleName: role.name, description: label });
      }
      const panel = checked(() => normalizePanel({ guildId: ctx.guildId, guildName: guild.name, channelId: ctx.channelId, channelName: ctx.channelName, message: text(ctx.options.message), style: 'embed', mode: 'normal', pairs }));

      const path = `/channels/${ctx.channelId}/messages`;
      const body = panelMessage(panel);
      const message = await rest.request('POST', path, { body: body.content ? body : { ...body, content: undefined } });
      try {
        for (const p of panel.pairs) await rest.request('PUT', `${path}/${message.id}/reactions/${emojiPath(p.emoji)}/@me`);
      } catch (err) {
        // A missing reaction would leave a role nobody can pick, so take it down again.
        await rest.request('DELETE', `${path}/${message.id}`).catch(() => {});
        if (err.code === 10014) throw fail("The bot can't use one of those emojis. Use a standard emoji or one from this server.");
        throw err;
      }
      always.adopt('panel', ctx.guildId, { ...panel, id: crypto.randomUUID(), messageId: message.id, source: 'command', by: { name: ctx.shownAs.name }, createdAt: Date.now() });
      return `🎭 Posted your reaction roles: ${messageLink(ctx, message.id)}`;
    },

    // Level up: XP is counted here while the server has Run 24/7 and Level up on.
    async rank(ctx) {
      const lv = levelsHere(ctx);
      const target = ctx.options.member ? String(ctx.options.member) : ctx.user.id;
      const self = target === ctx.user.id;
      const user = ctx.resolved.users?.[target] || (self ? ctx.user : null);
      if (user?.bot) throw fail("Bots don't earn XP.");
      const r = Levels.rankOf(lv.table, target);
      if (!r.xp) return self ? "You haven't earned any XP yet. Chat in the server to start levelling up!" : `<@${target}> hasn't earned any XP yet.`;
      const name = ctx.resolved.members?.[target]?.nick || user?.global_name || user?.username || r.name || 'Member';
      const role = Levels.milestoneFor(lv.settings, r.level);
      const next = lv.settings.milestones.find((m) => m.level > r.level);
      const description = [
        r.max ? '🏆 **Max level reached!**' : `${Levels.progressBar(r.into, r.needed)}\n**${num(r.into)} / ${num(r.needed)} XP** to Level ${r.level + 1}`,
        `Rank **#${r.rank}** of ${num(r.total)} · ${num(r.xp)} XP in total`,
        role ? `Level role: <@&${role.roleId}>` : null,
        next ? `Next level role: **${escapeMarkdown(next.name)}** at Level ${next.level}` : null,
      ];
      return { embeds: [{ color: role?.color || 0x0bbfbc, author: { name: `${name} · Level ${r.level}`, ...(user ? { icon_url: avatarUrl(user, 64) } : {}) }, description: description.filter(Boolean).join('\n') }] };
    },

    async leaderboard(ctx) {
      const lv = levelsHere(ctx);
      const top = Levels.leaderboard(lv.table, 10);
      if (!top.length) return 'Nobody has earned XP yet. Chat in the server to get on the board!';
      const medals = ['🥇', '🥈', '🥉'];
      const rows = top.map((m, i) => `${medals[i] || `**${m.rank}.**`} <@${m.id}> · Level ${m.level} · ${num(m.xp)} XP`);
      const me = Levels.rankOf(lv.table, ctx.user.id);
      if (me.rank > top.length) rows.push('', `You: **#${me.rank}** · Level ${me.level} · ${num(me.xp)} XP`);
      return { embeds: [{ color: 0x0bbfbc, title: '🏆 Leaderboard', description: rows.join('\n'), footer: { text: `${num(me.total)} member${me.total === 1 ? ' has' : 's have'} XP · /rank shows your progress` } }] };
    },

    // /translate: what a member typed (any language), sent in the language they picked.
    async translate(ctx) {
      const target = String(ctx.options.language || '');
      if (!Object.hasOwn(Translate.TARGETS, target)) throw fail('Pick a language from the list.');
      const text = Translate.cleanText(ctx.options.text);
      if (!text) throw fail('Type what to say.');
      const replyTo = replyTarget(ctx, ctx.options.reply_to);
      botCanPost(ctx, 'a translation');
      if (replyTo && !(ctx.appPermissions & CAN.READ_HISTORY)) throw fail('The bot needs Read Message History in this channel to reply to a message.');
      const result = await Translate.translateText(text, target, translateWith(ctx.guildId));
      const sent = await rest.request('POST', `/channels/${ctx.channelId}/messages`, { body: translatedMessage(ctx, result, target, replyTo, ctx.options.text) });
      return `🌐 Sent in ${Translate.TARGETS[target]}: ${messageLink(ctx, sent.id)}`;
    },
  };

  /* ---------- /translate and Reply in their language ---------- */
  // DeepL when the owner saved a key for 24/7 (it comes with the server's settings), else Google.
  const translateWith = (guildId) => ({ deeplKey: always?.deeplKey?.(guildId) || '', fetchImpl });

  // A translated message, posted under the member's name (and as a reply to a message, when given),
  // with what they typed above the translation so everyone else in the channel can follow too.
  function translatedMessage(ctx, result, target, replyTo, original = '') {
    const typed = String(original || '').trim();
    const same = !typed || typed.toLowerCase() === result.text.trim().toLowerCase();
    return {
      embeds: [
        {
          color: 0x5b8def,
          author: { name: `${ctx.shownAs.name} · in ${Translate.TARGETS[target] || Translate.languageName(target)}`, ...(ctx.shownAs.icon ? { icon_url: ctx.shownAs.icon } : {}) },
          description: same ? result.text.slice(0, 4000) : `**Original:**\n${typed.slice(0, 1900)}\n\n**Translated:**\n${result.text.slice(0, 1900)}`,
          footer: { text: `Translated from ${Translate.languageName(result.source)}${result.via === 'deepl' ? ' · DeepL' : ''}` },
        },
      ],
      ...(replyTo ? { message_reference: { message_id: replyTo, channel_id: ctx.channelId, fail_if_not_exists: false } } : {}),
      allowed_mentions: { parse: [], replied_user: false },
    };
  }

  // A message link or ID from the reply_to box, checked to be in this channel.
  function replyTarget(ctx, input) {
    const text = String(input || '').trim();
    if (!text) return null;
    const link = text.match(/discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/);
    if (link && link[2] !== ctx.channelId) throw fail('Pick a message in this channel to reply to (Copy Message Link on it).');
    const id = link ? link[3] : text;
    if (!/^\d{15,21}$/.test(id)) throw fail("That isn't a message link or ID. Right-click the message → Copy Message Link, and paste that.");
    return id;
  }

  // The text a member typed in the Reply in their language box.
  const modalText = (interaction) => String(interaction.data?.components?.[0]?.components?.[0]?.value || '').trim();

  // Opens the box to type a reply in, for Reply in their language (right-click a message → Apps).
  function replyTranslatedBox(interaction) {
    const target = interaction.data.resolved?.messages?.[interaction.data.target_id];
    if (!target) return reply("Discord didn't say which message that was. Try again.");
    const name = target.member?.nick || target.author?.global_name || target.author?.username || 'them';
    return {
      status: 200,
      body: {
        type: RESPONSE.MODAL,
        data: {
          custom_id: `tr:${target.id}`,
          title: `Reply to ${name}`.slice(0, 45),
          components: [{ type: 1, components: [{ type: 4, custom_id: 'text', label: 'Your reply (in any language)', style: 2, min_length: 1, max_length: 1000, required: true, placeholder: 'It is sent in the language their message is in.' }] }],
        },
      },
    };
  }

  // The reply typed in that box: translated into the language of the message it answers, and posted as a reply.
  async function replyTranslatedSubmit(interaction) {
    const ctx = { ...contextFor({ ...interaction, data: { name: 'reply', options: [] } }) };
    const targetId = interaction.data.custom_id.slice(3);
    const text = Translate.cleanText(modalText(interaction));
    if (!text) throw fail('Type your reply first.');
    botCanPost(ctx, 'a translation');
    const target = await rest.request('GET', `/channels/${ctx.channelId}/messages/${targetId}`).catch(() => null);
    if (!target) throw fail("The bot can't read that message any more (it was deleted, or the bot needs Read Message History here).");
    const theirs = Translate.cleanText(target.content);
    if (!theirs) throw fail("That message has no text to work out its language from. Use /translate and pick the language instead.");
    const detected = await Translate.translateText(theirs.slice(0, 500), 'en', translateWith(ctx.guildId));
    const lang = detected.source.split('-')[0];
    if (!lang) throw fail("Couldn't tell what language that message is in. Use /translate and pick the language instead.");
    const result = await Translate.translateText(text, lang, translateWith(ctx.guildId));
    const sent = await rest.request('POST', `/channels/${ctx.channelId}/messages`, { body: translatedMessage(ctx, result, lang, targetId, modalText(interaction)) });
    return `🌐 Replied in ${Translate.languageName(lang)}: ${messageLink(ctx, sent.id)}`;
  }

  // The server's XP and Level up settings, or why /rank and /leaderboard can't answer.
  function levelsHere(ctx) {
    const lv = always?.levels?.(ctx.guildId);
    if (lv) return lv;
    if (always?.runs(ctx.guildId)) throw fail("Level up isn't on in this server. The server owner can turn it on in the app (Community → Level up).");
    throw fail("XP in this server is counted by the owner's app, so /rank and /leaderboard only work with Run 24/7 on. The owner can turn it on on the app's Home page.");
  }

  // Suggestions while someone types in an emoji box (/poll, /giveaway, /reactionroles).
  async function suggest(interaction) {
    const focused = (interaction.data?.options || []).find((o) => o.focused);
    if (!EMOJI_BOXES[interaction.data?.name]?.test(focused?.name || '') || !interaction.guild_id) return [];
    return emojiChoices(focused.value, await serverEmojis(interaction.guild_id).catch(() => []));
  }

  // Does the command's work after Discord has been told to wait, then fills in the reply.
  async function run(interaction, handler) {
    const started = Date.now();
    let message;
    let later = null; // more work once the reply is up, resolving to the reply's new text
    try {
      const out = await handler(contextFor(interaction));
      ({ later = null, ...message } = typeof out === 'string' ? { content: out } : out);
    } catch (err) {
      if (!err.status || err.status >= 500) console.error(`/${interaction.data.name}:`, err);
      message = { content: `✗ ${err.message || 'Something went wrong.'}` };
    }
    const answer = (body) =>
      rest.request('PATCH', `/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`, { body: { ...body, allowed_mentions: { parse: [] } } }).catch((err) => {
        console.error(`Couldn't answer /${interaction.data.name}:`, err.message);
      });
    await answer(message);
    if (!later) return;
    const content = await later();
    // Discord only lets a reply be changed for 15 minutes; after that the log has the outcome.
    if (Date.now() - started < REPLY_LIFE_MS) await answer({ content });
    else console.log(`/${interaction.data.name} finished: ${content.split('\n').pop()}`);
  }

  // Discord needs an answer within 3 seconds, so commands are acknowledged at once ("thinking…",
  // visible only to the mod) and `after` does the work.
  async function receive(body, headers) {
    const { key } = await application();
    if (!verifySignature(key, headers['x-signature-ed25519'], headers['x-signature-timestamp'], body)) {
      return { status: 401, body: { error: 'Invalid request signature.' } };
    }
    let interaction;
    try {
      interaction = JSON.parse(body.toString('utf8'));
    } catch {
      return { status: 400, body: { error: 'Invalid JSON.' } };
    }
    if (interaction.type === INTERACTION.PING) return { status: 200, body: { type: RESPONSE.PONG } };
    if (interaction.type === INTERACTION.AUTOCOMPLETE) return { status: 200, body: { type: RESPONSE.CHOICES, data: { choices: await suggest(interaction).catch(() => []) } } };
    // The reply typed in the Reply in their language box: translated and posted after Discord is told to wait.
    if (interaction.type === INTERACTION.MODAL && /^tr:\d{15,21}$/.test(interaction.data?.custom_id || '')) {
      if (!interaction.guild_id || !interaction.member?.user) return reply('Use this in a server.');
      return { status: 200, body: { type: RESPONSE.DEFERRED, data: { flags: EPHEMERAL } }, after: () => run(interaction, () => replyTranslatedSubmit(interaction)) };
    }
    if (interaction.type === INTERACTION.COMPONENT || interaction.type === INTERACTION.MODAL) {
      const handled = (tickets && (await tickets.interaction(interaction))) || (verify && (await verify.interaction(interaction)));
      if (handled) return { status: 200, body: handled.response, after: handled.after };
      return reply("This mod portal doesn't know that button. The bot owner can update it (Sync fork on GitHub).");
    }
    if (interaction.type !== INTERACTION.COMMAND) return reply('The mod portal only handles slash commands.');
    // Right-click a message → Apps → Reply in their language: a box to type the reply in.
    if (interaction.data?.type === MESSAGE_COMMAND && interaction.data.name === REPLY_TRANSLATED) {
      if (!interaction.guild_id || !interaction.member?.user) return reply('Use this in a server.');
      return replyTranslatedBox(interaction);
    }
    const handler = Object.hasOwn(handlers, interaction.data?.name) ? handlers[interaction.data.name] : null;
    if (!handler) return reply("This mod portal doesn't know that command yet. The bot owner can update it (Sync fork on GitHub).");
    if (!interaction.guild_id || !interaction.member?.user) return reply('Use this command in a server.');
    return { status: 200, body: { type: RESPONSE.DEFERRED, data: { flags: EPHEMERAL } }, after: () => run(interaction, handler) };
  }

  // The bot's application ID, so a portal running several bots can tell whose interaction it is.
  const applicationId = async () => (await application()).id;

  return { receive, applicationId };
}

module.exports = { createInteractions, verifySignature, publicKey, once };
