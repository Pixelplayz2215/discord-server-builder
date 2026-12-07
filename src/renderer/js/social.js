// Social alerts page: this server's alerts, which post in a channel when a YouTube channel uploads, a
// Twitch channel goes live, a TikTok account posts a video, your Instagram account posts, or a GitHub
// account or repo publishes a release or a new repo; and the accounts the app checks them with (a
// YouTube API key, a Twitch login, Instagram accounts), which every server's alerts share. The checks
// run in the main process while the app is open or in the tray. Uses FeatureKit from announce.js.

const PLATFORMS = {
  youtube: { name: 'YouTube', icon: 'youtube', badge: 'coral', placeholder: 'https://www.youtube.com/@channel', when: 'post a video or start a stream', pick: 'A video or stream' },
  twitch: { name: 'Twitch', icon: 'twitch', badge: 'peri', placeholder: 'twitch.tv/name, or just the name', when: 'go live', pick: 'Goes live' },
  tiktok: { name: 'TikTok', icon: 'tiktok', badge: 'teal', placeholder: 'tiktok.com/@name, or just @name', when: 'post a video', pick: 'A new video' },
  instagram: { name: 'Instagram', icon: 'instagram', badge: 'gold', placeholder: '', when: 'post', pick: 'Your posts and reels' },
  github: { name: 'GitHub', icon: 'github', badge: '', placeholder: 'github.com/you (every repo), or github.com/you/repo', when: 'release an update', pick: 'Releases and new repos' },
};

// What a GitHub alert posts for, in words.
function githubWhen(a) {
  const repos = a.source?.kind === 'user' && a.events?.repos !== false;
  const releases = a.events?.releases !== false;
  return [releases ? 'release an update' : null, repos ? 'make a new repo' : null].filter(Boolean).join(' or ') || 'do something';
}
const TWITCH_CONSOLE = 'https://dev.twitch.tv/console/apps';
const YOUTUBE_API_CONSOLE = 'https://console.cloud.google.com/apis/library/youtube.googleapis.com';
const META_APPS = 'https://developers.facebook.com/apps';
const GRAPH_EXPLORER = 'https://developers.facebook.com/tools/explorer/';
const TOKEN_DEBUGGER = 'https://developers.facebook.com/tools/debug/accesstoken/';
const INSTAGRAM_PRO_HELP = 'https://help.instagram.com/502981923235522';
// The watcher's message when YouTube's public feed fails (src/main/social.js); group 1 is the HTTP status.
const FEED_ERROR = /video feed for this channel isn't answering right now \(([^)]*)\)/;
// Made-up posts for the editor's preview, filled into the message the way src/main/social.js does.
const SOCIAL_SAMPLES = {
  youtube: { name: 'Your channel', title: 'My newest video', url: 'https://www.youtube.com/watch?v=…' },
  twitch: { name: 'streamer', title: 'Ranked games with chat!', url: 'https://www.twitch.tv/streamer', game: 'Fortnite' },
  tiktok: { name: 'name', title: 'Wait for the end 😂', url: 'https://www.tiktok.com/@name/video/…' },
  instagram: { name: 'you', title: 'Sunset from the roof', url: 'https://www.instagram.com/p/…' },
  github: { name: 'repo', title: 'v2.0.0', url: 'https://github.com/you/repo/releases/tag/v2.0.0' },
};
const SOCIAL_COLORS = { youtube: '#ff0033', twitch: '#9146ff', tiktok: '#25f4ee', instagram: '#dd2a7b', github: '#1e1f22' };

