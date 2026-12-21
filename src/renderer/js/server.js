// A server's pages (v2): the page header, and the Roles & info / Members / Moderation / Channels / Logs
// tabs. The Raid, AutoMod and Backups tabs live in raid.js, automod.js and backups.js; the sidebar
// (SERVER_NAV in js/app.js) is the tab bar. Styles: css/pages/server.css (classes start with srv-).

// The sections: [id, label, icon, the tabs inside]. A section of more than one shows a segmented
// switcher under the page header. view.tab is always the inner tab.
const SERVER_TAB_GROUPS = [
  ['overview', 'Roles & info', 'server', ['overview']],
  ['members', 'Members', 'users', ['members']],
  ['safety', 'Safety', 'shield', ['moderation', 'raid', 'automod']],
  ['channels', 'Channels', 'hash', ['channels']],
  ['build', 'Build & backups', 'hammer', ['builder', 'backups']],
  ['audit', 'Logs', 'list', ['audit']],
];
// One line under each section's title: what it is for.
const SECTION_ABOUT = {
  overview: "The server's details, what the bot is allowed to do here, and every role.",
  members: 'Find anyone, see their roles and history, and moderate one or many at once.',
  safety: "Bans and kicks, raid tools and Discord's own AutoMod.",
  channels: 'Every channel by category: lock, slowmode, permissions, messages.',
  build: 'Lay out roles and channels from a template, and keep backups of the server.',
  audit: "What the bot posts to your log channel, and Discord's own record of changes.",
};
const SECTION_ABOUT_MOD = { safety: 'Bans and kicks, quick actions by user ID, and raid tools.' };
const SUB_TABS = { moderation: ['Moderation', 'shield'], raid: ['Raid tools', 'siren'], automod: ['AutoMod', 'bot'], builder: ['Builder', 'hammer'], backups: ['Backups', 'archive'] };
// Tabs that need the bot token itself; moderators signed in through a portal don't see them.
const OWNER_TABS = new Set(['builder', 'automod', 'backups']);
const tabGroupOf = (tab) => SERVER_TAB_GROUPS.find(([, , , tabs]) => tabs.includes(tab)) || SERVER_TAB_GROUPS[0];
const shownTabs = (ctx, tabs) => tabs.filter((t) => !(ctx.mod && OWNER_TABS.has(t)));

const TIMEOUT_OPTIONS = [
  ['60', '60 seconds'],
  ['300', '5 minutes'],
  ['600', '10 minutes'],
  ['3600', '1 hour'],
  ['86400', '1 day'],
  ['604800', '1 week'],
  ['2419200', '28 days (max)'],
];
const SLOWMODE_OPTIONS = [['0', 'Off'], ['5', '5s'], ['10', '10s'], ['30', '30s'], ['60', '1m'], ['300', '5m'], ['900', '15m'], ['3600', '1h'], ['21600', '6h']];
const VERIFICATION = ['None', 'Low', 'Medium', 'High', 'Highest'];
const isVoice = (type) => type === 2 || type === 13;
const isSnowflake = (v) => /^\d{15,21}$/.test(String(v).trim());

const ServerPage = {
  ctx(bot, view) {
    const guildId = view.guildId;
    return {
      bot,
      botId: bot.id,
      // A moderator signed in through a mod portal: owner-only tools are hidden, and "bot" member
      // lookups (srv.botMember) resolve to the moderator themself, so permissions shown are theirs.
      mod: bot.type === 'mod',
      view,
      guildId,
      srv: App.server(bot.id, guildId),
      rerender: () => ServerPage.refreshTab(bot.id, guildId),
    };
  },

  render(bot, view) {
    const ctx = ServerPage.ctx(bot, view);
    const { srv } = ctx;
    if (!srv.guild && !srv.loading && !srv.error) ServerPage.loadCore(bot.id, ctx.guildId);
    const summary = view.guilds?.find((g) => g.id === ctx.guildId) || { id: ctx.guildId, name: 'Server' };
    // v2: the server's dashboard (js/dashboard.js) is its first page.
    if (view.tab === 'dashboard') return DashboardPage.render(ctx, summary);
    const content = h('div', { class: 'content srv-body', id: 'tab-content' });
    ServerPage.fillTab(ctx, content);
    return h('div', { class: 'srv-page' }, ServerPage.hero(ctx, summary), content);
  },

  tabs() {
    return { overview: OverviewTab, members: MembersTab, moderation: ModerationTab, raid: RaidTab, automod: AutoModTab, channels: ChannelsTab, builder: Builder, backups: BackupsTab, audit: AuditTab };
  },

  async loadCore(botId, guildId) {
    const srv = App.server(botId, guildId);
    srv.loading = true;
    try {
      const [guild, channels, roles, botMember] = await Promise.all([
        rest(botId, 'GET', `/guilds/${guildId}`, { query: { with_counts: true } }),
        rest(botId, 'GET', `/guilds/${guildId}/channels`),
        rest(botId, 'GET', `/guilds/${guildId}/roles`),
        rest(botId, 'GET', `/guilds/${guildId}/members/${botId}`),
      ]);
      Object.assign(srv, { guild, channels, roles, botMember, error: null });
    } catch (err) {
      srv.error = err.message;
    }
    srv.loading = false;
    if (App.isShowing(botId, guildId)) App.renderMain();
  },

  refreshTab(botId, guildId) {
    if (!App.isShowing(botId, guildId)) return;
    const el = document.getElementById('tab-content');
    const main = document.getElementById('bot-main');
    if (!el || !main) return;
    const scroll = main.scrollTop;
    el.replaceChildren();
    ServerPage.fillTab(ServerPage.ctx(App.bot(botId), App.view(botId)), el);
    main.scrollTop = scroll;
  },

  fillTab(ctx, el) {
    const { srv, view } = ctx;
    if (ctx.mod && OWNER_TABS.has(view.tab)) view.tab = 'overview';
    // A section with several pages remembers the one used last (the sidebar opens that one).
    const [groupId, , , groupTabs] = tabGroupOf(view.tab);
    if (shownTabs(ctx, groupTabs).length > 1) (view.lastTab ||= {})[groupId] = view.tab;
    // A side panel slides in again when you come back to its page.
    if (srv.shownTab !== view.tab) {
      srv.shownTab = view.tab;
      srv.panelKey = null;
    }
    if (srv.error) {
      el.append(
        h(
          'div',
          { class: 'srv-state' },
          h('span', { class: 'srv-icon-tile danger' }, icon('alert')),
          h('div', { class: 'grow' }, h('b', null, 'Could not load this server'), h('p', null, srv.error)),
          h('button', { class: 'btn', onclick: () => { srv.error = null; ServerPage.loadCore(ctx.botId, ctx.guildId); App.renderMain(); } }, icon('refresh'), 'Try again'),
        ),
      );
      return;
    }
    if (!srv.guild) {
      el.append(srvSkeleton(5));
      return;
    }
    (ServerPage.tabs()[view.tab] || OverviewTab).render(ctx, el);
  },

  // The v2 page header: the section's title with the server as context, its key facts, the
  // section's main actions, and (in a section with several pages) a switcher between them.
  hero(ctx, summary) {
    const { srv, view } = ctx;
    const g = srv.guild || summary;
    const bits = srv.guild ? ServerPage.perms(ctx) : null;
    const [groupId, groupLabel, groupIcon, groupTabs] = tabGroupOf(view.tab);
    const nav = typeof SERVER_NAV !== 'undefined' ? SERVER_NAV.find(([id]) => id === groupId) : null;
    const refresh = h('button', { class: 'btn sm ghost', title: 'Load the server again from Discord' }, icon('refresh'), 'Refresh');
    refresh.addEventListener('click', () => {
      for (const key of ['members', 'membersError', 'bans', 'bansError', 'kicks', 'kicksError', 'audit', 'auditError', 'owner']) delete srv[key];
      srv.guild = null;
      ServerPage.loadCore(ctx.botId, ctx.guildId);
      App.renderMain();
    });
    const tab = ServerPage.tabs()[view.tab];
    const actions = srv.guild && tab?.headActions ? tab.headActions(ctx) : [];

    const fact = (value, label, dot) => h('span', { class: 'srv-fact' }, dot ? h('span', { class: `status-dot ${dot}` }) : null, h('b', { class: 'num' }, value), h('span', null, label));
    const channels = srv.channels?.filter((c) => c.type !== 4).length;
    const facts = [
      fact(fmtNum(g.approximate_member_count), 'members'),
      g.approximate_presence_count != null ? fact(fmtNum(g.approximate_presence_count), 'online', 'online') : null,
      srv.channels ? fact(fmtNum(channels), channels === 1 ? 'channel' : 'channels') : null,
      srv.roles ? fact(fmtNum(srv.roles.length - 1), srv.roles.length === 2 ? 'role' : 'roles') : null,
      g.premium_tier ? h('span', { class: 'badge peri' }, icon('sparkle'), `Boost level ${g.premium_tier}`) : null,
      g.features?.includes('COMMUNITY') ? h('span', { class: 'badge gold' }, 'Community') : null,
      ctx.mod
        ? h('span', { class: 'badge peri' }, icon('shield'), 'You moderate here')
        : bits == null
          ? null
          : ServerPage.can(bits, PERM.ADMINISTRATOR)
            ? h('span', { class: 'badge ok' }, icon('check'), 'Bot is Administrator')
            : h('button', { class: 'badge coral srv-badge-btn', title: "Some tools won't work. Re-invite the bot with the link on its page.", onclick: () => App.openBot(ctx.botId) }, icon('alert'), 'Bot has limited permissions'),
    ];

    const inGroup = shownTabs(ctx, groupTabs);
    const subnav =
      inGroup.length > 1
        ? h(
            'div',
            { class: 'seg srv-subnav', role: 'tablist', 'aria-label': nav?.[1] || groupLabel },
            inGroup.map((t) =>
              h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === view.tab), class: `seg-btn ${t === view.tab ? 'active' : ''}`, onclick: () => { view.tab = t; App.renderMain(); } }, icon(SUB_TABS[t][1]), SUB_TABS[t][0]),
            ),
          )
        : null;

    return h(
      'header',
      { class: 'srv-head' },
      h(
        'div',
        { class: 'srv-head-top' },
        h('div', { class: 'page-icon' }, icon(nav?.[2] || groupIcon)),
        h(
          'div',
          { class: 'srv-head-text' },
          h('div', { class: 'srv-crumb' }, guildIcon(g, 18), h('b', { class: 'ellipsis' }, g.name || 'Server'), ctx.mod ? h('span', { class: 'srv-crumb-note' }, '· moderator') : null),
          h('h1', { class: 'ellipsis' }, nav?.[1] || groupLabel),
          h('p', { class: 'srv-head-about' }, (ctx.mod && SECTION_ABOUT_MOD[groupId]) || SECTION_ABOUT[groupId] || ''),
        ),
        h('div', { class: 'srv-head-actions' }, refresh, h('button', { class: 'btn sm', onclick: () => openExternal(`https://discord.com/channels/${ctx.guildId}`) }, icon('external'), 'Open in Discord'), actions),
      ),
      h('div', { class: 'srv-bar' }, h('div', { class: 'srv-facts' }, facts), subnav),
    );
  },

  perms(ctx) {
    const { srv, botId } = ctx;
    if (srv.guild.owner_id === botId) return PERM.ADMINISTRATOR;
    let bits = 0n;
    for (const role of srv.roles) if (role.id === srv.guild.id || srv.botMember.roles.includes(role.id)) bits |= BigInt(role.permissions);
    return bits;
  },

  can(bits, perm) {
    return (bits & PERM.ADMINISTRATOR) !== 0n || (bits & perm) !== 0n;
  },

  botTopPosition(ctx) {
    const { srv } = ctx;
    if (srv.guild.owner_id === ctx.botId) return Infinity;
    return Math.max(0, ...srv.roles.filter((r) => srv.botMember.roles.includes(r.id)).map((r) => r.position));
  },

  roleById(ctx, id) {
    return ctx.srv.roles?.find((r) => r.id === id);
  },

  memberRoles(ctx, member) {
    return member.roles
      .map((id) => ServerPage.roleById(ctx, id))
      .filter(Boolean)
      .sort((a, b) => b.position - a.position);
  },
};

const roleChip = (role) => h('span', { class: 'chip', title: role.name }, h('span', { class: 'dot', style: { background: roleColor(role) } }), h('span', null, role.name));

// The Select / Done button that turns picking several at once on and off (picks: a Set while on).
const pickToggle = (picks, title, toggle) => h('button', { class: `btn sm ${picks ? 'teal' : ''}`, title, onclick: toggle }, icon(picks ? 'check' : 'select'), picks ? 'Done' : 'Select');

/* ---------- v2 building blocks for the server pages ---------- */
// A checkbox for picking a row. Clicking it never opens the row.
function pickBox(checked, onToggle, { disabled = false, title = 'Select', indeterminate = false } = {}) {
  const input = h('input', { type: 'checkbox', checked, disabled, 'aria-label': title });
  input.indeterminate = indeterminate;
  input.addEventListener('change', () => onToggle(input.checked));
  return h('label', { class: 'srv-check', title, onclick: (e) => e.stopPropagation() }, input);
}

// Rows that open something are focusable and open with Enter or Space too.
const rowKeys = (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
    e.preventDefault();
    e.currentTarget.click();
  }
};

// A coloured icon square (kind: '' accent, 'danger', 'ok', 'mid', 'gold').
const iconTile = (name, kind = '') => h('span', { class: `srv-icon-tile ${kind}` }, icon(name));

// A titled section of a side panel or card.
const panelSec = (title, hint, ...children) => h('section', { class: 'srv-panel-sec' }, title ? h('div', { class: 'srv-sec-title' }, title) : null, hint ? h('p', { class: 'srv-sec-hint' }, hint) : null, children);

// Loading rows in the shape of a list.
const srvSkeleton = (rows = 4) => h('div', { class: 'srv-skel' }, Array.from({ length: rows }, () => h('div', { class: 'skeleton' })));

// A side panel (or, in a narrow window, a slide-over) that keeps its scroll position when it is
// drawn again, and only slides in when it opens for something new.
function sidePanel(srv, key, label, ...children) {
  const fresh = srv.panelKey !== key;
  srv.panelKey = key;
  if (fresh) srv.panelScroll = 0;
  const panel = h('aside', { class: `srv-panel ${fresh ? 'enter' : ''}`, 'aria-label': label }, children);
  panel.addEventListener('scroll', () => (srv.panelScroll = panel.scrollTop));
  if (srv.panelScroll) requestAnimationFrame(() => (panel.scrollTop = srv.panelScroll));
  return panel;
}

