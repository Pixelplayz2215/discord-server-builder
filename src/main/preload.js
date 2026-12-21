// Narrow bridge between the UI and the main process. Bot tokens never reach the renderer.
const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = new Set([
  'bots:list', 'bots:add', 'bots:refresh', 'bots:update', 'bots:remove', 'bots:reorder',
  'mod:signIn', 'mod:cancelSignIn', 'mod:checkPortal',
  'commands:status', 'commands:enable', 'commands:disable',
  'cases:list', 'cases:warn', 'cases:publicBans', 'cases:createPublicChannel',
  'servers:config', 'raid:saveLockdown', 'raid:ban',
  'backups:list', 'backups:create', 'backups:delete', 'backups:setAuto', 'backups:plan', 'backups:restore', 'backups:export', 'backups:import',
  'logs:get', 'logs:set', 'logs:createChannel', 'logs:test',
  'social:get', 'social:setClientId', 'social:setYouTubeKey', 'social:twitchLoginStart', 'social:twitchLoginWait', 'social:twitchLoginCancel', 'social:twitchLogout', 'social:addInstagram', 'social:removeInstagram', 'social:instagramLogin', 'social:instagramLoginPaste', 'social:instagramLoginCancel', 'social:forgetInstagramApp',
  'social:resolve', 'social:saveAlert', 'social:setEnabled', 'social:removeAlert', 'social:test',
  'rr:list', 'rr:save', 'rr:delete', 'rr:sync',
  'polls:list', 'polls:save', 'polls:end', 'polls:delete', 'polls:emojiColor',
  'welcome:list', 'welcome:save', 'welcome:remove', 'welcome:test', 'welcome:pickBackground', 'welcome:image',
  'tickets:list', 'tickets:save', 'tickets:delete', 'tickets:history', 'tickets:transcript', 'tickets:saveTranscript',
  'stats:list', 'stats:save', 'stats:remove', 'stats:refresh',
  'autoroles:list', 'autoroles:save', 'autoroles:remove', 'autoroles:giveExisting', 'community:status', 'translate:get', 'translate:save', 'translate:remove', 'translate:setKey', 'translate:removeKey', 'translate:test', 'levels:list', 'levels:save', 'levels:remove', 'levels:board', 'levels:syncRoles', 'levels:reset', 'levels:scan', 'levels:stopScan', 'verifylock:plan', 'verifylock:lock', 'verifylock:unlock',
  'announce:list', 'announce:save', 'announce:send', 'announce:update', 'announce:delete', 'announce:pickImage', 'announce:image',
  'giveaways:list', 'giveaways:save', 'giveaways:post', 'giveaways:end', 'giveaways:reroll', 'giveaways:delete', 'giveaways:entries',
  'always:status', 'always:enable', 'always:disable',
  'presence:set', 'rest', 'members:all', 'members:clean', 'channel:purge', 'channel:lock',
  'builder:run', 'builder:clone',
  'templates:list', 'templates:save', 'templates:delete', 'templates:export', 'templates:import',
  'settings:set', 'settings:pickLogo',
  'update:check', 'update:install',
  'open:external', 'app:info',
]);
const EVENTS = new Set(['presence:state', 'builder:event', 'update:progress', 'update:available', 'update:open', 'stats:changed', 'autoroles:progress', 'levels:progress', 'levels:changed', 'translate:changed', 'levels:scan', 'verifylock:progress', 'announce:changed', 'giveaways:changed', 'rr:changed', 'cases:error', 'cases:announceError', 'cases:untold', 'raid:progress', 'backup:event', 'backups:changed', 'social:changed', 'social:instagramLogin', 'polls:changed', 'always:changed']);

contextBridge.exposeInMainWorld('bridge', {
  // Read synchronously so theme.js can style the page before its first paint.
  initialSettings: ipcRenderer.sendSync('settings:initial'),
  // Resolves to { ok, data } or { ok: false, error } — unwrapped by api() in the renderer.
  invoke: (channel, ...args) => {
    if (!INVOKE.has(channel)) return Promise.resolve({ ok: false, error: { message: `Blocked channel ${channel}` } });
    return ipcRenderer.invoke(channel, ...args);
  },
  on: (channel, callback) => {
    if (!EVENTS.has(channel)) return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
