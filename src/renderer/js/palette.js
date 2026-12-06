// The command palette (Ctrl+K, or the search box in the title bar): jump to any page of the current
// server, any Community feature, any server or bot, Settings, or switch the theme, by typing.

const Palette = {
  el: null,
  active: 0,
  shown: [],

  install() {
    document.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === 'k' || key === 'p')) {
        e.preventDefault();
        Palette.toggle();
      }
    });
    document.getElementById('cmdk')?.addEventListener('click', () => Palette.open());
  },

  // Everything the palette can do right now.
  items() {
    const items = [];
    const cur = App.current;
    const bot = cur ? App.bot(cur.botId) : null;
    if (cur && bot) {
      for (const [id, label, ic, tabs] of SERVER_NAV) {
        if (!tabs.some((t) => !(bot.type === 'mod' && OWNER_TABS.has(t)))) continue;
        items.push({ group: cur.name, label, icon: ic, run: () => App.openServer(cur.botId, cur.guildId, tabs[0]) });
        // The tools inside a page (Raid tools, AutoMod, Backups) are found by name too.
        for (const t of tabs.slice(1)) if (SUB_TABS[t] && !(bot.type === 'mod' && OWNER_TABS.has(t))) items.push({ group: cur.name, label: SUB_TABS[t][0], icon: SUB_TABS[t][1], run: () => App.openServer(cur.botId, cur.guildId, t) });
      }
      if (bot.type !== 'mod') for (const [id, label, ic, hint] of COMMUNITY_PAGES) items.push({ group: 'Community', label, hint, icon: ic, color: `var(--f-${id})`, run: () => App.go({ page: id }) });
    }
    for (const b of App.bots) {
      for (const g of App.view(b.id).guilds || []) {
        if (cur?.botId === b.id && cur.guildId === g.id) continue;
        items.push({ group: 'Servers', label: g.name, hint: displayName(b), guild: g, run: () => App.openServer(b.id, g.id) });
      }
      items.push({ group: 'Bots', label: b.type === 'mod' ? `${displayName(b)} (moderator account)` : `${displayName(b)}: bot settings`, hint: 'Presence, intents, invite link', icon: 'bot', run: () => App.openBot(b.id) });
    }
    items.push(
      { group: 'App', label: 'Bots & setup', hint: 'Add a bot, sign in as a moderator, Run 24/7', icon: 'home', run: () => App.go({ page: 'home' }) },
      { group: 'App', label: 'Add a bot', icon: 'plus', run: () => { App.go({ page: 'home' }); setTimeout(() => document.getElementById('token-input')?.focus(), 50); } },
      { group: 'App', label: 'Settings', hint: 'Theme, colours, fonts, size', icon: 'settings', run: () => App.go({ page: 'settings' }) },
      { group: 'App', label: 'Check for updates', icon: 'download', run: () => Updater.check({ silent: false }) },
    );
    for (const [key, theme] of Object.entries(Appearance.THEMES)) {
      if (key === Theme.settings.theme) continue;
      items.push({ group: 'Theme', label: `Switch to ${theme.name}`, hint: theme.scheme === 'light' ? 'Light' : 'Dark', icon: 'palette', run: () => SettingsPage.update({ theme: key, colors: {} }) });
    }
    return items;
  },

  // Every word typed has to appear; names that start with it come first.
  match(items, query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return items.filter((i) => i.group !== 'Theme').slice(0, 40);
    return items
      .map((item) => {
        const label = item.label.toLowerCase();
        const text = `${label} ${item.group.toLowerCase()} ${(item.hint || '').toLowerCase()}`;
        if (!words.every((w) => text.includes(w))) return null;
        const score = (label.startsWith(words[0]) ? 0 : label.includes(words[0]) ? 1 : 2) + (item.group === 'Servers' ? 0.5 : 0);
        return { item, score };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score)
      .slice(0, 50)
      .map((x) => x.item);
  },

  toggle() {
    if (this.el) this.close();
    else this.open();
  },

  open() {
    if (this.el) return;
    Switcher.close();
    const all = this.items();
    const input = h('input', { class: 'palette-input', placeholder: 'Type a page, a server, a feature or a setting…', 'aria-label': 'Search', autocomplete: 'off', spellcheck: false });
    const list = h('div', { class: 'palette-list', role: 'listbox' });
    const draw = () => {
      this.shown = this.match(all, input.value);
      this.active = Math.min(this.active, Math.max(0, this.shown.length - 1));
      let lastGroup = null;
      const rows = [];
      this.shown.forEach((item, i) => {
        if (item.group !== lastGroup) {
          rows.push(h('div', { class: 'palette-group' }, item.group));
          lastGroup = item.group;
        }
        const mark = item.guild ? guildIcon(item.guild, 22) : h('span', { class: 'palette-icon', style: item.color ? { color: item.color, background: `color-mix(in srgb, ${item.color} 16%, transparent)` } : {} }, icon(item.icon || 'arrowRight'));
        rows.push(
          h(
            'button',
            { class: `palette-item ${i === this.active ? 'active' : ''}`, role: 'option', 'aria-selected': i === this.active ? 'true' : 'false', onmousemove: () => { if (this.active !== i) { this.active = i; draw(); } }, onclick: () => this.run(item) },
            mark,
            h('span', { class: 'grow ellipsis' }, item.label),
            item.hint ? h('span', { class: 'subtle ellipsis palette-hint' }, item.hint) : null,
            i === this.active ? icon('corner') : null,
          ),
        );
      });
      list.replaceChildren(...(rows.length ? rows : [h('div', { class: 'palette-none subtle' }, `Nothing matches "${input.value}".`)]));
      list.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' });
    };
    input.addEventListener('input', () => {
      this.active = 0;
      draw();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.active = Math.min(this.active + 1, this.shown.length - 1);
        draw();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.active = Math.max(this.active - 1, 0);
        draw();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (this.shown[this.active]) this.run(this.shown[this.active]);
      } else if (e.key === 'Escape') this.close();
    });
    this.active = 0;
    this.el = h(
      'div',
      { class: 'palette-backdrop', onmousedown: (e) => e.target === this.el && this.close() },
      h(
        'div',
        { class: 'palette', role: 'dialog', 'aria-label': 'Command palette' },
        h('div', { class: 'palette-top' }, icon('search'), input, h('kbd', null, 'Esc')),
        list,
        h('div', { class: 'palette-foot subtle' }, h('span', null, h('kbd', null, '↑'), h('kbd', null, '↓'), ' to move'), h('span', null, h('kbd', null, 'Enter'), ' to open'), h('span', { class: 'grow' }), h('span', null, h('kbd', null, 'Ctrl'), h('kbd', null, 'K'), ' anywhere')),
      ),
    );
    document.body.append(this.el);
    draw();
    input.focus();
  },

  run(item) {
    this.close();
    try {
      const out = item.run();
      if (out?.catch) out.catch(toastError);
    } catch (err) {
      toastError(err);
    }
  },

  close() {
    this.el?.remove();
    this.el = null;
  },
};
