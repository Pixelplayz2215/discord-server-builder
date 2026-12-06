// Level up: members earn XP by chatting (at most once a minute, so spamming doesn't help) and get a
// role at each milestone level, 1, 10, 20 … 200 by default. They keep only their newest level role
// unless the server keeps them all. Runs in the app while it's open or in the tray, or on the mod
// portal with 24/7 on (server/always.js), which also answers /rank and /leaderboard. The XP table is
// kept by whoever runs it: the app in levels.json, the portal in its saved state. No Electron here.

const MAX_LEVEL = 200;
const MAX_MILESTONES = 50;
const MAX_IGNORED = 50;
const COOLDOWN_MS = 60 * 1000;
const XP_MIN = 15;
const XP_MAX = 25;
const SPEEDS = { slow: 0.5, normal: 1, fast: 2 };
const ANNOUNCE_MODES = ['same', 'channel', 'off'];
// GUILDS and GUILD_MESSAGES: messages arrive without their text, which XP doesn't need.
const LEVEL_INTENTS = (1 << 0) | (1 << 9);
const DEFAULT_MILESTONE_LEVELS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200];
const DEFAULT_TEXT = '🎉 {user} reached **Level {level}**!';
const MESSAGE_TYPES = new Set([0, 19]); // a normal message, or a reply

const isId = (v) => /^\d{15,21}$/.test(String(v || ''));
const str = (v, max, fallback = '') => (typeof v === 'string' ? v.trim().slice(0, max) : fallback);

/* ---------- The XP curve ---------- */
// Going from level L to L + 1 takes 100 + 10 × L XP: about 5 messages for Level 1, 75 for Level 10,
// 3,000 for Level 100 and 11,000 for Level 200 at the normal speed.
const xpToNext = (level) => 100 + 10 * level;
const totalXpFor = (level) => 100 * level + 5 * level * (level - 1);

function levelFor(xp) {
  const n = Math.max(0, Number(xp) || 0);
  let level = Math.floor((-95 + Math.sqrt(9025 + 20 * n)) / 10);
  // Rounding in the square root can be one off either way.
  while (level > 0 && totalXpFor(level) > n) level--;
  while (totalXpFor(level + 1) <= n) level++;
  return Math.min(level, MAX_LEVEL);
}

// Where a member stands within their level.
function progressOf(xp) {
  const level = levelFor(xp);
  if (level >= MAX_LEVEL) return { level, into: 0, needed: 0, max: true };
  return { level, into: Math.max(0, Math.floor(xp) - totalXpFor(level)), needed: xpToNext(level), max: false };
}

/* ---------- Settings ---------- */
// A colour for each default milestone, from teal at Level 1 through purple and pink to gold at 200.
function hslToInt(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}
const defaultColor = (level) => hslToInt((185 + (Math.min(level, MAX_LEVEL) / MAX_LEVEL) * 220) % 360, 0.72, 0.58);
const defaultMilestone = (level) => ({ level, roleId: '', name: `Level ${level}`, color: defaultColor(level), hoist: true });
const defaultMilestones = () => DEFAULT_MILESTONE_LEVELS.map(defaultMilestone);

function cleanMilestones(list) {
  const seen = new Set();
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    const level = Math.round(Number(m?.level));
    if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL || seen.has(level)) continue;
    seen.add(level);
    const color = Number(m.color);
    out.push({
      level,
      roleId: isId(m.roleId) ? String(m.roleId) : '',
      name: str(m.name, 100) || `Level ${level}`,
      color: Number.isInteger(color) && color >= 0 && color <= 0xffffff ? color : defaultColor(level),
      hoist: m.hoist !== false,
    });
  }
  return out.sort((a, b) => a.level - b.level).slice(0, MAX_MILESTONES);
}

