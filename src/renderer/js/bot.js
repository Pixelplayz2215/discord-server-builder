// A bot's own page (no server picked): who it is, its servers, presence, privileged intents, the
// invite link and removing it; for a moderator, their portal sign-in. Servers are in the sidebar's
// switcher; a server's pages are drawn by ServerPage inside #bot-main.

const INVITE_PRESETS = [
  ['8', 'Administrator (recommended)'],
  [String((1n << 28n) | (1n << 4n) | (1n << 5n) | (1n << 1n) | (1n << 2n) | (1n << 40n) | (1n << 13n) | (1n << 7n) | (1n << 10n) | (1n << 11n) | (1n << 16n) | (1n << 27n)), 'Builder + moderation (no admin)'],
  [String((1n << 1n) | (1n << 2n) | (1n << 40n) | (1n << 13n) | (1n << 7n) | (1n << 10n) | (1n << 11n) | (1n << 16n) | (1n << 27n)), 'Moderation only'],
];

const inviteUrl = (bot, permissions) =>
  `https://discord.com/oauth2/authorize?client_id=${bot.appId || bot.id}&permissions=${permissions}&scope=bot%20applications.commands`;

const BotPage = {
  render(bot) {
    const view = App.view(bot.id);
    if (!view.guilds && !view.loadingGuilds) BotPage.loadGuilds(bot.id);
    // v2: the app's sidebar lists the servers (and the switcher), so this is only the page itself.
    return h('div', { class: 'bot-main', id: 'bot-main' }, BotPage.mainContent(bot, view));
  },

  mainContent(bot, view) {
    if (view.guildId) return ServerPage.render(bot, view);
    return bot.type === 'mod' ? BotPage.modDashboard(bot, view) : BotPage.dashboard(bot, view);
  },

  async loadGuilds(botId) {
    const view = App.view(botId);
    view.loadingGuilds = true;
    try {
      view.guilds = await rest(botId, 'GET', '/users/@me/guilds', { query: { with_counts: true } });
      view.guildsError = null;
    } catch (err) {
      view.guildsError = err.message;
      view.guilds = view.guilds || [];
    } finally {
      view.loadingGuilds = false;
    }
    Switcher.refresh();
    App.renderSidebar();
    if (App.isShowing(botId) && !view.guildId) App.renderMain();
    HomePage.refreshBots(); // the bot cards on Bots & setup show each bot's servers
  },

  renderSidebar() {
    App.renderSidebar();
  },

  // A server's dashboard, or (guildId null) the bot's own page.
  openGuild(botId, guildId) {
    if (guildId) App.openServer(botId, guildId);
    else App.openBot(botId);
  },

  /* ---------- Page pieces ---------- */

  // The header: avatar and status, name, tags, the main actions and the bot's numbers.
  hero(bot, view, actions) {
    const mod = bot.type === 'mod';
    const guilds = view.guilds;
    const members = guilds ? guilds.reduce((sum, g) => sum + (g.approximate_member_count || 0), 0) : null;
    const intents = bot.intents || {};
    const num = (value, label) => h('div', { class: 'botp-num' }, h('span', { class: 'num' }, value), h('small', null, label));
    return h(
      'header',
      { class: 'botp-hero' },
      h(
        'div',
        { class: 'botp-avatar' },
        h('img', { class: 'avatar', src: userAvatar(bot, 256), width: 76, height: 76, alt: '' }),
        h('span', { class: `status-dot ${App.presenceClass(bot.id)}`, 'data-presence': bot.id }),
      ),
      h(
        'div',
        { class: 'botp-who' },
        h(
          'div',
          { class: 'botp-tags' },
          h('span', { class: `badge ${mod ? 'peri' : 'blue'}` }, icon(mod ? 'shield' : 'bot'), mod ? 'Moderator' : 'Bot'),
          bot.publicBot === true ? h('span', { class: 'badge gold', title: 'Anyone with its invite link can add it to their server' }, 'Public bot') : null,
          mod ? h('span', { class: 'badge' }, 'Signed in with Discord') : null,
        ),
        h('h1', { class: 'ellipsis', title: displayName(bot) }, displayName(bot)),
        h(
          'div',
          { class: 'botp-meta' },
          h('span', { class: 'botp-state' }, h('span', { class: `status-dot ${App.presenceClass(bot.id)}`, 'data-presence': bot.id }), h('span', { class: 'ellipsis', 'data-presence-text': bot.id }, App.presenceLabel(bot.id))),
          h('span', { class: 'ellipsis' }, `@${bot.username}`),
          mod ? null : h('button', { class: 'botp-id', title: 'Copy ID', onclick: () => copyText(bot.id, 'Bot ID copied') }, h('span', { class: 'mono' }, bot.id), icon('copy')),
        ),
        actions?.length ? h('div', { class: 'row wrap botp-actions' }, actions) : null,
      ),
      h(
        'div',
        { class: 'botp-nums' },
        num(guilds ? fmtNum(guilds.length) : '…', guilds?.length === 1 ? 'server' : 'servers'),
        num(members != null ? fmtNum(members) : '…', 'members reached'),
        mod ? null : num(`${[intents.members, intents.content, intents.presence].filter(Boolean).length}/3`, 'intents on'),
      ),
    );
  },

  // A settings section: what it is on the left, its controls on the right.
  section(title, description, body, { action = null, danger = false } = {}) {
    return h(
      'section',
      { class: `botp-section ${danger ? 'danger' : ''}` },
      h('div', { class: 'botp-section-info' }, h('div', { class: 'botp-section-title' }, h('h3', null, title), action), description ? h('p', null, description) : null),
      h('div', { class: 'botp-section-body' }, body),
    );
  },

  // Dashboard for a moderator who signed in through a mod portal (no bot token on this PC).
  modDashboard(bot, view) {
    const portalBot = bot.portalBot;
    const recheck = h('button', { class: 'btn sm' }, icon('refresh'), 'Check sign-in');
    recheck.addEventListener(
      'click',
      withBusy(recheck, async () => {
        App.upsertBot(await api('bots:refresh', bot.id));
        App.render();
        toast('Still signed in');
      }),
    );
    const rule = (ic, text) => h('li', { class: 'botp-rule' }, h('span', { class: 'botp-rule-icon' }, icon(ic)), h('span', null, text));

    return h(
      'div',
      { class: 'botp' },
      h(
        'div',
        { class: 'botp-inner' },
        BotPage.hero(bot, view, [recheck]),
        BotPage.section('Servers', 'Servers where you have Kick, Ban or Timeout permission. Click one to moderate it.', BotPage.serversList(bot, view), { action: BotPage.refreshBtn(bot) }),
        BotPage.section(
          'Mod portal',
          'You signed in through your server owner’s portal. It keeps the bot token; this PC never sees it.',
          h(
            'div',
            { class: 'card' },
            h(
              'dl',
              { class: 'kv botp-kv' },
              h('dt', null, 'Portal'),
              h('dd', { class: 'mono', title: bot.portalUrl }, bot.portalUrl),
              h('dt', null, 'Bot'),
              h('dd', null, portalBot ? h('span', { class: 'row', style: { gap: '8px' } }, h('img', { class: 'avatar', src: userAvatar(portalBot, 64), width: 22, height: 22, alt: '' }), h('span', { class: 'ellipsis' }, displayName(portalBot))) : '—'),
              h('dt', null, 'Signed in as'),
              h('dd', null, `${displayName(bot)} (@${bot.username})`),
            ),
          ),
        ),
        BotPage.section(
          'What you can do',
          'The same rules Discord itself uses.',
          h(
            'ul',
            { class: 'card botp-rules' },
            rule('users', 'Servers where you have Kick, Ban or Timeout permission show up here and in the server switcher.'),
            rule('check', 'Each action needs the same Discord permission it would need in Discord itself.'),
            rule('crown', 'You can only act on members ranked below you, never on the owner.'),
            rule('list', 'Your actions are signed with your name in the server\'s audit log.'),
            rule('lock', 'The Builder and server settings stay with the server owner.'),
          ),
        ),
        BotPage.section(
          'Sign out',
          'Remove your mod sign-in from this PC.',
          h('div', { class: 'card botp-danger' }, h('p', { class: 'muted grow' }, 'You can sign in with Discord again any time from Bots & setup.'), h('button', { class: 'btn', onclick: () => BotPage.removeBot(bot) }, icon('logOut'), 'Sign out')),
        ),
      ),
    );
  },

  refreshBtn(bot) {
    const btn = h('button', { class: 'icon-btn', title: 'Refresh servers' }, icon('refresh'));
    btn.addEventListener('click', () => {
      btn.disabled = true;
      BotPage.loadGuilds(bot.id);
    });
    return btn;
  },

  // The bot's servers as rows; clicking one opens its dashboard.
  serversList(bot, view) {
    const mod = bot.type === 'mod';
    const guilds = view.guilds;
    if (!guilds) return h('div', { class: 'card flush botp-servers' }, [1, 2, 3].map(() => h('div', { class: 'botp-server' }, h('div', { class: 'skeleton', style: { width: '36px', height: '36px' } }), h('div', { class: 'skeleton', style: { height: '14px', width: '40%' } }))));
    if (!guilds.length) {
      return h(
        'div',
        { class: 'card' },
        h(
          'div',
          { class: 'empty' },
          icon('server'),
          h('h3', null, mod ? 'No servers to moderate' : 'No servers yet'),
          h('p', null, view.guildsError || (mod ? 'Ask the server owner to give you Kick, Ban or Timeout permission.' : 'Invite the bot to a server you manage. It will appear here.')),
          mod ? null : h('button', { class: 'btn primary', onclick: () => openExternal(inviteUrl(bot, '8')) }, icon('userPlus'), 'Invite to a server'),
        ),
      );
    }
    const cur = App.current;
    return h(
      'div',
      { class: 'card flush botp-servers' },
      guilds.map((g) =>
        h(
          'button',
          { class: 'botp-server', onclick: () => App.openServer(bot.id, g.id) },
          guildIcon(g, 36),
          h('span', { class: 'botp-server-name' }, h('b', { class: 'ellipsis' }, g.name), h('small', { class: 'subtle ellipsis' }, `${fmtNum(g.approximate_member_count)} members${g.owner ? ' · bot owns it' : ''}`)),
          cur?.botId === bot.id && cur.guildId === g.id ? h('span', { class: 'badge blue' }, 'Current') : null,
          icon('chevronRight'),
        ),
      ),
    );
  },

  dashboard(bot, view) {
    const intents = bot.intents || {};
    const intentsOn = [intents.members, intents.content, intents.presence].filter(Boolean).length;
    return h(
      'div',
      { class: 'botp' },
      h(
        'div',
        { class: 'botp-inner' },
        BotPage.hero(bot, view, [
          h('button', { class: 'btn primary', onclick: () => openExternal(inviteUrl(bot, '8')) }, icon('userPlus'), 'Invite to a server'),
          h('button', { class: 'btn ghost', onclick: () => openExternal(`https://discord.com/developers/applications/${bot.appId || bot.id}/bot`) }, icon('external'), 'Developer Portal'),
        ]),
        BotPage.section('Servers', `Where ${displayName(bot)} is. Click one to open its dashboard.`, BotPage.serversList(bot, view), { action: BotPage.refreshBtn(bot) }),
        BotPage.section('Online presence', 'How the bot shows up in Discord while this app is open.', BotPage.presencePanel(bot)),
        BotPage.section('Privileged intents', 'Switches on the Developer Portal that let the bot see more.', BotPage.intentsPanel(bot), {
          action: h('span', { class: `badge ${intents.members ? 'ok' : 'coral'}` }, `${intentsOn} of 3 on`),
        }),
        BotPage.section('Invite link', 'Add the bot to another server you manage. Pick how much it may do.', BotPage.invitePanel(bot)),
        BotPage.section(
          'Remove this bot',
          'Forget its token on this PC.',
          h('div', { class: 'card botp-danger' }, h('p', { class: 'muted grow' }, 'Forget the token and remove this bot from the app. The bot stays in its servers.'), h('button', { class: 'btn danger', onclick: () => BotPage.removeBot(bot) }, icon('trash'), 'Remove bot')),
          { danger: true },
        ),
      ),
    );
  },

  // Used by the server pages' stat rows too.
  stat(value, label) {
    return h('div', { class: 'stat' }, h('div', { class: 'stat-value' }, value), h('div', { class: 'stat-label' }, label));
  },

  presencePanel(bot) {
    const presence = { enabled: true, status: 'online', text: '', ...bot.presence };
    let enabled = presence.enabled;
    let status = ['online', 'idle', 'dnd'].includes(presence.status) ? presence.status : 'online';
    const textInput = h('input', { class: 'input', placeholder: 'e.g. Building servers ✨', maxlength: 128, value: presence.text || '' });
    const statuses = [['online', 'Online'], ['idle', 'Idle'], ['dnd', 'Do Not Disturb']];
    const segBtns = statuses.map(([id, label]) =>
      h('button', { type: 'button', class: 'seg-btn', 'data-status': id, onclick: () => { status = id; sync(); } }, h('span', { class: `botp-dot ${id}` }), label),
    );

    // A live look at the bot in Discord's member list (Discord's colours, whatever the app theme).
    const pvDot = h('span', { class: 'botp-pv-dot' });
    const pvText = h('div', { class: 'botp-pv-text ellipsis' });
    const preview = h(
      'div',
      { class: 'rr-preview botp-pv' },
      h('div', { class: 'botp-pv-label' }, 'In the member list'),
      h(
        'div',
        { class: 'botp-pv-row' },
        h('div', { class: 'botp-pv-av' }, h('img', { src: userAvatar(bot, 64), width: 32, height: 32, alt: '' }), pvDot),
        h('div', { class: 'botp-pv-who' }, h('div', { class: 'botp-pv-name' }, h('span', { class: 'ellipsis' }, displayName(bot)), h('span', { class: 'botp-pv-tag' }, 'APP')), pvText),
      ),
    );
    const sync = () => {
      for (const b of segBtns) b.classList.toggle('active', b.dataset.status === status);
      pvDot.dataset.status = enabled ? status : 'offline';
      preview.classList.toggle('off', !enabled);
      const text = textInput.value.trim();
      pvText.textContent = enabled ? text : 'Offline';
      pvText.hidden = enabled && !text;
    };
    textInput.addEventListener('input', sync);

    const save = async (on) => {
      const next = { enabled: on, status, text: textInput.value.trim() };
      try {
        const updated = await api('presence:set', bot.id, next);
        App.upsertBot(updated);
        App.presence[bot.id] = { state: on ? (App.presence[bot.id]?.state === 'online' ? 'online' : 'connecting') : 'offline' };
        App.updatePresence(bot.id);
        toast(on ? 'Presence updated' : 'Bot set offline');
      } catch (err) {
        toastError(err);
      }
    };
    const apply = h('button', { class: 'btn', onclick: () => { enabled = true; sw.querySelector('input').checked = true; sync(); save(true); } }, icon('check'), 'Apply');
    const sw = switchEl(enabled, (on) => {
      enabled = on;
      sync();
      save(on);
    });
    sync();

    return h(
      'div',
      { class: 'card botp-presence' },
      h('div', { class: 'botp-toggle' }, h('div', { class: 'grow' }, h('b', null, 'Show the bot as online'), h('small', { class: 'subtle' }, 'Keeps the bot showing as online in Discord while this app is open.')), sw),
      h(
        'div',
        { class: 'botp-presence-grid' },
        h('div', { class: 'stack' }, field('Status', h('div', { class: 'seg botp-seg' }, segBtns)), field('Custom status', textInput), h('div', null, apply)),
        preview,
      ),
    );
  },

  intentsPanel(bot) {
    const intents = bot.intents || {};
    const row = (on, name, why) =>
      h(
        'div',
        { class: `botp-intent ${on ? 'on' : ''}` },
        h('span', { class: 'botp-intent-icon' }, icon(on ? 'check' : 'x')),
        h('div', { class: 'grow' }, h('b', null, name), h('small', { class: 'subtle' }, why)),
        h('span', { class: `badge ${on ? 'ok' : ''}` }, on ? 'On' : 'Off'),
      );
    const recheck = h('button', { class: 'btn sm' }, icon('refresh'), 'Re-check');
    recheck.addEventListener(
      'click',
      withBusy(recheck, async () => {
        App.upsertBot(await api('bots:refresh', bot.id));
        App.renderMain();
        App.renderRail();
        toast('Bot info refreshed');
      }),
    );
    return h(
      'div',
      { class: 'card flush' },
      row(intents.members, 'Server Members Intent', 'Required for the Members list.'),
      row(intents.content, 'Message Content Intent', 'Optional — only for reading message text.'),
      row(intents.presence, 'Presence Intent', 'Optional — online status of members.'),
      h(
        'div',
        { class: 'botp-foot' },
        h('span', { class: 'subtle grow' }, 'Changed them on the Developer Portal? Re-check.'),
        recheck,
        h('button', { class: 'btn sm ghost', onclick: () => openExternal(`https://discord.com/developers/applications/${bot.appId || bot.id}/bot`) }, icon('external'), 'Open bot settings'),
      ),
    );
  },

  invitePanel(bot) {
    const about = {
      0: 'Everything works: the Builder, moderation and every Community feature.',
      1: 'Roles, channels and moderation, without full admin rights.',
      2: 'Kick, ban, time out and manage messages only.',
    };
    const urlInput = h('input', { class: 'input mono', readonly: true, value: inviteUrl(bot, '8'), 'aria-label': 'Invite link' });
    const choices = INVITE_PRESETS.map(([value, label], i) => {
      const [name, note] = label.split(/ \((.+)\)$/);
      const el = h(
        'button',
        { type: 'button', class: 'botp-perm', role: 'radio', 'data-value': value, onclick: () => pick(value) },
        h('span', { class: 'botp-radio' }),
        h('span', { class: 'botp-perm-text' }, h('b', null, name, note ? h('span', { class: `badge ${i === 0 ? 'ok' : ''}` }, note) : null), h('small', { class: 'subtle' }, about[i] || '')),
      );
      return el;
    });
    const pick = (value) => {
      urlInput.value = inviteUrl(bot, value);
      for (const c of choices) {
        const on = c.dataset.value === value;
        c.classList.toggle('active', on);
        c.setAttribute('aria-checked', String(on));
      }
    };
    pick('8');
    return h(
      'div',
      { class: 'card botp-invite' },
      h('div', { class: 'botp-perms', role: 'radiogroup', 'aria-label': 'Permissions' }, choices),
      h(
        'div',
        { class: 'botp-url' },
        h('div', { class: 'input-wrap' }, icon('link'), urlInput),
        h('button', { class: 'btn', onclick: () => copyText(urlInput.value, 'Invite link copied') }, icon('copy'), 'Copy'),
        h('button', { class: 'btn', onclick: () => openExternal(urlInput.value) }, icon('external'), 'Open'),
      ),
    );
  },

  async removeBot(bot) {
    const mod = bot.type === 'mod';
    const ok = await confirmDialog({
      title: mod ? 'Sign out?' : `Remove ${displayName(bot)}?`,
      message: mod
        ? 'Your mod portal sign-in is removed from this PC. You can sign in with Discord again any time.'
        : 'The saved token is deleted from this PC. You can add the bot again later with its token.',
      confirmLabel: mod ? 'Sign out' : 'Remove bot',
      danger: !mod,
    });
    if (!ok) return;
    try {
      await api('bots:remove', bot.id);
      App.bots = App.bots.filter((b) => b.id !== bot.id);
      delete App.views[bot.id];
      delete App.presence[bot.id];
      App.go({ page: 'home' });
      toast(mod ? 'Signed out' : 'Bot removed');
    } catch (err) {
      toastError(err);
    }
  },
};
