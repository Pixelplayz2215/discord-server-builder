// Level up page (v2): members of the current server earn XP by chatting and get a role at each
// milestone level (1, 10, 20 … 200 by default), with their own names and colours, shown as their own
// group in the member list. Counted by the main process (src/main/levels.js) while the app runs, or by
// the mod portal with 24/7 on, which also answers /rank and /leaderboard. Shared page pieces (CA) are
// in js/reactionroles.js.

const LEVEL_MAX = 200;
const LEVEL_SPEEDS = [
  ['slow', 'Slow', 'About 22,000 messages to Level 200', 'clock'],
  ['normal', 'Normal', 'About 11,000 messages to Level 200', 'stats'],
  ['fast', 'Fast', 'About 5,500 messages to Level 200', 'sparkle'],
];
const LEVEL_ANNOUNCE = [['same', 'Where they chatted', 'hash'], ['channel', 'In a channel I pick', 'megaphone'], ['off', 'Don’t post', 'eyeOff']];
const LEVEL_DEFAULT_TEXT = '🎉 {user} reached **Level {level}**!';
const LEVEL_HISTORY = [['0', 'All of it'], ['365', 'The last year'], ['90', 'The last 90 days'], ['30', 'The last 30 days']];
const LEVEL_DEFAULTS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200];
const LEVEL_BOARD_SHOWN = 10; // members on the page's leaderboard; the rest are behind Show all

// The same curve as src/main/levels.js: level L to L + 1 takes 100 + 10 × L XP.
const levelTotalXp = (level) => 100 * level + 5 * level * (level - 1);

// Teal at Level 1 through purple and pink to gold at Level 200, like the main process's defaults.
function levelDefaultColor(level) {
  const hue = (185 + (Math.min(level, LEVEL_MAX) / LEVEL_MAX) * 220) % 360;
  const s = 0.72;
  const l = 0.58;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}
const levelHex = (color) => `#${Number(color || 0).toString(16).padStart(6, '0')}`;
const newMilestone = (level) => ({ level, roleId: '', name: `Level ${level}`, color: levelDefaultColor(level), hoist: true });

