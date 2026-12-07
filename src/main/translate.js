// Auto-translate: when someone writes in a language other than the server's (English by default),
// the bot replies under their message with the language it was in and a translation. Off until the
// owner turns it on for a server. Works in every channel the bot can see, private ticket channels
// included, apart from ones the owner leaves out. Runs in the app while it's open or in the tray, or
// on the mod portal with 24/7 on (server/always.js). Needs the Message Content Intent.
//
// Translators: Google's free web translator (no key; unofficial, so it can be slowed down on a busy
// server), or DeepL with the owner's free API key (official, 500,000 characters a month free).
// English-looking messages are skipped without asking a translator, to save its limits. No Electron.

const MESSAGE_CONTENT = 1 << 15;
// GUILDS, GUILD_MESSAGES and MESSAGE_CONTENT: the text of messages, which translating needs.
const TRANSLATE_INTENTS = (1 << 0) | (1 << 9) | MESSAGE_CONTENT;
const MESSAGE_TYPES = new Set([0, 19]); // a normal message, or a reply
const MAX_IGNORED = 50;
const MAX_TEXT = 1500; // longer messages are translated up to here
const PER_MINUTE = 30; // translations per server a minute, so a raid can't burn the translator
// The languages to translate into (Discord allows 25 choices on a command option).
const TARGETS = { en: 'English', es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian', nl: 'Dutch', pl: 'Polish', ru: 'Russian', uk: 'Ukrainian', tr: 'Turkish', ar: 'Arabic', hi: 'Hindi', id: 'Indonesian', vi: 'Vietnamese', th: 'Thai', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', sv: 'Swedish', da: 'Danish', fi: 'Finnish', el: 'Greek', ro: 'Romanian', tl: 'Filipino' };
const DEEPL_TARGETS = { en: 'EN-US', pt: 'PT-BR', zh: 'ZH-HANS' };

const isId = (v) => /^\d{15,21}$/.test(String(v || ''));
const str = (v, max, fallback = '') => (typeof v === 'string' ? v.trim().slice(0, max) : fallback);

/* ---------- Settings ---------- */
function normalizeSettings(input) {
  const ignored = [...new Set((Array.isArray(input?.ignoreChannels) ? input.ignoreChannels : []).map(String).filter(isId))].slice(0, MAX_IGNORED);
  const names = input?.channelNames && typeof input.channelNames === 'object' ? input.channelNames : {};
  const minLength = Math.round(Number(input?.minLength));
  return {
    guildId: isId(input?.guildId) ? String(input.guildId) : '',
    guildName: str(input?.guildName, 100),
    enabled: !!input?.enabled,
    target: Object.hasOwn(TARGETS, input?.target) ? input.target : 'en',
    ignoreChannels: ignored,
    channelNames: Object.fromEntries(ignored.map((id) => [id, str(names[id], 100)])),
    minLength: Number.isInteger(minLength) && minLength >= 2 && minLength <= 100 ? minLength : 6,
    showOriginal: !!input?.showOriginal,
  };
}