// Checks and tidies a server's settings from the app.
function normalizeSettings(input) {
  const a = input?.announce || {};
  const ignored = [...new Set((Array.isArray(input?.ignoreChannels) ? input.ignoreChannels : []).map(String).filter(isId))].slice(0, MAX_IGNORED);
  const names = input?.channelNames && typeof input.channelNames === 'object' ? input.channelNames : {};
  const s = {
    guildId: isId(input?.guildId) ? String(input.guildId) : '',
    guildName: str(input?.guildName, 100),
    enabled: !!input?.enabled,
    speed: Object.hasOwn(SPEEDS, input?.speed) ? input.speed : 'normal',
    keepOld: !!input?.keepOld,
    ignoreChannels: ignored,
    channelNames: {},
    announce: {
      mode: ANNOUNCE_MODES.includes(a.mode) ? a.mode : 'same',
      channelId: isId(a.channelId) ? String(a.channelId) : '',
      channelName: str(a.channelName, 100),
      text: str(a.text, 1000) || DEFAULT_TEXT,
      onlyRoles: !!a.onlyRoles,
    },
    milestones: cleanMilestones(input?.milestones ?? defaultMilestones()),
  };
  for (const id of ignored) s.channelNames[id] = str(names[id], 100);
  if (s.announce.mode === 'channel' && !s.announce.channelId) throw Object.assign(new Error('Pick the channel for level-up messages.'), { status: 400 });
  return s;
}

/* ---------- Messages and roles ---------- */
// The milestone a level has reached (the highest one at or below it), or null.
const milestoneFor = (s, level) => [...s.milestones].reverse().find((m) => m.level <= level && m.roleId) || null;

