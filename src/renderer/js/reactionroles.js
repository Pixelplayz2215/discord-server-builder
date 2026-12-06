// Reaction roles page (v2): the current server's messages members react to, to give themselves
// roles. The main process posts them and hands roles out while the app is open or in the tray.
//
// This file also holds the pieces this group of Community pages shares (Welcome & goodbye, Auto
// roles, Level up, Reaction roles, Tickets): CA (page shell, stat tiles, editor sections…), the
// emoji picker and emojiNode (also used by Polls and Giveaways). Styles: css/pages/community-a.css.

ICON_PATHS.bell = '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>';
ICON_PATHS.layout = '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M9 21V9"/>';
ICON_PATHS.repeat = '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>';

/* ---------- Shared pieces of this group's v2 pages ---------- */
const CA = {
  // A page: the Community header, then the content in a body its grids measure (container queries).
  shell(page, id, description, actions, ...content) {
    return h('div', { class: 'settings', id }, h('div', { class: 'settings-inner' }, Community.header(page, description, ...actions.filter(Boolean)), h('div', { class: 'ca-body' }, ...content)));
  },

  loading() {
    return h('div', { class: 'stack', style: { gap: '16px' } }, h('div', { class: 'ca-stats' }, [1, 2, 3].map(() => h('div', { class: 'skeleton ca-skel' }))), h('div', { class: 'skeleton ca-skel big' }));
  },

  error(message) {
    return h('div', { class: 'callout warn' }, icon('alert'), h('div', null, message));
  },

  warn(title, ...text) {
    return h('div', { class: 'callout warn' }, icon('alert'), h('div', null, title ? h('b', null, `${title} `) : null, ...text));
  },

  // A stat tile: a small label, a big number (or word) and a line under it. tone: 'on', 'off' or 'lead'.
  stat({ icon: ic, label, value, sub, tone = '', small = false, attrs = {} }) {
    const str = (v) => (typeof v === 'string' ? v : null);
    return h(
      'div',
      { class: `ca-stat ${tone}`, ...attrs },
      h('div', { class: 'ca-stat-top' }, ic ? icon(ic) : null, h('span', { class: 'ellipsis' }, label)),
      h('div', { class: `ca-stat-value ${small ? 'small' : ''}`, title: str(value) }, value),
      sub ? h('div', { class: 'ca-stat-sub', title: str(sub) }, sub) : null,
    );
  },

  // The "turn it on" state of a page: what the feature does, the button that starts it, and an example.
  hero({ title, text, points = [], actions = [], art = null, badge = 'Off in this server' }) {
    return h(
      'section',
      { class: `ca-hero ${art ? '' : 'solo'}` },
      h(
        'div',
        { class: 'ca-hero-main' },
        h('span', { class: 'ca-hero-badge' }, h('span', { class: 'ca-pill-dot' }), badge),
        h('h2', null, title),
        text ? h('p', { class: 'muted' }, text) : null,
        points.length ? h('div', { class: 'ca-points' }, points.map(([ic, t, sub]) => h('div', { class: 'ca-point' }, h('span', { class: 'ca-icon' }, icon(ic)), h('div', { class: 'grow' }, h('b', null, t), sub ? h('small', null, sub) : null)))) : null,
        actions.length ? h('div', { class: 'row wrap ca-hero-actions' }, actions) : null,
      ),
      art ? h('div', { class: 'ca-hero-art' }, art) : null,
    );
  },

  pill(on, onLabel = 'On', offLabel = 'Off') {
    return h('span', { class: `ca-pill ${on ? 'on' : ''}` }, h('span', { class: 'ca-pill-dot' }), on ? onLabel : offLabel);
  },

  // The bot's name line at the top of a Discord preview.
  author(bot) {
    return h('div', { class: 'rr-author' }, h('img', { class: 'avatar', src: userAvatar(bot, 64), width: 32, height: 32, alt: '' }), h('b', null, displayName(bot)), h('span', { class: 'badge peri' }, 'APP'));
  },

  // The server an editor sets things up in: always the current one (pick another in the sidebar).
  where(botId, guildId, name) {
    const cur = App.current;
    const guild = cur?.guildId === guildId && cur.guild ? cur.guild : { id: guildId, name: name || 'Server' };
    const bot = App.bot(botId);
    return h(
      'div',
      { class: 'ca-where', title: 'To set this up in another server, pick it at the top of the sidebar' },
      guildIcon(guild, 30),
      h('div', { class: 'grow' }, h('b', { class: 'ellipsis' }, guild.name || name || 'Server'), h('small', { class: 'ellipsis' }, `In this server, by ${bot ? displayName(bot) : 'a removed bot'}`)),
    );
  },

  // A group of settings in an editor, with its own on/off switch when it has one (off folds it away).
  section({ icon: ic, title, sub, toggle, onToggle, extra = null, collapse = true, locked = '' }, ...children) {
    const el = h('section', { class: 'ca-sec' });
    let sw = null;
    if (toggle !== undefined) {
      sw = switchEl(toggle, (on) => {
        if (collapse) el.classList.toggle('off', !on);
        onToggle?.(on);
      });
      if (locked) {
        sw.querySelector('input').disabled = true;
        sw.title = locked;
      }
      if (collapse) el.classList.toggle('off', !toggle);
    }
    el.append(
      h('div', { class: 'ca-sec-head' }, ic ? h('span', { class: 'ca-icon' }, icon(ic)) : null, h('div', { class: 'grow' }, h('h4', null, title), sub ? h('small', null, sub) : null), extra, sw),
      h('div', { class: 'ca-sec-body' }, ...children),
    );
    return el;
  },

  // Buttons that put a {placeholder} into a text box where the cursor is.
  vars(target, tokens) {
    return h(
      'div',
      { class: 'ca-vars' },
      h('span', { class: 'ca-vars-label' }, 'Insert'),
      tokens.map((t) => h('button', { type: 'button', class: 'ca-var', title: `Put ${t} where the cursor is`, onmousedown: (e) => e.preventDefault(), onclick: () => CA.insert(typeof target === 'function' ? target() : target, t) }, t)),
    );
  },

  insert(el, token) {
    if (!el) return;
    const max = Number(el.getAttribute('maxlength')) || Infinity;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    if (el.value.length - (end - start) + token.length > max) return toast('That would make the text too long.', 'error');
    el.focus();
    el.setRangeText(token, start, end, 'end');
    el.dispatchEvent(new Event('input'));
  },

  // A segmented choice: [[value, label, icon?]].
  segment(list, value, onChange) {
    const el = h('div', { class: 'seg ca-seg' });
    const draw = () =>
      el.replaceChildren(
        ...list.map(([v, label, ic]) =>
          h('button', { type: 'button', class: `seg-btn ${v === value ? 'active' : ''}`, onclick: () => { if (v === value) return; value = v; draw(); onChange(v); } }, ic ? icon(ic) : null, label),
        ),
      );
    draw();
    return el;
  },

  // Bigger choices with a line under each: [[value, title, sub, icon]].
  choices(list, value, onChange) {
    const el = h('div', { class: 'ca-choices' });
    const draw = () =>
      el.replaceChildren(
        ...list.map(([v, title, sub, ic]) =>
          h('button', { type: 'button', class: `ca-choice ${v === value ? 'on' : ''}`, 'aria-pressed': String(v === value), onclick: () => { value = v; draw(); onChange(v); } }, ic ? icon(ic) : null, h('span', { class: 'grow' }, h('b', null, title), sub ? h('small', null, sub) : null)),
        ),
      );
    draw();
    return el;
  },

  // Discord's button colours as swatches: [[style, label, colour]].
  swatches(styles, value, onChange) {
    const el = h('div', { class: 'ca-swatches', role: 'radiogroup' });
    const draw = () =>
      el.replaceChildren(
        ...styles.map(([v, label, color]) =>
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), 'aria-label': label, title: label, class: `ca-swatch ${v === value ? 'on' : ''}`, style: { background: color }, onclick: () => { value = v; draw(); onChange(v); } }, v === value ? icon('check') : null),
        ),
      );
    draw();
    return el;
  },

  // Less common actions, one row each with what it does: [{ icon, title, text, button, danger }].
  tools(title, rows) {
    return h(
      'section',
      { class: 'card flush ca-tools' },
      title ? h('div', { class: 'ca-tools-head' }, h('h3', null, title)) : null,
      rows.filter(Boolean).map(({ icon: ic, title: t, text, button, danger }) => h('div', { class: `ca-tool ${danger ? 'danger' : ''}` }, h('span', { class: 'ca-tool-icon' }, icon(ic)), h('div', { class: 'grow' }, h('b', null, t), text ? h('small', null, text) : null), h('div', { class: 'ca-tool-btns' }, button))),
    );
  },

  note(text) {
    return h('p', { class: 'ca-note' }, text);
  },

  // An editor: the form on the left, the live preview on the right, in the feature's colour.
  editor(page, form, preview, cls = '') {
    const el = h('div', { class: `rr-editor ca-editor ${cls}` }, h('div', { class: 'ca-form' }, form), preview);
    el.style.setProperty('--feature', `var(--f-${page})`);
    return el;
  },

  previewCol(label, ...children) {
    return h('div', { class: 'ca-preview-col' }, h('div', { class: 'ca-preview-label' }, icon('eye'), h('span', null, label)), ...children);
  },

  chip(ic, text, title) {
    return h('span', { class: 'chip ca-chip', title: title || text }, ic ? icon(ic) : null, h('span', null, text));
  },

  // Fills a <select> with [[value, label, disabled?]] and keeps the value when it's still there.
  options(sel, list, value) {
    sel.replaceChildren(...list.map(([v, label, disabled]) => h('option', { value: v, disabled }, label)));
    sel.value = list.some(([v, , disabled]) => v === value && !disabled) ? value : list[0]?.[0] || '';
  },
};