// The head of a side panel: a picture or icon, a title and a line under it, and a close button.
const panelHead = (media, title, sub, close) =>
  h(
    'div',
    { class: 'srv-panel-head' },
    media,
    h('div', { class: 'grow' }, h('h3', { class: 'ellipsis', title }, title), sub ? h('div', { class: 'srv-panel-sub' }, sub) : null),
    close ? h('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: close }, icon('x')) : null,
  );

/* ======================= Overview ======================= */
const OverviewTab = {
  headActions(ctx) {
    return ctx.mod ? [] : [h('button', { class: 'btn sm primary', onclick: () => OverviewTab.createRole(ctx) }, icon('plus'), 'New role')];
  },

  // A settings page: every role on the left; the server's details, permissions and settings on the right.
  render(ctx, el) {
    el.append(
      h(
        'div',
        { class: 'srv-cq' },
        h(
          'div',
          { class: 'srv-layout' },
          h('div', { class: 'srv-main' }, OverviewTab.rolesCard(ctx)),
          h('div', { class: 'srv-side' }, OverviewTab.infoCard(ctx), OverviewTab.permsCard(ctx), ctx.mod ? null : OverviewTab.settingsCard(ctx)),
        ),
      ),
    );
  },

  infoCard(ctx) {
    const { srv } = ctx;
    const g = srv.guild;
    const ownerEl = h('b', { class: 'ellipsis' }, srv.owner ? displayName(srv.owner) : g.owner_id);
    const ownerSub = h('span', { class: 'ellipsis' }, srv.owner ? `@${srv.owner.username}` : 'Server owner');
    if (!srv.owner) {
      rest(ctx.botId, 'GET', `/users/${g.owner_id}`)
        .then((user) => {
          srv.owner = user;
          ownerEl.textContent = displayName(user);
          ownerSub.textContent = `@${user.username}`;
        })
        .catch(() => {});
    }
    const created = snowflakeDate(g.id);
    const tile = (label, value, sub) => h('div', { class: 'srv-mini' }, h('span', { class: 'srv-mini-label' }, label), h('b', { class: 'ellipsis' }, value), sub ? h('span', { class: 'srv-mini-sub ellipsis' }, sub) : null);
    const features = (g.features || []).map((f) => f.replace(/_/g, ' ').toLowerCase());
    const featureList = h('div', { class: 'srv-tags' });
    const showFeatures = (all) => {
      featureList.replaceChildren(
        ...features.slice(0, all ? features.length : 8).map((f) => h('span', { class: 'srv-tag' }, f)),
        !all && features.length > 8 ? h('button', { class: 'srv-tag more', onclick: () => showFeatures(true) }, `+${features.length - 8} more`) : null,
      );
    };
    showFeatures(false);
    return h(
      'section',
      { class: 'card srv-info' },
      h('div', { class: 'card-head' }, h('h3', null, 'About this server'), h('button', { class: 'btn sm ghost', title: g.id, onclick: () => copyText(g.id, 'Server ID copied') }, icon('copy'), 'Copy ID')),
      g.description ? h('p', { class: 'srv-info-desc' }, g.description) : null,
      h(
        'div',
        { class: 'srv-mini-grid' },
        h('div', { class: 'srv-mini wide' }, h('span', { class: 'srv-mini-label' }, 'Owner'), ownerEl, ownerSub),
        tile('Created', fmtDate(created), fmtRelative(created)),
        tile('Verification', VERIFICATION[g.verification_level] || '—'),
        tile('Boosts', fmtNum(g.premium_subscription_count || 0), `Level ${g.premium_tier || 0}`),
        tile('Language', g.preferred_locale || '—'),
      ),
      h('div', { class: 'srv-sec-title', style: { marginTop: '16px', marginBottom: '8px' } }, 'Features'),
      features.length ? featureList : h('span', { class: 'subtle' }, 'None'),
    );
  },

  permsCard(ctx) {
    const { srv } = ctx;
    const bits = ServerPage.perms(ctx);
    const list = [
      ['Administrator', PERM.ADMINISTRATOR],
      ['Manage Server', PERM.MANAGE_GUILD],
      ['Manage Roles', PERM.MANAGE_ROLES],
      ['Manage Channels', PERM.MANAGE_CHANNELS],
      ['Kick Members', PERM.KICK_MEMBERS],
      ['Ban Members', PERM.BAN_MEMBERS],
      ['Timeout Members', PERM.MODERATE_MEMBERS],
      ['Manage Messages', PERM.MANAGE_MESSAGES],
      ['Manage Nicknames', PERM.MANAGE_NICKNAMES],
      ['View Audit Log', PERM.VIEW_AUDIT_LOG],
    ];
    const has = list.filter(([, p]) => ServerPage.can(bits, p)).length;
    const topRole = srv.roles.filter((r) => srv.botMember.roles.includes(r.id)).sort((a, b) => b.position - a.position)[0];
    return h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, ctx.mod ? 'Your permissions' : 'Bot permissions'), h('span', { class: `badge ${has === list.length ? 'ok' : 'gold'}` }, `${has} of ${list.length}`)),
      h(
        'ul',
        { class: 'srv-perms' },
        list.map(([label, perm]) => {
          const ok = ServerPage.can(bits, perm);
          return h('li', { class: ok ? 'ok' : 'no' }, icon(ok ? 'check' : 'x'), h('span', { class: 'ellipsis' }, label));
        }),
      ),
      h(
        'p',
        { class: 'srv-note' },
        ctx.mod
          ? topRole
            ? ['Your highest role is ', h('b', null, `@${topRole.name}`), '. You can only act on members ranked below it.']
            : 'You have no roles in this server.'
          : topRole
            ? ['Highest bot role: ', h('b', null, `@${topRole.name}`), '. The bot can only manage members and roles below it.']
            : 'The bot has no roles in this server.',
      ),
    );
  },

  rolesCard(ctx) {
    const { srv } = ctx;
    const top = ServerPage.botTopPosition(ctx);
    const roles = srv.roles.filter((r) => r.id !== srv.guild.id).sort((a, b) => b.position - a.position);
    const manageable = (role) => !role.managed && role.position < top;
    // Picking several: owners only, and only roles the bot can manage.
    const picks = ctx.mod ? null : (srv.rolePicks ||= new Set());
    if (picks) for (const id of picks) if (!roles.some((r) => r.id === id && manageable(r))) picks.delete(id);
    const pickable = roles.filter(manageable).map((r) => r.id);
    const action = (label, ic, danger, run) => {
      const btn = h('button', { class: `btn sm ${danger ? 'danger' : ''}`, disabled: !picks.size }, icon(ic), label);
      btn.addEventListener('click', withBusy(btn, run));
      return btn;
    };
    // The highest role of the bot (or of the moderator): everything below it can be managed.
    const ownTop = roles.find((r) => srv.botMember.roles.includes(r.id));

    // How many members have each role, once the member list is loaded.
    let counts = null;
    if (srv.members) {
      counts = new Map();
      for (const m of srv.members) for (const id of m.roles) counts.set(id, (counts.get(id) || 0) + 1);
    }
    const countBtn = srv.members || srv.membersError
      ? null
      : h('button', { class: 'btn sm ghost', disabled: srv.membersLoading, title: 'Loads the member list to count who has each role', onclick: () => { MembersTab.load(ctx); ctx.rerender(); } }, icon('users'), srv.membersLoading ? 'Counting…' : 'Count members');

    const body = h('div');
    const draw = () => {
      const q = (srv.roleQuery || '').trim().toLowerCase();
      const shown = q ? roles.filter((r) => r.name.toLowerCase().includes(q) || r.id === q) : roles;
      const rows = [];
      let dividerDone = !Number.isFinite(top) || !ownTop;
      for (const role of shown) {
        if (!dividerDone && role.position < top) {
          dividerDone = true;
          if (rows.length) rows.push(h('div', { class: 'srv-divider' }, h('span', null, ctx.mod ? 'Below your highest role' : 'Below the bot’s highest role: the bot can manage these')));
        }
        rows.push(OverviewTab.roleRow(ctx, role, { picks, can: manageable(role), counts, isTop: role === ownTop }));
      }
      body.replaceChildren(...(rows.length ? rows : [h('div', { class: 'empty' }, icon('tag'), h('h3', null, q ? 'No roles match' : 'No roles yet'), q ? null : h('p', null, 'Roles group members and give them permissions.'))]));
    };
    draw();

    const allOn = pickable.length > 0 && pickable.every((id) => picks?.has(id));
    return h(
      'section',
      { class: `srv-table srv-roles ${ctx.mod ? 'no-pick' : ''}` },
      h(
        'div',
        { class: 'srv-table-head' },
        h('h3', null, 'Roles', h('span', { class: 'num' }, fmtNum(roles.length))),
        h('div', { class: 'grow' }),
        countBtn,
        h('div', { class: 'srv-search sm' }, searchBox('Find a role…', (v) => { srv.roleQuery = v; draw(); }, srv.roleQuery || '')),
      ),
      h(
        'div',
        { class: 'srv-thead' },
        picks?.size
          ? Bulk.bar(picks, pickable, ctx.rerender, [action('Clone', 'copy', false, () => OverviewTab.cloneRoles(ctx, picks)), action('Delete', 'trash', true, () => OverviewTab.deleteRoles(ctx, picks))])
          : null,
        h(
          'div',
          { class: 'srv-tr srv-th' },
          picks
            ? pickBox(allOn, () => { if (allOn) picks.clear(); else for (const id of pickable) picks.add(id); ctx.rerender(); }, { disabled: !pickable.length, title: allOn ? 'Clear the selection' : 'Select every role the bot can manage', indeterminate: picks.size > 0 && !allOn })
            : h('span'),
          h('span', null, 'Role'),
          h('span', { class: 'col-count' }, 'Members'),
          h('span'),
        ),
      ),
      body,
      counts && srv.membersTruncated ? h('p', { class: 'srv-foot-note' }, 'Member counts are from the first 10,000 members.') : null,
    );
  },

  roleRow(ctx, role, { picks, can, counts, isTop }) {
    const on = !!picks?.has(role.id);
    const toggle = () => {
      if (on) picks.delete(role.id);
      else picks.add(role.id);
      ctx.rerender();
    };
    const lockedWhy = role.managed ? 'Managed by an integration or bot, so it can’t be changed here' : ctx.mod ? 'Ranked at or above your highest role' : 'Ranked at or above the bot’s highest role';
    return h(
      'div',
      {
        class: `srv-tr ${picks && can ? 'clickable' : ''} ${on ? 'picked' : ''} ${can ? '' : 'locked'}`,
        onclick: picks && can ? toggle : null,
        onkeydown: picks && can ? rowKeys : null,
        tabindex: picks && can ? 0 : null,
      },
      picks ? (can ? pickBox(on, toggle, { title: `Select @${role.name}` }) : h('span', { class: 'srv-lock', title: lockedWhy }, icon('lock'))) : h('span'),
      h(
        'div',
        { class: 'srv-role' },
        h('span', { class: 'srv-swatch', style: { background: roleColor(role) } }),
        h('span', { class: 'srv-role-name ellipsis', title: role.name }, role.name),
        h(
          'span',
          { class: 'srv-badges' },
          isTop ? h('span', { class: 'badge blue' }, icon(ctx.mod ? 'shield' : 'bot'), ctx.mod ? 'Your top role' : 'Bot’s role') : null,
          BigInt(role.permissions) & PERM.ADMINISTRATOR ? h('span', { class: 'badge coral' }, 'Admin') : null,
          role.managed ? h('span', { class: 'badge peri' }, 'Integration') : null,
          role.hoist ? h('span', { class: 'badge', title: 'Members with it are shown separately in the member list' }, 'Hoisted') : null,
          role.mentionable ? h('span', { class: 'badge', title: 'Anyone can @mention it' }, '@') : null,
        ),
      ),
      h('span', { class: 'col-count num' }, counts ? fmtNum(counts.get(role.id) || 0) : '—'),
      h(
        'div',
        { class: 'srv-row-actions' },
        h('button', { class: 'icon-btn', title: 'Copy role ID', onclick: (e) => { e.stopPropagation(); copyText(role.id, 'Role ID copied'); } }, icon('copy')),
        ctx.mod ? null : h('button', { class: 'icon-btn danger', title: can ? 'Delete role' : lockedWhy, disabled: !can, onclick: (e) => { e.stopPropagation(); OverviewTab.deleteRole(ctx, role); } }, icon('trash')),
      ),
    );
  },

  // Copies each picked role (name, colour, permissions and settings) and puts the copy next to it.
  async cloneRoles(ctx, picks) {
    const { srv } = ctx;
    // Bottom to top, so moving each copy up doesn't shift the roles still to do.
    const roles = srv.roles.filter((r) => picks.has(r.id)).sort((a, b) => a.position - b.position);
    const icons = srv.guild.features?.includes('ROLE_ICONS');
    const reason = 'Cloned in Discord Server Builder';
    const result = await Bulk.run(`Cloning ${roles.length} role${roles.length === 1 ? '' : 's'}…`, roles, async (role) => {
      const body = { name: role.name, permissions: role.permissions, color: role.color, hoist: role.hoist, mentionable: role.mentionable };
      if (icons && role.unicode_emoji) body.unicode_emoji = role.unicode_emoji;
      const made = await rest(ctx.botId, 'POST', `/guilds/${ctx.guildId}/roles`, { body, reason });
      // New roles start at the bottom: move it just under the original (where the bot is allowed to).
      const now = (await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/roles`)).find((r) => r.id === role.id);
      if (now) await rest(ctx.botId, 'PATCH', `/guilds/${ctx.guildId}/roles`, { body: [{ id: made.id, position: Math.max(1, now.position - 1) }], reason }).catch(() => {});
    });
    srv.roles = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/roles`).catch(() => srv.roles);
    picks.clear();
    Bulk.report('Cloned', result);
    ctx.rerender();
  },

  async deleteRoles(ctx, picks) {
    const { srv } = ctx;
    const roles = srv.roles.filter((r) => picks.has(r.id)).sort((a, b) => b.position - a.position);
    const many = roles.length >= 5;
    const ok = await confirmDialog({
      title: `Delete ${roles.length} role${roles.length === 1 ? '' : 's'}?`,
      message: `${Bulk.names(roles.map((r) => `@${r.name}`))}. Everyone loses ${roles.length === 1 ? 'this role' : 'these roles'}. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
      requireText: many ? 'delete' : undefined,
    });
    if (!ok) return;
    const result = await Bulk.run(`Deleting ${roles.length} role${roles.length === 1 ? '' : 's'}…`, roles, (role) => rest(ctx.botId, 'DELETE', `/guilds/${ctx.guildId}/roles/${role.id}`, { reason: 'Deleted in Discord Server Builder' }));
    const gone = new Set(result.done.map((r) => r.id));
    srv.roles = srv.roles.filter((r) => !gone.has(r.id));
    for (const id of gone) picks.delete(id);
    Bulk.report('Deleted', result);
    ctx.rerender();
  },

  async createRole(ctx) {
    const name = h('input', { class: 'input', placeholder: 'New role', maxlength: 100 });
    const color = h('input', { type: 'color', value: '#0bbfbc' });
    let hoist = false;
    let mentionable = false;
    await openModal({
      title: 'Create role',
      body: [
        field('Name', name),
        h('div', { class: 'row' }, h('span', { class: 'label' }, 'Colour'), color),
        switchEl(false, (v) => (hoist = v), 'Show members separately'),
        switchEl(false, (v) => (mentionable = v), 'Allow anyone to @mention'),
      ],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Create role',
          kind: 'primary',
          onClick: async () => {
            const role = await rest(ctx.botId, 'POST', `/guilds/${ctx.guildId}/roles`, {
              body: { name: name.value.trim() || 'new role', color: parseInt(color.value.slice(1), 16), hoist, mentionable },
              reason: 'Created in Discord Server Builder',
            });
            ctx.srv.roles.push(role);
            toast(`Created @${role.name}`);
            ctx.rerender();
          },
        },
      ],
    });
  },

  async deleteRole(ctx, role) {
    if (!(await confirmDialog({ title: `Delete @${role.name}?`, message: 'Everyone loses this role. This cannot be undone.', confirmLabel: 'Delete role', danger: true }))) return;
    try {
      await rest(ctx.botId, 'DELETE', `/guilds/${ctx.guildId}/roles/${role.id}`, { reason: 'Deleted in Discord Server Builder' });
      ctx.srv.roles = ctx.srv.roles.filter((r) => r.id !== role.id);
      toast(`Deleted @${role.name}`);
      ctx.rerender();
    } catch (err) {
      toastError(err);
    }
  },

  settingsCard(ctx) {
    const { srv } = ctx;
    const nameInput = h('input', { class: 'input', value: srv.guild.name, maxlength: 100 });
    const saveBtn = h('button', { class: 'btn', disabled: true }, icon('save'), 'Save');
    nameInput.addEventListener('input', () => (saveBtn.disabled = !nameInput.value.trim() || nameInput.value.trim() === srv.guild.name));
    saveBtn.addEventListener(
      'click',
      withBusy(saveBtn, async () => {
        const guild = await rest(ctx.botId, 'PATCH', `/guilds/${ctx.guildId}`, { body: { name: nameInput.value.trim() }, reason: 'Renamed in Discord Server Builder' });
        Object.assign(srv.guild, { name: guild.name });
        const summary = ctx.view.guilds?.find((g) => g.id === ctx.guildId);
        if (summary) summary.name = guild.name;
        BotPage.renderSidebar(ctx.botId);
        App.renderMain();
        toast('Server renamed');
      }),
    );
    return h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, 'Server settings')),
      field('Server name', h('div', { class: 'srv-inline-form' }, nameInput, saveBtn)),
      h(
        'div',
        { class: 'srv-danger', style: { marginTop: '16px' } },
        h('div', { class: 'grow' }, h('b', null, 'Remove the bot from this server'), h('small', null, 'Its tools stop working here. You can invite it again any time.')),
        h('button', { class: 'btn sm danger', onclick: () => OverviewTab.leave(ctx) }, icon('kick'), 'Leave server'),
      ),
    );
  },

  async leave(ctx) {
    const name = ctx.srv.guild.name;
    if (!(await confirmDialog({ title: `Leave ${name}?`, message: 'The bot will leave this server.', confirmLabel: 'Leave server', danger: true }))) return;
    try {
      await rest(ctx.botId, 'DELETE', `/users/@me/guilds/${ctx.guildId}`);
      ctx.view.guilds = ctx.view.guilds.filter((g) => g.id !== ctx.guildId);
      delete ctx.view.servers[ctx.guildId];
      BotPage.openGuild(ctx.botId, null);
      toast(`Left ${name}`);
    } catch (err) {
      toastError(err);
    }
  },
};

/* ======================= Moderation actions (shared) ======================= */
const Mod = {
  progress: null, // a bulk ban under way: { botId, guildId, update(done) }
  reasonInput: () => h('input', { class: 'input', placeholder: 'Reason (shows in the audit log)', maxlength: 400 }),

  // How far back to delete their messages with a 'kick' or 'ban'. Going past the 7 days a ban deletes
  // by itself, or any with a kick, takes Manage Messages.
  deleteSelect(ctx, kind, value = 0) {
    const all = ServerPage.can(ServerPage.perms(ctx), PERM.MANAGE_MESSAGES);
    const options = DeleteWindows.CHOICES.filter(([, v]) => all || !DeleteWindows.botSpan(v, kind));
    return options.length > 1 ? selectEl(options.map(([label, v]) => [String(v), label]), String(value)) : null;
  },
  deleteField: (select) => (select ? field('Delete their messages', select, 'Longer ranges are deleted one by one, so they can take a while. Keep the app open until it says it’s done.') : null),

  // After a kick or ban: the messages Discord doesn't delete itself. Runs in the background.
  clean(ctx, userIds, select, kind, reason) {
    const window = Number(select?.value || 0);
    if (!userIds.length || !DeleteWindows.botSpan(window, kind)) return;
    const who = userIds.length === 1 ? DeleteWindows.describe(window) : `messages from ${userIds.length} members`;
    toast(`Deleting ${who}…`, 'info');
    api('members:clean', ctx.botId, ctx.guildId, userIds, window, kind, reason)
      .then((r) => toast(r.text, r.error ? 'error' : r.running ? 'info' : 'ok'))
      .catch((err) => toast(`Their messages couldn't be deleted: ${err.message}`, 'error'));
  },

  updateMember(ctx, userId, patch) {
    for (const list of [ctx.srv.members, Object.values(ctx.srv.lookups || {})]) {
      const m = list?.find((x) => x.user.id === userId);
      if (m) Object.assign(m, patch);
    }
  },

  dropMember(ctx, userId) {
    if (ctx.srv.members) ctx.srv.members = ctx.srv.members.filter((m) => m.user.id !== userId);
    if (ctx.srv.lookups) delete ctx.srv.lookups[userId];
    if (ctx.srv.selectedMemberId === userId) ctx.srv.selectedMemberId = null;
  },

  async timeout(ctx, userId, label) {
    const duration = selectEl(TIMEOUT_OPTIONS, '600');
    const reason = Mod.reasonInput();
    return openModal({
      title: `Timeout ${label}`,
      body: [h('p', null, 'They will not be able to chat, react or join voice until the timeout ends.'), field('Duration', duration), field('Reason', reason)],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Timeout',
          kind: 'primary',
          icon: 'clock',
          onClick: async () => {
            const until = new Date(Date.now() + Number(duration.value) * 1000).toISOString();
            await rest(ctx.botId, 'PATCH', `/guilds/${ctx.guildId}/members/${userId}`, { body: { communication_disabled_until: until }, reason: reason.value });
            Mod.updateMember(ctx, userId, { communication_disabled_until: until });
            toast(`${label} timed out`);
            ctx.rerender();
          },
        },
      ],
    });
  },

  async removeTimeout(ctx, userId, label) {
    try {
      await rest(ctx.botId, 'PATCH', `/guilds/${ctx.guildId}/members/${userId}`, { body: { communication_disabled_until: null }, reason: 'Timeout removed' });
      Mod.updateMember(ctx, userId, { communication_disabled_until: null });
      toast(`Removed timeout for ${label}`);
      ctx.rerender();
    } catch (err) {
      toastError(err);
    }
  },

  async kick(ctx, userId, label) {
    const reason = Mod.reasonInput();
    const purge = Mod.deleteSelect(ctx, 'kick');
    return openModal({
      title: `Kick ${label}?`,
      body: [h('p', null, 'They can rejoin with a new invite.'), Mod.deleteField(purge), field('Reason', reason)],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Kick',
          kind: 'danger',
          icon: 'kick',
          onClick: async () => {
            await rest(ctx.botId, 'DELETE', `/guilds/${ctx.guildId}/members/${userId}`, { reason: reason.value });
            Mod.dropMember(ctx, userId);
            delete ctx.srv.kicks; // read again, with this one
            toast(`Kicked ${label}`);
            Mod.clean(ctx, [userId], purge, 'kick', reason.value);
            ctx.rerender();
          },
        },
      ],
    });
  },

  async ban(ctx, userId, label) {
    const reason = Mod.reasonInput();
    reason.placeholder = 'Reason (they see it in a DM, and it shows in the audit log)';
    const purge = Mod.deleteSelect(ctx, 'ban');
    const shownIn = ctx.srv.channels?.find((c) => c.id === ModLog.publicBansIn(ctx.srv.channels));
    return openModal({
      title: `Ban ${label}?`,
      body: [
        h('p', null, 'They are removed and cannot rejoin until unbanned. The bot DMs them the reason first.'),
        Mod.deleteField(purge),
        field('Reason', reason),
        shownIn ? h('div', { class: 'callout' }, icon('megaphone'), h('div', null, `Public bans are on: everyone in #${shownIn.name} sees this ban and the reason.`)) : null,
      ],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Ban',
          kind: 'danger',
          icon: 'ban',
          onClick: async () => {
            await rest(ctx.botId, 'PUT', `/guilds/${ctx.guildId}/bans/${userId}`, { body: { delete_message_seconds: DeleteWindows.banSeconds(Number(purge.value)) }, reason: reason.value });
            Mod.dropMember(ctx, userId);
            delete ctx.srv.bans;
            toast(`Banned ${label}`);
            Mod.clean(ctx, [userId], purge, 'ban', reason.value);
            ctx.rerender();
          },
        },
      ],
    });
  },

  async unban(ctx, userId, label) {
    const reason = Mod.reasonInput();
    reason.placeholder = 'Reason (they see it in a DM, and it shows in the audit log)';
    return openModal({
      title: `Unban ${label}?`,
      body: [h('p', null, 'They can join again with an invite. The bot DMs them the reason if Discord lets it: they need to share another server with the bot.'), field('Reason', reason)],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Unban',
          kind: 'primary',
          icon: 'unlock',
          onClick: async () => {
            await rest(ctx.botId, 'DELETE', `/guilds/${ctx.guildId}/bans/${userId}`, { reason: reason.value.trim() });
            if (ctx.srv.bans) ctx.srv.bans = ctx.srv.bans.filter((b) => b.user.id !== userId);
            toast(`Unbanned ${label}`);
            ctx.rerender();
          },
        },
      ],
    });
  },

  async nickname(ctx, member) {
    const input = h('input', { class: 'input', value: member.nick || '', placeholder: displayName(member.user), maxlength: 32 });
    return openModal({
      title: 'Change nickname',
      body: [field('Nickname', input, 'Leave empty to reset.')],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Save',
          kind: 'primary',
          onClick: async () => {
            const nick = input.value.trim() || null;
            await rest(ctx.botId, 'PATCH', `/guilds/${ctx.guildId}/members/${member.user.id}`, { body: { nick }, reason: 'Nickname changed' });
            Mod.updateMember(ctx, member.user.id, { nick });
            toast('Nickname updated');
            ctx.rerender();
          },
        },
      ],
    });
  },

  async dm(ctx, user) {
    const text = h('textarea', { class: 'textarea', placeholder: 'Message…', maxlength: 2000 });
    return openModal({
      title: `Message ${displayName(user)}`,
      body: [h('p', null, 'Sends a direct message from the bot. It fails if they have DMs from server members turned off.'), text],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Send DM',
          kind: 'primary',
          icon: 'send',
          onClick: async () => {
            if (!text.value.trim()) return false;
            const channel = await rest(ctx.botId, 'POST', '/users/@me/channels', { body: { recipient_id: user.id } });
            await rest(ctx.botId, 'POST', `/channels/${channel.id}/messages`, { body: { content: text.value } });
            toast('Message sent');
          },
        },
      ],
    });
  },

  async warn(ctx, userId, label) {
    const reason = h('input', { class: 'input', placeholder: 'What they did (they will see this)', maxlength: 400 });
    return openModal({
      title: `Warn ${label}`,
      body: [h('p', null, 'They get the reason in a DM, and the warning is recorded as a case in the private #mod-cases channel.'), field('Reason', reason)],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Warn',
          kind: 'primary',
          icon: 'alert',
          onClick: async () => {
            if (!reason.value.trim()) {
              toast('Give a reason for the warning.', 'error');
              return false;
            }
            const res = await api('cases:warn', ctx.botId, ctx.guildId, userId, reason.value.trim());
            toast(`Warned ${label} (case ${res.number}). ${res.warnings} warning${res.warnings === 1 ? '' : 's'} now.${res.told ? '' : " Their DMs are closed, so they weren't told."}`);
            if (ctx.srv.cases) delete ctx.srv.cases[userId];
            ctx.rerender();
          },
        },
      ],
    });
  },

  async toggleRole(ctx, member, role) {
    const has = member.roles.includes(role.id);
    try {
      await rest(ctx.botId, has ? 'DELETE' : 'PUT', `/guilds/${ctx.guildId}/members/${member.user.id}/roles/${role.id}`, { reason: 'Roles changed in Discord Server Builder' });
      Mod.updateMember(ctx, member.user.id, { roles: has ? member.roles.filter((r) => r !== role.id) : [...member.roles, role.id] });
      ctx.rerender();
    } catch (err) {
      toastError(err);
    }
  },

  // Bans, kicks or times out the members in `picks` (a Set of user IDs, emptied as each is done).
  // Not recorded as cases, so a cleanup doesn't flood #mod-cases; the audit log has them.
  async bulk(ctx, kind, picks, defaultReason = '') {
    const { srv } = ctx;
    const ids = [...picks];
    const reason = Mod.reasonInput();
    reason.value = defaultReason;
    const extra = kind === 'timeout' ? selectEl(TIMEOUT_OPTIONS, '86400') : Mod.deleteSelect(ctx, kind, kind === 'ban' ? 3600 : 0);
    const verb = { ban: 'Ban', kick: 'Kick', timeout: 'Time out' }[kind];
    const ok = await openModal({
      title: `${verb} ${ids.length} member${ids.length === 1 ? '' : 's'}?`,
      body: [
        h('p', null, kind === 'ban' ? 'They are removed and cannot rejoin until unbanned.' : kind === 'kick' ? 'They can rejoin with a new invite.' : 'They cannot chat, react or join voice until the timeout ends.'),
        kind === 'timeout' ? field('Duration', extra) : Mod.deleteField(extra),
        field('Reason', reason),
      ],
      actions: [{ label: 'Cancel', kind: 'ghost', value: false }, { label: verb, kind: 'danger', value: true }],
    });
    if (!ok) return;

    const progress = Bulk.progress(`${verb}ing ${ids.length} member${ids.length === 1 ? '' : 's'}…`);
    let done = [];
    let failed = 0;
    try {
      if (kind === 'ban') {
        Mod.progress = { botId: ctx.botId, guildId: ctx.guildId, update: (n) => progress.update(n, ids.length) };
        const result = await api('raid:ban', ctx.botId, ctx.guildId, ids, DeleteWindows.banSeconds(Number(extra.value)), reason.value);
        done = result.banned;
        failed = result.failed.length;
      } else {
        for (const [i, id] of ids.entries()) {
          try {
            if (kind === 'kick') await rest(ctx.botId, 'DELETE', `/guilds/${ctx.guildId}/members/${id}`, { reason: reason.value, noCase: true });
            else await rest(ctx.botId, 'PATCH', `/guilds/${ctx.guildId}/members/${id}`, { body: { communication_disabled_until: new Date(Date.now() + Number(extra.value) * 1000).toISOString() }, reason: reason.value, noCase: true });
            done.push(id);
          } catch {
            failed++;
          }
          progress.update(i + 1, ids.length);
        }
      }
    } catch (err) {
      toastError(err);
    } finally {
      Mod.progress = null;
      await progress.close();
    }
    for (const id of done) {
      if (kind === 'timeout') Mod.updateMember(ctx, id, { communication_disabled_until: new Date(Date.now() + Number(extra.value) * 1000).toISOString() });
      else Mod.dropMember(ctx, id);
      picks.delete(id);
    }
    if (kind !== 'timeout') Mod.clean(ctx, done, extra, kind, reason.value);
    if (kind === 'ban') delete srv.bans;
    if (kind === 'kick') delete srv.kicks;
    const past = { ban: 'Banned', kick: 'Kicked', timeout: 'Timed out' }[kind];
    if (done.length || failed) toast(`${past} ${done.length}${failed ? `, ${failed} failed (they may rank above the bot${ctx.mod ? ' or you' : ''})` : ''}`, failed ? 'error' : 'ok');
    ctx.rerender();
  },

  // Gives or takes one role from the members in `picks`.
  async bulkRole(ctx, picks, roles, give) {
    const role = selectEl(roles.map((r) => [r.id, r.name]), roles[0]?.id || '');
    const ids = [...picks];
    const ok = await openModal({
      title: `${give ? 'Give a role to' : 'Take a role from'} ${ids.length} member${ids.length === 1 ? '' : 's'}`,
      body: [field('Role', role)],
      actions: [{ label: 'Cancel', kind: 'ghost', value: false }, { label: give ? 'Give role' : 'Take role', kind: 'primary', icon: 'tag', value: true }],
    });
    if (!ok || !role.value) return;
    const roleId = role.value;
    const name = `@${role.selectedOptions[0].textContent}`;
    const members = ids.map((id) => MembersTab.findMember(ctx, id)).filter((m) => m && m.roles.includes(roleId) !== give);
    const result = await Bulk.run(`${give ? 'Giving' : 'Taking'} ${name}…`, members, (m) =>
      rest(ctx.botId, give ? 'PUT' : 'DELETE', `/guilds/${ctx.guildId}/members/${m.user.id}/roles/${roleId}`, { reason: 'Roles changed in Discord Server Builder' }),
    );
    for (const m of result.done) Mod.updateMember(ctx, m.user.id, { roles: give ? [...m.roles, roleId] : m.roles.filter((r) => r !== roleId) });
    const skipped = ids.length - members.length;
    Bulk.report(give ? `Gave ${name} to` : `Took ${name} from`, result, skipped ? `${skipped} already ${give ? 'had' : "didn't have"} it` : '');
    ctx.rerender();
  },
};

