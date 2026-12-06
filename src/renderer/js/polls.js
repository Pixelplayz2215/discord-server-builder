// Polls page: this server's reaction polls (open and ended), with a coloured bar under each answer,
// posted from here or with /poll in Discord. The main process redraws the bars as votes come in,
// while the app is open or in the tray. Uses FeatureKit from announce.js.

// Bar colours: [name, label, the square Discord shows, its colour in the app].
const POLL_COLORS = [
  ['red', 'Red', '🟥', '#dd2e44'],
  ['orange', 'Orange', '🟧', '#f4900c'],
  ['yellow', 'Yellow', '🟨', '#fdcb58'],
  ['green', 'Green', '🟩', '#78b159'],
  ['blue', 'Blue', '🟦', '#55acee'],
  ['purple', 'Purple', '🟪', '#aa8ed6'],
  ['brown', 'Brown', '🟫', '#c1694f'],
  ['white', 'White', '⬜', '#e6e7e8'],
  ['black', 'Black', '⬛', '#31373d'],
];
const POLL_MIN = 2;
const POLL_MAX = 4;
const POLL_SAMPLE = [5, 3, 2, 1]; // votes in the editor's preview, so the colours show
const POLL_STARTERS = [['1️⃣', 'blue'], ['2️⃣', 'green'], ['3️⃣', 'yellow'], ['4️⃣', 'red']];
const pollColor = (name) => POLL_COLORS.find(([c]) => c === name) || POLL_COLORS[4];
const votesLabel = (n) => `${n} vote${n === 1 ? '' : 's'}`;

function pollResults(options, counts = []) {
  const votes = options.map((_, i) => Math.max(0, Number(counts[i]) || 0));
  const total = votes.reduce((a, b) => a + b, 0);
  return { votes, total, shares: votes.map((v) => (total ? v / total : 0)), top: Math.max(0, ...votes) };
}

// A bar as Discord shows it: ten squares, 10% each.
function pollSquares(color, share) {
  const filled = Math.round(share * 10);
  return pollColor(color)[2].repeat(filled) + (color === 'black' ? '⬜' : '⬛').repeat(10 - filled);
}