/* ---------- Emoji ---------- */
const RR_MODES = [
  ['normal', 'Any number', 'Members pick as many roles as they like', 'list'],
  ['unique', 'Only one', 'Choosing another role swaps it', 'repeat'],
  ['verify', 'Add only', 'Removing the reaction keeps the role (rules, verification)', 'lock'],
];
const RR_MAX = 20;

// An emoji as shown in the app: a server emoji's image, or the character itself.
function emojiNode(emoji, size = 22) {
  if (emoji?.id) return h('img', { class: 'emoji-img', src: `https://cdn.discordapp.com/emojis/${emoji.id}.${emoji.animated ? 'gif' : 'png'}?size=48`, width: size, height: size, alt: `:${emoji.name}:`, title: `:${emoji.name}:` });
  return h('span', { class: 'emoji-char', style: { fontSize: `${size * 0.9}px` } }, emoji?.name || '?');
}

const EmojiPicker = {
  // Resolves to { name } for a standard emoji, { id, name, animated } for a server emoji, or undefined.
  open(serverEmojis) {
    const search = h('input', { class: 'input', placeholder: 'Search emojis…', autocomplete: 'off' });
    const pasted = h('input', { class: 'input', placeholder: 'Or paste any emoji, or a server emoji like <:name:id>', maxlength: 40, autocomplete: 'off' });
    let modal;
    const pick = (emoji) => modal?.closeModal(emoji);
    const button = (emoji, words) => h('button', { class: 'emoji-btn', type: 'button', title: emoji.id ? `:${emoji.name}:` : words.split(' ')[0], 'data-words': `${emoji.name} ${words}`.toLowerCase(), onclick: () => pick(emoji) }, emojiNode(emoji, 26));

    const usable = serverEmojis.filter((e) => e.available !== false);
    const groups = [
      usable.length ? ['This server', usable.map((e) => button({ id: e.id, name: e.name, animated: !!e.animated }, e.name)), usable[0]] : null,
      ...STANDARD_EMOJIS.map(([category, list]) => [category, list.map(([char, words]) => button({ name: char }, words)), { name: list[0][0] }]),
    ].filter(Boolean);
    const sections = groups.map(([title, buttons]) => h('div', { class: 'emoji-section' }, h('div', { class: 'label emoji-section-title' }, title), h('div', { class: 'emoji-grid' }, buttons)));
    const body = h('div', { class: 'emoji-scroll' }, sections, usable.length ? null : h('p', { class: 'ca-note' }, 'This server has no emojis of its own yet. Upload some in Server Settings → Emoji and they show up here.'));
    // A button per category that scrolls to it.
    const jump = h(
      'div',
      { class: 'emoji-jump' },
      groups.map(([title, , first], i) => h('button', { type: 'button', class: 'emoji-btn', title, onclick: () => { search.value = ''; search.dispatchEvent(new Event('input')); body.scrollTo({ top: sections[i].offsetTop - body.offsetTop, behavior: 'smooth' }); } }, emojiNode(first, 18))),
    );

    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      for (const section of body.querySelectorAll('.emoji-section')) {
        let shown = 0;
        for (const btn of section.querySelectorAll('.emoji-btn')) {
          const match = !q || btn.dataset.words.includes(q);
          btn.style.display = match ? '' : 'none';
          if (match) shown++;
        }
        section.style.display = shown ? '' : 'none';
      }
    });
    const usePasted = () => {
      const value = pasted.value.trim();
      // A pasted server emoji looks like <:name:id> or <a:name:id>.
      const custom = value.match(/^<(a?):(\w{2,32}):(\d{15,21})>$/);
      if (custom) return pick({ id: custom[3], name: custom[2], animated: !!custom[1] });
      if (!value || /[\w\s]/.test(value)) return toast('Paste a single emoji.', 'error');
      pick({ name: value });
    };
    pasted.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') usePasted();
    });

    const result = openModal({
      title: 'Pick an emoji',
      wide: true,
      body: [h('div', { class: 'input-wrap' }, icon('search'), search), jump, body, h('div', { class: 'row emoji-paste' }, h('div', { class: 'grow' }, pasted), h('button', { class: 'btn sm', onclick: usePasted }, 'Use it'))],
      actions: [{ label: 'Cancel', kind: 'ghost' }],
    });
    modal = document.querySelector('#modal-root .modal-backdrop:last-child .modal');
    return result;
  },
};