/* ======================= Doing one thing to many at once ======================= */
const Bulk = {
  // A progress dialog that can't be dismissed: update(done, total), then await close().
  progress(title) {
    const bar = h('div', { class: 'progress' }, h('div'));
    const note = h('div', { class: 'progress-note' }, 'Starting…');
    const running = openModal({ title, dismissable: false, body: [bar, note] });
    const modal = document.querySelector('#modal-root .modal-backdrop:last-child .modal');
    return {
      update(done, total) {
        bar.firstChild.style.width = `${Math.round((done / total) * 100)}%`;
        note.textContent = `${done} of ${total} done`;
      },
      close() {
        modal?.closeModal();
        return running;
      },
    };
  },

  // Runs job(item) for each item, one at a time, with a progress dialog.
  // Resolves to { done: [item], failed: [{ item, error }] }.
  async run(title, items, job) {
    const result = { done: [], failed: [] };
    if (!items.length) return result;
    const progress = Bulk.progress(title);
    try {
      for (const [i, item] of items.entries()) {
        try {
          await job(item);
          result.done.push(item);
        } catch (error) {
          result.failed.push({ item, error });
        }
        progress.update(i + 1, items.length);
      }
    } finally {
      await progress.close();
    }
    return result;
  },

  // "#a, #b, #c and 2 more"
  names(list, max = 5) {
    if (list.length <= max) return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] || '';
    return `${list.slice(0, max).join(', ')} and ${list.length - max} more`;
  },

  // "Deleted 3, 1 failed: <why>" as a toast.
  report(past, { done, failed }, extra = '') {
    const parts = [`${past} ${done.length}`];
    if (extra) parts.push(extra);
    if (failed.length) parts.push(`${failed.length} failed: ${failed[0].error.message}`);
    toast(parts.join(', '), failed.length ? 'error' : 'ok');
  },

  // The bar above a list while picking: how many are picked, Select all, Clear, then the actions.
  bar(picks, all, redraw, actions) {
    return h(
      'div',
      { class: 'srv-bulk', role: 'toolbar', 'aria-label': 'Selected items' },
      h('span', { class: 'srv-bulk-count' }, h('b', { class: 'num' }, fmtNum(picks.size)), 'selected'),
      h('button', { class: 'btn sm ghost', disabled: !all.length || all.every((id) => picks.has(id)), onclick: () => { for (const id of all) picks.add(id); redraw(); } }, `Select all${all.length > 1 ? ` ${fmtNum(all.length)}` : ''}`),
      picks.size ? h('button', { class: 'btn sm ghost', onclick: () => { picks.clear(); redraw(); } }, icon('x'), 'Clear') : null,
      h('div', { class: 'grow' }),
      h('div', { class: 'srv-bulk-actions' }, actions),
    );
  },

  // A checkbox for a row while picking (the row itself toggles it too).
  box(checked, disabled = false) {
    return h('span', { class: 'check-row' }, h('input', { type: 'checkbox', checked, disabled, tabindex: -1, style: { pointerEvents: 'none' } }));
  },
};

