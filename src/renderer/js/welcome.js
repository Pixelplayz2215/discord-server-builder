// Welcome & goodbye page (v2): the current server's welcome and goodbye messages, each with a card
// drawn for the member who joins or leaves. The card designer's preview uses the same drawing code
// as the bot (src/shared/welcomecard.js). Shared page pieces (CA) are in js/reactionroles.js.

const WELCOME_KIND_TEXT = {
  welcome: { label: 'Welcome', on: 'Post a welcome when someone joins', event: 'joins', when: 'When someone joins', icon: 'door' },
  goodbye: { label: 'Goodbye', on: 'Post a goodbye when someone leaves', event: 'leaves', when: 'When someone leaves', icon: 'logOut' },
};
const DEV_PORTAL = 'https://discord.com/developers/applications';
const WELCOME_VARS = ['{mention}', '{user}', '{username}', '{server}', '{count}'];
const WELCOME_CARD_VARS = ['{user}', '{username}', '{server}', '{count}'];

const WelcomePage = {
  data: null,
  error: null,
  loading: false,
  images: {}, // background file -> data URL, for previews

  async load() {
    WelcomePage.loading = true;
    try {
      WelcomePage.data = await api('welcome:list');
      WelcomePage.error = null;
    } catch (err) {
      WelcomePage.error = err.message;
    }
    WelcomePage.loading = false;
    WelcomePage.rerender();
  },

  rerender() {
    if (App.route.page !== 'welcome') return;
    const scroll = document.getElementById('welcome-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('welcome-page');
    if (page) page.scrollTop = scroll;
  },

  async image(name) {
    if (!name) return null;
    if (!(name in WelcomePage.images)) WelcomePage.images[name] = await api('welcome:image', name).catch(() => null);
    return WelcomePage.images[name];
  },

  // Draws a card on a canvas for the app, with the bot standing in for the member. isCurrent() false
  // means a newer drawing has started, so this one stops.
  async drawPreview(canvas, card, vars, bot, isCurrent = () => true) {
    const load = (src) =>
      new Promise((resolve) => {
        if (!src) return resolve(null);
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });
    await Promise.all(['500 26px Poppins', '600 32px Poppins', '800 58px Poppins', '400 50px Silkscreen', '400 32px Twemoji'].map((f) => document.fonts.load(f, f.includes('Twemoji') ? '\u{1F600}' : undefined).catch(() => null)));
    const [avatar, background] = await Promise.all([load(userAvatar(bot, 512)), card.background.type === 'image' ? WelcomePage.image(card.background.image).then(load) : null]);
    if (isCurrent()) WelcomeCard.draw(canvas.getContext('2d'), card, vars, { avatar, background });
  },

  sampleVars(bot, guildName, count) {
    const name = displayName(bot);
    return { user: name, username: bot?.username || name, mention: `@${name}`, server: guildName || 'your server', count: count ?? 128 };
  },

  // A welcome or goodbye as it shows in Discord: the message (with {mention} as a mention) and the card.
  messagePreview(bot, k, vars) {
    const el = h('div', { class: 'rr-preview ca-mini wel-preview' }, CA.author(bot));
    const mention = bot?.id ? { ...vars, mention: `<@${bot.id}>` } : vars;
    if (k.message.trim()) el.append(h('div', { class: 'rr-text' }, discordText(WelcomeCard.fill(k.message, mention), { users: bot?.id ? [{ id: bot.id, name: displayName(bot) }] : [] })));
    if (k.showCard) {
      const canvas = h('canvas', { class: 'welcome-canvas', width: WelcomeCard.WIDTH * WelcomeCard.SCALE, height: WelcomeCard.HEIGHT * WelcomeCard.SCALE });
      el.append(canvas);
      WelcomePage.drawPreview(canvas, k.card, vars, bot);
    }
    return el;
  },

  render() {
    const page = WelcomePage;
    if (!page.data && !page.loading && !page.error) page.load();
    const desc = 'Greet new members with your own message and a card made for them, and say goodbye when someone leaves.';
    const scope = Community.scope();
    if (!scope) return CA.shell('welcome', 'welcome-page', desc, [], Community.pickServer('welcome'));
    const s = (page.data || []).find((x) => Community.inScope(x));
    let content;
    if (page.error) content = [CA.error(page.error)];
    else if (!page.data) content = [CA.loading()];
    else if (!s) content = [page.intro(scope)];
    else content = page.overview(s, scope);
    return CA.shell('welcome', 'welcome-page', desc, [s ? h('button', { class: 'btn primary', onclick: () => page.edit(s) }, icon('edit'), 'Edit messages') : null], ...content);
  },

  // Not set up in this server yet: what it does, with a card for the next member as the example.
  intro(scope) {
    const bot = App.bot(scope.botId);
    const members = scope.guild?.approximate_member_count;
    const kind = WelcomeCard.normalizeKind({ enabled: true }, 'welcome');
    return CA.hero({
      title: `Say hello to everyone who joins ${scope.name}`,
      text: 'Each new member gets a message and a card with their avatar and name. You pick the words, the colours, a background and the font.',
      points: [
        ['image', 'A card for every member', 'Gradients, one colour, or your own picture'],
        ['logOut', 'Goodbyes too', 'A message when someone leaves'],
        ['send', 'Try it first', 'Send a test with your bot as the member'],
      ],
      actions: [h('button', { class: 'btn primary', onclick: () => WelcomePage.edit(null) }, icon('plus'), 'Set up welcome messages')],
      art: WelcomePage.messagePreview(bot, kind, WelcomePage.sampleVars(bot, scope.name, members ? members + 1 : null)),
    });
  },

  overview(s, scope) {
    const bot = App.bot(s.botId);
    const parts = [];
    if ((s.welcome.enabled || s.goodbye.enabled) && !s.membersIntent) {
      parts.push(
        CA.warn(
          'Turn on the Server Members Intent.',
          "Without it Discord doesn't tell the bot when members join or leave. In the Developer Portal, open your bot → Bot → Privileged Gateway Intents, turn on Server Members Intent and save. Then press Refresh on the bot's page here. ",
          h('a', { href: '#', onclick: (e) => { e.preventDefault(); openExternal(DEV_PORTAL); } }, 'Open the Developer Portal'),
        ),
      );
    }
    const members = scope.guild?.approximate_member_count;
    const kindStat = (kind) => {
      const k = s[kind];
      const t = WELCOME_KIND_TEXT[kind];
      return CA.stat({ icon: t.icon, label: t.label, value: k.enabled ? 'On' : 'Off', sub: k.enabled ? `#${k.channelName || k.channelId} · ${k.showCard ? 'with a card' : 'text only'}` : 'Not posting', tone: s.problems[kind] ? 'warn' : k.enabled ? 'on' : 'off' });
    };
    parts.push(
      h(
        'div',
        { class: 'ca-stats' },
        kindStat('welcome'),
        kindStat('goodbye'),
        CA.stat({ icon: 'users', label: 'Next member', value: members ? `#${fmtNum(members + 1)}` : '—', sub: 'What {count} shows when they join' }),
      ),
    );
    parts.push(h('div', { class: 'wel-kinds' }, WelcomeCard.KINDS.map((kind) => WelcomePage.kindCard(s, kind, bot, scope))));
    parts.push(
      CA.tools('More', [
        { icon: 'trash', title: 'Stop welcome and goodbye messages', text: 'Removes the settings and card designs from the app. Messages already posted stay in Discord.', danger: true, button: h('button', { class: 'btn sm danger', onclick: () => WelcomePage.remove(s) }, icon('trash'), 'Remove') },
      ]),
    );
    return parts;
  },

  // A welcome or goodbye: on or off right here, where it goes, and what it looks like.
  kindCard(s, kind, bot, scope) {
    const k = s[kind];
    const t = WELCOME_KIND_TEXT[kind];
    const toggle = switchEl(k.enabled, (on) => WelcomePage.quickToggle(s, kind, on));
    toggle.title = k.enabled ? `Stop posting ${t.label.toLowerCase()}s` : `Post ${t.label.toLowerCase()}s`;
    const test = h('button', { class: 'btn sm ghost', disabled: !k.channelId, title: k.channelId ? 'Posts one now with your bot as the member. Nobody is pinged.' : 'Pick a channel first' }, icon('send'), 'Send a test');
    test.addEventListener('click', withBusy(test, async () => {
      await api('welcome:test', s.botId, s.guildId, kind, k);
      toast(`Test ${kind} posted in #${k.channelName}`);
    }));
    const vars = WelcomePage.sampleVars(bot, s.guildName || scope.name, scope.guild?.approximate_member_count ?? null);
    return h(
      'section',
      { class: `card wel-kind ${k.enabled ? 'on' : 'off'}` },
      h('div', { class: 'wel-kind-head' }, h('span', { class: 'ca-icon' }, icon(t.icon)), h('div', { class: 'grow' }, h('h3', null, t.label), h('small', null, k.enabled ? `${t.when}, in #${k.channelName || k.channelId}` : 'Off · not posting')), toggle),
      s.problems[kind] ? CA.error(s.problems[kind]) : null,
      k.message.trim() || k.showCard ? WelcomePage.messagePreview(bot, k, vars) : h('div', { class: 'ca-empty-line' }, icon('type'), 'No message and no card yet.'),
      h(
        'div',
        { class: 'row wrap wel-kind-meta' },
        k.channelId ? CA.chip('hash', k.channelName || k.channelId) : CA.chip('alert', 'No channel picked'),
        CA.chip(k.showCard ? 'image' : 'type', k.showCard ? 'With a card' : 'Text only'),
        kind === 'welcome' && k.ping ? CA.chip('bell', 'Pings them') : null,
        k.skipBots ? CA.chip('bot', 'Skips bots') : null,
      ),
      h('div', { class: 'row wrap wel-kind-foot' }, h('button', { class: 'btn sm', onclick: () => WelcomePage.edit(s, kind) }, icon('edit'), `Edit the ${t.label.toLowerCase()}`), test),
    );
  },

  // The switch on a welcome or goodbye: saves just that. With no channel picked yet, opens the editor.
  async quickToggle(s, kind, on) {
    if (on && !s[kind].channelId) {
      await WelcomePage.edit(s, kind, true);
      return WelcomePage.rerender();
    }
    const draft = JSON.parse(JSON.stringify({ botId: s.botId, guildId: s.guildId, guildName: s.guildName, welcome: s.welcome, goodbye: s.goodbye }));
    draft[kind].enabled = on;
    try {
      WelcomePage.data = await api('welcome:save', s.botId, s.guildId, draft);
      toast(`${WELCOME_KIND_TEXT[kind].label} messages ${on ? 'on' : 'off'}`);
      App.refreshStatus();
    } catch (err) {
      toastError(err);
    }
    WelcomePage.rerender();
  },

  async remove(s) {
    const ok = await confirmDialog({ title: `Stop welcome and goodbye messages in ${s.guildName || 'this server'}?`, message: 'Its settings and card designs are removed from the app. Messages already posted stay in Discord.', confirmLabel: 'Remove', danger: true });
    if (!ok) return;
    try {
      WelcomePage.data = await api('welcome:remove', s.botId, s.guildId);
      toast('Removed');
      App.refreshStatus();
    } catch (err) {
      toastError(err);
    }
    WelcomePage.rerender();
  },

  // The editor. startKind: open on the welcome or the goodbye; turnOn: switch that one on.
  async edit(existing, startKind = 'welcome', turnOn = false) {
    const scope = Community.scope();
    if (!scope) return;
    const draft = existing
      ? JSON.parse(JSON.stringify({ botId: existing.botId, guildId: existing.guildId, guildName: existing.guildName, welcome: existing.welcome, goodbye: existing.goodbye }))
      : { botId: scope.botId, guildId: scope.guildId, guildName: '', welcome: { ...WelcomeCard.normalizeKind({ enabled: true }, 'welcome') }, goodbye: WelcomeCard.normalizeKind({}, 'goodbye') };
    draft.guildName = scope.guild?.name || draft.guildName || scope.name;
    if (turnOn) draft[startKind].enabled = true;
    let kind = startKind;
    let channels = [];
    let memberCount = scope.guild?.approximate_member_count ?? null;
    let cardTab = 'style';
    let lastCardInput = null;

    const loadServer = async () => {
      channels = [];
      try {
        const [list, guild] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}`, { query: { with_counts: true } }).catch(() => null)]);
        channels = list.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
        memberCount = guild?.approximate_member_count ?? memberCount;
      } catch {
        channels = [];
      }
      drawSettings();
    };

    // Welcome / Goodbye switcher, with a dot on the ones that are on.
    const tabs = h('div', { class: 'seg wel-tabs' });
    const drawTabs = () =>
      tabs.replaceChildren(
        ...WelcomeCard.KINDS.map((k) =>
          h('button', { type: 'button', class: `seg-btn ${k === kind ? 'active' : ''}`, onclick: () => { kind = k; drawTabs(); drawSettings(); } }, icon(WELCOME_KIND_TEXT[k].icon), WELCOME_KIND_TEXT[k].label, h('span', { class: `wel-tab-dot ${draft[k].enabled ? 'on' : ''}`, title: draft[k].enabled ? 'On' : 'Off' })),
        ),
      );

    const settingsHost = h('div', { class: 'ca-form-stack' });
    const color = (value, onChange) => {
      const input = h('input', { type: 'color', class: 'color-input', value });
      input.addEventListener('input', () => { onChange(input.value); drawPreviewSoon(); });
      return input;
    };

    function drawSettings() {
      const k = draft[kind];
      const t = WELCOME_KIND_TEXT[kind];
      const card = k.card;
      const bg = card.background;
      if (channels.length && !channels.some((c) => c.id === k.channelId)) k.channelId = '';
      const channelSel = selectEl([['', channels.length ? 'Pick a channel…' : 'Loading channels…'], ...channels.map((c) => [c.id, `#${c.name}`])], k.channelId, (v) => { k.channelId = v; k.channelName = (channels.find((c) => c.id === v)?.name) || ''; });
      const message = h('textarea', { class: 'textarea', rows: 3, maxlength: WelcomeCard.LIMITS.message, placeholder: WelcomeCard.DEFAULTS[kind].message }, k.message);
      message.addEventListener('input', () => { k.message = message.value; drawPreviewSoon(); });

      // The card designer, in three tabs: its style, its background and its words.
      const designer = h('div', { class: 'ca-form-stack' });
      const cardTabs = CA.segment([['style', 'Style', 'palette'], ['background', 'Background', 'image'], ['text', 'Text', 'type']], cardTab, (v) => { cardTab = v; drawDesigner(); });
      const drawDesigner = () => {
        let parts;
        if (cardTab === 'style') {
          // Each quick style shows as a small card drawn with your words and layout.
          const bot = App.bot(draft.botId);
          const vars = WelcomePage.sampleVars(bot, draft.guildName, memberCount);
          const presets = h(
            'div',
            { class: 'wel-presets' },
            Object.entries(WelcomeCard.PRESETS).map(([id, p]) => {
              const styled = WelcomeCard.applyPreset(card, id);
              const thumb = h('canvas', { class: 'wel-preset-thumb', width: WelcomeCard.WIDTH / 2, height: WelcomeCard.HEIGHT / 2 });
              WelcomePage.drawPreview(thumb, JSON.parse(JSON.stringify(styled)), vars, bot);
              const on = ['decor', 'ringStyle', 'font', 'ring', 'accent'].every((key) => card[key] === styled[key]) && JSON.stringify(card.background) === JSON.stringify(styled.background);
              return h(
                'button',
                { type: 'button', class: `wel-preset ${on ? 'on' : ''}`, title: `Use the ${p.name} style (your words stay)`, onclick: () => { k.card = WelcomeCard.applyPreset(k.card, id); drawSettings(); drawPreview(); } },
                thumb,
                h('span', { class: 'ellipsis' }, p.name),
              );
            }),
          );
          const DECOR_NAMES = { none: 'None', glow: 'Soft glow', glass: 'Glass panel', shapes: 'Shapes', sparkles: 'Sparkles', confetti: 'Confetti', waves: 'Waves', grid: 'Retro grid' };
          const RING_NAMES = { solid: 'Solid ring', gradient: 'Gradient ring', glow: 'Glowing ring', none: 'No ring' };
          parts = [
            field('Quick styles', presets),
            field('Layout', CA.segment([['center', 'Avatar on top'], ['left', 'Avatar on the left'], ['right', 'Avatar on the right']], card.layout, (v) => { card.layout = v; drawPreview(); })),
            h(
              'div',
              { class: 'ca-grid2' },
              field('Decoration', selectEl(WelcomeCard.DECORS.map((d) => [d, DECOR_NAMES[d]]), card.decor, (v) => { card.decor = v; drawPreview(); })),
              field('Font', selectEl(WelcomeCard.FONTS.map((f) => [f, f === 'Silkscreen' ? 'Silkscreen (pixel)' : f]), card.font, (v) => { card.font = v; drawPreview(); })),
              field('Avatar frame', selectEl(WelcomeCard.RINGS.map((r) => [r, RING_NAMES[r]]), card.ringStyle, (v) => { card.ringStyle = v; drawPreview(); })),
              h('div', { class: 'row wrap wel-ring' }, field('Ring', color(card.ring, (v) => (card.ring = v))), field('Accent', color(card.accent, (v) => (card.accent = v)))),
            ),
            h('div', { class: 'hint' }, 'The accent colours the decoration, the line under the big text, and the second colour of a gradient ring.'),
            h('div', { class: 'row wrap wel-opts' }, switchEl(card.divider, (v) => { card.divider = v; drawPreview(); }, 'Line under the big text'), switchEl(card.shadow, (v) => { card.shadow = v; drawPreview(); }, 'Shadows and darker edges')),
          ];
        } else if (cardTab === 'background') {
          let controls;
          if (bg.type === 'gradient') {
            controls = h('div', { class: 'row wrap wel-colors' }, field('From', color(bg.from, (v) => (bg.from = v))), field('To', color(bg.to, (v) => (bg.to = v))), h('div', { class: 'grow' }, field('Direction', selectEl([['diagonal', 'Diagonal'], ['horizontal', 'Left to right'], ['vertical', 'Top to bottom'], ['radial', 'From the centre']], bg.direction, (v) => { bg.direction = v; drawPreview(); }))));
          } else if (bg.type === 'color') {
            controls = field('Colour', color(bg.color, (v) => (bg.color = v)));
          } else {
            const choose = h('button', { type: 'button', class: 'btn sm' }, icon('upload'), bg.image ? 'Change image' : 'Choose an image…');
            choose.addEventListener('click', withBusy(choose, async () => {
              const picked = await api('welcome:pickBackground');
              if (!picked) return;
              WelcomePage.images[picked.image] = picked.dataUrl;
              bg.image = picked.image;
              drawDesigner();
              drawPreview();
            }));
            const darken = h('input', { type: 'range', min: 0, max: 85, step: 5, value: Math.round(bg.darken * 100), class: 'wel-range' });
            const darkenLabel = h('span', { class: 'wel-range-label' }, `${Math.round(bg.darken * 100)}%`);
            darken.addEventListener('input', () => { bg.darken = Number(darken.value) / 100; darkenLabel.textContent = `${darken.value}%`; drawPreviewSoon(); });
            controls = h(
              'div',
              { class: 'ca-form-stack' },
              h('div', { class: 'wel-upload' }, icon('image'), h('div', { class: 'grow' }, h('b', null, bg.image ? 'Image chosen' : 'No image yet'), h('small', null, bg.image ? 'It fills the card, cropped to fit.' : 'PNG, JPG, WebP or GIF, up to 8 MB. About 1024 × 450 looks best.')), choose),
              field('Darken the image so the text stands out', h('div', { class: 'row' }, darken, darkenLabel)),
            );
          }
          parts = [field('Background', CA.segment([['gradient', 'Gradient'], ['color', 'One colour'], ['image', 'Your image']], bg.type, (v) => { bg.type = v; drawDesigner(); drawPreview(); })), controls];
        } else {
          // One line of card text: its words, colour and size.
          const textLine = (key, label, placeholder) => {
            const line = card[key];
            const input = h('input', { class: 'input', value: line.text, maxlength: WelcomeCard.LIMITS[key], placeholder });
            input.addEventListener('input', () => { line.text = input.value; drawPreviewSoon(); });
            input.addEventListener('focus', () => (lastCardInput = input));
            const [min, max] = WelcomeCard.SIZE_RANGE;
            const size = h('input', { type: 'range', class: 'wel-size', min: min * 100, max: max * 100, step: 5, value: Math.round(line.size * 100), title: 'Text size' });
            const sizeLabel = h('span', { class: 'wel-range-label' }, `${Math.round(line.size * 100)}%`);
            size.addEventListener('input', () => { line.size = Number(size.value) / 100; sizeLabel.textContent = `${size.value}%`; drawPreviewSoon(); });
            return h('div', { class: 'wel-line' }, field(label, input), field('Colour', color(line.color, (v) => (line.color = v))), field('Size', h('div', { class: 'row', style: { gap: '6px' } }, size, sizeLabel)));
          };
          const lines = [textLine('title', 'Big text', 'e.g. Welcome, {user}!'), textLine('subtitle', 'Small text', 'e.g. You are member #{count}'), textLine('extra', 'Extra line (optional)', 'e.g. Read #rules to get started')];
          lastCardInput = lines[0].querySelector('input');
          parts = [...lines, CA.vars(() => lastCardInput, WELCOME_CARD_VARS), h('div', { class: 'hint' }, 'Text that is too long shrinks to fit.')];
        }
        designer.replaceChildren(...parts);
      };
      drawDesigner();

      settingsHost.replaceChildren(
        h('div', { class: `wel-onbar ${k.enabled ? 'on' : ''}` }, switchEl(k.enabled, (v) => { k.enabled = v; drawTabs(); settingsHost.firstChild.classList.toggle('on', v); }, t.on)),
        CA.section(
          { icon: 'post', title: 'Message', sub: 'Where it goes and what it says' },
          field('Post in', channelSel),
          h('div', { class: 'field' }, h('label', null, 'Message'), message, CA.vars(message, WELCOME_VARS), h('div', { class: 'hint' }, 'Leave it empty to post just the card. {count} is the member count.')),
          h('div', { class: 'row wrap wel-opts' }, kind === 'welcome' ? switchEl(k.ping, (v) => { k.ping = v; }, 'Ping the new member') : null, switchEl(k.skipBots, (v) => { k.skipBots = v; }, kind === 'welcome' ? 'Skip bots that join' : 'Skip bots that leave')),
        ),
        CA.section({ icon: 'image', title: 'Card', sub: 'A picture with their avatar and name', toggle: k.showCard, onToggle: (v) => { k.showCard = v; drawPreview(); } }, cardTabs, designer),
      );
      drawPreview();
    }

    // Preview: the message as it shows in Discord, with the card, using the bot as the member.
    const canvas = h('canvas', { class: 'welcome-canvas', width: WelcomeCard.WIDTH * WelcomeCard.SCALE, height: WelcomeCard.HEIGHT * WelcomeCard.SCALE });
    const previewText = h('div', { class: 'rr-text' });
    const previewHost = h('div', { class: 'rr-preview' });
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 60);
    }
    let drawing = 0;
    function drawPreview() {
      const k = draft[kind];
      const bot = App.bot(draft.botId);
      const vars = WelcomePage.sampleVars(bot, draft.guildName, memberCount);
      // {mention} pings them in the message, so it shows as a mention there (the card draws their name).
      const mention = bot?.id ? { ...vars, mention: `<@${bot.id}>` } : vars;
      previewText.replaceChildren(...discordText(WelcomeCard.fill(k.message, mention), { users: bot?.id ? [{ id: bot.id, name: displayName(bot) }] : [] }));
      canvas.style.display = k.showCard ? '' : 'none';
      previewHost.replaceChildren(CA.author(bot), k.message.trim() ? previewText : '', canvas, !k.message.trim() && !k.showCard ? h('div', { class: 'rr-text', style: { opacity: 0.6 } }, 'Nothing to post: write a message or include a card.') : '');
      const mine = ++drawing;
      if (k.showCard) WelcomePage.drawPreview(canvas, JSON.parse(JSON.stringify(k.card)), vars, bot, () => mine === drawing);
    }

    const testBtn = h('button', { type: 'button', class: 'btn sm' }, icon('send'), 'Send a test');
    testBtn.addEventListener('click', withBusy(testBtn, async () => {
      if (!draft.guildId) throw new Error('Pick the server first.');
      await api('welcome:test', draft.botId, draft.guildId, kind, draft[kind]);
      toast(`Test ${kind} posted in #${draft[kind].channelName}`);
    }));

    drawTabs();
    drawSettings();
    loadServer();

    return openModal({
      title: existing ? 'Welcome & goodbye' : 'Set up welcome & goodbye',
      wide: 'xl',
      dismissable: false,
      body: CA.editor(
        'welcome',
        [CA.where(draft.botId, draft.guildId, draft.guildName), tabs, settingsHost],
        CA.previewCol(
          'Preview · your bot stands in for the member',
          previewHost,
          h('div', { class: 'row wrap ca-preview-actions' }, testBtn, h('span', { class: 'hint grow' }, 'Posts this one now, as it is here. Nobody is pinged.')),
          CA.note('The bot needs View Channel, Send Messages and Attach Files in the channel, and the Server Members Intent turned on in the Developer Portal.'),
        ),
        'wel-editor',
      ),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Save',
          kind: 'primary',
          icon: 'check',
          onClick: async () => {
            if (!draft.guildId) throw new Error('Pick the server.');
            const payload = { ...draft };
            WelcomePage.data = await api('welcome:save', draft.botId, payload.guildId, payload);
            toast('Welcome & goodbye saved');
            App.refreshStatus();
            WelcomePage.rerender();
          },
        },
      ],
    });
  },
};