const LevelsPage = {
  data: null,
  error: null,
  loading: false,
  progress: {}, // `${botId}:${guildId}` -> 'done/total' while roles are being updated
  scans: {}, // `${botId}:${guildId}` -> what counting past messages is doing now
  boards: {}, // `${botId}:${guildId}` -> { at, res } or { at, error } or { loading }: the leaderboard on the page

  async load() {
    LevelsPage.loading = true;
    try {
      LevelsPage.data = await api('levels:list');
      LevelsPage.error = null;
    } catch (err) {
      LevelsPage.error = err.message;
    }
    LevelsPage.loading = false;
    LevelsPage.boards = {}; // XP may have changed: read the leaderboard again
    LevelsPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'levels') return;
    const scroll = document.getElementById('levels-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('levels-page');
    if (page) page.scrollTop = scroll;
  },

  // The server's leaderboard, read once for the page (and again with Refresh).
  boardFor(s, fresh = false) {
    const key = `${s.botId}:${s.guildId}`;
    const known = LevelsPage.boards[key];
    if (known && !fresh) return known;
    LevelsPage.boards[key] = { ...(known || {}), loading: true };
    api('levels:board', s.botId, s.guildId, { fresh })
      .then((res) => (LevelsPage.boards[key] = { at: Date.now(), res }))
      .catch((err) => (LevelsPage.boards[key] = { at: Date.now(), error: err.message }))
      .finally(() => LevelsPage.rerender());
    return LevelsPage.boards[key];
  },

  render() {
    const page = LevelsPage;
    if (!page.data && !page.loading && !page.error) page.load();
    const desc = 'XP for chatting, with a role for each milestone level. Members can check their level with /rank and the top chatters with /leaderboard.';
    const scope = Community.scope();
    if (!scope) return CA.shell('levels', 'levels-page', desc, [], Community.pickServer('levels'));
    const s = (page.data || []).find((x) => Community.inScope(x));
    let content;
    if (page.error) content = [CA.error(page.error)];
    else if (!page.data) content = [CA.loading()];
    else if (!s) content = [page.intro(scope)];
    else content = page.overview(s);
    return CA.shell('levels', 'levels-page', desc, [s ? h('button', { class: 'btn primary', onclick: () => page.edit(s) }, icon('settings'), 'Edit Level up') : null], ...content);
  },

  // A ladder of level roles, highest on top. counts: milestone level -> members at it (optional).
  ladder(milestones, counts = null, partial = false) {
    const list = [...milestones].sort((a, b) => b.level - a.level);
    return h(
      'div',
      { class: 'lvl-ladder' },
      list.map((m) => {
        const n = counts?.get(m.level) || 0;
        const rung = h(
          'div',
          { class: 'lvl-rung', title: `${m.name || `Level ${m.level}`}: from Level ${m.level}${m.hoist ? ', shown as its own group in the member list' : ''}` },
          h('span', { class: 'lvl-rung-lv num' }, h('small', null, 'Lv'), m.level),
          h('span', { class: 'lvl-node' }),
          h('span', { class: 'lvl-rung-name' }, h('span', { class: 'lvl-role ellipsis' }, m.name || `Level ${m.level}`), m.hoist ? h('span', { class: 'lvl-hoist', title: 'Shown as its own group in the member list' }, icon('users')) : null),
          counts ? h('span', { class: `lvl-rung-count ${n ? '' : 'none'}`, title: partial ? 'Members in the top 100 at this level role' : 'Members at this level role' }, n ? `${fmtNum(n)} member${n === 1 ? '' : 's'}` : '—') : null,
        );
        rung.style.setProperty('--c', levelHex(m.color));
        return rung;
      }),
    );
  },

  // One member on a leaderboard, with their progress to the next level in their role's colour.
  boardRow(m, milestones) {
    const role = [...milestones].sort((a, b) => b.level - a.level).find((x) => x.level <= m.level) || null;
    const pct = m.max ? 100 : Math.round((m.into / m.needed) * 100);
    const row = h(
      'div',
      { class: 'lvl-row' },
      h('span', { class: `lvl-rank num ${m.rank <= 3 ? `top${m.rank}` : ''}` }, m.rank),
      h(
        'div',
        { class: 'lvl-row-main' },
        h('div', { class: 'lvl-row-name' }, h('b', { class: 'ellipsis' }, m.name || m.id), role ? h('span', { class: 'lvl-role small ellipsis' }, role.name) : null),
        h('div', { class: 'lvl-bar', title: m.max ? 'Highest level' : `${fmtNum(m.into)} of ${fmtNum(m.needed)} XP to Level ${m.level + 1}` }, h('span', { style: { width: `${pct}%` } })),
      ),
      h('div', { class: 'lvl-row-num' }, h('b', { class: 'num' }, `Lv ${m.level}`), h('small', null, `${fmtNum(m.xp)} XP`)),
    );
    row.style.setProperty('--c', role ? levelHex(role.color) : 'var(--feature)');
    return row;
  },

  // Not on in this server yet: what it does, with the default ladder as the example.
  intro(scope) {
    const sample = [200, 100, 50, 10, 1].map(newMilestone);
    return CA.hero({
      title: `Reward the chatters of ${scope.name}`,
      text: 'Members earn XP by chatting and get a new role at Level 1, 10, 20 and so on up to 200, each with its own name and colour. It stays off until you turn it on.',
      points: [
        ['stats', 'XP for chatting', 'At most once a minute, so spamming doesn’t help'],
        ['trophy', 'A role at each milestone', 'Their own group in the member list'],
        ['history', 'Counts past messages', 'Long-time members get their level right away'],
        ['megaphone', '/rank and /leaderboard', 'With slash commands and 24/7 on'],
      ],
      actions: [h('button', { class: 'btn primary', onclick: () => LevelsPage.edit(null) }, icon('power'), 'Turn on Level up')],
      art: h('div', { class: 'lvl-hero-art' }, h('div', { class: 'lvl-hero-art-head' }, icon('trophy'), 'Level roles'), LevelsPage.ladder(sample), h('div', { class: 'lvl-hero-more subtle' }, '… and 16 more in between')),
    });
  },

  overview(s) {
    const page = LevelsPage;
    const key = `${s.botId}:${s.guildId}`;
    const board = page.boardFor(s);
    const res = board.res || null;
    const parts = [];
    const speed = LEVEL_SPEEDS.find(([v]) => v === s.speed) || LEVEL_SPEEDS[1];

    if (s.portalOutdated) parts.push(CA.warn('Update your mod portal.', 'It runs this bot 24/7 but doesn’t know Level up yet, so no XP is being counted. On GitHub, open your fork and press Sync fork, then wait for Render to finish deploying.'));
    if (s.problem) parts.push(CA.error(s.problem));
    if (!s.enabled) {
      const resume = h('button', { class: 'btn sm' }, icon('power'), 'Resume');
      resume.addEventListener('click', withBusy(resume, async () => {
        const payload = { ...s, enabled: true, milestones: s.milestones.map((m) => ({ ...m, name: m.name.trim() || `Level ${m.level}` })) };
        LevelsPage.data = await api('levels:save', s.botId, payload);
        toast('Level up is counting again');
        App.refreshStatus();
        LevelsPage.rerender();
      }));
      parts.push(h('div', { class: 'callout lvl-paused' }, icon('pause'), h('div', { class: 'grow' }, h('b', null, 'Paused. '), 'Nobody earns XP and no roles are given. XP so far is kept.'), resume));
    }

    // Counting past messages, while it runs.
    if (s.scanning || page.scans[key]) {
      parts.push(
        h(
          'section',
          { class: 'card lvl-scan' },
          h('span', { class: 'ca-icon' }, icon('history')),
          h('div', { class: 'grow' }, h('b', null, 'Counting past messages'), h('div', { class: 'progress indeterminate' }, h('div')), h('small', { class: 'ellipsis', 'data-scan': key }, page.scans[key] || 'Counting past messages…')),
          h('button', { class: 'btn sm ghost', onclick: () => api('levels:stopScan', s.botId, s.guildId) }, icon('x'), 'Stop'),
        ),
      );
    }

    // The numbers.
    const levelUps = res ? res.list.reduce((n, m) => n + m.level, 0) : null;
    const top = res?.list[0];
    const partial = !!res && res.total > res.list.length;
    parts.push(
      h(
        'div',
        { class: 'lvl-bento' },
        CA.stat({ icon: 'users', label: 'Members with XP', value: fmtNum(s.members), sub: s.enabled ? `${speed[1]} pace · one message a minute counts` : 'Paused: nobody earns XP', tone: s.enabled ? 'lead' : 'off', attrs: { class: `ca-stat ${s.enabled ? 'lead' : 'off'} lvl-lead` } }),
        CA.stat({ icon: 'sparkle', label: 'Level ups', value: res ? fmtNum(levelUps) : board.error ? '—' : h('span', { class: 'skeleton lvl-num-skel' }), sub: res ? (partial ? `Levels reached by the top ${res.list.length}` : 'Levels reached by everyone') : board.error ? 'Couldn’t read the leaderboard' : 'Reading the leaderboard…' }),
        CA.stat({ icon: 'trophy', label: 'Highest level', value: res ? (top ? fmtNum(top.level) : '0') : board.error ? '—' : h('span', { class: 'skeleton lvl-num-skel' }), sub: res ? (top ? top.name || 'A member' : 'Nobody yet') : '' }),
      ),
    );

    // The leaderboard and the level roles, side by side.
    const counts = new Map();
    if (res) {
      const sorted = [...s.milestones].sort((a, b) => b.level - a.level);
      for (const m of res.list) {
        const role = sorted.find((x) => x.level <= m.level);
        if (role) counts.set(role.level, (counts.get(role.level) || 0) + 1);
      }
    }
    const refresh = h('button', { class: 'icon-btn', title: 'Read the leaderboard again', 'aria-label': 'Refresh the leaderboard', disabled: !!board.loading }, icon('refresh'));
    refresh.addEventListener('click', () => page.boardFor(s, true));
    let boardBody;
    if (board.error) boardBody = CA.error(board.error);
    else if (!res) boardBody = h('div', { class: 'loading-block' }, [1, 2, 3, 4].map(() => h('div', { class: 'skeleton lvl-row-skel' })));
    else if (!res.list.length) boardBody = h('div', { class: 'empty lvl-board-empty' }, icon('trophy'), h('p', null, s.enabled ? 'Nobody has earned XP yet. It starts counting with the next messages.' : 'Nobody has earned XP yet.'));
    else boardBody = h('div', { class: 'lvl-board' }, res.list.slice(0, LEVEL_BOARD_SHOWN).map((m) => page.boardRow(m, s.milestones)));
    const boardCard = h(
      'section',
      { class: 'card lvl-board-card' },
      h(
        'div',
        { class: 'card-head' },
        h('div', { class: 'grow' }, h('h3', null, 'Leaderboard'), h('small', { class: 'subtle lvl-card-sub' }, res ? `${fmtNum(res.total)} member${res.total === 1 ? ' has' : 's have'} XP${res.source === 'portal' ? ' · counted by your mod portal' : ''}${res.updatedAt ? ` · last XP ${fmtRelative(res.updatedAt)}` : ''}` : 'Top chatters by XP')),
        refresh,
        res && res.list.length > LEVEL_BOARD_SHOWN ? h('button', { class: 'btn sm', onclick: () => page.board(s) }, 'Show all') : null,
      ),
      boardBody,
    );

    const sync = h('button', { class: 'btn sm', disabled: !s.enabled || !s.milestones.length, 'data-progress': key }, icon('refresh'), page.progress[key] ? `Updating… ${page.progress[key]}` : 'Update everyone’s roles');
    sync.addEventListener('click', withBusy(sync, async () => {
      if (!(await confirmDialog({ title: 'Update everyone’s level roles?', message: `Everyone in ${s.guildName || 'the server'} with XP gets the level role for their level now${s.keepOld ? '' : ', and loses the level roles below it'}. Use this after changing the level roles. On a big server it takes a while; you can keep using the app.`, confirmLabel: 'Update roles' }))) return;
      try {
        const res2 = await api('levels:syncRoles', s.botId, s.guildId);
        toast(res2.updated ? `Updated the roles of ${fmtNum(res2.updated)} member${res2.updated === 1 ? '' : 's'}` : `Everyone already has the right role (checked ${fmtNum(res2.checked)})`);
      } finally {
        delete page.progress[key];
        page.load();
      }
    }));
    const ladderCard = h(
      'section',
      { class: 'card lvl-ladder-card' },
      h('div', { class: 'card-head' }, h('div', { class: 'grow' }, h('h3', null, 'Level roles'), h('small', { class: 'subtle lvl-card-sub' }, s.milestones.length ? `${s.milestones.length} role${s.milestones.length === 1 ? '' : 's'} · ${s.keepOld ? 'members keep earlier ones' : 'members keep only their newest'}` : 'None: XP only'))),
      s.milestones.length ? page.ladder(s.milestones, res ? counts : null, partial) : h('div', { class: 'empty lvl-board-empty' }, icon('trophy'), h('p', null, 'No level roles. Members earn XP and levels, without roles.'), h('button', { class: 'btn sm', onclick: () => page.edit(s) }, icon('plus'), 'Add level roles')),
      s.milestones.length ? h('div', { class: 'lvl-ladder-foot' }, sync, h('span', { class: 'hint grow' }, 'After changing the roles, or to fix anyone’s.')) : null,
    );
    parts.push(h('div', { class: 'lvl-cols' }, boardCard, ladderCard));

    // How it's set up here, at a glance.
    const announce = s.announce.mode === 'off' ? 'Not posted' : `${s.announce.mode === 'channel' ? `In #${s.announce.channelName || 'a channel'}` : 'Where they chatted'}${s.announce.onlyRoles ? ', new roles only' : ''}`;
    const fact = (ic, label, value, title) => h('div', { class: 'ca-fact', title: title || value }, h('span', { class: 'ca-icon' }, icon(ic)), h('div', { class: 'grow' }, h('small', null, label), h('b', { class: 'ellipsis' }, value)));
    parts.push(
      h(
        'section',
        { class: 'ca-facts' },
        fact(speed[3], 'Pace', `${speed[1]}, one message a minute`, speed[2]),
        fact('megaphone', 'Level-up messages', announce),
        fact('eyeOff', 'No XP in', s.ignoreChannels.length ? s.ignoreChannels.map((id) => `#${s.channelNames?.[id] || 'channel'}`).join(', ') : 'Every channel counts'),
        fact(
          s.runsOn === 'portal' ? 'check' : 'clock',
          'Counted',
          s.runsOn === 'portal' ? 'Around the clock by your portal' : 'While this app is open',
          s.runsOn === 'portal' ? 'Counted around the clock by your mod portal (24/7). /rank and /leaderboard work in Discord.' : `Counted while this app is open or in the tray. ${s.slashCommands ? 'Turn on Run 24/7 on Bots & setup to count XP when your PC is off and make /rank and /leaderboard work.' : 'Turn on slash commands and Run 24/7 on Bots & setup to count XP when your PC is off and use /rank and /leaderboard.'}`,
        ),
      ),
    );

    parts.push(
      CA.tools('Tools', [
        { icon: 'history', title: 'Count past messages', text: 'Give members the XP they would have earned before Level up was on. Nobody’s XP goes down.', button: h('button', { class: 'btn sm', disabled: !s.enabled || s.scanning || !!page.scans[key], onclick: () => page.askScan(s) }, icon('history'), 'Count…') },
        { icon: 'reset', title: 'Reset XP', text: 'Everyone starts again at 0 XP. This can’t be undone.', button: h('button', { class: 'btn sm', onclick: () => page.reset(s) }, icon('reset'), 'Reset…') },
        { icon: 'power', title: 'Turn off Level up', text: 'Members stop earning XP. Their XP is kept for when it’s on again.', danger: true, button: h('button', { class: 'btn sm danger', onclick: () => page.remove(s) }, icon('power'), 'Turn off') },
      ]),
    );
    return parts;
  },

  // Asks how far back to read, then counts past messages in the background.
  async askScan(s) {
    let days = '0';
    const ok = await new Promise((resolve) => {
      openModal({
        title: `Count past messages in ${s.guildName || 'this server'}?`,
        body: h(
          'div',
          { class: 'ca-form-stack' },
          h('p', null, 'The bot reads the message history of every channel and thread it can see, and gives each member the XP they would have earned (one message a minute counts, like live). Then everyone gets the level role for their level. No level-up messages are posted, and nobody’s XP goes down.'),
          field('How far back', CA.segment(LEVEL_HISTORY, days, (val) => (days = val))),
          CA.note('Discord sends 100 messages at a time, so a busy server can take a while (roughly a minute per 50,000 messages). You can keep using the app, and stop it any time. The bot needs Read Message History in the channels.'),
        ),
        actions: [
          { label: 'Cancel', kind: 'ghost', onClick: () => resolve(false) },
          { label: 'Count messages', kind: 'primary', icon: 'history', onClick: () => resolve(true) },
        ],
        dismissable: false,
      });
    });
    if (ok) LevelsPage.startScan(s, Number(days));
  },

  startScan(s, days) {
    const key = `${s.botId}:${s.guildId}`;
    LevelsPage.scans[key] = 'Finding channels…';
    LevelsPage.rerender();
    api('levels:scan', s.botId, s.guildId, { days })
      .then((res) => {
        if (res.stopped) return toast('Stopped counting past messages. Nothing was changed.');
        const parts = [`Counted ${fmtNum(res.messages)} past message${res.messages === 1 ? '' : 's'} from ${fmtNum(res.members)} member${res.members === 1 ? '' : 's'}`];
        if (res.roles) parts.push(`updated ${fmtNum(res.roles.updated)} member${res.roles.updated === 1 ? "'s" : "s'"} level roles`);
        if (res.skipped) parts.push(`skipped ${res.skipped} channel${res.skipped === 1 ? '' : 's'} the bot can't read`);
        toast(parts.join(', '));
      })
      .catch(toastError)
      .finally(() => {
        delete LevelsPage.scans[key];
        LevelsPage.load();
        App.refreshStatus();
      });
  },

  // The top members (up to 100), with their progress to the next level.
  async board(s) {
    const body = h('div', { class: 'ca-form-stack' }, h('div', { class: 'loading-block' }, [1, 2, 3].map(() => h('div', { class: 'skeleton' }))));
    body.style.setProperty('--feature', 'var(--f-levels)');
    const fill = async (fresh = false) => {
      try {
        const res = await api('levels:board', s.botId, s.guildId, { fresh });
        body.replaceChildren(
          h('div', { class: 'row' }, h('span', { class: 'subtle grow' }, `${fmtNum(res.total)} member${res.total === 1 ? ' has' : 's have'} XP${res.source === 'portal' ? ' · counted by your mod portal' : ''}${res.updatedAt ? ` · last XP ${fmtRelative(res.updatedAt)}` : ''}`), h('button', { class: 'btn sm ghost', onclick: () => fill(true) }, icon('refresh'), 'Refresh')),
          res.list.length ? h('div', { class: 'lvl-board full' }, res.list.map((m) => LevelsPage.boardRow(m, s.milestones))) : h('div', { class: 'empty' }, icon('trophy'), h('p', null, 'Nobody has earned XP yet. It starts counting with the next messages.')),
        );
      } catch (err) {
        body.replaceChildren(CA.error(err.message));
      }
    };
    fill();
    return openModal({ title: `Leaderboard · ${s.guildName || 'server'}`, wide: true, body, actions: [{ label: 'Close', kind: 'primary' }] });
  },

  async reset(s) {
    if (!(await confirmDialog({ title: `Reset XP in ${s.guildName || 'this server'}?`, message: 'Everyone starts again at 0 XP. Their level roles stay until they level up again, when they get the right one. This can’t be undone.', confirmLabel: 'Reset XP', danger: true, requireText: 'RESET' }))) return;
    LevelsPage.data = await api('levels:reset', s.botId, s.guildId);
    LevelsPage.boards = {};
    toast('XP reset: everyone starts at 0 again');
    App.refreshStatus();
    LevelsPage.rerender();
  },

  async remove(s) {
    let deleteRoles = false;
    const ok = await new Promise((resolve) => {
      openModal({
        title: `Turn off Level up in ${s.guildName || 'this server'}?`,
        body: h(
          'div',
          { class: 'ca-form-stack' },
          h('p', null, 'Members stop earning XP. Their XP is kept, so turning it on again carries on where they left off.'),
          s.milestones.some((m) => m.roleId) ? switchEl(false, (on) => (deleteRoles = on), `Also delete the ${s.milestones.length} level roles from the server`, true) : null,
        ),
        actions: [
          { label: 'Cancel', kind: 'ghost', onClick: () => resolve(false) },
          { label: 'Turn off', kind: 'danger', onClick: () => resolve(true) },
        ],
        dismissable: false,
      });
    });
    if (!ok) return;
    LevelsPage.data = await api('levels:remove', s.botId, s.guildId, { deleteRoles });
    toast(deleteRoles ? 'Level up turned off and its roles deleted' : 'Level up turned off');
    App.refreshStatus();
    LevelsPage.rerender();
  },

  async edit(existing) {
    const scope = Community.scope();
    if (!scope) return;
    const draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : { botId: scope.botId, guildId: scope.guildId, guildName: '', enabled: true, speed: 'normal', keepOld: false, ignoreChannels: [], channelNames: {}, announce: { mode: 'same', channelId: '', channelName: '', text: LEVEL_DEFAULT_TEXT, onlyRoles: false }, milestones: LEVEL_DEFAULTS.map(newMilestone) };
    draft.guildName = scope.guild?.name || draft.guildName || scope.name;
    let channels = [];
    let botTop = Infinity;
    let roles = [];
    let loaded = false;

    const channelSel = selectEl([['', 'Loading channels…']], draft.announce.channelId, (val) => { draft.announce.channelId = val; draft.announce.channelName = (channelSel.selectedOptions[0]?.textContent || '').replace(/^#/, ''); drawPreview(); });
    const ignoreBox = h('div', { class: 'chip-picker' });
    const roleWarn = h('div');

    const loadServer = async () => {
      channels = [];
      roles = [];
      botTop = Infinity;
      try {
        const [list, roleList, me] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/roles`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/members/${draft.botId}`)]);
        channels = list.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
        roles = roleList;
        botTop = Math.max(0, ...roleList.filter((r) => me.roles.includes(r.id)).map((r) => r.position));
      } catch {
        channels = [];
      }
      loaded = true;
      CA.options(channelSel, [['', channels.length ? 'Pick a channel…' : "Couldn't load the channels"], ...channels.map((c) => [c.id, `#${c.name}`])], draft.announce.channelId);
      if (channelSel.value) draft.announce.channelId = channelSel.value;
      drawIgnore();
      drawRoleWarn();
      drawPreview();
    };

    // Channels where chatting earns no XP (bot commands, spam, counting…).
    function drawIgnore() {
      if (!channels.length) {
        ignoreBox.replaceChildren(h('span', { class: 'subtle', style: { fontSize: 'calc(12rem / 14)' } }, loaded ? 'No channels to pick' : 'Loading channels…'));
        return;
      }
      ignoreBox.replaceChildren(
        ...channels.map((c) => {
          const on = draft.ignoreChannels.includes(c.id);
          return h('button', { type: 'button', class: `chip toggle ${on ? 'on' : ''}`, onclick: () => { draft.ignoreChannels = on ? draft.ignoreChannels.filter((x) => x !== c.id) : [...draft.ignoreChannels, c.id]; draft.channelNames[c.id] = c.name; drawIgnore(); } }, on ? icon('eyeOff') : null, h('span', null, `#${c.name}`));
        }),
      );
    }

    // Level roles above the bot's own role can't be given.
    function drawRoleWarn() {
      const high = draft.milestones.filter((m) => m.roleId && roles.find((r) => r.id === m.roleId)?.position >= botTop);
      roleWarn.replaceChildren(high.length ? CA.error(`${high.map((m) => m.name).join(', ')} ${high.length === 1 ? 'is' : 'are'} above the bot's own role, so it can't give ${high.length === 1 ? 'it' : 'them'}. In Server Settings → Roles, drag the bot's role above the level roles.`) : '');
    }

    // The level roles, one row each: colour, level, name, and whether it's its own group in the member list.
    const milestoneList = h('div', { class: 'lvl-editor' });
    const rolesCount = h('span', { class: 'ca-count' });
    function drawMilestones() {
      draft.milestones.sort((a, b) => a.level - b.level);
      rolesCount.textContent = `${draft.milestones.length} of 50`;
      milestoneList.replaceChildren(
        h('div', { class: 'lvl-editor-head' }, h('span', null, 'Colour'), h('span', null, 'Level'), h('span', null, 'Role name'), h('span', { title: 'Show members with this role separately in the member list' }, 'Own group'), h('span')),
        ...draft.milestones.map((m) => {
          const lvl = h('input', { class: 'input', type: 'number', min: 1, max: LEVEL_MAX, value: m.level, 'aria-label': 'Level' });
          lvl.addEventListener('change', () => {
            const n = Math.round(Number(lvl.value));
            if (!Number.isInteger(n) || n < 1 || n > LEVEL_MAX || draft.milestones.some((x) => x !== m && x.level === n)) {
              lvl.value = m.level;
              toast(n >= 1 && n <= LEVEL_MAX ? `There's already a role for Level ${n}.` : `Pick a level from 1 to ${LEVEL_MAX}.`, 'error');
              return;
            }
            if (m.name === `Level ${m.level}`) m.name = `Level ${n}`;
            m.level = n;
            drawMilestones();
          });
          const name = h('input', { class: 'input', maxlength: 100, value: m.name, placeholder: `Level ${m.level}`, 'aria-label': 'Role name' });
          name.addEventListener('input', () => { m.name = name.value; drawPreview(); });
          const colour = h('input', { type: 'color', class: 'lvl-color', value: levelHex(m.color), 'aria-label': 'Colour' });
          colour.addEventListener('input', () => { m.color = parseInt(colour.value.slice(1), 16); drawPreview(); });
          const hoist = switchEl(m.hoist, (on) => { m.hoist = on; drawPreview(); });
          hoist.title = 'Show members with this role separately in the member list';
          return h('div', { class: 'lvl-editor-row' }, colour, lvl, name, hoist, h('button', { type: 'button', class: 'icon-btn danger', title: m.roleId ? 'Remove from Level up (the role stays in the server)' : 'Remove', 'aria-label': 'Remove', onclick: () => { draft.milestones = draft.milestones.filter((x) => x !== m); drawMilestones(); } }, icon('x')));
        }),
        ...(draft.milestones.length ? [] : [h('div', { class: 'ca-empty-line' }, icon('trophy'), 'No level roles: members earn XP and levels, without roles.')]),
      );
      drawRoleWarn();
      drawPreview();
    }
    const addMilestone = () => {
      if (draft.milestones.length >= 50) return toast('Up to 50 level roles', 'error');
      let level = (draft.milestones.at(-1)?.level || 0) + 10;
      if (level > LEVEL_MAX) level = [...Array(LEVEL_MAX).keys()].map((i) => i + 1).find((n) => !draft.milestones.some((m) => m.level === n));
      if (!level) return null;
      draft.milestones.push(newMilestone(Math.min(level, LEVEL_MAX)));
      return drawMilestones();
    };
    const resetMilestones = async () => {
      if (!(await confirmDialog({ title: 'Start from the default level roles?', message: 'The list goes back to Level 1, 10, 20 … 200 with the default names and colours. Roles already made for those levels are reused.', confirmLabel: 'Use defaults' }))) return;
      draft.milestones = LEVEL_DEFAULTS.map((level) => ({ ...newMilestone(level), roleId: draft.milestones.find((m) => m.level === level)?.roleId || '' }));
      drawMilestones();
    };
    const recolour = () => {
      for (const m of draft.milestones) m.color = levelDefaultColor(m.level);
      drawMilestones();
    };

    // Preview: how the member list groups people, and a level-up message.
    const preview = h('div', { class: 'ca-form-stack' });
    function drawPreview() {
      const shown = [...draft.milestones].filter((m) => m.hoist).sort((a, b) => b.level - a.level).slice(0, 5);
      const bot = App.bot(draft.botId);
      const role = draft.milestones.find((m) => m.level === 10) || draft.milestones[0];
      const sample = (draft.announce.text || LEVEL_DEFAULT_TEXT).replaceAll('{user}', '@Alex').replaceAll('{name}', 'Alex').replaceAll('{level}', String(role?.level || 10)).replaceAll('{role}', `@${role?.name || 'Level 10'}`).replaceAll('{server}', draft.guildName || 'your server');
      preview.replaceChildren(
        h('div', { class: 'lvl-preview-label' }, 'Member list'),
        h(
          'div',
          { class: 'lvl-members' },
          shown.length
            ? shown.map((m, i) => h('div', null, h('div', { class: 'lvl-members-head' }, `${m.name || `Level ${m.level}`} — ${[1, 3, 2, 5, 8][i]}`), h('div', { class: 'lvl-member' }, h('span', { class: 'lvl-avatar', style: { background: levelHex(m.color) } }), h('span', { style: { color: levelHex(m.color) } }, ['Alex', 'Sam', 'Jordan', 'Riley', 'Casey'][i]))))
            : h('p', { style: { margin: 0 } }, 'No level role is shown separately, so members stay in their usual groups.'),
        ),
        ...(draft.announce.mode === 'off' ? [] : [h('div', { class: 'lvl-preview-label' }, 'Level-up message'), h('div', { class: 'rr-preview' }, CA.author(bot), h('div', { class: 'rr-text' }, discordText(sample)))]),
      );
    }

    const announceBox = h('div', { class: 'ca-form-stack', style: { display: draft.announce.mode === 'off' ? 'none' : '' } });
    const channelField = field('Channel', channelSel);
    channelField.style.display = draft.announce.mode === 'channel' ? '' : 'none';
    const text = h('textarea', { class: 'textarea', rows: 2, maxlength: 1000 }, draft.announce.text);
    text.addEventListener('input', () => { draft.announce.text = text.value; drawPreview(); });
    announceBox.append(
      channelField,
      h('div', { class: 'field' }, h('label', null, 'Message'), text, CA.vars(text, ['{user}', '{name}', '{level}', '{role}', '{server}']), h('div', { class: 'hint' }, '{user} pings them; the others are filled in.')),
      switchEl(draft.announce.onlyRoles, (on) => (draft.announce.onlyRoles = on), 'Only when they reach a new level role'),
    );
    const announceSeg = CA.segment(LEVEL_ANNOUNCE, draft.announce.mode, (val) => {
      draft.announce.mode = val;
      announceBox.style.display = val === 'off' ? 'none' : '';
      channelField.style.display = val === 'channel' ? '' : 'none';
      drawPreview();
    });

    // Turning it on for the first time: also count past messages, so long-time members get their level.
    let scanDays = existing ? null : '0';
    const scanSel = selectEl(LEVEL_HISTORY, '0', (val) => {
      if (scanDays !== null) scanDays = val;
    });
    const xpTable = CA.note(`At the normal pace: Level 1 after about 5 messages, Level 10 after ${fmtNum(Math.round(levelTotalXp(10) / 20))}, Level 50 after ${fmtNum(Math.round(levelTotalXp(50) / 20))}, Level 100 after ${fmtNum(Math.round(levelTotalXp(100) / 20))}.`);

    loadServer();
    drawMilestones();

    const form = [
      CA.where(draft.botId, draft.guildId, draft.guildName),
      CA.section(
        { icon: 'stats', title: 'Count XP and give level roles', sub: 'Off pauses it: XP so far is kept', toggle: draft.enabled, collapse: false, onToggle: (on) => (draft.enabled = on) },
        field('Pace', CA.choices(LEVEL_SPEEDS, draft.speed, (val) => (draft.speed = val))),
        xpTable,
      ),
      CA.section(
        {
          icon: 'trophy',
          title: 'Level roles',
          sub: 'Made in Discord when you save, highest level on top',
          extra: h('div', { class: 'row lvl-role-tools' }, rolesCount, h('button', { type: 'button', class: 'btn sm ghost', onclick: recolour, title: 'Colour them from teal to gold' }, icon('palette'), 'Rainbow'), h('button', { type: 'button', class: 'btn sm ghost', onclick: resetMilestones }, icon('reset'), 'Defaults')),
        },
        milestoneList,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: addMilestone }, icon('plus'), 'Add a level role')),
        switchEl(draft.keepOld, (on) => (draft.keepOld = on), 'Members keep earlier level roles (off: only their newest)'),
        roleWarn,
        h('details', { class: 'ca-more' }, h('summary', null, 'How the roles are made'), CA.note('Saving makes any roles that don’t exist yet, just above @everyone, with the highest level on top, and updates the names and colours of the ones that do. You can move the whole block in Server Settings → Roles, as long as it stays below the bot’s own role. The bot needs Manage Roles.')),
      ),
      CA.section({ icon: 'megaphone', title: 'Level-up messages', sub: 'A message when someone reaches a new level' }, announceSeg, announceBox),
      existing ? null : CA.section({ icon: 'history', title: 'Count past messages', sub: 'So members who’ve been chatting a while get their level right away', toggle: true, onToggle: (on) => (scanDays = on ? scanSel.value : null) }, field('How far back', scanSel)),
      CA.section({ icon: 'eyeOff', title: 'No XP in these channels', sub: 'Good for bot commands, counting or spam channels' }, ignoreBox),
    ];

    return openModal({
      title: existing ? 'Level up' : 'Turn on Level up',
      wide: 'xl',
      dismissable: false,
      body: CA.editor('levels', form, CA.previewCol('Preview', preview)),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: existing ? 'Save' : 'Turn on',
          kind: 'primary',
          icon: 'check',
          onClick: async () => {
            if (!draft.guildId) throw new Error('Pick the server.');
            if (draft.announce.mode === 'channel' && !channelSel.value) throw new Error('Pick the channel for level-up messages.');
            const payload = { ...draft, guildId: draft.guildId, guildName: draft.guildName, milestones: draft.milestones.map((m) => ({ ...m, name: m.name.trim() || `Level ${m.level}` })) };
            LevelsPage.data = await api('levels:save', draft.botId, payload);
            toast(draft.enabled ? 'Level up saved, and the level roles are ready' : 'Level up saved (paused)');
            LevelsPage.boards = {};
            App.refreshStatus();
            LevelsPage.rerender();
            const saved = LevelsPage.data.find((x) => x.botId === draft.botId && x.guildId === payload.guildId);
            if (saved?.enabled && scanDays !== null && !existing) LevelsPage.startScan(saved, Number(scanDays));
          },
        },
      ],
    });
  },
};