/* ======================= Cases (#mod-cases) ======================= */
const CASE_STYLES = { warn: 'gold', timeout: 'peri', untimeout: 'teal', kick: 'coral', ban: 'coral', unban: 'teal' };
const CASE_LABELS = { warn: 'Warn', timeout: 'Timeout', untimeout: 'Timeout ended', kick: 'Kick', ban: 'Ban', unban: 'Unban' };

const Cases = {
  // ctx.srv.cases[userId] = { list } | { error } | { loading: true }
  async load(ctx, userId) {
    const srv = ctx.srv;
    srv.cases = srv.cases || {};
    srv.cases[userId] = { loading: true };
    try {
      srv.cases[userId] = { list: await api('cases:list', ctx.botId, ctx.guildId, userId) };
    } catch (err) {
      srv.cases[userId] = { error: err.message };
    }
    ctx.rerender();
  },

  // Owners' app actions are recorded with the bot as the moderator.
  moderatorName(ctx, id) {
    const botId = ctx.mod ? ctx.bot.portalBot?.id : ctx.botId;
    if (id === botId) return ctx.mod ? 'the bot' : 'this app';
    const m = ctx.srv.members?.find((x) => x.user.id === id);
    return m ? MembersTab.memberName(m) : `user ${id}`;
  },

  row(ctx, c) {
    return h(
      'div',
      { class: `srv-case ${CASE_STYLES[c.type] || ''}` },
      h(
        'div',
        { class: 'srv-case-top' },
        h('span', { class: `badge ${CASE_STYLES[c.type] || ''}` }, CASE_LABELS[c.type] || c.type),
        c.duration ? h('span', { class: 'badge' }, c.duration) : null,
        h('span', { class: 'srv-case-num num' }, `#${c.number}`),
        h('span', { class: 'grow' }),
        h('span', { class: 'srv-case-when', title: new Date(c.at).toLocaleString() }, fmtRelative(c.at)),
      ),
      h('div', { class: 'srv-case-reason' }, c.reason || h('span', { class: 'subtle' }, 'No reason given')),
      h('div', { class: 'srv-case-by' }, `by ${Cases.moderatorName(ctx, c.moderatorId)}`),
    );
  },

  summary(list) {
    const counts = {};
    for (const c of list) counts[c.type] = (counts[c.type] || 0) + 1;
    return Object.entries(counts).map(([type, n]) => `${n} ${CASE_LABELS[type] || type}`).join(' · ');
  },

  // Shown in the member panel: the newest cases and a way to see them all.
  section(ctx, userId, label) {
    const state = ctx.srv.cases?.[userId];
    if (!state) Cases.load(ctx, userId);
    const head = h(
      'div',
      { class: 'srv-sec-title' },
      h('span', null, 'Cases'),
      state?.list?.length ? h('span', { class: 'badge' }, fmtNum(state.list.length)) : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'icon-btn', title: 'Reload cases', onclick: () => Cases.load(ctx, userId) }, icon('refresh')),
    );
    let body;
    if (!state || state.loading) body = h('div', { class: 'skeleton', style: { height: '64px' } });
    else if (state.error) body = h('div', { class: 'srv-note' }, state.error);
    else if (!state.list.length) body = h('div', { class: 'srv-note' }, icon('check'), 'No warnings or moderation cases.');
    else {
      body = h(
        'div',
        { class: 'srv-cases' },
        h('div', { class: 'srv-note' }, Cases.summary(state.list)),
        state.list.slice(0, 3).map((c) => Cases.row(ctx, c)),
        state.list.length > 3 ? h('button', { class: 'btn sm ghost', onclick: () => Cases.showAll(ctx, userId, label) }, icon('list'), `See all ${state.list.length} cases`) : null,
      );
    }
    return h('section', { class: 'srv-panel-sec' }, head, body);
  },

  async showAll(ctx, userId, label) {
    let list;
    try {
      list = await api('cases:list', ctx.botId, ctx.guildId, userId);
    } catch (err) {
      return toastError(err);
    }
    return openModal({
      title: `Cases for ${label}`,
      wide: true,
      body: list.length
        ? [h('p', { class: 'muted' }, Cases.summary(list)), h('div', { class: 'srv-cases' }, list.map((c) => Cases.row(ctx, c)))]
        : h('div', { class: 'empty' }, icon('shield'), h('h3', null, 'No cases'), h('p', null, 'Warnings, timeouts, kicks and bans show up here once they are recorded in #mod-cases.')),
      actions: [{ label: 'Close', kind: 'ghost' }],
    });
  },
};

onEvent('cases:error', ({ message }) => toast(`The action worked, but it couldn't be recorded in #mod-cases: ${message}`, 'error'));
onEvent('cases:announceError', ({ message }) => toast(`The ban worked, but it couldn't be posted publicly: ${message}`, 'error'));
onEvent('cases:untold', ({ message }) => toast(message, 'error'));

