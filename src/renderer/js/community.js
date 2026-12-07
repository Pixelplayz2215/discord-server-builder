// Community: the features that run in your servers (welcome cards, auto roles, level up, reaction
// roles, tickets, announcements, giveaways, polls, server stats and social alerts). In v2 they're
// listed in the sidebar for the server you picked (App.current), each with its own colour
// (--f-<id> in css/base.css), and every page shows that server's settings first.

const COMMUNITY_PAGES = [
  ['welcome', 'Welcome & goodbye', 'door', 'Cards when members join or leave'],
  ['autoroles', 'Auto roles', 'userPlus', 'Roles on join, and a Verify button'],
  ['levels', 'Level up', 'trophy', 'XP for chatting, and level roles'],
  ['translate', 'Auto-translate', 'languages', 'Translate messages in other languages'],
  ['reactionroles', 'Reaction roles', 'smile', 'Roles members pick by reacting'],
  ['tickets', 'Tickets', 'ticket', 'Private support channels'],
  ['announce', 'Announcements', 'post', 'Build, schedule and repeat posts'],
  ['giveaways', 'Giveaways', 'gift', 'Prizes with winners picked for you'],
  ['polls', 'Polls', 'poll', 'Votes with coloured bars'],
  ['stats', 'Server stats', 'stats', 'Live member, bot and role counts'],
  ['social', 'Social alerts', 'megaphone', 'YouTube, Twitch, TikTok, Instagram and GitHub releases'],
];

const Community = {
  // The page the sidebar opened last.
  get last() {
    try {
      const saved = localStorage.getItem('community-page');
      if (Community.has(saved)) return saved;
    } catch {
      // storage unavailable: start at the first page
    }
    return COMMUNITY_PAGES[0][0];
  },

  has(page) {
    return COMMUNITY_PAGES.some(([p]) => p === page);
  },

  label(page) {
    return COMMUNITY_PAGES.find(([p]) => p === page)?.[1] || '';
  },

  hint(page) {
    return COMMUNITY_PAGES.find(([p]) => p === page)?.[3] || '';
  },

  icon(page) {
    return COMMUNITY_PAGES.find(([p]) => p === page)?.[2] || 'grid';
  },

  // The server the Community pages are about: { botId, guildId, name } (App.current), or null when
  // no server is picked or it belongs to a moderator account (Community needs the bot's own token).
  scope() {
    const cur = App.current;
    if (!cur || App.isMod(cur.botId)) return null;
    return cur;
  },

  // Whether a page's item (a server's settings, an alert, a panel…) is in the current server.
  inScope(item) {
    const s = Community.scope();
    return !!s && item?.botId === s.botId && item?.guildId === s.guildId;
  },

  // Where these run: in this app, or around the clock on the bot's mod portal (24/7).
  note() {
    const s = Community.scope();
    if (!s) return null;
    const bot = App.bot(s.botId);
    if (bot?.always?.on) return h('span', { class: 'badge ok' }, icon('check'), 'Runs 24/7 on your mod portal');
    return h('span', { class: 'badge', title: 'Turn on Run 24/7 on Bots & setup to keep these going when your PC is off' }, 'Runs while this app is open');
  },

  // A page's header: its coloured icon, title, what it does, where it runs, and its own buttons.
  header(page, description, ...actions) {
    return h(
      'div',
      { class: 'settings-head' },
      h('div', { class: 'page-icon' }, icon(Community.icon(page))),
      h(
        'div',
        { class: 'grow' },
        h('div', { class: 'row wrap', style: { gap: '8px' } }, h('span', { class: 'eyebrow' }, Community.scope()?.name || 'Community'), Community.note()),
        h('h1', null, Community.label(page)),
        description ? h('p', { class: 'muted', style: { marginTop: '6px' } }, description) : null,
      ),
      actions.length ? h('div', { class: 'row wrap' }, ...actions) : null,
    );
  },

  // Shown instead of a page when no server is picked.
  pickServer(page) {
    return h(
      'div',
      { class: 'card' },
      h(
        'div',
        { class: 'empty' },
        icon(Community.icon(page)),
        h('h3', null, App.bots.some((b) => b.type !== 'mod') ? 'Pick a server first' : 'Connect a bot first'),
        h('p', null, App.bots.some((b) => b.type !== 'mod') ? `${Community.label(page)} is set up per server. Pick one at the top of the sidebar.` : 'Community features run on your own bot. Add one with its token on Bots & setup.'),
        App.bots.some((b) => b.type !== 'mod') ? h('button', { class: 'btn primary', onclick: () => Switcher.open() }, icon('server'), 'Pick a server') : h('button', { class: 'btn primary', onclick: () => App.go({ page: 'home' }) }, icon('plus'), 'Add a bot'),
      ),
    );
  },

  render(page) {
    try {
      localStorage.setItem('community-page', page);
    } catch {
      // not remembered this time
    }
    const pages = { welcome: WelcomePage, autoroles: AutoRolesPage, levels: LevelsPage, translate: TranslatePage, announce: AnnouncePage, giveaways: GiveawaysPage, reactionroles: ReactionRolesPage, tickets: TicketsPage, polls: PollsPage, stats: StatsPage, social: SocialPage };
    const el = h('div', { class: 'community-page', 'data-page': page }, pages[page].render());
    el.style.setProperty('--feature', `var(--f-${page})`);
    return el;
  },
};
