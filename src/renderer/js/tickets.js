// Tickets page (v2): the current server's panels members press to open a private support channel,
// the tickets that are open, and transcripts of closed ones. The buttons are answered by the ticket
// engine (src/main/tickets.js), in the mod portal or in this app. Shared page pieces (CA) are in
// js/reactionroles.js.

const TICKET_BUTTON_STYLES = [['primary', 'Blurple', '#5865f2'], ['secondary', 'Grey', '#4e5058'], ['success', 'Green', '#248046'], ['danger', 'Red', '#da373c']];
const TICKET_DEFAULTS = {
  panel: { style: 'embed', title: 'Need help?', text: 'Press the button below to open a support ticket. Only you and our staff can see it.', color: 0x7f8cf0, button: { label: 'Open a ticket', emoji: { name: '🎫' }, style: 'primary' } },
  ticket: { title: 'Thanks for reaching out, {user}!', text: 'Write a short description of your issue below, and add screenshots if they help. A moderator or the owner will be with you soon.', color: 0x0bbfbc },
};
const NEW_CHANNEL = '__new__';
const TICKET_COUNTS_FOR = 2 * 60 * 1000; // how long a panel's open/closed counts are kept before reading them again
const hex = (n) => `#${Number(n ?? 0).toString(16).padStart(6, '0')}`;