/* ---------- The page ---------- */
const ReactionRolesPage = {
  data: null,
  error: null,
  loading: false,

  async load() {
    ReactionRolesPage.loading = true;
    try {
      ReactionRolesPage.data = await api('rr:list');
      ReactionRolesPage.error = null;
    } catch (err) {
      ReactionRolesPage.error = err.message;
    }
    ReactionRolesPage.loading = false;
    ReactionRolesPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'reactionroles') return;
    const scroll = document.getElementById('rr-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('rr-page');
    if (page) page.scrollTop = scroll;
  },

  render() {
    const page = ReactionRolesPage;
    if (!page.data && !page.loading && !page.error) page.load();
    const desc = 'Members react to a message to give themselves roles, and remove the reaction to drop them. Missed reactions are caught up when the bot starts.';
    const scope = Community.scope();
    if (!scope) return CA.shell('reactionroles', 'rr-page', desc, [], Community.pickServer('reactionroles'));
    const panels = (page.data || []).filter((p) => Community.inScope(p));
    const newBtn = h('button', { class: 'btn primary', disabled: !page.data, onclick: () => page.edit(null) }, icon('plus'), 'New reaction roles');
    let content;
    if (page.error) content = [CA.error(page.error)];
    else if (!page.data) content = [CA.loading()];
    else if (!panels.length) content = [page.intro(scope)];
    else content = page.overview(panels);
    return CA.shell('reactionroles', 'rr-page', desc, [panels.length ? newBtn : null], ...content);
  },

  intro(scope) {
    const bot = App.bot(scope.botId);
    const sample = [[{ name: '🎮' }, 'Gamer', '#5865f2', 2], [{ name: '🎨' }, 'Artist', '#ec5fa8', 1], [{ name: '🎵' }, 'Music', '#3ecf8e', 4], [{ name: '🔔' }, 'Event pings', '#f5b83d', 3]];
    const art = h(
      'div',
      { class: 'rr-preview ca-mini' },
      CA.author(bot),
      h('div', { class: 'rr-embed', style: { borderLeftColor: '#7f8cf0' } }, h('div', { class: 'rr-title' }, 'Pick your roles'), h('div', { class: 'rr-text' }, 'React below to get a role. Remove your reaction to drop it.'), h('div', { class: 'rr-lines' }, sample.map(([e, name, color]) => h('div', { class: 'rr-line' }, emojiNode(e, 18), h('span', { class: 'rr-mention', style: { color } }, `@${name}`))))),
      h('div', { class: 'row wrap', style: { gap: '6px', marginTop: '8px' } }, sample.map(([e, , , n]) => h('span', { class: 'rr-reaction' }, emojiNode(e, 16), h('span', null, String(n))))),
    );
    return CA.hero({
      title: `Let members pick their own roles in ${scope.name}`,
      text: 'Post a message with emojis. Reacting gives the role, removing the reaction takes it away. Great for pronouns, games, colours and ping roles.',
      points: [
        ['smile', 'Your emojis or the server’s', 'Up to 20 reactions on one message'],
        ['repeat', 'Any number, only one, or add only', 'Pick how the roles behave'],
        ['refresh', 'Catches up', 'Reactions made while the bot was off still count'],
      ],
      actions: [h('button', { class: 'btn primary', onclick: () => ReactionRolesPage.edit(null) }, icon('plus'), 'New reaction roles')],
      art,
    });
  },

  overview(panels) {
    const pairs = panels.reduce((n, p) => n + p.pairs.length, 0);
    const channels = new Set(panels.map((p) => p.channelId)).size;
    const problems = panels.filter((p) => p.problem).length;
    return [
      h(
        'div',
        { class: 'ca-stats' },
        CA.stat({ icon: 'post', label: 'Messages', value: fmtNum(panels.length), sub: `In ${channels} channel${channels === 1 ? '' : 's'}`, tone: 'lead' }),
        CA.stat({ icon: 'smile', label: 'Roles to pick', value: fmtNum(pairs), sub: 'Reactions across all messages' }),
        CA.stat({ icon: problems ? 'alert' : 'check', label: 'Working', value: problems ? `${problems} need${problems === 1 ? 's' : ''} a look` : 'All good', sub: problems ? 'See the messages marked below' : 'Every message is handing out roles', small: true, tone: problems ? 'warn' : 'on' }),
      ),
      h('div', { class: 'rr2-grid' }, panels.map((p) => ReactionRolesPage.panelCard(p))),
    ];
  },

  panelCard(p) {
    const mode = RR_MODES.find(([m]) => m === p.mode) || RR_MODES[0];
    const sync = h('button', { class: 'btn sm', title: 'Give roles to anyone who reacted while the bot was away' }, icon('refresh'), 'Catch up');
    sync.addEventListener('click', withBusy(sync, async () => {
      const res = await api('rr:sync', p.botId, p.guildId, p.id);
      toast(res.added ? `Gave ${res.added} missing role${res.added === 1 ? '' : 's'} (checked ${res.checked} reactions)` : `Everyone already has their roles (checked ${res.checked} reactions)`);
      ReactionRolesPage.load();
    }));
    const shown = p.pairs.slice(0, 6);
    return h(
      'article',
      { class: `card rr2-card ${p.problem ? 'problem' : ''}` },
      h(
        'div',
        { class: 'rr2-card-head' },
        h('span', { class: 'rr2-swatch', style: { background: p.style === 'embed' ? `#${Number(p.color ?? 0x7f8cf0).toString(16).padStart(6, '0')}` : 'var(--border-strong)' } }),
        h('div', { class: 'grow' }, h('h3', { class: 'ellipsis' }, p.title || p.message.split('\n')[0].slice(0, 80) || 'Reaction roles'), h('div', { class: 'rr2-where ellipsis' }, `#${p.channelName || p.channelId}${p.source === 'command' ? ` · made with /reactionroles${p.by?.name ? ` by ${p.by.name}` : ''}` : ''}`)),
        h('span', { class: 'badge rr2-mode', title: mode[2] }, icon(mode[3]), mode[1]),
      ),
      h(
        'div',
        { class: 'rr2-pairs' },
        shown.map((pair) => h('div', { class: 'rr2-pair-line' }, h('span', { class: 'rr2-emoji' }, emojiNode(pair.emoji, 20)), h('b', { class: 'ellipsis' }, `@${pair.roleName || 'role'}`), pair.description ? h('span', { class: 'subtle ellipsis' }, pair.description) : null)),
        p.pairs.length > shown.length ? h('div', { class: 'rr2-more subtle' }, `+ ${p.pairs.length - shown.length} more`) : null,
      ),
      p.problem ? CA.error(p.problem) : null,
      h(
        'div',
        { class: 'rr2-card-foot' },
        h('button', { class: 'btn sm', onclick: () => ReactionRolesPage.edit(p) }, icon('edit'), 'Edit'),
        sync,
        h('div', { class: 'grow' }),
        p.messageId ? h('button', { class: 'icon-btn', title: 'Open in Discord', 'aria-label': 'Open in Discord', onclick: () => openExternal(`https://discord.com/channels/${p.guildId}/${p.channelId}/${p.messageId}`) }, icon('external')) : null,
        h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => ReactionRolesPage.remove(p) }, icon('trash')),
      ),
    );
  },

  async remove(p) {
    let deleteMessage = true;
    const ok = await confirmDialog({
      title: 'Delete these reaction roles?',
      message: h('div', { class: 'stack', style: { gap: '12px' } }, h('p', null, 'The bot stops handing out these roles. Members keep the roles they already have.'), switchEl(true, (v) => (deleteMessage = v), 'Also delete the message in Discord')),
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      ReactionRolesPage.data = await api('rr:delete', p.botId, p.guildId, p.id, deleteMessage);
      toast('Reaction roles deleted');
      App.refreshStatus();
    } catch (err) {
      toastError(err);
    }
    ReactionRolesPage.rerender();
  },

  async edit(existing) {
    const scope = Community.scope();
    if (!scope) return;
    const draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : { botId: scope.botId, guildId: scope.guildId, channelId: '', title: 'Pick your roles', message: 'React below to get a role. Remove your reaction to drop it.', style: 'embed', color: 0x7f8cf0, listRoles: true, mode: 'normal', pairs: [] };
    const guildName = scope.guild?.name || existing?.guildName || scope.name;
    let roles = [];
    let emojis = [];
    let botTop = 0;

    const channelSel = selectEl([['', 'Loading channels…']], '');
    channelSel.addEventListener('change', () => { draft.channelId = channelSel.value; });

    // The server's channels, roles the bot can hand out, and its own emojis.
    const loadServer = async () => {
      roles = [];
      emojis = [];
      CA.options(channelSel, [['', 'Loading channels…']], '');
      try {
        const [channels, roleList, emojiList, me] = await Promise.all([
          rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`),
          rest(draft.botId, 'GET', `/guilds/${draft.guildId}/roles`),
          rest(draft.botId, 'GET', `/guilds/${draft.guildId}/emojis`).catch(() => []),
          rest(draft.botId, 'GET', `/guilds/${draft.guildId}/members/${draft.botId}`),
        ]);
        const textual = channels.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
        CA.options(channelSel, [['', 'Pick a channel…'], ...textual.map((c) => [c.id, `#${c.name}`])], draft.channelId);
        draft.channelId = channelSel.value;
        botTop = Math.max(0, ...roleList.filter((r) => me.roles.includes(r.id)).map((r) => r.position));
        roles = roleList.filter((r) => r.id !== draft.guildId && !r.managed).sort((a, b) => b.position - a.position);
        emojis = emojiList;
      } catch (err) {
        CA.options(channelSel, [['', `Couldn't load the server: ${err.message}`]], '');
      }
      drawPairs();
    };

    const title = h('input', { class: 'input', value: draft.title, maxlength: 256, placeholder: 'Title (optional)' });
    const message = h('textarea', { class: 'textarea', rows: 4, maxlength: 3500, placeholder: 'Your message, e.g. which roles these are and what they do' }, draft.message);
    const color = h('input', { type: 'color', class: 'color-input', value: `#${(draft.color ?? 0x7f8cf0).toString(16).padStart(6, '0')}` });
    const colorWrap = h('div', { style: { display: draft.style === 'embed' ? '' : 'none' } }, field('Card colour', color));
    const styleSeg = CA.segment([['embed', 'Card', 'layout'], ['text', 'Plain message', 'type']], draft.style, (v) => { draft.style = v; colorWrap.style.display = v === 'embed' ? '' : 'none'; drawPreview(); });
    const listRoles = switchEl(draft.listRoles !== false, (v) => { draft.listRoles = v; drawPreview(); }, 'List the emojis and roles under the message');
    const modeChoices = CA.choices(RR_MODES, draft.mode, (v) => { draft.mode = v; });
    for (const el of [title, message]) el.addEventListener('input', drawPreviewSoon);
    color.addEventListener('input', () => { draft.color = parseInt(color.value.slice(1), 16); drawPreview(); });

    const pairsHost = h('div', { class: 'rr2-pair-list' });
    const countLabel = h('span', { class: 'ca-count' });
    const addBtn = h('button', { class: 'btn sm', type: 'button' }, icon('plus'), 'Add a reaction');
    addBtn.addEventListener('click', async () => {
      const emoji = await EmojiPicker.open(emojis);
      if (!emoji) return;
      if (draft.pairs.some((p) => sameEmojiUi(p.emoji, emoji))) return toast('That emoji is already used on this message.', 'error');
      draft.pairs.push({ emoji, roleId: '', roleName: '', description: '' });
      drawPairs();
    });

    function drawPairs() {
      const assignable = roles.filter((r) => r.position < botTop);
      const roleOptions = [['', assignable.length ? 'Pick a role…' : roles.length ? 'No roles the bot can give' : 'Loading roles…'], ...roles.map((r) => [r.id, r.position < botTop ? `@${r.name}` : `@${r.name} (above the bot)`, r.position >= botTop])];
      pairsHost.replaceChildren(
        ...draft.pairs.map((pair, i) => {
          const emojiBtn = h('button', { class: 'emoji-btn big', type: 'button', title: 'Change emoji' }, emojiNode(pair.emoji, 26));
          emojiBtn.addEventListener('click', async () => {
            const emoji = await EmojiPicker.open(emojis);
            if (!emoji) return;
            if (draft.pairs.some((p, j) => j !== i && sameEmojiUi(p.emoji, emoji))) return toast('That emoji is already used on this message.', 'error');
            pair.emoji = emoji;
            drawPairs();
          });
          const roleSel = h('select', { class: 'select' });
          CA.options(roleSel, roleOptions, pair.roleId);
          if (roles.length && pair.roleId && roleSel.value !== pair.roleId) pair.roleId = '';
          const role = roles.find((r) => r.id === pair.roleId);
          const dot = h('span', { class: 'role-dot', style: { background: role ? roleColor(role) : 'var(--border-strong)' } });
          roleSel.addEventListener('change', () => {
            pair.roleId = roleSel.value;
            const picked = roles.find((r) => r.id === roleSel.value);
            pair.roleName = picked?.name || '';
            dot.style.background = picked ? roleColor(picked) : 'var(--border-strong)';
            drawPreview();
          });
          const desc = h('input', { class: 'input', value: pair.description || '', maxlength: 100, placeholder: 'What it’s for (optional)' });
          desc.addEventListener('input', () => { pair.description = desc.value; drawPreviewSoon(); });
          return h(
            'div',
            { class: 'rr2-pair' },
            emojiBtn,
            h('div', { class: 'rr2-pair-role' }, dot, roleSel),
            h('div', { class: 'rr2-pair-desc' }, desc),
            h('button', { class: 'icon-btn danger', type: 'button', title: 'Remove', 'aria-label': 'Remove', onclick: () => { draft.pairs.splice(i, 1); drawPairs(); } }, icon('x')),
          );
        }),
        ...(draft.pairs.length ? [] : [h('div', { class: 'ca-empty-line' }, icon('smile'), 'No reactions yet. Add one to pick its emoji, then the role it gives.')]),
      );
      addBtn.disabled = draft.pairs.length >= RR_MAX;
      countLabel.textContent = `${draft.pairs.length} of ${RR_MAX}`;
      drawPreview();
    }

    // A rough picture of the message in Discord.
    const preview = h('div', { class: 'rr-preview' });
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 120);
    }
    function drawPreview() {
      const roleLine = (pair) => {
        const role = roles.find((r) => r.id === pair.roleId);
        return h('div', { class: 'rr-line' }, emojiNode(pair.emoji, 18), h('span', { class: 'rr-mention', style: role?.color ? { color: roleColor(role) } : null }, `@${role?.name || pair.roleName || 'role'}`), pair.description ? h('span', { class: 'muted' }, ` · ${pair.description}`) : null);
      };
      const text = message.value.trim();
      const lines = draft.listRoles !== false ? draft.pairs.map(roleLine) : [];
      const inner = [title.value.trim() ? h('div', { class: 'rr-title' }, title.value.trim()) : null, text ? h('div', { class: 'rr-text' }, discordText(text, { roles })) : null, lines.length ? h('div', { class: 'rr-lines' }, lines) : null];
      const bubble = draft.style === 'embed' ? h('div', { class: 'rr-embed', style: { borderLeftColor: color.value } }, inner) : h('div', { class: 'rr-plain' }, inner);
      const reactions = h('div', { class: 'row wrap', style: { gap: '6px', marginTop: '8px' } }, draft.pairs.map((p) => h('span', { class: 'rr-reaction' }, emojiNode(p.emoji, 16), h('span', null, '1'))));
      preview.replaceChildren(CA.author(App.bot(draft.botId)), bubble, reactions);
    }

    loadServer();
    drawPairs();

    const form = [
      CA.where(draft.botId, draft.guildId, guildName),
      CA.section({ icon: 'hash', title: 'Where', sub: existing ? 'Changing the channel posts a new message there and deletes the old one' : 'The channel the message is posted in' }, field('Post in', channelSel)),
      CA.section({ icon: 'post', title: 'Message', sub: 'What members read above the reactions' }, field('Title', title), field('Message', message), h('div', { class: 'ca-grid2' }, field('Look', styleSeg), colorWrap), listRoles),
      CA.section({ icon: 'settings', title: 'How it works' }, modeChoices),
      CA.section({ icon: 'smile', title: 'Reactions', sub: 'An emoji for each role', extra: countLabel }, pairsHost, h('div', { class: 'row' }, addBtn)),
    ];
    return openModal({
      title: existing ? 'Edit reaction roles' : 'New reaction roles',
      wide: 'xl',
      // Escape in the emoji picker must not close this form as well and lose the work.
      dismissable: false,
      body: CA.editor('reactionroles', form, CA.previewCol('Preview', preview, CA.note('The bot needs Manage Roles, and its role must be above the roles it gives. “Only one” also needs Manage Messages, to take back the other reaction.'))),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: existing ? 'Save and update message' : 'Post in Discord',
          kind: 'primary',
          icon: 'send',
          onClick: async () => {
            if (!draft.guildId || !channelSel.value) throw new Error('Pick the channel to post in.');
            if (!draft.pairs.length) throw new Error('Add at least one reaction and role.');
            if (draft.pairs.some((p) => !p.roleId)) throw new Error('Pick a role for every reaction.');
            const payload = {
              ...draft,
              guildId: draft.guildId,
              guildName,
              channelId: channelSel.value,
              channelName: (channelSel.selectedOptions[0]?.textContent || '').replace(/^#/, ''),
              title: title.value.trim(),
              message: message.value.trim(),
              color: parseInt(color.value.slice(1), 16),
            };
            ReactionRolesPage.data = await api('rr:save', draft.botId, payload);
            toast(existing ? 'Reaction roles updated' : `Posted in #${payload.channelName}`);
            App.refreshStatus();
            ReactionRolesPage.rerender();
          },
        },
      ],
    });
  },
};

// Same rule as the main process: server emojis by id, standard ones ignoring the presentation selector.
function sameEmojiUi(a, b) {
  if (a?.id || b?.id) return String(a?.id) === String(b?.id);
  return String(a?.name).replace(/️/g, '') === String(b?.name).replace(/️/g, '');
}

// Reaction roles were posted with /reactionroles: refresh the list if it's showing.
onEvent('rr:changed', () => {
  if (App.route.page !== 'reactionroles' || document.querySelector('#modal-root .modal')) return;
  ReactionRolesPage.load();
});
