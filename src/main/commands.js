// Slash commands for moderators, /announce, /giveaway and /reactionroles for staff, and /poll, /rank,
// /leaderboard and /translate (plus Reply in their language on messages) for everyone, answered by the mod portal (server/interactions.js). The app registers them on the
// owner's bot; the portal handles them with the same permission rules as the app.
const PERMS = {
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_MESSAGES: 1n << 13n,
  MANAGE_ROLES: 1n << 28n,
  MODERATE_MEMBERS: 1n << 40n,
};
const { TARGETS: TRANSLATE_TARGETS } = require('./translate');
const DeleteWindows = require('../shared/deletewindows');

const MESSAGE_COMMAND = 3; // a command in a message's right-click menu (Apps)
const REPLY_TRANSLATED = 'Reply in their language';
const OPTION = { STRING: 3, INTEGER: 4, BOOLEAN: 5, USER: 6, CHANNEL: 7, ROLE: 8 };
const MAX_ROLE_PAIRS = 8; // a command has at most 25 options: the message and 8 × (emoji, role, text)
const CHANNEL = { TEXT: 0, VOICE: 2, ANNOUNCEMENT: 5, STAGE: 13, FORUM: 15 };

const choices = (pairs) => pairs.map(([name, value]) => ({ name, value }));
const DURATIONS = choices([['60 seconds', 60], ['5 minutes', 300], ['10 minutes', 600], ['1 hour', 3600], ['6 hours', 21600], ['1 day', 86400], ['1 week', 604800]]);
const DELETE_WINDOWS = choices(DeleteWindows.CHOICES);
const SLOWMODES = choices([['Off', 0], ['5 seconds', 5], ['10 seconds', 10], ['30 seconds', 30], ['1 minute', 60], ['5 minutes', 300], ['15 minutes', 900], ['1 hour', 3600], ['6 hours', 21600]]);
const labelFor = (list, value) => list.find((c) => c.value === Number(value))?.name || String(value);

const user = (name, description) => ({ type: OPTION.USER, name, description, required: true });
const reason = (description = 'Why (shown in the audit log and #mod-cases)', required = false) => ({ type: OPTION.STRING, name: 'reason', description, required, max_length: 400 });
const deleteMessages = { type: OPTION.INTEGER, name: 'delete_messages', description: 'Also delete their messages, going back this far (default: none)', choices: DELETE_WINDOWS };
const channel = (types) => ({ type: OPTION.CHANNEL, name: 'channel', description: 'Which channel (default: this one)', channel_types: types });
const LOCKABLE = [CHANNEL.TEXT, CHANNEL.VOICE, CHANNEL.ANNOUNCEMENT, CHANNEL.STAGE, CHANNEL.FORUM];
// /poll's emoji boxes suggest the server's own emojis and standard ones as you type.
const pollEmoji = (n, required) => ({ type: OPTION.STRING, name: `emoji${n}`, description: `Emoji for option ${n} (type to search, server emojis too)`, required, autocomplete: true, max_length: 100 });
const pollOption = (n, required) => ({ type: OPTION.STRING, name: `option${n}`, description: `Option ${n}`, required, max_length: 55 });
// The parts of a card /announce and /giveaway share. Command boxes are one line, so \n starts a new one.
const ping = { type: OPTION.ROLE, name: 'ping', description: 'A role to ping (@everyone works too)' };
const cardFields = [1, 2].flatMap((n) => [
  { type: OPTION.STRING, name: `field${n}_title`, description: `Field ${n} title`, max_length: 256 },
  { type: OPTION.STRING, name: `field${n}_text`, description: `Field ${n} text (\\n for a new line)`, max_length: 1024 },
]);
const sideBySide = { type: OPTION.BOOLEAN, name: 'side_by_side', description: 'Show the two fields side by side (default: yes)' };
const rolePair = (n) => [
  { type: OPTION.STRING, name: `emoji${n}`, description: `Emoji for role ${n} (type to search, server emojis too)`, required: n === 1, autocomplete: true, max_length: 100 },
  { type: OPTION.ROLE, name: `role${n}`, description: `Role ${n}`, required: n === 1 },
  { type: OPTION.STRING, name: `text${n}`, description: `Text shown next to role ${n} (optional)`, max_length: 100 },
];

// default_member_permissions hides a command from members without that permission (null: everyone).
// Server admins can change who sees it under Server Settings → Integrations; the portal checks
// permissions either way.
const command = (name, description, need, options) => ({
  name,
  description,
  default_member_permissions: need == null ? null : String(need),
  contexts: [0],
  integration_types: [0],
  options,
});

