// Announcements page: this server's posts (scheduled, drafts and sent), each built from text, a ping,
// a card and link buttons, sent now or on a schedule, and edited in place later. Scheduled ones are
// sent by the main process (src/main/announce.js) while the app is open or in the tray.
//
// FeatureKit (below) is the page and editor kit shared by Announcements, Giveaways, Polls, Server
// stats and Social alerts; its classes are the ann-* rules in css/pages/community-b.css.

ICON_PATHS.calendar = '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>';
ICON_PATHS.repeat = '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>';
ICON_PATHS.fileText = '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8"/>';
ICON_PATHS.layout = '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M9 21V9"/>';
ICON_PATHS.atSign = '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>';
ICON_PATHS.radio = '<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14"/>';
ICON_PATHS.play = '<path d="m7 4 13 8-13 8z"/>';
ICON_PATHS.rows = '<rect width="18" height="7" x="3" y="3" rx="1.5"/><rect width="18" height="7" x="3" y="14" rx="1.5"/>';

/* ---------- FeatureKit: the pieces these five pages are built from ---------- */
const FeatureKit = {
  // A page: its header, then its content, or "pick a server" when none is picked. body is a function,
  // so nothing is worked out for a page that can't show.
  page(domId, pageId, description, actions, body) {
    const scope = Community.scope();
    return h('div', { class: 'settings', id: domId }, h('div', { class: 'settings-inner' }, Community.header(pageId, description, ...(scope ? actions.filter(Boolean) : [])), scope ? body(scope) : Community.pickServer(pageId)));
  },

  // While the list loads, or when it couldn't: what to show instead (null once it's there).
  state(page) {
    if (page.error) return h('div', { class: 'callout warn' }, icon('alert'), h('div', null, page.error));
    if (!page.data) return h('div', { class: 'loading-block' }, h('div', { class: 'skeleton ann-skel-sum' }), [1, 2, 3].map(() => h('div', { class: 'skeleton' })));
    return null;
  },

  // A row of numbers at the top (Bento): [{ icon, label, value, sub, tone: 'feature' | 'warn' | 'zero', wide }].
  summary(tiles) {
    return h(
      'div',
      { class: 'ann-sum' },
      tiles.filter(Boolean).map((t) =>
        h(
          'div',
          { class: `ann-sum-tile ${t.tone || ''} ${t.wide ? 'wide' : ''}`, title: t.title || null },
          h('div', { class: 'ann-sum-top' }, icon(t.icon), h('span', { class: 'ellipsis' }, t.label)),
          h('div', { class: 'ann-sum-value num ellipsis' }, t.value),
          t.sub ? h('div', { class: 'ann-sum-sub ellipsis' }, t.sub) : null,
        ),
      ),
    );
  },

  // A titled group of things on the page.
  group(title, count, hint, ...children) {
    return h(
      'section',
      { class: 'ann-group' },
      h('div', { class: 'ann-group-head' }, h('h2', null, title), count != null ? h('span', { class: 'ann-count num' }, count) : null, hint ? h('span', { class: 'ann-group-hint' }, hint) : null),
      ...children,
    );
  },

  list(rows) {
    return h('div', { class: 'card flush ann-list' }, rows);
  },

  // One thing in a list: a status icon, its name, a line about it, tags, a problem and its buttons.
  row({ icon: ic, tone = '', title, meta, tags = [], extra = null, problem = null, actions = [] }) {
    const shownTags = tags.filter(Boolean);
    return h(
      'div',
      { class: 'ann-row' },
      h('span', { class: `ann-row-icon ${tone}` }, icon(ic)),
      h(
        'div',
        { class: 'ann-row-main' },
        h('b', { class: 'ann-row-title', title }, title),
        meta ? h('div', { class: 'ann-row-meta', title: meta }, meta) : null,
        shownTags.length ? h('div', { class: 'ann-row-tags' }, shownTags) : null,
        extra,
      ),
      h('div', { class: 'ann-row-actions' }, actions.filter(Boolean)),
      problem ? h('div', { class: 'callout warn ann-row-problem' }, icon('alert'), h('div', null, problem)) : null,
    );
  },

  // An icon button that shows it's busy while its work runs.
  iconAction(ic, title, fn, cls = '') {
    const btn = h('button', { class: `icon-btn ${cls}`, title, 'aria-label': title });
    btn.append(icon(ic));
    btn.addEventListener('click', withBusy(btn, fn));
    return btn;
  },

  // What a feature is for, and the one button that starts it.
  empty(ic, title, text, button) {
    return h('div', { class: 'card ann-empty' }, h('div', { class: 'empty' }, h('span', { class: 'ann-empty-icon' }, icon(ic)), h('h3', null, title), h('p', null, text), button));
  },

  /* Editors: the form in grouped sections on the left, a live Discord preview on the right. */
  editor(pageId, form, preview) {
    const el = h('div', { class: 'rr-editor ann-editor' }, h('div', { class: 'ann-form' }, form), preview);
    // Modals live outside the page, so the feature's colour is set here too.
    el.style.setProperty('--feature', `var(--f-${pageId})`);
    return el;
  },

  // A group of settings. toggle: [on, onChange] puts a switch in its head that shows or hides the
  // rest; control: something else for the head (an Add button).
  section({ icon: ic, title, hint, toggle, control }, ...children) {
    const el = h('section', { class: 'ann-sec' });
    let head = control || null;
    if (toggle) {
      const [on, onChange] = toggle;
      el.classList.toggle('off', !on);
      head = switchEl(on, (v) => {
        el.classList.toggle('off', !v);
        onChange(v);
      });
      head.setAttribute('aria-label', title);
    }
    const kids = children.flat().filter(Boolean);
    el.append(
      h('div', { class: 'ann-sec-head' }, h('span', { class: 'ann-sec-icon' }, icon(ic)), h('div', { class: 'grow', style: { minWidth: 0 } }, h('div', { class: 'ann-sec-title' }, title), hint ? h('div', { class: 'hint' }, hint) : null), head),
      kids.length ? h('div', { class: 'ann-sec-body' }, kids) : null,
    );
    return el;
  },

  // Two fields side by side (one above the other in a narrow window).
  pair(...fields) {
    return h('div', { class: 'ann-pair' }, fields);
  },

  // The server a new thing goes in: the one picked in the sidebar.
  where(botId, guildId, name) {
    const bot = App.bot(botId);
    const guild = App.view(botId).guilds?.find((g) => g.id === guildId) || { id: guildId, name: name || 'This server' };
    return h(
      'div',
      { class: 'ann-where' },
      guildIcon(guild, 30),
      h('div', { class: 'grow', style: { minWidth: 0 } }, h('b', { class: 'ellipsis' }, guild.name || name || 'This server'), h('small', { class: 'ellipsis' }, bot ? `Posted by ${displayName(bot)}` : 'Posted by your bot')),
      h('span', { class: 'badge', title: 'Switch servers in the sidebar to set this up somewhere else' }, icon('lock'), 'This server'),
    );
  },

  previewCol(label, preview, ...notes) {
    return h(
      'div',
      { class: 'ann-preview-col' },
      h('div', { class: 'ann-preview-head' }, icon('eye'), h('span', { class: 'grow' }, label), h('span', { class: 'ann-preview-tag' }, 'Discord')),
      preview,
      notes.filter(Boolean).map((n) => (typeof n === 'string' ? h('p', { class: 'ann-note' }, n) : n)),
    );
  },

  // The bot's name line at the top of a Discord preview.
  author(bot) {
    return h('div', { class: 'rr-author' }, h('img', { class: 'avatar', src: userAvatar(bot, 64), width: 32, height: 32, alt: '' }), h('b', null, displayName(bot)), h('span', { class: 'badge peri' }, 'APP'), h('span', { class: 'ann-time' }, 'Today at 12:00'));
  },

  // A picture: one picked from the PC (attached when sent) or a web address. obj has image and imageFile.
  imagePicker(obj, onChange, input) {
    const host = h('div', { class: 'ann-image-pick' });
    const draw = () => {
      const pick = h('button', { type: 'button', class: 'btn sm' }, icon('image'), obj.imageFile ? 'Change picture' : 'Choose a picture…');
      pick.addEventListener('click', withBusy(pick, async () => {
        const picked = await api('announce:pickImage');
        if (!picked) return;
        AnnouncePage.images[picked.file] = picked.dataUrl;
        obj.imageFile = picked.file;
        obj.image = '';
        draw();
        onChange();
      }));
      const thumb = obj.imageFile ? h('img', { class: 'ann-image-thumb', alt: '' }) : null;
      if (thumb) AnnouncePage.image(obj.imageFile).then((src) => src && (thumb.src = src));
      host.replaceChildren(
        h(
          'div',
          { class: 'row wrap' },
          thumb,
          pick,
          obj.imageFile
            ? h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { obj.imageFile = ''; draw(); onChange(); } }, icon('x'), 'Remove picture')
            : null,
        ),
        obj.imageFile ? '' : input(obj, 'image', { placeholder: 'or paste an image link (https://…)', maxlength: 2048 }),
      );
    };
    draw();
    return host;
  },

  // A card's fields (a title and text, side by side or full width), with an Add button for the section's head.
  fieldsEditor(fields, onChange, input) {
    const host = h('div', { class: 'ann-items' });
    const add = h('button', { type: 'button', class: 'btn sm' }, icon('plus'), 'Add a field');
    add.addEventListener('click', () => { fields.push({ name: '', value: '', inline: true }); draw(); onChange(); });
    const draw = () => {
      host.replaceChildren(
        ...(fields.length
          ? fields.map((f, i) =>
              h(
                'div',
                { class: 'ann-field-item' },
                h('div', { class: 'ann-field-text' }, input(f, 'name', { placeholder: 'Field title', maxlength: 256 }), input(f, 'value', { rows: 2, placeholder: 'Field text', maxlength: 1024 })),
                h(
                  'div',
                  { class: 'ann-field-side' },
                  h('button', { type: 'button', class: 'icon-btn danger', title: 'Remove this field', 'aria-label': 'Remove this field', onclick: () => { fields.splice(i, 1); draw(); onChange(); } }, icon('x')),
                  switchEl(f.inline, (v) => { f.inline = v; onChange(); }, 'Side by side'),
                ),
              ),
            )
          : [h('div', { class: 'ann-none' }, 'No fields. Fields are small titled blocks of text, up to three side by side.')]),
      );
      add.disabled = fields.length >= ANNOUNCE_MAX_FIELDS;
    };
    draw();
    return { host, add, draw };
  },
};