const TicketsPage = {
  data: null,
  error: null,
  loading: false,
  counts: {}, // panel id -> { at, open, waiting, closed } or { at, error }, read from tickets:history

  async load() {
    TicketsPage.loading = true;
    try {
      TicketsPage.data = await api('tickets:list');
      TicketsPage.error = null;
    } catch (err) {
      TicketsPage.error = err.message;
    }
    TicketsPage.loading = false;
    TicketsPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'tickets') return;
    const scroll = document.getElementById('tickets-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('tickets-page');
    if (page) page.scrollTop = scroll;
  },

  // How many tickets a panel has open and closed, read in the background now and then.
  countsFor(p) {
    const c = TicketsPage.counts[p.id];
    if (c && (c.loading || Date.now() - c.at < TICKET_COUNTS_FOR)) return c.error || c.open == null ? null : c;
    TicketsPage.counts[p.id] = { ...(c || {}), loading: true };
    api('tickets:history', p.botId, p.guildId, p.id)
      .then((data) => TicketsPage.remember(p, data))
      .catch((err) => (TicketsPage.counts[p.id] = { at: Date.now(), error: err.message }))
      .finally(() => TicketsPage.rerender());
    return c && !c.error ? c : null;
  },

  remember(p, data) {
    TicketsPage.counts[p.id] = { at: Date.now(), open: data.open.length, waiting: data.open.filter((t) => !t.claimedBy).length, closed: data.closed.length };
  },

  render() {
    const page = TicketsPage;
    if (!page.data && !page.loading && !page.error) page.load();
    const desc = 'Members press a button to open a private channel only they and your staff can see. Closing it saves the whole conversation, images included, to your log channel.';
    const scope = Community.scope();
    if (!scope) return CA.shell('tickets', 'tickets-page', desc, [], Community.pickServer('tickets'));
    const panels = (page.data || []).filter((p) => Community.inScope(p));
    let content;
    if (page.error) content = [CA.error(page.error)];
    else if (!page.data) content = [CA.loading()];
    else if (!panels.length) content = [page.intro(scope)];
    else content = page.overview(panels);
    return CA.shell('tickets', 'tickets-page', desc, [panels.length ? h('button', { class: 'btn primary', onclick: () => page.edit(null) }, icon('plus'), 'New ticket panel') : null], ...content);
  },

  // The panel message as Discord shows it (shortened on the page).
  panelPreview(bot, p, roles = []) {
    const b = p.button;
    const inner = [p.title?.trim() ? h('div', { class: 'rr-title' }, p.title.trim()) : null, p.text?.trim() ? h('div', { class: 'rr-text' }, discordText(p.text.trim(), { roles })) : null];
    return [
      CA.author(bot),
      p.style === 'embed' ? h('div', { class: 'rr-embed', style: { borderLeftColor: hex(p.color) } }, inner) : h('div', { class: 'rr-plain' }, inner),
      h('div', { class: 'row', style: { marginTop: '8px' } }, TicketsPage.button(b.label || 'Open a ticket', b.style, b.emoji)),
    ];
  },

  button(label, style, emoji, extra = {}) {
    return h('span', { class: 'ticket-button', style: { background: TICKET_BUTTON_STYLES.find(([s]) => s === style)?.[2] || '#5865f2', opacity: extra.disabled ? 0.55 : 1 } }, emoji ? emojiNode(emoji, 16) : null, label);
  },

  intro(scope) {
    const bot = App.bot(scope.botId);
    return CA.hero({
      title: `Private support channels for ${scope.name}`,
      text: 'Post a message with a button. Everything after that happens on its own:',
      points: [
        ['ticket', '1. A member presses the button', 'and gets a private channel with your staff'],
        ['shield', '2. Staff claim the ticket', 'so everyone knows who is on it'],
        ['archive', '3. Closing saves a transcript', 'the whole conversation, images included'],
      ],
      actions: [h('button', { class: 'btn primary', onclick: () => TicketsPage.edit(null) }, icon('plus'), 'New ticket panel')],
      art: h('div', { class: 'rr-preview ca-mini' }, TicketsPage.panelPreview(bot, TICKET_DEFAULTS.panel)),
    });
  },

  overview(panels) {
    const counts = panels.map((p) => TicketsPage.countsFor(p));
    const known = counts.filter(Boolean);
    const sum = (key) => (known.length ? fmtNum(known.reduce((n, c) => n + (c[key] || 0), 0)) : '—');
    const portal = panels.some((p) => p.answeredBy === 'portal');
    return [
      h(
        'div',
        { class: 'ca-stats' },
        CA.stat({ icon: 'ticket', label: 'Open tickets', value: sum('open'), sub: known.length ? `${sum('waiting')} waiting for staff` : 'Counting…', tone: 'lead' }),
        CA.stat({ icon: 'archive', label: 'Closed', value: sum('closed'), sub: 'Transcripts in your log channels' }),
        CA.stat({ icon: 'layout', label: 'Panels', value: fmtNum(panels.length), sub: `In ${new Set(panels.map((p) => p.panel.channelId)).size} channel${new Set(panels.map((p) => p.panel.channelId)).size === 1 ? '' : 's'}` }),
        CA.stat({ icon: portal ? 'check' : 'clock', label: 'Buttons answered', value: portal ? '24/7' : 'App open', sub: portal ? 'By your mod portal' : 'Turn on slash commands for 24/7', small: true, tone: portal ? 'on' : '' }),
      ),
      h('div', { class: 'tk-list' }, panels.map((p, i) => TicketsPage.panelCard(p, counts[i]))),
    ];
  },

  panelCard(p, count) {
    const bot = App.bot(p.botId);
    const history = h('button', { class: 'btn sm' }, icon('list'), 'Tickets & transcripts');
    history.addEventListener('click', withBusy(history, () => TicketsPage.history(p)));
    const line = (ic, label, value) => h('div', { class: 'ticket-line' }, icon(ic), h('span', { class: 'subtle' }, label), h('span', { class: 'ellipsis', title: value }, value));
    const err = TicketsPage.counts[p.id]?.error;
    const num = (value, label, cls = '') => h('div', { class: `tk-num ${cls}` }, h('b', { class: 'num' }, value), h('small', null, label));
    return h(
      'article',
      { class: 'card tk-panel' },
      h('div', { class: 'tk-panel-preview' }, h('div', { class: 'rr-preview ca-mini tk-clamp' }, TicketsPage.panelPreview(bot, p.panel))),
      h(
        'div',
        { class: 'tk-panel-main' },
        h(
          'div',
          { class: 'tk-panel-head' },
          h('div', { class: 'grow' }, h('h3', { class: 'ellipsis' }, p.panel.title || p.panel.button.label), h('div', { class: 'subtle ellipsis tk-where' }, `Panel in #${p.panel.channelName || p.panel.channelId}`)),
          h('span', { class: `badge ${p.answeredBy === 'portal' ? 'ok' : 'gold'}`, title: p.answeredBy === 'portal' ? 'Your mod portal answers the buttons, even when this app is closed.' : 'Turn on slash commands on Bots & setup to have your mod portal answer around the clock.' }, p.answeredBy === 'portal' ? '24/7' : 'While the app runs'),
        ),
        h(
          'div',
          { class: 'tk-nums', title: err ? `Couldn't count the tickets: ${err}` : '' },
          num(count ? fmtNum(count.open) : '—', 'open', count?.open ? 'hot' : ''),
          num(count ? fmtNum(count.waiting) : '—', 'waiting for staff', count?.waiting ? 'warn' : ''),
          num(count ? fmtNum(count.closed) : '—', 'closed'),
        ),
        h(
          'div',
          { class: 'tk-lines' },
          line('folder', 'Tickets go in', p.categoryName ? p.categoryName : 'No category'),
          line('archive', 'Transcripts go to', `#${p.logChannelName || p.logChannelId}`),
          line('shield', 'Staff', p.supportRoles.length ? `${p.supportRoles.length} support role${p.supportRoles.length === 1 ? '' : 's'}, plus admins` : 'Admins and members who can manage channels'),
        ),
        h(
          'div',
          { class: 'tk-panel-foot' },
          history,
          h('button', { class: 'btn sm', onclick: () => TicketsPage.edit(p) }, icon('edit'), 'Edit'),
          h('div', { class: 'grow' }),
          p.panelMessageId ? h('button', { class: 'icon-btn', title: 'Open in Discord', 'aria-label': 'Open in Discord', onclick: () => openExternal(`https://discord.com/channels/${p.guildId}/${p.panel.channelId}/${p.panelMessageId}`) }, icon('external')) : null,
          h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => TicketsPage.remove(p) }, icon('trash')),
        ),
      ),
    );
  },

  async remove(p) {
    let deletePanel = true;
    const ok = await confirmDialog({
      title: 'Delete this ticket panel?',
      message: h('div', { class: 'stack', style: { gap: '12px' } }, h('p', null, 'Members can no longer open tickets from it. Tickets that are open stay open and can still be claimed and closed, and saved transcripts stay in the log channel.'), switchEl(true, (v) => (deletePanel = v), 'Also delete the panel message in Discord')),
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      TicketsPage.data = await api('tickets:delete', p.botId, p.guildId, p.id, deletePanel);
      toast('Ticket panel deleted');
      App.refreshStatus();
    } catch (err) {
      toastError(err);
    }
    TicketsPage.rerender();
  },

  /* ---------- Open tickets and transcripts ---------- */
  async history(p) {
    const data = await api('tickets:history', p.botId, p.guildId, p.id);
    TicketsPage.remember(p, data);
    TicketsPage.rerender();
    const name = (id) => (id ? data.users[id] || 'someone' : 'Nobody');
    const openRows = data.open.length
      ? data.open.map((t) =>
          h(
            'div',
            { class: 'list-row tk-row' },
            h('span', { class: `tk-row-icon ${t.claimedBy ? 'ok' : 'wait'}` }, icon(t.claimedBy ? 'check' : 'clock')),
            h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'primary ellipsis' }, `#${t.name}`), h('div', { class: 'secondary ellipsis' }, `Opened by ${name(t.userId)} ${fmtRelative(t.openedAt)} · ${t.claimedBy ? `claimed by ${name(t.claimedBy)}` : 'not claimed yet'}`)),
            h('span', { class: `badge ${t.claimedBy ? 'teal' : 'gold'}` }, t.claimedBy ? 'Claimed' : 'Waiting for staff'),
            h('button', { class: 'btn sm ghost', onclick: () => openExternal(`https://discord.com/channels/${p.guildId}/${t.channelId}`) }, icon('external'), 'Open'),
          ),
        )
      : [h('div', { class: 'ca-empty-line tk-empty' }, icon('check'), 'No tickets are open right now.')];
    const closedRows = data.closed.length
      ? data.closed.map((t) => {
          const view = h('button', { class: 'btn sm', disabled: !t.transcript }, icon('eye'), 'View');
          view.addEventListener('click', withBusy(view, () => TicketsPage.viewTranscript(p, data.logChannelId, t)));
          const save = h('button', { class: 'icon-btn', disabled: !t.transcript, title: 'Save the transcript as a web page', 'aria-label': 'Save the transcript' }, icon('download'));
          save.addEventListener('click', withBusy(save, async () => {
            const file = await api('tickets:saveTranscript', p.botId, data.logChannelId, t.messageId);
            if (file) toast('Transcript saved');
          }));
          return h(
            'div',
            { class: 'list-row tk-row' },
            h('span', { class: 'tk-row-icon' }, icon('archive')),
            h(
              'div',
              { class: 'grow', style: { minWidth: 0 } },
              h('div', { class: 'primary ellipsis' }, `#${t.channelName}`, h('span', { class: 'subtle', style: { fontWeight: 400, marginLeft: '8px' } }, `${t.messages} message${t.messages === 1 ? '' : 's'}`)),
              h('div', { class: 'secondary ellipsis' }, `Opened by ${name(t.openedBy)} · ${t.claimedBy ? `claimed by ${name(t.claimedBy)} · ` : ''}closed by ${name(t.closedBy)} ${fmtRelative(t.closedAt)}`),
              t.reason ? h('div', { class: 'audit-reason' }, h('span', { class: 'audit-reason-label' }, 'Reason'), h('span', null, t.reason)) : null,
            ),
            view,
            save,
          );
        })
      : [h('div', { class: 'ca-empty-line tk-empty' }, icon('archive'), 'No closed tickets yet. Their transcripts show up here.')];
    const list = h('div', { class: 'card flush ticket-history' });
    let tab = data.open.length || !data.closed.length ? 'open' : 'closed';
    const draw = () => list.replaceChildren(h('div', { class: 'list' }, tab === 'open' ? openRows : closedRows));
    draw();
    const body = h(
      'div',
      { class: 'ca-form-stack' },
      h('div', { class: 'tk-nums' }, h('div', { class: `tk-num ${data.open.length ? 'hot' : ''}` }, h('b', { class: 'num' }, fmtNum(data.open.length)), h('small', null, 'open')), h('div', { class: `tk-num ${data.open.some((t) => !t.claimedBy) ? 'warn' : ''}` }, h('b', { class: 'num' }, fmtNum(data.open.filter((t) => !t.claimedBy).length)), h('small', null, 'waiting for staff')), h('div', { class: 'tk-num' }, h('b', { class: 'num' }, fmtNum(data.closed.length)), h('small', null, 'closed'))),
      CA.segment([['open', `Open (${data.open.length})`, 'ticket'], ['closed', `Closed (${data.closed.length})`, 'archive']], tab, (v) => { tab = v; draw(); }),
      list,
      CA.note('Closed tickets are read from the log channel, so they stay even if this app is reinstalled.'),
    );
    body.style.setProperty('--feature', 'var(--f-tickets)');
    openModal({ title: `Tickets · ${p.panel.title || p.panel.button.label}`, wide: true, body, actions: [{ label: 'Close', kind: 'ghost' }] });
  },

  async viewTranscript(p, logChannelId, t) {
    const html = await api('tickets:transcript', p.botId, logChannelId, t.messageId);
    // Shown in a sandboxed frame: the page can't run anything or reach the app.
    const frame = h('iframe', { class: 'transcript-frame', sandbox: '', title: `Transcript of #${t.channelName}` });
    frame.srcdoc = html;
    openModal({
      title: `Transcript · #${t.channelName}`,
      wide: 'xl',
      body: frame,
      actions: [
        { label: 'Save as…', kind: 'ghost', icon: 'download', onClick: async () => { await api('tickets:saveTranscript', p.botId, logChannelId, t.messageId); return false; } },
        { label: 'Close', kind: 'primary' },
      ],
    });
  },

  /* ---------- Editor ---------- */
  async edit(existing) {
    const scope = Community.scope();
    if (!scope) return;
    const draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : { botId: scope.botId, guildId: scope.guildId, guildName: '', panel: { ...JSON.parse(JSON.stringify(TICKET_DEFAULTS.panel)), channelId: '' }, ticket: { ...TICKET_DEFAULTS.ticket }, categoryId: NEW_CHANNEL, logChannelId: NEW_CHANNEL, supportRoles: [], pingSupport: true, namePrefix: 'ticket', userCanClose: true, askReason: true };
    draft.guildName = scope.guild?.name || draft.guildName || scope.name;
    let channels = [];
    let roles = [];
    let emojis = [];

    const panelSel = selectEl([['', 'Loading channels…']], '', (v) => { draft.panel.channelId = v; });
    const categorySel = selectEl([['', 'Loading…']], '', (v) => { draft.categoryId = v; });
    const logSel = selectEl([['', 'Loading…']], '', (v) => { draft.logChannelId = v; });
    const rolesHost = h('div', { class: 'ticket-roles ca-roles' });
    let loaded = false;

    const loadServer = async () => {
      channels = [];
      roles = [];
      emojis = [];
      try {
        [channels, roles, emojis] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/roles`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/emojis`).catch(() => [])]);
      } catch {
        channels = [];
      }
      loaded = true;
      const text = channels.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
      const cats = channels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
      CA.options(panelSel, text.length ? [['', 'Pick a channel…'], ...text.map((c) => [c.id, `#${c.name}`])] : [['', "Couldn't load the channels"]], draft.panel.channelId);
      CA.options(categorySel, [[NEW_CHANNEL, '＋ Make a "Tickets" category'], ['', 'No category (top of the list)'], ...cats.map((c) => [c.id, c.name])], draft.categoryId);
      CA.options(logSel, [[NEW_CHANNEL, '＋ Make a private #ticket-logs channel'], ...text.map((c) => [c.id, `#${c.name}`])], draft.logChannelId);
      draft.panel.channelId = panelSel.value;
      draft.categoryId = categorySel.value;
      draft.logChannelId = logSel.value;
      drawRoles();
      drawPreview();
    };

    function drawRoles() {
      const list = roles.filter((r) => r.id !== draft.guildId && !r.managed).sort((a, b) => b.position - a.position);
      draft.supportRoles = draft.supportRoles.filter((id) => !roles.length || list.some((r) => r.id === id));
      rolesHost.replaceChildren(
        ...(list.length
          ? list.map((r) => {
              const on = draft.supportRoles.includes(r.id);
              return h('button', { type: 'button', class: `chip ticket-role ${on ? 'on' : ''}`, onclick: () => { draft.supportRoles = on ? draft.supportRoles.filter((x) => x !== r.id) : [...draft.supportRoles, r.id]; drawRoles(); drawPreview(); } }, on ? icon('check') : h('span', { class: 'role-dot', style: { background: roleColor(r) } }), `@${r.name}`);
            })
          : [h('span', { class: 'subtle', style: { fontSize: 'calc(12rem / 14)' } }, loaded ? 'No roles to pick' : 'Loading roles…')]),
      );
    }

    // Inputs that redraw the preview as you type.
    const input = (obj, key, attrs = {}) => {
      const el = h(attrs.rows ? 'textarea' : 'input', { class: attrs.rows ? 'textarea' : 'input', ...attrs }, attrs.rows ? obj[key] : null);
      if (!attrs.rows) el.value = obj[key] ?? '';
      el.addEventListener('input', () => { obj[key] = el.value; drawPreviewSoon(); });
      return el;
    };
    const colorInput = (obj, key) => {
      const el = h('input', { type: 'color', class: 'color-input', value: hex(obj[key]) });
      el.addEventListener('input', () => { obj[key] = parseInt(el.value.slice(1), 16); drawPreviewSoon(); });
      return el;
    };
    const b = draft.panel.button;
    const emojiBtn = h('button', { class: 'emoji-btn big', type: 'button', title: 'Button emoji' });
    const drawEmojiBtn = () => emojiBtn.replaceChildren(b.emoji ? emojiNode(b.emoji, 22) : h('span', { class: 'subtle' }, 'None'));
    emojiBtn.addEventListener('click', async () => {
      const emoji = await EmojiPicker.open(emojis);
      if (!emoji) return;
      b.emoji = emoji;
      drawEmojiBtn();
      drawPreview();
    });
    drawEmojiBtn();

    // Preview: the panel, and the first message inside a ticket.
    const preview = h('div', { class: 'ca-form-stack' });
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 100);
    }
    function drawPreview() {
      const bot = App.bot(draft.botId);
      const fill = (t) => String(t || '').replace(/\{user\}/g, 'Anna').replace(/\{mention\}/g, '@Anna').replace(/\{server\}/g, draft.guildName || 'your server');
      const ticketRoles = draft.pingSupport ? roles.filter((r) => draft.supportRoles.includes(r.id)) : [];
      preview.replaceChildren(
        h('div', { class: 'tk-step' }, h('span', { class: 'tk-step-num' }, '1'), 'The panel members press'),
        h('div', { class: 'rr-preview' }, TicketsPage.panelPreview(bot, draft.panel, roles)),
        h('div', { class: 'tk-step' }, h('span', { class: 'tk-step-num' }, '2'), `Inside #${(draft.namePrefix || 'ticket').trim() || 'ticket'}-anna`),
        h(
          'div',
          { class: 'rr-preview' },
          CA.author(bot),
          h('div', { class: 'rr-text' }, h('span', { class: 'rr-mention' }, '@Anna'), ...ticketRoles.map((r) => [' ', h('span', { class: 'rr-mention', style: { color: roleColor(r) } }, `@${r.name}`)])),
          h('div', { class: 'rr-embed', style: { borderLeftColor: hex(draft.ticket.color), marginTop: '6px' } }, fill(draft.ticket.title).trim() ? h('div', { class: 'rr-title' }, fill(draft.ticket.title)) : null, h('div', { class: 'rr-text' }, discordText(fill(draft.ticket.text), { roles })), h('div', { class: 'ticket-field' }, h('b', null, 'Opened by'), h('span', { class: 'rr-mention' }, '@Anna'))),
          h('div', { class: 'row', style: { marginTop: '8px', gap: '8px' } }, TicketsPage.button('Claim', 'success', { name: '🙋' }), TicketsPage.button('Close', 'danger', { name: '🔒' })),
        ),
      );
    }

    loadServer();
    drawRoles();
    drawPreview();

    const ticketText = input(draft.ticket, 'text', { rows: 4, maxlength: 1500 });
    const form = [
      CA.where(draft.botId, draft.guildId, draft.guildName),
      CA.section(
        { icon: 'layout', title: 'The panel', sub: 'The message with the “open a ticket” button' },
        field('Post in', panelSel),
        h('div', { class: 'ca-grid2' }, field('Look', CA.segment([['embed', 'Card', 'layout'], ['text', 'Plain message', 'type']], draft.panel.style, (v) => { draft.panel.style = v; drawPreview(); })), field('Card colour', colorInput(draft.panel, 'color'))),
        field('Title', input(draft.panel, 'title', { maxlength: 256 })),
        field('Message', input(draft.panel, 'text', { rows: 3, maxlength: 2000 })),
        h(
          'div',
          { class: 'ca-button-row' },
          field('Button text', input(b, 'label', { maxlength: 80 })),
          field('Emoji', h('div', { class: 'row', style: { gap: '6px' } }, emojiBtn, h('button', { type: 'button', class: 'icon-btn', title: 'No emoji', 'aria-label': 'No emoji', onclick: () => { b.emoji = null; drawEmojiBtn(); drawPreview(); } }, icon('x')))),
          field('Button colour', CA.swatches(TICKET_BUTTON_STYLES, b.style, (v) => { b.style = v; drawPreview(); })),
        ),
      ),
      CA.section(
        { icon: 'folder', title: 'Ticket channels', sub: 'Where tickets open, and who can see them' },
        h('div', { class: 'ca-grid2' }, field('Open tickets go in', categorySel), field('Channel names start with', input(draft, 'namePrefix', { maxlength: 20, placeholder: 'ticket' }), 'e.g. ticket-anna')),
        field('Staff (support roles)', rolesHost, 'Only the member, these roles and admins can see a ticket. Staff can claim and close tickets.'),
        h('div', { class: 'ca-switches' }, switchEl(draft.pingSupport, (v) => { draft.pingSupport = v; drawPreview(); }, 'Ping the support roles when a ticket opens'), switchEl(draft.userCanClose, (v) => { draft.userCanClose = v; }, 'Members can close their own tickets'), switchEl(draft.askReason, (v) => { draft.askReason = v; }, 'Ask for a reason when closing')),
      ),
      CA.section(
        { icon: 'post', title: 'Inside a new ticket', sub: 'The first message, with Claim and Close buttons under it' },
        field('Title', input(draft.ticket, 'title', { maxlength: 256 })),
        h('div', { class: 'field' }, h('label', null, 'Message'), ticketText, CA.vars(ticketText, ['{user}', '{mention}', '{server}'])),
        field('Card colour', colorInput(draft.ticket, 'color')),
      ),
      CA.section({ icon: 'archive', title: 'Transcripts', sub: 'Saved when a ticket closes, with a link to read it' }, field('Save transcripts in', logSel, 'The whole conversation, images included. Keep this channel private to staff.')),
    ];

    return openModal({
      title: existing ? 'Edit ticket panel' : 'New ticket panel',
      wide: 'xl',
      dismissable: false,
      body: CA.editor('tickets', form, CA.previewCol('Preview', preview, CA.note('The bot needs Manage Channels, Manage Roles, Send Messages, Attach Files and Read Message History.'))),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: existing ? 'Save and update panel' : 'Post in Discord',
          kind: 'primary',
          icon: 'send',
          onClick: async () => {
            if (!draft.guildId) throw new Error('Pick the server.');
            if (!panelSel.value) throw new Error('Pick the channel for the panel.');
            const name = (sel) => (sel.selectedOptions[0]?.textContent || '').replace(/^#/, '');
            const payload = {
              ...draft,
              guildId: draft.guildId,
              guildName: draft.guildName,
              panel: { ...draft.panel, channelId: panelSel.value, channelName: name(panelSel) },
              createCategory: categorySel.value === NEW_CHANNEL,
              categoryId: categorySel.value === NEW_CHANNEL ? '' : categorySel.value,
              categoryName: categorySel.value && categorySel.value !== NEW_CHANNEL ? name(categorySel) : '',
              createLogChannel: logSel.value === NEW_CHANNEL,
              logChannelId: logSel.value === NEW_CHANNEL ? '' : logSel.value,
              logChannelName: logSel.value === NEW_CHANNEL ? '' : name(logSel),
            };
            TicketsPage.data = await api('tickets:save', draft.botId, payload);
            toast(existing ? 'Ticket panel updated' : `Posted in #${payload.panel.channelName}`);
            App.refreshStatus();
            TicketsPage.rerender();
          },
        },
      ],
    });
  },
};