// Fills in a level-up message. {user} pings them; {name}, {level}, {role} and {server} are plain text.
function levelUpText(template, { userId, name, level, role, server }) {
  return String(template || DEFAULT_TEXT)
    .replaceAll('{user}', `<@${userId}>`)
    .replaceAll('{name}', String(name || '').replace(/([*_`~|\\>])/g, '\\$1'))
    .replaceAll('{level}', String(level))
    .replaceAll('{role}', role ? `<@&${role.roleId}>` : `Level ${level}`)
    .replaceAll('{server}', String(server || 'the server'))
    .slice(0, 2000);
}

const explain = (err) =>
  err.code === 50013
    ? "The bot can't give the level roles. Give it Manage Roles and keep its own role above them (Server Settings → Roles)."
    : err.code === 10011
      ? 'A level role was deleted. Open Level up and press Save to make it again.'
      : err.message;

// The roles a member should have at this level, and the level roles they should lose.
function rolePlan(s, level, has) {
  const owned = new Set(has || []);
  const reached = s.milestones.filter((m) => m.roleId && m.level <= level);
  const keep = s.keepOld ? reached.map((m) => m.roleId) : reached.slice(-1).map((m) => m.roleId);
  const keepSet = new Set(keep);
  return {
    add: keep.filter((id) => !owned.has(id)),
    remove: s.milestones.map((m) => m.roleId).filter((id) => id && owned.has(id) && !keepSet.has(id)),
  };
}

// Gives and takes level roles. Resolves to null, 'left' when they're no longer in the server, or a problem.
async function applyRoles(rest, guildId, userId, plan) {
  try {
    for (const id of plan.add) await rest.request('PUT', `/guilds/${guildId}/members/${userId}/roles/${id}`, { reason: 'Level up' });
    for (const id of plan.remove) await rest.request('DELETE', `/guilds/${guildId}/members/${userId}/roles/${id}`, { reason: 'Level up: reached a higher level role' });
    return null;
  } catch (err) {
    if (err.code === 10007 || err.code === 10013) return 'left';
    return explain(err);
  }
}

// Makes the level roles that don't exist yet and updates the names, colours and "show separately"
// of the ones that do, then orders them with the highest level on top. New roles are made just
// above @everyone, so they stay below the bot's own role; the block keeps its place in the role list
// if you move it. Returns the milestones with their role IDs.
async function ensureRoles(rest, guildId, milestones) {
  const roles = await rest.request('GET', `/guilds/${guildId}/roles`);
  const byId = new Map(roles.map((r) => [r.id, r]));
  const out = milestones.map((m) => ({ ...m }));
  try {
    // Highest first: each new role goes in at the bottom, so Level 1 ends up lowest.
    for (const m of [...out].sort((a, b) => b.level - a.level)) {
      const role = m.roleId ? byId.get(m.roleId) : null;
      const body = { name: m.name, color: m.color, hoist: m.hoist };
      if (!role) {
        const made = await rest.request('POST', `/guilds/${guildId}/roles`, { body: { ...body, mentionable: false, permissions: '0' }, reason: 'Level up role' });
        m.roleId = made.id;
        byId.set(made.id, made);
      } else if (role.name !== m.name || role.color !== m.color || role.hoist !== m.hoist) {
        await rest.request('PATCH', `/guilds/${guildId}/roles/${m.roleId}`, { body, reason: 'Level up role' });
      }
    }
    const fresh = await rest.request('GET', `/guilds/${guildId}/roles`);
    const placed = out.map((m) => ({ m, role: fresh.find((r) => r.id === m.roleId) })).filter((x) => x.role);
    const slots = placed.map((x) => x.role.position).sort((a, b) => a - b);
    const wanted = [...placed].sort((a, b) => a.m.level - b.m.level).map((x, i) => ({ id: x.role.id, position: slots[i] }));
    if (wanted.some((w) => placed.find((x) => x.role.id === w.id).role.position !== w.position)) {
      await rest.request('PATCH', `/guilds/${guildId}/roles`, { body: wanted, reason: 'Level up roles in order' });
    }
  } catch (err) {
    if (err.code === 50013) throw Object.assign(new Error('The bot needs the Manage Roles permission to make the level roles.'), { code: err.code });
    if (err.code === 30005) throw Object.assign(new Error('This server has the most roles Discord allows (250). Remove some, or use fewer level roles.'), { code: err.code });
    throw err;
  }
  return out;
}

/* ---------- Ranks ---------- */
const sorted = (table) =>
  Object.entries(table?.members || {})
    .filter(([, m]) => (m?.xp || 0) > 0)
    .sort(([, a], [, b]) => b.xp - a.xp || (a.at || 0) - (b.at || 0));

function rankOf(table, userId) {
  const list = sorted(table);
  const i = list.findIndex(([id]) => id === String(userId));
  const m = table?.members?.[userId];
  return { ...progressOf(m?.xp || 0), xp: Math.floor(m?.xp || 0), rank: i < 0 ? null : i + 1, total: list.length, name: m?.name || '' };
}

function leaderboard(table, limit = 10) {
  return sorted(table)
    .slice(0, limit)
    .map(([id, m], i) => ({ id, name: m.name || '', xp: Math.floor(m.xp), level: levelFor(m.xp), rank: i + 1 }));
}

// A text progress bar for /rank.
function progressBar(into, needed, width = 14) {
  const filled = needed ? Math.round((into / needed) * width) : width;
  return `${'▰'.repeat(filled)}${'▱'.repeat(width - filled)}`;
}

/* ---------- Counting past messages ---------- */
// Channels with messages: text, voice and stage chat, announcements. Threads hang off text,
// announcement and forum channels.
const MESSAGE_CHANNELS = new Set([0, 2, 5, 13]);
const THREAD_PARENTS = new Set([0, 5, 15]);
const snowflakeTime = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
const timeSnowflake = (ms) => String((BigInt(Math.max(0, Math.floor(ms) - 1420070400000)) << 22n));
const AVERAGE_XP = (XP_MIN + XP_MAX) / 2;
const stopped = () => Object.assign(new Error('Stopped.'), { stopped: true });

// Reads the server's message history (only who wrote each message and when; the bot needs View
// Channel and Read Message History, not the Message Content Intent) and works out how many minutes
// each member chatted in, the way XP is counted live: one message a minute at most, not bots,
// webhooks or ignored channels. since: a time to stop at (0 for all of it).
// onProgress({ channel, done, total, messages, members }); isCancelled() stops it between pages.
async function scanHistory({ rest, guildId, settings, since = 0, onProgress = () => {}, isCancelled = () => false }) {
  const ignored = new Set(settings.ignoreChannels || []);
  const all = await rest.request('GET', `/guilds/${guildId}/channels`);
  const places = all.filter((c) => MESSAGE_CHANNELS.has(c.type) && !ignored.has(c.id)).map((c) => ({ id: c.id, name: c.name }));

  // Threads, open and archived, in channels that aren't ignored.
  const parents = all.filter((c) => THREAD_PARENTS.has(c.type) && !ignored.has(c.id));
  const parentIds = new Set(parents.map((c) => c.id));
  const threadIds = new Set();
  const addThread = (t) => {
    if (!parentIds.has(t.parent_id) || threadIds.has(t.id) || ignored.has(t.id)) return;
    if (since && t.thread_metadata?.archive_timestamp && Date.parse(t.thread_metadata.archive_timestamp) < since) return;
    threadIds.add(t.id);
    places.push({ id: t.id, name: t.name });
  };
  const active = await rest.request('GET', `/guilds/${guildId}/threads/active`).catch(() => ({ threads: [] }));
  for (const t of active.threads || []) addThread(t);
  for (const p of parents) {
    let before;
    for (;;) {
      if (isCancelled()) throw stopped();
      const page = await rest.request('GET', `/channels/${p.id}/threads/archived/public`, { query: { limit: 100, before } }).catch(() => null);
      if (!page?.threads?.length) break;
      for (const t of page.threads) addThread(t);
      const last = page.threads[page.threads.length - 1].thread_metadata?.archive_timestamp;
      if (!page.has_more || !last || (since && Date.parse(last) < since)) break;
      before = last;
    }
  }

  const minutes = new Map(); // userId -> Set of minutes they chatted in
  const names = new Map();
  let messages = 0;
  let skipped = 0;
  const after = since ? timeSnowflake(since) : null;
  for (const [i, place] of places.entries()) {
    onProgress({ channel: place.name, done: i, total: places.length, messages, members: minutes.size });
    let before;
    for (;;) {
      if (isCancelled()) throw stopped();
      let page;
      try {
        page = await rest.request('GET', `/channels/${place.id}/messages`, { query: { limit: 100, before } });
      } catch (err) {
        if ([50001, 50013, 10003].includes(err.code)) skipped++; // the bot can't read this one
        else throw err;
        break;
      }
      if (!page.length) break;
      for (const m of page) {
        if (after && BigInt(m.id) < BigInt(after)) continue;
        if (m.author?.bot || m.webhook_id || !MESSAGE_TYPES.has(m.type ?? 0)) continue;
        messages++;
        const set = minutes.get(m.author.id) || new Set();
        set.add(Math.floor(snowflakeTime(m.id) / 60000));
        minutes.set(m.author.id, set);
        if (!names.has(m.author.id)) names.set(m.author.id, String(m.member?.nick || m.author.global_name || m.author.username || '').slice(0, 64));
      }
      const oldest = page[page.length - 1].id;
      if (page.length < 100 || (after && BigInt(oldest) < BigInt(after))) break;
      before = oldest;
    }
  }
  onProgress({ channel: '', done: places.length, total: places.length, messages, members: minutes.size });
  return { minutes: new Map([...minutes].map(([id, set]) => [id, set.size])), names, messages, channels: places.length, skipped };
}

// Puts a scan's XP into the table: each member gets the XP of the minutes they chatted (the average
// per message, at the server's pace), unless they already have more. Returns how many went up.
function mergeScan(table, scan, speed, now = Date.now()) {
  table.members ||= {};
  let raised = 0;
  for (const [id, count] of scan.minutes) {
    const xp = Math.round(count * AVERAGE_XP * (SPEEDS[speed] || 1));
    const m = (table.members[id] ||= { xp: 0, at: 0 });
    if (xp > (m.xp || 0)) {
      m.xp = xp;
      raised++;
    }
    if (!m.name && scan.names.get(id)) m.name = scan.names.get(id);
  }
  table.updatedAt = now;
  return raised;
}

/* ---------- The engine ---------- */
// settingsFor(guildId): the server's normalized settings, or null.
// data(guildId): the server's XP table, { members: { userId: { xp, at, name } }, updatedAt }, which
//   this changes in place; changed(guildId) is called after each change so the host saves it.
// report(guildId, problem): the latest problem (null once things work again).
// leveled(guildId, userId, level): someone went up a level.
function createLevels({ rest, settingsFor, data, changed = () => {}, report = () => {}, leveled = () => {}, now = Date.now, random = (n) => Math.floor(Math.random() * n), cooldownMs = COOLDOWN_MS }) {
  async function levelUp(guildId, d, s, before, after) {
    const userId = d.author.id;
    const name = d.member?.nick || d.author.global_name || d.author.username || '';
    leveled(guildId, userId, after);
    const role = milestoneFor(s, after);
    const newRole = role && role.level > before ? role : null;
    let problem = null;
    const plan = rolePlan(s, after, d.member?.roles);
    if (plan.add.length || plan.remove.length) {
      const result = await applyRoles(rest, guildId, userId, plan);
      if (result === 'left') return;
      problem = result;
    }
    const a = s.announce;
    if (a.mode !== 'off' && (!a.onlyRoles || newRole)) {
      const channelId = a.mode === 'channel' ? a.channelId : d.channel_id;
      try {
        await rest.request('POST', `/channels/${channelId}/messages`, {
          body: { content: levelUpText(a.text, { userId, name, level: after, role, server: s.guildName }), allowed_mentions: { users: [userId] } },
        });
      } catch (err) {
        problem ||= err.code === 50013 || err.code === 50001 ? `The bot can't post level-up messages in ${a.mode === 'channel' ? `#${a.channelName || 'the channel you picked'}` : 'one of your channels'}. Give it View Channel and Send Messages there.` : err.message;
      }
    }
    report(guildId, problem);
  }

  // A message in a server: XP for its author, and a level up when they reach the next level.
  function handle(type, d) {
    if (type !== 'MESSAGE_CREATE' || !d?.guild_id || !d.author || d.author.bot || d.webhook_id || !MESSAGE_TYPES.has(d.type ?? 0)) return null;
    const s = settingsFor(d.guild_id);
    if (!s?.enabled || s.ignoreChannels.includes(d.channel_id)) return null;
    const table = data(d.guild_id);
    if (!table) return null;
    table.members ||= {};
    const at = now();
    const m = (table.members[d.author.id] ||= { xp: 0, at: 0 });
    if (at - (m.at || 0) < cooldownMs) return null;
    const before = levelFor(m.xp);
    m.xp = (m.xp || 0) + Math.round((XP_MIN + random(XP_MAX - XP_MIN + 1)) * SPEEDS[s.speed]);
    m.at = at;
    m.name = String(d.member?.nick || d.author.global_name || d.author.username || '').slice(0, 64);
    table.updatedAt = at;
    changed(d.guild_id);
    const after = levelFor(m.xp);
    return after > before ? levelUp(d.guild_id, d, s, before, after) : null;
  }

  // Gives everyone with XP the level role they should have, and takes away the ones they shouldn't
  // (after the level roles or "keep earlier roles" change). onProgress(done, total).
  async function syncAll(guildId, onProgress = () => {}) {
    const s = settingsFor(guildId);
    if (!s?.enabled) throw new Error("Level up isn't on for this server.");
    const list = sorted(data(guildId));
    let updated = 0;
    for (const [i, [userId, m]] of list.entries()) {
      let member;
      try {
        member = await rest.request('GET', `/guilds/${guildId}/members/${userId}`);
      } catch (err) {
        if (err.code === 10007 || err.code === 10013) {
          onProgress(i + 1, list.length);
          continue;
        }
        throw err;
      }
      const plan = rolePlan(s, levelFor(m.xp), member.roles);
      if (plan.add.length || plan.remove.length) {
        const problem = await applyRoles(rest, guildId, userId, plan);
        if (problem && problem !== 'left') {
          report(guildId, problem);
          throw new Error(problem);
        }
        if (!problem) updated++;
      }
      onProgress(i + 1, list.length);
    }
    report(guildId, null);
    return { updated, checked: list.length };
  }

  return { handle, syncAll };
}

module.exports = {
  createLevels,
  normalizeSettings,
  scanHistory,
  mergeScan,
  ensureRoles,
  rolePlan,
  levelUpText,
  levelFor,
  progressOf,
  xpToNext,
  totalXpFor,
  rankOf,
  leaderboard,
  progressBar,
  defaultMilestone,
  defaultMilestones,
  defaultColor,
  milestoneFor,
  LEVEL_INTENTS,
  MAX_LEVEL,
  MAX_MILESTONES,
  SPEEDS,
  DEFAULT_TEXT,
  COOLDOWN_MS,
};