const PollsPage = {
  data: null,
  error: null,
  loading: false,

  async load() {
    PollsPage.loading = true;
    try {
      PollsPage.data = await api('polls:list');
      PollsPage.error = null;
    } catch (err) {
      PollsPage.error = err.message;
    }
    PollsPage.loading = false;
    PollsPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'polls') return;
    const scroll = document.getElementById('polls-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('polls-page');
    if (page) page.scrollTop = scroll;
  },

  // After a post, an end or a delete: the page, and the sidebar's dots and the dashboard.
  changed() {
    App.refreshStatus();
    PollsPage.rerender();
  },

  render() {
    const page = PollsPage;
    if (!page.data && !page.loading && !page.error) page.load();
    return FeatureKit.page(
      'polls-page',
      'polls',
      "Members vote by reacting, and the bars fill in like Discord's own polls. Members can also start one with /poll in Discord (turn on slash commands on Bots & setup); those show up here too.",
      [h('button', { class: 'btn primary', disabled: !page.data, onclick: () => page.edit(null) }, icon('plus'), 'New poll')],
      () => page.body(),
    );
  },

  body() {
    const page = PollsPage;
    const waiting = FeatureKit.state(page);
    if (waiting) return waiting;
    const list = page.data.filter((p) => Community.inScope(p));
    if (!list.length) {
      const bar = (emoji, label, pct, color) => h('div', { class: 'poll-preview-answer' }, h('div', { class: 'rr-line' }, h('span', null, emoji), h('b', null, label), h('span', { style: { marginLeft: 'auto', color: '#b5bac1' } }, `${pct}%`)), h('div', { style: { height: '8px', borderRadius: '4px', background: '#1e1f22', overflow: 'hidden' } }, h('div', { style: { width: `${pct}%`, height: '100%', background: color } })));
      return CA.hero({
        badge: 'No polls yet',
        title: `Ask ${Community.scope().name} a question`,
        text: 'Up to 4 answers, each with its own emoji. Members vote by reacting, and the bot draws a bar under each answer in its own colour.',
        points: [
          ['poll', 'Live bars', 'They fill in as members vote'],
          ['check', 'One answer or several', 'Your choice for each poll'],
          ['command', '/poll in Discord too', 'With slash commands on, anyone can start one'],
        ],
        actions: [h('button', { class: 'btn primary', onclick: () => page.edit(null) }, icon('plus'), 'New poll')],
        art: h('div', { class: 'rr-preview ca-mini' }, CA.author(App.bot(Community.scope().botId)), h('div', { class: 'rr-embed', style: { borderLeftColor: '#22b8e6' } }, h('div', { class: 'rr-title' }, 'Next movie night?'), h('div', { class: 'stack', style: { gap: '8px', marginTop: '6px' } }, bar('🍿', 'Friday', 58, '#22b8e6'), bar('🎬', 'Saturday', 30, '#ec5fa8'), bar('🌙', 'Sunday', 12, '#f5b83d')))),
      });
    }
    const newest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
    const open = list.filter((p) => !p.ended).sort(newest);
    const ended = list.filter((p) => p.ended).sort(newest);
    const votesIn = (polls) => polls.reduce((n, p) => n + pollResults(p.options, p.counts).total, 0);
    const fromCommand = list.filter((p) => p.source === 'command').length;

    return [
      FeatureKit.summary([
        { icon: 'poll', label: 'Open polls', value: fmtNum(open.length), sub: open.length ? `${votesLabel(votesIn(open))} so far` : 'Nothing to vote on right now', tone: open.length ? 'feature' : 'zero', wide: true },
        { icon: 'check', label: 'Ended', value: fmtNum(ended.length), sub: ended.length ? `${votesLabel(votesIn(ended))} in all` : 'None yet', tone: ended.length ? '' : 'zero' },
        { icon: 'command', label: 'From /poll', value: fmtNum(fromCommand), sub: "Members' polls", tone: fromCommand ? '' : 'zero' },
      ]),
      open.length ? FeatureKit.group('Open', open.length, 'Bars update as votes come in', h('div', { class: 'pl-grid' }, open.map((p) => page.pollCard(p)))) : null,
      ended.length ? FeatureKit.group('Ended', ended.length, 'Final results', FeatureKit.list(ended.map((p) => page.endedRow(p)))) : null,
    ];
  },

  from(p) {
    const bot = App.bot(p.botId);
    return [`#${p.channelName || p.channelId}`, p.source === 'command' ? `/poll by ${p.by?.name || 'a member'}` : `posted from the app`, p.createdAt ? fmtRelative(p.createdAt) : null, `via ${bot ? displayName(bot) : 'a removed bot'}`].filter(Boolean).join(' · ');
  },

  // An open poll, as a card with its bars.
  pollCard(p) {
    const page = PollsPage;
    const { votes, total, shares, top } = pollResults(p.options, p.counts);
    const answers = p.options.map((o, i) =>
      h(
        'div',
        { class: `pl-answer ${total && votes[i] === top ? 'lead' : ''}` },
        h(
          'div',
          { class: 'pl-answer-head' },
          emojiNode(o.emoji, 18),
          h('span', { class: 'grow ellipsis' }, o.label),
          h('b', { class: 'num' }, `${Math.round(shares[i] * 100)}%`),
          h('span', { class: 'pl-votes' }, votesLabel(votes[i])),
        ),
        h('div', { class: 'pl-track' }, h('div', { class: 'pl-fill', style: { width: `${shares[i] * 100}%`, background: pollColor(o.color)[3] } })),
      ),
    );
    const end = h('button', { class: 'btn sm' }, icon('check'), 'End poll');
    end.addEventListener('click', withBusy(end, () => page.end(p)));
    return h(
      'article',
      { class: `pl-card ${p.problem ? 'problem' : ''}` },
      h(
        'div',
        { class: 'pl-card-top' },
        h('span', { class: 'gw-live' }, h('span', { class: 'gw-live-dot' }), 'Open'),
        h('span', { class: 'badge' }, p.multiple ? 'Several answers' : 'One answer'),
        h('span', { class: 'grow' }),
        p.messageId ? h('button', { class: 'icon-btn', title: 'Open in Discord', 'aria-label': 'Open in Discord', onclick: () => openExternal(`https://discord.com/channels/${p.guildId}/${p.channelId}/${p.messageId}`) }, icon('external')) : null,
        h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => page.remove(p) }, icon('trash')),
      ),
      h('h3', { class: 'pl-question', title: p.title }, p.title),
      h('div', { class: 'gw-meta', title: page.from(p) }, page.from(p)),
      h('div', { class: 'pl-answers' }, answers),
      p.problem ? h('div', { class: 'callout warn gw-problem' }, icon('alert'), h('div', null, p.problem)) : null,
      h('div', { class: 'pl-card-foot' }, h('span', { class: 'pl-total' }, h('b', { class: 'num' }, fmtNum(total)), total === 1 ? ' vote' : ' votes'), h('span', { class: 'grow' }), end, h('button', { class: 'btn sm ghost', onclick: () => page.edit(p) }, icon('edit'), 'Edit')),
    );
  },

  // An ended poll, as a row: the winner, and every answer's share in one bar.
  endedRow(p) {
    const page = PollsPage;
    const { votes, total, shares, top } = pollResults(p.options, p.counts);
    const winners = total ? p.options.filter((_, i) => votes[i] === top) : [];
    const result = h(
      'div',
      { class: 'pl-result' },
      total ? h('div', { class: 'pl-stack', title: p.options.map((o, i) => `${o.label}: ${Math.round(shares[i] * 100)}%`).join('\n') }, p.options.map((o, i) => (shares[i] ? h('span', { style: { width: `${shares[i] * 100}%`, background: pollColor(o.color)[3] } }) : null))) : null,
      h(
        'div',
        { class: 'pl-result-line' },
        winners.length
          ? [h('span', { title: 'Most votes' }, '🏆'), winners.map((o) => h('span', { class: 'pl-winner' }, emojiNode(o.emoji, 15), h('b', { class: 'ellipsis' }, o.label))), h('span', { class: 'subtle' }, `${Math.round((top / total) * 100)}% · ${votesLabel(total)} in all`)]
          : h('span', { class: 'subtle' }, 'Nobody voted.'),
      ),
    );
    return FeatureKit.row({
      icon: p.problem ? 'alert' : 'trophy',
      tone: p.problem ? 'warn' : 'done',
      title: p.title,
      meta: page.from(p),
      tags: [h('span', { class: 'badge' }, p.multiple ? 'Several answers' : 'One answer')],
      extra: result,
      problem: p.problem,
      actions: [
        p.messageId ? h('button', { class: 'icon-btn', title: 'Open in Discord', 'aria-label': 'Open in Discord', onclick: () => openExternal(`https://discord.com/channels/${p.guildId}/${p.channelId}/${p.messageId}`) }, icon('external')) : null,
        h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => page.remove(p) }, icon('trash')),
      ],
    });
  },

  async end(p) {
    const ok = await confirmDialog({
      title: 'End this poll?',
      message: 'The bars show the final results, with a trophy on the winner, and new votes stop counting. The message stays in Discord.',
      confirmLabel: 'End poll',
    });
    if (!ok) return;
    try {
      PollsPage.data = await api('polls:end', p.botId, p.guildId, p.id);
      toast('Poll ended');
    } catch (err) {
      toastError(err);
      PollsPage.load();
      return;
    }
    PollsPage.changed();
  },

  async remove(p) {
    let deleteMessage = true;
    const ok = await confirmDialog({
      title: 'Delete this poll?',
      message: h('div', { class: 'stack', style: { gap: '12px' } }, h('p', null, 'It leaves this list and its bars stop updating.'), switchEl(true, (v) => (deleteMessage = v), 'Also delete the message in Discord')),
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      PollsPage.data = await api('polls:delete', p.botId, p.guildId, p.id, deleteMessage);
      toast('Poll deleted');
    } catch (err) {
      toastError(err);
    }
    PollsPage.changed();
  },

  // A new poll goes in the server picked in the sidebar; a posted one stays where it is.
  async edit(existing) {
    const scope = Community.scope();
    if (!scope) return undefined;
    const draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : { botId: scope.botId, guildId: scope.guildId, channelId: '', title: '', message: '', style: 'embed', color: 0x7f8cf0, multiple: true, options: POLL_STARTERS.slice(0, POLL_MIN).map(([name, color]) => ({ emoji: { name }, label: '', color })) };
    if (!App.bot(draft.botId)) draft.botId = scope.botId;
    let emojis = [];

    const options = (sel, list, value) => {
      sel.replaceChildren(...list.map(([v, label]) => h('option', { value: v }, label)));
      sel.value = list.some(([v]) => v === value) ? value : list[0]?.[0] || '';
    };
    const guildName = existing?.guildName || scope.name;
    const guildSel = selectEl([[draft.guildId, guildName]], draft.guildId);
    const channelSel = selectEl([['', 'Loading channels…']], '');
    // A posted poll stays where it is: moving it would lose its votes.
    channelSel.disabled = !!existing;
    channelSel.addEventListener('change', () => { draft.channelId = channelSel.value; });

    // The server's channels and its own emojis.
    const loadServer = async () => {
      emojis = [];
      if (!draft.guildId) {
        options(channelSel, [['', 'Pick a server first']], '');
        return;
      }
      options(channelSel, [['', 'Loading channels…']], '');
      try {
        const [channels, emojiList] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/emojis`).catch(() => [])]);
        const textual = channels.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
        options(channelSel, [['', 'Pick a channel…'], ...textual.map((c) => [c.id, `#${c.name}`])], draft.channelId);
        draft.channelId = channelSel.value;
        emojis = emojiList;
      } catch (err) {
        options(channelSel, [['', `Couldn't load the server: ${err.message}`]], '');
      }
    };

    const title = h('input', { class: 'input', value: draft.title, maxlength: 256, placeholder: 'e.g. What should we play on Friday?' });
    const message = h('textarea', { class: 'textarea', rows: 3, maxlength: 900, placeholder: 'More about the poll (optional)' }, draft.message);
    // Card or plain message, as a segmented control.
    const styleSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Look' });
    for (const [value, label, ic] of [['embed', 'Card', 'layout'], ['text', 'Plain message', 'type']]) {
      const btn = h('button', { type: 'button', class: `seg-btn ${draft.style === value ? 'active' : ''}` }, icon(ic), label);
      btn.addEventListener('click', () => {
        draft.style = value;
        for (const b of styleSeg.children) b.classList.toggle('active', b === btn);
        colorWrap.style.display = value === 'embed' ? '' : 'none';
        drawPreview();
      });
      styleSeg.append(btn);
    }
    const color = h('input', { type: 'color', class: 'color-input', value: `#${(draft.color ?? 0x7f8cf0).toString(16).padStart(6, '0')}` });
    const colorWrap = h('div', { style: { display: draft.style === 'embed' ? '' : 'none' } }, field('Card colour', color));
    const multiple = switchEl(draft.multiple !== false, (v) => { draft.multiple = v; oneHint.style.display = v ? 'none' : ''; drawPreview(); }, 'Members can pick more than one answer');
    const oneHint = h('p', { class: 'hint', style: { margin: '-4px 0 0', display: draft.multiple !== false ? 'none' : '' } }, 'When someone picks another answer, the bot takes back their old reaction. That needs Manage Messages, and only happens while this app is running.');
    for (const el of [title, message]) el.addEventListener('input', drawPreviewSoon);
    color.addEventListener('input', () => { draft.color = parseInt(color.value.slice(1), 16); drawPreview(); });

    const answersHost = h('div', { class: 'ann-items' });
    const addBtn = h('button', { class: 'btn sm', type: 'button' }, icon('plus'), 'Add an answer');
    addBtn.addEventListener('click', () => {
      const [name, colorName] = POLL_STARTERS.find(([e]) => !draft.options.some((o) => sameEmojiUi(o.emoji, { name: e }))) || POLL_STARTERS[0];
      draft.options.push({ emoji: { name }, label: '', color: colorName });
      drawAnswers();
    });
    const answersSec = FeatureKit.section({ icon: 'poll', title: 'Answers', hint: ' ', control: addBtn }, answersHost);
    const answersHint = answersSec.querySelector('.hint');

    // A new emoji brings its own bar colour; the colour can still be changed after.
    const matchColor = async (answer, i) => {
      try {
        answer.color = await api('polls:emojiColor', answer.emoji, i);
      } catch {
        // keep the current colour
      }
      drawAnswers();
    };

    function drawAnswers() {
      answersHost.replaceChildren(
        ...draft.options.map((answer, i) => {
          const emojiBtn = h('button', { class: 'emoji-btn big', type: 'button', title: 'Change emoji' }, emojiNode(answer.emoji, 26));
          emojiBtn.addEventListener('click', async () => {
            const emoji = await EmojiPicker.open(emojis);
            if (!emoji) return;
            if (draft.options.some((o, j) => j !== i && sameEmojiUi(o.emoji, emoji))) return toast('That emoji is already used in this poll.', 'error');
            answer.emoji = emoji;
            drawAnswers();
            matchColor(answer, i);
          });
          const text = h('input', { class: 'input', value: answer.label, maxlength: 55, placeholder: `Answer ${i + 1}` });
          text.addEventListener('input', () => { answer.label = text.value; drawPreviewSoon(); });
          const swatch = h('span', { class: 'pl-swatch', style: { background: pollColor(answer.color)[3] } });
          const colorSel = selectEl(POLL_COLORS.map(([c, label, square]) => [c, `${square} ${label}`]), answer.color || 'blue', (v) => { answer.color = v; swatch.style.background = pollColor(v)[3]; drawPreview(); });
          colorSel.classList.add('pl-color');
          colorSel.title = 'Bar colour';
          colorSel.setAttribute('aria-label', `Bar colour for answer ${i + 1}`);
          return h(
            'div',
            { class: 'pl-answer-row' },
            swatch,
            emojiBtn,
            text,
            colorSel,
            h('button', { class: 'icon-btn danger', type: 'button', title: 'Remove', 'aria-label': 'Remove this answer', disabled: draft.options.length <= POLL_MIN, onclick: () => { draft.options.splice(i, 1); drawAnswers(); } }, icon('x')),
          );
        }),
      );
      addBtn.disabled = draft.options.length >= POLL_MAX;
      answersHint.textContent = `${draft.options.length} of ${POLL_MAX}. Each bar starts in its emoji's colour; pick another next to it.`;
      drawPreview();
    }

    // A rough picture of the poll in Discord, with sample votes so the bar colours show.
    const preview = h('div', { class: 'rr-preview' });
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 120);
    }
    function drawPreview() {
      const { votes, total, shares } = pollResults(draft.options, POLL_SAMPLE);
      const answerEls = draft.options.map((o, i) =>
        h(
          'div',
          { class: 'pl-preview-answer' },
          h('div', { class: 'rr-line' }, emojiNode(o.emoji, 18), h('b', null, o.label.trim() || `Answer ${i + 1}`)),
          h('div', null, h('span', { class: 'emoji-char pl-squares' }, pollSquares(o.color, shares[i])), h('b', null, ` ${Math.round(shares[i] * 100)}%`), ` · ${votesLabel(votes[i])}`),
        ),
      );
      const text = message.value.trim();
      const status = `📊 ${votesLabel(total)} · React to vote`;
      const inner = [
        h('div', { class: 'rr-title' }, title.value.trim() || 'Your question'),
        text ? h('div', { class: 'rr-text' }, discordText(text)) : null,
        h('div', { class: 'pl-hint' }, draft.multiple !== false ? 'Select one or more answers' : 'Select one answer'),
        h('div', { class: 'rr-lines', style: { gap: '10px' } }, answerEls),
        h('div', { class: 'ann-foot' }, status),
      ];
      const bubble = draft.style === 'embed' ? h('div', { class: 'rr-embed', style: { borderLeftColor: color.value } }, inner) : h('div', { class: 'rr-plain' }, inner);
      const reactions = h('div', { class: 'row wrap', style: { gap: '6px', marginTop: '8px' } }, draft.options.map((o, i) => h('span', { class: 'rr-reaction' }, emojiNode(o.emoji, 16), h('span', null, String(votes[i] + 1)))));
      preview.replaceChildren(FeatureKit.author(App.bot(draft.botId)), bubble, reactions);
    }

    loadServer();
    drawAnswers();

    const form = [
      FeatureKit.section(
        { icon: 'hash', title: 'Where it posts', hint: existing ? 'A posted poll stays in its channel, so it keeps its votes.' : null },
        FeatureKit.where(draft.botId, draft.guildId, guildName),
        field('Channel', channelSel),
      ),
      FeatureKit.section({ icon: 'type', title: 'Question' }, field('Question', title), field('Message', message)),
      answersSec,
      FeatureKit.section({ icon: 'palette', title: 'Look and voting' }, h('div', { class: 'ann-pair' }, field('Look', styleSeg), colorWrap), multiple, oneHint),
    ];

    return openModal({
      title: existing ? 'Edit poll' : 'New poll',
      wide: 'xl',
      // Escape in the emoji picker must not close this form as well and lose the work.
      dismissable: false,
      body: FeatureKit.editor('polls', form, FeatureKit.previewCol('Preview (sample votes)', preview, 'The bot needs Send Messages, Embed Links, Add Reactions and Read Message History in the channel.')),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: existing ? 'Save and update poll' : 'Post in Discord',
          kind: 'primary',
          icon: 'send',
          onClick: async () => {
            if (!guildSel.value || !channelSel.value) throw new Error('Pick the channel to post in.');
            if (!title.value.trim()) throw new Error('Write the question.');
            if (draft.options.some((o) => !o.label.trim())) throw new Error('Write the text for every answer.');
            const payload = {
              ...draft,
              guildId: guildSel.value,
              guildName: guildSel.selectedOptions[0]?.textContent || '',
              channelId: channelSel.value,
              channelName: (channelSel.selectedOptions[0]?.textContent || '').replace(/^#/, ''),
              title: title.value.trim(),
              message: message.value.trim(),
              color: parseInt(color.value.slice(1), 16),
            };
            PollsPage.data = await api('polls:save', draft.botId, payload);
            toast(existing ? 'Poll updated' : `Posted in #${payload.channelName}`);
            PollsPage.changed();
          },
        },
      ],
    });
  },
};

// Votes came in, or a /poll poll was found: refresh the list if it's showing.
let pollsRefresh;
onEvent('polls:changed', () => {
  clearTimeout(pollsRefresh);
  pollsRefresh = setTimeout(() => {
    if (App.route.page !== 'polls' || document.querySelector('#modal-root .modal')) return;
    api('polls:list')
      .then((data) => {
        if (JSON.stringify(data) === JSON.stringify(PollsPage.data)) return; // nothing new to show
        PollsPage.data = data;
        PollsPage.error = null;
        PollsPage.rerender();
      })
      .catch(() => {});
  }, 300);
});