const SocialPage = {
  data: null,
  error: null,
  loading: false,
  guildCache: {}, // botId -> guilds

  async load() {
    SocialPage.loading = true;
    try {
      SocialPage.data = await api('social:get');
      SocialPage.error = null;
    } catch (err) {
      SocialPage.error = err.message;
    }
    SocialPage.loading = false;
    SocialPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'social') return;
    const scroll = document.getElementById('social-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('social-page');
    if (page) page.scrollTop = scroll;
  },

  // After an alert is saved, paused or deleted: the page, and the sidebar's dots and the dashboard.
  changed() {
    App.refreshStatus();
    SocialPage.rerender();
  },

  render() {
    if (!SocialPage.data && !SocialPage.loading && !SocialPage.error) SocialPage.load();
    const scope = Community.scope();
    const addBtn = h('button', { class: 'btn primary', disabled: !SocialPage.data, onclick: () => SocialPage.edit(null) }, icon('plus'), 'New alert');
    return h(
      'div',
      { class: 'settings', id: 'social-page' },
      h(
        'div',
        { class: 'settings-inner' },
        Community.header(
          'social',
          'Post in a channel when a YouTube channel uploads, a Twitch channel goes live, a TikTok account posts, your Instagram posts, or a GitHub repo has a release. With Run 24/7 on, your mod portal checks YouTube and GitHub around the clock.',
          ...(scope ? [addBtn] : []),
        ),
        scope ? SocialPage.body() : Community.pickServer('social'),
        // The accounts apply to every server, so they're here with or without one picked.
        SocialPage.accountsSection(),
      ),
    );
  },

  body() {
    const d = SocialPage.data;
    if (SocialPage.error) return h('div', { class: 'callout warn' }, icon('alert'), h('div', null, SocialPage.error));
    if (!d) return h('div', { class: 'loading-block' }, h('div', { class: 'skeleton ann-skel-sum' }), [1, 2].map(() => h('div', { class: 'skeleton' })));
    const alerts = d.alerts.filter((a) => Community.inScope(a));
    if (!alerts.length) {
      return CA.hero({
        badge: 'No alerts yet',
        title: `Tell ${Community.scope().name} when you post`,
        text: 'The bot posts in a channel of your choice when someone uploads, goes live or releases something. YouTube, TikTok and GitHub work without a login.',
        points: [
          ['megaphone', 'Five platforms', 'YouTube, Twitch, TikTok, Instagram and GitHub'],
          ['bell', 'Your message and ping', 'Fill in the title, name and link'],
          ['check', 'Nothing missed', 'Posts made while the app was off are caught up'],
        ],
        actions: [h('button', { class: 'btn primary', onclick: () => SocialPage.edit(null) }, icon('plus'), 'New alert')],
        art: h('div', { class: 'rr-preview ca-mini' }, CA.author(App.bot(Community.scope().botId)), h('div', { class: 'rr-text' }, '🔴 New video from Pixelplayz2215!'), h('div', { class: 'rr-embed', style: { borderLeftColor: '#ff0033' } }, h('div', { class: 'rr-title' }, 'I built a whole Discord server in 60 seconds'), h('div', { class: 'rr-text', style: { color: '#949ba4' } }, 'youtube.com'))),
      });
    }
    const on = alerts.filter((a) => a.enabled !== false);
    const live = on.filter((a) => a.platform === 'twitch' && a.state?.live).length;
    const paused = alerts.length - on.length;
    const failing = on.filter((a) => a.state?.error).length;
    const platforms = [...new Set(alerts.map((a) => PLATFORMS[a.platform]?.name).filter(Boolean))];

    // YouTube's public feeds failing with no API key saved: say what fixes it, up front.
    const feedDown = !d.youtube?.hasKey && on.some((a) => a.platform === 'youtube' && FEED_ERROR.test(a.state?.error || ''));
    const keyCallout = feedDown
      ? h(
          'div',
          { class: 'callout warn' },
          icon('alert'),
          h(
            'div',
            { class: 'grow' },
            h('b', null, "YouTube's free video feeds are down, so these alerts can't see new videos. "),
            "This is on YouTube's side and affects every channel. Add a free YouTube API key under Accounts and they work again; uploads from the last 2 days are posted once it does.",
            h('div', { style: { marginTop: '8px' } }, h('button', { class: 'btn sm', onclick: () => SocialPage.showKeyBox() }, icon('key'), 'Set up the API key')),
          ),
        )
      : null;

    // Grouped by platform, in the order of the picker.
    const order = Object.keys(PLATFORMS);
    const sorted = [...alerts].sort((a, b) => order.indexOf(a.platform) - order.indexOf(b.platform) || String(a.source?.name).localeCompare(String(b.source?.name)));
    return [
      FeatureKit.summary([
        { icon: 'megaphone', label: 'Alerts', value: fmtNum(alerts.length), sub: platforms.join(', '), tone: 'feature', wide: true },
        { icon: 'radio', label: 'Live now', value: fmtNum(live), sub: live ? 'On Twitch' : 'Nobody is live', tone: live ? '' : 'zero' },
        failing
          ? { icon: 'alert', label: 'Need a look', value: fmtNum(failing), sub: 'Checks are failing', tone: 'warn' }
          : { icon: 'pause', label: 'Paused', value: fmtNum(paused), sub: paused ? 'Not posting' : 'All are on', tone: paused ? '' : 'zero' },
      ]),
      keyCallout,
      FeatureKit.group('Alerts', alerts.length, 'Checked while this app is open or in the tray', FeatureKit.list(sorted.map((a) => SocialPage.alertRow(a)))),
    ];
  },

  /* ---------- Accounts (for every server) ---------- */
  accountsSection() {
    const d = SocialPage.data;
    if (!d) return SocialPage.error ? null : FeatureKit.group('Accounts', null, null, h('div', { class: 'so-accounts' }, [1, 2, 3].map(() => h('div', { class: 'skeleton so-acct-skel' }))));
    return FeatureKit.group(
      'Accounts',
      null,
      "Used by every server's alerts. Keys and tokens stay encrypted on this PC.",
      h('div', { class: 'so-accounts' }, SocialPage.youtubeTile(d.youtube || {}), SocialPage.twitchTile(d.twitch), SocialPage.instagramTile(d.instagram?.accounts || []), SocialPage.tiktokTile(), SocialPage.githubTile(), SocialPage.xTile()),
    );
  },

  tile(platform, name, badge, text, ...rest) {
    const actions = rest.pop();
    return h(
      'article',
      { class: `so-acct so-${platform}` },
      h('div', { class: 'so-acct-top' }, h('span', { class: `so-icon ${platform}` }, icon(platform)), h('b', { class: 'grow ellipsis' }, name), badge),
      h('div', { class: 'so-acct-text' }, text),
      ...rest,
      actions?.length ? h('div', { class: 'so-acct-actions' }, actions) : null,
    );
  },

  youtubeTile(y) {
    const remove = h('button', { class: 'btn sm ghost' }, icon('trash'), 'Remove');
    remove.addEventListener('click', withBusy(remove, async () => {
      if (!(await confirmDialog({ title: 'Remove the YouTube API key?', message: "YouTube alerts go back to YouTube's public feed, which is often down.", confirmLabel: 'Remove' }))) return;
      SocialPage.data = await api('social:setYouTubeKey', '');
      toast('YouTube API key removed');
      SocialPage.rerender();
    }));
    return SocialPage.tile(
      'youtube',
      'YouTube',
      h('span', { class: `badge ${y.hasKey ? 'ok' : 'gold'}` }, y.hasKey ? 'API key' : 'Feed only'),
      y.hasKey ? `Checking through YouTube's API with your key (ending in ${y.keyHint}). Paste any channel's link when you add an alert.` : "Works without a login, but YouTube's free feed is often down. Add a free API key so alerts keep working.",
      [h('button', { class: `btn sm ${y.hasKey ? '' : 'primary'}`, onclick: () => SocialPage.youtubeKeyDialog(y) }, icon('key'), y.hasKey ? 'Replace key' : 'Add API key'), y.hasKey ? remove : null],
    );
  },

  twitchTile(t) {
    if (t.loggedIn && t.account) {
      const out = h('button', { class: 'btn sm ghost' }, icon('logOut'), 'Log out');
      out.addEventListener('click', withBusy(out, async () => {
        if (!(await confirmDialog({ title: 'Log out of Twitch?', message: 'Twitch alerts stop until you log in again.', confirmLabel: 'Log out' }))) return;
        SocialPage.data = await api('social:twitchLogout');
        SocialPage.rerender();
      }));
      return SocialPage.tile(
        'twitch',
        'Twitch',
        h('span', { class: 'badge ok' }, 'Logged in'),
        'You can watch any Twitch channel, not just yours.',
        h('div', { class: 'so-who' }, t.account.avatar ? h('img', { class: 'avatar', src: t.account.avatar, width: 22, height: 22, alt: '' }) : icon('twitch'), h('span', { class: 'ellipsis' }, `Logged in as ${t.account.name}`)),
        [out],
      );
    }
    const hasId = t.builtInClientId || !!t.clientId;
    const login = h('button', { class: 'btn sm primary', disabled: !hasId }, icon('logIn'), 'Log in with Twitch');
    login.addEventListener('click', withBusy(login, () => SocialPage.twitchLogin()));
    return SocialPage.tile(
      'twitch',
      'Twitch',
      h('span', { class: 'badge' }, 'Not logged in'),
      hasId ? 'Log in so the app can check when channels go live.' : 'Needs a Twitch Client ID first (free, about 2 minutes).',
      [t.builtInClientId ? null : h('button', { class: 'btn sm', onclick: () => SocialPage.clientIdDialog(t) }, icon('key'), t.clientId ? 'Client ID' : 'Set up Client ID'), login],
    );
  },

  instagramTile(accounts) {
    // An Instagram login token that runs out within two weeks (a working one is renewed long before).
    // A Unified login token has no end date.
    const soon = (a) => a.expiresAt && a.expiresAt - Date.now() < 14 * 86400000;
    const list = accounts.map((a) => {
      const remove = h('button', { class: 'icon-btn danger', title: `Disconnect @${a.username}`, 'aria-label': `Disconnect @${a.username}` }, icon('logOut'));
      remove.addEventListener('click', withBusy(remove, async () => {
        const used = (SocialPage.data?.alerts || []).filter((x) => x.platform === 'instagram' && x.source.id === a.id).length;
        if (!(await confirmDialog({ title: `Disconnect @${a.username}?`, message: used ? `Its ${used === 1 ? 'alert stops' : `${used} alerts stop`} until you connect it again.` : 'You can connect it again any time.', confirmLabel: 'Disconnect' }))) return;
        SocialPage.data = await api('social:removeInstagram', a.id);
        toast(`Disconnected @${a.username}`);
        SocialPage.rerender();
      }));
      const warn = !a.connected || soon(a);
      const detail = !a.connected ? 'Its token is missing: connect it again with a new one.' : soon(a) ? `Its token runs out ${fmtDate(a.expiresAt)} and hasn't been renewed yet. If that doesn't change, connect it again with a new one.` : a.api === 'facebook' ? "Unified login: its token doesn't run out." : 'Instagram login: the token renews itself while the app runs.';
      return h(
        'div',
        { class: `so-ig ${warn ? 'warn' : ''}` },
        a.avatar ? h('img', { class: 'avatar', src: a.avatar, width: 26, height: 26, alt: '' }) : h('span', { class: 'so-ig-blank' }, icon('instagram')),
        h('div', { class: 'grow', style: { minWidth: 0 } }, h('b', { class: 'ellipsis' }, `@${a.username}`), h('small', null, detail)),
        remove,
      );
    });
    return SocialPage.tile(
      'instagram',
      'Instagram',
      h('span', { class: `badge ${accounts.length ? 'ok' : ''}` }, accounts.length ? `${accounts.length} connected` : 'Not connected'),
      accounts.length ? 'Instagram only lets the app see accounts you connect. Posts and reels are announced; stories aren’t.' : 'Instagram only lets the app see accounts you connect, so these alerts are for your own account (free, about 15 minutes).',
      list.length ? h('div', { class: 'so-ig-list' }, list) : null,
      [h('button', { class: `btn sm ${accounts.length ? '' : 'primary'}`, onclick: () => SocialPage.instagramDialog() }, icon('plus'), accounts.length ? 'Connect another' : 'Connect an account')],
    );
  },

  tiktokTile() {
    return SocialPage.tile('tiktok', 'TikTok', h('span', { class: 'badge ok' }, 'No login needed'), 'Paste any public account when you add an alert. TikTok is checked every 10 minutes.', []);
  },

  githubTile() {
    return SocialPage.tile('github', 'GitHub', h('span', { class: 'badge ok' }, 'No login needed'), 'Paste any public account (every repo) or one repo when you add an alert. Private repos can’t be watched.', []);
  },

  xTile() {
    return SocialPage.tile('cross', 'X / Twitter', h('span', { class: 'badge' }, 'Later'), 'Not available yet: since February 2026, X charges for every read of its API.', []);
  },

  // Steps to follow, as a numbered list.
  steps(...items) {
    return h('ol', { class: 'so-steps' }, items.map((item) => h('li', null, item)));
  },

  // Connecting Instagram accounts: a token made for them in Meta for Developers, pasted here.
  // Two ways in: Log in with Instagram (the app gets the token itself, through the mod portal; works
  // when Meta won't generate a token, e.g. a restricted business portfolio), or a token pasted from
  // Meta's dashboard (API setup with Unified login).
  instagramDialog() {
    const ig = SocialPage.data?.instagram || {};
    let mode = 'facebook';
    let waiting = false;
    let primary = null;
    let savedPortal = '';
    try {
      savedPortal = localStorage.getItem('ownerPortalUrl') || '';
    } catch {
      // storage unavailable
    }
    savedPortal ||= App.bots.find((b) => b.type !== 'mod' && b.always?.portalUrl)?.always.portalUrl || '';

    // ----- Log in with Instagram -----
    const appIdInput = h('input', { class: 'input mono', placeholder: 'Instagram app ID (digits)', value: ig.app?.appId || '', autocomplete: 'off', spellcheck: false, inputmode: 'numeric' });
    const secretInput = h('input', { class: 'input mono', type: 'password', placeholder: ig.app?.appId ? 'Saved (leave empty to keep it)' : 'Instagram app secret', autocomplete: 'off', spellcheck: false });
    const portalInput = h('input', { class: 'input mono', placeholder: 'https://your-mod-portal.onrender.com', value: savedPortal, autocomplete: 'off', spellcheck: false });
    const redirectText = h('code', { class: 'mono so-redirect' });
    const portalBase = () => portalInput.value.trim().replace(/\/+$/, '').replace(/\/instagram\/callback$/, '');
    const drawRedirect = () => {
      redirectText.textContent = portalBase() ? `${portalBase()}/instagram/callback` : 'Paste your portal address below first';
    };
    portalInput.addEventListener('input', drawRedirect);
    drawRedirect();
    const pasteInput = h('input', { class: 'input mono', placeholder: 'https://…/instagram/callback?code=…', autocomplete: 'off', spellcheck: false });
    const pasteBtn = h('button', { type: 'button', class: 'btn sm' }, icon('check'), 'Use this address');
    pasteBtn.addEventListener('click', withBusy(pasteBtn, async () => {
      await api('social:instagramLoginPaste', pasteInput.value);
      waitNote.textContent = 'Got it. Finishing the connection…';
    }));
    const waitNote = h('span', null, 'Approve the login in your browser. This window finishes by itself.');
    const waitBox = h(
      'div',
      { class: 'ticket-section', hidden: true },
      h('div', { class: 'row' }, h('div', { class: 'progress indeterminate grow' }, h('div')), h('span', { class: 'subtle' }, waitNote)),
      field('Browser stuck on an error page?', h('div', { class: 'row' }, h('div', { class: 'grow' }, pasteInput), pasteBtn), "If your portal hasn't been updated yet (Sync fork), the page after the login shows an error. That's fine: copy the whole address from the browser's address bar and paste it here."),
    );
    const offPaste = onEvent('social:instagramLogin', ({ paste }) => {
      if (paste && waiting) waitNote.textContent = "Your portal can't pass the login on yet (press Sync fork on GitHub). Copy the address your browser lands on and paste it below.";
    });
    const loginPane = h(
      'div',
      { class: 'stack', hidden: true },
      h('p', null, "Only for older Meta apps that still show API setup with Instagram login (new apps only offer Unified and Facebook login: use the Facebook Page token tab instead). You log in to Instagram in your browser and the app gets the token itself."),
      SocialPage.steps(
        ['In Instagram, make the account a professional one: ', h('b', null, 'Settings → Account type and tools → Switch to professional account'), '. Creator and Business are both free.'],
        ['Open Meta for Developers and press ', h('b', null, 'Create app'), '. Pick the use case ', h('b', null, 'Other'), ' and the app type ', h('b', null, 'Business'), ' (an app made with the Instagram use case only offers Unified login, which needs a business portfolio). You can skip connecting a business. In the new app, find ', h('b', null, 'Instagram'), ' under the products and press ', h('b', null, 'Set up'), ': ', h('b', null, 'API setup with Instagram login'), ' is added by itself.'],
        ['Under ', h('b', null, '3. Set up Instagram business login'), ', open ', h('b', null, 'Business login settings'), '. In ', h('b', null, 'OAuth redirect URIs'), ', add this address exactly, and press ', h('b', null, 'Save'), ':'],
        ['Copy the ', h('b', null, 'Instagram app ID'), ' and the ', h('b', null, 'Instagram app secret'), ' (press ', h('b', null, 'Show'), ') from the top of that page into the boxes below. They are not the Meta app ID and secret on the Basic settings page.'],
        ['Add your Instagram account to the app: under ', h('b', null, '2. Generate access tokens'), ', press ', h('b', null, 'Add account'), ' and log in (the account must be public). If Meta asks for a role instead, add it in ', h('b', null, 'App roles → Roles'), ' as an ', h('b', null, 'Instagram Tester'), ' and accept it in Instagram (', h('b', null, 'Settings → Website permissions → Apps and websites → Tester invites'), '). The app stays in development mode; you never need to publish it.'],
        ['Press ', h('b', null, 'Log in with Instagram'), ', log in to the account and press ', h('b', null, 'Allow'), '. Come back here: the account connects by itself, and the app renews its token every week.'],
      ),
      h('div', { class: 'row wrap' }, h('div', { class: 'grow' }, redirectText), h('button', { type: 'button', class: 'btn sm', onclick: () => (portalBase() ? copyText(`${portalBase()}/instagram/callback`, 'Redirect address copied') : toast('Paste your portal address first.', 'error')) }, icon('copy'), 'Copy redirect address')),
      h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'btn sm', onclick: () => openExternal(META_APPS) }, icon('external'), 'Open Meta for Developers'), h('button', { type: 'button', class: 'btn sm ghost', onclick: () => openExternal(INSTAGRAM_PRO_HELP) }, icon('external'), 'How to switch to professional')),
      h('div', { class: 'grid cols-2' }, field('Instagram app ID', appIdInput), field('Instagram app secret', h('div', { class: 'input-wrap' }, icon('key'), secretInput), ig.app?.appId ? 'Saved encrypted on this PC. Paste a new one only if you reset it.' : 'Kept encrypted on this PC; it never leaves it.')),
      field('Your mod portal', portalInput, 'Instagram sends you back to your portal after the login, and the app picks the login up from there. The portal needs the latest code (Sync fork on GitHub) for that; without it, you paste the address yourself.'),
      waitBox,
    );

    // ----- A Facebook Page token (API setup with Facebook login): no business portfolio -----
    const fbInput = h('input', { class: 'input mono', type: 'password', placeholder: 'Facebook access token (EAA…)', autocomplete: 'off', spellcheck: false });
    const fbPane = h(
      'div',
      { class: 'stack' },
      h('p', null, "Works without a business portfolio, so it's the way to go if Meta has restricted yours. Your Instagram account is read through the Facebook Page it's linked to. About 10 minutes, once."),
      SocialPage.steps(
        ['In Instagram, make the account a professional one: ', h('b', null, 'Settings → Account type and tools → Switch to professional account'), '. Creator and Business are both free.'],
        ['Link it to a Facebook Page you manage: on Facebook, open the Page, then ', h('b', null, 'Settings → Linked accounts → Instagram → Connect account'), '. No Page yet? Create one for free first.'],
        ['In Meta for Developers, press ', h('b', null, 'Create app'), ', pick the use case ', h('b', null, 'Other'), ' (at the very bottom of the list) and the type ', h('b', null, 'Business'), '. Skip connecting a business. In the app, find ', h('b', null, 'Instagram'), ' under the products and press ', h('b', null, 'Set up'), '.'],
        ['Open ', h('b', null, 'Graph API Explorer'), ' and pick your new app under ', h('b', null, 'Meta App'), '. Under ', h('b', null, 'Permissions'), ', add ', h('b', null, 'pages_show_list'), ', ', h('b', null, 'pages_read_engagement'), ' and ', h('b', null, 'instagram_basic'), ', then press ', h('b', null, 'Generate Access Token'), '. When Facebook asks, allow your Page and its Instagram account.'],
        ['That token only lasts an hour. Copy it into the ', h('b', null, 'Access Token Debugger'), ', press ', h('b', null, 'Debug'), ', then ', h('b', null, 'Extend Access Token'), ' at the bottom, and copy the long token it shows.'],
        ['Paste the long token below and press ', h('b', null, 'Connect'), ". The app finds your Instagram account through your Page and keeps the Page's own token, which doesn't run out."],
      ),
      h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'btn sm', onclick: () => openExternal(META_APPS) }, icon('external'), 'Meta for Developers'), h('button', { type: 'button', class: 'btn sm', onclick: () => openExternal(GRAPH_EXPLORER) }, icon('external'), 'Graph API Explorer'), h('button', { type: 'button', class: 'btn sm', onclick: () => openExternal(TOKEN_DEBUGGER) }, icon('external'), 'Access Token Debugger')),
      field('Access token', h('div', { class: 'input-wrap' }, icon('key'), fbInput), "It's checked before it's saved, then kept encrypted on this PC. Every Instagram account linked to your Pages is connected."),
    );

    // ----- Paste a token (API setup with Unified login) -----
    const input = h('input', { class: 'input mono', type: 'password', placeholder: 'Instagram access token', autocomplete: 'off', spellcheck: false });
    const tokenPane = h(
      'div',
      { class: 'stack', hidden: true },
      h('p', null, 'For Meta apps with a working business portfolio: a token from API setup with Unified login. It never runs out. About 15 minutes.'),
      SocialPage.steps(
          ['In Instagram, make the account a professional one: ', h('b', null, 'Settings → Account type and tools → Switch to professional account'), ". Creator and Business are both free; apps can't read personal accounts."],
          ['Open Meta for Developers and log in with Facebook. Press ', h('b', null, 'Create app'), ', give it any name, and pick the use case ', h('b', null, 'Manage messaging & content on Instagram'), '.'],
          ['In your new app, open ', h('b', null, 'Use cases'), ', press ', h('b', null, 'Customize'), ' on the Instagram one, and pick ', h('b', null, 'API setup with Unified login'), ' (not "with Facebook login").'],
          ['Meta needs a ', h('b', null, 'business portfolio'), ' for this first. Press ', h('b', null, '+ Business portfolio'), " and pick yours, or make one: it's free, takes a name and an email, and needs no business or verification. A brand-new Facebook account has to wait about an hour before it can make one."],
          ['Under ', h('b', null, '1. Configure your app'), ', press ', h('b', null, 'Create new configuration'), ' and save it. The suggested settings work (the app only needs ', h('b', null, 'instagram_basic'), '). Leave the Redirect URL empty.'],
          ['Under ', h('b', null, '2. Generate access tokens'), ', press ', h('b', null, 'Add account'), ' and log in to Instagram, then press ', h('b', null, 'Generate token'), " and paste it below. Meta shows it only once, and it starts with EAA like a Facebook token; that's right. Keep it private, like a password."],
          ['If Meta says the account needs a role on the app: in ', h('b', null, 'App roles → Roles'), ', add it as an ', h('b', null, 'Instagram Tester'), ', accept the invite in Instagram (', h('b', null, 'Settings → Website permissions → Apps and websites → Tester invites'), '), then do step 6 again.'],
      ),
      h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'btn sm', onclick: () => openExternal(META_APPS) }, icon('external'), 'Open Meta for Developers'), h('button', { type: 'button', class: 'btn sm ghost', onclick: () => openExternal(INSTAGRAM_PRO_HELP) }, icon('external'), 'How to switch to professional')),
      field('Access token', h('div', { class: 'input-wrap' }, icon('key'), input), "The token is checked before it's saved, then kept encrypted on this PC. A Unified login token doesn't run out, so you paste it once. Every Instagram account it was made for is connected."),
    );

    const connected = (data) => {
      SocialPage.data = data;
      const names = data.added.map((a) => `@${a.username}`).join(', ');
      toast(`Connected ${names}. You can add Instagram alerts for ${data.added.length === 1 ? 'it' : 'them'} now.`);
      SocialPage.rerender();
    };
    const connectToken = async () => {
      const box = mode === 'facebook' ? fbInput : input;
      if (!box.value.trim()) {
        toast('Paste the token first.', 'error');
        return false;
      }
      connected(await api('social:addInstagram', box.value.trim()));
      return undefined;
    };
    const login = async () => {
      if (!portalBase()) {
        toast('Paste your mod portal address first.', 'error');
        return false;
      }
      try {
        localStorage.setItem('ownerPortalUrl', portalBase());
      } catch {
        // not remembered this time
      }
      waiting = true;
      waitBox.hidden = false;
      waitNote.textContent = 'Approve the login in your browser. This window finishes by itself.';
      try {
        connected(await api('social:instagramLogin', { appId: appIdInput.value, secret: secretInput.value, portalUrl: portalBase() }));
        return undefined;
      } catch (err) {
        if (/cancelled/i.test(err.message) && !waiting) return false;
        throw err;
      } finally {
        waiting = false;
        waitBox.hidden = true;
      }
    };

    const tabs = h('div', { class: 'seg' });
    const drawTabs = () => {
      tabs.replaceChildren(
        ...[['facebook', 'Facebook Page token', 'key'], ['token', 'Unified login token', 'key'], ['login', 'Log in with Instagram', 'logIn']].map(([id, label, ic]) =>
          h('button', { type: 'button', class: `seg-btn ${mode === id ? 'active' : ''}`, disabled: waiting, onclick: () => { mode = id; loginPane.hidden = id !== 'login'; tokenPane.hidden = id !== 'token'; fbPane.hidden = id !== 'facebook'; if (primary) primary.lastChild.textContent = id === 'login' ? 'Log in with Instagram' : 'Connect'; drawTabs(); } }, icon(ic), label),
        ),
      );
    };
    drawTabs();

    const done = openModal({
      title: 'Connect your Instagram account',
      wide: true,
      body: [tabs, fbPane, tokenPane, loginPane],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        { label: 'Connect', kind: 'primary', icon: 'logIn', ref: (b) => (primary = b), onClick: () => (mode === 'login' ? login() : connectToken()) },
      ],
    });
    // Closing the window while the login waits stops it.
    done.then(() => {
      if (typeof offPaste === 'function') offPaste();
      if (waiting) {
        waiting = false;
        api('social:instagramLoginCancel').catch(() => {});
      }
    });
    return done;
  },

  showInstagramBox() {
    return SocialPage.instagramDialog();
  },

  // A YouTube Data API key: free, and checks don't depend on YouTube's public feed.
  youtubeKeyDialog(y) {
    const input = h('input', { class: 'input mono', type: 'password', placeholder: y.hasKey ? `Saved key ending in ${y.keyHint}` : 'YouTube API key (AIza…)', autocomplete: 'off', spellcheck: false });
    return openModal({
      title: y.hasKey ? 'Replace the YouTube API key' : 'Add a YouTube API key',
      wide: true,
      body: [
        h('p', null, "Free, about 3 minutes. With a key, YouTube alerts don't depend on YouTube's public feed, which is often down."),
        SocialPage.steps(
          'Open Google Cloud and sign in with any Google account. If it asks, create a project (any name). No billing is needed.',
          ['On the ', h('b', null, 'YouTube Data API v3'), ' page that opens, press ', h('b', null, 'Enable'), '.'],
          ['Go to ', h('b', null, 'APIs & Services → Credentials'), ', press ', h('b', null, 'Create credentials → API key'), ', and paste the key below. Keep it private, like a password.'],
        ),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', onclick: () => openExternal(YOUTUBE_API_CONSOLE) }, icon('external'), 'Open Google Cloud')),
        field('API key', h('div', { class: 'input-wrap' }, icon('key'), input), "The key is checked before it's saved, then kept encrypted on this PC. Each check uses 1 of the 10,000 free units Google gives you a day, enough for about 30 channels checked every 5 minutes."),
      ],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: y.hasKey ? 'Replace' : 'Save',
          kind: 'primary',
          icon: 'save',
          onClick: async () => {
            if (!input.value.trim()) {
              toast('Paste the API key first.', 'error');
              return false;
            }
            SocialPage.data = await api('social:setYouTubeKey', input.value.trim());
            toast('YouTube API key saved. Checking your YouTube alerts now.');
            SocialPage.rerender();
            return undefined;
          },
        },
      ],
    });
  },

  showKeyBox() {
    return SocialPage.youtubeKeyDialog(SocialPage.data?.youtube || {});
  },

  // Only offered when this copy of the app has no Twitch Client ID built in.
  clientIdDialog(t) {
    const input = h('input', { class: 'input mono', placeholder: 'Twitch Client ID', value: t.clientId || '', autocomplete: 'off' });
    return openModal({
      title: t.clientId ? 'Twitch Client ID' : 'Set up your Twitch Client ID',
      wide: true,
      body: [
        h('p', null, 'Free, about 2 minutes. The app needs one to log in with Twitch.'),
        SocialPage.steps(
          'Open the Twitch developer console and log in. Twitch asks you to turn on two-factor authentication first.',
          ['Press ', h('b', null, 'Register Your Application'), '. Use any name, add ', h('code', { class: 'mono' }, 'http://localhost'), ' as the OAuth Redirect URL, pick the category ', h('b', null, 'Application Integration'), ' and the Client Type ', h('b', null, 'Public'), '.'],
          ['Press ', h('b', null, 'Create'), ', then ', h('b', null, 'Manage'), ', and copy the Client ID below. No secret is needed.'],
        ),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', onclick: () => openExternal(TWITCH_CONSOLE) }, icon('external'), 'Open the Twitch console')),
        field('Client ID', h('div', { class: 'input-wrap' }, icon('key'), input), t.clientId ? 'Clear it and save to remove it.' : null),
      ],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Save',
          kind: 'primary',
          icon: 'save',
          onClick: async () => {
            SocialPage.data = await api('social:setClientId', input.value.trim());
            toast(input.value.trim() ? 'Twitch Client ID saved' : 'Twitch Client ID removed');
            SocialPage.rerender();
          },
        },
      ],
    });
  },

  async twitchLogin() {
    const start = await api('social:twitchLoginStart');
    let cancelled = false;
    const waiting = openModal({
      title: 'Log in with Twitch',
      dismissable: false,
      body: [
        h('p', null, 'Twitch is opening in your browser. Check it shows this code, then press ', h('b', null, 'Authorize'), '. This window updates by itself.'),
        h('div', { class: 'so-device-code' }, start.userCode),
        h('button', { class: 'btn sm ghost', onclick: () => openExternal(start.verificationUri) }, icon('external'), 'Open Twitch again'),
        h('div', { class: 'progress indeterminate' }, h('div')),
      ],
      actions: [{ label: 'Cancel', kind: 'ghost', onClick: () => { cancelled = true; api('social:twitchLoginCancel').catch(() => {}); } }],
    });
    const modal = document.querySelector('#modal-root .modal-backdrop:last-child .modal');
    openExternal(start.verificationUri);
    try {
      SocialPage.data = await api('social:twitchLoginWait');
      toast(`Logged in to Twitch as ${SocialPage.data.twitch.account?.name || 'you'}`);
    } catch (err) {
      if (!cancelled) toastError(err);
    } finally {
      modal?.closeModal();
      await waiting;
    }
    SocialPage.rerender();
  },

  /* ---------- Alerts ---------- */
  alertRow(a) {
    const p = PLATFORMS[a.platform];
    const bot = App.bot(a.botId);
    const state = a.state || {};
    const ping = a.mention === 'everyone' || a.mention === 'here' ? `@${a.mention}` : a.mention && a.mention !== 'none' ? a.mentionName || 'a role' : null;
    const tags = [h('span', { class: `badge ${p.badge}` }, icon(p.icon), p.name)];
    if (a.enabled === false) tags.push(h('span', { class: 'badge' }, icon('pause'), 'Paused'));
    else if (state.error) {
      const feed = state.error.match(FEED_ERROR);
      const short = feed ? `YouTube feed down (${feed[1]})` : state.error.length > 70 ? `${state.error.slice(0, 70)}…` : state.error;
      tags.push(h('span', { class: 'badge coral so-error', title: state.error }, icon('alert'), short));
    } else if (state.checkedAt) tags.push(h('span', { class: 'ann-tag-text' }, `Checked ${fmtRelative(state.checkedAt)}`));
    else tags.push(h('span', { class: 'ann-tag-text' }, 'Waiting for the first check'));
    if (a.platform === 'twitch' && state.live && a.enabled !== false) tags.push(h('span', { class: 'badge teal' }, icon('radio'), 'Live now'));
    if (state.lastPostAt) tags.push(h('span', { class: 'ann-tag-text' }, `Last posted ${fmtRelative(state.lastPostAt)}`));

    const test = h('button', { class: 'btn sm' }, icon('send'), 'Test');
    test.addEventListener('click', withBusy(test, async () => {
      await api('social:test', a.id);
      toast(`Test alert posted in #${a.channelName || 'the channel'}`);
    }));
    const enabled = switchEl(a.enabled !== false, (v) => SocialPage.setEnabled(a, v));
    enabled.title = a.enabled !== false ? 'On: posting. Turn off to pause it.' : 'Paused. Turn on to post again.';
    enabled.setAttribute('aria-label', 'Alert on');
    const row = FeatureKit.row({
      icon: p.icon,
      tone: `so-icon ${a.platform} ${a.enabled === false ? 'paused' : ''}`,
      title: a.source.name,
      meta: `When they ${a.platform === 'github' ? githubWhen(a) : p.when} → #${a.channelName || a.channelId}${ping ? ` · pings ${ping}` : ''} · via ${bot ? displayName(bot) : 'a removed bot'}`,
      tags,
      actions: [enabled, test, h('button', { class: 'icon-btn', title: 'Edit', 'aria-label': 'Edit', onclick: () => SocialPage.edit(a) }, icon('edit')), h('button', { class: 'icon-btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => SocialPage.remove(a) }, icon('trash'))],
    });
    if (a.enabled === false) row.classList.add('ann-row-off');
    return row;
  },

  async setEnabled(a, enabled) {
    try {
      SocialPage.data = await api('social:setEnabled', a.id, enabled);
    } catch (err) {
      toastError(err);
    }
    SocialPage.changed();
  },

  async remove(a) {
    if (!(await confirmDialog({ title: `Delete the alert for ${a.source.name}?`, message: 'Nothing more will be posted for it.', confirmLabel: 'Delete', danger: true }))) return;
    try {
      SocialPage.data = await api('social:removeAlert', a.id);
    } catch (err) {
      toastError(err);
    }
    SocialPage.changed();
  },

  // A bot's servers (used by other pages too).
  async guildsFor(botId) {
    if (!SocialPage.guildCache[botId]) SocialPage.guildCache[botId] = await rest(botId, 'GET', '/users/@me/guilds');
    return SocialPage.guildCache[botId];
  },

  // A new alert goes in the server picked in the sidebar; an existing one stays in its server.
  async edit(alert) {
    const scope = Community.scope();
    if (!scope) return toast('Pick a server in the sidebar first.', 'error');
    const d = SocialPage.data;
    const draft = alert
      ? { ...alert, source: { ...alert.source }, events: { releases: true, repos: true, ...alert.events } }
      : { platform: 'youtube', botId: scope.botId, guildId: scope.guildId, channelId: '', mention: 'none', message: '', repoMessage: '', events: { releases: true, repos: true }, shorts: true, enabled: true, source: null };
    if (!App.bot(draft.botId)) draft.botId = scope.botId;
    const guildName = alert?.guildName || scope.name;
    let roles = [];

    // Where to watch
    // A GitHub account covers all its public repos; a repo, just that one's releases.
    const found = (source) => {
      if (draft.platform === 'tiktok') return source.login && source.name.toLowerCase() !== source.login ? `✓ ${source.name} (@${source.login})` : `✓ @${source.login || source.name}`;
      if (draft.platform !== 'github') return `✓ ${source.name}`;
      return source.kind === 'repo' ? `✓ ${source.name}: this repo's releases` : `✓ ${source.name}: every public repo of theirs`;
    };
    const resolved = h('div', { class: 'progress-note so-found' }, draft.source ? found(draft.source) : '');
    const sourceInput = h('input', { class: 'input', value: draft.source ? draft.source.login || draft.source.url : '', placeholder: PLATFORMS[draft.platform].placeholder, autocomplete: 'off' });
    sourceInput.addEventListener('input', () => {
      draft.source = null;
      resolved.textContent = '';
      githubParts();
      drawPreviewSoon();
    });
    // Instagram: one of the connected accounts, picked from a list.
    const igAccounts = d.instagram?.accounts || [];
    const setIgSource = (id) => {
      const acc = igAccounts.find((x) => x.id === id);
      draft.source = acc ? { id: acc.id, login: acc.username, name: acc.username, url: `https://www.instagram.com/${acc.username}/`, avatar: acc.avatar || null } : null;
      drawPreview();
    };
    const igSel = selectEl(igAccounts.length ? igAccounts.map((x) => [x.id, `@${x.username}`]) : [['', 'No account connected yet']], (draft.platform === 'instagram' ? draft.source?.id : igAccounts[0]?.id) || '', setIgSource);
    const resolve = async () => {
      if (draft.platform === 'instagram') {
        setIgSource(igSel.value);
        if (!draft.source) throw new Error('Connect your Instagram account first (Accounts, on the Social alerts page).');
        return;
      }
      if (!sourceInput.value.trim()) throw new Error({ youtube: 'Paste the YouTube channel link.', twitch: 'Enter the Twitch channel.', github: 'Paste the GitHub link.', tiktok: 'Enter the TikTok account.' }[draft.platform]);
      resolved.textContent = 'Checking…';
      try {
        draft.source = await api('social:resolve', draft.platform, sourceInput.value.trim());
        resolved.textContent = found(draft.source);
      } catch (err) {
        resolved.textContent = '';
        throw err;
      } finally {
        githubParts();
        drawPreview();
      }
    };
    const checkBtn = h('button', { class: 'btn' }, icon('search'), 'Check');
    checkBtn.addEventListener('click', withBusy(checkBtn, resolve));
    const mine = h('button', { class: 'btn ghost', onclick: () => { sourceInput.value = d.twitch.account.login; draft.source = null; resolved.textContent = ''; drawPreview(); } }, 'My channel');

    // Where to post: a channel in this server.
    const guildSel = selectEl([[draft.guildId, guildName]], draft.guildId);
    const channelSel = selectEl([['', 'Loading channels…']], '');
    const mentionSel = selectEl([['none', 'No ping']], draft.mention);
    channelSel.addEventListener('change', () => { draft.channelId = channelSel.value; });
    mentionSel.addEventListener('change', () => { draft.mention = mentionSel.value; drawPreview(); });
    const options = (sel, list, value) => {
      sel.replaceChildren(...list.map(([v, label]) => h('option', { value: v }, label)));
      sel.value = list.some(([v]) => v === value) ? value : list[0]?.[0] || '';
    };
    const loadChannels = async () => {
      if (!guildSel.value) {
        options(channelSel, [['', 'Pick a server first']], '');
        options(mentionSel, [['none', 'No ping']], 'none');
        return;
      }
      options(channelSel, [['', 'Loading channels…']], '');
      try {
        const [channels, roleList] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${guildSel.value}/channels`), rest(draft.botId, 'GET', `/guilds/${guildSel.value}/roles`)]);
        const textual = channels.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
        options(channelSel, [['', 'Pick a channel…'], ...textual.map((c) => [c.id, `#${c.name}${c.type === 5 ? ' (announcements)' : ''}`])], draft.channelId);
        roles = roleList.filter((r) => r.id !== guildSel.value && !r.managed).sort((a, b) => b.position - a.position);
        options(mentionSel, [['none', 'No ping'], ['everyone', '@everyone'], ['here', '@here (online members)'], ...roles.map((r) => [r.id, `@${r.name}`])], draft.mention);
      } catch (err) {
        options(channelSel, [['', `Couldn't load channels: ${err.message}`]], '');
      }
      draft.channelId = channelSel.value;
      draft.mention = mentionSel.value;
      drawPreview();
    };

    const message = h('textarea', { class: 'textarea', rows: 3, maxlength: 1000, placeholder: d.defaults[draft.platform] }, draft.message || '');
    message.addEventListener('input', () => drawPreviewSoon());
    const messageHint = h('div', { class: 'hint' });
    const messageField = field('Message', message, messageHint);
    const messageLabel = messageField.querySelector('label');
    const watchLabel = h('label', null, 'Channel to watch');
    let shorts = draft.shorts !== false;
    const shortsRow = h('div', null, switchEl(shorts, (v) => (shorts = v), 'Include Shorts'));

    // GitHub: what to post for. New repos only work for an account (a repo can't make more repos).
    const repoMessage = h('textarea', { class: 'textarea', rows: 2, maxlength: 1000, placeholder: d.defaults.githubRepo }, draft.repoMessage || '');
    repoMessage.addEventListener('input', () => drawPreviewSoon());
    const repoMessageField = field('Message for new repos', repoMessage, 'Leave empty for the message shown. You can use {name} (the repo) and {url}.');
    const reposHint = h('div', { class: 'hint' }, 'Only for a whole account: paste github.com/you instead of a repo link to get these.');
    const reposSwitch = switchEl(draft.events.repos, (v) => {
      draft.events.repos = v;
      githubParts();
      drawPreview();
    }, 'New repos (when they make one, or make one public)');
    const githubRow = h(
      'div',
      { class: 'so-github' },
      h('div', { class: 'label' }, 'Post when there are'),
      switchEl(draft.events.releases, (v) => { draft.events.releases = v; drawPreview(); }, 'New releases'),
      reposSwitch,
      reposHint,
    );
    function githubParts() {
      const github = draft.platform === 'github';
      const forRepo = draft.source?.kind === 'repo';
      githubRow.style.display = github ? '' : 'none';
      reposSwitch.querySelector('input').disabled = forRepo;
      reposHint.style.display = github && forRepo ? '' : 'none';
      repoMessageField.style.display = github && !forRepo && draft.events.repos ? '' : 'none';
    }
    const twitchWarning = h('div', { class: 'callout warn' }, icon('alert'), h('div', null, 'Twitch alerts need you to log in with Twitch first (Accounts, on the Social alerts page).'));
    const connectInstagram = () => {
      document.querySelector('#modal-root .modal-backdrop:last-child .modal')?.closeModal();
      SocialPage.showInstagramBox();
    };
    const instagramWarning = h(
      'div',
      { class: 'callout warn' },
      icon('alert'),
      h('div', { class: 'grow' }, 'Connect your Instagram account first. Instagram only lets the app see accounts you connect.', h('div', { style: { marginTop: '8px' } }, h('button', { class: 'btn sm', onclick: connectInstagram }, icon('instagram'), 'Connect Instagram'))),
    );
    const sourceRow = h('div', { class: 'stack', style: { gap: '6px' } }, h('div', { class: 'so-source' }, sourceInput, checkBtn, mine), resolved);

    // The platform, picked from a row of tiles.
    const picker = h('div', { class: 'so-pick', role: 'radiogroup', 'aria-label': 'Platform' });
    const platformParts = () => {
      const p = PLATFORMS[draft.platform];
      for (const btn of picker.children) {
        const on = btn.dataset.platform === draft.platform;
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-checked', String(on));
      }
      sourceInput.placeholder = p.placeholder;
      message.placeholder = d.defaults[draft.platform];
      messageHint.textContent = {
        twitch: "Leave empty for the message shown. You can use {name}, {title}, {url} and {game}. Twitch alerts also get a card with the stream title, game and preview, so you don't need {url}.",
        youtube: "Leave empty for the message shown. You can use {name}, {title} and {url}. A {url} shows YouTube's video preview.",
        github: "Leave empty for the message shown. You can use {name} (the repo), {title} (the release) and {url}. A {url} shows GitHub's preview of the release.",
        tiktok: "Leave empty for the message shown. You can use {name}, {title} (the caption) and {url}. TikTok alerts also get a card with the caption and cover, so you don't need {url}.",
        instagram: "Leave empty for the message shown. You can use {name}, {title} (the caption) and {url}. Instagram alerts also get a card with the caption and picture, so you don't need {url}.",
      }[draft.platform];
      messageLabel.textContent = draft.platform === 'github' ? 'Message for releases' : 'Message';
      watchLabel.textContent = { github: 'Account or repo to watch', tiktok: 'Account to watch', instagram: 'Your Instagram account' }[draft.platform] || 'Channel to watch';
      const ig = draft.platform === 'instagram';
      sourceRow.style.display = ig ? 'none' : '';
      igSel.style.display = ig ? '' : 'none';
      instagramWarning.style.display = ig && !igAccounts.length ? '' : 'none';
      shortsRow.style.display = draft.platform === 'youtube' ? '' : 'none';
      mine.style.display = draft.platform === 'twitch' && d.twitch.account ? '' : 'none';
      twitchWarning.style.display = draft.platform === 'twitch' && !d.twitch.loggedIn ? '' : 'none';
      githubParts();
      drawPreview();
    };
    for (const [key, p] of Object.entries(PLATFORMS)) {
      const btn = h('button', { type: 'button', class: `so-pick-btn ${key}`, role: 'radio', 'data-platform': key }, h('span', { class: `so-icon ${key}` }, icon(p.icon)), h('b', null, p.name), h('small', null, p.pick));
      btn.addEventListener('click', () => {
        if (draft.platform === key) return;
        draft.platform = key;
        draft.source = null;
        sourceInput.value = '';
        resolved.textContent = '';
        if (key === 'instagram') setIgSource(igSel.value);
        platformParts();
      });
      picker.append(btn);
    }

    /* Preview: the alert as it's posted, with a made-up post (src/main/social.js builds the real one). */
    const preview = h('div', { class: 'rr-preview so-preview' });
    let previewTimer;
    function drawPreviewSoon() {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(drawPreview, 120);
    }
    function drawPreview() {
      const platform = draft.platform;
      const sample = SOCIAL_SAMPLES[platform];
      const src = draft.source;
      const login = src?.login || (platform === 'twitch' ? 'streamer' : sample.name);
      const name = platform === 'github' ? (src?.kind === 'repo' ? src.name.split('/').pop() : 'repo') : src?.name || sample.name;
      const url = platform === 'twitch' ? `https://www.twitch.tv/${login}` : platform === 'github' && src ? `${src.url}${src.kind === 'repo' ? '/releases/tag/v2.0.0' : '/repo/releases/tag/v2.0.0'}` : sample.url;
      const vals = { name, title: sample.title, url, game: sample.game || '' };
      const fill = (template) => String(template).replace(/\{(name|title|url|game)\}/g, (_, key) => vals[key] ?? '');
      const prefix = draft.mention === 'everyone' || draft.mention === 'here' ? `@${draft.mention} ` : /^\d{15,21}$/.test(String(draft.mention || '')) ? `<@&${draft.mention}> ` : '';
      const colour = SOCIAL_COLORS[platform];
      const shot = (ic) => h('div', { class: 'so-shot' }, icon(ic));
      const card = (...kids) => h('div', { class: 'rr-embed ann-embed', style: { borderLeftColor: colour } }, kids);
      const text = (template, v = vals) => h('div', { class: 'rr-text' }, discordText(prefix + String(template).replace(/\{(name|title|url|game)\}/g, (_, key) => v[key] ?? ''), { roles }));

      const parts = [FeatureKit.author(App.bot(draft.botId))];
      const template = message.value.trim() || d.defaults[platform] || '';
      if (platform === 'twitch') {
        parts.push(
          text(template),
          card(
            h('div', { class: 'ann-author' }, `${name} is live on Twitch`),
            h('div', { class: 'rr-title ann-link' }, sample.title),
            h('div', { class: 'ann-fields' }, h('div', { class: 'inline' }, h('b', null, 'Playing'), h('div', null, sample.game)), h('div', { class: 'inline' }, h('b', null, 'Viewers'), h('div', null, '42'))),
            shot('twitch'),
            h('div', { class: 'ann-foot' }, 'Today at 12:00'),
          ),
        );
      } else if (platform === 'tiktok' || platform === 'instagram') {
        const tiktok = platform === 'tiktok';
        parts.push(
          text(template),
          card(
            h('div', { class: 'ann-author' }, tiktok ? `${name} on TikTok` : `@${login} on Instagram`),
            h('div', { class: 'rr-title ann-link' }, tiktok ? 'New TikTok' : 'New post'),
            h('div', { class: 'rr-text' }, sample.title),
            shot(platform),
            h('div', { class: 'ann-foot' }, `${tiktok ? 'TikTok' : 'Instagram'} • Today at 12:00`),
          ),
        );
      } else if (platform === 'youtube') {
        const filled = fill(template);
        parts.push(text(template));
        // A YouTube link unfurls into Discord's own video preview.
        if (filled.includes(url)) parts.push(card(h('div', { class: 'ann-foot' }, 'YouTube'), h('div', { class: 'ann-author' }, name), h('div', { class: 'rr-title ann-link' }, sample.title), shot('youtube')));
      } else {
        const releases = draft.events.releases !== false;
        const repos = src?.kind !== 'repo' && draft.events.repos !== false;
        if (releases) {
          if (repos) parts.push(h('div', { class: 'so-preview-cap' }, 'A new release'));
          parts.push(text(template));
          if (fill(template).includes(url)) parts.push(card(h('div', { class: 'ann-foot' }, 'GitHub'), h('div', { class: 'rr-title ann-link' }, `Release ${sample.title} · ${src?.kind === 'repo' ? src.name : `${src?.name || 'you'}/repo`}`)));
        }
        if (repos) {
          const repoUrl = `https://github.com/${src?.name || 'you'}/repo`;
          if (releases) parts.push(h('div', { class: 'so-preview-cap' }, 'A new repo'));
          parts.push(text(repoMessage.value.trim() || d.defaults.githubRepo || '', { ...vals, name: 'repo', url: repoUrl }));
        }
        if (!releases && !repos) parts.push(h('div', { class: 'ann-preview-empty' }, 'Turn on releases or new repos to post something.'));
      }
      preview.replaceChildren(...parts);
    }

    loadChannels();
    platformParts();

    const form = [
      FeatureKit.section(
        { icon: 'eye', title: 'What to watch' },
        picker,
        twitchWarning,
        instagramWarning,
        h('div', { class: 'field' }, watchLabel, sourceRow, igSel),
        githubRow,
        shortsRow,
      ),
      FeatureKit.section({ icon: 'hash', title: 'Where it posts' }, FeatureKit.where(draft.botId, draft.guildId, guildName), FeatureKit.pair(field('Channel', channelSel), field('Ping', mentionSel))),
      FeatureKit.section({ icon: 'type', title: 'Message' }, messageField, repoMessageField),
    ];

    return openModal({
      title: alert ? `Edit alert for ${alert.source.name}` : 'New social alert',
      wide: 'xl',
      body: FeatureKit.editor('social', form, FeatureKit.previewCol('Preview (a made-up post)', preview, 'The real post uses the title, picture and link of what was posted.')),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: alert ? 'Save' : 'Add alert',
          kind: 'primary',
          icon: 'check',
          onClick: async () => {
            if (!draft.source) await resolve();
            if (!guildSel.value || !channelSel.value) throw new Error('Pick the channel to post in.');
            const channelName = (channelSel.selectedOptions[0]?.textContent || '').replace(/^#/, '').replace(/ \(announcements\)$/, '');
            const mentionName = mentionSel.selectedOptions[0]?.textContent || '';
            SocialPage.data = await api('social:saveAlert', { ...draft, guildId: guildSel.value, guildName: guildSel.selectedOptions[0]?.textContent || guildName, channelId: channelSel.value, channelName, mention: mentionSel.value, mentionName, message: message.value.trim(), repoMessage: repoMessage.value.trim(), shorts });
            toast(alert ? 'Alert saved' : `Alert added for ${draft.source.name}`);
            SocialPage.changed();
          },
        },
      ],
    });
  },
};

// The main process checked the feeds: refresh the statuses if the page is open.
onEvent('social:changed', () => {
  if (App.route.page !== 'social' || document.querySelector('#modal-root .modal')) return;
  api('social:get')
    .then((data) => {
      if (JSON.stringify(data) === JSON.stringify(SocialPage.data)) return; // nothing new to show
      SocialPage.data = data;
      SocialPage.rerender();
    })
    .catch(() => {});
});
