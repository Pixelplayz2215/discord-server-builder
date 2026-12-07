// App state, routing, the sidebar and startup.
//
// v2 is server-first: you pick a server once (the switcher at the top of the sidebar) and the
// sidebar, the dashboard and the Community pages are all about that server. App.current is it.
// Routes: { page: 'home' } (bots and setup), { page: 'bot', botId } (a server's pages, or the bot's
// own page when no server is picked; the server and its page are in App.view(botId)), a Community
// page ({ page: 'levels' } …) for the current server, and { page: 'settings' }.

const SERVER_NAV = [
  // [id, label, icon, the server tabs it opens (the first, or the one used last)]
  ['dashboard', 'Dashboard', 'grid', ['dashboard']],
  ['members', 'Members', 'users', ['members']],
  ['safety', 'Safety', 'shield', ['moderation', 'raid', 'automod']],
  ['channels', 'Channels', 'hash', ['channels']],
  ['overview', 'Roles & info', 'server', ['overview']],
  ['build', 'Build & backups', 'hammer', ['builder', 'backups']],
  ['audit', 'Logs', 'list', ['audit']],
];

const App = {
  bots: [],
  presence: {}, // botId -> { state, detail }
  route: { page: 'home' },
  views: {}, // botId -> per-bot page state (kept while switching between bots)
  status: {}, // `${botId}:${guildId}` -> what each Community feature is doing there (community:status)
  savedTemplates: [],
  shownRoute: null, // the route the page was last drawn for

  bot(botId) {
    return this.bots.find((b) => b.id === botId);
  },

  view(botId) {
    if (!this.views[botId]) this.views[botId] = { guilds: null, guildsError: null, loadingGuilds: false, guildId: null, tab: 'dashboard', servers: {} };
    return this.views[botId];
  },

  server(botId, guildId) {
    const view = this.view(botId);
    if (!view.servers[guildId]) view.servers[guildId] = { memberQuery: '', memberRole: '', memberLimit: 200 };
    return view.servers[guildId];
  },

  // The server everything is about: { botId, guildId, guild (its summary, once loaded) } or null.
  get current() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem('current-server') || 'null');
    } catch {
      saved = null;
    }
    if (!saved || !this.bot(saved.botId)) return null;
    const guild = this.view(saved.botId).guilds?.find((g) => g.id === saved.guildId) || null;
    return { botId: saved.botId, guildId: saved.guildId, guild, name: guild?.name || saved.name || 'Server' };
  },

  remember(botId, guildId, name) {
    try {
      if (botId && guildId) localStorage.setItem('current-server', JSON.stringify({ botId, guildId, name }));
      else localStorage.removeItem('current-server');
    } catch {
      // not remembered this time
    }
  },

  // Opens a server (its dashboard, or another of its pages).
  openServer(botId, guildId, tab = 'dashboard') {
    const view = this.view(botId);
    view.guildId = guildId;
    view.tab = tab;
    const name = view.guilds?.find((g) => g.id === guildId)?.name;
    this.remember(botId, guildId, name);
    this.loadStatus(botId, guildId);
    this.go({ page: 'bot', botId });
    document.getElementById('bot-main')?.scrollTo(0, 0);
  },

  // A bot's own page (presence, intents, invite link), with no server picked.
  openBot(botId) {
    this.view(botId).guildId = null;
    this.go({ page: 'bot', botId });
  },

  isShowing(botId, guildId) {
    if (this.route.page !== 'bot' || this.route.botId !== botId) return false;
    return guildId === undefined || this.view(botId).guildId === guildId;
  },

  go(route) {
    this.route = route;
    this.render();
  },

  render() {
    this.renderSidebar();
    this.renderPage();
  },

  renderPage() {
    const bot = this.route.page === 'bot' ? this.bot(this.route.botId) : null;
    if (this.route.page === 'bot' && !bot) this.route = { page: 'home' };
    let content;
    if (bot) content = BotPage.render(bot);
    else if (this.route.page === 'settings') content = SettingsPage.render();
    else if (Community.has(this.route.page)) content = Community.render(this.route.page);
    else content = HomePage.render();
    // Drawing the same page again (new data, a save) skips the entrance animation, so it doesn't
    // look like the page reloaded.
    const shown = JSON.stringify([this.route, this.route.page === 'bot' ? [this.view(this.route.botId).guildId, this.view(this.route.botId).tab] : null]);
    if (shown === this.shownRoute) content.classList.add('quiet');
    this.shownRoute = shown;
    document.getElementById('page').replaceChildren(content);
    this.renderCrumb();
  },

  // Re-render only a bot page's content, keeping its scroll position.
  renderMain() {
    const main = document.getElementById('bot-main');
    const bot = this.bot(this.route.botId);
    if (!main || !bot) return this.renderPage();
    const scroll = main.scrollTop;
    main.replaceChildren(BotPage.mainContent(bot, this.view(bot.id)));
    main.scrollTop = scroll;
    this.renderCrumb();
    this.renderSidebar();
  },

  renderCrumb() {
    const crumb = document.getElementById('crumb');
    if (!crumb) return;
    crumb.replaceChildren();
    const cur = this.current;
    if (this.route.page === 'settings') return crumb.append(h('b', null, 'Settings'));
    if (this.route.page === 'home') return crumb.append(h('b', null, 'Bots & setup'));
    if (Community.has(this.route.page)) return crumb.append(cur ? `${cur.name} › ` : '', h('b', null, Community.label(this.route.page)));
    const bot = this.bot(this.route.botId);
    if (!bot) return;
    const view = this.view(bot.id);
    const guild = view.guilds?.find((g) => g.id === view.guildId);
    if (!view.guildId) return crumb.append(h('b', null, displayName(bot)));
    const nav = SERVER_NAV.find(([, , , tabs]) => tabs.includes(view.tab));
    crumb.append(guild?.name || 'Server', ' › ', h('b', null, nav?.[1] || 'Dashboard'));
  },

  isMod(botId) {
    return this.bot(botId)?.type === 'mod';
  },

  presenceClass(botId) {
    if (this.isMod(botId)) return 'mod';
    const p = this.presence[botId] || { state: 'offline' };
    if (p.state === 'online') return this.bot(botId)?.presence?.status || 'online';
    if (p.state === 'invisible') return 'offline';
    return p.state;
  },

  presenceLabel(botId) {
    if (this.isMod(botId)) {
      const portalBot = this.bot(botId).portalBot;
      return portalBot ? `Moderator · via ${displayName(portalBot)}` : 'Moderator';
    }
    const p = this.presence[botId] || { state: 'offline' };
    const labels = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', connecting: 'Connecting…', error: 'Error', offline: 'Offline' };
    if (p.state === 'error') return p.detail || 'Error';
    if (p.state === 'invisible') return 'Invisible · running your server features';
    return labels[this.presenceClass(botId)] || 'Offline';
  },

  updatePresence(botId) {
    for (const el of document.querySelectorAll(`[data-presence="${botId}"]`)) el.className = `status-dot ${this.presenceClass(botId)}`;
    for (const el of document.querySelectorAll(`[data-presence-text="${botId}"]`)) el.textContent = this.presenceLabel(botId);
  },

  upsertBot(bot) {
    const i = this.bots.findIndex((b) => b.id === bot.id);
    if (i >= 0) this.bots[i] = bot;
    else this.bots.push(bot);
  },

  /* ---------- What each Community feature is doing in a server ---------- */
  async loadStatus(botId, guildId) {
    if (!botId || !guildId || this.isMod(botId)) return null;
    try {
      this.status[`${botId}:${guildId}`] = await api('community:status', botId, guildId);
    } catch {
      return null;
    }
    const cur = this.current;
    if (cur?.botId === botId && cur.guildId === guildId) {
      this.renderSidebar();
      if (this.isShowing(botId, guildId) && this.view(botId).tab === 'dashboard') this.renderMain();
    }
    return this.status[`${botId}:${guildId}`];
  },

  statusOf(botId, guildId) {
    return this.status[`${botId}:${guildId}`] || null;
  },

  // After a change anywhere (a save, the portal's news), the current server's status again.
  refreshStatus: (() => {
    let timer = null;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const cur = App.current;
        if (cur) App.loadStatus(cur.botId, cur.guildId);
      }, 300);
    };
  })(),

  /* ---------- The sidebar ---------- */
  renderRail() {
    this.renderSidebar();
  },

  renderSidebar() {
    const side = document.getElementById('sidebar');
    if (!side) return;
    const cur = this.current;
    const bot = cur ? this.bot(cur.botId) : null;
    const onBotPage = this.route.page === 'bot';
    const view = cur ? this.view(cur.botId) : null;
    const onServer = onBotPage && cur && this.route.botId === cur.botId && view.guildId === cur.guildId;
    const status = cur ? this.statusOf(cur.botId, cur.guildId) : null;
    const owner = bot && bot.type !== 'mod';

    const link = (label, ic, active, onclick, extra = null, attrs = {}) =>
      h('button', { class: `side-link ${active ? 'active' : ''}`, onclick, ...attrs }, icon(ic), h('span', { class: 'grow ellipsis' }, label), extra);

    const switcher = h(
      'button',
      { class: 'side-switch', id: 'server-switch', onclick: () => Switcher.toggle(), 'aria-haspopup': 'dialog' },
      cur ? guildIcon(cur.guild || { id: cur.guildId, name: cur.name }, 36) : h('span', { class: 'side-switch-empty' }, icon('server')),
      h(
        'span',
        { class: 'grow side-switch-text' },
        h('b', { class: 'ellipsis' }, cur ? cur.name : this.bots.length ? 'Pick a server' : 'No bots yet'),
        h('small', { class: 'ellipsis' }, cur && bot ? `${displayName(bot)}${cur.guild?.approximate_member_count ? ` · ${fmtNum(cur.guild.approximate_member_count)} members` : ''}` : this.bots.length ? 'All your servers, one click away' : 'Add a bot to begin'),
      ),
      icon('chevronsUpDown'),
    );

    let serverNav = null;
    if (cur && bot) {
      const shownTab = onServer ? view.tab : null;
      serverNav = h(
        'nav',
        { class: 'side-group', 'aria-label': 'Server' },
        SERVER_NAV.filter(([, , , tabs]) => tabs.some((t) => !(bot.type === 'mod' && OWNER_TABS.has(t)))).map(([id, label, ic, tabs]) =>
          link(label, ic, onServer && tabs.includes(shownTab), () => {
            const remembered = view.lastTab?.[id];
            this.openServer(cur.botId, cur.guildId, tabs.includes(remembered) ? remembered : tabs[0]);
          }),
        ),
      );
    }

    let community = null;
    if (owner) {
      const f = status?.features || {};
      community = h(
        'nav',
        { class: 'side-group', 'aria-label': 'Community' },
        h('div', { class: 'side-label' }, 'Community'),
        COMMUNITY_PAGES.map(([id, label, ic]) => {
          const st = f[id];
          const state = !st ? 'unknown' : st.problem ? 'problem' : st.on ? 'on' : 'off';
          const dot = h('span', { class: `side-dot ${state}`, title: state === 'problem' ? st.problem : state === 'on' ? 'On' : state === 'off' ? 'Off' : '' });
          const el = link(label, ic, this.route.page === id, () => this.go({ page: id }), dot);
          el.style.setProperty('--feature', `var(--f-${id})`);
          el.classList.add('feature');
          return el;
        }),
      );
    } else if (!cur && this.bots.some((b) => b.type !== 'mod')) {
      community = h('div', { class: 'side-hint' }, 'Pick a server above to see its dashboard, members and Community features.');
    }

    const on247 = this.bots.filter((b) => b.type !== 'mod' && b.always?.on);
    const foot = h(
      'div',
      { class: 'side-foot' },
      bot ? link(bot.type === 'mod' ? `${displayName(bot)} (moderator)` : `Bot: ${displayName(bot)}`, 'bot', onBotPage && this.route.botId === bot.id && !view.guildId, () => this.openBot(bot.id), h('span', { class: `status-dot ${this.presenceClass(bot.id)}`, 'data-presence': bot.id })) : null,
      link('Bots & setup', 'home', this.route.page === 'home', () => this.go({ page: 'home' }), this.bots.length ? h('span', { class: 'side-count' }, this.bots.length) : null),
      link('Settings', 'settings', this.route.page === 'settings', () => this.go({ page: 'settings' })),
      on247.length
        ? h('div', { class: 'side-247', title: `Run 24/7 is on for ${on247.map(displayName).join(', ')}` }, h('span', { class: 'status-dot online' }), h('span', { class: 'ellipsis' }, `24/7 on for ${on247.length === 1 ? displayName(on247[0]) : `${on247.length} bots`}`))
        : null,
    );

    side.replaceChildren(switcher, h('div', { class: 'side-scroll' }, serverNav, community), foot);
  },
};