const COMMANDS = [
  command('warn', 'Warn a member. They get the reason in a DM and it is recorded as a case.', PERMS.MODERATE_MEMBERS, [
    user('member', 'Who to warn'),
    reason('What they did (they will see this)', true),
  ]),
  command('timeout', "Time out a member so they can't chat or join voice", PERMS.MODERATE_MEMBERS, [
    user('member', 'Who to time out'),
    { type: OPTION.INTEGER, name: 'duration', description: 'How long', required: true, choices: DURATIONS },
    reason(),
  ]),
  command('untimeout', "End a member's timeout", PERMS.MODERATE_MEMBERS, [user('member', 'Whose timeout to end'), reason()]),
  command('kick', 'Kick a member from the server', PERMS.KICK_MEMBERS, [user('member', 'Who to kick'), reason(), deleteMessages]),
  command('ban', 'Ban a member, or anyone by user ID', PERMS.BAN_MEMBERS, [
    user('member', 'Who to ban (you can paste a user ID)'),
    reason(),
    deleteMessages,
  ]),
  command('unban', 'Lift a ban', PERMS.BAN_MEMBERS, [user('user', 'Who to unban (paste their user ID)'), reason()]),
  command('cases', "Show a member's warnings and moderation history", PERMS.MODERATE_MEMBERS, [user('member', 'Whose history to show')]),
  command('purge', 'Delete recent messages in this channel', PERMS.MANAGE_MESSAGES, [
    { type: OPTION.INTEGER, name: 'count', description: 'How many messages (1-500)', required: true, min_value: 1, max_value: 500 },
    reason(),
  ]),
  command('lock', 'Stop members sending messages in a channel', PERMS.MANAGE_CHANNELS, [channel(LOCKABLE), reason()]),
  command('unlock', 'Let members send messages in a channel again', PERMS.MANAGE_CHANNELS, [channel(LOCKABLE), reason()]),
  command('slowmode', 'Set how often members can send messages in a channel', PERMS.MANAGE_CHANNELS, [
    { type: OPTION.INTEGER, name: 'interval', description: 'Time between messages', required: true, choices: SLOWMODES },
    channel([CHANNEL.TEXT, CHANNEL.VOICE, CHANNEL.FORUM]),
  ]),
  command('poll', 'Post a poll members vote on by reacting', null, [
    { type: OPTION.STRING, name: 'message', description: 'The question', required: true, max_length: 256 },
    pollEmoji(1, true),
    pollOption(1, true),
    pollEmoji(2, true),
    pollOption(2, true),
    pollEmoji(3, false),
    pollOption(3, false),
    pollEmoji(4, false),
    pollOption(4, false),
  ]),
  command('announce', 'Post an announcement card in this channel', PERMS.MANAGE_MESSAGES, [
    { type: OPTION.STRING, name: 'text', description: 'What it says (\\n for a new line)', required: true, max_length: 4000 },
    { type: OPTION.STRING, name: 'title', description: 'A title above it', max_length: 256 },
    ping,
    ...cardFields,
    sideBySide,
  ]),
  command('giveaway', 'Start a giveaway here: members enter by reacting, and the bot picks the winners', PERMS.MANAGE_MESSAGES, [
    { type: OPTION.STRING, name: 'prize', description: 'What they can win', required: true, max_length: 200 },
    { type: OPTION.STRING, name: 'ends_in', description: 'How long members can enter, e.g. 30m, 2h, 1d 12h or 1w', required: true, max_length: 40 },
    { type: OPTION.INTEGER, name: 'winners', description: 'How many win (default 1)', min_value: 1, max_value: 20 },
    { type: OPTION.STRING, name: 'text', description: 'Text on the card (\\n for a new line)', max_length: 2000 },
    { type: OPTION.STRING, name: 'emoji', description: 'Emoji members react with to enter (default 🎉, server emojis too)', autocomplete: true, max_length: 100 },
    { type: OPTION.ROLE, name: 'role', description: 'Only members with this role can win' },
    ping,
    ...cardFields,
    sideBySide,
  ]),
  command('reactionroles', 'Post a message members react to, to give themselves roles', PERMS.MANAGE_ROLES, [
    { type: OPTION.STRING, name: 'message', description: 'What the message says (\\n for a new line)', required: true, max_length: 2000 },
    ...Array.from({ length: MAX_ROLE_PAIRS }, (_, i) => rolePair(i + 1)).flat(),
  ]),
  command('rank', "See your level and XP, or another member's", null, [{ type: OPTION.USER, name: 'member', description: 'Whose level (default: yours)' }]),
  command('leaderboard', "See who has the most XP in this server", null, []),
  command('translate', 'Send a message translated into another language (type it in any language)', null, [
    { type: OPTION.STRING, name: 'text', description: 'What to say, in any language', required: true, max_length: 1000 },
    { type: OPTION.STRING, name: 'language', description: 'The language to send it in', required: true, choices: Object.entries(TRANSLATE_TARGETS).map(([value, name]) => ({ name, value })) },
    { type: OPTION.STRING, name: 'reply_to', description: 'A message in this channel to reply to (its link or ID)', max_length: 200 },
  ]),
  // Right-click a message → Apps: reply to it in the language it was written in.
  { type: MESSAGE_COMMAND, name: REPLY_TRANSLATED, default_member_permissions: null, contexts: [0], integration_types: [0] },
];
const NAMES = new Set(COMMANDS.map((c) => c.name));

// Creating a command with an existing name updates it, so this adds or refreshes these commands
// without touching any other commands the bot has.
async function registerCommands(rest, appId) {
  for (const def of COMMANDS) await rest.request('POST', `/applications/${appId}/commands`, { body: def });
}

// How many of the bot's registered commands differ from these (an option or choice was added since).
const shapeOf = (c) => JSON.stringify((c.options || []).map((o) => [o.name, (o.choices || []).map((ch) => [ch.name, ch.value])]));
const countOutdated = (registered) => COMMANDS.filter((def) => registered.some((c) => c.name === def.name && shapeOf(c) !== shapeOf(def))).length;

async function removeCommands(rest, appId) {
  const existing = await rest.request('GET', `/applications/${appId}/commands`);
  for (const c of existing) if (NAMES.has(c.name)) await rest.request('DELETE', `/applications/${appId}/commands/${c.id}`);
}

module.exports = { COMMANDS, NAMES, REPLY_TRANSLATED, MESSAGE_COMMAND, DURATIONS, DELETE_WINDOWS, SLOWMODES, MAX_ROLE_PAIRS, labelFor, registerCommands, removeCommands, countOutdated };
