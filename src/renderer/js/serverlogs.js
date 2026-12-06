// Server logs settings, shown at the top of the Logs tab for owners: which events the bot posts to a
// log channel while the app runs (it can stay in the tray to log around the clock).

const LOG_EVENTS = [
  ['members', 'Joins and leaves', 'New accounts are flagged.', 'members'],
  ['moderation', 'Bans, timeouts, and nickname and role changes', null, null],
  ['messages', 'Deleted and edited messages', 'Shows what the message said.', 'content'],
  ['server', 'Channels and roles created, deleted or renamed', null, null],
];

const ServerLogs = {
  async load(ctx) {
    const { srv } = ctx;
    srv.logsLoading = true;
    try {
      srv.logs = await api('logs:get', ctx.botId, ctx.guildId);
      srv.logsError = null;
    } catch (err) {
      srv.logsError = err.message;
    }
    srv.logsLoading = false;
    ctx.rerender();
  },

  async save(ctx, patch) {
    const { srv } = ctx;
    const next = { ...srv.logs.config, ...patch, events: { ...srv.logs.config.events, ...patch.events } };
    try {
      srv.logs = await api('logs:set', ctx.botId, ctx.guildId, next);
    } catch (err) {
      toastError(err);
    }
    ctx.rerender();
  },

  card(ctx) {
    const { srv } = ctx;
    if (!srv.logs && !srv.logsLoading && !srv.logsError) ServerLogs.load(ctx);
    const on = !!srv.logs?.config.enabled;
    const head = (control) =>
      h(
        'div',
        { class: 'srv-tile-top' },
        iconTile('list', on ? 'ok' : 'mid'),
        h('div', { class: 'grow' }, h('h3', null, 'Server logs'), h('p', { class: 'srv-table-sub' }, 'The bot posts what happens here to a log channel.')),
        control,
      );
    if (srv.logsError) return h('section', { class: 'card srv-logs' }, head(null), h('div', { class: 'callout warn' }, icon('alert'), h('div', null, srv.logsError)));
    if (!srv.logs) return h('section', { class: 'card srv-logs' }, head(null), h('div', { class: 'skeleton', style: { height: '120px' } }));

    const { config, intents, connection, lastError } = srv.logs;
    const textChannels = srv.channels.filter((c) => c.type === 0).sort((a, b) => a.position - b.position);
    const channelPick = selectEl([['', 'Pick a channel…'], ...textChannels.map((c) => [c.id, `#${c.name}`])], config.channelId || '', (v) => ServerLogs.save(ctx, { channelId: v || null }));
    const createBtn = h('button', { class: 'btn sm' }, icon('plus'), 'Create #server-logs');
    createBtn.addEventListener(
      'click',
      withBusy(createBtn, async () => {
        const channel = await api('logs:createChannel', ctx.botId, ctx.guildId);
        srv.channels = [...srv.channels, channel];
        toast('Created #server-logs (only mods can see it)');
        await ServerLogs.save(ctx, { channelId: channel.id });
      }),
    );
    const testBtn = h('button', { class: 'btn sm', disabled: !config.channelId }, icon('send'), 'Send a test message');
    testBtn.addEventListener(
      'click',
      withBusy(testBtn, async () => {
        await api('logs:test', ctx.botId, ctx.guildId);
        toast('Test message sent');
      }),
    );

    const missing = [];
    if (!intents.members && (config.events.members || config.events.moderation)) missing.push(['Server Members Intent', 'joins, leaves and member changes']);
    if (!intents.content && config.events.messages) missing.push(['Message Content Intent', 'the text of deleted and edited messages']);

    const live = { online: 'Connected', invisible: 'Connected (bot shown as offline)', connecting: 'Connecting…', error: connection.detail || 'Connection problem', offline: 'Not connected' }[connection.state] || connection.state;

    const ok = ['online', 'invisible'].includes(connection.state);
    return h(
      'section',
      { class: `card srv-logs ${config.enabled ? 'on' : 'off'}` },
      head(switchEl(config.enabled, (v) => ServerLogs.save(ctx, { enabled: v }), 'Log this server')),
      h(
        'div',
        { class: 'stack' },
        h('p', { class: 'srv-note' }, 'Runs while this app is running. With the close button set to keep the app in the tray, it logs around the clock.'),
        h('div', { class: 'field' }, h('label', null, 'Log channel'), h('div', { class: 'srv-inline-form' }, h('div', { class: 'grow', style: { minWidth: '180px', maxWidth: '320px' } }, channelPick), createBtn, testBtn)),
        h(
          'div',
          { class: 'srv-toggle-grid' },
          LOG_EVENTS.map(([key, label, hint]) =>
            h(
              'div',
              { class: `srv-toggle-tile ${config.events[key] ? 'on' : ''}` },
              h('div', { class: 'grow' }, h('b', null, label), hint ? h('small', null, hint) : null),
              switchEl(config.events[key], (v) => ServerLogs.save(ctx, { events: { [key]: v } })),
            ),
          ),
        ),
        missing.length
          ? h(
              'div',
              { class: 'callout warn' },
              icon('alert'),
              h(
                'div',
                { class: 'grow' },
                missing.map(([intent, what]) => h('div', null, h('b', null, `${intent} is off, `), `so ${what} can't be logged.`)),
                h('div', { class: 'subtle', style: { marginTop: '4px' } }, 'Turn it on in the Developer Portal (Bot tab), then press Refresh on the bot\'s page.'),
              ),
              h('button', { class: 'btn sm', onclick: () => openExternal(`https://discord.com/developers/applications/${ctx.bot.appId || ctx.bot.id}/bot`) }, icon('external'), 'Open bot settings'),
            )
          : null,
        config.enabled
          ? h(
              'div',
              { class: 'stat-line srv-logs-status' },
              h('span', { class: `badge ${ok ? 'ok' : 'coral'}` }, h('span', { class: `status-dot ${ok ? 'online' : connection.state === 'connecting' ? 'connecting' : 'error'}` }), live),
              lastError ? h('span', { class: 'badge coral', title: lastError }, icon('alert'), `Last post failed: ${lastError}`) : null,
            )
          : null,
      ),
    );
  },
};
