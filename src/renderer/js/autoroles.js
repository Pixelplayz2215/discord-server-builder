// Auto roles page (v2): the current server's roles for new members (and bots) when they join, and a
// Verify button that gives roles, with the server locked behind it if you like. Given by the main
// process (src/main/autoroles.js) while the app runs; the Verify button is answered by the mod portal
// when slash commands are on. Shared page pieces (CA) are in js/reactionroles.js.

const AUTO_ROLE_DELAYS = [['0', 'Right away'], ['60', 'After 1 minute'], ['300', 'After 5 minutes'], ['600', 'After 10 minutes'], ['1800', 'After 30 minutes'], ['3600', 'After 1 hour']];
const AUTO_ROLE_MAX = 4;
const VERIFY_STYLES = [['success', 'Green', '#248046'], ['primary', 'Blurple', '#5865f2'], ['secondary', 'Grey', '#4e5058'], ['danger', 'Red', '#da373c']];
const VERIFY_DEFAULTS = { enabled: false, channelId: '', roles: [], title: 'Welcome! Please verify', text: 'Press the button below to confirm you have read the rules and get access to the rest of the server.', color: 0x0bbfbc, button: { label: 'Verify', emoji: { name: '✅' }, style: 'success' } };

// Role chips to pick up to `max` roles. Roles above the bot's own can't be given, so they're greyed out.
// setRoles(list, botTop) shows a server's roles once they're loaded.
function roleChips(selected, onChange, { max = AUTO_ROLE_MAX } = {}) {
  const host = h('div', { class: 'ticket-roles ca-roles' });
  let roles = [];
  let botTop = Infinity;
  const draw = () => {
    host.replaceChildren(
      ...(roles.length
        ? roles.map((r) => {
            const on = selected.includes(r.id);
            const tooHigh = r.position >= botTop;
            const full = !on && selected.length >= max;
            return h(
              'button',
              { type: 'button', class: `chip ticket-role ${on ? 'on' : ''}`, disabled: tooHigh || full, title: tooHigh ? "Above the bot's own role, so it can't give it" : full ? `Up to ${max} roles` : '', onclick: () => { selected = on ? selected.filter((x) => x !== r.id) : [...selected, r.id]; onChange(selected); draw(); } },
              on ? icon('check') : h('span', { class: 'role-dot', style: { background: roleColor(r) } }),
              `@${r.name}`,
              tooHigh ? h('span', { class: 'subtle' }, ' (above the bot)') : null,
            );
          })
        : [h('span', { class: 'subtle', style: { fontSize: 'calc(12rem / 14)' } }, 'Loading roles…')]),
    );
  };
  draw();
  return {
    el: host,
    setRoles(list, top) {
      roles = list;
      botTop = top;
      // Roles that no longer exist (or are above the bot now) are dropped from the choice.
      if (list.length) {
        selected = selected.filter((id) => list.some((r) => r.id === id && r.position < top));
        onChange(selected);
      }
      draw();
    },
  };
}

