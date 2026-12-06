// Build & backups → Builder: build a whole server layout in three steps.
//   1. Start from a template: the built-in layouts, templates saved on this PC, a copy of this server,
//      or a template file.
//   2. Edit roles and channels: rows edited in place, drag a handle (or focus it and press ↑ ↓) to
//      reorder, categories fold away.
//   3. Review and build: what will be created and deleted, checks, a Discord preview, then the build's
//      progress, live from 'builder:event' (Builder.onEvent, called from js/app.js).
// The layout being edited lives in App.server(…).builder, so it is kept while you move around the app.
// Styles: css/pages/builder.css (classes start with bld-).

ICON_PATHS.bldBack = '<path d="M19 12H5M11 18l-6-6 6-6"/>';
ICON_PATHS.bldMore = '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>';
ICON_PATHS.bldAt = '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>';
ICON_PATHS.bldFold = '<path d="m7 20 5-5 5 5M7 4l5 5 5-5"/>';
ICON_PATHS.bldUnfold = '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>';
ICON_PATHS.bldFile = '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4M12 18v-6M9 15l3-3 3 3"/>';

// Channel types as the builder shows them (an icon each; the colour is in builder.css).
const BLD_TYPES = {
  text: { icon: 'hash', label: 'Text' },
  voice: { icon: 'voice', label: 'Voice' },
  announcement: { icon: 'megaphone', label: 'Announcement' },
  forum: { icon: 'forum', label: 'Forum' },
  stage: { icon: 'stage', label: 'Stage' },
};
const BLD_SLOWMODE = [0, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 21600];
const bldVoice = (type) => type === 'voice' || type === 'stage';
const bldPlural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const bldShortTime = (s) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`);
const bldLongTime = (s) => (!s ? 'Off' : s < 60 ? bldPlural(s, 'second') : s < 3600 ? bldPlural(s / 60, 'minute') : bldPlural(s / 3600, 'hour'));
const bldTone = (el, value) => {
  el.style.setProperty('--tone', value);
  return el;
};

const Builder = {
  active: null, // the build that is running (its state, see run); builder:event updates it
  drag: null, // { list, index, group } while dragging a row
  refocus: null, // a selector to focus after the next redraw (a moved handle, a new row's name)

  state(ctx) {
    const { srv } = ctx;
    if (!srv.builder) {
      const template = Builder.normalize(cloneTemplate(BUILTIN_TEMPLATES[0]));
      srv.builder = {
        template,
        selectedId: template.id,
        dirty: false,
        opts: { renameServer: false, serverName: template.serverName || srv.guild.name, wipeChannels: false, wipeRoles: false },
      };
    }
    const b = srv.builder;
    b.step ||= 1; // 1 template, 2 roles & channels, 3 review & build
    b.collapsed ||= new WeakSet(); // folded categories
    if (b.run === undefined) b.run = null; // the last build here, until you press Done
    return b;
  },

  normalize(t) {
    const newKey = () => `r_${Math.random().toString(36).slice(2, 9)}`;
    const roles = (Array.isArray(t.roles) ? t.roles : []).map((r) => ({
      key: r.key || newKey(),
      name: String(r.name || ''),
      color: /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#99aab5',
      hoist: !!r.hoist,
      mentionable: !!r.mentionable,
      perms: ['admin', 'manager', 'moderator', 'member', 'none', 'custom'].includes(r.perms) ? r.perms : 'none',
      ...(r.perms === 'custom' ? { permissions: String(r.permissions || '0') } : {}),
    }));
    const categories = (Array.isArray(t.categories) ? t.categories : []).map((c) => ({
      name: String(c.name || ''),
      private: Array.isArray(c.private) ? c.private : [],
      readonly: !!c.readonly,
      channels: (Array.isArray(c.channels) ? c.channels : []).map((ch) => ({
        type: ['text', 'voice', 'announcement', 'forum', 'stage'].includes(ch.type) ? ch.type : 'text',
        name: String(ch.name || ''),
        topic: ch.topic || '',
        private: Array.isArray(ch.private) ? ch.private : [],
        readonly: !!ch.readonly,
        system: !!ch.system,
        slowmode: Number(ch.slowmode) || 0,
        nsfw: !!ch.nsfw,
        userLimit: Number(ch.userLimit) || 0,
      })),
    }));
    return { id: t.id, name: t.name || 'Untitled', icon: t.icon || '📁', description: t.description || '', serverName: t.serverName || '', roles, categories };
  },

  // What gets sent to the builder: names trimmed, empty rows dropped, dangling role keys removed.
  sanitize(t) {
    const roles = t.roles.filter((r) => r.name.trim()).map((r) => ({ ...r, name: r.name.trim() }));
    const keys = new Set(roles.map((r) => r.key));
    const clean = (node) => ({ ...node, private: node.private.filter((k) => keys.has(k)) });
    const categories = t.categories
      .map((c) => ({ ...clean(c), name: c.name.trim(), channels: c.channels.filter((ch) => ch.name.trim()).map((ch) => ({ ...clean(ch), name: ch.name.trim() })) }))
      .filter((c) => c.name || c.channels.length);
    return { ...t, roles, categories };
  },

  counts(t) {
    return {
      roles: t.roles.filter((r) => r.name.trim()).length,
      categories: t.categories.filter((c) => c.name.trim()).length,
      channels: t.categories.reduce((n, c) => n + c.channels.filter((ch) => ch.name.trim()).length, 0),
    };
  },

  // How many named channels of each type.
  types(t) {
    const out = {};
    for (const c of t.categories) for (const ch of c.channels) if (String(ch.name || '').trim()) out[ch.type || 'text'] = (out[ch.type || 'text'] || 0) + 1;
    return out;
  },

  countText(key, c) {
    if (key === 'roles') return bldPlural(c.roles, 'role');
    if (key === 'categories') return bldPlural(c.categories, 'category', 'categories');
    return bldPlural(c.channels, 'channel');
  },

  // An edit in place: marks the layout edited and updates the counts around the builder without
  // drawing it again (so the field being typed in keeps its focus).
  touch(b) {
    b.dirty = true;
    const root = document.querySelector('.bld');
    if (!root) return;
    const c = Builder.counts(b.template);
    for (const el of root.querySelectorAll('[data-bld-count]')) el.textContent = Builder.countText(el.dataset.bldCount, c);
    for (const el of root.querySelectorAll('.bld-edited')) el.classList.remove('hidden');
  },

  render(ctx, el) {
    const b = Builder.state(ctx);
    const host = h('div', { class: 'bld' });
    const redraw = (toTop) => {
      const main = document.getElementById('bot-main');
      const scroll = main ? main.scrollTop : 0;
      host.replaceChildren(...Builder.view(ctx, b, redraw).filter(Boolean));
      if (main) {
        main.scrollTop = scroll;
        // A new step starts at the top of the builder (or stays where you are, if that's higher up).
        if (toTop === true) {
          const top = host.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 16;
          main.scrollTop = Math.min(scroll, Math.max(0, top));
        }
      }
      if (Builder.refocus) {
        const target = host.querySelector(Builder.refocus);
        Builder.refocus = null;
        if (target) {
          target.focus();
          if (target.select) target.select();
        }
      }
    };
    el.append(host);
    redraw();
  },

  view(ctx, b, redraw) {
    const running = b.run?.state === 'running';
    if (running) b.step = 3;
    const go = (step) => {
      if (step === b.step) return;
      b.step = step;
      redraw(true);
    };
    const counts = Builder.counts(b.template);
    let body;
    if (b.step === 1) body = Builder.stepTemplates(ctx, b, redraw);
    else if (b.step === 2) body = Builder.stepEdit(b, redraw);
    else body = b.run ? Builder.runPanel(ctx, b, redraw) : Builder.stepReview(ctx, b, redraw);
    return [
      Builder.head(ctx, b, redraw, running),
      Builder.stepper(b, counts, go, running),
      body,
      b.step === 3 && b.run ? null : Builder.dock(ctx, b, redraw, counts, go),
    ];
  },

  head(ctx, b, redraw, running) {
    return h(
      'div',
      { class: 'bld-head' },
      h('div', { class: 'bld-head-text' }, h('h2', null, 'Server builder'), h('p', { class: 'muted' }, `Lay out roles and channels, then build them into ${ctx.srv.guild.name} in one go.`)),
      h(
        'div',
        { class: 'bld-head-actions' },
        h('button', { class: 'btn sm ghost', disabled: running, title: 'Save this layout as a template file', onclick: () => api('templates:export', Builder.sanitize(b.template)).then((p) => p && toast(`Exported to ${p}`), toastError) }, icon('download'), 'Export'),
        h('button', { class: 'btn sm', disabled: running, title: 'Keep this layout on this PC to use on any server', onclick: () => Builder.saveTemplate(b, redraw) }, icon('save'), 'Save as template'),
      ),
    );
  },

  stepper(b, counts, go, running) {
    const destructive = b.opts.wipeChannels || b.opts.wipeRoles;
    const subs = [
      [b.template.name, h('span', { class: `bld-edited ${b.dirty ? '' : 'hidden'}` }, ' · edited')],
      [h('span', { 'data-bld-count': 'roles' }, Builder.countText('roles', counts)), ' · ', h('span', { 'data-bld-count': 'channels' }, Builder.countText('channels', counts))],
      [b.run ? (running ? 'Building now…' : 'Build finished') : destructive ? 'Deletes existing items first' : "Adds to what's there"],
    ];
    const titles = ['Start from a template', 'Edit roles & channels', 'Review & build'];
    return h(
      'nav',
      { class: 'bld-steps', 'aria-label': 'Builder steps' },
      titles.map((title, i) => {
        const n = i + 1;
        const state = b.step === n ? 'active' : b.step > n ? 'done' : '';
        return h(
          'button',
          { type: 'button', class: `bld-step ${state}`, disabled: running && n !== 3, 'aria-current': b.step === n ? 'step' : null, onclick: () => go(n) },
          h('span', { class: 'bld-step-num' }, state === 'done' ? icon('check') : String(n)),
          h('span', { class: 'bld-step-text' }, h('b', null, title), h('small', { class: n === 3 && destructive && !b.run ? 'warn' : '' }, subs[i])),
        );
      }),
    );
  },

  // The bar that follows you down the page: what the layout holds, Back, and the step's one action.
  dock(ctx, b, redraw, counts, go) {
    const destructive = b.opts.wipeChannels || b.opts.wipeRoles;
    const empty = !counts.roles && !counts.channels && !counts.categories;
    let next;
    if (b.step === 1) next = h('button', { class: 'btn primary', onclick: () => go(2) }, 'Next: roles & channels', icon('arrowRight'));
    else if (b.step === 2) next = h('button', { class: 'btn primary', onclick: () => go(3) }, 'Next: review', icon('arrowRight'));
    else {
      next = h('button', { class: `btn ${destructive ? 'danger solid' : 'primary'}`, disabled: empty, title: empty ? 'Add some roles or channels first' : null }, icon(destructive ? 'alert' : 'sparkles'), destructive ? 'Delete & build' : 'Build server');
      next.addEventListener('click', () => Builder.run(ctx, b, next, redraw));
    }
    return h(
      'div',
      { class: 'bld-dock' },
      h(
        'div',
        { class: 'bld-dock-sum' },
        h('span', { class: 'bld-dock-icon' }, b.template.icon || '📁'),
        h('span', { 'data-bld-count': 'roles' }, Builder.countText('roles', counts)),
        h('span', { class: 'bld-sep' }, '·'),
        h('span', { 'data-bld-count': 'categories' }, Builder.countText('categories', counts)),
        h('span', { class: 'bld-sep' }, '·'),
        h('span', { 'data-bld-count': 'channels' }, Builder.countText('channels', counts)),
        h('span', { class: `badge gold bld-edited ${b.dirty ? '' : 'hidden'}`, title: 'Changed since you picked the template' }, 'Edited'),
      ),
      h('div', { class: 'bld-dock-actions' }, b.step > 1 ? h('button', { class: 'btn ghost', onclick: () => go(b.step - 1) }, icon('bldBack'), 'Back') : null, next),
    );
  },

  section(title, hint, content) {
    return h('section', { class: 'bld-section' }, h('div', { class: 'bld-section-head' }, h('h3', null, title), hint ? h('p', { class: 'bld-hint' }, hint) : null), content);
  },

  cardHead(ic, tone, title, count, hint, ...actions) {
    return h(
      'div',
      { class: 'bld-card-head' },
      bldTone(h('span', { class: 'bld-card-icon' }, icon(ic)), tone),
      h('div', { class: 'grow' }, h('h3', null, title, count != null ? h('span', { class: 'bld-count' }, String(count)) : null), hint ? h('p', { class: 'bld-hint' }, hint) : null),
      actions.some(Boolean) ? h('div', { class: 'bld-card-actions' }, actions) : null,
    );
  },

  /* ---------- Step 1: start from a template ---------- */

  stepTemplates(ctx, b, redraw) {
    const choose = async (tpl) => {
      if (b.dirty && !(await confirmDialog({ title: 'Discard your changes?', message: 'Switching templates replaces the layout you edited.', confirmLabel: 'Switch template', danger: true }))) return;
      b.template = Builder.normalize(cloneTemplate(tpl));
      b.selectedId = tpl.id;
      b.dirty = false;
      b.opts.serverName = tpl.serverName || ctx.srv.guild.name;
      redraw();
    };
    const known = [...BUILTIN_TEMPLATES, ...App.savedTemplates].some((x) => x.id === b.selectedId);

    const cloneTile = h(
      'button',
      { type: 'button', class: 'bld-tpl bld-tpl-action' },
      h('div', { class: 'bld-tpl-top' }, h('span', { class: 'bld-tpl-icon' }, icon('copy'))),
      h('b', { class: 'bld-tpl-name' }, 'Copy this server'),
      h('p', { class: 'bld-tpl-desc' }, `Save ${ctx.srv.guild.name}'s roles and channels as a template you can build anywhere.`),
    );
    cloneTile.addEventListener('click', withBusy(cloneTile, () => Builder.cloneCurrent(ctx, b, redraw)));
    const importTile = h(
      'button',
      { type: 'button', class: 'bld-tpl bld-tpl-action', onclick: () => Builder.importTemplate(b, redraw) },
      h('div', { class: 'bld-tpl-top' }, h('span', { class: 'bld-tpl-icon' }, icon('bldFile'))),
      h('b', { class: 'bld-tpl-name' }, 'Import a file'),
      h('p', { class: 'bld-tpl-desc' }, 'Open a template .json, like one exported from this app.'),
    );

    return h(
      'div',
      { class: 'bld-stack' },
      Builder.section('Templates', 'Ready-made layouts. Pick one, then change anything you like in the next step.', h('div', { class: 'bld-tpl-grid' }, BUILTIN_TEMPLATES.map((tpl) => Builder.templateCard(b, tpl, choose, redraw)))),
      Builder.section(
        'Your templates',
        'Saved on this PC, ready for any server and any bot.',
        h('div', { class: 'bld-tpl-grid' }, known ? null : Builder.templateCard(b, b.template, null, redraw, true), App.savedTemplates.map((tpl) => Builder.templateCard(b, tpl, choose, redraw)), cloneTile, importTile),
      ),
    );
  },

  // A template as a card: its icon, name, what it's for and what's inside (role colours, counts).
  // `current` is the layout being edited when it isn't one of the cards (imported, or deleted since).
  templateCard(b, tpl, choose, redraw, current = false) {
    const selected = current || b.selectedId === tpl.id;
    const counts = Builder.counts(tpl);
    const roles = (tpl.roles || []).filter((r) => String(r.name || '').trim());
    const cats = (tpl.categories || []).map((c) => String(c.name || '').trim()).filter(Boolean);
    const del = tpl.builtin || current
      ? null
      : h(
          'button',
          {
            class: 'icon-btn danger bld-tpl-del',
            title: 'Delete saved template',
            'aria-label': `Delete ${tpl.name}`,
            onclick: async (e) => {
              e.stopPropagation();
              if (!(await confirmDialog({ title: `Delete "${tpl.name}"?`, message: 'The saved template is removed from this PC.', confirmLabel: 'Delete', danger: true }))) return;
              await api('templates:delete', tpl.id).catch(toastError);
              App.savedTemplates = App.savedTemplates.filter((x) => x.id !== tpl.id);
              redraw();
            },
          },
          icon('trash'),
        );
    const tag = current
      ? h('span', { class: 'badge gold' }, 'Not saved')
      : selected
        ? h('span', { class: 'bld-tpl-picked' }, icon('check'), 'Selected')
        : tpl.builtin
          ? null
          : h('span', { class: 'badge' }, String(tpl.id).startsWith('clone-') ? 'Copied server' : 'Saved');
    const pick = () => choose && choose(tpl);
    const stat = (n, label) => h('div', { class: 'bld-tpl-count' }, h('b', null, String(n)), h('span', null, label));
    const card = h(
      'div',
      {
        class: `bld-tpl ${selected ? 'selected' : ''} ${choose ? '' : 'static'}`,
        role: 'button',
        tabindex: 0,
        'aria-pressed': selected ? 'true' : 'false',
        onclick: pick,
        onkeydown: (e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          pick();
        },
      },
      h('div', { class: 'bld-tpl-top' }, h('span', { class: 'bld-tpl-icon' }, tpl.icon || '📁'), h('span', { class: 'grow' }), tag, del),
      h('b', { class: 'bld-tpl-name', title: tpl.name }, tpl.name || 'Untitled'),
      h('p', { class: 'bld-tpl-desc' }, tpl.description || (cats.length ? cats.join(' · ') : 'An empty layout.')),
      h(
        'div',
        { class: 'bld-tpl-dots', title: roles.length ? roles.map((r) => r.name).join(', ') : null },
        roles.length
          ? [roles.slice(0, 12).map((r) => h('span', { class: 'bld-dot', style: { background: r.color || '#99aab5' } })), roles.length > 12 ? h('span', null, `+${roles.length - 12}`) : null]
          : h('span', null, 'No roles'),
      ),
      h('div', { class: 'bld-tpl-counts' }, stat(counts.roles, counts.roles === 1 ? 'role' : 'roles'), stat(counts.categories, counts.categories === 1 ? 'category' : 'categories'), stat(counts.channels, counts.channels === 1 ? 'channel' : 'channels')),
    );
    return bldTone(card, tpl.tone || (current ? 'var(--gold)' : 'var(--accent-mid)'));
  },

  /* ---------- Step 2: roles and channels ---------- */

  stepEdit(b, redraw) {
    const t = b.template;
    const dirty = () => Builder.touch(b);
    return h('div', { class: 'bld-edit' }, Builder.rolesCard(b, t, dirty, redraw), Builder.channelsCard(b, t, dirty, redraw));
  },

  rolesCard(b, t, dirty, redraw) {
    const add = () => {
      t.roles.push({ key: `r_${Math.random().toString(36).slice(2, 9)}`, name: 'New role', color: '#7f8cf0', hoist: false, mentionable: false, perms: 'none' });
      dirty();
      Builder.refocus = `[data-name="roles:${t.roles.length - 1}"]`;
      redraw();
    };
    return h(
      'section',
      { class: 'card bld-card' },
      Builder.cardHead('tag', 'var(--pink)', 'Roles', t.roles.length, "Highest first. They're created just under the bot's own role.", h('button', { class: 'btn sm', onclick: add }, icon('plus'), 'Add role')),
      t.roles.length
        ? h('div', { class: 'bld-list' }, t.roles.map((role, i) => Builder.roleRow(t, role, i, dirty, redraw)))
        : h(
            'div',
            { class: 'bld-empty' },
            icon('tag'),
            h('b', null, 'No roles yet'),
            h('p', null, 'The build will only make channels. Add roles for your staff, members or ping groups.'),
            h('button', { class: 'btn sm', onclick: add }, icon('plus'), 'Add a role'),
          ),
      t.roles.length ? h('button', { type: 'button', class: 'bld-add-row', onclick: add }, icon('plus'), 'Add another role') : null,
    );
  },

  // Drag-and-drop reordering, started from the row's handle so its inputs stay selectable. The handle
  // also moves the row with ↑ ↓ when it has focus.
  sortable(row, list, index, group, listId, dirty, redraw) {
    const grip = h('span', { class: 'bld-grip', role: 'button', tabindex: 0, title: 'Drag to reorder (or press ↑ ↓)', 'aria-label': 'Move', 'data-grip': `${listId}:${index}` }, icon('grip'));
    grip.addEventListener('mousedown', () => (row.draggable = true));
    grip.addEventListener('mouseup', () => (row.draggable = false));
    grip.addEventListener('keydown', (e) => {
      const to = e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : null;
      if (to == null) return;
      e.preventDefault();
      if (to < 0 || to >= list.length) return;
      const [item] = list.splice(index, 1);
      list.splice(to, 0, item);
      dirty();
      Builder.refocus = `[data-grip="${listId}:${to}"]`;
      redraw();
    });
    row.addEventListener('dragstart', (e) => {
      e.stopPropagation();
      Builder.drag = { list, index, group };
      e.dataTransfer.effectAllowed = 'move';
      row.classList.add('bld-dragging');
    });
    row.addEventListener('dragend', () => {
      row.draggable = false;
      row.classList.remove('bld-dragging');
      Builder.drag = null;
      Builder.clearDrop();
    });
    // The line shows where it lands: below this row when moving down the same list, else above it.
    Builder.dropTarget(
      row,
      group,
      (d) => (d.list === list && d.index === index ? null : d.list === list && d.index < index ? 'after' : 'before'),
      (d) => {
        const [item] = d.list.splice(d.index, 1);
        list.splice(index, 0, item);
        dirty();
        redraw();
      },
    );
    return grip;
  },

  dropTarget(el, group, where, onDrop) {
    const marks = ['bld-drop-before', 'bld-drop-after', 'bld-drop-in'];
    el.addEventListener('dragover', (e) => {
      const d = Builder.drag;
      if (d?.group !== group) return;
      e.preventDefault();
      e.stopPropagation();
      const pos = typeof where === 'function' ? where(d) : where;
      Builder.clearDrop(el);
      for (const m of marks) el.classList.toggle(m, m === `bld-drop-${pos}`);
    });
    el.addEventListener('dragleave', (e) => {
      if (!el.contains(e.relatedTarget)) el.classList.remove(...marks);
    });
    el.addEventListener('drop', (e) => {
      el.classList.remove(...marks);
      const d = Builder.drag;
      if (!d || d.group !== group) return;
      e.preventDefault();
      e.stopPropagation();
      onDrop(d);
    });
  },

  clearDrop(except) {
    for (const el of document.querySelectorAll('.bld-drop-before, .bld-drop-after, .bld-drop-in')) if (el !== except) el.classList.remove('bld-drop-before', 'bld-drop-after', 'bld-drop-in');
  },

  roleRow(t, role, i, dirty, redraw) {
    const row = h('div', { class: `bld-row bld-role ${role.name.trim() ? '' : 'bld-missing'}` });
    const color = h('input', { type: 'color', class: 'bld-swatch', value: role.color, title: 'Role colour', 'aria-label': 'Role colour' });
    color.addEventListener('input', () => {
      role.color = color.value;
      dirty();
    });
    const name = h('input', { class: 'input sm bld-inline bld-name', value: role.name, placeholder: 'Role name', maxlength: 100, 'aria-label': 'Role name', 'data-name': `roles:${i}` });
    name.addEventListener('input', () => {
      role.name = name.value;
      row.classList.toggle('bld-missing', !name.value.trim());
      dirty();
    });
    const presets = role.perms === 'custom' ? ROLE_PRESETS : ROLE_PRESETS.filter(([v]) => v !== 'custom');
    const perms = selectEl(presets, role.perms, (v) => { role.perms = v; dirty(); }, 'select sm bld-preset');
    perms.title = 'Permission preset: what members with this role can do';
    perms.setAttribute('aria-label', 'Permission preset');
    const toggle = (prop, ic, label, title) => {
      const btn = h('button', { type: 'button', class: `bld-toggle ${role[prop] ? 'on' : ''}`, title, 'aria-pressed': String(!!role[prop]) }, icon(ic), h('span', null, label));
      btn.addEventListener('click', () => {
        role[prop] = !role[prop];
        btn.classList.toggle('on', role[prop]);
        btn.setAttribute('aria-pressed', String(role[prop]));
        dirty();
      });
      return btn;
    };
    const del = h('button', { class: 'icon-btn danger bld-del', title: 'Remove role', 'aria-label': 'Remove role' }, icon('trash'));
    del.addEventListener('click', () => {
      t.roles.splice(i, 1);
      for (const node of [...t.categories, ...t.categories.flatMap((c) => c.channels)]) node.private = node.private.filter((k) => k !== role.key);
      dirty();
      redraw();
    });
    row.append(
      Builder.sortable(row, t.roles, i, 'role', 'roles', dirty, redraw),
      color,
      h(
        'div',
        { class: 'bld-role-main' },
        name,
        h('div', { class: 'bld-role-meta' }, perms, toggle('hoist', 'layers', 'Shown apart', 'Show members with this role in their own group in the member list'), toggle('mentionable', 'bldAt', 'Mentionable', 'Anyone can @mention this role')),
      ),
      del,
    );
    return row;
  },

  async pickRoles(t, node, label) {
    if (!t.roles.length) return toast('Add some roles first — private channels are shown only to chosen roles.', 'info');
    const chosen = new Set(node.private);
    const chips = t.roles.map((role) => {
      const chip = h('button', { type: 'button', class: `chip toggle ${chosen.has(role.key) ? 'on' : ''}` }, h('span', { class: 'dot', style: { background: role.color } }), h('span', null, role.name || 'Unnamed role'));
      chip.addEventListener('click', () => {
        if (chosen.has(role.key)) chosen.delete(role.key);
        else chosen.add(role.key);
        chip.classList.toggle('on', chosen.has(role.key));
      });
      return chip;
    });
    const result = await openModal({
      title: `Who can see ${label}?`,
      body: [h('p', null, 'Only the chosen roles (and Administrators) will see it. Choose none to make it visible to everyone.'), h('div', { class: 'chip-picker' }, chips)],
      actions: [
        { label: 'Make public', kind: 'ghost', value: 'public' },
        { label: 'Save', kind: 'primary', value: 'save' },
      ],
    });
    if (result === 'public') node.private = [];
    else if (result === 'save') node.private = [...chosen];
    else return false;
    return true;
  },

  // A small on/off button on a row (private, read-only, welcome). `tone` colours it when on.
  flag(on, ic, text, title, tone, onClick) {
    return h('button', { type: 'button', class: `bld-flag ${on ? 'on' : ''}`, 'data-tone': tone, title, 'aria-label': title, 'aria-pressed': String(!!on), onclick: onClick }, icon(ic), text ? h('span', null, text) : null);
  },

  privateFlag(t, node, label, dirty, redraw, long) {
    const names = node.private.map((k) => t.roles.find((r) => r.key === k)?.name).filter(Boolean);
    const on = names.length > 0;
    return Builder.flag(
      on,
      on ? 'eyeOff' : 'eye',
      on ? (long ? `Private · ${names.length}` : String(names.length)) : '',
      on ? `Private: only ${names.join(', ')} (and admins) can see it. Click to change.` : 'Everyone can see it. Click to make it private.',
      'pink',
      async () => {
        if (await Builder.pickRoles(t, node, label)) {
          dirty();
          redraw();
        }
      },
    );
  },

  channelsCard(b, t, dirty, redraw) {
    const allFolded = t.categories.length > 0 && t.categories.every((c) => b.collapsed.has(c));
    const addCategory = () => {
      t.categories.push({ name: 'NEW CATEGORY', private: [], readonly: false, channels: [] });
      dirty();
      Builder.refocus = `[data-name="cats:${t.categories.length - 1}"]`;
      redraw();
    };
    const fold =
      t.categories.length > 1
        ? h(
            'button',
            {
              class: 'btn sm ghost',
              onclick: () => {
                for (const c of t.categories) allFolded ? b.collapsed.delete(c) : b.collapsed.add(c);
                redraw();
              },
            },
            icon(allFolded ? 'bldUnfold' : 'bldFold'),
            allFolded ? 'Expand all' : 'Collapse all',
          )
        : null;
    const total = t.categories.reduce((n, c) => n + c.channels.length, 0);
    return h(
      'section',
      { class: 'card bld-card' },
      Builder.cardHead('hash', 'var(--blue)', 'Categories & channels', total, 'Drag channels to reorder them, or onto another category to move them there.', fold, h('button', { class: 'btn sm', onclick: addCategory }, icon('plus'), 'Category')),
      t.categories.length
        ? h('div', { class: 'bld-cats' }, t.categories.map((cat, ci) => Builder.categoryGroup(b, t, cat, ci, dirty, redraw)))
        : h('div', { class: 'bld-empty' }, icon('folder'), h('b', null, 'No channels yet'), h('p', null, 'Add a category, then put text, voice and forum channels in it.')),
      h('button', { type: 'button', class: 'bld-add-row', onclick: addCategory }, icon('folder'), 'Add a category'),
    );
  },

  categoryGroup(b, t, cat, ci, dirty, redraw) {
    const folded = b.collapsed.has(cat);
    const group = h('div', { class: `bld-cat ${folded ? 'folded' : ''}` });
    const chevron = h(
      'button',
      {
        class: 'icon-btn bld-chevron',
        title: folded ? 'Show its channels' : 'Hide its channels',
        'aria-expanded': String(!folded),
        onclick: () => {
          if (folded) b.collapsed.delete(cat);
          else b.collapsed.add(cat);
          redraw();
        },
      },
      icon('chevronDown'),
    );
    const name = h('input', { class: 'input sm bld-inline bld-cat-name', value: cat.name, placeholder: 'No category: these channels sit at the top', maxlength: 100, 'aria-label': 'Category name', 'data-name': `cats:${ci}` });
    name.addEventListener('input', () => {
      cat.name = name.value;
      dirty();
    });
    const readonly = Builder.flag(cat.readonly, 'lock', cat.readonly ? 'Read-only' : '', cat.readonly ? 'Read-only: only staff can post in these channels. Click to let everyone post.' : 'Everyone can post. Click to make it read-only for @everyone (staff can still post).', 'gold', () => {
      cat.readonly = !cat.readonly;
      dirty();
      redraw();
    });
    const del = h('button', { class: 'icon-btn danger bld-del', title: 'Remove the category and its channels', 'aria-label': 'Remove category' }, icon('trash'));
    del.addEventListener('click', async () => {
      if (cat.channels.length && !(await confirmDialog({ title: `Remove ${cat.name.trim() || 'these channels'}?`, message: `Its ${bldPlural(cat.channels.length, 'channel')} go from the layout too.`, confirmLabel: 'Remove', danger: true }))) return;
      t.categories.splice(ci, 1);
      dirty();
      redraw();
    });
    const head = h('div', { class: 'bld-cat-head' });
    head.append(
      chevron,
      Builder.sortable(group, t.categories, ci, 'category', 'cats', dirty, redraw),
      icon('folder', 'bld-cat-icon'),
      name,
      h('span', { class: 'bld-cat-count', title: bldPlural(cat.channels.length, 'channel') }, String(cat.channels.length)),
      h('span', { class: 'bld-flags' }, Builder.privateFlag(t, cat, cat.name.trim() || 'these channels', dirty, redraw, true), readonly),
      del,
    );
    // Dropping a channel on a category's header puts it first in that category (handy when it's folded).
    Builder.dropTarget(head, 'channel', 'in', (d) => {
      const [item] = d.list.splice(d.index, 1);
      cat.channels.unshift(item);
      dirty();
      redraw();
    });
    group.append(head);
    if (folded) return group;

    const addChannel = (type) => {
      cat.channels.push({ type, name: type === 'voice' ? 'New Voice' : type === 'stage' ? 'New Stage' : 'new-channel', topic: '', private: [], readonly: false, system: false, slowmode: 0, nsfw: false, userLimit: 0 });
      dirty();
      Builder.refocus = `[data-name="ch${ci}:${cat.channels.length - 1}"]`;
      redraw();
    };
    const addRow = h(
      'div',
      { class: 'bld-add-chan' },
      h('button', { type: 'button', class: 'bld-add-main', title: 'Add a text channel', onclick: () => addChannel('text') }, icon('plus'), 'Add channel'),
      h(
        'span',
        { class: 'bld-add-types' },
        ['voice', 'forum', 'announcement', 'stage'].map((type) => {
          const label = `Add ${type === 'announcement' ? 'an' : 'a'} ${BLD_TYPES[type].label.toLowerCase()} channel`;
          return h('button', { type: 'button', class: 'icon-btn', 'data-type': type, title: label, 'aria-label': label, onclick: () => addChannel(type) }, icon(BLD_TYPES[type].icon));
        }),
      ),
    );
    // Dropping a channel on the add row moves it to the end of this category.
    Builder.dropTarget(addRow, 'channel', 'in', (d) => {
      const [item] = d.list.splice(d.index, 1);
      cat.channels.push(item);
      dirty();
      redraw();
    });
    group.append(
      h(
        'div',
        { class: 'bld-cat-body' },
        cat.channels.length ? cat.channels.map((ch, i) => Builder.channelRow(t, cat, ci, ch, i, dirty, redraw)) : h('p', { class: 'bld-cat-empty' }, 'No channels yet. Add one, or drag one here.'),
        addRow,
      ),
    );
    return group;
  },

  channelRow(t, cat, ci, ch, i, dirty, redraw) {
    const row = h('div', { class: `bld-row bld-chan ${ch.name.trim() ? '' : 'bld-missing'}` });
    const voice = bldVoice(ch.type);
    const kind = BLD_TYPES[ch.type] || BLD_TYPES.text;
    // The type is an icon; a native select laid over it changes it.
    const typeSelect = selectEl(CHANNEL_TYPE_OPTIONS, ch.type, (v) => { ch.type = v; dirty(); redraw(); }, 'bld-type-select');
    typeSelect.title = `${kind.label} channel. Click to change the type.`;
    typeSelect.setAttribute('aria-label', 'Channel type');
    const type = h('span', { class: 'bld-type', 'data-type': ch.type }, icon(kind.icon), typeSelect);

    const name = h('input', { class: 'input sm bld-inline bld-name', value: ch.name, placeholder: voice ? 'Channel name' : 'channel-name', maxlength: 100, 'aria-label': 'Channel name', 'data-name': `ch${ci}:${i}` });
    name.addEventListener('input', () => {
      ch.name = name.value;
      row.classList.toggle('bld-missing', !name.value.trim());
      dirty();
    });

    let detail;
    if (ch.type === 'voice') {
      const limit = h('input', { class: 'input sm bld-inline', type: 'number', min: 0, max: 99, value: ch.userLimit ? String(ch.userLimit) : '', placeholder: 'No user limit', 'aria-label': 'User limit' });
      limit.addEventListener('input', () => {
        ch.userLimit = Math.min(99, Math.max(0, Number(limit.value) || 0));
        dirty();
      });
      detail = h('label', { class: 'bld-detail bld-limit', title: 'User limit (empty = no limit)' }, icon('users'), limit);
    } else if (ch.type === 'stage') {
      detail = h('span', { class: 'bld-detail bld-note', title: 'Stage channels need a Community server; elsewhere the build makes a voice channel.' }, 'Needs a Community server');
    } else {
      detail = h('input', { class: 'input sm bld-inline bld-detail', value: ch.topic, placeholder: ch.type === 'forum' ? 'Post guidelines' : 'Add a topic', maxlength: 1024, 'aria-label': ch.type === 'forum' ? 'Post guidelines' : 'Topic' });
      detail.addEventListener('input', () => {
        ch.topic = detail.value;
        dirty();
      });
    }

    const badges = [];
    if (ch.type === 'text' && ch.slowmode) badges.push(h('span', { class: 'badge', title: `Slow mode: ${bldLongTime(ch.slowmode)}` }, icon('clock'), bldShortTime(ch.slowmode)));
    if (!voice && ch.nsfw) badges.push(h('span', { class: 'badge coral', title: 'Age-restricted' }, '18+'));

    const gap = () => h('span', { class: 'bld-flag-gap', 'aria-hidden': 'true' });
    const readonly = voice
      ? gap()
      : Builder.flag(ch.readonly, 'lock', '', ch.readonly ? 'Read-only: only staff can post. Click to let everyone post.' : 'Everyone can post. Click to make it read-only for @everyone.', 'gold', () => {
          ch.readonly = !ch.readonly;
          dirty();
          redraw();
        });
    const welcome =
      ch.type === 'text'
        ? Builder.flag(ch.system, 'pin', ch.system ? 'Welcome' : '', ch.system ? 'Welcome channel: Discord posts join messages here. Click to unset.' : 'Make this the welcome channel (join messages go here)', 'accent', () => {
            const next = !ch.system;
            for (const c of t.categories.flatMap((x) => x.channels)) c.system = false;
            ch.system = next;
            dirty();
            redraw();
          })
        : gap();
    const more = h('button', { class: 'icon-btn bld-more', title: 'More settings', 'aria-label': 'More settings', onclick: () => Builder.channelSettings(ch, dirty, redraw) }, icon('bldMore'));
    const del = h('button', { class: 'icon-btn danger bld-del', title: 'Remove channel', 'aria-label': 'Remove channel' }, icon('trash'));
    del.addEventListener('click', () => {
      cat.channels.splice(i, 1);
      dirty();
      redraw();
    });

    row.append(
      ...[
        Builder.sortable(row, cat.channels, i, 'channel', `ch${ci}`, dirty, redraw),
        type,
        name,
        detail,
        badges.length ? h('span', { class: 'bld-badges' }, badges) : null,
        h('span', { class: 'bld-flags' }, Builder.privateFlag(t, ch, voice ? ch.name : `#${ch.name}`, dirty, redraw), readonly, welcome),
        more,
        del,
      ].filter(Boolean),
    );
    return row;
  },

  // A channel's less common settings: topic, slow mode, age restriction, user limit.
  async channelSettings(ch, dirty, redraw) {
    const voice = bldVoice(ch.type);
    const parts = [];
    let topic;
    let slow;
    let limit;
    let nsfw = ch.nsfw;
    if (!voice) {
      topic = h('textarea', { class: 'textarea', maxlength: 1024, placeholder: ch.type === 'forum' ? 'Shown to people making a post' : 'What is this channel for?', value: ch.topic });
      parts.push(field(ch.type === 'forum' ? 'Post guidelines' : 'Topic', topic));
    }
    if (ch.type === 'text') {
      const options = BLD_SLOWMODE.includes(ch.slowmode) ? BLD_SLOWMODE : [...BLD_SLOWMODE, ch.slowmode].sort((x, y) => x - y);
      slow = selectEl(options.map((s) => [String(s), bldLongTime(s)]), String(ch.slowmode || 0));
      parts.push(field('Slow mode', slow, 'How long members wait between messages.'));
    }
    if (ch.type === 'voice') {
      limit = h('input', { class: 'input', type: 'number', min: 0, max: 99, value: ch.userLimit ? String(ch.userLimit) : '', placeholder: 'No limit' });
      parts.push(field('User limit', limit, 'Up to 99 people at once. Leave it empty for no limit.'));
    }
    if (!voice) parts.push(h('div', { class: 'bld-option' }, switchEl(ch.nsfw, (v) => (nsfw = v), 'Age-restricted (18+)'), h('p', { class: 'bld-hint' }, 'Members confirm they are 18 or older before they can see it.')));
    if (ch.type === 'stage') parts.push(h('div', { class: 'callout' }, icon('info'), h('div', null, 'Stage channels need a Community server. Anywhere else the build makes a voice channel instead.')));
    if (ch.type === 'announcement' || ch.type === 'forum') parts.push(h('div', { class: 'callout' }, icon('info'), h('div', null, `${BLD_TYPES[ch.type].label} channels need a Community server. Anywhere else the build makes a text channel instead.`)));
    const ok = await openModal({
      title: `Settings for ${voice ? ch.name || 'this channel' : `#${ch.name || 'channel'}`}`,
      body: parts,
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        { label: 'Save', kind: 'primary', value: true },
      ],
    });
    if (!ok) return;
    if (topic) ch.topic = topic.value;
    if (slow) ch.slowmode = Number(slow.value) || 0;
    if (limit) ch.userLimit = Math.min(99, Math.max(0, Number(limit.value) || 0));
    if (!voice) ch.nsfw = !!nsfw;
    dirty();
    redraw();
  },

  /* ---------- Step 3: review and build ---------- */

  // Roles the build's "Delete existing roles" would remove (the same rule as src/main/builder.js).
  deletableRoles(ctx) {
    try {
      const { srv } = ctx;
      const top = Math.max(0, ...srv.roles.filter((r) => srv.botMember.roles.includes(r.id)).map((r) => r.position));
      return srv.roles.filter((r) => r.id !== ctx.guildId && !r.managed && r.position < top).length;
    } catch {
      return null;
    }
  },

  openTab(ctx, tab) {
    ctx.view.tab = tab;
    App.renderMain();
    document.getElementById('bot-main')?.scrollTo(0, 0);
  },

  stepReview(ctx, b, redraw) {
    const t = Builder.sanitize(b.template);
    const c = Builder.counts(t);
    const types = Builder.types(t);
    const { opts } = b;
    const { srv } = ctx;
    const guild = srv.guild;
    const destructive = opts.wipeChannels || opts.wipeRoles;
    const channels = t.categories.flatMap((x) => x.channels);
    const deletable = Builder.deletableRoles(ctx);
    const refs = {};

    // What gets created, as bento tiles.
    const tile = (ic, tone, value, label, sub, wide) =>
      bldTone(h('div', { class: `bld-sum ${wide ? 'wide' : ''}` }, h('div', { class: 'bld-sum-top' }, bldTone(h('span', { class: 'bld-card-icon' }, icon(ic)), tone), label), h('div', { class: 'bld-sum-value' }, String(value)), sub ? h('div', { class: 'bld-sum-sub' }, sub) : null), tone);
    const privateCount = t.categories.filter((x) => x.name && x.private.length).length + channels.filter((ch) => ch.private.length).length;
    const readonlyCount = t.categories.filter((x) => x.name && x.readonly).length + channels.filter((ch) => ch.readonly && !bldVoice(ch.type)).length;
    const welcome = channels.find((ch) => ch.system);
    const summary = Builder.section(
      'What will be created',
      `Added to ${guild.name} in this order, top to bottom.`,
      h(
        'div',
        { class: 'bld-stack-sm' },
        h(
          'div',
          { class: 'bld-sum-grid' },
          tile('tag', 'var(--pink)', c.roles, c.roles === 1 ? 'Role' : 'Roles', t.roles.length ? h('span', { class: 'bld-tpl-dots' }, t.roles.slice(0, 10).map((r) => h('span', { class: 'bld-dot', title: r.name, style: { background: r.color } })), t.roles.length > 10 ? h('span', null, `+${t.roles.length - 10}`) : null) : 'None'),
          tile('folder', 'var(--gold)', c.categories, c.categories === 1 ? 'Category' : 'Categories', c.categories ? h('span', { class: 'bld-sum-names' }, t.categories.filter((x) => x.name).map((x) => x.name).join(' · ')) : 'Channels sit at the top'),
          tile('hash', 'var(--blue)', c.channels, c.channels === 1 ? 'Channel' : 'Channels', Object.entries(BLD_TYPES).filter(([k]) => types[k]).map(([k, v]) => h('span', { class: 'bld-type-count', 'data-type': k }, icon(v.icon), `${types[k]} ${v.label.toLowerCase()}`)), true),
        ),
        privateCount || readonlyCount || welcome
          ? h(
              'div',
              { class: 'bld-facts' },
              privateCount ? h('span', { class: 'chip' }, icon('eyeOff'), h('span', null, `${privateCount} private`)) : null,
              readonlyCount ? h('span', { class: 'chip' }, icon('lock'), h('span', null, `${readonlyCount} read-only`)) : null,
              welcome ? h('span', { class: 'chip', title: 'Join messages go here' }, icon('pin'), h('span', null, `Welcome: #${welcome.name}`)) : null,
            )
          : null,
      ),
    );

    // Server name.
    const nameInput = h('input', { class: 'input', value: opts.serverName, placeholder: 'Server name', maxlength: 100, disabled: !opts.renameServer, 'aria-label': 'New server name' });
    nameInput.addEventListener('input', () => {
      opts.serverName = nameInput.value;
      if (refs.title) refs.title.textContent = opts.serverName.trim() || guild.name;
    });
    const nameCard = h(
      'section',
      { class: 'card bld-card' },
      Builder.cardHead('edit', 'var(--accent-mid)', 'Server name', null, `Now it's called ${guild.name}.`),
      h('div', { class: 'bld-rename' }, switchEl(opts.renameServer, (v) => { opts.renameServer = v; redraw(); }, 'Rename it to'), nameInput),
    );

    // Clearing the server first.
    const wipeOption = (on, set, label, hint) => h('div', { class: 'bld-option' }, switchEl(on, (v) => { set(v); redraw(); }, label, true), h('p', { class: 'bld-hint' }, hint));
    const dangerCard = h(
      'section',
      { class: `card bld-card bld-danger ${destructive ? 'on' : ''}` },
      Builder.cardHead('trash', 'var(--accent-2)', 'Clear the server first', null, 'Optional, and off unless you turn it on: by default the build only adds things.'),
      h(
        'div',
        { class: 'bld-options' },
        wipeOption(opts.wipeChannels, (v) => (opts.wipeChannels = v), 'Delete existing channels', `Removes all ${bldPlural(srv.channels.length, 'channel')} and categories in ${guild.name}, with their messages.`),
        wipeOption(
          opts.wipeRoles,
          (v) => (opts.wipeRoles = v),
          'Delete existing roles',
          deletable != null ? `Removes the ${bldPlural(deletable, 'role')} the bot can manage. Roles above the bot's own, and bot roles, stay.` : 'Removes every role the bot is allowed to manage.',
        ),
      ),
      destructive
        ? h(
            'div',
            { class: 'callout warn' },
            icon('alert'),
            h('div', { class: 'grow' }, h('b', null, "This can't be undone. "), 'Deleted channels and roles are gone for good, messages included. Take a backup first so you can bring them back.'),
            h('button', { class: 'btn sm', onclick: () => Builder.openTab(ctx, 'backups') }, icon('archive'), 'Backups'),
          )
        : null,
    );

    // Checks.
    const checks = Builder.checks(ctx, b, t, c);
    const warnings = checks.filter(([tone]) => tone === 'warn').length;
    const checksCard = h(
      'section',
      { class: 'card bld-card' },
      Builder.cardHead(warnings ? 'alert' : 'check', warnings ? 'var(--gold)' : 'var(--green)', 'Before you build', null, warnings ? `${bldPlural(warnings, 'thing')} to look at.` : 'Nothing stands in the way.'),
      h(
        'ul',
        { class: 'bld-checks' },
        checks.length ? checks.map(([tone, text]) => h('li', { class: `bld-check-item ${tone}` }, icon(tone === 'warn' ? 'alert' : 'info'), h('span', null, text))) : h('li', { class: 'bld-check-item ok' }, icon('check'), h('span', null, 'Everything looks ready to build.')),
      ),
    );

    return h('div', { class: 'bld-review' }, h('div', { class: 'bld-review-main' }, summary, nameCard, dangerCard, checksCard), Builder.preview(ctx, b, t, c, refs));
  },

  // Things worth knowing before the build starts: [tone ('warn' or 'info'), text].
  checks(ctx, b, t, c) {
    const out = [];
    const { opts } = b;
    const { srv } = ctx;
    const raw = b.template;
    if (!c.roles && !c.channels && !c.categories) out.push(['warn', 'Nothing to build yet: add some roles or channels in step 2.']);
    const unnamedRoles = raw.roles.filter((r) => !r.name.trim()).length;
    const unnamedChannels = raw.categories.reduce((n, cat) => n + cat.channels.filter((ch) => !ch.name.trim()).length, 0);
    if (unnamedRoles) out.push(['warn', `${bldPlural(unnamedRoles, 'role')} without a name will be skipped.`]);
    if (unnamedChannels) out.push(['warn', `${bldPlural(unnamedChannels, 'channel')} without a name will be skipped.`]);
    const channels = t.categories.flatMap((x) => x.channels);
    const needCommunity = channels.filter((ch) => ['announcement', 'forum', 'stage'].includes(ch.type)).length;
    if (needCommunity && !srv.guild.features?.includes('COMMUNITY')) out.push(['info', `${srv.guild.name} isn't a Community server, so ${needCommunity === 1 ? 'its announcement, forum or stage channel is' : `its ${needCommunity} announcement, forum and stage channels are`} made as text or voice channels instead.`]);
    const big = t.categories.filter((x) => x.channels.length > 50);
    if (big.length) out.push(['warn', `Discord allows 50 channels in a category, and ${big.map((x) => x.name || 'the top').join(', ')} has more: the extra ones will fail.`]);
    const keepChannels = opts.wipeChannels ? 0 : srv.channels.length;
    if (keepChannels + c.channels + c.categories > 500) out.push(['warn', `A server holds up to 500 channels and categories. With the ${keepChannels} already there, some won't be made.`]);
    const deletable = Builder.deletableRoles(ctx);
    const keepRoles = srv.roles.length - 1 - (opts.wipeRoles ? deletable || 0 : 0);
    if (keepRoles + c.roles > 250) out.push(['warn', `A server holds up to 250 roles. With the ${keepRoles} already there, some won't be made.`]);
    const seen = new Set();
    const twice = new Set();
    for (const r of t.roles) {
      const k = r.name.toLowerCase();
      if (seen.has(k)) twice.add(r.name);
      seen.add(k);
    }
    if (twice.size) out.push(['info', `More than one role is called ${[...twice].map((n) => `"${n}"`).join(', ')}.`]);
    const admins = t.roles.filter((r) => r.perms === 'admin').length;
    if (admins) out.push(['info', `${bldPlural(admins, 'role')} ${admins === 1 ? 'gets' : 'get'} Administrator, which can do everything. Give ${admins === 1 ? 'it' : 'them'} only to people you trust.`]);
    if (c.channels && !channels.some((ch) => ch.system)) out.push(['info', "No welcome channel is picked (the pin on a text channel), so join messages keep going where they go now."]);
    try {
      const bits = ServerPage.perms(ctx);
      const can = (perm) => ServerPage.can(bits, perm);
      if ((c.roles || opts.wipeRoles) && !can(PERM.MANAGE_ROLES)) out.push(['warn', "The bot doesn't have Manage Roles here, so making or deleting roles will fail."]);
      if ((c.channels || c.categories || opts.wipeChannels) && !can(PERM.MANAGE_CHANNELS)) out.push(['warn', "The bot doesn't have Manage Channels here, so making or deleting channels will fail."]);
      if (opts.renameServer && opts.serverName.trim() && !can(PERM.MANAGE_GUILD)) out.push(['warn', "The bot doesn't have Manage Server here, so it can't rename the server."]);
    } catch {
      // the bot's permissions aren't known yet
    }
    return out;
  },

  // The result as Discord's channel list and role list show it (always Discord's dark colours).
  preview(ctx, b, t, c, refs) {
    const { opts } = b;
    const { srv } = ctx;
    const LIMIT = 80;
    const title = h('span', { class: 'ellipsis' }, (opts.renameServer && opts.serverName.trim()) || srv.guild.name);
    refs.title = title;
    const dcName = (ch) => (bldVoice(ch.type) ? ch.name : ch.name.toLowerCase().replace(/\s+/g, '-'));
    // Discord puts channels without a category first, and text-like channels above voice ones.
    const cats = [...t.categories.filter((x) => !x.name), ...t.categories.filter((x) => x.name)];
    const lines = [];
    let shown = 0;
    for (const cat of cats) {
      if (shown >= LIMIT) break;
      if (cat.name) lines.push(h('div', { class: 'bld-dc-cat' }, icon('chevronDown'), h('span', { class: 'ellipsis' }, cat.name), cat.private.length ? icon('lock', 'bld-dc-lock') : null));
      const ordered = [...cat.channels.filter((ch) => !bldVoice(ch.type)), ...cat.channels.filter((ch) => bldVoice(ch.type))];
      for (const ch of ordered) {
        if (shown >= LIMIT) break;
        shown++;
        lines.push(
          h(
            'div',
            { class: `bld-dc-chan ${ch.system ? 'welcome' : ''}`, title: ch.system ? 'Welcome channel' : null },
            icon((BLD_TYPES[ch.type] || BLD_TYPES.text).icon),
            h('span', { class: 'ellipsis' }, dcName(ch)),
            ch.private.length || cat.private.length ? icon('lock', 'bld-dc-lock') : null,
          ),
        );
      }
    }
    if (c.channels > shown) lines.push(h('div', { class: 'bld-dc-note' }, `+ ${c.channels - shown} more`));
    if (!opts.wipeChannels && srv.channels.length) lines.push(h('div', { class: 'bld-dc-note' }, `+ the ${bldPlural(srv.channels.length, 'channel')} already there`));
    if (!lines.length) lines.push(h('div', { class: 'bld-dc-note' }, 'No channels'));
    return h(
      'aside',
      { class: 'bld-aside' },
      h('div', { class: 'bld-aside-head' }, h('h3', null, 'Preview'), h('span', null, 'How it looks in Discord')),
      h(
        'div',
        { class: 'bld-dc' },
        h('div', { class: 'bld-dc-head' }, title, icon('chevronDown')),
        h('div', { class: 'bld-dc-list' }, lines),
        t.roles.length
          ? h(
              'div',
              { class: 'bld-dc-roles' },
              h('div', { class: 'bld-dc-label' }, `New roles — ${t.roles.length}`),
              t.roles.map((r) => h('div', { class: 'bld-dc-role' }, h('span', { class: 'bld-dot', style: { background: r.color } }), h('span', { class: 'ellipsis', style: { color: r.color } }, r.name))),
            )
          : null,
      ),
    );
  },

  async run(ctx, b, buildBtn, redraw) {
    if (Builder.active) return toast('Another build is still running. Wait for it to finish first.', 'error');
    const t = Builder.sanitize(b.template);
    const counts = Builder.counts(t);
    if (!counts.roles && !counts.channels && !counts.categories) return toast('Nothing to build — add some roles or channels.', 'error');
    const guild = ctx.srv.guild;
    const { opts } = b;
    const destructive = opts.wipeChannels || opts.wipeRoles;
    const steps = [];
    if (opts.wipeChannels) steps.push(['trash', 'danger', `Delete all ${ctx.srv.channels.length} existing channels and categories`]);
    if (opts.wipeRoles) steps.push(['trash', 'danger', 'Delete every existing role the bot is allowed to manage']);
    if (opts.renameServer && opts.serverName.trim()) steps.push(['edit', '', `Rename the server to "${opts.serverName.trim()}"`]);
    steps.push(['plus', '', `Create ${counts.roles} roles, ${counts.categories} categories and ${counts.channels} channels`]);

    const ok = await confirmDialog({
      title: `Build into ${guild.name}?`,
      message: h(
        'div',
        { class: 'stack', style: { gap: '12px' } },
        h('ul', { class: 'bld-confirm' }, steps.map(([ic, tone, text]) => h('li', { class: tone }, icon(ic), h('span', null, text)))),
        destructive ? h('div', { class: 'callout warn' }, icon('alert'), h('div', null, h('b', null, 'Deleted channels and roles cannot be restored. '), 'Their messages are gone for good.')) : null,
      ),
      confirmLabel: 'Start build',
      danger: destructive,
      requireText: destructive ? guild.name : undefined,
    });
    if (!ok || Builder.active) return;

    const run = { botId: ctx.botId, guildId: ctx.guildId, guildName: guild.name, total: 1, done: 0, failed: 0, current: '', lines: [], state: 'running', stats: null, error: null, ui: null };
    Builder.active = run;
    b.run = run;
    b.step = 3;
    buildBtn.disabled = true;
    redraw(true);

    try {
      const stats = await api('builder:run', ctx.botId, ctx.guildId, t, { ...opts, serverName: opts.serverName.trim() });
      run.stats = stats;
      run.state = stats.failed ? 'partial' : 'done';
      run.lines.push({ level: 'info', msg: `Done: ${stats.ok} ok, ${stats.failed} failed.` });
      toast(stats.failed ? `Build finished with ${stats.failed} error(s)` : 'Server built!', stats.failed ? 'error' : 'ok');
      b.dirty = false;
    } catch (err) {
      run.state = 'error';
      run.error = err.message;
      run.lines.push({ level: 'error', msg: err.message });
    } finally {
      Builder.active = null;
    }

    // Reload what the build changed. The result stays on the builder until you press Done.
    for (const key of ['members', 'audit', 'selectedChannelId']) delete ctx.srv[key];
    ctx.srv.guild = null;
    ServerPage.loadCore(ctx.botId, ctx.guildId);
    BotPage.loadGuilds(ctx.botId);
    App.renderMain();
  },

  // The build's progress (and then its result), drawn from its state so it survives redraws.
  runPanel(ctx, b, redraw) {
    const run = b.run;
    const finished = run.state !== 'running';
    const pct = h('span', { class: 'bld-run-pct num' }, '0%');
    const bar = h('div', { style: { width: '0%' } });
    const status = h('div', { class: 'bld-run-status' });
    const okN = h('b', { class: 'num' }, '0');
    const failN = h('b', { class: 'num' }, '0');
    const log = h('div', { class: 'bld-log', role: 'log' }, run.lines.map(Builder.logLine));
    run.ui = { pct, bar, status, okN, failN, log };
    const title = {
      running: `Building ${run.guildName}…`,
      done: `${run.guildName} is built`,
      partial: 'Built, with some errors',
      error: 'The build stopped',
    }[run.state];
    const discord = () => openExternal(`https://discord.com/channels/${run.guildId}`);
    const panel = h(
      'section',
      { class: `card bld-run ${run.state}` },
      h(
        'div',
        { class: 'bld-run-top' },
        h('span', { class: 'bld-run-icon' }, icon(run.state === 'running' ? 'hammer' : run.state === 'done' ? 'check' : 'alert')),
        h('div', { class: 'bld-run-text' }, h('h3', null, title), status),
        pct,
      ),
      h('div', { class: 'progress' }, bar),
      h(
        'div',
        { class: 'bld-run-stats' },
        h('span', null, okN, ' done'),
        h('span', null, failN, ' failed'),
        run.stats?.warnings ? h('span', null, h('b', { class: 'num' }, String(run.stats.warnings)), ' made as another type') : null,
      ),
      log,
      finished
        ? h(
            'div',
            { class: 'bld-run-actions' },
            h('button', { class: 'btn primary', onclick: () => { b.run = null; redraw(true); } }, icon('check'), 'Done'),
            h('button', { class: 'btn', onclick: () => { b.run = null; Builder.openTab(ctx, 'channels'); } }, icon('hash'), 'See the channels'),
            h('button', { class: 'btn ghost', onclick: discord }, icon('external'), 'Open in Discord'),
          )
        : h('p', { class: 'bld-hint' }, 'You can use the rest of the app meanwhile; the build keeps going.'),
    );
    Builder.paint(run);
    requestAnimationFrame(() => (log.scrollTop = log.scrollHeight));
    return panel;
  },

  paint(run, line) {
    const ui = run.ui;
    if (!ui) return;
    const finished = run.state !== 'running';
    const p = finished ? 100 : Math.min(99, Math.floor((run.done / run.total) * 100));
    ui.pct.textContent = `${p}%`;
    ui.bar.style.width = `${p}%`;
    ui.okN.textContent = String(run.stats ? run.stats.ok : run.done - run.failed);
    ui.failN.textContent = String(run.stats ? run.stats.failed : run.failed);
    if (run.error) ui.status.textContent = `Build stopped: ${run.error}`;
    else if (run.stats) ui.status.textContent = `Finished — ${run.stats.ok} done${run.stats.warnings ? `, ${run.stats.warnings} with fallbacks` : ''}${run.stats.failed ? `, ${run.stats.failed} failed` : ''}.`;
    else ui.status.textContent = run.done ? `${run.done} / ${run.total} — ${run.current}` : 'Starting…';
    if (line) {
      ui.log.append(Builder.logLine(line));
      ui.log.scrollTop = ui.log.scrollHeight;
    }
  },

  logLine(line) {
    return h('div', { class: `bld-log-line ${line.level}` }, line.msg);
  },

  onEvent(event) {
    const a = Builder.active;
    if (!a || a.botId !== event.botId || a.guildId !== event.guildId) return;
    if (event.type === 'start') a.total = Math.max(1, event.total);
    if (event.type === 'step') {
      a.done++;
      if (event.level === 'error') a.failed++;
      a.current = event.msg;
      const line = { level: event.level, msg: event.msg };
      a.lines.push(line);
      Builder.paint(a, line);
      return;
    }
    Builder.paint(a);
  },

  /* ---------- Templates: clone, import, save ---------- */

  async cloneCurrent(ctx, b, redraw) {
    const template = Builder.normalize(await api('builder:clone', ctx.botId, ctx.guildId));
    await api('templates:save', template);
    App.savedTemplates = await api('templates:list');
    b.template = template;
    b.selectedId = template.id;
    b.dirty = false;
    redraw();
    toast(`Saved "${template.name}" — open Build & backups on any server (with any bot) to build it there.`);
  },

  async importTemplate(b, redraw) {
    try {
      const data = await api('templates:import');
      if (!data) return;
      b.template = Builder.normalize({ ...data, id: data.id || `import-${Date.now()}` });
      b.selectedId = null;
      b.dirty = true;
      redraw();
      toast(`Imported "${b.template.name}"`);
    } catch (err) {
      toastError(err);
    }
  },

  async saveTemplate(b, redraw) {
    const t = b.template;
    const existing = App.savedTemplates.find((x) => x.id === b.selectedId);
    const name = h('input', { class: 'input', value: existing ? existing.name : t.name.replace(/ \(copy\)$/, ''), maxlength: 60 });
    const emoji = h('input', { class: 'input bld-emoji-input', value: t.icon, maxlength: 4, 'aria-label': 'Icon' });
    const desc = h('input', { class: 'input', value: t.description, placeholder: 'What is this layout for?', maxlength: 140 });
    const result = await openModal({
      title: existing ? `Save "${existing.name}"` : 'Save as template',
      body: [
        h('div', { class: 'bld-save-row' }, field('Icon', emoji), h('div', { class: 'grow' }, field('Name', name))),
        field('Description', desc),
        existing ? h('p', { class: 'bld-hint' }, 'This overwrites the saved template you started from.') : h('p', { class: 'bld-hint' }, 'It is kept on this PC, under Your templates, for any server and any bot.'),
      ],
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        { label: 'Save', kind: 'primary', icon: 'save', value: true },
      ],
    });
    if (!result) return;
    const id = existing ? existing.id : `user-${Date.now()}`;
    try {
      await api('templates:save', { ...Builder.sanitize(t), id, name: name.value.trim() || 'My template', icon: emoji.value.trim() || '📁', description: desc.value.trim() });
      App.savedTemplates = await api('templates:list');
      b.template.name = name.value.trim() || 'My template';
      b.template.icon = emoji.value.trim() || '📁';
      b.template.description = desc.value.trim();
      b.selectedId = id;
      b.dirty = false;
      redraw();
      toast('Template saved');
    } catch (err) {
      toastError(err);
    }
  },
};
