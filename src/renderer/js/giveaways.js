// Giveaways page: this server's giveaways (running, coming up, ended). Members enter by reacting
// (with 🎉 or an emoji you pick); at the enter-by time the bot picks the winners at random, pings them
// and lists them on the post. They're posted and drawn by the main process (src/main/giveaways.js)
// while the app is open or in the tray, or by the mod portal with 24/7 on. Uses the date helpers and
// FeatureKit from announce.js.

const GIVEAWAY_MAX_WINNERS = 20;
const GIVEAWAY_ENTRIES_FRESH_MS = 60 * 1000;

const GiveawaysPage = {
  data: null,
  error: null,
  loading: false,
  entries: {}, // giveaway id -> { count, at }

  async load() {
    GiveawaysPage.loading = true;
    try {
      GiveawaysPage.data = await api('giveaways:list');
      GiveawaysPage.error = null;
    } catch (err) {
      GiveawaysPage.error = err.message;
    }
    GiveawaysPage.loading = false;
    GiveawaysPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'giveaways') return;
    const scroll = document.getElementById('giveaways-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('giveaways-page');
    if (page) page.scrollTop = scroll;
  },

  // After a save, a post, a draw or a delete: the page, and the sidebar's dots and the dashboard.
  changed() {
    App.refreshStatus();
    GiveawaysPage.rerender();
  },

  render() {
    const page = GiveawaysPage;
    if (!page.data && !page.loading && !page.error) page.load();
    return FeatureKit.page(
      'giveaways-page',
      'giveaways',
      "Post a prize, now or later. Members enter by reacting, and at the enter-by time the bot picks the winners at random, pings them and lists them on the post.",
      [h('button', { class: 'btn primary', disabled: !page.data, onclick: () => page.edit(null) }, icon('plus'), 'New giveaway')],
      () => page.body(),
    );
  },

  body() {
    const page = GiveawaysPage;
    const waiting = FeatureKit.state(page);
    if (waiting) return waiting;
    const list = page.data.filter((g) => Community.inScope(g));
    if (!list.length) {
      return CA.hero({
        badge: 'No giveaways yet',
        title: `Run a giveaway in ${Community.scope().name}`,
        text: 'Post a prize, pick how many win and when entries close. Members enter by reacting, and the bot picks the winners for you.',
        points: [
          ['gift', 'Any prize, any number of winners', 'Up to 20 winners per giveaway'],
          ['clock', 'Now or later', 'Start it straight away or at a time you pick'],
          ['shield', 'Fair entries', 'Only members with a role you pick can win, if you like'],
        ],
        actions: [h('button', { class: 'btn primary', onclick: () => page.edit(null) }, icon('plus'), 'New giveaway')],
        art: h('div', { class: 'rr-preview ca-mini' }, CA.author(App.bot(Community.scope().botId)), h('div', { class: 'rr-embed', style: { borderLeftColor: '#f5b83d' } }, h('div', { class: 'rr-title' }, '🎉 Nitro Classic'), h('div', { class: 'rr-text' }, 'React with 🎉 to enter!\nWinners: 1 · Ends in 2 days')), h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'rr-reaction' }, '🎉', h('span', null, '128')))),
      });
    }
    const running = list.filter((g) => g.messageId && !g.endedAt).sort((a, b) => a.endsAt - b.endsAt);
    const coming = list.filter((g) => !g.messageId && !g.endedAt).sort((a, b) => Number(!!b.start?.on) - Number(!!a.start?.on) || (a.start?.at || 0) - (b.start?.at || 0));
    const ended = list.filter((g) => g.endedAt).sort((a, b) => b.endedAt - a.endedAt);
    const scheduled = coming.filter((g) => g.start?.on).length;
    const picked = ended.reduce((n, g) => n + (g.winnerList?.length || 0), 0);

    return [
      FeatureKit.summary([
        {
          icon: 'gift',
          label: 'Running now',
          value: fmtNum(running.length),
          sub: running.length ? `Next draw ${fmtRelative(running[0].endsAt)}` : 'Nothing to enter right now',
          tone: running.length ? 'feature' : 'zero',
          wide: true,
        },
        { icon: 'clock', label: 'Coming up', value: fmtNum(coming.length), sub: !coming.length ? 'None waiting' : scheduled ? `${scheduled} scheduled to post` : 'Drafts, not scheduled', tone: coming.length ? '' : 'zero' },
        { icon: 'crown', label: 'Ended', value: fmtNum(ended.length), sub: `${fmtNum(picked)} ${picked === 1 ? 'winner' : 'winners'} picked`, tone: ended.length ? '' : 'zero' },
      ]),
      running.length ? FeatureKit.group('Running', running.length, 'Members can enter now', h('div', { class: 'gw-grid' }, running.map((g) => page.liveTile(g)))) : null,
      coming.length ? FeatureKit.group('Coming up', coming.length, 'Scheduled to post, or saved as a draft', FeatureKit.list(coming.map((g) => page.row(g)))) : null,
      ended.length ? FeatureKit.group('Ended', ended.length, 'Winners picked', FeatureKit.list(ended.map((g) => page.row(g)))) : null,
    ];
  },

  // "Ava, Ben and Cleo"
  names(winners) {
    const list = winners.map((w) => w.name || w.id);
    return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] || '';
  },

  // Who, where and how it was started, in a line.
  meta(g, ...more) {
    return [`#${g.channelName || g.channelId}`, ...more, g.requiredRole ? `only @${g.requiredRoleName || 'a role'} can win` : null, g.source === 'command' ? `started with /giveaway${g.ranBy?.name ? ` by ${g.ranBy.name}` : ''}` : `via ${displayName(App.bot(g.botId))}`].filter(Boolean).join(' · ');
  },

  // A running giveaway, as a tile: the prize, entries so far, the winners to pick and the countdown.
  liveTile(g) {
    const page = GiveawaysPage;
    const entered = h('span', { class: 'num' }, '…');
    page.entryCount(g).then((n) => {
      entered.textContent = n == null ? '?' : fmtNum(n);
      if (n == null) entered.title = "Couldn't count entries";
    });
    const endNow = h('button', { class: 'btn sm' }, icon('gift'), 'End now');
    endNow.addEventListener('click', withBusy(endNow, async () => {
      if (!(await confirmDialog({ title: `End "${g.prize}" now?`, message: `Entries close now, and the bot picks ${g.winners === 1 ? 'the winner' : `${g.winners} winners`} and pings them in #${g.channelName || g.channelId}.`, confirmLabel: 'End and pick winners' }))) return;
      GiveawaysPage.data = await api('giveaways:end', g.botId, g.guildId, g.id);
      toast('Winners picked');
      GiveawaysPage.changed();
    }));
    return h(
      'article',
      { class: `gw-tile ${g.problem ? 'problem' : ''}` },
      h(
        'div',
        { class: 'gw-tile-top' },
        h('span', { class: 'gw-live' }, h('span', { class: 'gw-live-dot' }), 'Running'),
        h('span', { class: 'grow' }),
        h('button', { class: 'icon-btn', title: 'Open in Discord', 'aria-label': 'Open in Discord', onclick: () => openExternal(`https://discord.com/channels/${g.guildId}/${g.channelId}/${g.messageId}`) }, icon('external')),
        h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => page.remove(g) }, icon('trash')),
      ),
      h('h3', { class: 'gw-prize', title: g.prize }, h('span', { class: 'gw-emoji' }, emojiNode(g.emoji || { name: '🎉' }, 18)), g.prize),
      h('div', { class: 'gw-meta', title: page.meta(g) }, page.meta(g)),
      h(
        'div',
        { class: 'gw-nums' },
        h('div', null, entered, h('small', null, 'entered')),
        h('div', null, h('span', { class: 'num' }, fmtNum(g.winners)), h('small', null, g.winners === 1 ? 'winner' : 'winners')),
      ),
      h('div', { class: 'gw-ends' }, icon('clock'), h('span', { class: 'ellipsis' }, h('b', null, `Ends ${fmtRelative(g.endsAt)}`), ` · ${fmtWhen(g.endsAt)}`)),
      g.problem ? h('div', { class: 'callout warn gw-problem' }, icon('alert'), h('div', null, g.problem)) : null,
      h('div', { class: 'gw-actions' }, endNow, h('button', { class: 'btn sm ghost', onclick: () => page.edit(g) }, icon('edit'), 'Edit')),
    );
  },

  // A giveaway that's coming up, or has ended, as a row.
  row(g) {
    const page = GiveawaysPage;
    const s = g.start || {};
    const tags = [];
    if (g.endedAt) tags.push(h('span', { class: 'badge' }, icon('check'), `Ended ${fmtRelative(g.endedAt)}`));
    else if (s.on) tags.push(h('span', { class: 'badge teal' }, icon('clock'), `Posts ${fmtWhen(s.at)}`));
    else tags.push(h('span', { class: 'badge' }, 'Draft'));
    if (g.missedAt) tags.push(h('span', { class: 'badge coral' }, icon('alert'), `Missed ${fmtWhen(g.missedAt)} (the app was closed)`));
    if (!g.endedAt) tags.push(h('span', { class: 'badge' }, `Enter by ${fmtWhen(g.endsAt)}`));
    if (g.endedAt) tags.push(h('span', { class: 'badge' }, `${fmtNum(g.entries || 0)} entered`));

    const won = g.winnerList || [];
    const result = g.endedAt
      ? h('div', { class: 'gw-result' }, icon('crown'), h('div', { class: 'grow', style: { minWidth: 0 } }, won.length ? [h('b', null, won.length === 1 ? 'Winner: ' : 'Winners: '), page.names(won)] : g.entries ? 'Nobody who entered could win: they left, or lack the role.' : 'Nobody entered.'))
      : null;

    const postNow = h('button', { class: 'btn sm' }, icon('send'), 'Post now');
    postNow.addEventListener('click', withBusy(postNow, async () => {
      if (!(await confirmDialog({ title: `Post "${g.prize}" now?`, message: `It is posted in #${g.channelName || g.channelId}${g.ping !== 'none' ? `, pinging ${page.pingText(g)}` : ''}. Members can enter until ${fmtWhen(g.endsAt)}.`, confirmLabel: 'Post' }))) return;
      GiveawaysPage.data = await api('giveaways:post', g.botId, g.guildId, g.id);
      toast(`Posted in #${g.channelName || 'the channel'}`);
      GiveawaysPage.changed();
    }));
    const again = h('button', { class: 'btn sm' }, icon('refresh'), 'Pick again');
    again.addEventListener('click', withBusy(again, () => page.reroll(g)));
    const tone = g.problem || g.missedAt ? ['alert', 'warn'] : g.endedAt ? ['crown', 'done'] : s.on ? ['clock', 'feature'] : ['fileText', ''];

    return FeatureKit.row({
      icon: tone[0],
      tone: tone[1],
      title: g.prize,
      meta: page.meta(g, `${g.winners} ${g.winners === 1 ? 'winner' : 'winners'}`),
      tags,
      extra: result,
      problem: g.problem,
      actions: [
        g.messageId ? null : postNow,
        g.endedAt && g.messageId && g.entries ? again : null,
        g.endedAt ? null : h('button', { class: 'btn sm', onclick: () => page.edit(g) }, icon('edit'), 'Edit'),
        g.messageId ? h('button', { class: 'icon-btn', title: 'Open in Discord', 'aria-label': 'Open in Discord', onclick: () => openExternal(`https://discord.com/channels/${g.guildId}/${g.channelId}/${g.messageId}`) }, icon('external')) : null,
        h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => page.remove(g) }, icon('trash')),
      ],
    });
  },

  pingText(g) {
    return g.ping === 'everyone' ? '@everyone' : g.ping === 'here' ? '@here' : `@${g.pingName || 'a role'}`;
  },

  // Entries so far, read from the reactions on the post at most once a minute.
  async entryCount(g) {
    const cached = GiveawaysPage.entries[g.id];
    if (cached && Date.now() - cached.at < GIVEAWAY_ENTRIES_FRESH_MS) return cached.count;
    const count = await api('giveaways:entries', g.botId, g.guildId, g.id).catch(() => null);
    GiveawaysPage.entries[g.id] = { count, at: Date.now() };
    return count;
  },

  // Pick new winners for the ones ticked (a winner who didn't reply, say), and for any places left unfilled.
  async reroll(g) {
    const winners = g.winnerList || [];
    const replace = new Set();
    const unfilled = Math.max(0, g.winners - winners.length);
    const ok = await confirmDialog({
      title: `Pick again for "${g.prize}"?`,
      message: h(
        'div',
        { class: 'stack', style: { gap: '10px' } },
        winners.length ? h('p', null, 'Tick the winners to replace. New winners are picked at random from the members who entered and haven\'t won this giveaway, and pinged in a reply.') : null,
        winners.length
          ? h(
              'div',
              { class: 'gw-pick' },
              winners.map((w) => {
                const box = h('input', { type: 'checkbox' });
                box.addEventListener('change', () => (box.checked ? replace.add(w.id) : replace.delete(w.id)));
                return h('label', { class: 'check' }, box, h('span', { class: 'ellipsis' }, w.name || w.id));
              }),
            )
          : null,
        unfilled ? h('p', { class: 'subtle' }, `${unfilled} ${unfilled === 1 ? 'place wasn\'t' : 'places weren\'t'} filled the first time, so ${unfilled === 1 ? 'it\'s' : 'they\'re'} picked too.`) : null,
      ),
      confirmLabel: 'Pick again',
    });
    if (!ok) return;
    if (!replace.size && !unfilled) return toast('Tick the winners to replace first.', 'error');
    GiveawaysPage.data = await api('giveaways:reroll', g.botId, g.guildId, g.id, [...replace]);
    toast('New winners picked');
    GiveawaysPage.changed();
  },

  async remove(g) {
    let deleteMessage = false;
    const ok = await confirmDialog({
      title: `Delete "${g.prize}"?`,
      message: h('div', { class: 'stack', style: { gap: '12px' } }, h('p', null, g.messageId && !g.endedAt ? 'It is removed from this list and no winners are picked.' : 'It is removed from this list.'), g.messageId ? switchEl(false, (val) => (deleteMessage = val), 'Also delete the giveaway post in Discord') : null),
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      GiveawaysPage.data = await api('giveaways:delete', g.botId, g.guildId, g.id, deleteMessage);
      toast('Giveaway deleted');
    } catch (err) {
      toastError(err);
    }
    GiveawaysPage.changed();
  },

  /* ---------- Builder ---------- */
  // A new giveaway goes in the server picked in the sidebar; an existing one stays in its server.
  async edit(existing) {
    const scope = Community.scope();
    if (!scope) return undefined;
    const nextHour = Math.ceil(Date.now() / 3600e3) * 3600e3;
    const draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : { botId: scope.botId, guildId: scope.guildId, guildName: scope.name, channelId: '', prize: '', description: '', winners: 1, endsAt: nextHour + 7 * 86400e3, requiredRole: '', ping: 'none', emoji: { name: '🎉' }, color: 0xfaa61a, image: '', imageFile: '', start: { on: false, at: nextHour } };
    if (!App.bot(draft.botId)) draft.botId = scope.botId;
    if (!draft.emoji?.name) draft.emoji = { name: '🎉' };
    // Giveaways from before these existed.
    draft.ranBy ||= { name: '', icon: '' };
    draft.fields ||= [];
    draft.thumbnail ||= '';
    draft.footer ||= '';
    const posted = !!existing?.messageId;
    let roles = [];
    let emojis = []; // the server's own, for the emoji picker

    const options = (sel, list, value) => {
      sel.replaceChildren(...list.map(([v, label]) => h('option', { value: v }, label)));
      sel.value = list.some(([v]) => v === value) ? value : list[0]?.[0] || '';
    };
    // The server is fixed (the one picked in the sidebar, or the giveaway's own).
    const guildSel = selectEl([[draft.guildId, draft.guildName || scope.name]], draft.guildId);
    const channelSel = selectEl([['', 'Loading channels…']], '', (v) => { draft.channelId = v; });
    const pingSel = selectEl([['none', 'No ping']], draft.ping, (v) => { draft.ping = v; drawPreview(); });
    const roleSel = selectEl([['', 'Anyone who enters']], draft.requiredRole, (v) => { draft.requiredRole = v; drawPreview(); });
    channelSel.disabled = posted;

    const loadServer = async () => {
      let channels = [];
      roles = [];
      emojis = [];
      if (draft.guildId) {
        try {
          const [list, roleList, emojiList] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/roles`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/emojis`).catch(() => [])]);
          emojis = emojiList;
          channels = list.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
          roles = roleList.filter((r) => r.id !== draft.guildId && !r.managed).sort((a, b) => b.position - a.position);
        } catch {
          channels = [];
        }
      }
      options(channelSel, draft.guildId ? [['', 'Pick a channel…'], ...channels.map((c) => [c.id, `#${c.name}${c.type === 5 ? ' (announcements)' : ''}`])] : [['', 'Pick a server first']], draft.channelId);
      options(pingSel, [['none', 'No ping'], ['everyone', '@everyone'], ['here', '@here (online members)'], ...roles.map((r) => [r.id, `@${r.name}`])], draft.ping);
      options(roleSel, [['', 'Anyone who enters'], ...roles.map((r) => [r.id, `@${r.name}`])], draft.requiredRole);
      if (draft.guildId) {
        draft.channelId = channelSel.value;
        draft.ping = pingSel.value;
        draft.requiredRole = roleSel.value;
      }
      drawPreview();
    };

    // Inputs that redraw the preview as you type.
    const input = (obj, key, attrs = {}) => {
      const el = h(attrs.rows ? 'textarea' : 'input', { class: attrs.rows ? 'textarea' : 'input', ...attrs }, attrs.rows ? obj[key] : null);
      if (!attrs.rows) el.value = obj[key] ?? '';
      el.addEventListener('input', () => { obj[key] = el.value; drawPreviewSoon(); });
      return el;
    };
    const winnersInput = h('input', { type: 'number', class: 'input', min: 1, max: GIVEAWAY_MAX_WINNERS, value: draft.winners });
    winnersInput.addEventListener('input', () => { draft.winners = Number(winnersInput.value); drawPreviewSoon(); });
    const endsInput = h('input', { type: 'datetime-local', class: 'input', value: toLocalInput(draft.endsAt) });
    endsInput.addEventListener('change', () => { draft.endsAt = fromLocalInput(endsInput.value); drawPreview(); });
    const colour = h('input', { type: 'color', class: 'color-input', value: `#${Number(draft.color).toString(16).padStart(6, '0')}` });
    colour.addEventListener('input', () => { draft.color = parseInt(colour.value.slice(1), 16); drawPreviewSoon(); });
    // The emoji members react with: any standard one or one of the server's own.
    const emojiBtn = h('button', { class: 'emoji-btn big', type: 'button', title: posted ? "It can't change once posted" : 'Change emoji', disabled: posted }, emojiNode(draft.emoji, 26));
    emojiBtn.addEventListener('click', async () => {
      const emoji = await EmojiPicker.open(emojis);
      if (!emoji) return;
      draft.emoji = emoji;
      emojiBtn.replaceChildren(emojiNode(emoji, 26));
      drawPreview();
    });

    const imageHost = FeatureKit.imagePicker(draft, () => drawPreview(), input);
    const fieldsKit = FeatureKit.fieldsEditor(draft.fields, () => drawPreview(), input);

    // When to post it
    const startInput = h('input', { type: 'datetime-local', class: 'input', value: toLocalInput(draft.start.at || Date.now() + 3600e3) });
    startInput.addEventListener('change', () => { draft.start.at = fromLocalInput(startInput.value); });

    /* Preview */
    const preview = h('div', { class: 'rr-preview ann-preview' });
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 120);
    }
    async function drawPreview() {
      const bot = App.bot(draft.botId);
      const ping = draft.ping === 'everyone' ? '@everyone' : draft.ping === 'here' ? '@here' : roles.some((r) => r.id === draft.ping) ? `<@&${draft.ping}>` : '';
      const role = roles.find((r) => r.id === draft.requiredRole);
      const image = draft.imageFile ? await AnnouncePage.image(draft.imageFile) : draft.image;
      // The card's text as the bot writes it (src/main/giveaways.js), drawn the way Discord shows it.
      const e = draft.emoji;
      const emojiText = e.id ? `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>` : e.name;
      const at = Math.floor((draft.endsAt || Date.now()) / 1000);
      const lines = [`React with ${emojiText} to enter!`, `**Winners:** ${Number(draft.winners) || 1}`, `**Enter by:** <t:${at}:f> (<t:${at}:R>)`];
      if (role) lines.push(`Only members with <@&${role.id}> can win.`);
      const cardText = [...(draft.description.trim() ? [draft.description.trim(), ''] : []), ...lines].join('\n');
      const parts = [FeatureKit.author(bot)];
      if (ping) parts.push(h('div', { class: 'rr-text' }, discordText(ping, { roles })));
      const ranBy = draft.ranBy.name.trim().replace(/^ran by\s*:?\s*/i, '');
      const fields = draft.fields.filter((f) => f.name || f.value);
      parts.push(
        h(
          'div',
          { class: 'rr-embed ann-embed', style: { borderLeftColor: colour.value } },
          h(
            'div',
            { class: 'ann-embed-top' },
            h(
              'div',
              { class: 'grow', style: { minWidth: 0 } },
              ranBy ? h('div', { class: 'ann-author' }, draft.ranBy.icon ? h('img', { src: draft.ranBy.icon, alt: '' }) : null, `Ran by ${ranBy}`) : null,
              h('div', { class: 'rr-title' }, `🎉 ${draft.prize.trim() || 'Your prize'}`),
              h('div', { class: 'rr-text' }, discordText(cardText, { roles })),
              fields.length ? h('div', { class: 'ann-fields' }, fields.map((f) => h('div', { class: f.inline ? 'inline' : 'full' }, h('b', null, f.name), h('div', { class: 'rr-text' }, discordText(f.value, { roles }))))) : null,
            ),
            draft.thumbnail.trim() ? h('img', { class: 'ann-thumb', src: draft.thumbnail.trim(), alt: '' }) : null,
          ),
          image ? h('img', { class: 'ann-image', src: image, alt: '' }) : null,
          draft.footer.trim() ? h('div', { class: 'ann-foot' }, draft.footer.trim()) : null,
        ),
        h('div', { class: 'row wrap', style: { gap: '6px', marginTop: '8px' } }, h('span', { class: 'rr-reaction' }, emojiNode(draft.emoji, 16), h('span', null, '1'))),
      );
      preview.replaceChildren(...parts);
    }

    loadServer();
    drawPreview();

    const payload = () => ({
      ...draft,
      winners: Number(winnersInput.value),
      endsAt: fromLocalInput(endsInput.value),
      guildId: guildSel.value || draft.guildId,
      guildName: guildSel.selectedOptions[0]?.textContent || draft.guildName,
      channelId: channelSel.value || draft.channelId,
      channelName: (channelSel.selectedOptions[0]?.textContent || '').replace(/^#/, '').replace(/ \(announcements\)$/, '') || draft.channelName,
      ping: pingSel.value,
      pingName: (pingSel.selectedOptions[0]?.textContent || '').replace(/^@/, ''),
      requiredRole: roleSel.value,
      requiredRoleName: roleSel.value ? (roleSel.selectedOptions[0]?.textContent || '').replace(/^@/, '') : '',
    });
    const check = () => {
      if (!posted && (!guildSel.value || !channelSel.value)) throw new Error('Pick the channel to post in.');
    };
    const save = async ({ post = false } = {}) => {
      check();
      const p = payload();
      if (post && p.ping !== 'none' && !(await confirmDialog({ title: 'Post it now?', message: `This pings ${GiveawaysPage.pingText(p)}.`, confirmLabel: 'Post' }))) return false;
      GiveawaysPage.data = await api('giveaways:save', draft.botId, post ? { ...p, start: { ...p.start, on: false } } : p, { post });
      if (posted) toast('Saved, and the post in Discord now matches');
      else toast(post ? `Posted in #${p.channelName}` : p.start.on ? `Scheduled for ${fmtWhen(p.start.at)}` : 'Saved as a draft');
      GiveawaysPage.changed();
      return undefined;
    };
    const actions = posted
      ? [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save and update in Discord', kind: 'primary', icon: 'refresh', onClick: () => save() }]
      : [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save', kind: '', icon: 'save', onClick: () => save() }, { label: 'Post now', kind: 'primary', icon: 'send', onClick: () => save({ post: true }) }];

    const form = [
      FeatureKit.section(
        { icon: 'hash', title: 'Where it posts', hint: posted ? "It's already posted, so it stays in its channel. Saving updates the post." : null },
        FeatureKit.where(draft.botId, draft.guildId, draft.guildName || scope.name),
        FeatureKit.pair(field('Channel', channelSel), field('Ping', pingSel)),
      ),
      FeatureKit.section(
        { icon: 'gift', title: 'The prize' },
        field('Prize', input(draft, 'prize', { maxlength: 200, placeholder: 'e.g. 1 month of Discord Nitro' })),
        field('Text (optional)', input(draft, 'description', { rows: 3, maxlength: 2000, placeholder: 'How to claim it, rules…' }), 'Discord formatting works: **bold**, *italics*, [links](https://…) and more.'),
        FeatureKit.pair(field('Ran by (optional)', input(draft.ranBy, 'name', { maxlength: 248, placeholder: 'e.g. Meg (mod)' }), 'Shown at the top as "Ran by …".'), field('Ran by picture (link)', input(draft.ranBy, 'icon', { placeholder: 'https://…', maxlength: 2048 }), 'A small round picture next to it.')),
      ),
      FeatureKit.section(
        { icon: 'crown', title: 'Entering and winning' },
        FeatureKit.pair(field('Winners', winnersInput, `1 to ${GIVEAWAY_MAX_WINNERS}`), field('Enter by', endsInput, "The winners are picked then, at your PC's time.")),
        FeatureKit.pair(
          field('Who can win', roleSel, 'Anyone can enter, but only members with this role can be picked.'),
          field('Enter with', h('div', { class: 'row' }, emojiBtn), posted ? 'Members already react with it, so it stays.' : 'Members react with this to enter. Server emojis work too.'),
        ),
      ),
      FeatureKit.section(
        { icon: 'layout', title: 'Card look', hint: 'Optional: colour, pictures, fields and a footer' },
        h('div', { class: 'ann-pair ann-pair-color' }, field('Footer', input(draft, 'footer', { maxlength: 2048, placeholder: 'Small text at the bottom of the card' })), field('Colour', colour)),
        field('Big picture', imageHost),
        field('Small picture, top right (link)', input(draft, 'thumbnail', { placeholder: 'https://…', maxlength: 2048 })),
      ),
      FeatureKit.section({ icon: 'rows', title: 'Fields', hint: 'Titled blocks of text on the card', control: fieldsKit.add }, fieldsKit.host),
      posted
        ? null
        : FeatureKit.section(
            { icon: 'calendar', title: 'Post it later', hint: 'Scheduled giveaways are posted while this app is open or in the tray, or by your mod portal with Run 24/7. Winners are picked the same way.', toggle: [draft.start.on, (v) => { draft.start.on = v; }] },
            field('Post on', startInput),
          ),
    ].filter(Boolean);

    return openModal({
      title: existing ? `Edit "${existing.prize}"` : 'New giveaway',
      wide: 'xl',
      dismissable: false,
      body: FeatureKit.editor('giveaways', form, FeatureKit.previewCol('Preview', preview)),
      actions,
    });
  },
};

// Something was posted or drawn: refresh the list if it's showing and something changed.
onEvent('giveaways:changed', () => {
  if (App.route.page !== 'giveaways' || document.querySelector('#modal-root .modal')) return;
  api('giveaways:list')
    .then((data) => {
      if (JSON.stringify(data) === JSON.stringify(GiveawaysPage.data)) return;
      GiveawaysPage.data = data;
      GiveawaysPage.error = null;
      GiveawaysPage.rerender();
    })
    .catch(() => {});
});