/* ======================= Members ======================= */
const MembersTab = {
  async load(ctx) {
    const { srv } = ctx;
    srv.membersLoading = true;
    srv.membersError = null;
    try {
      const { members, truncated } = await api('members:all', ctx.botId, ctx.guildId, 10000);
      srv.members = members;
      srv.membersTruncated = truncated;
    } catch (err) {
      srv.membersError = err;
    }
    srv.membersLoading = false;
    ctx.rerender();
  },

  headActions(ctx) {
    return [h('button', { class: 'btn sm', onclick: () => MembersTab.lookup(ctx) }, icon('search'), 'Look up by ID')];
  },

  // Who to show besides the search and the role: everyone, people, bots or those timed out.
  KINDS: [['', 'Everyone'], ['people', 'People'], ['bots', 'Bots'], ['timedout', 'Timed out']],

  render(ctx, el) {
    const { srv } = ctx;
    if (!srv.members && !srv.membersLoading && !srv.membersError) MembersTab.load(ctx);
    if (!(srv.memberPicks instanceof Set)) srv.memberPicks = new Set();
    srv.memberKind ??= '';

    const body = h('div');
    const draw = () => body.replaceChildren(MembersTab.body(ctx, draw));
    const roleOptions = [['', 'All roles'], ...srv.roles.filter((r) => r.id !== srv.guild.id).sort((a, b) => b.position - a.position).map((r) => [r.id, r.name])];
    const reload = h('button', { class: 'btn sm ghost', title: 'Load the member list again' }, icon('refresh'), 'Reload');
    reload.addEventListener('click', () => {
      srv.members = null;
      MembersTab.load(ctx);
      ctx.rerender();
    });
    const kinds = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Show' });
    for (const [kind, label] of MembersTab.KINDS) {
      const btn = h('button', { type: 'button', role: 'radio', 'aria-checked': String(srv.memberKind === kind), class: `seg-btn ${srv.memberKind === kind ? 'active' : ''}` }, label);
      btn.addEventListener('click', () => {
        srv.memberKind = kind;
        srv.memberLimit = 200;
        for (const b of kinds.children) {
          b.classList.toggle('active', b === btn);
          b.setAttribute('aria-checked', String(b === btn));
        }
        draw();
      });
      kinds.append(btn);
    }

    el.append(
      h(
        'div',
        { class: 'srv-toolbar' },
        h('div', { class: 'srv-search' }, searchBox('Search name, nickname or ID…', (q) => { srv.memberQuery = q; srv.memberLimit = 200; draw(); }, srv.memberQuery)),
        h('div', { class: 'srv-filter' }, selectEl(roleOptions, srv.memberRole, (v) => { srv.memberRole = v; srv.memberLimit = 200; draw(); })),
        kinds,
        h('div', { class: 'grow' }),
        reload,
      ),
      body,
    );
    draw();
  },

  filtered(ctx) {
    const { srv } = ctx;
    const q = srv.memberQuery.trim().toLowerCase();
    return (srv.members || []).filter((m) => {
      if (srv.memberRole && !m.roles.includes(srv.memberRole)) return false;
      if (srv.memberKind === 'people' && m.user.bot) return false;
      if (srv.memberKind === 'bots' && !m.user.bot) return false;
      if (srv.memberKind === 'timedout' && !MembersTab.timedOut(m)) return false;
      if (!q) return true;
      return [m.nick, m.user.username, m.user.global_name, m.user.id].some((v) => v && v.toLowerCase().includes(q));
    });
  },

  body(ctx, draw) {
    const { srv } = ctx;
    if (srv.membersError) {
      srv.panelKey = null;
      return MembersTab.errorView(ctx);
    }
    if (!srv.members) return h('div', { class: 'srv-table' }, h('div', { class: 'srv-tr srv-th' }), srvSkeleton(8));

    const list = MembersTab.filtered(ctx);
    const shown = list.slice(0, srv.memberLimit);
    const picks = srv.memberPicks;
    const picking = picks.size > 0;
    const selected = picking ? null : MembersTab.findMember(ctx, srv.selectedMemberId);
    // While some are picked, a click picks; otherwise it opens the member's panel.
    const pick = (id) => {
      if (picks.has(id)) picks.delete(id);
      else picks.add(id);
      srv.selectedMemberId = null;
      draw();
    };
    const open = (id) => {
      if (picks.size) return pick(id);
      srv.selectedMemberId = srv.selectedMemberId === id ? null : id;
      draw();
    };
    // "Select all" skips the owner and the bot (or the moderator) itself; up to 1,000 at a time.
    const all = list.filter((m) => m.user.id !== srv.guild.owner_id && m.user.id !== ctx.botId).slice(0, 1000).map((m) => m.user.id);
    const allOn = all.length > 0 && all.every((id) => picks.has(id));
    const filteredOut = list.length !== srv.members.length;
    const clearFilters = () => {
      srv.memberQuery = '';
      srv.memberRole = '';
      srv.memberKind = '';
      ctx.rerender();
    };

    const table = h(
      'div',
      { class: `srv-table srv-members ${picking ? 'picking' : ''}` },
      h(
        'div',
        { class: 'srv-thead' },
        picking ? MembersTab.bulkBar(ctx, picks, list, draw) : null,
        h(
          'div',
          { class: 'srv-tr srv-th' },
          pickBox(allOn, () => { if (allOn) picks.clear(); else for (const id of all) picks.add(id); srv.selectedMemberId = null; draw(); }, { disabled: !all.length, title: allOn ? 'Clear the selection' : `Select ${all.length === 1 ? 'this member' : `these ${fmtNum(all.length)}`}`, indeterminate: picking && !allOn }),
          h('span', { class: 'ellipsis' }, `${fmtNum(list.length)} ${filteredOut ? `of ${fmtNum(srv.members.length)} ` : ''}member${srv.members.length === 1 ? '' : 's'}${srv.membersTruncated ? ' (first 10,000)' : ''}`),
          h('span', { class: 'col-roles' }, 'Roles'),
          h('span', { class: 'col-date' }, 'Joined'),
          h('span', { class: 'col-actions' }),
        ),
      ),
      shown.length
        ? shown.map((m) => MembersTab.row(ctx, m, open, pick))
        : h('div', { class: 'empty' }, icon('users'), h('h3', null, 'No members match'), h('p', null, 'Try another name, or show everyone again.'), filteredOut ? h('button', { class: 'btn sm', onclick: clearFilters }, 'Clear filters') : null),
      list.length > shown.length
        ? h('div', { class: 'srv-more' }, h('button', { class: 'btn sm', onclick: () => { srv.memberLimit += 300; draw(); } }, icon('chevronDown'), `Show more · ${fmtNum(list.length - shown.length)} left`))
        : null,
    );

    if (!selected) {
      srv.panelKey = null;
      return table;
    }
    return h('div', { class: 'srv-with-panel' }, table, MembersTab.panel(ctx, selected, () => open(selected.user.id)));
  },

  findMember(ctx, id) {
    if (!id) return null;
    return ctx.srv.members?.find((m) => m.user.id === id) || ctx.srv.lookups?.[id] || null;
  },

  // Roles the bot (or a moderator, below their own highest role) can give and take.
  assignable(ctx) {
    const { srv } = ctx;
    const top = ServerPage.botTopPosition(ctx);
    // For moderators, `top` is their own highest role; without Manage Roles they can't change any.
    if (ctx.mod && !ServerPage.can(ServerPage.perms(ctx), PERM.MANAGE_ROLES)) return [];
    return srv.roles.filter((r) => r.id !== srv.guild.id && !r.managed && r.position < top).sort((a, b) => b.position - a.position);
  },

  // While picking: what can be done to the picked members.
  bulkBar(ctx, picks, list, draw) {
    const { srv } = ctx;
    const perms = ServerPage.perms(ctx);
    const assignable = MembersTab.assignable(ctx);
    // Select all skips the owner and the bot (or the moderator) itself; up to 1,000 at a time.
    const all = list.filter((m) => m.user.id !== srv.guild.owner_id && m.user.id !== ctx.botId).slice(0, 1000).map((m) => m.user.id);
    const action = (label, ic, allowed, run, danger) => {
      const btn = h('button', { class: `btn sm ${danger ? 'danger' : ''}`, disabled: !picks.size || !allowed, title: allowed ? '' : "You don't have the permission for this" }, icon(ic), label);
      btn.addEventListener('click', withBusy(btn, run));
      return btn;
    };
    return Bulk.bar(picks, all, draw, [
      assignable.length ? action('Give role', 'tag', true, () => Mod.bulkRole(ctx, picks, assignable, true)) : null,
      assignable.length ? action('Take role', 'tag', true, () => Mod.bulkRole(ctx, picks, assignable, false)) : null,
      action('Timeout', 'clock', ServerPage.can(perms, PERM.MODERATE_MEMBERS), () => Mod.bulk(ctx, 'timeout', picks)),
      action('Kick', 'kick', ServerPage.can(perms, PERM.KICK_MEMBERS), () => Mod.bulk(ctx, 'kick', picks), true),
      action('Ban', 'ban', ServerPage.can(perms, PERM.BAN_MEMBERS), () => Mod.bulk(ctx, 'ban', picks), true),
    ]);
  },

  memberName: (m) => m.nick || displayName(m.user),
  timedOut: (m) => m.communication_disabled_until && new Date(m.communication_disabled_until) > new Date(),

  row(ctx, m, open, pick) {
    const { srv } = ctx;
    const roles = ServerPage.memberRoles(ctx, m);
    const colored = roles.find((r) => r.color);
    const name = MembersTab.memberName(m);
    const stop = (fn) => (e) => {
      e.stopPropagation();
      fn();
    };
    const picked = srv.memberPicks.has(m.user.id);
    const selected = !srv.memberPicks.size && srv.selectedMemberId === m.user.id;
    return h(
      'div',
      { class: `srv-tr clickable ${picked ? 'picked' : ''} ${selected ? 'selected' : ''}`, tabindex: 0, onclick: () => open(m.user.id), onkeydown: rowKeys, 'aria-selected': String(selected) },
      pickBox(picked, () => pick(m.user.id), { title: `Select ${name}` }),
      h(
        'div',
        { class: 'srv-who' },
        h('img', { class: 'avatar', src: memberAvatar(ctx.guildId, m, 64), width: 34, height: 34, alt: '', loading: 'lazy' }),
        h(
          'div',
          { class: 'srv-who-text' },
          h(
            'div',
            { class: 'srv-who-name' },
            h('span', { class: 'ellipsis', title: name, style: colored ? { color: roleColor(colored) } : null }, name),
            m.user.bot ? h('span', { class: 'badge peri' }, 'Bot') : null,
            srv.guild.owner_id === m.user.id ? h('span', { class: 'badge gold', title: 'Server owner' }, icon('crown')) : null,
            MembersTab.timedOut(m) ? h('span', { class: 'badge coral', title: `Timed out until ${new Date(m.communication_disabled_until).toLocaleString()}` }, icon('clock'), 'Timed out') : null,
          ),
          h('div', { class: 'srv-who-sub ellipsis' }, `@${m.user.username}`),
        ),
      ),
      h('div', { class: 'col-roles srv-chips' }, roles.slice(0, 2).map(roleChip), roles.length > 2 ? h('span', { class: 'chip more', title: roles.slice(2).map((r) => r.name).join(', ') }, `+${roles.length - 2}`) : null, !roles.length ? h('span', { class: 'subtle' }, '—') : null),
      h('div', { class: 'col-date', title: m.joined_at ? fmtRelative(m.joined_at) : '' }, fmtDate(m.joined_at)),
      h(
        'div',
        { class: 'col-actions srv-row-actions' },
        h('button', { class: 'icon-btn', title: `Time out ${name}`, onclick: stop(() => Mod.timeout(ctx, m.user.id, name)) }, icon('clock')),
        h('button', { class: 'icon-btn danger', title: `Kick ${name}`, onclick: stop(() => Mod.kick(ctx, m.user.id, name)) }, icon('kick')),
        h('button', { class: 'icon-btn danger', title: `Ban ${name}`, onclick: stop(() => Mod.ban(ctx, m.user.id, name)) }, icon('ban')),
      ),
    );
  },

  // The member's details beside the table (a slide-over in a narrow window).
  panel(ctx, m, close) {
    const { srv } = ctx;
    const name = MembersTab.memberName(m);
    const assignable = MembersTab.assignable(ctx);
    const locked = ServerPage.memberRoles(ctx, m).filter((r) => !assignable.includes(r));
    const timedOut = MembersTab.timedOut(m);
    const qa = (label, ic, onclick, cls = '') => h('button', { class: `srv-qa ${cls}`, onclick }, icon(ic), h('span', null, label));
    const badges = [
      m.user.bot ? h('span', { class: 'badge peri' }, icon('bot'), 'Bot') : null,
      srv.guild.owner_id === m.user.id ? h('span', { class: 'badge gold' }, icon('crown'), 'Owner') : null,
      timedOut ? h('span', { class: 'badge coral' }, icon('clock'), `Timed out until ${new Date(m.communication_disabled_until).toLocaleString()}`) : null,
      m.pending ? h('span', { class: 'badge' }, 'Pending screening') : null,
      m.premium_since ? h('span', { class: 'badge peri' }, icon('sparkle'), 'Booster') : null,
    ].filter(Boolean);

    return sidePanel(
      srv,
      `m:${m.user.id}`,
      `${name}, member details`,
      panelHead(h('img', { class: 'avatar', src: memberAvatar(ctx.guildId, m, 128), width: 52, height: 52, alt: '' }), name, `@${m.user.username}`, close),
      badges.length ? h('div', { class: 'srv-panel-badges' }, badges) : null,
      panelSec(
        null,
        null,
        h(
          'div',
          { class: 'srv-qa-grid' },
          m.user.bot ? null : qa('Warn', 'alert', () => Mod.warn(ctx, m.user.id, name)),
          timedOut ? qa('End timeout', 'clock', () => Mod.removeTimeout(ctx, m.user.id, name), 'on') : qa('Timeout', 'clock', () => Mod.timeout(ctx, m.user.id, name)),
          qa('Nickname', 'edit', () => Mod.nickname(ctx, m)),
          ctx.mod ? null : qa('Send DM', 'send', () => Mod.dm(ctx, m.user)),
          qa('Mention', 'copy', () => copyText(`<@${m.user.id}>`, 'Mention copied')),
        ),
      ),
      panelSec(
        'Details',
        null,
        h(
          'dl',
          { class: 'kv srv-kv' },
          h('dt', null, 'User ID'),
          h('dd', null, h('button', { class: 'srv-copy mono', title: 'Copy', onclick: () => copyText(m.user.id, 'User ID copied') }, m.user.id, icon('copy'))),
          h('dt', null, 'Joined'),
          h('dd', null, m.joined_at ? [fmtDate(m.joined_at), h('span', { class: 'subtle' }, ` · ${fmtRelative(m.joined_at)}`)] : '—'),
          h('dt', null, 'Account made'),
          h('dd', null, fmtDate(snowflakeDate(m.user.id)), h('span', { class: 'subtle' }, ` · ${fmtRelative(snowflakeDate(m.user.id))}`)),
          h('dt', null, 'Nickname'),
          h('dd', null, m.nick || h('span', { class: 'subtle' }, 'None')),
          m.premium_since ? [h('dt', null, 'Boosting since'), h('dd', null, fmtDate(m.premium_since))] : null,
        ),
      ),
      panelSec(
        'Roles',
        assignable.length ? 'Click a role to give it or take it away.' : null,
        h(
          'div',
          { class: 'srv-role-picker' },
          assignable.map((role) =>
            h(
              'button',
              { type: 'button', class: `chip toggle ${m.roles.includes(role.id) ? 'on' : ''}`, 'aria-pressed': String(m.roles.includes(role.id)), title: role.name, onclick: () => Mod.toggleRole(ctx, m, role) },
              h('span', { class: 'dot', style: { background: roleColor(role) } }),
              h('span', null, role.name),
            ),
          ),
          locked.map((role) => h('span', { class: 'chip srv-chip-locked', title: ctx.mod ? "You can't change this role" : 'Ranked above the bot, so it can’t be changed here' }, icon('lock'), h('span', null, role.name))),
          !assignable.length && !locked.length ? h('span', { class: 'subtle' }, ctx.mod ? 'No roles you can give.' : 'No roles the bot can give.') : null,
        ),
      ),
      m.user.bot ? null : Cases.section(ctx, m.user.id, name),
      h(
        'section',
        { class: 'srv-panel-sec danger' },
        h('div', { class: 'srv-sec-title' }, 'Remove from the server'),
        h(
          'div',
          { class: 'srv-inline-form' },
          h('button', { class: 'btn sm danger', onclick: () => Mod.kick(ctx, m.user.id, name) }, icon('kick'), 'Kick'),
          h('button', { class: 'btn sm danger', onclick: () => Mod.ban(ctx, m.user.id, name) }, icon('ban'), 'Ban'),
        ),
      ),
    );
  },

  errorView(ctx) {
    const err = ctx.srv.membersError;
    const intent = err.code === 50001 || err.status === 403;
    return h(
      'div',
      { class: 'srv-state' },
      h('span', { class: 'srv-icon-tile danger' }, icon(intent ? 'key' : 'alert')),
      h(
        'div',
        { class: 'grow' },
        h('b', null, intent ? 'Turn on Server Members Intent' : 'Could not load members'),
        h(
          'p',
          null,
          intent
            ? 'Discord only lets a bot list members when "Server Members Intent" is on for it in the Developer Portal (Bot tab). Turn it on, save, then try again.'
            : err.message,
        ),
        h(
          'div',
          { class: 'srv-inline-form', style: { marginTop: '12px' } },
          intent ? h('button', { class: 'btn primary', onclick: () => openExternal(`https://discord.com/developers/applications/${ctx.bot.appId || ctx.bot.id}/bot`) }, icon('external'), 'Open bot settings') : null,
          h('button', { class: 'btn', onclick: () => { ctx.srv.membersError = null; MembersTab.load(ctx); ctx.rerender(); } }, icon('refresh'), 'Try again'),
          h('button', { class: 'btn ghost', onclick: () => MembersTab.lookup(ctx) }, icon('search'), 'Look up a member by ID'),
        ),
      ),
    );
  },

  async lookup(ctx) {
    const input = h('input', { class: 'input mono', placeholder: 'User ID, e.g. 123456789012345678' });
    await openModal({
      title: 'Look up member',
      body: [field('User ID', input, 'Right-click a user in Discord → Copy User ID (needs Developer Mode).')],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Look up',
          kind: 'primary',
          icon: 'search',
          onClick: async () => {
            const id = input.value.trim();
            if (!isSnowflake(id)) {
              toast('That is not a valid user ID.', 'error');
              return false;
            }
            const member = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/members/${id}`);
            ctx.srv.lookups = { ...ctx.srv.lookups, [id]: member };
            if (ctx.srv.members && !ctx.srv.members.some((m) => m.user.id === id)) ctx.srv.members.unshift(member);
            if (!ctx.srv.members) {
              ctx.srv.members = [member];
              ctx.srv.membersError = null;
            }
            ctx.srv.selectedMemberId = id;
            ctx.srv.memberPicks?.clear(); // so their panel opens
            ctx.view.tab = 'members';
            App.renderMain();
          },
        },
      ],
    });
  },
};

/* ======================= Moderation ======================= */
const ModerationTab = {
  async loadBans(ctx) {
    const { srv } = ctx;
    srv.bansLoading = true;
    try {
      srv.bans = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/bans`, { query: { limit: 1000 } });
      srv.bansError = null;
    } catch (err) {
      srv.bansError = err.message;
    }
    srv.bansLoading = false;
    ctx.rerender();
  },

  // Kicks aren't kept anywhere but the audit log (for 45 days), so they're read from there.
  async loadKicks(ctx) {
    const { srv } = ctx;
    srv.kicksLoading = true;
    try {
      const res = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/audit-logs`, { query: { action_type: 20, limit: 100 } });
      const users = Object.fromEntries((res.users || []).map((u) => [u.id, u]));
      srv.kicks = (res.audit_log_entries || [])
        .filter((e) => e.action_type === 20)
        .map((e) => ({ id: e.id, user: users[e.target_id] || { id: e.target_id, username: 'unknown' }, executor: users[e.user_id] || null, reason: e.reason || '' }));
      srv.kicksError = null;
    } catch (err) {
      srv.kicksError = `${err.message} Reading kicks needs the View Audit Log permission.`;
    }
    srv.kicksLoading = false;
    ctx.rerender();
  },

  render(ctx, el) {
    const { srv } = ctx;
    srv.modList ??= 'bans';
    if (srv.modList === 'bans' && !srv.bans && !srv.bansLoading && !srv.bansError) ModerationTab.loadBans(ctx);
    if (srv.modList === 'kicks' && !srv.kicks && !srv.kicksLoading && !srv.kicksError) ModerationTab.loadKicks(ctx);
    // A strip for acting on any user ID, then the ban and kick lists, with the owner's settings beside them.
    el.append(
      ModerationTab.quickCard(ctx),
      ctx.mod
        ? ModerationTab.removedCard(ctx)
        : h('div', { class: 'srv-cq' }, h('div', { class: 'srv-layout' }, h('div', { class: 'srv-main' }, ModerationTab.removedCard(ctx)), h('div', { class: 'srv-side' }, ModerationTab.publicBansCard(ctx), ModerationTab.pruneCard(ctx)))),
    );
  },

  // Private bans (only the mod and #mod-cases see them) or public ones, posted in a channel for
  // everyone. The switch is kept in #mod-cases' topic, so the mod portal and /ban follow it too.
  publicBansCard(ctx) {
    const { srv } = ctx;
    const textChannels = srv.channels.filter((c) => ModLog.isTextType(c.type)).sort((a, b) => a.position - b.position);
    const current = ModLog.publicBansIn(srv.channels);
    const made = textChannels.find((c) => c.name === 'public-execution');
    const showPublic = !!current || !!srv.publicBansPicking;

    const save = async (channelId) => {
      const cases = await api('cases:publicBans', ctx.botId, ctx.guildId, channelId);
      if (cases) srv.channels = srv.channels.some((c) => c.id === cases.id) ? srv.channels.map((c) => (c.id === cases.id ? cases : c)) : [...srv.channels, cases];
      srv.publicBansPicking = false;
      const name = srv.channels.find((c) => c.id === channelId)?.name;
      toast(channelId ? `Bans are posted in #${name} now` : 'Bans are private now');
      ctx.rerender();
    };
    const run = (fn) => async (...args) => {
      try {
        await fn(...args);
      } catch (err) {
        toastError(err);
        ctx.rerender();
      }
    };
    const choose = run(async (pub) => {
      if (pub === showPublic) return;
      if (!pub) {
        srv.publicBansPicking = false;
        if (current) await save(null);
        else ctx.rerender();
      } else if (made) await save(made.id);
      else {
        srv.publicBansPicking = true;
        ctx.rerender();
      }
    });

    const opt = (pub, ic, title, text) =>
      h('button', { type: 'button', class: `srv-choice-opt ${showPublic === pub ? 'on' : ''}`, 'aria-pressed': String(showPublic === pub), onclick: () => choose(pub) }, icon(ic), h('b', null, title), h('span', null, text));
    const seg = h('div', { class: 'srv-choice' }, opt(false, 'lock', 'Private', 'Only mods see bans'), opt(true, 'megaphone', 'Public', 'Posted in a channel'));
    const body = [seg];
    if (!showPublic) {
      body.push(h('p', { class: 'srv-note' }, 'Only the moderator who bans sees it, and the mods who can read #mod-cases.'));
    } else {
      const pick = selectEl([['', 'Pick a channel…'], ...textChannels.map((c) => [c.id, `#${c.name}`])], current || '', run((v) => (v ? save(v) : ctx.rerender())));
      const createBtn = made ? null : h('button', { class: 'btn sm' }, icon('plus'), 'Create #public-execution');
      createBtn?.addEventListener(
        'click',
        withBusy(createBtn, async () => {
          const channel = await api('cases:createPublicChannel', ctx.botId, ctx.guildId);
          srv.channels = [...srv.channels, channel];
          await save(channel.id);
        }),
      );
      body.push(
        h('p', { class: 'srv-note' }, "Each ban is posted in this channel for everyone to see, with the member's name and the reason. Who banned them isn't shown."),
        h('div', { class: 'srv-inline-form' }, h('div', { class: 'grow', style: { minWidth: '160px' } }, pick), createBtn),
        current ? null : h('div', { class: 'callout' }, icon('info'), h('div', null, 'Bans stay private until you pick a channel.')),
        h('p', { class: 'srv-note' }, "Bans made here, by mods in the app and with /ban are posted. Bulk bans from Raid tools and bans made in Discord itself aren't."),
      );
    }
    return h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h3', null, 'Who sees bans'), current ? h('span', { class: 'badge coral' }, icon('megaphone'), 'Public') : h('span', { class: 'badge' }, icon('lock'), 'Private')),
      h('div', { class: 'stack' }, body),
    );
  },

  // Bans (from Discord's ban list) and kicks (from the audit log), with a switch between them.
  removedCard(ctx) {
    const { srv } = ctx;
    const kicks = srv.modList === 'kicks';
    const listHost = h('div');
    let query = '';
    const matches = (q, ...values) => !q || values.some((v) => v && String(v).toLowerCase().includes(q));
    const draw = () => {
      const error = kicks ? srv.kicksError : srv.bansError;
      const list = kicks ? srv.kicks : srv.bans;
      if (error) return listHost.replaceChildren(h('div', { class: 'callout warn', style: { margin: '0 16px 16px' } }, icon('alert'), h('div', null, error)));
      if (!list) return listHost.replaceChildren(srvSkeleton(4));
      const q = query.toLowerCase();
      const shown = kicks ? list.filter((k) => matches(q, k.user.username, k.user.global_name, k.user.id, k.reason)) : list.filter((b) => matches(q, b.user.username, b.user.global_name, b.user.id, b.reason));
      if (!shown.length) {
        const none = kicks ? ['No kicks', 'Nobody was kicked in the last 45 days (as far back as Discord keeps them).'] : ['No bans', 'Nobody is banned from this server.'];
        return listHost.replaceChildren(h('div', { class: 'empty' }, icon(list.length ? 'search' : 'shield'), h('h3', null, list.length ? `No ${kicks ? 'kicks' : 'bans'} match` : none[0]), list.length ? null : h('p', null, none[1])));
      }
      const who = (u, sub, extra) =>
        h(
          'div',
          { class: 'srv-who' },
          h('img', { class: 'avatar', src: userAvatar(u, 64), width: 34, height: 34, alt: '', loading: 'lazy' }),
          h('div', { class: 'srv-who-text' }, h('div', { class: 'srv-who-name' }, h('span', { class: 'ellipsis' }, displayName(u)), h('span', { class: 'srv-who-handle ellipsis' }, `@${u.username}`)), h('div', { class: 'srv-who-sub ellipsis', title: sub }, sub), extra),
        );
      const copyId = (u) => h('button', { class: 'icon-btn', title: `Copy user ID (${u.id})`, onclick: () => copyText(u.id, 'User ID copied') }, icon('copy'));
      listHost.replaceChildren(
        ...shown.slice(0, 300).map((item) => {
          if (!kicks) {
            return h(
              'div',
              { class: 'srv-tr' },
              who(item.user, item.reason ? `Reason: ${item.reason}` : 'No reason given'),
              h('div', { class: 'srv-row-end' }, h('span', { class: 'srv-row-actions' }, copyId(item.user)), h('button', { class: 'btn sm', onclick: () => Mod.unban(ctx, item.user.id, displayName(item.user)) }, icon('unlock'), 'Unban')),
            );
          }
          // Through the bot (a slash command, the mod portal), the moderator is named in the reason.
          const { reason, by, via } = ModLog.parseAuditReason(item.reason);
          const kicker = by ? by.name : item.executor ? displayName(item.executor) : 'someone';
          return h(
            'div',
            { class: 'srv-tr' },
            who(
              item.user,
              `Kicked by ${kicker}${via ? ` via ${via}` : ''} · ${fmtRelative(snowflakeDate(item.id))}`,
              reason ? h('div', { class: 'audit-reason' }, h('span', { class: 'audit-reason-label' }, 'Reason'), h('span', null, reason)) : null,
            ),
            h('div', { class: 'srv-row-end' }, h('span', { class: 'srv-row-actions' }, copyId(item.user)), h('button', { class: 'btn sm danger', title: 'Ban them, for example if they come back', onclick: () => Mod.ban(ctx, item.user.id, displayName(item.user)) }, icon('ban'), 'Ban')),
          );
        }),
        shown.length > 300 ? h('p', { class: 'srv-foot-note' }, `Showing the first 300 of ${fmtNum(shown.length)}. Search to find someone.`) : null,
      );
    };
    draw();
    const show = (which) => {
      srv.modList = which;
      ctx.rerender();
    };
    const count = (list) => (list ? h('span', { class: 'srv-seg-count num' }, `${fmtNum(list.length)}${list.length === 100 && kicks ? '+' : ''}`) : null);
    const reload = h('button', { class: 'icon-btn', title: kicks ? 'Load kicks again' : 'Load bans again', onclick: () => { if (kicks) { srv.kicks = null; srv.kicksError = null; ModerationTab.loadKicks(ctx); } else { srv.bans = null; srv.bansError = null; ModerationTab.loadBans(ctx); } ctx.rerender(); } }, icon('refresh'));
    return h(
      'section',
      { class: 'srv-table srv-removed' },
      h(
        'div',
        { class: 'srv-table-head' },
        h(
          'div',
          { class: 'seg', role: 'tablist' },
          h('button', { type: 'button', role: 'tab', 'aria-selected': String(!kicks), class: `seg-btn ${kicks ? '' : 'active'}`, onclick: () => show('bans') }, icon('ban'), 'Bans', count(srv.bans)),
          h('button', { type: 'button', role: 'tab', 'aria-selected': String(kicks), class: `seg-btn ${kicks ? 'active' : ''}`, onclick: () => show('kicks') }, icon('kick'), 'Kicks', count(srv.kicks)),
        ),
        h('div', { class: 'srv-search grow' }, searchBox(kicks ? 'Search kicks by name, ID or reason…' : 'Search bans by name, ID or reason…', (q) => { query = q; draw(); })),
        reload,
      ),
      kicks ? h('p', { class: 'srv-table-note' }, icon('info'), 'From the audit log, which Discord keeps for 45 days.') : null,
      listHost,
    );
  },

  // A strip across the page: type any user ID and act on it.
  quickCard(ctx) {
    const input = h('input', { class: 'input mono', placeholder: 'User ID, e.g. 123456789012345678', 'aria-label': 'User ID' });
    const withId = (fn) => () => {
      const id = input.value.trim();
      if (!isSnowflake(id)) return toast('Enter a valid user ID first.', 'error');
      fn(id);
    };
    return h(
      'section',
      { class: 'srv-strip' },
      h(
        'div',
        { class: 'srv-strip-label' },
        iconTile('hammer'),
        h('div', { class: 'grow' }, h('b', null, 'Act on a user ID'), h('span', null, 'Works for people who already left, or when the member list is unavailable. Recorded as cases in #mod-cases.')),
      ),
      h('div', { class: 'srv-strip-form' }, input),
      h(
        'div',
        { class: 'srv-strip-actions' },
        h('button', { class: 'btn sm', onclick: withId((id) => Mod.warn(ctx, id, id)) }, icon('alert'), 'Warn'),
        h('button', { class: 'btn sm', onclick: withId((id) => Mod.timeout(ctx, id, id)) }, icon('clock'), 'Timeout'),
        h('button', { class: 'btn sm', onclick: withId((id) => Mod.unban(ctx, id, id)) }, icon('unlock'), 'Unban'),
        h('button', { class: 'btn sm', onclick: withId((id) => Cases.showAll(ctx, id, id)) }, icon('list'), 'Cases'),
        h('span', { class: 'srv-strip-sep' }),
        h('button', { class: 'btn sm danger', onclick: withId((id) => Mod.kick(ctx, id, id)) }, icon('kick'), 'Kick'),
        h('button', { class: 'btn sm danger', onclick: withId((id) => Mod.ban(ctx, id, id)) }, icon('ban'), 'Ban'),
      ),
    );
  },

  pruneCard(ctx) {
    const days = selectEl([['1', '1 day'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days']], '30');
    const result = h('div', { class: 'srv-note' }, 'Kicks members with no roles who have not been active for the chosen time.');
    const countBtn = h('button', { class: 'btn sm' }, icon('search'), 'Count');
    countBtn.addEventListener(
      'click',
      withBusy(countBtn, async () => {
        const res = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/prune`, { query: { days: days.value } });
        result.textContent = `${fmtNum(res.pruned)} member(s) would be removed.`;
      }),
    );
    const pruneBtn = h('button', { class: 'btn sm danger' }, icon('eraser'), 'Prune');
    pruneBtn.addEventListener(
      'click',
      withBusy(pruneBtn, async () => {
        if (!(await confirmDialog({ title: 'Prune inactive members?', message: `Members with no roles who were inactive for ${days.value} day(s) will be kicked.`, confirmLabel: 'Prune', danger: true }))) return;
        const res = await rest(ctx.botId, 'POST', `/guilds/${ctx.guildId}/prune`, { body: { days: Number(days.value), compute_prune_count: true }, reason: 'Pruned in Discord Server Builder' });
        result.textContent = `Pruned ${fmtNum(res.pruned)} member(s).`;
        ctx.srv.members = null;
        toast(`Pruned ${fmtNum(res.pruned)} member(s)`);
      }),
    );
    return h(
      'section',
      { class: 'card srv-danger-card' },
      h('div', { class: 'card-head' }, iconTile('eraser', 'danger'), h('h3', null, 'Prune inactive members')),
      h('div', { class: 'stack', style: { gap: '10px' } }, result, h('div', { class: 'srv-inline-form' }, h('div', { class: 'grow', style: { minWidth: '110px' } }, days), countBtn, pruneBtn)),
    );
  },
};

/* ======================= Channels ======================= */
const ChannelsTab = {
  overwrite(ctx, ch) {
    return (ch.permission_overwrites || []).find((o) => o.id === ctx.guildId);
  },
  isLocked(ctx, ch) {
    const ow = ChannelsTab.overwrite(ctx, ch);
    return !!ow && (BigInt(ow.deny) & (isVoice(ch.type) ? PERM.CONNECT : PERM.SEND_MESSAGES)) !== 0n;
  },
  isPrivate(ctx, ch) {
    const ow = ChannelsTab.overwrite(ctx, ch);
    return !!ow && (BigInt(ow.deny) & PERM.VIEW_CHANNEL) !== 0n;
  },

  groups(ctx) {
    const channels = ctx.srv.channels;
    const order = (a, b) => isVoice(a.type) - isVoice(b.type) || a.position - b.position;
    const groups = [{ category: null, channels: channels.filter((c) => c.type !== 4 && !c.parent_id).sort(order) }];
    for (const cat of channels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position)) {
      groups.push({ category: cat, channels: channels.filter((c) => c.parent_id === cat.id).sort(order) });
    }
    return groups.filter((g) => g.category || g.channels.length);
  },

  headActions(ctx) {
    return ctx.mod ? [] : [h('button', { class: 'btn sm primary', onclick: () => ChannelsTab.create(ctx) }, icon('plus'), 'New channel')];
  },

  render(ctx, el) {
    const { srv } = ctx;
    if (!(srv.channelPicks instanceof Set)) srv.channelPicks = new Set();
    const picks = srv.channelPicks;
    for (const id of picks) if (!srv.channels.some((c) => c.id === id)) picks.delete(id);
    const picking = picks.size > 0;
    const collapsed = (srv.collapsedCats ||= new Set());
    const selected = picking ? null : srv.channels.find((c) => c.id === srv.selectedChannelId);
    const togglePick = (id) => {
      if (picks.has(id)) picks.delete(id);
      else picks.add(id);
      ctx.rerender();
    };
    // While some are picked, a click picks; otherwise it opens the channel's panel (a second click closes it).
    const open = (id) => {
      if (picks.size) return togglePick(id);
      srv.selectedChannelId = srv.selectedChannelId === id ? null : id;
      ctx.rerender();
    };
    // Picking a category picks (or unpicks) its channels with it.
    const pickCategory = (cat) => {
      const on = !picks.has(cat.id);
      for (const c of [cat, ...srv.channels.filter((x) => x.parent_id === cat.id)]) {
        if (on) picks.add(c.id);
        else picks.delete(c.id);
      }
      ctx.rerender();
    };
    const reload = h('button', { class: 'btn sm ghost', title: 'Load the channels again from Discord' }, icon('refresh'), 'Reload');
    reload.addEventListener(
      'click',
      withBusy(reload, async () => {
        srv.channels = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/channels`);
        ctx.rerender();
      }),
    );

    const groups = ChannelsTab.groups(ctx);
    const list = h('div', { class: `srv-chan-list ${picking ? 'picking' : ''}`, role: 'list' });
    const draw = () => {
      const q = (srv.channelQuery || '').trim().toLowerCase();
      const match = (c) => !q || c.name.toLowerCase().includes(q) || c.id === q;
      const parts = [];
      for (const group of groups) {
        const cat = group.category;
        const catMatch = cat && q && match(cat);
        const channels = catMatch ? group.channels : group.channels.filter(match);
        if (q && !channels.length && !catMatch) continue;
        const closed = !q && cat && collapsed.has(cat.id);
        parts.push(
          h(
            'div',
            { class: `srv-cat ${closed ? 'collapsed' : ''}` },
            cat ? ChannelsTab.categoryHead(ctx, cat, group.channels.length, { picks, closed, open, pickCategory, toggle: () => { if (collapsed.has(cat.id)) collapsed.delete(cat.id); else collapsed.add(cat.id); draw(); } }) : null,
            closed ? null : channels.map((ch) => ChannelsTab.channelRow(ctx, ch, { picks, open, togglePick })),
          ),
        );
      }
      list.replaceChildren(...(parts.length ? parts : [h('div', { class: 'empty' }, icon(q ? 'search' : 'hash'), h('h3', null, q ? 'No channels match' : 'No channels yet'), q ? null : h('p', null, 'Make one with New channel, or lay out a whole server in Build & backups.'))]));
    };
    draw();

    const cats = srv.channels.filter((c) => c.type === 4);
    const allClosed = cats.length > 0 && cats.every((c) => collapsed.has(c.id));
    const foldBtn = cats.length
      ? h('button', { class: 'icon-btn', title: allClosed ? 'Open every category' : 'Fold every category', onclick: () => { if (allClosed) collapsed.clear(); else for (const c of cats) collapsed.add(c.id); ctx.rerender(); } }, icon(allClosed ? 'chevronsUpDown' : 'layers'))
      : null;

    const panel = picking ? ChannelsTab.bulkPanel(ctx, picks) : selected ? ChannelsTab.panel(ctx, selected) : null;
    if (!panel) srv.panelKey = null;
    el.append(
      h(
        'div',
        { class: 'srv-toolbar' },
        h('div', { class: 'srv-search' }, searchBox('Find a channel…', (q) => { srv.channelQuery = q; draw(); }, srv.channelQuery || '')),
        h('span', { class: 'srv-count' }, h('b', { class: 'num' }, fmtNum(srv.channels.length - cats.length)), ` channels in `, h('b', { class: 'num' }, fmtNum(cats.length)), cats.length === 1 ? ' category' : ' categories'),
        h('div', { class: 'grow' }),
        foldBtn,
        reload,
      ),
      panel ? h('div', { class: 'srv-with-panel' }, list, panel) : list,
      panel ? null : h('p', { class: 'srv-hint' }, icon('info'), ctx.mod ? 'Click a channel to lock it, set slowmode or purge messages. Tick several to lock them or set slowmode at once.' : 'Click a channel to manage it. Tick several (or a whole category) to lock, move, clone or delete them at once.'),
    );
  },

  categoryHead(ctx, cat, count, { picks, closed, open, pickCategory, toggle }) {
    const { srv } = ctx;
    const on = picks.has(cat.id);
    return h(
      'div',
      { class: `srv-cat-head ${on ? 'picked' : ''} ${!picks.size && srv.selectedChannelId === cat.id ? 'selected' : ''}` },
      pickBox(on, () => pickCategory(cat), { title: `Select ${cat.name} and its channels` }),
      h('button', { class: 'srv-cat-toggle', title: closed ? 'Open' : 'Fold', 'aria-expanded': String(!closed), onclick: toggle }, icon('chevronDown')),
      h('button', { class: 'srv-cat-name', title: cat.name, onclick: () => (picks.size ? pickCategory(cat) : open(cat.id)) }, h('span', { class: 'ellipsis' }, cat.name)),
      ChannelsTab.isPrivate(ctx, cat) ? h('span', { class: 'srv-cat-flag', title: 'Private category' }, icon('eyeOff')) : null,
      h('span', { class: 'srv-cat-count num' }, count),
    );
  },

  channelRow(ctx, ch, { picks, open, togglePick }) {
    const { srv } = ctx;
    const picked = picks.has(ch.id);
    const selected = !picks.size && srv.selectedChannelId === ch.id;
    return h(
      'div',
      { class: `srv-chan ${picked ? 'picked' : ''} ${selected ? 'selected' : ''}`, role: 'listitem', tabindex: 0, onclick: () => open(ch.id), onkeydown: rowKeys },
      pickBox(picked, () => togglePick(ch.id), { title: `Select #${ch.name}` }),
      h('span', { class: 'srv-chan-icon', title: CHANNEL_LABEL[ch.type] || 'Channel' }, icon(CHANNEL_ICON[ch.type] || 'hash')),
      h('span', { class: 'srv-chan-name ellipsis', title: ch.name }, ch.name),
      ch.topic ? h('span', { class: 'srv-chan-topic ellipsis', title: ch.topic }, ch.topic) : h('span', { class: 'grow' }),
      h(
        'span',
        { class: 'srv-chan-badges' },
        ChannelsTab.isLocked(ctx, ch) ? h('span', { class: 'badge coral' }, icon('lock'), 'Locked') : null,
        ChannelsTab.isPrivate(ctx, ch) ? h('span', { class: 'badge peri' }, icon('eyeOff'), 'Private') : null,
        ch.rate_limit_per_user ? h('span', { class: 'badge', title: 'Slowmode' }, icon('clock'), `${ch.rate_limit_per_user}s`) : null,
        ch.nsfw ? h('span', { class: 'badge coral' }, '18+') : null,
      ),
    );
  },

  // While picking: what can be done to the picked channels and categories.
  bulkPanel(ctx, picks) {
    const { srv } = ctx;
    const picked = srv.channels.filter((c) => picks.has(c.id));
    const channels = picked.filter((c) => c.type !== 4);
    const all = srv.channels.map((c) => c.id);
    const action = (label, ic, cls, run, disabled = false) => {
      const btn = h('button', { class: `btn sm ${cls}`, disabled }, icon(ic), label);
      btn.addEventListener('click', withBusy(btn, run));
      return btn;
    };
    const sections = [];
    const row = (...controls) => h('div', { class: 'srv-inline-form' }, controls);

    sections.push(
      panelSec(
        'Lock',
        'Stops @everyone sending messages (or joining voice). The bot tells members in each channel.',
        row(action('Lock', 'lock', '', () => ChannelsTab.bulkLock(ctx, channels, true), !channels.length), action('Unlock', 'unlock', '', () => ChannelsTab.bulkLock(ctx, channels, false), !channels.length)),
      ),
    );
    const slowable = channels.filter((c) => [0, 15].includes(c.type));
    const slow = selectEl(SLOWMODE_OPTIONS, '0');
    sections.push(
      panelSec(
        'Slowmode',
        slowable.length ? `For the ${slowable.length} text and forum channel${slowable.length === 1 ? '' : 's'} picked.` : 'Pick text or forum channels.',
        row(h('div', { class: 'grow', style: { minWidth: '110px' } }, slow), action('Set', 'clock', '', () => ChannelsTab.bulkSlowmode(ctx, slowable, Number(slow.value)), !slowable.length)),
      ),
    );

    if (!ctx.mod) {
      const others = srv.channels.filter((c) => c.type === 4 && !picks.has(c.id)).sort((a, b) => a.position - b.position);
      const parent = selectEl([['', 'No category'], ...others.map((c) => [c.id, c.name])], '');
      sections.push(panelSec('Move', 'Into a category, keeping their permissions.', row(h('div', { class: 'grow', style: { minWidth: '140px' } }, parent), action('Move', 'folder', '', () => ChannelsTab.bulkMove(ctx, channels, parent.value), !channels.length))));
      sections.push(panelSec('Clone', 'Copies each one with its settings and permissions. A picked category is copied with the picked channels in it.', row(action('Clone', 'copy', '', () => ChannelsTab.bulkClone(ctx, picks), !picked.length))));
      sections.push(
        h(
          'section',
          { class: 'srv-panel-sec danger' },
          h('div', { class: 'srv-sec-title' }, 'Delete'),
          h('p', { class: 'srv-sec-hint' }, 'Deleting a channel deletes its messages too. This cannot be undone.'),
          row(action(`Delete ${ChannelsTab.count(picked) || ''}`.trim(), 'trash', 'danger', () => ChannelsTab.bulkDelete(ctx, picks), !picked.length)),
        ),
      );
    }

    return sidePanel(
      srv,
      'c:bulk',
      'Selected channels',
      panelHead(iconTile('select'), picked.length ? `${ChannelsTab.count(picked)} picked` : 'Pick channels', 'Click more channels to add them. A category brings its channels.', () => { picks.clear(); ctx.rerender(); }),
      h(
        'div',
        { class: 'srv-panel-badges' },
        h('button', { class: 'btn sm ghost', disabled: all.every((id) => picks.has(id)), onclick: () => { for (const id of all) picks.add(id); ctx.rerender(); } }, 'Select all'),
        h('button', { class: 'btn sm ghost', onclick: () => { picks.clear(); ctx.rerender(); } }, icon('x'), 'Clear'),
      ),
      sections,
    );
  },

  // "2 channels and 1 category"
  count(list) {
    const channels = list.filter((c) => c.type !== 4).length;
    const categories = list.length - channels;
    return [channels && `${channels} channel${channels === 1 ? '' : 's'}`, categories && `${categories} categor${categories === 1 ? 'y' : 'ies'}`].filter(Boolean).join(' and ');
  },

  async bulkLock(ctx, channels, lock) {
    const todo = channels.filter((c) => ChannelsTab.isLocked(ctx, c) !== lock);
    const result = await Bulk.run(`${lock ? 'Locking' : 'Unlocking'} ${todo.length} channel${todo.length === 1 ? '' : 's'}…`, todo, async (ch) => {
      ChannelsTab.replaceChannel(ctx, await api('channel:lock', ctx.botId, ctx.guildId, ch.id, lock, 'Discord Server Builder', true));
    });
    const skipped = channels.length - todo.length;
    Bulk.report(lock ? 'Locked' : 'Unlocked', result, skipped ? `${skipped} already ${lock ? 'locked' : 'unlocked'}` : '');
    ctx.rerender();
  },

  async bulkSlowmode(ctx, channels, seconds) {
    const result = await Bulk.run(`Setting slowmode on ${channels.length} channel${channels.length === 1 ? '' : 's'}…`, channels, async (ch) => {
      ChannelsTab.replaceChannel(ctx, await rest(ctx.botId, 'PATCH', `/channels/${ch.id}`, { body: { rate_limit_per_user: seconds }, reason: 'Discord Server Builder' }));
    });
    Bulk.report(seconds ? 'Slowmode set on' : 'Slowmode turned off on', result);
    ctx.rerender();
  },

  async bulkMove(ctx, channels, parentId) {
    const todo = channels.filter((c) => (c.parent_id || '') !== parentId);
    const result = await Bulk.run(`Moving ${todo.length} channel${todo.length === 1 ? '' : 's'}…`, todo, async (ch) => {
      ChannelsTab.replaceChannel(ctx, await rest(ctx.botId, 'PATCH', `/channels/${ch.id}`, { body: { parent_id: parentId || null }, reason: 'Discord Server Builder' }));
    });
    Bulk.report('Moved', result);
    ctx.rerender();
  },

  // What to send to make a copy of a channel: its settings and permission overwrites, next to it.
  copyOf(ch, parentId) {
    const keys = ['name', 'type', 'position', 'topic', 'nsfw', 'rate_limit_per_user', 'bitrate', 'user_limit', 'rtc_region', 'video_quality_mode', 'default_auto_archive_duration', 'default_thread_rate_limit_per_user', 'default_reaction_emoji', 'default_sort_order', 'default_forum_layout'];
    const body = {};
    for (const key of keys) if (ch[key] != null) body[key] = ch[key];
    body.permission_overwrites = (ch.permission_overwrites || []).map(({ id, type, allow, deny }) => ({ id, type, allow, deny }));
    if (ch.available_tags?.length) body.available_tags = ch.available_tags.map(({ name, moderated, emoji_id, emoji_name }) => ({ name, moderated, emoji_id, emoji_name }));
    if (ch.type !== 4 && parentId) body.parent_id = parentId;
    return body;
  },

  async bulkClone(ctx, picks) {
    const { srv } = ctx;
    const order = (a, b) => isVoice(a.type) - isVoice(b.type) || a.position - b.position;
    const picked = srv.channels.filter((c) => picks.has(c.id));
    const categories = picked.filter((c) => c.type === 4).sort((a, b) => a.position - b.position);
    const copied = new Set(categories.map((c) => c.id));
    // Each picked category followed by its picked channels, then the other picked channels.
    const jobs = [...categories.flatMap((cat) => [cat, ...picked.filter((c) => c.parent_id === cat.id).sort(order)]), ...picked.filter((c) => c.type !== 4 && !copied.has(c.parent_id)).sort(order)];
    const copies = new Map(); // category id -> its copy's id
    const result = await Bulk.run(`Cloning ${jobs.length}…`, jobs, async (ch) => {
      const parent = copies.get(ch.parent_id) || ch.parent_id;
      const made = await rest(ctx.botId, 'POST', `/guilds/${ctx.guildId}/channels`, { body: ChannelsTab.copyOf(ch, parent), reason: 'Cloned in Discord Server Builder' });
      if (ch.type === 4) copies.set(ch.id, made.id);
    });
    srv.channels = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/channels`).catch(() => srv.channels);
    picks.clear();
    Bulk.report('Cloned', result);
    ctx.rerender();
  },

  async bulkDelete(ctx, picks) {
    const { srv } = ctx;
    // Channels first, then the categories they were in.
    const picked = srv.channels.filter((c) => picks.has(c.id)).sort((a, b) => (a.type === 4) - (b.type === 4));
    const left = picked.filter((c) => c.type === 4).reduce((n, cat) => n + srv.channels.filter((c) => c.parent_id === cat.id && !picks.has(c.id)).length, 0);
    const ok = await confirmDialog({
      title: `Delete ${ChannelsTab.count(picked)}?`,
      message: `${Bulk.names(picked.map((c) => (c.type === 4 ? c.name.toUpperCase() : `#${c.name}`)))}. ${left ? `${left} channel${left === 1 ? '' : 's'} not picked stay, outside any category. ` : ''}This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
      requireText: picked.length >= 5 ? 'delete' : undefined,
    });
    if (!ok) return;
    const result = await Bulk.run(`Deleting ${ChannelsTab.count(picked)}…`, picked, (ch) => rest(ctx.botId, 'DELETE', `/channels/${ch.id}`, { reason: 'Deleted in Discord Server Builder' }));
    ChannelsTab.forget(ctx, result.done.map((c) => c.id));
    Bulk.report('Deleted', result);
    ctx.rerender();
  },

  replaceChannel(ctx, channel) {
    ctx.srv.channels = ctx.srv.channels.map((c) => (c.id === channel.id ? channel : c));
  },

  panel(ctx, ch) {
    const textLike = [0, 5].includes(ch.type);
    const purgeable = [0, 2, 5, 13].includes(ch.type);
    const locked = ChannelsTab.isLocked(ctx, ch);
    const reason = 'Discord Server Builder';
    const sections = [];

    if (textLike && !ctx.mod) {
      const msg = h('textarea', { class: 'textarea', placeholder: `Message #${ch.name}`, maxlength: 2000 });
      const sendBtn = h('button', { class: 'btn sm primary' }, icon('send'), 'Send');
      sendBtn.addEventListener(
        'click',
        withBusy(sendBtn, async () => {
          if (!msg.value.trim()) return;
          await rest(ctx.botId, 'POST', `/channels/${ch.id}/messages`, { body: { content: msg.value } });
          msg.value = '';
          toast(`Sent to #${ch.name}`);
        }),
      );
      sections.push(panelSec('Send a message as the bot', null, msg, h('div', { class: 'srv-inline-form end' }, sendBtn)));
    }

    if (purgeable) {
      const count = h('input', { class: 'input', type: 'number', min: 1, max: 1000, value: '50', style: { width: '96px' }, 'aria-label': 'How many messages' });
      const purgeBtn = h('button', { class: 'btn sm danger' }, icon('eraser'), 'Purge');
      purgeBtn.addEventListener(
        'click',
        withBusy(purgeBtn, async () => {
          const n = Math.min(1000, Math.max(1, Number(count.value) || 0));
          if (!(await confirmDialog({ title: `Purge ${n} messages?`, message: `Deletes the latest ${n} messages in #${ch.name}. Pinned messages and anything older than 14 days are skipped.`, confirmLabel: 'Purge', danger: true }))) return;
          const res = await api('channel:purge', ctx.botId, ch.id, n, reason);
          toast(`Deleted ${res.deleted} message(s)${res.skipped ? `, skipped ${res.skipped}` : ''}`);
        }),
      );
      sections.push(panelSec('Purge recent messages', 'Up to 1000. Pinned messages and anything older than 14 days are skipped.', h('div', { class: 'srv-inline-form' }, count, h('span', { class: 'grow' }), purgeBtn)));
    }

    if (ch.type !== 4) {
      const lockBtn = h('button', { class: `btn sm ${locked ? 'primary' : ''}` }, icon(locked ? 'unlock' : 'lock'), locked ? 'Unlock' : 'Lock');
      lockBtn.addEventListener(
        'click',
        withBusy(lockBtn, async () => {
          ChannelsTab.replaceChannel(ctx, await api('channel:lock', ctx.botId, ctx.guildId, ch.id, !locked, reason, true));
          toast(locked ? `Unlocked #${ch.name}` : `Locked #${ch.name}`);
          ctx.rerender();
        }),
      );
      sections.push(
        h(
          'section',
          { class: 'srv-panel-sec' },
          h(
            'div',
            { class: 'srv-setting' },
            h('div', { class: 'grow' }, h('b', null, locked ? 'Locked' : 'Lock'), h('small', null, locked ? `@everyone can't ${isVoice(ch.type) ? 'join' : 'send messages'} here.` : `${isVoice(ch.type) ? 'Stops @everyone joining.' : 'Stops @everyone sending messages.'} The bot tells members in the channel.`)),
            lockBtn,
          ),
        ),
      );
    }

    if ([0, 15].includes(ch.type)) {
      const slow = selectEl(SLOWMODE_OPTIONS, String(ch.rate_limit_per_user || 0), async (value) => {
        try {
          ChannelsTab.replaceChannel(ctx, await rest(ctx.botId, 'PATCH', `/channels/${ch.id}`, { body: { rate_limit_per_user: Number(value) }, reason }));
          toast(Number(value) ? `Slowmode set to ${value}s` : 'Slowmode off');
          ctx.rerender();
        } catch (err) {
          toastError(err);
        }
      });
      sections.push(h('section', { class: 'srv-panel-sec' }, h('div', { class: 'srv-setting' }, h('div', { class: 'grow' }, h('b', null, 'Slowmode'), h('small', null, 'How long members wait between messages.')), h('div', { style: { width: '104px', flexShrink: 0 } }, slow))));
    }

    // Renaming and deleting channels stay with the owner.
    if (!ctx.mod) sections.push(...ChannelsTab.ownerSections(ctx, ch, reason));
    if (!ctx.mod) {
      const kind = ch.type === 4 ? 'category' : 'channel';
      const deleteBtn = h('button', { class: 'btn sm danger', title: `Delete this ${kind}` }, icon('trash'), `Delete ${kind}`);
      deleteBtn.addEventListener('click', withBusy(deleteBtn, () => ChannelsTab.remove(ctx, ch)));
      sections.push(h('section', { class: 'srv-panel-sec danger' }, h('div', { class: 'srv-sec-title' }, 'Delete'), h('p', { class: 'srv-sec-hint' }, ch.type === 4 ? 'Its channels stay, outside any category.' : 'Its messages go with it. This cannot be undone.'), h('div', { class: 'srv-inline-form' }, deleteBtn)));
    }

    const overrides = ch.permission_overwrites?.length || 0;
    const state = [ChannelsTab.isPrivate(ctx, ch) ? 'Private' : null, ChannelsTab.isLocked(ctx, ch) ? 'Locked' : null].filter(Boolean).join(' · ');
    return sidePanel(
      ctx.srv,
      `c:${ch.id}`,
      `${ch.name}, channel details`,
      panelHead(
        iconTile(CHANNEL_ICON[ch.type] || 'hash', ch.type === 4 ? 'mid' : ''),
        ch.name,
        h('span', { class: 'srv-panel-sub-row' }, CHANNEL_LABEL[ch.type] || 'Channel', h('button', { class: 'srv-copy mono', title: 'Copy channel ID', onclick: () => copyText(ch.id, 'Channel ID copied') }, ch.id, icon('copy'))),
        () => { ctx.srv.selectedChannelId = null; ctx.rerender(); },
      ),
      h(
        'section',
        { class: 'srv-panel-sec' },
        h(
          'button',
          { class: 'srv-link-row', onclick: () => ChannelPerms.open(ctx, ch), title: 'See every role and member override on this channel' },
          iconTile('shield', 'mid'),
          h('span', { class: 'grow' }, h('b', null, 'Permissions'), h('small', null, `${overrides ? `${overrides} override${overrides === 1 ? '' : 's'}` : 'No overrides'}${state ? ` · ${state}` : ''}`)),
          icon('chevronRight'),
        ),
      ),
      ch.topic && ctx.mod ? panelSec('Topic', null, h('p', { class: 'srv-topic' }, ch.topic)) : null,
      sections.length ? sections : panelSec(null, null, h('p', { class: 'srv-note' }, 'Nothing to moderate on a category.')),
    );
  },

  ownerSections(ctx, ch, reason) {
    const sections = [];
    const nameInput = h('input', { class: 'input', value: ch.name, maxlength: 100, 'aria-label': 'Name' });
    const topicInput = !isVoice(ch.type) && ch.type !== 4 ? h('input', { class: 'input', value: ch.topic || '', placeholder: 'Topic', maxlength: 1024, 'aria-label': 'Topic' }) : null;
    const saveBtn = h('button', { class: 'btn sm' }, icon('save'), 'Save');
    saveBtn.addEventListener(
      'click',
      withBusy(saveBtn, async () => {
        const body = { name: nameInput.value.trim() };
        if (topicInput) body.topic = topicInput.value;
        ChannelsTab.replaceChannel(ctx, await rest(ctx.botId, 'PATCH', `/channels/${ch.id}`, { body, reason }));
        toast('Channel updated');
        ctx.rerender();
      }),
    );
    sections.push(panelSec(topicInput ? 'Name and topic' : 'Name', null, nameInput, topicInput, h('div', { class: 'srv-inline-form end' }, saveBtn)));
    return sections;
  },

  async remove(ctx, ch) {
    const kind = ch.type === 4 ? 'category' : 'channel';
    const inside = ch.type === 4 ? ctx.srv.channels.filter((c) => c.parent_id === ch.id).length : 0;
    const message = `${inside ? `Its ${inside} channel${inside === 1 ? '' : 's'} stay, outside any category. ` : ''}This cannot be undone.`;
    if (!(await confirmDialog({ title: `Delete the ${kind} ${ch.name}?`, message, confirmLabel: 'Delete', danger: true }))) return;
    await rest(ctx.botId, 'DELETE', `/channels/${ch.id}`, { reason: 'Discord Server Builder' });
    ChannelsTab.forget(ctx, [ch.id]);
    toast(`Deleted ${ch.name}`);
    ctx.rerender();
  },

  // Drops deleted channels from the list; a deleted category's channels end up outside any category.
  forget(ctx, ids) {
    const { srv } = ctx;
    const gone = new Set(ids);
    srv.channels = srv.channels.filter((c) => !gone.has(c.id)).map((c) => (gone.has(c.parent_id) ? { ...c, parent_id: null } : c));
    if (gone.has(srv.selectedChannelId)) srv.selectedChannelId = null;
    for (const id of gone) srv.channelPicks?.delete(id);
  },

  async create(ctx) {
    const name = h('input', { class: 'input', placeholder: 'new-channel', maxlength: 100 });
    // Discord rejects Announcement and Stage channels unless the server has Community enabled.
    const community = ctx.srv.guild.features?.includes('COMMUNITY');
    const typeOptions = [['0', '# Text'], ['2', '🔊 Voice'], ['15', '💬 Forum'], ['4', '📁 Category'], ['5', '📢 Announcement'], ['13', '🎙️ Stage']];
    const type = h(
      'select',
      { class: 'select' },
      typeOptions.map(([value, label]) => {
        const locked = !community && (value === '5' || value === '13');
        return h('option', { value, disabled: locked }, locked ? `${label} (Community only)` : label);
      }),
    );
    type.value = '0';
    const parent = selectEl([['', 'No category'], ...ctx.srv.channels.filter((c) => c.type === 4).sort((a, b) => a.position - b.position).map((c) => [c.id, c.name])], '');
    await openModal({
      title: 'New channel',
      body: [
        field('Name', name),
        h('div', { class: 'grid cols-2', style: { gap: '12px' } }, field('Type', type), field('Category', parent)),
        community ? null : h('p', { class: 'subtle', style: { fontSize: 'calc(12rem / 14)' } }, 'Announcement and Stage channels need Community turned on (Server Settings → Enable Community in Discord).'),
      ],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Create',
          kind: 'primary',
          icon: 'plus',
          onClick: async () => {
            if (!name.value.trim()) return false;
            const body = { name: name.value.trim(), type: Number(type.value) };
            if (parent.value && body.type !== 4) body.parent_id = parent.value;
            const ch = await rest(ctx.botId, 'POST', `/guilds/${ctx.guildId}/channels`, { body, reason: 'Created in Discord Server Builder' });
            ctx.srv.channels.push(ch);
            ctx.srv.selectedChannelId = ch.id;
            toast(`Created ${ch.name}`);
            ctx.rerender();
          },
        },
      ],
    });
  },
};