/* ---------- What to translate ---------- */
// The words of a message, without mentions, custom emojis, links, code and markdown.
function cleanText(content) {
  return String(content || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/<a?:\w+:\d+>/g, ' ')
    .replace(/<(@[!&]?|#)\d+>/g, ' ')
    .replace(/<t:\d+(?::\w)?>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_~|>#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Common English words: a message made mostly of these is English and isn't sent anywhere.
const ENGLISH = new Set(
  ('the be to of and a an in that have i it for not on with he as you do at this but his by from they we say her she or will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us is are was were been has had did does am im dont cant its thats yes yeah ok okay hi hey hello thanks thank please lol lmao bro what why where how much many very really too here sorry sure got going gonna wanna need help anyone someone something nothing everyone trade trading pokemon shiny bot queue code link server discord role channel ping mod admin game play playing played done right left still never always maybe probably thing things let lets try trying wait stop start started again yet more less same')
    .split(' '),
);
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]*$/u;

// Whether text already looks like the target language, so no translator is asked. Only English is
// recognised this way; for other targets the translator decides.
function looksLikeTarget(text, target = 'en') {
  if (target !== 'en') return false;
  const letters = text.replace(/[^\p{L}]/gu, '');
  if (!letters) return true; // only numbers, emoji and punctuation
  if (!LATIN.test(text)) return false; // another script (Cyrillic, Arabic, CJK…) is never English
  const words = text.toLowerCase().match(/[\p{L}']+/gu) || [];
  if (!words.length) return true;
  const known = words.filter((w) => ENGLISH.has(w.replace(/'/g, ''))).length;
  // Accented letters English rarely uses tip short messages towards "translate".
  const accents = (text.match(/[áéíóúñãõçàèìòùâêîôûäöüßłśźżćńøåæ¿¡]/giu) || []).length;
  if (words.length <= 3) return known >= 1 && accents === 0;
  return known / words.length >= 0.25 && accents <= words.length / 6;
}

/* ---------- Translators ---------- */
const languageName = (code) => {
  const c = String(code || '').toLowerCase().split(/[-_]/)[0];
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(c) || c.toUpperCase();
  } catch {
    return c.toUpperCase() || 'another language';
  }
};

class TranslateProblem extends Error {}

// Google's free web translator: [[["translated","original",…],…],null,"es",…].
async function googleTranslate(text, target, fetchImpl) {
  const url = `https://translate.googleapis.com/translate_a/single?${new URLSearchParams({ client: 'gtx', sl: 'auto', tl: target, dt: 't', q: text })}`;
  let res;
  try {
    res = await fetchImpl(url, { headers: { Accept: 'application/json' } });
  } catch (err) {
    throw new TranslateProblem(`Couldn't reach Google's translator (${err.cause?.code || err.message}).`);
  }
  if (res.status === 429 || res.status === 403) throw Object.assign(new TranslateProblem("Google's free translator is turning requests away for now (too many). It tries again shortly; adding a free DeepL key on the Auto-translate page avoids this."), { wait: true });
  if (!res.ok) throw new TranslateProblem(`Google's translator answered HTTP ${res.status}.`);
  const body = await res.json().catch(() => null);
  if (!Array.isArray(body) || !Array.isArray(body[0])) throw new TranslateProblem("Google's translator sent something unexpected.");
  return { text: body[0].map((part) => (Array.isArray(part) ? part[0] || '' : '')).join('').trim(), source: String(body[2] || '').toLowerCase() };
}

const deeplHost = (key) => (/:fx$/.test(key) ? 'https://api-free.deepl.com' : 'https://api.deepl.com');

function deeplError(status) {
  if (status === 403) return new TranslateProblem("DeepL didn't accept the API key. Copy it again from your DeepL account (Account → API Keys) and save it on the Auto-translate page.");
  if (status === 456) return Object.assign(new TranslateProblem("This month's free DeepL characters are used up. Translations use Google's free translator until DeepL resets next month."), { quota: true });
  if (status === 429) return Object.assign(new TranslateProblem('DeepL is busy (too many requests). It tries again shortly.'), { wait: true });
  // A language DeepL doesn't translate into: Google does it instead.
  if (status === 400) return Object.assign(new TranslateProblem("DeepL can't translate into that language."), { quota: true });
  return new TranslateProblem(`DeepL answered HTTP ${status}.`);
}

async function deeplTranslate(text, target, key, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(`${deeplHost(key)}/v2/translate`, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ text: [text], target_lang: DEEPL_TARGETS[target] || target.toUpperCase() }),
    });
  } catch (err) {
    throw new TranslateProblem(`Couldn't reach DeepL (${err.cause?.code || err.message}).`);
  }
  if (!res.ok) throw deeplError(res.status);
  const body = await res.json().catch(() => ({}));
  const t = body.translations?.[0];
  if (!t) throw new TranslateProblem('DeepL sent something unexpected.');
  return { text: String(t.text || '').trim(), source: String(t.detected_source_language || '').toLowerCase() };
}

// Checks a DeepL key and says how much of this month's allowance is left.
async function checkDeepLKey(key, fetchImpl) {
  const value = String(key || '').trim();
  if (!/^[\w-]{20,60}(:fx)?$/.test(value)) throw new Error("That doesn't look like a DeepL API key. Copy the Authentication Key from your DeepL account (Account → API Keys); free keys end in :fx.");
  let res;
  try {
    res = await fetchImpl(`${deeplHost(value)}/v2/usage`, { headers: { Authorization: `DeepL-Auth-Key ${value}`, Accept: 'application/json' } });
  } catch (err) {
    throw new Error(`Couldn't reach DeepL (${err.cause?.code || err.message}).`);
  }
  if (!res.ok) throw new Error(deeplError(res.status).message);
  const body = await res.json().catch(() => ({}));
  return { key: value, used: Number(body.character_count) || 0, limit: Number(body.character_limit) || 0 };
}

// Translates with DeepL when there's a key, else Google; DeepL out of characters falls back to Google.
async function translateText(text, target, { deeplKey = '', fetchImpl = fetch } = {}) {
  if (deeplKey) {
    try {
      return { ...(await deeplTranslate(text, target, deeplKey, fetchImpl)), via: 'deepl' };
    } catch (err) {
      if (!err.quota) throw err;
    }
  }
  return { ...(await googleTranslate(text, target, fetchImpl)), via: 'google' };
}

/* ---------- The reply ---------- */
const sameText = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function replyFor(message, result, s) {
  const name = message.member?.nick || message.author.global_name || message.author.username || 'Someone';
  const lines = [result.text.slice(0, 3800)];
  if (s.showOriginal) lines.push('', `> ${cleanText(message.content).slice(0, 180)}${cleanText(message.content).length > 180 ? '…' : ''}`);
  return {
    embeds: [
      {
        color: 0x5b8def,
        author: { name: `🌐 ${name} · translated from ${languageName(result.source)}` },
        description: lines.join('\n'),
        footer: { text: `${languageName(result.source)} → ${TARGETS[s.target]}${result.via === 'deepl' ? ' · DeepL' : ''}` },
      },
    ],
    message_reference: { message_id: message.id, channel_id: message.channel_id, guild_id: message.guild_id, fail_if_not_exists: false },
    allowed_mentions: { parse: [], replied_user: false },
  };
}

/* ---------- The engine ---------- */
// settingsFor(guildId): normalized settings or null. deeplKey(): the saved key or ''.
// report(guildId, problem): the latest problem (null once it works). translated(guildId, source).
function createTranslator({ rest, settingsFor, deeplKey = () => '', fetchImpl = fetch, report = () => {}, translated = () => {}, now = Date.now }) {
  const recent = new Map(); // guildId -> times of this minute's translations
  let pausedUntil = 0; // the translator said "too many": wait a bit

  async function handle(type, d) {
    if (type !== 'MESSAGE_CREATE' || !d?.guild_id || !d.author || d.author.bot || d.webhook_id || !MESSAGE_TYPES.has(d.type ?? 0)) return null;
    const s = settingsFor(d.guild_id);
    if (!s?.enabled || s.ignoreChannels.includes(d.channel_id)) return null;
    const text = cleanText(d.content);
    if (text.replace(/[^\p{L}]/gu, '').length < s.minLength || looksLikeTarget(text, s.target)) return null;
    const at = now();
    if (at < pausedUntil) return null;
    const times = (recent.get(d.guild_id) || []).filter((t) => at - t < 60000);
    if (times.length >= PER_MINUTE) return null;
    times.push(at);
    recent.set(d.guild_id, times);

    let result;
    try {
      result = await translateText(text.slice(0, MAX_TEXT), s.target, { deeplKey: deeplKey(), fetchImpl });
    } catch (err) {
      if (err.wait) pausedUntil = at + 60000;
      report(d.guild_id, err.message);
      return null;
    }
    // The translator says it's already in the target language, or nothing changed.
    if (!result.text || result.source === s.target || result.source.startsWith(`${s.target}-`) || sameText(result.text, text)) return null;
    try {
      await rest.request('POST', `/channels/${d.channel_id}/messages`, { body: replyFor(d, result, s) });
    } catch (err) {
      report(d.guild_id, err.code === 50013 || err.code === 50001 ? "The bot can't post translations in one of your channels. Give it View Channel, Send Messages, Embed Links and Read Message History there, or leave that channel out." : err.message);
      return null;
    }
    report(d.guild_id, null);
    translated(d.guild_id, result.source);
    return result;
  }

  return { handle };
}

module.exports = {
  createTranslator,
  normalizeSettings,
  cleanText,
  looksLikeTarget,
  translateText,
  googleTranslate,
  deeplTranslate,
  checkDeepLKey,
  languageName,
  replyFor,
  TranslateProblem,
  TRANSLATE_INTENTS,
  MESSAGE_CONTENT,
  TARGETS,
  PER_MINUTE,
};
