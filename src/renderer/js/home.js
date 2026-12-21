// Bots & setup: your bots at a glance (cards with their servers and 24/7 state), adding a bot or
// signing in as a moderator, the mod portal (set up, slash commands, Run 24/7) and the getting
// started guide. With no bots yet it is a short onboarding with one first step: connect a bot.

ICON_PATHS.book ??= '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>';
ICON_PATHS.terminal ??= '<path d="m4 17 6-6-6-6M12 19h8"/>';
ICON_PATHS.infinity ??= '<path d="M12 12c-2-2.67-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.33 6-4Zm0 0c2 2.67 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.33-6 4Z"/>';
ICON_PATHS.rocket ??= '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>';

const HomePage = {
  REPO: 'https://github.com/Pixelplayz2215/discord-server-builder',
  DEV_PORTAL: 'https://discord.com/developers/applications',
  botsEl: null, // the bot cards and their numbers, redrawn when servers or 24/7 change
  portalTab: 'setup', // the mod portal tab shown last

  render() {
    // The cards show each bot's servers; the app loads them at start, a bot added since needs them.
    for (const b of App.bots) {
      const v = App.view(b.id);
      if (!v.guilds && !v.loadingGuilds) BotPage.loadGuilds(b.id);
    }
    const first = !App.bots.length;
    const connect = HomePage.connectPanel(first);
    const mod = HomePage.modPanel();
    return first ? HomePage.welcome(connect, mod) : HomePage.workspace(connect, mod);
  },

  /* ---------- The two layouts ---------- */

  // You have bots: them first, then adding more, then the mod portal and the guide.
  workspace(connect, mod) {
    return h(
      'div',
      { class: 'home', id: 'home-page' },
      h(
        'div',
        { class: 'home-inner' },
        h(
          'header',
          { class: 'home-head' },
          h('div', { class: 'page-icon' }, icon('home')),
          h(
            'div',
            { class: 'grow' },
            h('h1', null, 'Bots & setup'),
            h('p', { class: 'muted' }, 'Your bots and moderator sign-ins, adding more, and the optional mod portal that lets your mods in and runs everything 24/7.'),
          ),
        ),
        HomePage.awaySlot(),
        HomePage.botsSlot(),
        h('div', { class: 'home-label' }, h('h2', null, 'Add more'), h('span', { class: 'subtle' }, 'Another bot of your own, or servers where you moderate')),
        h('div', { class: 'home-panels' }, connect, mod),
        h('div', { class: 'home-label' }, h('h2', null, 'Mod portal'), h('span', { class: 'badge' }, 'Optional')),
        HomePage.modAccessSection(),
        HomePage.startGuide({ fold: true }),
      ),
    );
  },

  // First run: a welcome and one obvious first step (the token), with help right under it.
  welcome(connect, mod) {
    const s = Theme.settings;
    return h(
      'div',
      { class: 'home', id: 'home-page' },
      h(
        'div',
        { class: 'home-inner home-first' },
        h(
          'header',
          { class: 'home-hello' },
          h('div', { class: 'home-logo' }, h('img', { src: Theme.logoSrc(), alt: '' })),
          h('span', { class: 'badge blue' }, icon('rocket'), 'Getting started'),
          h('h1', null, `Welcome to ${s.appName}`),
          h('p', { class: 'muted' }, 'Connect your Discord bot to manage your servers from one place: members and moderation, whole server layouts from templates, and community features like welcome cards, levels and tickets.'),
        ),
        h(
          'div',
          { class: 'home-onboard' },
          h('div', { class: 'home-col' }, connect, HomePage.startGuide({ fold: false })),
          h('div', { class: 'home-col' }, mod, HomePage.featureCard()),
        ),
        h(
          'details',
          { class: 'card home-fold' },
          h(
            'summary',
            null,
            h('span', { class: 'home-tile mid' }, icon('shield')),
            h('span', { class: 'grow home-fold-text' }, h('b', null, 'Own a server with moderators?'), h('small', { class: 'subtle' }, 'Set up a free mod portal so they can use this app without your token')),
            icon('chevronDown'),
          ),
          h('div', { class: 'home-fold-body' }, HomePage.modAccessSection()),
        ),
      ),
    );
  },

  // What the app does, a tile per Community feature in its own colour.
  featureCard() {
    return h(
      'section',
      { class: 'card home-features' },
      h('div', { class: 'card-head' }, icon('sparkle'), h('h3', null, 'What your bot can do')),
      h(
        'div',
        { class: 'home-feature-grid' },
        COMMUNITY_PAGES.map(([id, label, ic]) => {
          const el = h('div', { class: 'home-feature', title: Community.hint(id) }, h('span', { class: 'home-feature-icon' }, icon(ic)), h('span', { class: 'ellipsis' }, label));
          el.style.setProperty('--feature', `var(--f-${id})`);
          return el;
        }),
      ),
      h('p', { class: 'subtle home-small' }, 'Plus members, moderation, raid protection, channel and role editing, server layouts from templates, and backups.'),
    );
  },

  /* ---------- Adding a bot, signing in as a moderator ---------- */

  connectPanel(big) {
    const tokenInput = h('input', { class: 'input', type: 'password', id: 'token-input', placeholder: 'Paste your bot token…', autocomplete: 'off', spellcheck: 'false' });
    const eye = h('button', { class: 'icon-btn', title: 'Show / hide token', type: 'button' }, icon('eye'));
    eye.addEventListener('click', () => {
      tokenInput.type = tokenInput.type === 'password' ? 'text' : 'password';
      eye.replaceChildren(icon(tokenInput.type === 'password' ? 'eye' : 'eyeOff'));
    });
    const connectBtn = h('button', { class: `btn primary ${big ? 'lg' : ''}` }, icon('power'), 'Connect bot');
    const connect = withBusy(connectBtn, async () => {
      if (!tokenInput.value.trim()) {
        tokenInput.focus();
        return toast('Paste a bot token first.', 'error');
      }
      const bot = await api('bots:add', tokenInput.value);
      tokenInput.value = '';
      App.upsertBot(bot);
      App.presence[bot.id] = { state: 'offline' };
      if (bot.presence?.enabled) {
        App.presence[bot.id] = { state: 'connecting' };
        api('presence:set', bot.id, bot.presence).catch(toastError);
      }
      toast(`Connected ${displayName(bot)}`);
      App.go({ page: 'bot', botId: bot.id });
    });
    connectBtn.addEventListener('click', connect);
    tokenInput.addEventListener('keydown', (e) => e.key === 'Enter' && connect());

    return h(
      'section',
      { class: `card home-panel ${big ? 'big' : ''}` },
      h(
        'div',
        { class: 'home-panel-head' },
        h('span', { class: 'home-tile' }, icon(big ? 'rocket' : 'bot')),
        h(
          'div',
          { class: 'grow' },
          big ? h('div', { class: 'home-step-tag' }, 'Step 1') : null,
          h(big ? 'h2' : 'h3', null, big ? 'Connect your bot' : 'Add a bot'),
          h('p', { class: 'muted' }, big ? 'Paste its token from the Discord Developer Portal. That is all it takes.' : 'Paste another bot’s token to manage it here too.'),
        ),
      ),
      h(
        'div',
        { class: 'field' },
        h('label', { for: 'token-input' }, 'Bot token'),
        h('div', { class: 'home-input-row' }, h('div', { class: 'input-wrap' }, icon('key'), tokenInput, eye), connectBtn),
      ),
      h('div', { class: 'home-note' }, icon('lock'), h('span', null, 'Tokens are encrypted on this PC (Windows DPAPI) and are only ever sent to Discord.')),
    );
  },

  // Moderators sign in through the owner's mod portal instead of using a token.
  modPanel() {
    const portalInput = h('input', { class: 'input', id: 'portal-input', placeholder: 'https://your-mod-portal.onrender.com', autocomplete: 'off', spellcheck: 'false' });
    const lastPortal = App.bots.find((b) => b.type === 'mod')?.portalUrl;
    if (lastPortal) portalInput.value = lastPortal;
    else api('app:info').then((info) => !portalInput.value && (portalInput.value = info.modPortalUrl || ''), () => {});
    const modBtn = h('button', { class: 'btn discord' }, icon('logIn'), 'Sign in with Discord');
    const modSignIn = withBusy(modBtn, () => HomePage.signInAsMod(portalInput.value));
    modBtn.addEventListener('click', modSignIn);
    portalInput.addEventListener('keydown', (e) => e.key === 'Enter' && modSignIn());

    return h(
      'section',
      { class: 'card home-panel' },
      h(
        'div',
        { class: 'home-panel-head' },
        h('span', { class: 'home-tile mid' }, icon('shield')),
        h('div', { class: 'grow' }, h('h3', null, 'Sign in as a moderator'), h('p', { class: 'muted' }, 'No bot token needed: use your own Discord account, through your server owner’s mod portal.')),
      ),
      h(
        'div',
        { class: 'field' },
        h('label', { for: 'portal-input' }, 'Mod portal address'),
        h('div', { class: 'home-input-row' }, h('div', { class: 'input-wrap' }, icon('link'), portalInput), modBtn),
      ),
      h('div', { class: 'home-note' }, icon('info'), h('span', null, 'Paste the address your server owner gave you. You’ll see the servers where you have Kick, Ban or Timeout permission.')),
    );
  },

  focusToken() {
    const input = document.getElementById('token-input');
    if (!input) return;
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
  },

  /* ---------- Your bots ---------- */

  botsSlot() {
    HomePage.botsEl = h('div', { class: 'home-bots-slot' });
    HomePage.fillBots();
    return HomePage.botsEl;
  },

  // Called when a bot's servers arrive or its 24/7 state changes; only while Bots & setup is shown.
  refreshBots() {
    if (HomePage.botsEl && document.body.contains(HomePage.botsEl)) HomePage.fillBots();
  },

  fillBots() {
    const slot = HomePage.botsEl;
    if (!slot) return;
    const owners = App.bots.filter((b) => b.type !== 'mod');
    const mods = App.bots.length - owners.length;
    const loading = App.bots.some((b) => !App.view(b.id).guilds);
    // The same server through two bots counts once.
    const servers = new Map();
    for (const b of App.bots) for (const g of App.view(b.id).guilds || []) servers.set(g.id, g.approximate_member_count || 0);
    const members = [...servers.values()].reduce((a, n) => a + n, 0);
    const always = owners.filter((b) => b.always?.on).length;

    const stat = (value, label, ic, cls = '') =>
      h('div', { class: `stat home-stat ${cls}` }, h('div', { class: 'home-stat-icon' }, icon(ic)), h('div', { class: 'stat-value' }, value), h('div', { class: 'stat-label' }, label));
    const stats = h(
      'div',
      { class: 'home-stats' },
      stat(fmtNum(App.bots.length), mods ? `${owners.length} ${owners.length === 1 ? 'bot' : 'bots'} · ${mods} mod sign-in${mods === 1 ? '' : 's'}` : App.bots.length === 1 ? 'bot connected' : 'bots connected', 'bot'),
      stat(loading && !servers.size ? '…' : fmtNum(servers.size), servers.size === 1 ? 'server' : 'servers', 'server'),
      stat(loading && !servers.size ? '…' : fmtNum(members), 'members reached', 'users'),
      owners.length ? stat(`${always}/${owners.length}`, owners.length === 1 ? 'running 24/7' : 'bots running 24/7', 'infinity', always ? 'on' : '') : null,
    );

    slot.replaceChildren(
      stats,
      h('div', { class: 'home-label' }, h('h2', null, 'Your bots'), h('span', { class: 'subtle' }, 'Open a server, or a bot’s own settings'), h('button', { class: 'btn sm ghost', onclick: () => HomePage.focusToken() }, icon('plus'), 'Add a bot')),
      h('div', { class: 'home-bots' }, App.bots.map((b) => HomePage.botCard(b))),
    );
  },

  botCard(bot) {
    const mod = bot.type === 'mod';
    const v = App.view(bot.id);
    const guilds = v.guilds;
    const members = guilds ? guilds.reduce((sum, g) => sum + (g.approximate_member_count || 0), 0) : null;
    const cur = App.current;
    // Open: the server you were on with this bot, else its first.
    const target = (cur?.botId === bot.id && guilds?.find((g) => g.id === cur.guildId)) || guilds?.[0] || null;
    const always = !mod && bot.always?.on;

    const fact = (value, label, cls = '') => h('div', { class: `home-fact ${cls}` }, h('span', { class: 'num ellipsis' }, value), h('small', null, label));
    const portalBot = bot.portalBot;
    const shown = 6;

    return h(
      'article',
      { class: `card home-bot ${mod ? 'mod' : ''}` },
      h(
        'div',
        { class: 'home-bot-top' },
        h(
          'button',
          { class: 'home-avatar', title: mod ? 'Your mod account' : 'Bot settings', onclick: () => App.openBot(bot.id) },
          h('img', { class: 'avatar', src: userAvatar(bot, 128), width: 48, height: 48, alt: '' }),
          h('span', { class: `status-dot ${App.presenceClass(bot.id)}`, 'data-presence': bot.id }),
        ),
        h('div', { class: 'grow home-bot-who' }, h('b', { class: 'ellipsis' }, displayName(bot)), h('span', { class: 'subtle ellipsis', 'data-presence-text': bot.id }, App.presenceLabel(bot.id))),
        h('span', { class: `badge ${mod ? 'peri' : ''}` }, icon(mod ? 'shield' : 'bot'), mod ? 'Moderator' : 'Bot'),
      ),
      h(
        'div',
        { class: 'home-facts' },
        fact(guilds ? fmtNum(guilds.length) : '…', guilds?.length === 1 ? 'server' : 'servers'),
        fact(members != null ? fmtNum(members) : '…', 'members'),
        mod
          ? fact(portalBot ? displayName(portalBot) : '—', 'via bot', 'text')
          : fact(always ? 'On' : 'Off', '24/7', always ? 'on' : 'off'),
      ),
      h(
        'div',
        { class: 'home-guilds' },
        !guilds
          ? [1, 2, 3].map(() => h('span', { class: 'skeleton home-guild-skel' }))
          : guilds.length
            ? [
                guilds.slice(0, shown).map((g) => h('button', { class: 'home-guild', title: g.name, onclick: () => App.openServer(bot.id, g.id) }, guildIcon(g, 30))),
                guilds.length > shown ? h('button', { class: 'home-guild more', title: 'All servers', onclick: () => App.openBot(bot.id) }, `+${guilds.length - shown}`) : null,
              ]
            : h('span', { class: 'subtle home-small ellipsis' }, v.guildsError || (mod ? 'No servers where you moderate yet.' : 'Not in any servers yet.')),
      ),
      h(
        'div',
        { class: 'home-bot-actions' },
        target
          ? h('button', { class: 'btn sm home-open', title: `Open ${target.name}`, onclick: () => App.openServer(bot.id, target.id) }, icon('arrowRight'), h('span', { class: 'ellipsis' }, `Open ${target.name}`))
          : !mod && guilds
            ? h('button', { class: 'btn sm home-open', onclick: () => openExternal(inviteUrl(bot, '8')) }, icon('userPlus'), h('span', { class: 'ellipsis' }, 'Invite to a server'))
            : h('span', { class: 'grow' }),
        h('button', { class: 'btn sm ghost', onclick: () => App.openBot(bot.id) }, icon(mod ? 'shield' : 'settings'), mod ? 'Account' : 'Settings'),
      ),
    );
  },

  /* ---------- Guides ---------- */

  // A numbered checklist: [title, text, action?] per step.
  steps(list) {
    return h(
      'ol',
      { class: 'home-steps' },
      list.map(([title, text, action], i) =>
        h(
          'li',
          { class: 'home-step' },
          h('span', { class: 'home-step-num' }, String(i + 1)),
          h('div', { class: 'home-step-body' }, h('b', null, title), text ? h('p', null, text) : null, action ? h('div', { class: 'home-step-action' }, action) : null),
        ),
      ),
    );
  },

  devPortalBtn() {
    return h('button', { class: 'btn sm', onclick: () => openExternal(HomePage.DEV_PORTAL) }, icon('external'), 'Developer Portal');
  },

  // fold: a closed disclosure (you have bots already), else an open card under the token box.
  startGuide({ fold }) {
    const list = HomePage.steps([
      ['Create a bot application', 'Open the Discord Developer Portal, click New Application, then open the Bot tab.', HomePage.devPortalBtn()],
      ['Copy the token', 'On the Bot tab press Reset Token, copy it and paste it above. Treat it like a password.'],
      ['Turn on Server Members Intent', 'Still on the Bot tab, enable "Server Members Intent" so the Members page can list everyone.'],
      ['Invite it and build', 'Open the bot’s page, press "Invite to a server" (Administrator recommended), then pick the server and start building.'],
    ]);
    if (!fold) {
      return h('section', { class: 'card home-guide' }, h('div', { class: 'card-head' }, icon('book'), h('h3', null, 'No token yet? Four steps'), h('span', { class: 'subtle home-small' }, 'About 2 minutes')), list);
    }
    return h(
      'details',
      { class: 'card home-fold' },
      h(
        'summary',
        null,
        h('span', { class: 'home-tile' }, icon('book')),
        h('span', { class: 'grow home-fold-text' }, h('b', null, 'Getting started guide'), h('small', { class: 'subtle' }, 'Make a bot, copy its token, turn on Server Members Intent and invite it')),
        icon('chevronDown'),
      ),
      h('div', { class: 'home-fold-body' }, list),
    );
  },

  // Owner guide for letting mods and admins in through a mod portal (mirrors docs/MOD-PORTAL.md),
  // its slash commands and Run 24/7, as three tabs with a status pill each.
  modAccessSection() {
    const REPO = HomePage.REPO;
    let saved = '';
    try {
      saved = localStorage.getItem('ownerPortalUrl') || '';
    } catch {
      // storage unavailable; start empty
    }
    // Not saved on this PC (a new install): the portal a bot already runs 24/7 on.
    if (!saved) saved = App.bots.find((b) => b.type !== 'mod' && b.always?.portalUrl)?.always.portalUrl || '';
    const portalInput = h('input', { class: 'input', placeholder: 'https://your-mod-portal.onrender.com', value: saved, autocomplete: 'off', spellcheck: 'false' });
    const redirectCode = h('code', { class: 'mono ellipsis' });
    const redirectBox = h('div', { class: 'home-redirect hidden' }, h('span', { class: 'subtle home-small' }, 'Redirect'), redirectCode, h('button', { class: 'btn sm', onclick: () => copyText(redirectCode.textContent, 'Redirect copied') }, icon('copy'), 'Copy'));
    const status = h('div', { class: 'home-status' });
    const errs = { slash: false, always: false };

    const origin = () => {
      try {
        const url = new URL(portalInput.value.trim());
        return /^https?:$/.test(url.protocol) ? url.origin : null;
      } catch {
        return null;
      }
    };
    const update = () => {
      const o = origin();
      redirectBox.classList.toggle('hidden', !o);
      redirectCode.textContent = o ? `${o}/auth/callback` : '';
      HomePage.line(status, '');
      try {
        localStorage.setItem('ownerPortalUrl', portalInput.value.trim());
      } catch {
        // remembering the address is only a convenience
      }
      refreshPills();
    };

    const checkBtn = h('button', { class: 'btn sm' }, icon('check'), 'Check portal');
    checkBtn.addEventListener(
      'click',
      withBusy(checkBtn, async () => {
        if (!origin()) return toast('Paste your portal address first.', 'error');
        HomePage.line(status, 'Checking… (a sleeping portal can take up to a minute)');
        try {
          await api('mod:checkPortal', portalInput.value);
          HomePage.line(status, '✓ Your portal is running. If sign-in still fails, check the redirect above is saved in the Developer Portal.');
        } catch (err) {
          HomePage.line(status, `✗ ${err.message}`);
        }
      }),
    );
    const copyAddress = () => (origin() ? copyText(origin(), 'Portal address copied') : toast('Paste your portal address first.', 'error'));

    // Slash commands: the chosen bot's interactions go to the portal, which answers the mod commands and /poll.
    const ownerBots = App.bots.filter((b) => b.type !== 'mod');
    const slashStatus = h('div', { class: 'home-status' });
    let lastStatus = null;
    const showStatus = () => {
      const s = lastStatus;
      refreshPills();
      if (!s) return;
      const here = origin() && s.endpoint === `${origin()}/interactions`;
      let text;
      if (here && s.registered === s.total && s.outdated) text = `On, but ${s.outdated} of the commands ${s.outdated === 1 ? 'has' : 'have'} new options. Press Turn on again to update ${s.outdated === 1 ? 'it' : 'them'}.`;
      else if (here && s.registered === s.total) text = `✓ On. Your portal answers all ${s.total} commands.`;
      else if (here) text = `On, but ${s.total - s.registered} of the commands are missing. Press Turn on again to add them.`;
      else if (s.endpoint) text = `Off. This bot's commands go to ${s.endpoint}.`;
      else text = s.registered ? 'Off, but the mod commands are still listed in Discord. Press Turn off to remove them.' : 'Off.';
      if (s.others.length) text += ` This bot also has other commands (/${s.others.join(', /')}), which only work while this is off.`;
      HomePage.line(slashStatus, text);
    };
    const botSelect = ownerBots.length
      ? selectEl(ownerBots.map((b) => [b.id, displayName(b)]), ownerBots[0].id, () => {
          loadStatus();
          loadAlways();
        })
      : null;
    const loadStatus = async () => {
      lastStatus = null;
      errs.slash = false;
      HomePage.line(slashStatus, 'Checking…');
      refreshPills();
      try {
        lastStatus = await api('commands:status', botSelect.value);
        showStatus();
      } catch (err) {
        errs.slash = true;
        refreshPills();
        HomePage.line(slashStatus, `✗ ${err.message}`);
      }
    };

    const enableBtn = h('button', { class: 'btn sm primary' }, icon('power'), 'Turn on');
    enableBtn.addEventListener(
      'click',
      withBusy(enableBtn, async () => {
        if (!origin()) return toast('Paste your portal address in step 4 first.', 'error');
        const others = lastStatus?.others || [];
        const replaced = lastStatus?.endpoint && lastStatus.endpoint !== `${origin()}/interactions` ? lastStatus.endpoint : null;
        const ok = await confirmDialog({
          title: 'Turn on slash commands?',
          message: h(
            'div',
            { class: 'stack', style: { gap: '10px' } },
            h('p', null, `Discord will send all of ${displayName(ownerBots.find((b) => b.id === botSelect.value))}'s slash commands to ${origin()}, and the mod commands will appear in your servers.`),
            replaced ? h('div', { class: 'callout warn' }, icon('alert'), h('div', null, h('b', null, 'This replaces its current Interactions Endpoint URL: '), replaced)) : null,
            others.length ? h('div', { class: 'callout warn' }, icon('alert'), h('div', null, h('b', null, 'Its other commands will stop working: '), `/${others.join(', /')}. They work again when you turn this off.`)) : null,
          ),
          confirmLabel: 'Turn on',
        });
        if (!ok) return;
        HomePage.line(slashStatus, 'Turning on… (a sleeping portal can take up to a minute)');
        try {
          lastStatus = await api('commands:enable', botSelect.value, origin());
          errs.slash = false;
          showStatus();
          toast('Slash commands are on');
        } catch (err) {
          HomePage.line(slashStatus, `✗ ${err.message}`);
        }
      }),
    );
    const disableBtn = h('button', { class: 'btn sm ghost' }, 'Turn off');
    disableBtn.addEventListener(
      'click',
      withBusy(disableBtn, async () => {
        lastStatus = await api('commands:disable', botSelect.value, origin() || '');
        errs.slash = false;
        showStatus();
        toast('Slash commands are off');
      }),
    );

    // 24/7: the portal runs the community features around the clock, even with this PC off.
    const alwaysInfo = h('div', { class: 'home-status' });
    const alwaysServers = h('div', { class: 'home-247' });
    let alwaysState = null;
    const alwaysOnBtn = h('button', { class: 'btn sm primary' }, icon('power'), 'Turn on 24/7');
    const alwaysOffBtn = h('button', { class: 'btn sm ghost' }, 'Turn off');
    const alwaysCheckBtn = h('button', { class: 'btn sm ghost' }, icon('refresh'), 'Check');
    const showAlways = () => {
      const s = alwaysState;
      alwaysServers.replaceChildren();
      refreshPills();
      // Buttons set their own display, so the hidden attribute alone wouldn't hide them.
      alwaysOnBtn.style.display = s?.on ? 'none' : '';
      alwaysOffBtn.style.display = alwaysCheckBtn.style.display = s?.on ? '' : 'none';
      if (!s) return;
      if (!s.on) {
        HomePage.line(alwaysInfo, 'Off. Welcome cards, auto roles and the rest run while this app is open or in the tray.');
        return;
      }
      const gw = s.portal?.gateway;
      const running = s.servers.filter((srv) => srv.on).length;
      let text;
      if (s.error) text = `✗ ${s.error}`;
      else if (gw?.state === 'online') text = `✓ On. Your portal runs ${running} ${running === 1 ? 'server' : 'servers'} around the clock, even with this PC off.`;
      else if (s.portal && !s.portal.running) text = 'On, but none of your servers have anything for the portal to run yet.';
      else text = `On. Your portal is connecting the bot${gw?.detail ? `: ${gw.detail}` : '…'}`;
      if (s.checkedAt) text += ` Checked ${fmtRelative(s.checkedAt)}.`;
      HomePage.line(alwaysInfo, text);
      if (s.portal && !s.portal.cards) alwaysServers.append(h('div', { class: 'callout warn' }, icon('alert'), h('div', null, "Your portal can't draw welcome cards, so welcomes go without them. On Render, choose Manual Deploy → Clear build cache & deploy.")));
      for (const srv of s.servers) {
        const problems = [srv.saveProblem && `Couldn't save its settings: ${srv.saveProblem}`, srv.problem, ...srv.problems].filter(Boolean);
        alwaysServers.append(
          h(
            'div',
            { class: 'home-247-row' },
            h('span', { class: `badge ${problems.length ? 'coral' : srv.on ? 'ok' : ''}` }, problems.length ? 'Check' : srv.on ? '24/7' : 'Off'),
            h('b', { class: 'ellipsis', title: srv.name }, srv.name),
            h('span', { class: 'subtle' }, problems.length ? problems.join(' ') : srv.on ? `Settings saved ${srv.savedAt ? fmtRelative(srv.savedAt) : ''}` : 'Nothing to run here'),
          ),
        );
      }
    };
    // pull: ask the portal now (the app also does every minute and says so with always:changed).
    const loadAlways = async ({ pull = true } = {}) => {
      errs.always = false;
      if (pull) {
        alwaysState = null;
        showAlways();
        HomePage.line(alwaysInfo, 'Checking…');
      }
      try {
        alwaysState = await api('always:status', botSelect.value, { pull });
        showAlways();
      } catch (err) {
        errs.always = true;
        refreshPills();
        HomePage.line(alwaysInfo, `✗ ${err.message}`);
      }
    };
    HomePage.onAlwaysChanged = ({ botId }) => {
      if (botSelect && botId === botSelect.value && document.body.contains(alwaysInfo)) loadAlways({ pull: false });
    };
    alwaysOnBtn.addEventListener(
      'click',
      withBusy(alwaysOnBtn, async () => {
        const bot = ownerBots.find((b) => b.id === botSelect.value);
        const ok = await confirmDialog({
          title: 'Run 24/7 on your mod portal?',
          message: h(
            'div',
            { class: 'stack', style: { gap: '10px' } },
            h('p', null, `Your portal will run welcome & goodbye cards, auto roles, reaction roles, polls, server logs, server stats, scheduled announcements and YouTube alerts for ${displayName(bot)}, even when this PC is off. This app stops running them while 24/7 is on.`),
            h('p', null, 'Each server gets a private #bot-settings channel where the settings are kept for the portal, encrypted with your bot token. Only the bot can see it, and server admins can see it exists. Please leave it there.'),
            h('div', { class: 'callout' }, icon('alert'), h('div', null, h('b', null, 'Render free plan: '), "while 24/7 is on, the portal keeps itself awake. That uses Render's 750 free hours a month, enough for one service all month. Other free services on the same Render account share those hours. Your other bots can share this one portal: on Render, add each one's token as DISCORD_BOT_TOKEN_2, DISCORD_BOT_TOKEN_3 and so on, then turn on its slash commands and 24/7 here.")),
            h('p', { class: 'subtle' }, 'Twitch, TikTok and Instagram alerts and automatic backups still need this app running.'),
          ),
          confirmLabel: 'Turn on 24/7',
        });
        if (!ok) return;
        HomePage.line(alwaysInfo, 'Turning on… (saving each server\'s settings; a sleeping portal can take up to a minute)');
        try {
          alwaysState = await api('always:enable', botSelect.value);
          noteAlwaysOn(true);
          showAlways();
          toast('24/7 is on');
        } catch (err) {
          HomePage.line(alwaysInfo, `✗ ${err.message}`);
        }
      }),
    );
    alwaysOffBtn.addEventListener(
      'click',
      withBusy(alwaysOffBtn, async () => {
        HomePage.line(alwaysInfo, 'Turning off…');
        try {
          alwaysState = await api('always:disable', botSelect.value);
          noteAlwaysOn(false);
          showAlways();
          toast('24/7 is off. This app runs your community features again.');
        } catch (err) {
          HomePage.line(alwaysInfo, `✗ ${err.message}`);
        }
      }),
    );
    alwaysCheckBtn.addEventListener('click', withBusy(alwaysCheckBtn, () => loadAlways()));
    // The Community pages, the sidebar and the bot cards say where the features run.
    const noteAlwaysOn = (on) => {
      const bot = App.bots.find((b) => b.id === botSelect.value);
      if (bot) bot.always = { ...bot.always, on };
      HomePage.refreshBots();
      App.renderSidebar();
    };

    /* The tabs and their status pills */
    const tabs = [
      ['setup', 'Set up the portal', 'server', 'Portal'],
      ['slash', 'Slash commands', 'terminal', 'Slash commands'],
      ['always', 'Run 24/7', 'infinity', '24/7'],
    ];
    if (!tabs.some(([id]) => id === HomePage.portalTab)) HomePage.portalTab = 'setup';
    const panes = {};
    const tabBtns = {};
    const pills = {};
    const show = (id) => {
      HomePage.portalTab = id;
      for (const [t] of tabs) {
        panes[t].hidden = t !== id;
        tabBtns[t].classList.toggle('active', t === id);
        tabBtns[t].setAttribute('aria-selected', String(t === id));
        pills[t].classList.toggle('active', t === id);
      }
    };
    for (const [id, label, ic, pillLabel] of tabs) {
      tabBtns[id] = h('button', { class: 'seg-btn', role: 'tab', type: 'button', onclick: () => show(id) }, icon(ic), label);
      pills[id] = h('button', { class: 'home-pill', type: 'button', onclick: () => show(id) }, h('span', { class: 'home-pill-dot' }), h('span', { class: 'home-pill-label' }, pillLabel), h('b', { class: 'ellipsis' }, '…'));
    }
    const setPill = (id, state, text) => {
      pills[id].dataset.state = state;
      pills[id].querySelector('b').textContent = text;
    };
    function refreshPills() {
      if (!pills.setup) return; // still being built
      const o = origin();
      setPill('setup', o ? 'on' : 'off', o ? new URL(o).host : 'Not set');
      if (!botSelect) {
        setPill('slash', 'off', 'Needs a bot');
        setPill('always', 'off', 'Needs a bot');
        return;
      }
      const s = lastStatus;
      if (errs.slash) setPill('slash', 'warn', 'Couldn’t check');
      else if (!s) setPill('slash', 'wait', 'Checking…');
      else {
        const here = o && s.endpoint === `${o}/interactions`;
        if (here && s.registered === s.total) setPill('slash', 'on', 'On');
        else if (here) setPill('slash', 'warn', 'Partly on');
        else setPill('slash', 'off', 'Off');
      }
      const a = alwaysState;
      if (errs.always) setPill('always', 'warn', 'Couldn’t check');
      else if (!a) setPill('always', 'wait', 'Checking…');
      else if (a.on && (a.error || a.servers.some((srv) => srv.saveProblem || srv.problem || srv.problems.length))) setPill('always', 'warn', 'On · check');
      else setPill('always', a.on ? 'on' : 'off', a.on ? 'On' : 'Off');
    }

    const needBot = h('div', { class: 'callout' }, icon('info'), h('div', null, 'Connect your bot with its token above first.'));

    panes.setup = h(
      'div',
      { class: 'home-pane', role: 'tabpanel' },
      h('p', { class: 'muted' }, 'Let your moderators use this app by signing in with Discord, without ever seeing your bot token. You run a small free "mod portal" that keeps the token. Anyone with Kick, Ban or Timeout permission in your servers gets moderation tools only. You do this once; your mods don\'t set anything up.'),
      HomePage.steps([
        ['Get your sign-in keys', 'In the Developer Portal, open your bot\'s application → OAuth2. Copy the Client ID, then press Reset Secret and copy the Client Secret. Keep the secret private, like the token.', HomePage.devPortalBtn()],
        ['Copy the code to your GitHub', 'Open this project on GitHub and press Fork → Create fork, so you have your own copy to deploy. Skip this if you own the original repository.', h('button', { class: 'btn sm', onclick: () => openExternal(REPO) }, icon('github'), 'Open on GitHub')],
        ['Deploy the portal on Render', 'Sign up at Render with GitHub, then New → Blueprint → pick your copy. Paste your bot token, Client ID and Client Secret, and deploy. Copy the address it gives you (…onrender.com).', h('button', { class: 'btn sm', onclick: () => openExternal('https://dashboard.render.com/blueprints') }, icon('external'), 'Open Render')],
        [
          'Allow the sign-in redirect',
          'Paste your portal address. Then add the redirect below under OAuth2 → Redirects in the Developer Portal and press Save Changes.',
          h('div', { class: 'stack home-portal-form' }, h('div', { class: 'home-input-row' }, h('div', { class: 'input-wrap' }, icon('link'), portalInput), checkBtn), redirectBox, status),
        ],
        [
          'Share it with your mods',
          'Mods download the app, choose "Sign in with Discord" on Bots & setup and paste your portal address. They\'ll see the servers where they can kick, ban or time out members — nothing else.',
          h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', onclick: copyAddress }, icon('copy'), 'Copy portal address'), h('button', { class: 'btn sm ghost', onclick: () => openExternal(`${REPO}/blob/main/docs/MOD-PORTAL.md`) }, icon('external'), 'Full guide')),
        ],
      ]),
    );
    panes.slash = h(
      'div',
      { class: 'home-pane', role: 'tabpanel' },
      h(
        'p',
        { class: 'muted' },
        'Mods can also moderate right in Discord with /warn, /timeout, /kick, /ban, /unban, /cases, /purge, /lock, /unlock and /slowmode. Your portal answers them with the same permission rules, and records warnings and actions in a private #mod-cases channel. Staff get /announce (an announcement card), /giveaway and /reactionroles; giveaways and reaction roles made this way need Run 24/7 and show up on their pages here. Everyone also gets /poll, which posts a poll with coloured bars (shown on the Polls page).',
      ),
      botSelect ? h('div', { class: 'home-control' }, h('div', { class: 'row wrap' }, enableBtn, disableBtn), slashStatus) : needBot.cloneNode(true),
      h('div', { class: 'home-note' }, icon('clock'), h('span', null, 'On Render\'s free plan, the first command after 15 quiet minutes can fail while the portal wakes up. Turning on 24/7 keeps it awake, or a free uptime monitor can open your portal\'s /health page every 10 minutes.')),
    );
    panes.always = h(
      'div',
      { class: 'home-pane', role: 'tabpanel' },
      h('p', { class: 'muted' }, 'Keep welcome cards, auto roles, reaction roles, polls, server logs, server stats, scheduled announcements and YouTube alerts going when this PC is off. Your portal runs them around the clock with the settings you make here. Turn on slash commands first; it uses the same portal.'),
      botSelect ? h('div', { class: 'home-control' }, h('div', { class: 'row wrap' }, alwaysOnBtn, alwaysOffBtn, alwaysCheckBtn), alwaysInfo, alwaysServers) : needBot.cloneNode(true),
    );

    // Which bot the slash commands and 24/7 are for: a picker with several, a chip with one.
    const forBot = !botSelect
      ? null
      : ownerBots.length > 1
        ? h('label', { class: 'home-for' }, h('span', { class: 'subtle' }, 'For'), botSelect)
        : h('span', { class: 'home-for chip' }, h('img', { class: 'avatar', src: userAvatar(ownerBots[0], 64), width: 16, height: 16, alt: '' }), h('span', null, displayName(ownerBots[0])));

    const section = h(
      'section',
      { class: 'card home-portal' },
      h('div', { class: 'home-pills' }, tabs.map(([id]) => pills[id])),
      h('div', { class: 'home-portal-bar' }, h('div', { class: 'seg home-tabs', role: 'tablist' }, tabs.map(([id]) => tabBtns[id])), forBot),
      tabs.map(([id]) => panes[id]),
    );

    portalInput.addEventListener('input', update);
    portalInput.addEventListener('input', showStatus);
    update();
    show(HomePage.portalTab);
    if (botSelect) {
      loadStatus();
      loadAlways();
    }
    return section;
  },

  // A status line: ✓ lines in green, ✗ lines in the alert colour.
  line(el, text) {
    el.textContent = text;
    el.hidden = !text;
    el.classList.toggle('ok', text.startsWith('✓'));
    el.classList.toggle('err', text.startsWith('✗'));
  },

  async signInAsMod(portalUrl) {
    if (!portalUrl.trim()) {
      document.getElementById('portal-input')?.focus();
      return toast('Paste the mod portal address first.', 'error');
    }
    let cancelled = false;
    const waiting = openModal({
      title: 'Finish signing in',
      dismissable: false,
      body: [
        h('div', { class: 'home-wait' }, h('span', { class: 'home-tile mid' }, icon('logIn')), h('p', null, 'Your browser is opening Discord. Approve the sign-in there, then come back — this window updates by itself.')),
        h('div', { class: 'progress indeterminate' }, h('div')),
      ],
      actions: [{ label: 'Cancel', kind: 'ghost', onClick: () => { cancelled = true; api('mod:cancelSignIn').catch(() => {}); } }],
    });
    const modal = document.querySelector('#modal-root .modal-backdrop:last-child .modal');
    try {
      const account = await api('mod:signIn', portalUrl);
      App.upsertBot(account);
      toast(`Signed in as ${displayName(account)}`);
      App.go({ page: 'bot', botId: account.id });
    } catch (err) {
      if (!cancelled) toastError(err);
    } finally {
      modal?.closeModal?.();
      await waiting;
    }
  },

  /* ---------- While the app was closed (24/7) ---------- */
  awayDismissed: new Set(), // `${botId}:${from}` of the cards closed with Got it
  awayEl: null,

  // Where the cards go, filled in once the app has heard from each 24/7 bot's portal.
  awaySlot() {
    HomePage.awayEl = h('div', { class: 'home-away-slot' });
    HomePage.fillAway();
    return HomePage.awayEl;
  },

  async fillAway() {
    const slot = HomePage.awayEl;
    if (!slot) return;
    const bots = App.bots.filter((b) => b.type !== 'mod' && b.always?.on);
    const reports = await Promise.all(bots.map((b) => api('always:status', b.id, { pull: false }).catch(() => null)));
    const cards = bots.map((bot, i) => reports[i] && HomePage.awayCard(bot, reports[i])).filter(Boolean);
    const key = JSON.stringify(cards.map((c) => c.textContent));
    if (slot.dataset.key === key) return; // unchanged: don't redraw
    slot.dataset.key = key;
    slot.replaceChildren(...cards);
  },

  // What a bot's mod portal did while the app was closed, until dismissed, or null when there's
  // nothing worth saying (a quick restart).
  awayCard(bot, s) {
    const away = s.away;
    const dismissKey = `${bot.id}:${away?.from}`;
    if (!s.on || !away || HomePage.awayDismissed.has(dismissKey)) return null;
    const servers = s.servers.filter((srv) => srv.on && srv.away).map((srv) => ({ name: srv.name, parts: HomePage.awayParts(srv.away) }));
    const secs = (away.to - away.from) / 1000;
    const busy = servers.some((srv) => srv.parts.length);
    if (!servers.length || (!busy && secs < 30 * 60)) return null;

    const at = (t) => {
      const sameDay = new Date(away.from).toDateString() === new Date(away.to).toDateString();
      return new Date(t).toLocaleString([], sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    };
    const lines = [];
    if (s.portal?.gateway?.state === 'online') {
      lines.push(s.portal.startedAt > away.from ? `Your mod portal kept ${displayName(bot)} online (it restarted at ${at(s.portal.startedAt)}).` : `Your mod portal kept ${displayName(bot)} online the whole time.`);
    }
    if (!busy) {
      const where = servers.length > 3 ? `any of your ${servers.length} servers` : HomePage.joinWords(servers.map((srv) => srv.name), 'or');
      lines.push(`Nothing needed doing in ${where}: no welcomes, goodbyes, auto roles, reaction roles, votes, announcements, giveaways, YouTube posts or log entries.`);
    } else {
      for (const srv of servers) lines.push([h('b', null, srv.name), `: ${srv.parts.length ? HomePage.joinWords(srv.parts) : 'nothing needed doing'}.`]);
    }

    const gotIt = h('button', { class: 'btn sm' }, icon('check'), 'Got it');
    const card = h(
      'div',
      { class: 'card home-away' },
      h('span', { class: 'home-tile' }, icon('clock')),
      h(
        'div',
        { class: 'grow home-away-body' },
        h('div', { class: 'home-away-head' }, h('h3', null, 'While the app was closed'), h('span', { class: 'subtle' }, `${HomePage.awaySpan(secs)} · ${at(away.from)} to ${at(away.to)}`)),
        lines.map((line) => h('p', null, line)),
      ),
      gotIt,
    );
    gotIt.addEventListener('click', () => {
      HomePage.awayDismissed.add(dismissKey);
      card.remove();
    });
    return card;
  },

  // What the portal did for one server, as "2 welcomes", "1 vote"… (nothing: an empty list).
  awayParts(counts) {
    const words = [
      ['welcome', 'welcome', 'welcomes'],
      ['goodbye', 'goodbye', 'goodbyes'],
      ['autoroles', 'member given auto roles', 'members given auto roles'],
      ['reactionRoles', 'reaction role', 'reaction roles'],
      ['votes', 'vote', 'votes'],
      ['announcements', 'announcement', 'announcements'],
      ['giveaways', 'giveaway drawn', 'giveaways drawn'],
      ['youtube', 'YouTube post', 'YouTube posts'],
      ['logs', 'log entry', 'log entries'],
      ['levels', 'level up', 'level ups'],
      ['translations', 'translation', 'translations'],
    ];
    return words.filter(([key]) => counts[key] > 0).map(([key, one, many]) => `${fmtNum(counts[key])} ${counts[key] === 1 ? one : many}`);
  },

  // "10 hours", "3 days"…
  awaySpan(secs) {
    const [unit, size] = RELATIVE_STEPS.find(([, step]) => secs >= step && step >= 60) || ['minute', 60];
    const n = Math.max(1, Math.round(secs / size));
    return `${n} ${unit}${n === 1 ? '' : 's'}`;
  },

  // "a, b and c"
  joinWords(list, word = 'and') {
    return list.length > 1 ? `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}` : list[0] || '';
  },
};

onEvent('always:changed', (e) => {
  HomePage.onAlwaysChanged?.(e);
  if (HomePage.awayEl && document.body.contains(HomePage.awayEl)) HomePage.fillAway();
  HomePage.refreshBots();
});
