// Auto-translate page: messages in another language get a reply with the language they were in and a
// translation (English by default), in every channel the bot can see, private ticket channels too.
// Done by the main process (src/main/translate.js) while the app runs, or by the mod portal with 24/7
// on. Google's free translator works without setup; a free DeepL key is optional and better.

const DEEPL_SIGNUP = 'https://www.deepl.com/pro-api';
const DEEPL_KEYS = 'https://www.deepl.com/your-account/keys';

ICON_PATHS.languages = '<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>';

const TranslatePage = {
  data: null, // `${botId}:${guildId}` -> translate:get
  key: null,
  error: null,
  loading: false,
  channels: {}, // guildId -> text channels, for "leave out"

  async load() {
    const s = Community.scope();
    if (!s) return;
    const key = `${s.botId}:${s.guildId}`;
    TranslatePage.loading = true;
    try {
      TranslatePage.data = await api('translate:get', s.botId, s.guildId);
      TranslatePage.key = key;
      TranslatePage.error = null;
    } catch (err) {
      TranslatePage.error = err.message;
    }
    TranslatePage.loading = false;
    TranslatePage.rerender();
  },

  rerender() {
    if (App.route.page !== 'translate') return;
    const scroll = document.getElementById('translate-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('translate-page');
    if (page) page.scrollTop = scroll;
  },

  async loadChannels(s) {
    if (TranslatePage.channels[s.guildId]) return;
    try {
      const list = await rest(s.botId, 'GET', `/guilds/${s.guildId}/channels`);
      TranslatePage.channels[s.guildId] = list.filter((c) => [0, 5, 15].includes(c.type)).sort((a, b) => a.position - b.position);
    } catch {
      TranslatePage.channels[s.guildId] = [];
    }
    TranslatePage.rerender();
  },

  render() {
    const page = TranslatePage;
    const desc = 'When someone writes in another language, the bot replies under their message with the language it was in and a translation. In every channel the bot can see, private ticket channels included.';
    const s = Community.scope();
    if (!s) return CA.shell('translate', 'translate-page', desc, [], Community.pickServer('translate'));
    const key = `${s.botId}:${s.guildId}`;
    if (page.key !== key && !page.loading) {
      page.data = null;
      page.load();
    }
    let content;
    if (page.error) content = [CA.error(page.error)];
    else if (!page.data || page.key !== key) content = [CA.loading()];
    else content = page.data.settings?.enabled ? page.on(s, page.data) : [page.off(s, page.data)];
    return CA.shell('translate', 'translate-page', desc, [], ...content);
  },

  // What a translation looks like in Discord.
  example(s) {
    const bot = App.bot(s.botId);
    return h(
      'div',
      { class: 'rr-preview ca-mini tr-example' },
      h('div', { class: 'rr-author' }, h('span', { class: 'tr-avatar' }), h('b', null, 'María'), h('span', { class: 'subtle' }, 'Today')),
      h('div', { class: 'rr-text' }, '¿Alguien puede ayudarme con un intercambio?'),
      h('div', { class: 'tr-reply-line' }, '↳ replying'),
      CA.author(bot),
      h('div', { class: 'rr-embed', style: { borderLeftColor: '#5b8def' } }, h('div', { class: 'rr-title tr-embed-author' }, '🌐 María · translated from Spanish'), h('div', { class: 'rr-text' }, 'Can someone help me with a trade?'), h('div', { class: 'tr-footer' }, 'Spanish → English')),
    );
  },

  off(s, d) {
    return CA.hero({
      badge: d.settings ? 'Paused' : 'Off in this server',
      title: `Understand everyone in ${s.name}`,
      text: "Members can chat in their own language: the bot replies under each message that isn't in English with what it says. It stays off until you turn it on.",
      points: [
        ['languages', 'Any language to English', 'Or translate into another language you pick'],
        ['ticket', 'Ticket channels too', 'Every channel the bot can see, minus any you leave out'],
        ['check', 'Skips English', "English chat is never sent anywhere, so it doesn't use up the translator"],
        ['command', '/translate', 'Members can reply in someone else’s language, too'],
      ],
      actions: [h('button', { class: 'btn primary', onclick: () => TranslatePage.save(s, { ...(d.settings || {}), guildId: s.guildId, guildName: s.name, enabled: true }, 'Auto-translate is on') }, icon('languages'), 'Turn on Auto-translate')],
      art: TranslatePage.example(s),
    });
  },

  on(s, d) {
    const page = TranslatePage;
    const st = d.settings;
    const draft = JSON.parse(JSON.stringify(st));
    if (!page.channels[s.guildId]) page.loadChannels(s);
    const parts = [];

    if (!d.contentIntent) parts.push(CA.warn('Turn on the Message Content Intent.', "Without it Discord doesn't send the bot what messages say, so nothing can be translated. In the Developer Portal, open your bot → Bot → Privileged Gateway Intents, turn on Message Content Intent and save. Then press Re-check on the bot's page.", h('div', { style: { marginTop: '8px' } }, h('button', { class: 'btn sm', onclick: () => openExternal(DEV_PORTAL) }, icon('external'), 'Open the Developer Portal'))));
    if (d.portalOutdated) parts.push(CA.warn('Update your mod portal.', "It runs this bot 24/7 but doesn't know Auto-translate yet, so nothing is translated. On GitHub, open your fork and press Sync fork, then wait for Render to finish deploying."));
    if (d.problem) parts.push(CA.warn('', d.problem));

    const targetName = d.targets[st.target] || 'English';
    parts.push(
      h(
        'div',
        { class: 'ca-stats' },
        CA.stat({ icon: 'check', label: 'Status', value: 'On', sub: d.runsOn === 'portal' ? 'Around the clock on your portal' : 'While this app is open', tone: 'lead' }),
        CA.stat({ icon: 'languages', label: 'Translates into', value: targetName, sub: 'Anything else gets a reply', small: true }),
        CA.stat({ icon: 'hash', label: 'Channels', value: st.ignoreChannels.length ? `All but ${st.ignoreChannels.length}` : 'All', sub: 'Ticket channels included', small: true }),
        CA.stat({ icon: 'key', label: 'Translator', value: d.deepl.hasKey ? 'DeepL' : 'Google', sub: d.deepl.hasKey ? 'With your free key' : 'Free, no key', small: true }),
      ),
    );

    // Settings
    const targetSel = selectEl(Object.entries(d.targets), st.target, (v) => (draft.target = v));
    const minInput = h('input', { class: 'input', type: 'number', min: 2, max: 100, value: st.minLength });
    minInput.addEventListener('input', () => (draft.minLength = Number(minInput.value)));
    const channelBox = h('div', { class: 'chip-picker' });
    const drawChannels = () => {
      const list = page.channels[s.guildId];
      if (!list) return channelBox.replaceChildren(h('span', { class: 'subtle' }, 'Loading channels…'));
      channelBox.replaceChildren(
        ...list.map((c) => {
          const out = draft.ignoreChannels.includes(c.id);
          return h('button', { type: 'button', class: `chip toggle ${out ? 'on' : ''}`, title: out ? 'Not translated here' : 'Translated here', onclick: () => { draft.ignoreChannels = out ? draft.ignoreChannels.filter((x) => x !== c.id) : [...draft.ignoreChannels, c.id]; draft.channelNames = { ...draft.channelNames, [c.id]: c.name }; drawChannels(); } }, out ? icon('eyeOff') : null, h('span', null, `#${c.name}`));
        }),
      );
    };
    drawChannels();
    const saveBtn = h('button', { class: 'btn primary' }, icon('check'), 'Save');
    saveBtn.addEventListener('click', withBusy(saveBtn, () => page.save(s, draft, 'Auto-translate saved')));
    parts.push(
      h(
        'section',
        { class: 'card' },
        h('div', { class: 'card-head' }, icon('settings'), h('h3', null, 'Settings')),
        h(
          'div',
          { class: 'stack' },
          h('div', { class: 'grid cols-2' }, field('Translate into', targetSel, 'Messages already in this language are left alone.'), field('Shortest message to translate', minInput, 'In letters. Shorter messages ("gg", "ok") are skipped.')),
          switchEl(st.showOriginal, (on) => (draft.showOriginal = on), 'Quote the original message under the translation'),
          field('Leave these channels out', channelBox, 'Picked channels aren’t translated. Every other channel the bot can see is, including new ticket channels.'),
          h('div', { class: 'row' }, h('div', { class: 'grow' }), saveBtn),
        ),
      ),
    );

    // The translator
    const keyRow = d.deepl.hasKey
      ? h('div', { class: 'row wrap' }, h('span', { class: 'badge ok' }, icon('check'), `DeepL key …${d.deepl.hint}`), h('span', { class: 'subtle grow' }, 'Translations use DeepL, and Google when this month’s DeepL characters run out.'), h('button', { class: 'btn sm', onclick: () => page.keyDialog() }, 'Replace'), h('button', { class: 'btn sm ghost', onclick: () => page.removeKey() }, 'Remove'))
      : h('div', { class: 'row wrap' }, h('span', { class: 'badge' }, 'Google · free'), h('span', { class: 'subtle grow' }, 'Works now with no setup, but it’s unofficial and can be slowed down on a busy server. A free DeepL key is better.'), h('button', { class: 'btn sm', onclick: () => page.keyDialog() }, icon('key'), 'Add a DeepL key'));
    parts.push(h('section', { class: 'card' }, h('div', { class: 'card-head' }, icon('key'), h('h3', null, 'Translator')), keyRow));

    // Try it
    const tryInput = h('textarea', { class: 'textarea', rows: 2, placeholder: 'Type something in any language, e.g. "¿Dónde está el código del intercambio?"' });
    const tryOut = h('div', { class: 'tr-try-out' });
    const tryBtn = h('button', { class: 'btn' }, icon('languages'), 'Translate');
    tryBtn.addEventListener('click', withBusy(tryBtn, async () => {
      const r = await api('translate:test', tryInput.value, st.target);
      // replaceChildren would show a null as text, so leave the note out unless there is one.
      tryOut.replaceChildren(
        ...[h('div', { class: 'tr-try-head' }, h('b', null, `From ${r.sourceName}`), h('span', { class: 'subtle' }, r.via === 'deepl' ? 'DeepL' : 'Google')),
        h('div', null, r.text),
        r.skipped ? h('p', { class: 'subtle', style: { marginTop: '6px' } }, `This looks like ${targetName} already, so the bot wouldn't reply to it.`) : null,
        ].filter(Boolean),
      );
    }));
    parts.push(h('section', { class: 'card' }, h('div', { class: 'card-head' }, icon('languages'), h('h3', null, 'Try it')), h('div', { class: 'stack' }, tryInput, h('div', { class: 'row' }, tryBtn), tryOut)));

    parts.push(
      CA.tools('More', [
        { icon: 'command', title: '/translate and Reply in their language', text: 'With slash commands on (Bots & setup), members can send a message in any language with /translate, or right-click a message → Apps → Reply in their language.', button: null },
        { icon: 'x', title: 'Turn off Auto-translate', text: 'The bot stops translating here. Your settings are kept.', button: h('button', { class: 'btn sm danger', onclick: () => page.turnOff(s) }, 'Turn off'), danger: true },
      ]),
    );
    return parts;
  },

  async save(s, input, message) {
    TranslatePage.data = await api('translate:save', s.botId, { ...input, guildId: s.guildId, guildName: s.name });
    TranslatePage.key = `${s.botId}:${s.guildId}`;
    toast(message);
    App.refreshStatus();
    TranslatePage.rerender();
  },

  async turnOff(s) {
    if (!(await confirmDialog({ title: 'Turn off Auto-translate?', message: `The bot stops translating messages in ${s.name}. Your settings are kept for when you turn it on again.`, confirmLabel: 'Turn off' }))) return;
    await TranslatePage.save(s, { ...TranslatePage.data.settings, enabled: false }, 'Auto-translate turned off');
  },

  keyDialog() {
    const input = h('input', { class: 'input mono', type: 'password', placeholder: 'DeepL API key (ends in :fx for free keys)', autocomplete: 'off', spellcheck: false });
    return openModal({
      title: 'Add a free DeepL key',
      wide: true,
      body: [
        h('p', null, 'Free, about 5 minutes. DeepL translates better than the free Google translator and won’t slow down on a busy server: 500,000 characters a month free.'),
        SocialPage.steps(
          ['Open DeepL’s API page and sign up for ', h('b', null, 'DeepL API Free'), '. It asks for a card to check you’re a real person, but the free plan is never charged.'],
          ['Open ', h('b', null, 'Account → API Keys'), ' and copy your key. Free keys end in ', h('b', null, ':fx'), '.'],
          'Paste it below. It’s checked first, then kept encrypted on this PC (and sent to your mod portal, encrypted, when Run 24/7 is on).',
        ),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', onclick: () => openExternal(DEEPL_SIGNUP) }, icon('external'), 'DeepL API sign-up'), h('button', { class: 'btn sm ghost', onclick: () => openExternal(DEEPL_KEYS) }, icon('external'), 'Your API keys')),
        field('API key', h('div', { class: 'input-wrap' }, icon('key'), input)),
      ],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Save key',
          kind: 'primary',
          icon: 'check',
          onClick: async () => {
            const usage = await api('translate:setKey', input.value);
            toast(usage.limit ? `DeepL key saved: ${fmtNum(usage.limit - usage.used)} of ${fmtNum(usage.limit)} characters left this month` : 'DeepL key saved');
            await TranslatePage.load();
          },
        },
      ],
    });
  },

  async removeKey() {
    if (!(await confirmDialog({ title: 'Remove the DeepL key?', message: 'Translations go back to Google’s free translator.', confirmLabel: 'Remove' }))) return;
    await api('translate:removeKey');
    toast('DeepL key removed');
    await TranslatePage.load();
  },
};

onEvent('translate:changed', () => {
  if (App.route.page === 'translate') TranslatePage.load();
});