onEvent('levels:progress', ({ botId, guildId, done, total }) => {
  const key = `${botId}:${guildId}`;
  LevelsPage.progress[key] = `${done}/${total}`;
  const btn = document.querySelector(`#levels-page [data-progress="${key}"]`);
  if (btn) btn.lastChild.textContent = `Updating… ${done}/${total}`;
});

onEvent('levels:changed', () => {
  if (App.route.page === 'levels') LevelsPage.load();
});

onEvent('levels:scan', ({ botId, guildId, phase, channel, done, total, messages }) => {
  const key = `${botId}:${guildId}`;
  if (phase === 'done') return;
  const text =
    phase === 'reading'
      ? `Reading ${channel ? `#${channel}` : 'channels'} (${Math.min(done + 1, total)} of ${total}) · ${fmtNum(messages)} messages so far`
      : phase === 'saving'
        ? `Working out XP from ${fmtNum(messages)} messages…`
        : `Giving level roles… ${done}/${total}`;
  LevelsPage.scans[key] = text;
  const el = document.querySelector(`#levels-page [data-scan="${key}"]`);
  const scope = Community.scope();
  if (el) el.textContent = text;
  else if (App.route.page === 'levels' && scope && `${scope.botId}:${scope.guildId}` === key) LevelsPage.rerender();
});