/* ======================= Audit log ======================= */
const AUDIT_ACTIONS = {
  1: 'updated the server', 10: 'created channel', 11: 'updated channel', 12: 'deleted channel',
  13: 'added a permission to', 14: 'changed permissions on', 15: 'removed a permission from',
  20: 'kicked', 21: 'pruned members', 22: 'banned', 23: 'unbanned', 24: 'updated member', 25: 'changed roles of',
  26: 'moved members', 27: 'disconnected', 28: 'added bot', 30: 'created role', 31: 'updated role', 32: 'deleted role',
  40: 'created an invite', 41: 'updated an invite', 42: 'deleted an invite', 50: 'created webhook', 51: 'updated webhook', 52: 'deleted webhook',
  60: 'added emoji', 61: 'updated emoji', 62: 'deleted emoji', 72: 'deleted a message from', 73: 'bulk deleted messages in',
  74: 'pinned a message in', 75: 'unpinned a message in', 80: 'added integration', 81: 'updated integration', 82: 'removed integration',
  83: 'started a stage in', 84: 'updated a stage in', 85: 'ended a stage in', 90: 'added sticker', 91: 'updated sticker', 92: 'deleted sticker',
  100: 'created event', 101: 'updated event', 102: 'cancelled event', 110: 'created thread', 111: 'updated thread', 112: 'deleted thread',
  121: 'updated command permissions', 140: 'created AutoMod rule', 141: 'updated AutoMod rule', 142: 'deleted AutoMod rule',
  143: 'AutoMod blocked a message from', 144: 'AutoMod flagged a message from', 145: 'AutoMod timed out',
};
const AUDIT_FILTERS = [
  ['', 'All actions'],
  ['moderation', 'Kicks, bans & timeouts'],
  ['channels', 'Channels'],
  ['roles', 'Roles'],
  ['messages', 'Messages'],
];
const AUDIT_GROUPS = {
  moderation: [20, 21, 22, 23, 24, 25, 27, 145],
  channels: [10, 11, 12, 13, 14, 15],
  roles: [30, 31, 32, 25],
  messages: [72, 73, 74, 75, 143, 144],
};

