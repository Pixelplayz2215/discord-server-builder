// Server stats page: this server's counters, voice channels whose names show live counts, renamed by
// the main process (src/main/stats.js) while the app is open or in the tray. Uses FeatureKit from
// announce.js.

// [key, label, default name, what it counts]; the same as src/main/stats.js.
const STAT_COUNTERS = [
  ['members', 'Members', '👥 Members: {count}', 'Everyone in the server'],
  ['users', 'Users', '🙋 Users: {count}', "Members who aren't bots"],
  ['bots', 'Bots', '🤖 Bots: {count}', 'Bot accounts'],
  ['channels', 'Channels', '💬 Channels: {count}', 'Text, voice, forum and announcement channels'],
  ['roles', 'Roles', '🏷️ Roles: {count}', 'Roles, not counting @everyone'],
];
const STAT_NEEDS_MEMBERS = new Set(['users', 'bots']);
const STAT_ICONS = { members: 'users', users: 'smile', bots: 'bot', channels: 'hash', roles: 'tag' };

function statCount(n, format) {
  if (n == null) return '…';
  if (format !== 'short' || n < 1000) return Number(n).toLocaleString('en-US');
  const [div, unit] = n >= 1e6 ? [1e6, 'M'] : [1e3, 'K'];
  const value = n / div;
  return `${value < 10 ? value.toFixed(1).replace(/\.0$/, '') : Math.floor(value)}${unit}`;
}
const statName = (template, n, format) => String(template || '').replace(/\{count\}/g, statCount(n, format)).trim().slice(0, 100);

