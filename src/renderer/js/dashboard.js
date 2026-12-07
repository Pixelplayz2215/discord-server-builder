// A server's dashboard, the first page you see for it: the server at a glance in a hero tile, a tile
// for every Community feature in its own colour (on or off, a number worth knowing, a problem), what
// needs attention, and shortcuts to the server's own pages. Opened from the sidebar (App.openServer).

const DashboardPage = {
  render(ctx, summary) {
    const { srv } = ctx;
    const g = srv.guild || summary;
    const status = App.statusOf(ctx.botId, ctx.guildId);
    if (!status && !ctx.mod) App.loadStatus(ctx.botId, ctx.guildId);
    const bot = ctx.bot;
    const owner = !ctx.mod;
    const always = owner && bot.always?.on;

    const refresh = h('button', { class: 'btn sm hero-btn', title: 'Reload server data' }, icon('refresh'), 'Refresh');
    refresh.addEventListener('click', () => {
      srv.guild = null;
      ServerPage.loadCore(ctx.botId, ctx.guildId);
      App.loadStatus(ctx.botId, ctx.guildId);
      App.renderMain();
    });

    const facts = [];
    if (g.premium_tier) facts.push(`Boost level ${g.premium_tier}`);
    if (g.features?.includes('COMMUNITY')) facts.push('Community server');
    if (srv.channels) facts.push(`${fmtNum(srv.channels.length)} channels`);
    if (srv.roles) facts.push(`${fmtNum(srv.roles.length - 1)} roles`);

    const hero = h(
      'section',
      { class: 'dash-hero' },
      h(
        'div',
        { class: 'dash-hero-main' },
        h('div', { class: 'dash-hero-top' }, guildIcon(g, 44), h('span', { class: 'dash-pill' }, always ? 'Running 24/7' : owner ? 'Runs while this app is open' : 'You moderate here')),
        h('h1', { class: 'ellipsis' }, g.name || 'Server'),
        h('p', null, facts.length ? facts.join(' · ') : `Via ${displayName(bot)}`),
        h(
          'div',
          { class: 'row wrap', style: { marginTop: 'auto' } },
          h('button', { class: 'btn sm hero-btn solid', onclick: () => openExternal(`https://discord.com/channels/${ctx.guildId}`) }, icon('external'), 'Open in Discord'),
          refresh,
          owner ? h('button', { class: 'btn sm hero-btn', onclick: () => App.go({ page: 'announce' }) }, icon('post'), 'Announcements') : null,
        ),
      ),
      h(
        'div',
        { class: 'dash-hero-nums' },
        h('div', null, h('span', { class: 'num' }, g.approximate_member_count != null ? fmtNum(g.approximate_member_count) : '—'), h('small', null, 'members')),
        h('div', null, h('span', { class: 'num' }, g.approximate_presence_count != null ? fmtNum(g.approximate_presence_count) : '—'), h('small', null, 'online now')),
      ),
    );

    const parts = [hero];

    // Problems first, each linking to the page that fixes it.
    const problems = owner && status ? COMMUNITY_PAGES.filter(([id]) => status.features[id]?.problem).map(([id, label]) => [id, label, status.features[id].problem]) : [];
    if (problems.length) {
      parts.push(
        h(
          'section',
          { class: 'dash-attention' },
          h('div', { class: 'row' }, icon('alert'), h('b', null, `${problems.length} thing${problems.length === 1 ? '' : 's'} need${problems.length === 1 ? 's' : ''} a look`)),
          problems.map(([id, label, problem]) => h('button', { class: 'dash-problem', onclick: () => App.go({ page: id }) }, h('span', { class: 'dash-problem-name', style: { color: `var(--f-${id})` } }, label), h('span', { class: 'grow ellipsis' }, problem), icon('arrowRight'))),
        ),
      );
    }

    if (owner) {
      parts.push(h('div', { class: 'dash-label' }, h('h2', null, 'Community'), h('span', { class: 'subtle' }, 'Click a tile to set it up or change it')));
      const tiles = status ? DashboardPage.tiles(status.features) : COMMUNITY_PAGES.map(() => h('div', { class: 'skeleton dash-skel' }));
      parts.push(h('section', { class: 'bento' }, tiles));
    }

    parts.push(h('div', { class: 'dash-label' }, h('h2', null, 'Server'), h('span', { class: 'subtle' }, owner ? 'Members, moderation and your server’s layout' : 'What you can do here as a moderator')));
    parts.push(h('section', { class: 'dash-links' }, DashboardPage.serverLinks(ctx, g)));

    return h('div', { class: 'dash' }, parts);
  },

  // One tile per Community feature: what it's doing in this server.
  tiles(f) {
    const n = fmtNum;
    const plural = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
    const info = {
      levels: (s) => (s.on ? [n(s.members), `member${s.members === 1 ? '' : 's'} with XP · ${plural(s.milestones, 'level role')}`] : [s.set ? 'Paused' : 'Off', 'XP for chatting and a role for each level']),
      welcome: (s) => (s.on ? ['On', [s.welcome ? 'Welcome cards' : null, s.goodbye ? 'goodbyes' : null].filter(Boolean).join(' and ')] : ['Off', 'A card when someone joins or leaves']),
      social: (s) => (s.on ? [n(s.count), `${s.count === 1 ? 'alert' : 'alerts'}: ${s.platforms.map((p) => ({ youtube: 'YouTube', twitch: 'Twitch', tiktok: 'TikTok', instagram: 'Instagram', github: 'GitHub' })[p] || p).join(', ')}`] : ['None', 'Post new videos, streams and releases']),
      announce: (s) => (s.count ? [n(s.scheduled), `scheduled · ${plural(s.count, 'saved announcement')}`] : ['None', 'Build, schedule and repeat posts']),
      giveaways: (s) => (s.running ? [n(s.running), `running now · ${plural(s.count, 'giveaway')} in all`] : [s.count ? '0' : 'None', s.count ? 'running now' : 'Prizes with winners picked for you']),
      polls: (s) => (s.open ? [n(s.open), `open · ${plural(s.count, 'poll')} in all`] : [s.count ? '0' : 'None', s.count ? 'open polls' : 'Votes with coloured bars']),
      tickets: (s) => (s.count ? [n(s.count), s.count === 1 ? 'ticket panel' : 'ticket panels'] : ['None', 'Private support channels']),
      reactionroles: (s) => (s.count ? [n(s.count), s.count === 1 ? 'reaction role message' : 'reaction role messages'] : ['None', 'Roles members pick by reacting']),
      autoroles: (s) => (s.on ? ['On', [s.roles ? plural(s.roles, 'role') + ' on join' : null, s.verify ? 'Verify button' : null].filter(Boolean).join(' · ')] : ['Off', 'Roles on join, and a Verify button']),
      stats: (s) => (s.on ? ['On', 'Live counter channels'] : ['Off', 'Live member, bot and role counts']),
      logs: (s) => (s.on ? ['On', 'Joins, bans, edits and more in a log channel'] : ['Off', 'Post what happens to a log channel']),
      translate: (s) => (s.on ? ['On', 'Messages in other languages get a translation'] : [s.set ? 'Paused' : 'Off', 'Translate messages in other languages']),
    };
    const isOn = (id, s) => !!s.on || (['announce', 'tickets', 'reactionroles'].includes(id) && s.count > 0);
    // (Server logs is under the Server section's Logs link, which keeps this grid even.)
    const order = ['levels', 'welcome', 'social', 'announce', 'giveaways', 'polls', 'tickets', 'reactionroles', 'autoroles', 'translate', 'stats'];
    // The big tile is the first feature that's on (Level up when none is).
    const big = order.find((id) => id !== 'logs' && isOn(id, f[id] || {})) || 'levels';
    return [big, ...order.filter((id) => id !== big)].map((id) => {
      const s = f[id] || {};
      const [value, sub] = info[id](s);
      const on = isOn(id, s);
      const open = () => (id === 'logs' ? App.openServer(App.current.botId, App.current.guildId, 'audit') : App.go({ page: id }));
      const tile = h(
        'button',
        { class: `tile ${on ? 'on' : 'off'} ${s.problem ? 'problem' : ''} ${id === big ? 'big' : ''}`, onclick: open, title: s.problem || '' },
        h('div', { class: 'tile-top' }, h('span', { class: 'tile-icon' }, icon(id === 'logs' ? 'list' : Community.icon(id))), h('span', { class: 'tile-name' }, id === 'logs' ? 'Server logs' : Community.label(id)), s.problem ? h('span', { class: 'tile-flag' }, icon('alert')) : on ? h('span', { class: 'tile-state' }, 'On') : null),
        h('div', { class: 'tile-value num' }, value),
        h('div', { class: 'tile-sub' }, sub || (on ? '' : 'Not set up')),
        on ? null : h('span', { class: 'tile-cta' }, 'Set up', icon('arrowRight')),
      );
      tile.style.setProperty('--feature', id === 'logs' ? 'var(--accent-mid)' : `var(--f-${id})`);
      return tile;
    });
  },

  // The server's own pages, as tiles with what's in them.
  serverLinks(ctx, g) {
    const { srv } = ctx;
    const bits = srv.guild ? ServerPage.perms(ctx) : null;
    const admin = bits != null && ServerPage.can(bits, PERM.ADMINISTRATOR);
    const link = (tab, ic, label, text) => h('button', { class: 'dash-link', onclick: () => App.openServer(ctx.botId, ctx.guildId, tab) }, h('span', { class: 'dash-link-icon' }, icon(ic)), h('span', { class: 'grow' }, h('b', null, label), h('small', null, text)), icon('arrowRight'));
    return [
      link('members', 'users', 'Members', g.approximate_member_count != null ? `${fmtNum(g.approximate_member_count)} members to browse, time out, kick or ban` : 'Browse and moderate members'),
      link('moderation', 'shield', 'Safety', ctx.mod ? 'Bans, cases and quick actions' : 'Bans, raid tools and AutoMod'),
      link('channels', 'hash', 'Channels', srv.channels ? `${fmtNum(srv.channels.length)} channels: lock, slowmode, permissions` : 'Lock, slowmode and permissions'),
      link('overview', 'server', 'Roles & info', srv.roles ? `${fmtNum(srv.roles.length - 1)} roles, and the server's details` : "Roles, and the server's details"),
      ctx.mod ? null : link('builder', 'hammer', 'Build & backups', 'Templates, the builder, and backups'),
      link('audit', 'list', 'Logs', 'Server logs and the audit log'),
      ctx.mod || bits == null
        ? null
        : h(
            'button',
            { class: `dash-link ${admin ? '' : 'warn'}`, onclick: () => App.openBot(ctx.botId) },
            h('span', { class: 'dash-link-icon' }, icon(admin ? 'check' : 'alert')),
            h('span', { class: 'grow' }, h('b', null, admin ? 'Bot is Administrator' : 'Bot has limited permissions'), h('small', null, admin ? 'Every feature can work here' : 'Some features may not work: re-invite it with the link on its page')),
            icon('arrowRight'),
          ),
    ];
  },
};