const AuditTab = {
  async load(ctx, before) {
    const { srv } = ctx;
    srv.auditLoading = true;
    try {
      const res = await rest(ctx.botId, 'GET', `/guilds/${ctx.guildId}/audit-logs`, { query: { limit: 100, before } });
      const users = Object.fromEntries((res.users || []).map((u) => [u.id, u]));
      srv.audit = {
        entries: [...(before ? srv.audit.entries : []), ...res.audit_log_entries],
        users: { ...(before ? srv.audit.users : {}), ...users },
        more: res.audit_log_entries.length === 100,
      };
      srv.auditError = null;
    } catch (err) {
      srv.auditError = err.message;
    }
    srv.auditLoading = false;
    ctx.rerender();
  },

  render(ctx, el) {
    const { srv } = ctx;
    if (!srv.audit && !srv.auditLoading && !srv.auditError) AuditTab.load(ctx);
    srv.auditFilter ??= '';
    const reload = h('button', { class: 'icon-btn', title: 'Load the audit log again' }, icon('refresh'));
    reload.addEventListener('click', () => {
      srv.audit = null;
      AuditTab.load(ctx);
      ctx.rerender();
    });
    if (!ctx.mod) el.append(ServerLogs.card(ctx));
    const short = { '': 'All', moderation: 'Moderation', channels: 'Channels', roles: 'Roles', messages: 'Messages' };
    const filters = h(
      'div',
      { class: 'seg', role: 'radiogroup', 'aria-label': 'Show' },
      AUDIT_FILTERS.map(([value, label]) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(srv.auditFilter === value), class: `seg-btn ${srv.auditFilter === value ? 'active' : ''}`, title: label, onclick: () => { srv.auditFilter = value; ctx.rerender(); } }, short[value] ?? label),
      ),
    );
    const card = h(
      'section',
      { class: 'srv-table srv-audit-log' },
      h('div', { class: 'srv-table-head' }, h('div', { class: 'grow' }, h('h3', null, 'Audit log'), h('p', { class: 'srv-table-sub' }, "Discord's own record of changes, newest first.")), filters, reload),
    );
    el.append(card);
    if (srv.auditError) return card.append(h('div', { class: 'callout warn', style: { margin: '0 16px 16px' } }, icon('alert'), h('div', null, h('b', null, 'Could not load the audit log. '), srv.auditError, ' The bot needs the View Audit Log permission.')));
    if (!srv.audit) return card.append(srvSkeleton(6));

    const group = AUDIT_GROUPS[srv.auditFilter];
    const entries = srv.audit.entries.filter((e) => !group || group.includes(e.action_type));
    if (!entries.length) card.append(h('div', { class: 'empty' }, icon('list'), h('h3', null, 'Nothing here yet'), h('p', null, srv.auditFilter ? 'Nothing of this kind in what has been loaded so far.' : 'Changes made in the server show up here.')));
    // Grouped by day, with the day as a heading that stays in view while you scroll.
    let day = null;
    for (const e of entries) {
      const when = snowflakeDate(e.id);
      const key = when.toDateString();
      if (key !== day) {
        day = key;
        card.append(h('div', { class: 'srv-day' }, AuditTab.dayLabel(when)));
      }
      card.append(AuditTab.row(ctx, e));
    }
    if (srv.audit.more) card.append(h('div', { class: 'srv-more' }, h('button', { class: 'btn sm', disabled: srv.auditLoading, onclick: () => AuditTab.load(ctx, srv.audit.entries[srv.audit.entries.length - 1].id) }, icon('history'), 'Load older entries')));
  },

  // "Today", "Yesterday", or the date.
  dayLabel(date) {
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
  },

  targetName(ctx, e) {
    const { srv } = ctx;
    const changedName = e.changes?.find((c) => c.key === 'name');
    const fallback = changedName?.new_value || changedName?.old_value;
    const t = e.action_type;
    if ([20, 22, 23, 24, 25, 27, 28, 72, 143, 144, 145].includes(t)) {
      const user = srv.audit.users[e.target_id];
      return user ? `${displayName(user)}` : e.target_id;
    }
    if ((t >= 10 && t <= 15) || [73, 74, 75, 83, 84, 85].includes(t)) {
      const id = t >= 72 ? e.options?.channel_id || e.target_id : e.target_id;
      const ch = srv.channels.find((c) => c.id === id);
      return ch ? `#${ch.name}` : fallback ? `#${fallback}` : '';
    }
    if (t >= 30 && t <= 32) {
      const role = srv.roles.find((r) => r.id === e.target_id);
      return role ? `@${role.name}` : fallback ? `@${fallback}` : '';
    }
    return fallback || '';
  },

  row(ctx, e) {
    const executor = ctx.srv.audit.users[e.user_id];
    const t = e.action_type;
    // A lock shows as a permission change on @everyone; say what it really was.
    const lock = ModLog.lockFromAudit(e, ctx.guildId, ctx.srv.channels.find((c) => c.id === e.target_id)?.type);
    // Done through the bot (a slash command or the mod portal): the moderator and how are in the reason.
    const { reason, by, via } = ModLog.parseAuditReason(e.reason);
    const coral = lock === 'locked' || [12, 20, 21, 22, 27, 32, 72, 73, 143, 144, 145].includes(t);
    const teal = lock === 'unlocked' || [10, 23, 28, 30, 40].includes(t);
    const ic = lock ? (lock === 'locked' ? 'lock' : 'unlock') : { 20: 'kick', 22: 'ban', 23: 'unlock', 72: 'eraser', 73: 'eraser', 145: 'clock', 24: 'users', 25: 'tag', 30: 'tag', 31: 'tag', 32: 'tag', 40: 'link', 41: 'link', 42: 'link' }[t] || (t >= 10 && t <= 15 ? 'hash' : 'list');
    let action = lock || AUDIT_ACTIONS[t] || `action #${t}`;
    if (t === 24 && e.changes?.some((c) => c.key === 'communication_disabled_until')) {
      action = e.changes.find((c) => c.key === 'communication_disabled_until').new_value ? 'timed out' : 'removed timeout from';
    }
    const actor = by ? by.name : executor ? displayName(executor) : 'Someone';
    const when = snowflakeDate(e.id);
    return h(
      'div',
      { class: 'srv-audit' },
      iconTile(ic, coral ? 'danger' : teal ? 'ok' : 'mid'),
      h(
        'div',
        { class: 'srv-audit-text' },
        h(
          'div',
          null,
          h('b', null, actor),
          ` ${action} `,
          h('b', null, AuditTab.targetName(ctx, e)),
          via ? h('span', { class: 'badge peri audit-via', title: executor ? `Done through ${displayName(executor)}` : '' }, via) : null,
        ),
        reason ? h('div', { class: 'audit-reason' }, h('span', { class: 'audit-reason-label' }, 'Reason'), h('span', null, reason)) : null,
      ),
      h('time', { class: 'srv-audit-time', datetime: when.toISOString(), title: `${when.toLocaleString()} (${fmtRelative(when)})` }, when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })),
    );
  },
};