const StatsPage = {
  data: null,
  error: null,
  loading: false,

  async load() {
    StatsPage.loading = true;
    try {
      StatsPage.data = await api('stats:list');
      StatsPage.error = null;
    } catch (err) {
      StatsPage.error = err.message;
    }
    StatsPage.loading = false;
    StatsPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'stats') return;
    const scroll = document.getElementById('stats-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('stats-page');
    if (page) page.scrollTop = scroll;
  },

  // After a save or a removal: the page, and the sidebar's dots and the dashboard.
  changed() {
    App.refreshStatus();
    StatsPage.rerender();
  },

  // This server's counters, or null when it has none.
  current() {
    return (StatsPage.data || []).find((s) => Community.inScope(s)) || null;
  },

  render() {
    const page = StatsPage;
    if (!page.data && !page.loading && !page.error) page.load();
    const s = page.current();
    const actions = [];
    if (s) {
      const refresh = h('button', { class: 'btn' }, icon('refresh'), 'Update now');
      refresh.addEventListener('click', withBusy(refresh, async () => {
        StatsPage.data = await api('stats:refresh', s.botId, s.guildId);
        toast('Counts read again. Changed names update within a few minutes.');
        StatsPage.changed();
      }));
      actions.push(refresh, h('button', { class: 'btn primary', onclick: () => page.edit(s) }, icon('edit'), 'Edit counters'));
    } else actions.push(h('button', { class: 'btn primary', disabled: !page.data, onclick: () => page.edit(null) }, icon('plus'), 'Set up counters'));
    return FeatureKit.page(
      'stats-page',
      'stats',
      'Live counts as channels at the top of your server, like "👥 Members: 1,234". Members can see them but not join. They update about every 5 minutes, as often as Discord lets a bot rename a channel.',
      actions,
      () => page.body(s),
    );
  },

  body(s) {
    const page = StatsPage;
    const waiting = FeatureKit.state(page);
    if (waiting) return waiting;
    return s ? page.configured(s) : page.setup();
  },

  // No counters yet: what they'd look like here, and the button that makes them.
  setup() {
    const cur = Community.scope();
    const members = cur?.guild?.approximate_member_count ?? null;
    const sample = h(
      'div',
      { class: 'rr-preview st-preview', 'aria-hidden': 'true' },
      h('div', { class: 'st-preview-cat' }, '⌄ 📊 SERVER STATS'),
      STAT_COUNTERS.map(([key, , name]) => h('div', { class: 'st-preview-row' }, icon('voice'), h('span', { class: 'ellipsis' }, statName(name, key === 'members' ? members : null, 'full')))),
      h('div', { class: 'st-preview-cat st-preview-next' }, '⌄ TEXT CHANNELS'),
      h('div', { class: 'st-preview-row' }, icon('hash'), 'general'),
    );
    return h(
      'div',
      { class: 'card st-setup' },
      h(
        'div',
        { class: 'st-setup-text' },
        h('span', { class: 'ann-empty-icon' }, icon('stats')),
        h('h2', null, 'Show live counts in your channel list'),
        h('p', { class: 'muted' }, 'Pick any of five counters: members, users, bots, channels and roles. Each is a voice channel nobody can join, with a name you write, like "👥 Members: {count}".'),
        h(
          'ul',
          { class: 'st-points' },
          h('li', null, icon('check'), 'Made in a "📊 Server Stats" category at the top, or one you pick'),
          h('li', null, icon('check'), 'Numbers in full (1,234) or short (1.2K)'),
          h('li', null, icon('check'), 'Updated about every 5 minutes while this app runs'),
        ),
        h('div', null, h('button', { class: 'btn primary', onclick: () => StatsPage.edit(null) }, icon('plus'), 'Set up counters')),
      ),
      sample,
    );
  },

  // The counters, as tiles with today's numbers, and how they look in Discord.
  configured(s) {
    const bot = App.bot(s.botId);
    const counts = s.state?.counts || {};
    const on = STAT_COUNTERS.filter(([key]) => s.counters[key]?.on);
    const needsMembers = on.some(([key]) => STAT_NEEDS_MEMBERS.has(key));
    const tiles = STAT_COUNTERS.map(([key, label, name, about]) => {
      const c = s.counters[key] || { on: false, name };
      return h(
        'div',
        { class: `st-tile ${c.on ? 'on' : 'off'}`, title: about },
        h('div', { class: 'st-tile-top' }, icon(STAT_ICONS[key]), h('span', { class: 'grow ellipsis' }, label), c.on ? null : h('span', { class: 'badge' }, 'Off')),
        h('div', { class: 'st-tile-value num ellipsis' }, c.on ? statCount(counts[key], 'full') : '—'),
        h('div', { class: 'st-tile-sub ellipsis' }, c.on ? statName(c.name || name, counts[key], s.format) : about),
      );
    });
    const line = (ic, label, value) => h('div', { class: 'ticket-line' }, icon(ic), h('span', { class: 'subtle' }, label), h('span', { class: 'ellipsis' }, value));
    const channelList = h(
      'div',
      { class: 'rr-preview st-preview' },
      h('div', { class: 'st-preview-cat' }, '⌄ ', (s.categoryName || (s.madeCategory ? '📊 Server Stats' : '')).toUpperCase() || 'NO CATEGORY'),
      on.length ? on.map(([key, , name]) => h('div', { class: 'st-preview-row' }, icon('voice'), h('span', { class: 'ellipsis' }, statName(s.counters[key].name || name, counts[key], s.format)))) : h('div', { class: 'st-preview-row' }, 'No counters are on.'),
    );
    return [
      needsMembers && !s.membersIntent
        ? h('div', { class: 'callout warn' }, icon('alert'), h('div', null, h('b', null, 'Bots and Users need the Server Members Intent. '), 'In the Developer Portal, open your bot → Bot → Privileged Gateway Intents, turn on Server Members Intent and save.'))
        : null,
      s.state?.problem ? h('div', { class: 'callout warn' }, icon('alert'), h('div', null, s.state.problem)) : null,
      h('div', { class: 'st-tiles' }, tiles),
      h(
        'div',
        { class: 'card st-detail' },
        h('div', { class: 'st-detail-list' }, h('div', { class: 'label' }, 'In your channel list'), channelList),
        h(
          'div',
          { class: 'st-detail-info' },
          h('h3', null, 'How they update'),
          line('folder', 'Category', s.categoryName || (s.madeCategory ? '📊 Server Stats' : 'No category')),
          line('type', 'Numbers', s.format === 'short' ? '1.2K (short)' : '1,234 (full number)'),
          line('clock', 'Counts read', s.state?.updatedAt ? fmtRelative(s.state.updatedAt) : 'Waiting for the first count…'),
          line('bot', 'Renamed by', bot ? displayName(bot) : 'a removed bot'),
          h('p', { class: 'hint' }, 'Discord lets a bot rename a channel about twice every 10 minutes, so a new number can take a few minutes to show.'),
          h('div', { class: 'row wrap st-detail-actions' }, h('button', { class: 'btn sm danger', onclick: () => StatsPage.remove(s) }, icon('trash'), 'Remove counters')),
        ),
      ),
    ];
  },

  async remove(s) {
    let deleteChannels = true;
    const ok = await confirmDialog({
      title: `Remove server stats from ${s.guildName || 'this server'}?`,
      message: h('div', { class: 'stack', style: { gap: '12px' } }, h('p', null, 'The counters stop updating.'), switchEl(true, (v) => (deleteChannels = v), s.madeCategory ? 'Also delete the counter channels and their category' : 'Also delete the counter channels')),
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      StatsPage.data = await api('stats:remove', s.botId, s.guildId, deleteChannels);
      toast('Server stats removed');
    } catch (err) {
      toastError(err);
    }
    StatsPage.changed();
  },

  // Counters for the server picked in the sidebar (or the ones it has).
  async edit(existing) {
    const scope = Community.scope();
    if (!scope) return undefined;
    const draft = existing
      ? JSON.parse(JSON.stringify({ botId: existing.botId, guildId: existing.guildId, guildName: existing.guildName, categoryId: existing.categoryId, format: existing.format, counters: existing.counters }))
      : { botId: scope.botId, guildId: scope.guildId, guildName: scope.name, categoryId: '__new__', format: 'full', counters: Object.fromEntries(STAT_COUNTERS.map(([key, , name]) => [key, { on: true, name }])) };
    if (!App.bot(draft.botId)) draft.botId = scope.botId;
    const counts = { ...(existing?.state?.counts || {}) };
    let categories = [];

    const options = (sel, list, value) => {
      sel.replaceChildren(...list.map(([v, label]) => h('option', { value: v }, label)));
      sel.value = list.some(([v]) => v === value) ? value : list[0]?.[0] || '';
    };
    const guildSel = selectEl([[draft.guildId, draft.guildName || scope.name]], draft.guildId);
    const categorySel = selectEl([['', 'Loading categories…']], '', (v) => { draft.categoryId = v; drawPreview(); });

    // Today's counts, for the preview. Bots and users need the member list, so they're only known
    // once the bot has counted them.
    const loadServer = async () => {
      if (!draft.guildId) {
        options(categorySel, [['', 'Pick a server first']], '');
        drawPreview();
        return;
      }
      try {
        const [guild, channels, roles] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}`, { query: { with_counts: true } }), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/roles`)]);
        Object.assign(counts, { members: guild.approximate_member_count ?? null, channels: channels.filter((c) => c.type !== 4).length, roles: roles.filter((r) => r.id !== draft.guildId).length });
        categories = channels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
      } catch {
        categories = [];
      }
      options(categorySel, [['__new__', '＋ Make a "📊 Server Stats" category at the top'], ['', 'No category'], ...categories.map((c) => [c.id, c.name])], draft.categoryId);
      draft.categoryId = categorySel.value;
      // Today's numbers next to each counter, unless one is being typed in.
      if (!countersHost.contains(document.activeElement)) drawCounters();
      drawPreview();
    };

    // Full or short numbers, as a segmented control.
    const formatSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Numbers' });
    for (const [value, label] of [['full', '1,234'], ['short', '1.2K']]) {
      const btn = h('button', { type: 'button', class: `seg-btn ${draft.format === value ? 'active' : ''}`, title: value === 'full' ? 'The full number' : 'Short: 1.2K, 3.4M' }, label);
      btn.addEventListener('click', () => {
        draft.format = value;
        for (const b of formatSeg.children) b.classList.toggle('active', b === btn);
        drawCounters();
        drawPreview();
      });
      formatSeg.append(btn);
    }
    const countersHost = h('div', { class: 'st-edit-list' });
    const countLabel = h('span');
    function drawCounters() {
      countersHost.replaceChildren(
        ...STAT_COUNTERS.map(([key, label, name, about]) => {
          const c = draft.counters[key];
          const nameInput = h('input', { class: 'input', value: c.name, maxlength: 90, placeholder: name, disabled: !c.on, 'aria-label': `${label} channel name` });
          nameInput.addEventListener('input', () => { c.name = nameInput.value; drawPreviewSoon(); });
          const sw = switchEl(c.on, (v) => { c.on = v; drawCounters(); drawPreview(); });
          sw.setAttribute('aria-label', label);
          return h(
            'div',
            { class: `st-edit ${c.on ? '' : 'off'}` },
            sw,
            h('span', { class: 'st-edit-icon' }, icon(STAT_ICONS[key])),
            h('div', { class: 'st-edit-label' }, h('b', null, label, counts[key] != null ? h('span', { class: 'st-edit-count num' }, statCount(counts[key], draft.format)) : null), h('small', null, about)),
            h('div', { class: 'st-edit-name' }, nameInput),
          );
        }),
      );
      const n = STAT_COUNTERS.filter(([key]) => draft.counters[key].on).length;
      countLabel.textContent = `${n} of ${STAT_COUNTERS.length} on. Put {count} where the number goes. Turning a counter off deletes its channel when you save.`;
    }

    // A picture of the channel list in Discord.
    const preview = h('div', { class: 'rr-preview st-preview' });
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 100);
    }
    function drawPreview() {
      const on = STAT_COUNTERS.filter(([key]) => draft.counters[key].on);
      const category = draft.categoryId === '__new__' ? '📊 Server Stats' : categories.find((c) => c.id === draft.categoryId)?.name;
      preview.replaceChildren(
        category ? h('div', { class: 'st-preview-cat' }, '⌄ ', category.toUpperCase()) : '',
        ...on.map(([key, , name]) => h('div', { class: 'st-preview-row' }, icon('voice'), h('span', { class: 'ellipsis' }, statName(draft.counters[key].name.trim() || name, counts[key], draft.format)))),
        on.length ? '' : h('div', { class: 'ann-preview-empty' }, 'Turn on a counter to see it here.'),
      );
    }

    loadServer();
    drawCounters();
    drawPreview();

    const form = [
      FeatureKit.section(
        { icon: 'folder', title: 'Where they go' },
        FeatureKit.where(draft.botId, draft.guildId, draft.guildName || scope.name),
        h('div', { class: 'ann-pair st-where' }, field('Put the counters in', categorySel), field('Numbers', formatSeg)),
      ),
      FeatureKit.section({ icon: 'stats', title: 'Counters', hint: ' ' }, countersHost),
    ];
    form[1].querySelector('.hint').replaceChildren(countLabel);

    return openModal({
      title: existing ? `Server stats in ${existing.guildName || 'this server'}` : 'Set up server stats',
      wide: 'xl',
      dismissable: false,
      body: FeatureKit.editor(
        'stats',
        form,
        FeatureKit.previewCol('Channel list', preview, 'Users and Bots show "…" here until the bot has counted the member list. That needs the Server Members Intent. The bot needs Manage Channels.'),
      ),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: existing ? 'Save' : 'Make the counters',
          kind: 'primary',
          icon: 'check',
          onClick: async () => {
            if (!guildSel.value) throw new Error('Pick the server.');
            const payload = {
              ...draft,
              guildId: guildSel.value,
              guildName: guildSel.selectedOptions[0]?.textContent || draft.guildName,
              createCategory: categorySel.value === '__new__',
              categoryId: categorySel.value === '__new__' ? '' : categorySel.value,
              categoryName: categorySel.value && categorySel.value !== '__new__' ? categorySel.selectedOptions[0]?.textContent || '' : '',
            };
            StatsPage.data = await api('stats:save', draft.botId, payload);
            toast(existing ? 'Server stats saved' : 'Counters made');
            StatsPage.changed();
          },
        },
      ],
    });
  },
};

// Counts were read: refresh the page if it's showing.
let statsRefresh;
onEvent('stats:changed', () => {
  clearTimeout(statsRefresh);
  statsRefresh = setTimeout(() => {
    if (App.route.page !== 'stats' || document.querySelector('#modal-root .modal')) return;
    api('stats:list')
      .then((data) => {
        if (JSON.stringify(data) === JSON.stringify(StatsPage.data)) return; // nothing new to show
        StatsPage.data = data;
        StatsPage.error = null;
        StatsPage.rerender();
      })
      .catch(() => {});
  }, 400);
});