/* ---------- The server switcher (top of the sidebar) ---------- */
const Switcher = {
  el: null,
  query: '',

  toggle() {
    if (this.el) return this.close();
    return this.open();
  },

  open() {
    // Each bot's servers, loaded once.
    for (const b of App.bots) {
      const v = App.view(b.id);
      if (!v.guilds && !v.loadingGuilds) BotPage.loadGuilds(b.id);
    }
    this.query = '';
    const search = h('input', { class: 'input sm', placeholder: 'Find a server…', 'aria-label': 'Find a server' });
    const list = h('div', { class: 'switch-list' });
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.fill(list);
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
      if (e.key === 'Enter') list.querySelector('.switch-item')?.click();
    });
    this.el = h(
      'div',
      { class: 'switch-pop', role: 'dialog', 'aria-label': 'Servers' },
      h('div', { class: 'switch-search' }, search),
      list,
      h('div', { class: 'switch-foot' }, h('button', { class: 'btn sm ghost', onclick: () => { this.close(); App.go({ page: 'home' }); setTimeout(() => document.getElementById('token-input')?.focus(), 50); } }, icon('plus'), 'Add a bot')),
    );
    this.fill(list);
    document.body.append(this.el);
    setTimeout(() => {
      search.focus();
      document.addEventListener('mousedown', this.outside, true);
    }, 0);
  },

  outside(e) {
    if (Switcher.el && !Switcher.el.contains(e.target) && !document.getElementById('server-switch')?.contains(e.target)) Switcher.close();
  },

  close() {
    this.el?.remove();
    this.el = null;
    document.removeEventListener('mousedown', this.outside, true);
  },

  // Redrawn when a bot's servers arrive.
  refresh() {
    const list = this.el?.querySelector('.switch-list');
    if (list) this.fill(list);
  },

  fill(list) {
    const cur = App.current;
    const q = this.query;
    const groups = App.bots.map((b) => {
      const v = App.view(b.id);
      const guilds = (v.guilds || []).filter((g) => !q || g.name.toLowerCase().includes(q));
      if (q && !guilds.length) return null;
      return h(
        'div',
        { class: 'switch-group' },
        h(
          'div',
          { class: 'switch-bot' },
          h('img', { class: 'avatar', src: userAvatar(b, 64), width: 20, height: 20, alt: '' }),
          h('span', { class: 'grow ellipsis' }, displayName(b), b.type === 'mod' ? h('span', { class: 'subtle' }, ' · moderator') : null),
          h('button', { class: 'btn sm ghost', onclick: () => { this.close(); App.openBot(b.id); } }, b.type === 'mod' ? 'Account' : 'Bot settings'),
        ),
        !v.guilds
          ? h('div', { class: 'skeleton', style: { height: '36px', margin: '4px 8px' } })
          : guilds.length
            ? guilds.map((g) =>
                h(
                  'button',
                  { class: `switch-item ${cur?.botId === b.id && cur.guildId === g.id ? 'active' : ''}`, onclick: () => { this.close(); App.openServer(b.id, g.id); } },
                  guildIcon(g, 28),
                  h('span', { class: 'grow ellipsis' }, g.name),
                  h('span', { class: 'subtle num' }, fmtNum(g.approximate_member_count)),
                ),
              )
            : h('div', { class: 'subtle switch-none' }, v.guildsError || (b.type === 'mod' ? 'No servers where you moderate.' : 'Not in any servers yet.')),
      );
    });
    list.replaceChildren(...(App.bots.length ? groups.filter(Boolean) : [h('div', { class: 'subtle switch-none' }, 'No bots yet. Add one with its token.')]));
    if (q && !groups.some(Boolean)) list.append(h('div', { class: 'subtle switch-none' }, `No server matches "${this.query}".`));
  },
};

