// Raid tools tab: lock the whole server at once, pause invites and DMs, and deal with a wave of new
// joins in bulk. Moderators get the parts their own Discord permissions allow.

const RAID_WINDOWS = [['900000', 'Last 15 minutes'], ['3600000', 'Last hour'], ['21600000', 'Last 6 hours'], ['86400000', 'Last 24 hours'], ['604800000', 'Last 7 days']];
const PAUSE_LENGTHS = [['3600', '1 hour'], ['21600', '6 hours'], ['43200', '12 hours'], ['86400', '24 hours']];
const NEW_ACCOUNT_MS = 7 * 86400000;
const LOCKABLE_TYPES = new Set([0, 5, 15]); // text, announcement, forum

const RaidTab = {
  progress: null, // { botId, guildId, el } while a bulk ban runs

  render(ctx, el) {
    const { srv } = ctx;
    if (srv.raidConfig === undefined) {
      srv.raidConfig = null;
      api('servers:config', ctx.botId, ctx.guildId)
        .then((config) => {
          srv.raidConfig = config;
          ctx.rerender();
        })
        .catch(toastError);
    }
    // The emergency switches as tiles across the top, then the wave of new joins to deal with.
    el.append(h('div', { class: 'srv-tiles' }, RaidTab.lockdownCard(ctx), ctx.mod ? null : RaidTab.pauseCard(ctx)), RaidTab.joinsCard(ctx));
  },

  can(ctx, perm) {
    return ServerPage.can(ServerPage.perms(ctx), perm);
  },

  /* ---------- Lockdown ---------- */
  lockdownCard(ctx) {
    const { srv } = ctx;
    const lockdown = srv.raidConfig?.lockdown;
    const status = h('div', { class: 'progress-note' });
    const tile = (state, ...body) =>
      h(
        'section',
        { class: `card srv-tile ${lockdown ? 'alert' : ''}` },
        h('div', { class: 'srv-tile-top' }, iconTile('lock', lockdown ? 'danger' : ''), h('h3', null, 'Lockdown'), lockdown ? h('span', { class: 'badge coral' }, h('span', { class: 'status-dot dnd' }), 'Active') : null),
        state ? h('div', { class: 'srv-tile-state' }, state[0], state[1] ? h('small', null, state[1]) : null) : null,
        body,
      );
    if (!RaidTab.can(ctx, PERM.MANAGE_CHANNELS)) {
      return tile(null, h('p', null, ctx.mod ? 'You need the Manage Channels permission to lock channels.' : 'The bot needs the Manage Channels permission.'));
    }
    if (srv.raidConfig === null) return tile(null, h('div', { class: 'skeleton', style: { height: '96px' } }));

    if (lockdown) {
      const endBtn = h('button', { class: 'btn primary' }, icon('unlock'), 'End lockdown');
      endBtn.addEventListener('click', withBusy(endBtn, () => RaidTab.endLockdown(ctx, status)));
      return tile(
        ['On', `${lockdown.channels.length} channel${lockdown.channels.length === 1 ? '' : 's'} locked`],
        h('p', null, `Since ${new Date(lockdown.at).toLocaleString()}. Ending the lockdown unlocks only those, so channels that were already read-only stay that way.`),
        h('div', { class: 'srv-tile-foot' }, endBtn),
        status,
      );
    }

    const reason = Mod.reasonInput();
    const lockBtn = h('button', { class: 'btn danger' }, icon('lock'), 'Lock down server');
    lockBtn.addEventListener('click', withBusy(lockBtn, () => RaidTab.startLockdown(ctx, reason.value, status)));
    const targets = RaidTab.lockTargets(ctx);
    return tile(
      ['Off', 'everyone can talk'],
      h('p', null, `Stops everyone sending messages in the ${targets.length} channel${targets.length === 1 ? '' : 's'} they can talk in now. Roles with their own channel permissions (like staff) can still talk.`),
      h('div', { class: 'srv-tile-foot' }, reason, lockBtn),
      status,
    );
  },

  // Public channels where @everyone can still talk.
  lockTargets(ctx) {
    return ctx.srv.channels.filter((c) => LOCKABLE_TYPES.has(c.type) && !ChannelsTab.isLocked(ctx, c) && !ChannelsTab.isPrivate(ctx, c));
  },

  async startLockdown(ctx, reason, status) {
    const targets = RaidTab.lockTargets(ctx);
    if (!targets.length) return toast('Every public channel is already locked.', 'error');
    if (!(await confirmDialog({ title: 'Lock down the server?', message: `${targets.length} channels will stop accepting messages from everyone until you end the lockdown.`, confirmLabel: 'Lock down', danger: true }))) return;
    const lockdown = { at: Date.now(), channels: [] };
    let failed = 0;
    for (const [i, ch] of targets.entries()) {
      status.textContent = `Locking ${i + 1} of ${targets.length}: #${ch.name}`;
      try {
        ChannelsTab.replaceChannel(ctx, await api('channel:lock', ctx.botId, ctx.guildId, ch.id, true, reason || 'Server lockdown'));
        lockdown.channels.push(ch.id);
        // Saved as it goes, so closing the app halfway still lets the lockdown be ended.
        ctx.srv.raidConfig = await api('raid:saveLockdown', ctx.botId, ctx.guildId, lockdown);
      } catch {
        failed++;
      }
    }
    toast(`Locked ${lockdown.channels.length} channel${lockdown.channels.length === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}`, failed ? 'error' : 'ok');
    ctx.rerender();
  },

  async endLockdown(ctx, status) {
    const { channels } = ctx.srv.raidConfig.lockdown;
    let failed = 0;
    for (const [i, id] of channels.entries()) {
      status.textContent = `Unlocking ${i + 1} of ${channels.length}…`;
      try {
        ChannelsTab.replaceChannel(ctx, await api('channel:lock', ctx.botId, ctx.guildId, id, false, 'Lockdown ended'));
      } catch (err) {
        if (err.code !== 10003) failed++; // a channel deleted since then needs no unlocking
      }
    }
    ctx.srv.raidConfig = await api('raid:saveLockdown', ctx.botId, ctx.guildId, null);
    toast(failed ? `Lockdown ended, but ${failed} channel(s) couldn't be unlocked` : 'Lockdown ended', failed ? 'error' : 'ok');
    ctx.rerender();
  },

  /* ---------- Pause invites and DMs (owner only) ---------- */
  pauseCard(ctx) {
    const { srv } = ctx;
    const data = srv.guild.incidents_data || {};
    const until = (iso) => (iso && new Date(iso) > new Date() ? new Date(iso) : null);
    const invites = until(data.invites_disabled_until);
    const dms = until(data.dms_disabled_until);
    const paused = !!(invites || dms);
    const head = h('div', { class: 'srv-tile-top' }, iconTile('pause', paused ? 'danger' : 'mid'), h('h3', null, 'Pause joins & DMs'), paused ? h('span', { class: 'badge coral' }, h('span', { class: 'status-dot dnd' }), 'Paused') : null);
    if (!RaidTab.can(ctx, PERM.MANAGE_GUILD)) return h('section', { class: 'card srv-tile' }, head, h('p', null, 'The bot needs the Manage Server permission.'));
    const length = selectEl(PAUSE_LENGTHS, '3600');

    const set = async (patch) => {
      const body = { invites_disabled_until: invites?.toISOString() || null, dms_disabled_until: dms?.toISOString() || null, ...patch };
      const result = await rest(ctx.botId, 'PUT', `/guilds/${ctx.guildId}/incident-actions`, { body, reason: 'Raid tools' });
      srv.guild.incidents_data = result || body;
      ctx.rerender();
    };
    const later = () => new Date(Date.now() + Number(length.value) * 1000).toISOString();
    const button = (label, ic, cls, fn) => {
      const btn = h('button', { class: `btn sm ${cls}` }, icon(ic), label);
      btn.addEventListener('click', withBusy(btn, fn));
      return btn;
    };
    const line = (what, date, btn) =>
      h(
        'div',
        { class: `srv-line ${date ? 'paused' : ''}` },
        h('div', { class: 'grow' }, h('b', null, what), h('small', null, date ? `Paused until ${date.toLocaleString()}` : 'Open')),
        btn,
      );

    return h(
      'section',
      { class: `card srv-tile ${paused ? 'alert' : ''}` },
      head,
      h('p', null, "Discord's own raid switches: nobody new can join through invites, and members who don't share a friendship can't DM each other. They switch back on by themselves (24 hours at most)."),
      h(
        'div',
        { class: 'srv-lines' },
        line('Invites', invites, invites ? button('Resume', 'unlock', '', () => set({ invites_disabled_until: null })) : button('Pause invites', 'pause', 'danger', () => set({ invites_disabled_until: later() }))),
        line('DMs between members', dms, dms ? button('Resume', 'unlock', '', () => set({ dms_disabled_until: null })) : button('Pause DMs', 'pause', 'danger', () => set({ dms_disabled_until: later() }))),
      ),
      h('div', { class: 'srv-setting' }, h('div', { class: 'grow' }, h('b', null, 'Pause for'), h('small', null, 'Used by the Pause buttons above.')), h('div', { style: { width: '130px', flexShrink: 0 } }, length)),
    );
  },

  /* ---------- Recent joins ---------- */
  joinsCard(ctx) {
    const { srv } = ctx;
    if (!srv.members && !srv.membersLoading && !srv.membersError) MembersTab.load(ctx);
    srv.raidWindow = srv.raidWindow || '3600000';
    srv.raidSelected = srv.raidSelected || new Set();
    const title = h('h3', null, 'Recent joins');
    if (srv.membersError) return h('section', { class: 'srv-table' }, h('div', { class: 'srv-table-head' }, title), h('div', { style: { padding: '0 16px 16px' } }, MembersTab.errorView(ctx)));
    if (!srv.members) return h('section', { class: 'srv-table' }, h('div', { class: 'srv-table-head' }, title), srvSkeleton(4));

    const since = Date.now() - Number(srv.raidWindow);
    const joined = srv.members
      .filter((m) => !m.user.bot && m.user.id !== srv.guild.owner_id && m.joined_at && Date.parse(m.joined_at) >= since)
      .sort((a, b) => Date.parse(b.joined_at) - Date.parse(a.joined_at));
    const isNew = (m) => Date.now() - snowflakeDate(m.user.id).getTime() < NEW_ACCOUNT_MS;
    const shown = joined.filter((m) => (!srv.raidNewOnly || isNew(m)) && (!srv.raidNoAvatar || !m.user.avatar));
    for (const id of srv.raidSelected) if (!shown.some((m) => m.user.id === id)) srv.raidSelected.delete(id);
    const selected = srv.raidSelected;

    const toggle = (id) => {
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      ctx.rerender();
    };
    const rows = shown.slice(0, 500).map((m) => {
      const on = selected.has(m.user.id);
      const name = MembersTab.memberName(m);
      return h(
        'div',
        { class: `srv-tr clickable ${on ? 'picked' : ''}`, tabindex: 0, onclick: () => toggle(m.user.id), onkeydown: rowKeys },
        pickBox(on, () => toggle(m.user.id), { title: `Select ${name}` }),
        h(
          'div',
          { class: 'srv-who' },
          h('img', { class: 'avatar', src: memberAvatar(ctx.guildId, m, 64), width: 34, height: 34, alt: '', loading: 'lazy' }),
          h(
            'div',
            { class: 'srv-who-text' },
            h('div', { class: 'srv-who-name' }, h('span', { class: 'ellipsis', title: name }, name), isNew(m) ? h('span', { class: 'badge coral' }, 'New account') : null, m.user.avatar ? null : h('span', { class: 'badge' }, 'No avatar')),
            h('div', { class: 'srv-who-sub ellipsis' }, `@${m.user.username}`),
          ),
        ),
        h('div', { class: 'col-date', title: new Date(m.joined_at).toLocaleString() }, fmtRelative(m.joined_at)),
        h('div', { class: `col-age ${isNew(m) ? 'new' : ''}`, title: fmtDate(snowflakeDate(m.user.id)) }, fmtRelative(snowflakeDate(m.user.id))),
      );
    });

    const newCount = joined.filter(isNew).length;
    const noAvatar = joined.filter((m) => !m.user.avatar).length;
    const action = (label, ic, perm, run) => {
      const btn = h('button', { class: `btn sm ${ic === 'clock' ? '' : 'danger'}`, disabled: !selected.size || !RaidTab.can(ctx, perm) }, icon(ic), label);
      btn.addEventListener('click', withBusy(btn, run));
      return btn;
    };
    const visible = shown.slice(0, 500).map((m) => m.user.id);
    const allOn = visible.length > 0 && visible.every((id) => selected.has(id));
    const stat = (value, label, alert) => h('div', { class: `srv-mini-stat ${alert ? 'alert' : ''}` }, h('b', { class: 'num' }, fmtNum(value)), h('span', null, label));

    return h(
      'section',
      { class: 'srv-table srv-joins' },
      h(
        'div',
        { class: 'srv-table-head' },
        h('div', { class: 'grow' }, h('h3', null, 'Recent joins'), h('p', { class: 'srv-table-sub' }, 'Pick the accounts from a raid and remove them together.')),
        h('div', { class: 'srv-filter' }, selectEl(RAID_WINDOWS, srv.raidWindow, (v) => { srv.raidWindow = v; ctx.rerender(); })),
      ),
      h(
        'div',
        { class: 'srv-joins-bar' },
        h('div', { class: 'srv-mini-stats' }, stat(joined.length, 'joined'), stat(newCount, 'accounts under 7 days old', newCount > 0), stat(noAvatar, 'without a profile picture')),
        h(
          'div',
          { class: 'srv-joins-filters' },
          switchEl(!!srv.raidNewOnly, (v) => { srv.raidNewOnly = v; ctx.rerender(); }, 'New accounts only'),
          switchEl(!!srv.raidNoAvatar, (v) => { srv.raidNoAvatar = v; ctx.rerender(); }, 'No profile picture only'),
        ),
      ),
      srv.membersTruncated ? h('p', { class: 'srv-table-note' }, icon('info'), 'Only the first 10,000 members are checked.') : null,
      h(
        'div',
        { class: 'srv-thead' },
        selected.size
          ? h(
              'div',
              { class: 'srv-bulk', role: 'toolbar', 'aria-label': 'Selected members' },
              h('span', { class: 'srv-bulk-count' }, h('b', { class: 'num' }, fmtNum(selected.size)), 'selected'),
              h('button', { class: 'btn sm ghost', onclick: () => { selected.clear(); ctx.rerender(); } }, icon('x'), 'Clear'),
              h('div', { class: 'grow' }),
              h(
                'div',
                { class: 'srv-bulk-actions' },
                action('Timeout', 'clock', PERM.MODERATE_MEMBERS, () => Mod.bulk(ctx, 'timeout', selected, 'Raid cleanup')),
                action('Kick', 'kick', PERM.KICK_MEMBERS, () => Mod.bulk(ctx, 'kick', selected, 'Raid cleanup')),
                action('Ban', 'ban', PERM.BAN_MEMBERS, () => Mod.bulk(ctx, 'ban', selected, 'Raid cleanup')),
              ),
            )
          : null,
        h(
          'div',
          { class: 'srv-tr srv-th' },
          pickBox(allOn, () => { if (allOn) selected.clear(); else for (const id of visible) selected.add(id); ctx.rerender(); }, { disabled: !visible.length, title: allOn ? 'Clear the selection' : `Select all ${visible.length}`, indeterminate: selected.size > 0 && !allOn }),
          h('span', null, `${fmtNum(shown.length)} shown`),
          h('span', { class: 'col-date' }, 'Joined'),
          h('span', { class: 'col-age' }, 'Account made'),
        ),
      ),
      rows.length ? rows : h('div', { class: 'empty' }, icon('userPlus'), h('h3', null, 'Nobody matches'), h('p', null, 'Pick a longer time or turn a filter off.')),
      shown.length > 500 ? h('p', { class: 'srv-foot-note' }, `Showing the newest 500 of ${fmtNum(shown.length)}.`) : null,
    );
  },
};

onEvent('raid:progress', ({ botId, guildId, done }) => {
  const p = Mod.progress;
  if (p && p.botId === botId && p.guildId === guildId) p.update(done);
});
