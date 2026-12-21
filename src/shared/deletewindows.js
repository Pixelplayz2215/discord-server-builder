// How far back to delete someone's messages when they're kicked or banned: the choices in the app and
// in /kick and /ban, and which part of each Discord does itself.
// Loaded with require() in main and the portal, and as a plain <script> in the renderer, where it
// defines window.DeleteWindows.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DeleteWindows = api;
})(typeof self !== 'undefined' ? self : this, () => {
  const HOUR = 3600;
  const DAY = 24 * HOUR;
  const ALL = -1;
  // A ban can delete up to 7 days of messages by itself. Anything older, and everything after a kick,
  // is found and deleted by the bot (src/main/cleanup.js).
  const BAN_MAX = 7 * DAY;
  const CHOICES = [
    ["Don't delete any", 0],
    ['Past hour', HOUR],
    ['Past 6 hours', 6 * HOUR],
    ['Past 24 hours', DAY],
    ['Past 3 days', 3 * DAY],
    ['Past 7 days', BAN_MAX],
    ['Past 2 weeks', 14 * DAY],
    ['Past month', 30 * DAY],
    ['Past 3 months', 90 * DAY],
    ['Past 6 months', 180 * DAY],
    ['Past year', 365 * DAY],
    ['All time', ALL],
  ];

  const isChoice = (value) => CHOICES.some(([, v]) => v === value);
  const labelOf = (value) => CHOICES.find(([, v]) => v === value)?.[0] || '';
  // "their messages from the past month", "all their messages"
  const describe = (value) => (value === ALL ? 'all their messages' : `their messages from the ${labelOf(value).toLowerCase()}`);

  // The seconds to give Discord with a ban.
  const banSeconds = (value) => (value === ALL ? BAN_MAX : Math.min(Math.max(0, value), BAN_MAX));

  // The time span (ms) left for the bot to delete after a 'kick' or 'ban', or null when there's none.
  function botSpan(value, kind, now = Date.now()) {
    if (!value || (kind === 'ban' && value !== ALL && value <= BAN_MAX)) return null;
    // A few minutes' overlap with what the ban deletes, so nothing falls in between.
    return { since: value === ALL ? 0 : now - value * 1000, until: kind === 'ban' ? now - (BAN_MAX - 300) * 1000 : now };
  }

  return { CHOICES, ALL, BAN_MAX, isChoice, labelOf, describe, banSeconds, botSpan };
});