async function init() {
  onEvent('presence:state', ({ botId, state, detail }) => {
    App.presence[botId] = { state, detail };
    App.updatePresence(botId);
    if (state === 'error') toast(`${displayName(App.bot(botId))}: ${detail}`, 'error');
  });
  onEvent('builder:event', (event) => Builder.onEvent(event));
  // Anything that changes what a feature is doing refreshes the sidebar's dots and the dashboard.
  for (const ev of ['levels:changed', 'translate:changed', 'announce:changed', 'giveaways:changed', 'polls:changed', 'rr:changed', 'social:changed', 'stats:changed', 'always:changed', 'backups:changed']) onEvent(ev, () => App.refreshStatus());

  try {
    [App.bots, App.savedTemplates] = await Promise.all([api('bots:list'), api('templates:list')]);
  } catch (err) {
    toastError(err);
  }
  // Presence events can arrive before the bot list does; keep whichever state is newer.
  for (const bot of App.bots) App.presence[bot.id] ??= { state: bot.presence?.enabled ? 'connecting' : 'offline' };
  // Opens where you left off: the last server's dashboard, else Bots & setup.
  const cur = App.current;
  if (cur) {
    const view = App.view(cur.botId);
    view.guildId = cur.guildId;
    view.tab = 'dashboard';
    App.route = { page: 'bot', botId: cur.botId };
    App.loadStatus(cur.botId, cur.guildId);
  }
  for (const b of App.bots) BotPage.loadGuilds(b.id);
  App.render();
  Palette.install();
  if (Theme.settings.checkUpdates) setTimeout(() => Updater.check({ silent: true }), 2500);
}

init();
