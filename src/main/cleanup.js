// Deletes one person's messages across a server, for kicks (Discord deletes none) and for bans going
// back further than the 7 days Discord does itself. Their messages are found with Discord's server
// search, which needs Read Message History and the Message Content Intent; deleting needs Manage
// Messages. Used by the app and by the mod portal.
const sleepFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const DISCORD_EPOCH = 1420070400000;
const snowflakeTime = (id) => Number((BigInt(id) >> 22n) + BigInt(DISCORD_EPOCH));
const timeSnowflake = (ms) => String(BigInt(Math.max(0, Math.floor(ms) - DISCORD_EPOCH)) << 22n);

const PAGE = 25; // the most a search returns
const BULK = 100;
// Discord deletes messages in bulk only when they're under 14 days old (an hour's margin here).
const BULK_AGE_MS = 14 * 24 * 3600e3 - 3600e3;
// A message this new may not be searchable yet, so busy channels are read directly for these.
const FRESH_MS = 15 * 60e3;
const INDEX_WAIT_MS = 5 * 60e3; // how long to wait for Discord to get its search ready
const MAX_PASSES = 3;
const FORUM_TYPES = new Set([15, 16]); // their posts are threads
const GONE = 10008;
const SYSTEM_MESSAGE = 50021;
const NO_ENTRY = new Set([50001, 50013, 10003, 50083]); // can't see it, can't delete there, gone, archived

// since, until: the span to delete, in ms (0: from the start). Never throws: resolves to
// { deleted, skipped, partial, error }. skipped: found but not deletable; partial: Discord was still
// indexing the server, so older ones may be left; error: why it stopped early.
async function deleteMessagesFrom({ rest, guildId, userId, since = 0, until = Date.now(), reason, sleep = sleepFor, now = Date.now }) {
  const result = { deleted: 0, skipped: 0, partial: false, error: null };
  const seen = new Set();
  const closed = new Set(); // channels the bot can't delete in; not asked again
  const waiting = new Map(); // channel id -> messages new enough to delete in bulk

  async function remove(channelId, ids) {
    if (closed.has(channelId)) {
      result.skipped += ids.length;
      return;
    }
    try {
      if (ids.length > 1) await rest.request('POST', `/channels/${channelId}/messages/bulk-delete`, { body: { messages: ids }, reason });
      else await rest.request('DELETE', `/channels/${channelId}/messages/${ids[0]}`, { reason });
      result.deleted += ids.length;
    } catch (err) {
      if (err.code === GONE) return;
      if (NO_ENTRY.has(err.code)) closed.add(channelId);
      else if (err.code !== SYSTEM_MESSAGE) throw err;
      result.skipped += ids.length;
    }
  }

  async function take(message) {
    if (message.author?.id !== userId || seen.has(message.id)) return;
    seen.add(message.id);
    const at = snowflakeTime(message.id);
    if (at < since || at >= until) return;
    if (now() - at > BULK_AGE_MS) return remove(message.channel_id, [message.id]);
    const ids = waiting.get(message.channel_id) || [];
    ids.push(message.id);
    waiting.set(message.channel_id, ids);
    if (ids.length >= BULK) {
      waiting.delete(message.channel_id);
      await remove(message.channel_id, ids);
    }
  }

  async function flush() {
    for (const [channelId, ids] of [...waiting]) {
      waiting.delete(channelId);
      await remove(channelId, ids);
    }
  }

  // The newest messages of channels and threads that were just active.
  async function readFresh() {
    const from = Math.max(since, now() - FRESH_MS);
    if (until <= from) return;
    const channels = await rest.request('GET', `/guilds/${guildId}/channels`);
    const { threads = [] } = (await rest.request('GET', `/guilds/${guildId}/threads/active`).catch(() => null)) || {};
    for (const c of [...channels, ...threads]) {
      if (FORUM_TYPES.has(c.type) || !c.last_message_id || snowflakeTime(c.last_message_id) < from) continue;
      let before;
      for (;;) {
        const page = await rest.request('GET', `/channels/${c.id}/messages`, { query: { limit: 100, before } }).catch((err) => {
          if (NO_ENTRY.has(err.code)) return [];
          throw err;
        });
        for (const m of page) if (snowflakeTime(m.id) >= from) await take({ ...m, channel_id: c.id });
        before = page[page.length - 1]?.id;
        if (page.length < 100 || snowflakeTime(before) < from) break;
      }
    }
  }

  // One search page. The first search in a while can be answered with "not indexed yet, try again".
  async function search(maxId) {
    const giveUp = now() + INDEX_WAIT_MS;
    for (;;) {
      const page = await rest.request('GET', `/guilds/${guildId}/messages/search`, {
        query: { author_id: userId, limit: PAGE, sort_by: 'timestamp', sort_order: 'desc', include_nsfw: true, max_id: maxId, min_id: since ? timeSnowflake(since) : undefined },
      });
      if (page?.code !== 110000) return page || {};
      if (now() >= giveUp) throw new Error("Discord's search isn't ready for this server yet.");
      await sleep(Math.max(2, Number(page.retry_after) || 0) * 1000);
    }
  }

  // Goes through every match, newest first. Returns whether Discord was still indexing the server.
  async function searchAll() {
    let maxId = timeSnowflake(until);
    let indexing = false;
    let empty = 0;
    for (;;) {
      const page = await search(maxId);
      indexing ||= !!page.doing_deep_historical_index;
      const found = (page.messages || []).flat();
      if (!found.length) {
        // A page can come back short, so an empty one with matches left is tried once more.
        if (!page.total_results || ++empty > 1) return indexing;
        await sleep(2000);
        continue;
      }
      empty = 0;
      for (const m of found) await take(m);
      const oldest = found.reduce((a, m) => (BigInt(m.id) < a ? BigInt(m.id) : a), BigInt(found[0].id));
      if (oldest >= BigInt(maxId)) return indexing; // no further back; don't go round in circles
      maxId = String(oldest);
    }
  }

  try {
    await readFresh();
    await flush();
    for (let pass = 1; ; pass++) {
      const indexing = await searchAll();
      await flush();
      if (!indexing) break;
      if (pass === MAX_PASSES) {
        result.partial = true;
        break;
      }
      await sleep(15000);
    }
  } catch (err) {
    // What was already found still goes, unless Discord is refusing everything.
    if (!err.blocked) await flush().catch(() => {});
    result.error = err.code === 50001 || err.code === 50013 ? "The bot can't search this server's messages. It needs Read Message History, Manage Messages and the Message Content Intent." : err.message;
  }
  return result;
}

const count = (n) => `${Number(n).toLocaleString('en-US')} message${n === 1 ? '' : 's'}`;

// What happened, in a sentence or two.
function cleanupText({ deleted, skipped, partial, error }) {
  return [
    `Deleted ${count(deleted)}.`,
    skipped ? `${count(skipped)} couldn't be deleted (the bot needs Manage Messages in those channels).` : null,
    partial ? 'Discord is still indexing this server, so some older ones may be left.' : null,
    error ? `It stopped early: ${error}` : null,
  ]
    .filter(Boolean)
    .join(' ');
}

module.exports = { deleteMessagesFrom, cleanupText, timeSnowflake, snowflakeTime };