/* ---------- Announcements ---------- */
const ANNOUNCE_REPEATS = [['once', 'Once'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']];
const ANNOUNCE_MAX_FIELDS = 25;
const ANNOUNCE_MAX_BUTTONS = 5;

// A local date and time for <input type="datetime-local">, and back.
const toLocalInput = (ms) => {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (value) => (value ? new Date(value).getTime() : 0);
const fmtWhen = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const repeatLabel = (repeat) => ANNOUNCE_REPEATS.find(([r]) => r === repeat)?.[1] || 'Once';

const AnnouncePage = {
  data: null,
  error: null,
  loading: false,
  images: {},

  async load() {
    AnnouncePage.loading = true;
    try {
      AnnouncePage.data = await api('announce:list');
      AnnouncePage.error = null;
    } catch (err) {
      AnnouncePage.error = err.message;
    }
    AnnouncePage.loading = false;
    AnnouncePage.rerender();
  },

  rerender() {
    if (App.route.page !== 'announce') return;
    const scroll = document.getElementById('announce-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('announce-page');
    if (page) page.scrollTop = scroll;
  },

  // After a save, a send or a delete: the page, and the sidebar's dots and the dashboard.
  changed() {
    App.refreshStatus();
    AnnouncePage.rerender();
  },

  render() {
    const page = AnnouncePage;
    if (!page.data && !page.loading && !page.error) page.load();
    return FeatureKit.page(
      'announce-page',
      'announce',
      'Messages with a card, pictures and link buttons. Send one now, schedule it, or repeat it every day, week or month, and edit it in place later (handy for a rules channel).',
      [h('button', { class: 'btn primary', disabled: !page.data, onclick: () => page.edit(null) }, icon('plus'), 'New announcement')],
      () => page.body(),
    );
  },

  body() {
    const page = AnnouncePage;
    const waiting = FeatureKit.state(page);
    if (waiting) return waiting;
    const list = page.data.filter((a) => Community.inScope(a));
    if (!list.length) {
      return CA.hero({
        badge: 'No announcements yet',
        title: `Post to ${Community.scope().name} in style`,
        text: 'Build a message with a card, pictures and link buttons. Send it now, schedule it for later, or repeat it every day, week or month.',
        points: [
          ['post', 'Cards, pictures and buttons', 'With a live preview as you write'],
          ['clock', 'Schedule and repeat', 'Once, daily, weekly or monthly'],
          ['edit', 'Edit after posting', 'Fix a typo in place, in Discord'],
        ],
        actions: [h('button', { class: 'btn primary', onclick: () => page.edit(null) }, icon('plus'), 'New announcement')],
        art: h('div', { class: 'rr-preview ca-mini' }, CA.author(App.bot(Community.scope().botId)), h('div', { class: 'rr-embed', style: { borderLeftColor: '#ff7a45' } }, h('div', { class: 'rr-title' }, '📣 Weekend event'), h('div', { class: 'rr-text' }, 'Join us Saturday at 8 PM for the community game night. Prizes for the top 3!')), h('div', { class: 'row', style: { gap: '6px', marginTop: '8px' } }, h('span', { class: 'ticket-button', style: { background: '#4e5058', height: '28px', fontSize: '12.5px' } }, 'Event details'))),
      });
    }
    const next = (a) => a.schedule?.nextAt || a.schedule?.at || 0;
    const scheduled = list.filter((a) => a.schedule?.on).sort((a, b) => next(a) - next(b));
    const sent = list.filter((a) => !a.schedule?.on && a.lastSentAt).sort((a, b) => b.lastSentAt - a.lastSentAt);
    const drafts = list.filter((a) => !a.schedule?.on && !a.lastSentAt);
    const upcoming = scheduled.find((a) => a.schedule.nextAt);
    const repeating = scheduled.filter((a) => a.schedule.repeat !== 'once').length;
    const missed = list.filter((a) => a.missedAt || a.problem).length;
    const sentCount = list.filter((a) => a.lastSentAt).length;

    return [
      FeatureKit.summary([
        {
          icon: 'calendar',
          label: 'Next post',
          value: upcoming ? fmtRelative(upcoming.schedule.nextAt) : 'Nothing planned',
          sub: upcoming ? `${upcoming.name} · ${fmtWhen(upcoming.schedule.nextAt)}` : 'Schedule a post and it shows here',
          tone: upcoming ? 'feature' : 'zero',
          wide: true,
        },
        { icon: 'clock', label: 'Scheduled', value: fmtNum(scheduled.length), sub: repeating ? `${repeating} repeating` : 'None repeat', tone: scheduled.length ? '' : 'zero' },
        { icon: 'check', label: 'Sent', value: fmtNum(sentCount), sub: 'Can be edited in place', tone: sentCount ? '' : 'zero' },
        missed ? { icon: 'alert', label: 'Need a look', value: fmtNum(missed), sub: 'Missed or failed', tone: 'warn' } : { icon: 'fileText', label: 'Drafts', value: fmtNum(drafts.length), sub: 'Saved, not sent', tone: drafts.length ? '' : 'zero' },
      ]),
      scheduled.length ? FeatureKit.group('Scheduled', scheduled.length, 'Sent while this app is open or in the tray', FeatureKit.list(scheduled.map((a) => page.row(a)))) : null,
      drafts.length ? FeatureKit.group('Drafts', drafts.length, 'Saved, waiting to be sent', FeatureKit.list(drafts.map((a) => page.row(a)))) : null,
      sent.length ? FeatureKit.group('Sent', sent.length, 'Edit one and update the message in Discord', FeatureKit.list(sent.map((a) => page.row(a)))) : null,
    ];
  },

  pingLabel(a) {
    return a.ping === 'everyone' ? '@everyone' : a.ping === 'here' ? '@here' : `@${a.pingName || 'a role'}`;
  },

  row(a) {
    const page = AnnouncePage;
    const s = a.schedule || {};
    const tags = [];
    if (s.on && s.nextAt) tags.push(h('span', { class: 'badge teal' }, icon(s.repeat === 'once' ? 'clock' : 'repeat'), `${s.repeat === 'once' ? 'Scheduled' : repeatLabel(s.repeat)} · next ${fmtWhen(s.nextAt)}`));
    if (a.missedAt) tags.push(h('span', { class: 'badge coral' }, icon('alert'), `Missed ${fmtWhen(a.missedAt)} (the app was closed)`));
    if (a.lastSentAt) tags.push(h('span', { class: 'badge' }, icon('check'), `Sent ${fmtRelative(a.lastSentAt)}`));
    if (!tags.length) tags.push(h('span', { class: 'badge' }, 'Draft'));
    if (a.embed?.on) tags.push(h('span', { class: 'badge' }, icon('layout'), 'Card'));
    if (a.buttons?.length) tags.push(h('span', { class: 'badge' }, icon('link'), `${a.buttons.length} ${a.buttons.length === 1 ? 'button' : 'buttons'}`));

    const sendNow = h('button', { class: 'btn sm' }, icon('send'), a.lastSentAt ? 'Send again' : 'Send now');
    sendNow.addEventListener('click', withBusy(sendNow, async () => {
      if (!(await confirmDialog({ title: `Send "${a.name}" now?`, message: `It is posted in #${a.channelName || a.channelId}${a.ping !== 'none' ? `, pinging ${page.pingLabel(a)}` : ''}.`, confirmLabel: 'Send' }))) return;
      AnnouncePage.data = await api('announce:send', a.botId, a.guildId, a.id);
      toast(`Sent in #${a.channelName || 'the channel'}`);
      AnnouncePage.changed();
    }));
    const update = a.lastMessageId
      ? FeatureKit.iconAction('refresh', 'Update the message in Discord to match', async () => {
          AnnouncePage.data = await api('announce:update', a.botId, a.guildId, a.id);
          toast('The message in Discord now matches');
          AnnouncePage.changed();
        })
      : null;
    const state = a.missedAt || a.problem ? ['alert', 'warn'] : s.on ? [s.repeat === 'once' ? 'clock' : 'repeat', 'feature'] : a.lastSentAt ? ['check', 'done'] : ['fileText', ''];

    return FeatureKit.row({
      icon: state[0],
      tone: state[1],
      title: a.name,
      meta: [`#${a.channelName || a.channelId}`, a.ping !== 'none' ? `pings ${page.pingLabel(a)}` : null, `via ${displayName(App.bot(a.botId))}`].filter(Boolean).join(' · '),
      tags,
      problem: a.problem,
      actions: [
        sendNow,
        h('button', { class: 'btn sm', onclick: () => page.edit(a) }, icon('edit'), 'Edit'),
        update,
        a.lastMessageId ? h('button', { class: 'icon-btn', title: 'Open in Discord', 'aria-label': 'Open in Discord', onclick: () => openExternal(`https://discord.com/channels/${a.guildId}/${a.lastChannelId || a.channelId}/${a.lastMessageId}`) }, icon('external')) : null,
        h('button', { class: 'icon-btn', title: 'Duplicate: send a copy to another channel or server', 'aria-label': 'Duplicate', onclick: () => page.duplicate(a).catch(toastError) }, icon('copy')),
        h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => page.remove(a) }, icon('trash')),
      ],
    });
  },

  async remove(a) {
    let deleteMessage = false;
    const ok = await confirmDialog({
      title: `Delete "${a.name}"?`,
      message: h('div', { class: 'stack', style: { gap: '12px' } }, h('p', null, a.schedule?.on ? 'It is taken off the schedule.' : 'It is removed from this list.'), a.lastMessageId ? switchEl(false, (val) => (deleteMessage = val), 'Also delete the message it posted in Discord') : null),
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      AnnouncePage.data = await api('announce:delete', a.botId, a.guildId, a.id, deleteMessage);
      toast('Announcement deleted');
    } catch (err) {
      toastError(err);
    }
    AnnouncePage.changed();
  },

  async image(file) {
    if (!file) return null;
    if (!(file in AnnouncePage.images)) AnnouncePage.images[file] = await api('announce:image', file).catch(() => null);
    return AnnouncePage.images[file];
  },

  // A copy to send somewhere else, without typing it again. The server is left for you to pick; in
  // the one you pick, its channel, role ping and channel links are matched by name.
  async duplicate(a) {
    const copy = JSON.parse(JSON.stringify(a));
    for (const key of ['id', 'createdAt', 'lastSentAt', 'lastMessageId', 'lastChannelId', 'missedAt', 'problem']) delete copy[key];
    Object.assign(copy, { name: `${a.name} (copy)`.slice(0, 80), guildId: '', guildName: '', channelId: '' });
    // A one-off time that has passed can't be scheduled again; a repeating schedule carries on.
    if (copy.schedule?.on && copy.schedule.repeat === 'once' && !(copy.schedule.at > Date.now())) copy.schedule.on = false;
    const channels = await rest(a.botId, 'GET', `/guilds/${a.guildId}/channels`).catch(() => []);
    return AnnouncePage.edit(null, { copyOf: copy, channels });
  },

  /* ---------- Builder ---------- */
  // existing: the announcement to edit. copyOf: a copy of one to start a new one from, with
  // channels: its server's channels (to match its channel links by name). A new one goes in the
  // server picked in the sidebar; only a copy can go to another server (or bot).
  async edit(existing, { copyOf = null, channels: copiedChannels = [] } = {}) {
    const scope = Community.scope();
    if (!scope) return undefined;
    const owners = App.bots.filter((b) => b.type !== 'mod');
    const duplicating = !!copyOf;
    const blankEmbed = { on: true, title: '', url: '', description: '', color: 0x7f8cf0, author: { name: '', icon: '' }, image: '', imageFile: '', thumbnail: '', footer: '', timestamp: false, fields: [] };
    const draft = existing || copyOf
      ? JSON.parse(JSON.stringify(existing || copyOf))
      : { botId: scope.botId, guildId: scope.guildId, guildName: scope.name, channelId: '', name: '', ping: 'none', content: '', embed: blankEmbed, buttons: [], schedule: { on: false, at: Date.now() + 3600e3, repeat: 'once' } };
    if (!App.bot(draft.botId)) draft.botId = scope.botId;
    const e = draft.embed;
    let roles = [];
    // Every channel in the server (voice and forums too), so channel links in the text show their names.
    let serverChannels = [];
    // The names of channels seen in any server picked here (or the copied one's), by ID.
    const channelNames = new Map(copiedChannels.map((c) => [c.id, c.name]));

    const options = (sel, list, value) => {
      sel.replaceChildren(...list.map(([v, label]) => h('option', { value: v }, label)));
      sel.value = list.some(([v]) => v === value) ? value : list[0]?.[0] || '';
    };
    const botSel = selectEl(owners.map((b) => [b.id, displayName(b)]), draft.botId, (v) => { draft.botId = v; draft.guildId = ''; loadGuilds(); drawPreview(); });
    const guildSel = selectEl([['', 'Loading servers…']], '');
    const channelSel = selectEl([['', 'Loading channels…']], '', (v) => { draft.channelId = v; });
    const pingSel = selectEl([['none', 'No ping']], draft.ping, (v) => { draft.ping = v; drawPreview(); });
    guildSel.addEventListener('change', () => { draft.guildId = guildSel.value; draft.guildName = guildSel.selectedOptions[0]?.textContent || ''; loadServer(); });

    const loadGuilds = async () => {
      // A new or existing announcement stays in its server; the guild list is only for a copy.
      if (!duplicating) {
        options(guildSel, [[draft.guildId, draft.guildName || scope.name]], draft.guildId);
        loadServer();
        return;
      }
      options(guildSel, [['', 'Loading servers…']], '');
      try {
        const guilds = await SocialPage.guildsFor(draft.botId);
        options(guildSel, [['', guilds.length ? 'Pick a server…' : 'This bot is in no servers'], ...guilds.map((g) => [g.id, g.name])], draft.guildId);
      } catch (err) {
        options(guildSel, [['', `Couldn't load servers: ${err.message}`]], '');
      }
      draft.guildId = guildSel.value;
      if (draft.guildId) draft.guildName = guildSel.selectedOptions[0]?.textContent || draft.guildName;
      loadServer();
    };
    const loadServer = async () => {
      // What was picked before, by name, so the same can be picked in another server.
      const wantChannel = serverChannels.find((c) => c.id === draft.channelId)?.name || draft.channelName;
      const wantRole = roles.find((r) => r.id === draft.ping)?.name || draft.pingName;
      let channels = [];
      roles = [];
      serverChannels = [];
      if (draft.guildId) {
        try {
          const [list, roleList] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/roles`)]);
          serverChannels = list;
          for (const c of list) channelNames.set(c.id, c.name);
          channels = list.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
          roles = roleList.filter((r) => r.id !== draft.guildId && !r.managed).sort((a, b) => b.position - a.position);
        } catch {
          channels = [];
        }
      }
      const channelId = channels.some((c) => c.id === draft.channelId) ? draft.channelId : channels.find((c) => c.name === wantChannel)?.id || '';
      const ping = ['none', 'everyone', 'here'].includes(draft.ping) || roles.some((r) => r.id === draft.ping) ? draft.ping : roles.find((r) => r.name === wantRole)?.id || 'none';
      options(channelSel, draft.guildId ? [['', 'Pick a channel…'], ...channels.map((c) => [c.id, `#${c.name}${c.type === 5 ? ' (announcements)' : ''}`])] : [['', 'Pick a server first']], channelId);
      options(pingSel, [['none', 'No ping'], ['everyone', '@everyone'], ['here', '@here (online members)'], ...roles.map((r) => [r.id, `@${r.name}`])], ping);
      if (draft.guildId) {
        draft.channelId = channelSel.value;
        draft.ping = pingSel.value;
        relink();
      }
      drawPreview();
    };

    // Channel links point at one server's channels. In another server, each is switched to the
    // channel there with the same name, if it has one.
    const relinkText = (text) =>
      String(text || '').replace(/<#(\d{15,21})>/g, (link, id) => {
        if (serverChannels.some((c) => c.id === id)) return link;
        const match = channelNames.has(id) && serverChannels.find((c) => c.name === channelNames.get(id));
        return match ? `<#${match.id}>` : link;
      });
    function relink() {
      if (!serverChannels.length) return;
      draft.content = relinkText(draft.content);
      contentInput.value = draft.content;
      e.description = relinkText(e.description);
      descriptionInput.value = e.description;
      const before = e.fields.map((f) => f.value).join('\n');
      for (const f of e.fields) f.value = relinkText(f.value);
      if (e.fields.map((f) => f.value).join('\n') !== before) fieldsKit.draw();
    }
    // How many channel links point outside the picked server (members there can't open them).
    const strayLinks = () =>
      serverChannels.length ? ([draft.content, ...(e.on ? [e.description, ...e.fields.map((f) => f.value)] : [])].join('\n').match(/<#\d{15,21}>/g) || []).filter((link) => !serverChannels.some((c) => link === `<#${c.id}>`)).length : 0;

    // Inputs that redraw the preview as you type.
    const input = (obj, key, attrs = {}) => {
      const el = h(attrs.rows ? 'textarea' : 'input', { class: attrs.rows ? 'textarea' : 'input', ...attrs }, attrs.rows ? obj[key] : null);
      if (!attrs.rows) el.value = obj[key] ?? '';
      el.addEventListener('input', () => { obj[key] = el.value; drawPreviewSoon(); });
      return el;
    };
    const colour = h('input', { type: 'color', class: 'color-input', value: `#${Number(e.color).toString(16).padStart(6, '0')}` });
    colour.addEventListener('input', () => { e.color = parseInt(colour.value.slice(1), 16); drawPreviewSoon(); });

    const imageHost = FeatureKit.imagePicker(e, () => drawPreview(), input);
    const fieldsKit = FeatureKit.fieldsEditor(e.fields, () => drawPreview(), input);

    const buttonsHost = h('div', { class: 'ann-items' });
    const addButton = h('button', { type: 'button', class: 'btn sm' }, icon('plus'), 'Add a button');
    addButton.addEventListener('click', () => { draft.buttons.push({ label: '', url: '' }); drawButtons(); drawPreview(); });
    function drawButtons() {
      buttonsHost.replaceChildren(
        ...(draft.buttons.length
          ? draft.buttons.map((b, i) =>
              h('div', { class: 'ann-button-row' }, input(b, 'label', { placeholder: 'Button text', maxlength: 80 }), input(b, 'url', { placeholder: 'https://…', maxlength: 2048 }), h('button', { type: 'button', class: 'icon-btn danger', title: 'Remove this button', 'aria-label': 'Remove this button', onclick: () => { draft.buttons.splice(i, 1); drawButtons(); drawPreview(); } }, icon('x'))),
            )
          : [h('div', { class: 'ann-none' }, `No buttons. Add up to ${ANNOUNCE_MAX_BUTTONS} that open a web page.`)]),
      );
      addButton.disabled = draft.buttons.length >= ANNOUNCE_MAX_BUTTONS;
    }

    // Schedule
    const when = h('input', { type: 'datetime-local', class: 'input', value: toLocalInput(draft.schedule.at || Date.now() + 3600e3) });
    when.addEventListener('change', () => { draft.schedule.at = fromLocalInput(when.value); });
    const repeat = selectEl(ANNOUNCE_REPEATS, draft.schedule.repeat || 'once', (v) => { draft.schedule.repeat = v; });

    const contentInput = input(draft, 'content', { rows: 3, maxlength: 2000, placeholder: 'Text above the card (optional)' });
    const descriptionInput = input(e, 'description', { rows: 5, maxlength: 4096 });

    /* Preview */
    const preview = h('div', { class: 'rr-preview ann-preview' });
    const strayNote = h('div');
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 120);
    }
    async function drawPreview() {
      const bot = App.bot(draft.botId);
      // The ping goes in front of the text, as it's sent.
      const ping = draft.ping === 'everyone' ? '@everyone' : draft.ping === 'here' ? '@here' : roles.some((r) => r.id === draft.ping) ? `<@&${draft.ping}>` : '';
      const text = (t) => discordText(t, { roles, channels: serverChannels });
      const content = [ping, draft.content.trim()].filter(Boolean).join(' ');
      const parts = [FeatureKit.author(bot)];
      if (content) parts.push(h('div', { class: 'rr-text' }, text(content)));
      if (e.on) {
        const image = e.imageFile ? await AnnouncePage.image(e.imageFile) : e.image;
        const fields = e.fields.filter((f) => f.name || f.value);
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
                e.author.name ? h('div', { class: 'ann-author' }, e.author.icon ? h('img', { src: e.author.icon, alt: '' }) : null, e.author.name) : null,
                e.title ? h('div', { class: `rr-title ${e.url ? 'ann-link' : ''}` }, e.title) : null,
                e.description ? h('div', { class: 'rr-text' }, text(e.description)) : null,
                fields.length ? h('div', { class: 'ann-fields' }, fields.map((f) => h('div', { class: f.inline ? 'inline' : 'full' }, h('b', null, f.name), h('div', { class: 'rr-text' }, text(f.value))))) : null,
              ),
              e.thumbnail ? h('img', { class: 'ann-thumb', src: e.thumbnail, alt: '' }) : null,
            ),
            image ? h('img', { class: 'ann-image', src: image, alt: '' }) : null,
            e.footer || e.timestamp ? h('div', { class: 'ann-foot' }, [e.footer, e.timestamp ? 'Today at 12:00' : ''].filter(Boolean).join(' • ')) : null,
          ),
        );
      }
      const buttons = draft.buttons.filter((b) => b.label);
      if (buttons.length) parts.push(h('div', { class: 'ann-link-buttons' }, buttons.map((b) => h('span', { class: 'ticket-button ann-link-button' }, b.label, icon('external')))));
      if (parts.length === 1) parts.push(h('div', { class: 'ann-preview-empty' }, 'Write a message or turn on the card to see it here.'));
      preview.replaceChildren(...parts);
      const stray = strayLinks();
      strayNote.replaceChildren(
        ...(stray
          ? [h('div', { class: 'callout warn' }, icon('alert'), h('div', null, `${stray === 1 ? 'A channel link isn\'t' : `${stray} channel links aren't`} to a channel in this server, so members here can't open ${stray === 1 ? 'it' : 'them'}. ${stray === 1 ? 'It shows' : 'They show'} as "#channel" above. Link a channel from this server instead.`))]
          : []),
      );
    }

    loadGuilds();
    drawButtons();
    drawPreview();

    const payload = () => ({ ...draft, guildId: guildSel.value, guildName: guildSel.selectedOptions[0]?.textContent || draft.guildName, channelId: channelSel.value, channelName: (channelSel.selectedOptions[0]?.textContent || '').replace(/^#/, '').replace(/ \(announcements\)$/, ''), ping: pingSel.value, pingName: (pingSel.selectedOptions[0]?.textContent || '').replace(/^@/, '') });
    const check = () => {
      if (!guildSel.value || !channelSel.value) throw new Error(duplicating ? 'Pick the server and channel.' : 'Pick the channel to post in.');
    };
    // A copy saved in another server is listed on that server's page, not this one.
    const elsewhere = (p) => (p.guildId !== scope.guildId || p.botId !== scope.botId ? ` It's on ${p.guildName || 'that server'}'s Announcements page.` : '');
    const actions = [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Save',
        kind: '',
        icon: 'save',
        onClick: async () => {
          check();
          const p = payload();
          AnnouncePage.data = await api('announce:save', draft.botId, p);
          toast(`${draft.schedule.on ? `Scheduled for ${fmtWhen(draft.schedule.at)}` : 'Saved'}.${elsewhere(p)}`);
          AnnouncePage.changed();
        },
      },
    ];
    if (existing?.lastMessageId) {
      actions.push({
        label: 'Save and update in Discord',
        kind: '',
        icon: 'refresh',
        onClick: async () => {
          check();
          const list = await api('announce:save', draft.botId, payload());
          AnnouncePage.data = await api('announce:update', draft.botId, guildSel.value, existing.id).catch((err) => {
            AnnouncePage.data = list;
            throw err;
          });
          toast('Saved, and the message in Discord now matches');
          AnnouncePage.changed();
        },
      });
    }
    actions.push({
      label: 'Send now',
      kind: 'primary',
      icon: 'send',
      onClick: async () => {
        check();
        const p = payload();
        if (p.ping !== 'none' && !(await confirmDialog({ title: 'Send it now?', message: `This pings ${p.ping === 'everyone' ? '@everyone' : p.ping === 'here' ? '@here' : `@${p.pingName}`}.`, confirmLabel: 'Send' }))) return false;
        // Sent now, a one-off schedule has done its job; a repeating one carries on.
        const schedule = p.schedule.on && p.schedule.repeat !== 'once' ? p.schedule : { ...p.schedule, on: false };
        AnnouncePage.data = await api('announce:save', draft.botId, { ...p, schedule }, { send: true });
        toast(`Sent in #${p.channelName}.${elsewhere(p)}`);
        AnnouncePage.changed();
      },
    });

    // The card's parts: shown while the card is on.
    const pictures = FeatureKit.section(
      { icon: 'image', title: 'Pictures', hint: 'A big one under the text, and a small one at the top right' },
      field('Big picture', imageHost),
      field('Small picture, top right (link)', input(e, 'thumbnail', { placeholder: 'https://…', maxlength: 2048 })),
    );
    const fieldsSec = FeatureKit.section({ icon: 'rows', title: 'Fields', hint: `Up to ${ANNOUNCE_MAX_FIELDS} titled blocks of text on the card`, control: fieldsKit.add }, fieldsKit.host);
    const cardParts = [pictures, fieldsSec];
    const showCardParts = () => cardParts.forEach((el) => (el.style.display = e.on ? '' : 'none'));
    showCardParts();

    const form = [
      FeatureKit.section(
        { icon: 'hash', title: 'Where it posts', hint: duplicating ? 'Pick where the copy goes. Its channel, ping and channel links are matched by name.' : null },
        duplicating ? FeatureKit.pair(field('Bot', botSel), field('Server', guildSel)) : FeatureKit.where(draft.botId, draft.guildId, draft.guildName || scope.name),
        FeatureKit.pair(field('Channel', channelSel), field('Ping', pingSel)),
        field('Name (only shown in this app)', input(draft, 'name', { maxlength: 80, placeholder: 'e.g. Weekly event reminder' })),
      ),
      FeatureKit.section({ icon: 'type', title: 'Message', hint: 'Text above the card. Discord formatting works.' }, contentInput),
      FeatureKit.section(
        { icon: 'layout', title: 'Card', hint: 'A coloured box with a title, text, pictures and fields', toggle: [e.on, (v) => { e.on = v; showCardParts(); drawPreview(); }] },
        h('div', { class: 'ann-pair ann-pair-color' }, field('Title', input(e, 'title', { maxlength: 256 })), field('Colour', colour)),
        field('Title link (optional)', input(e, 'url', { placeholder: 'https://…', maxlength: 2048 })),
        field('Text', descriptionInput, 'Discord formatting works: **bold**, *italics*, [links](https://…), lists and more. Link a channel with <#channel ID>.'),
        FeatureKit.pair(field('Author (optional)', input(e.author, 'name', { maxlength: 256 })), field('Author picture link', input(e.author, 'icon', { placeholder: 'https://…', maxlength: 2048 }))),
        field('Footer', input(e, 'footer', { maxlength: 2048, placeholder: 'Small text at the bottom of the card' })),
        switchEl(e.timestamp, (v) => { e.timestamp = v; drawPreview(); }, 'Show the date and time it was sent'),
      ),
      ...cardParts,
      FeatureKit.section({ icon: 'link', title: 'Link buttons', hint: 'Buttons under the message that open a web page', control: addButton }, buttonsHost),
      FeatureKit.section(
        { icon: 'calendar', title: 'Schedule', hint: "Goes out while this app is open or in the tray, at your PC's time", toggle: [draft.schedule.on, (v) => { draft.schedule.on = v; }] },
        FeatureKit.pair(field('Send on', when), field('Repeat', repeat)),
      ),
    ];

    return openModal({
      title: existing ? `Edit "${existing.name}"` : copyOf ? 'Duplicate announcement' : 'New announcement',
      wide: 'xl',
      dismissable: false,
      body: FeatureKit.editor('announce', form, FeatureKit.previewCol('Preview', preview, strayNote)),
      actions,
    });
  },
};

// Something was sent on schedule: refresh the list if it's showing and something changed.
onEvent('announce:changed', () => {
  if (App.route.page !== 'announce' || document.querySelector('#modal-root .modal')) return;
  api('announce:list')
    .then((data) => {
      if (JSON.stringify(data) === JSON.stringify(AnnouncePage.data)) return;
      AnnouncePage.data = data;
      AnnouncePage.error = null;
      AnnouncePage.rerender();
    })
    .catch(() => {});
});