const AutoRolesPage = {
  data: null,
  error: null,
  loading: false,
  progress: {}, // `${botId}:${guildId}` -> 'done/total'
  lockProgress: {}, // `${botId}:${guildId}` -> what locking is doing now

  async load() {
    AutoRolesPage.loading = true;
    try {
      AutoRolesPage.data = await api('autoroles:list');
      AutoRolesPage.error = null;
    } catch (err) {
      AutoRolesPage.error = err.message;
    }
    AutoRolesPage.loading = false;
    AutoRolesPage.rerender();
  },

  rerender() {
    if (App.route.page !== 'autoroles') return;
    const scroll = document.getElementById('autoroles-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('autoroles-page');
    if (page) page.scrollTop = scroll;
  },

  render() {
    const page = AutoRolesPage;
    if (!page.data && !page.loading && !page.error) page.load();
    const desc = 'Roles every new member gets when they join, and a Verify button that gives roles when pressed.';
    const scope = Community.scope();
    if (!scope) return CA.shell('autoroles', 'autoroles-page', desc, [], Community.pickServer('autoroles'));
    const s = (page.data || []).find((x) => Community.inScope(x));
    let content;
    if (page.error) content = [CA.error(page.error)];
    else if (!page.data) content = [CA.loading()];
    else if (!s) content = [page.intro(scope)];
    else content = page.overview(s);
    return CA.shell('autoroles', 'autoroles-page', desc, [s ? h('button', { class: 'btn primary', onclick: () => page.edit(s) }, icon('edit'), 'Edit auto roles') : null], ...content);
  },

  // The Verify message as Discord shows it.
  verifyMessage(bot, v, colorHex) {
    const style = VERIFY_STYLES.find(([s]) => s === v.button?.style) || VERIFY_STYLES[0];
    return [
      CA.author(bot),
      h('div', { class: 'rr-embed', style: { borderLeftColor: colorHex } }, v.title?.trim() ? h('div', { class: 'rr-title' }, v.title.trim()) : null, h('div', { class: 'rr-text' }, discordText(v.text?.trim() || 'Press the button below to verify.'))),
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'ticket-button', style: { background: style[2] } }, v.button?.emoji ? emojiNode(v.button.emoji, 16) : null, v.button?.label || 'Verify')),
    ];
  },

  intro(scope) {
    const bot = App.bot(scope.botId);
    return CA.hero({
      title: `Give everyone who joins ${scope.name} a role`,
      text: 'New members get a role like “Member” as they join. Add a Verify button too, and lock the server behind it so new members see only that channel until they press it.',
      points: [
        ['userPlus', 'Roles on join', 'Right away, or after a short wait to stop raids'],
        ['bot', 'Bots get their own', 'Give bots that join a role like “Bots”'],
        ['check', 'A Verify button', 'Members press it to get access'],
        ['lock', 'Lock behind Verify', 'One step instead of changing every channel by hand'],
      ],
      actions: [
        h('button', { class: 'btn primary', onclick: () => AutoRolesPage.edit(null) }, icon('plus'), 'Set up auto roles'),
        h('button', { class: 'btn', onclick: () => AutoRolesPage.edit(null, { verify: true }) }, icon('check'), 'Start with a Verify button'),
      ],
      art: h('div', { class: 'rr-preview ca-mini' }, AutoRolesPage.verifyMessage(bot, VERIFY_DEFAULTS, `#${VERIFY_DEFAULTS.color.toString(16).padStart(6, '0')}`)),
    });
  },

  overview(s) {
    const bot = App.bot(s.botId);
    const key = `${s.botId}:${s.guildId}`;
    const roleChipsOf = (ids) => (ids.length ? ids.map((id) => CA.chip(null, `@${s.roleNames?.[id] || 'a role'}`)) : [h('span', { class: 'subtle' }, 'Nothing')]);
    const delay = AUTO_ROLE_DELAYS.find(([v]) => Number(v) === s.delay)?.[1] || 'Right away';
    const v = s.verify;
    const parts = [];
    if (s.enabled && !s.membersIntent) parts.push(CA.warn('Turn on the Server Members Intent.', "Without it Discord doesn't tell the bot when members join. In the Developer Portal, open your bot → Bot → Privileged Gateway Intents, turn on Server Members Intent and save."));
    if (s.problem) parts.push(CA.error(s.problem));

    parts.push(
      h(
        'div',
        { class: 'ca-stats' },
        CA.stat({ icon: 'userPlus', label: 'On join', value: s.enabled ? `${s.roles.length} role${s.roles.length === 1 ? '' : 's'}` : 'Off', sub: s.enabled ? delay : 'New members get nothing', tone: s.enabled ? 'on' : 'off' }),
        CA.stat({ icon: 'bot', label: 'New bots', value: s.enabled && s.botRoles.length ? `${s.botRoles.length} role${s.botRoles.length === 1 ? '' : 's'}` : 'None', sub: s.enabled && s.botRoles.length ? s.botRoles.map((id) => `@${s.roleNames?.[id] || 'a role'}`).join(', ') : 'Bots get no role', tone: s.enabled && s.botRoles.length ? 'on' : 'off' }),
        CA.stat({ icon: 'check', label: 'Verify button', value: v.enabled ? 'On' : 'Off', sub: v.enabled ? `In #${v.channelName || v.channelId}` : 'No button', tone: v.enabled ? 'on' : 'off' }),
        CA.stat({ icon: s.lock ? 'lock' : 'unlock', label: 'Server', value: s.lock ? 'Locked' : 'Open', sub: s.lock ? `Behind Verify ${fmtRelative(s.lock.at)}` : 'Everyone sees the channels', tone: s.lock ? (s.lock.partial ? 'warn' : 'lead') : 'off' }),
      ),
    );

    // Giving the roles to members who were there before.
    const existing = h('button', { class: 'btn sm', disabled: !s.enabled, 'data-progress': key }, icon('users'), AutoRolesPage.progress[key] ? `Giving… ${AutoRolesPage.progress[key]}` : 'Give to existing members');
    existing.addEventListener('click', withBusy(existing, async () => {
      if (!(await confirmDialog({ title: 'Give the roles to existing members?', message: `Everyone in ${s.guildName || 'the server'} who doesn't have them yet gets them now. On a big server this takes a while; you can keep using the app.`, confirmLabel: 'Give roles' }))) return;
      try {
        const res = await api('autoroles:giveExisting', s.botId, s.guildId);
        toast(res.given ? `Gave the roles to ${res.given} member${res.given === 1 ? '' : 's'}` : `Everyone already has them (checked ${res.checked} members)`);
      } finally {
        delete AutoRolesPage.progress[key];
        AutoRolesPage.load();
      }
    }));

    const joinCard = h(
      'section',
      { class: `card ar-card ${s.enabled ? 'on' : 'off'}` },
      h('div', { class: 'ar-card-head' }, h('span', { class: 'ca-icon' }, icon('userPlus')), h('div', { class: 'grow' }, h('h3', null, 'When someone joins'), h('small', null, s.enabled ? delay : 'Off')), CA.pill(s.enabled)),
      h('div', { class: 'ar-rows' }, h('div', { class: 'ar-row' }, h('span', { class: 'ar-row-label' }, 'Members get'), h('div', { class: 'ar-chips' }, s.enabled ? roleChipsOf(s.roles) : [h('span', { class: 'subtle' }, 'Nothing')])), h('div', { class: 'ar-row' }, h('span', { class: 'ar-row-label' }, 'Bots get'), h('div', { class: 'ar-chips' }, s.enabled ? roleChipsOf(s.botRoles) : [h('span', { class: 'subtle' }, 'Nothing')]))),
      h('div', { class: 'ar-card-foot' }, existing, h('span', { class: 'hint grow' }, 'For members who joined before this was on.')),
    );

    const verifyCard = h(
      'section',
      { class: `card ar-card ${v.enabled ? 'on' : 'off'}` },
      h('div', { class: 'ar-card-head' }, h('span', { class: 'ca-icon' }, icon('check')), h('div', { class: 'grow' }, h('h3', null, 'Verify button'), h('small', null, v.enabled ? `In #${v.channelName || v.channelId}` : 'Off')), CA.pill(v.enabled)),
      v.enabled
        ? [
            h('div', { class: 'rr-preview ca-mini' }, AutoRolesPage.verifyMessage(bot, v, `#${Number(v.color).toString(16).padStart(6, '0')}`)),
            h('div', { class: 'ar-rows' }, h('div', { class: 'ar-row' }, h('span', { class: 'ar-row-label' }, 'Pressing it gives'), h('div', { class: 'ar-chips' }, roleChipsOf(v.roles)))),
            h(
              'div',
              { class: 'ar-card-foot' },
              h('span', { class: `badge ${s.answeredBy === 'portal' ? 'ok' : 'gold'}`, title: s.answeredBy === 'portal' ? 'The Verify button is answered around the clock by your mod portal.' : 'The Verify button is answered while this app runs. Turn on slash commands on Bots & setup to have your portal answer it around the clock.' }, icon(s.answeredBy === 'portal' ? 'check' : 'clock'), s.answeredBy === 'portal' ? 'Answered 24/7 by your portal' : 'Answered while this app runs'),
              h('div', { class: 'grow' }),
              v.messageId ? h('button', { class: 'btn sm ghost', onclick: () => openExternal(`https://discord.com/channels/${s.guildId}/${v.channelId}/${v.messageId}`) }, icon('external'), 'Open in Discord') : null,
            ),
          ]
        : [h('p', { class: 'muted ar-off-text' }, 'Add a button members press to get roles, like access to the rest of the server once they’ve read the rules.'), h('div', { class: 'ar-card-foot' }, h('button', { class: 'btn sm', onclick: () => AutoRolesPage.edit(s, { verify: true }) }, icon('plus'), 'Add a Verify button'))],
    );
    parts.push(h('div', { class: 'ar-cols' }, joinCard, verifyCard));

    // Locking the server behind the Verify button (or updating the lock), and unlocking it again.
    if (v.enabled) {
      const lockBtn = h('button', { class: 'btn sm', 'data-lock': key }, icon('lock'), AutoRolesPage.lockProgress[key] || (s.lock ? 'Update lock…' : 'Lock behind Verify…'));
      lockBtn.addEventListener('click', withBusy(lockBtn, async () => {
        try {
          const options = await AutoRolesPage.lockDialog(s, { updating: !!s.lock });
          if (!options) return;
          AutoRolesPage.data = await api('verifylock:lock', s.botId, s.guildId, options);
          toast(s.lock ? 'Lock updated' : 'Locked: new members see only the Verify channel until they verify');
        } finally {
          delete AutoRolesPage.lockProgress[key];
          AutoRolesPage.load();
        }
      }));
      const unlockBtn = h('button', { class: 'btn sm' }, icon('unlock'), 'Unlock');
      unlockBtn.addEventListener('click', withBusy(unlockBtn, async () => {
        if (!(await confirmDialog({ title: `Unlock ${s.guildName || 'the server'}?`, message: '@everyone sees the channels it could before it was locked, and the permission changes are put back. Members keep their verified role.', confirmLabel: 'Unlock' }))) return;
        AutoRolesPage.data = await api('verifylock:unlock', s.botId, s.guildId);
        toast('Unlocked: @everyone sees the channels again');
        App.refreshStatus();
        AutoRolesPage.rerender();
      }));
      parts.push(
        h(
          'section',
          { class: `card ar-lock ${s.lock ? 'locked' : ''} ${s.lock?.partial ? 'partial' : ''}` },
          h('span', { class: 'ar-lock-icon' }, icon(s.lock ? 'lock' : 'unlock')),
          h(
            'div',
            { class: 'grow' },
            h('h3', null, s.lock ? (s.lock.partial ? 'Locked only part way' : 'Locked behind Verify') : 'Open to everyone'),
            h('p', { class: 'muted' }, s.lock ? (s.lock.partial ? `Locking stopped part way ${fmtRelative(s.lock.at)}. Press Unlock to put everything back, then try again.` : `Since ${fmtRelative(s.lock.at)}, new members see only #${v.channelName || 'the Verify channel'} until they press the button. Verified members see the rest.`) : `New members can see your channels straight away. Lock the server so they see only #${v.channelName || 'the Verify channel'} until they verify.`),
          ),
          h('div', { class: 'row wrap ar-lock-btns' }, lockBtn, s.lock ? unlockBtn : null),
        ),
      );
    }

    parts.push(
      CA.tools('More', [
        { icon: 'trash', title: 'Stop auto roles', text: s.lock ? 'Unlock the server first, or new members couldn’t get in.' : 'New members stop getting roles, and the Verify message is deleted. Roles already given stay.', danger: true, button: h('button', { class: 'btn sm danger', onclick: () => AutoRolesPage.remove(s) }, icon('trash'), 'Remove') },
      ]),
    );
    return parts;
  },

  // Shows what locking the server behind its Verify button would change, with the choices.
  // updating: it's locked already, so this changes the lock (the channels open now start ticked, and
  // nobody is given the role). Resolves to the options to lock with, or null.
  async lockDialog(s, { updating = false } = {}) {
    const options = { giveExisting: !updating, hideVerify: false, openChannelIds: [] };
    let startedOpen = !updating; // when updating, the first answer says which channels are open now
    const summary = h('div', { class: 'ar-plan' }, h('div', { class: 'loading-block' }, h('div', { class: 'skeleton' })));
    const openList = h('div', { class: 'verify-open-list' });
    let plan = null;
    let lockButton = null;
    let asked = 0; // only the newest answer is shown when boxes are ticked quickly
    const names = (list, max = 6) => (list.length > max ? `${list.slice(0, max).join(', ')} and ${list.length - max} more` : list.join(', '));

    // The server is read when the window opens; after that, ticking a box only works out the changes again.
    async function refresh({ fresh = false } = {}) {
      const mine = ++asked;
      summary.classList.add('updating');
      let next;
      try {
        next = await api('verifylock:plan', s.botId, s.guildId, { ...options, fresh });
      } catch (err) {
        if (mine !== asked) return;
        plan = null;
        if (lockButton) lockButton.disabled = true;
        summary.classList.remove('updating');
        summary.replaceChildren(CA.error(err.message));
        return;
      }
      if (mine !== asked) return;
      if (!startedOpen) {
        startedOpen = true;
        options.openChannelIds = next.currentlyOpen;
        return refresh();
      }
      plan = next;
      summary.classList.remove('updating');
      if (lockButton) lockButton.disabled = false;
      if (!openList.childElementCount) drawOpenList();
      const verified = names(plan.verifiedRoles.map((r) => `@${r.name}`));
      // Voice and stage channels go without the #, as in Discord.
      const open = [`#${plan.verifyChannelName}`, ...plan.openChannels.map((c) => (c.type === 2 || c.type === 13 ? `🔊 ${c.name}` : `#${c.name}`))];
      const openIds = new Set([plan.verifyChannelId, ...plan.openChannels.map((c) => c.id)]);
      const verifiedIds = new Set(plan.verifiedRoles.map((r) => r.id));
      const closed = plan.channels.filter((c) => !openIds.has(c.id));
      const named = closed.filter((c) => c.edits.some((e) => verifiedIds.has(e.id) && BigInt(e.after.allow) & (1n << 10n)));
      const byName = closed.filter((c) => c.edits.some((e) => e.id === s.guildId)).map((c) => `#${c.name}`);
      const bots = plan.roles.filter((r) => r.bot).map((r) => r.name);
      const item = (ic, text) => h('div', { class: 'ticket-line verify-plan-line' }, icon(ic), h('span', null, text));
      summary.replaceChildren(
        ...[
          item('eyeOff', plan.alreadyHidden ? `@everyone already can't see channels unless a channel lets it in. ${names(open)} will let everyone in.` : `@everyone stops seeing your channels, except ${names(open, 12)}.`),
          item('eye', `${verified} ${plan.verifiedRoles.length === 1 ? 'sees' : 'see'} everything @everyone could see before${plan.roles.some((r) => !r.bot) ? ' (gets View Channels)' : ''}.`),
          options.hideVerify ? item('check', `#${plan.verifyChannelName} disappears for members once they verify.`) : item('eye', `#${plan.verifyChannelName}, where the Verify button is, stays visible to everyone, verified members included.`),
          named.length ? item('check', `${verified} ${plan.verifiedRoles.length === 1 ? 'is' : 'are'} added to ${named.length} ${named.length === 1 ? "channel's" : "channels'"} permissions with View Channel ✓, so each one shows who can see it.`) : null,
          byName.length ? item('hash', `${byName.length} ${byName.length === 1 ? 'channel lets' : 'channels let'} @everyone in by name, and won't any more: ${names(byName)}.`) : null,
          updating && !named.length && !byName.length && !plan.channels.length ? item('check', 'Nothing else to change: the lock is up to date.') : null,
          bots.length ? item('bot', `These bots get View Channels on their own role, so they keep seeing your channels: ${names(bots)}.`) : null,
          plan.joinRolesSee.length
            ? CA.warn('New members would skip the Verify button:', `they get ${names(plan.joinRolesSee.map((n) => `@${n}`))} as soon as they join (your auto roles), and that can see channels. Stop giving it on join (Edit), or take View Channels off it in Server Settings → Roles.`)
            : null,
          plan.stuckBots.length ? CA.warn('These bots would stop seeing your channels:', `${names(plan.stuckBots)}. Their roles are above the bot's, so it can't change them. Give them View Channels in Server Settings → Roles first.`) : null,
          item('archive', 'A backup of your roles, channels and permissions is made first, and Unlock puts the permission changes back.'),
        ].filter(Boolean),
      );
    }

    // The channels that could stay open, every kind with its icon, under their categories as in
    // Discord. Drawn once (ticking a box doesn't redraw them).
    function drawOpenList() {
      const rows = [];
      let category = null;
      for (const c of plan.openable) {
        if (c.category !== category) {
          category = c.category;
          if (category) rows.push(h('div', { class: 'verify-open-category' }, category));
        }
        const box = h('input', { type: 'checkbox', checked: options.openChannelIds.includes(c.id) });
        box.addEventListener('change', () => {
          options.openChannelIds = box.checked ? [...options.openChannelIds, c.id] : options.openChannelIds.filter((id) => id !== c.id);
          refresh();
        });
        rows.push(h('label', { class: 'check-row verify-open-channel', title: CHANNEL_LABEL[c.type] || 'Channel' }, box, icon(CHANNEL_ICON[c.type] || 'hash'), h('span', { class: 'ellipsis' }, c.name)));
      }
      openList.replaceChildren(...rows);
    }

    const body = h(
      'div',
      { class: 'ca-form-stack' },
      h('p', { class: 'muted' }, updating ? "The server is locked already. This changes which channels stay open to everyone, and covers channels made since. Members who haven't verified aren't given the role." : 'One step instead of changing every channel by hand: new members see only the Verify channel until they press the button, and verified members see the rest.'),
      h(
        'div',
        { class: 'ar-lock-opts' },
        updating ? null : switchEl(options.giveExisting, (val) => (options.giveExisting = val), 'Give the verified role to everyone already here (recommended, or they lose access until they press Verify). Takes a few minutes on a big server.'),
        switchEl(options.hideVerify, (val) => {
          options.hideVerify = val;
          refresh();
        }, `Hide #${s.verify.channelName || 'the Verify channel'} from members once they've verified (leave this off if it's your rules channel)`),
      ),
      h('div', null, h('div', { class: 'label ar-label' }, 'Also keep these open to everyone'), openList),
      h('div', null, h('div', { class: 'label ar-label' }, 'What changes'), summary),
    );
    refresh({ fresh: true });
    const ok = await openModal({
      title: updating ? `Update the Verify lock on ${s.guildName || 'the server'}?` : `Lock ${s.guildName || 'the server'} behind Verify?`,
      wide: true,
      body,
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        { label: updating ? 'Update the lock' : 'Lock the server', kind: 'primary', icon: 'lock', value: true, ref: (b) => ((lockButton = b), (b.disabled = true)) },
      ],
    });
    return ok && plan ? options : null;
  },

  async remove(s) {
    const ok = await confirmDialog({ title: `Stop auto roles in ${s.guildName || 'this server'}?`, message: 'New members stop getting roles, and the Verify message is deleted. Roles already given stay.', confirmLabel: 'Remove', danger: true });
    if (!ok) return;
    try {
      AutoRolesPage.data = await api('autoroles:remove', s.botId, s.guildId);
      toast('Auto roles removed');
      App.refreshStatus();
    } catch (err) {
      toastError(err);
    }
    AutoRolesPage.rerender();
  },

  // The editor. verify: start with the Verify button on (from "Add a Verify button").
  async edit(existing, { verify: startVerify = false } = {}) {
    const scope = Community.scope();
    if (!scope) return;
    const draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : { botId: scope.botId, guildId: scope.guildId, guildName: '', enabled: !startVerify, roles: [], botRoles: [], delay: 0, verify: JSON.parse(JSON.stringify(VERIFY_DEFAULTS)) };
    draft.guildName = scope.guild?.name || draft.guildName || scope.name;
    const v = draft.verify;
    if (startVerify) v.enabled = true;
    let roles = [];
    let botTop = Infinity;
    let emojis = [];

    const channelSel = selectEl([['', 'Loading channels…']], '', (val) => { v.channelId = val; });
    const memberChips = roleChips(draft.roles, (list) => (draft.roles = list));
    const botChips = roleChips(draft.botRoles, (list) => (draft.botRoles = list));
    const verifyChips = roleChips(v.roles, (list) => (v.roles = list));

    const loadServer = async () => {
      roles = [];
      let channels = [];
      try {
        const [list, roleList, me, emojiList] = await Promise.all([rest(draft.botId, 'GET', `/guilds/${draft.guildId}/channels`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/roles`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/members/${draft.botId}`), rest(draft.botId, 'GET', `/guilds/${draft.guildId}/emojis`).catch(() => [])]);
        channels = list.filter((c) => c.type === 0 || c.type === 5).sort((a, b) => a.position - b.position);
        botTop = Math.max(0, ...roleList.filter((r) => me.roles.includes(r.id)).map((r) => r.position));
        roles = roleList.filter((r) => r.id !== draft.guildId && !r.managed).sort((a, b) => b.position - a.position);
        emojis = emojiList;
      } catch {
        roles = [];
      }
      CA.options(channelSel, [['', 'Pick a channel…'], ...channels.map((c) => [c.id, `#${c.name}`])], v.channelId);
      v.channelId = channelSel.value;
      for (const chips of [memberChips, botChips, verifyChips]) chips.setRoles(roles, botTop);
      drawPreview();
    };

    const text = (obj, key, attrs = {}) => {
      const el = h(attrs.rows ? 'textarea' : 'input', { class: attrs.rows ? 'textarea' : 'input', ...attrs }, attrs.rows ? obj[key] : null);
      if (!attrs.rows) el.value = obj[key] ?? '';
      el.addEventListener('input', () => { obj[key] = el.value; drawPreview(); });
      return el;
    };
    const colour = h('input', { type: 'color', class: 'color-input', value: `#${Number(v.color).toString(16).padStart(6, '0')}` });
    colour.addEventListener('input', () => { v.color = parseInt(colour.value.slice(1), 16); drawPreview(); });
    const emojiBtn = h('button', { class: 'emoji-btn big', type: 'button', title: 'Button emoji' });
    const drawEmoji = () => emojiBtn.replaceChildren(v.button.emoji ? emojiNode(v.button.emoji, 22) : h('span', { class: 'subtle' }, 'None'));
    emojiBtn.addEventListener('click', async () => {
      const emoji = await EmojiPicker.open(emojis);
      if (!emoji) return;
      v.button.emoji = emoji;
      drawEmoji();
      drawPreview();
    });
    drawEmoji();

    const preview = h('div', { class: 'rr-preview' });
    const previewOff = h('div', { class: 'ca-empty-line' }, icon('eyeOff'), 'The Verify button is off, so nothing is posted.');
    function drawPreview() {
      preview.replaceChildren(...AutoRolesPage.verifyMessage(App.bot(draft.botId), v, colour.value));
      preview.style.display = v.enabled ? '' : 'none';
      previewOff.style.display = v.enabled ? 'none' : '';
    }

    const lockedNote = existing?.lock ? "The server is locked behind this button, so it can't be turned off, moved or give other roles. Unlock it on the Auto roles page first." : '';
    const form = [
      CA.where(draft.botId, draft.guildId, draft.guildName),
      CA.section(
        { icon: 'userPlus', title: 'When someone joins', sub: 'Roles new members and bots get', toggle: draft.enabled, onToggle: (on) => { draft.enabled = on; } },
        field('Members get', memberChips.el, `Up to ${AUTO_ROLE_MAX} roles.`),
        field('Bots get', botChips.el, 'Bots that join can get their own role instead, like “Bots”.'),
        field('When', selectEl(AUTO_ROLE_DELAYS, String(draft.delay), (val) => (draft.delay = Number(val))), 'A short wait means accounts that join and leave right away (raids) never get the role. With Membership Screening, roles wait until the member accepts the rules.'),
      ),
      CA.section(
        { icon: 'check', title: 'Verify button', sub: 'A message with a button that gives roles', toggle: v.enabled, locked: lockedNote, onToggle: (on) => { v.enabled = on; drawPreview(); } },
        lockedNote ? h('div', { class: 'callout' }, icon('lock'), h('div', null, lockedNote)) : null,
        field('Post the button in', channelSel),
        field('Pressing it gives', verifyChips.el, 'Members who already have these roles are told they are verified.'),
        field('Title', text(v, 'title', { maxlength: 256 })),
        field('Message', text(v, 'text', { rows: 3, maxlength: 2000 })),
        h(
          'div',
          { class: 'ca-button-row' },
          field('Button text', text(v.button, 'label', { maxlength: 80 })),
          field('Emoji', h('div', { class: 'row', style: { gap: '6px' } }, emojiBtn, h('button', { type: 'button', class: 'icon-btn', title: 'No emoji', 'aria-label': 'No emoji', onclick: () => { v.button.emoji = null; drawEmoji(); drawPreview(); } }, icon('x')))),
          field('Button colour', CA.swatches(VERIFY_STYLES, v.button.style, (val) => { v.button.style = val; drawPreview(); })),
        ),
        field('Card colour', colour),
      ),
    ];

    loadServer();
    drawPreview();

    return openModal({
      title: existing ? 'Auto roles' : 'Set up auto roles',
      wide: 'xl',
      dismissable: false,
      body: CA.editor(
        'autoroles',
        form,
        CA.previewCol(
          'The Verify message',
          preview,
          previewOff,
          h('div', { class: 'callout ar-tip' }, icon('lock'), h('div', null, h('b', null, 'Tip: '), 'after saving, press Lock behind Verify on the Auto roles page. New members then see only the Verify channel until they press the button.')),
          CA.note('The bot needs Manage Roles, and its role must be above the roles it gives.'),
        ),
      ),
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        {
          label: 'Save',
          kind: 'primary',
          icon: 'check',
          onClick: async () => {
            if (!draft.guildId) throw new Error('Pick the server.');
            const names = Object.fromEntries(roles.map((r) => [r.id, r.name]));
            const payload = { ...draft, guildId: draft.guildId, guildName: draft.guildName, roleNames: names, verify: { ...v, channelName: (channelSel.selectedOptions[0]?.textContent || '').replace(/^#/, '') } };
            AutoRolesPage.data = await api('autoroles:save', draft.botId, payload);
            toast('Auto roles saved');
            App.refreshStatus();
            AutoRolesPage.rerender();
          },
        },
      ],
    });
  },
};

// Locking behind Verify: what it's doing now, on its button.
onEvent('verifylock:progress', ({ botId, guildId, text }) => {
  const key = `${botId}:${guildId}`;
  AutoRolesPage.lockProgress[key] = text;
  const btn = document.querySelector(`#autoroles-page [data-lock="${key}"]`);
  if (btn) btn.lastChild.textContent = text;
});

onEvent('autoroles:progress', ({ botId, guildId, done, total }) => {
  const key = `${botId}:${guildId}`;
  AutoRolesPage.progress[key] = `${done}/${total}`;
  const btn = document.querySelector(`#autoroles-page [data-progress="${key}"]`);
  if (btn) btn.lastChild.textContent = `Giving… ${done}/${total}`;
});
