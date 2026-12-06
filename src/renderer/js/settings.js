// Settings: a section list on the left, one section at a time on the right. Appearance sections
// (theme, colours, logo & name, size, fonts & effects) show a live preview of the app drawn with the
// real theme variables, so every change shows up there as you make it. App sections: updates,
// running in the background, reset. Changes apply instantly via Theme.apply and are saved
// (debounced) through the main process.

ICON_PATHS.sun ??= '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>';
ICON_PATHS.moon ??= '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>';
ICON_PATHS.droplet ??= '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>';
ICON_PATHS.monitor ??= '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>';

const SettingsPage = {
  saveTimer: null,
  section: null, // the section shown (remembered between visits)

  // [id, label, icon, group, what it is about]
  SECTIONS: [
    ['theme', 'Theme', 'palette', 'Appearance', 'Pick a starting look. Every theme works with your own colours, logo, fonts and size.'],
    ['colors', 'Colours', 'droplet', 'Appearance', null], // its text names the theme
    ['brand', 'Logo & name', 'image', 'Appearance', 'Your own logo and app name in the title bar.'],
    ['size', 'Size', 'maximize', 'Appearance', 'Make everything bigger or smaller, and choose how round the corners are.'],
    ['type', 'Fonts & effects', 'type', 'Appearance', 'The app’s font, pixel-style labels and motion.'],
    ['updates', 'Updates', 'download', 'App', 'New versions come from the official GitHub page and install in one click.'],
    ['background', 'Background', 'monitor', 'App', 'What the close button does, and what keeps running.'],
    ['reset', 'Reset', 'reset', 'App', 'Start over with the default look.'],
  ],

  render() {
    const current = SettingsPage.current();
    const groups = [...new Set(SettingsPage.SECTIONS.map((s) => s[3]))];
    const nav = h(
      'nav',
      { class: 'set-nav', 'aria-label': 'Settings sections' },
      h('div', { class: 'set-nav-head' }, h('h1', null, 'Settings'), h('p', { class: 'subtle' }, 'Applied instantly, saved on this PC.')),
      groups.map((group) =>
        h(
          'div',
          { class: 'set-nav-group' },
          h('div', { class: 'set-nav-label' }, group),
          SettingsPage.SECTIONS.filter((s) => s[3] === group).map(([id, label, ic]) =>
            h('button', { class: `set-nav-item ${id === current ? 'active' : ''}`, 'data-section': id, onclick: () => SettingsPage.show(id) }, icon(ic), h('span', { class: 'ellipsis' }, label)),
          ),
        ),
      ),
    );
    const body = h('div', { class: 'set-body', id: 'set-body' });
    SettingsPage.fill(body, current);
    return h('div', { class: 'settings set', id: 'settings-page' }, h('div', { class: 'set-layout' }, nav, body));
  },

  current() {
    if (!SettingsPage.section) {
      try {
        SettingsPage.section = localStorage.getItem('settings-section');
      } catch {
        SettingsPage.section = null;
      }
    }
    if (!SettingsPage.SECTIONS.some(([id]) => id === SettingsPage.section)) SettingsPage.section = 'theme';
    return SettingsPage.section;
  },

  show(id) {
    SettingsPage.section = id;
    try {
      localStorage.setItem('settings-section', id);
    } catch {
      // not remembered this time
    }
    for (const el of document.querySelectorAll('.set-nav-item')) el.classList.toggle('active', el.dataset.section === id);
    const body = document.getElementById('set-body');
    if (body) SettingsPage.fill(body, id);
    document.getElementById('settings-page')?.scrollTo(0, 0);
  },

  fill(body, id) {
    const [, label, ic, group, about] = SettingsPage.SECTIONS.find((s) => s[0] === id);
    const built = SettingsPage.builders[id]();
    const description = about || built.about;
    const head = h(
      'header',
      { class: 'set-head' },
      h('div', { class: 'page-icon' }, icon(ic)),
      h('div', { class: 'grow' }, h('div', { class: 'set-crumb' }, group), h('h2', null, label), description ? h('p', { class: 'muted' }, description) : null),
      built.action ? h('div', { class: 'row wrap' }, built.action) : null,
    );
    const main = h('div', { class: 'set-main' }, built.content);
    body.replaceChildren(head, group === 'Appearance' ? h('div', { class: 'set-split' }, main, SettingsPage.preview()) : main);
  },

  update(patch, { rerender = false } = {}) {
    Theme.apply({ ...Theme.settings, ...patch });
    clearTimeout(SettingsPage.saveTimer);
    SettingsPage.saveTimer = setTimeout(() => api('settings:set', Theme.settings).catch(toastError), 250);
    if (rerender) SettingsPage.rerender();
  },

  rerender() {
    const scroll = document.getElementById('settings-page')?.scrollTop || 0;
    App.renderPage();
    const page = document.getElementById('settings-page');
    if (page) page.scrollTop = scroll;
  },

  // A card with a heading (also used by the Social alerts page).
  card(title, iconName, body, action) {
    return h('div', { class: 'card' }, h('div', { class: 'card-head' }, icon(iconName), h('h3', null, title), action), body);
  },

  // A group of settings in a section: a small heading, maybe a line about it, then its controls.
  group(title, note, ...children) {
    return h('section', { class: 'card set-group' }, title ? h('div', { class: 'set-group-head' }, h('h3', null, title), note ? h('p', { class: 'subtle' }, note) : null) : null, children);
  },

  // A line with a switch at the end: what it does, then why.
  toggleRow(title, note, checked, onChange) {
    return h('div', { class: 'set-row' }, h('div', { class: 'grow' }, h('b', null, title), note ? h('small', { class: 'subtle' }, note) : null), switchEl(checked, onChange));
  },

  /* ---------- The live preview: a tiny copy of the app in the current theme variables ---------- */
  preview() {
    const s = Theme.settings;
    const line = (w, cls = '') => h('i', { class: `set-pv-line ${cls}`, style: { width: w } });
    const link = (feature, w, active) => {
      const el = h('div', { class: `set-pv-link ${active ? 'active' : ''}` }, h('span', { class: 'set-pv-dot' }), line(w));
      if (feature) el.style.setProperty('--feature', `var(--f-${feature})`);
      return el;
    };
    return h(
      'aside',
      { class: 'set-preview', 'aria-label': 'Live preview' },
      h('div', { class: 'set-preview-label' }, h('span', { class: 'status-dot online' }), 'Live preview'),
      h(
        'div',
        { class: 'set-pv', 'aria-hidden': 'true' },
        h(
          'div',
          { class: 'set-pv-bar' },
          h('img', { class: 'set-pv-logo', src: Theme.logoSrc(), alt: '', hidden: !s.showLogo }),
          SettingsPage.nameParts(s.appName, 'set-pv-name'),
          h('span', { class: 'set-pv-by' }, 'by Pixelplayz2215'),
          h('span', { class: 'set-pv-search' }, icon('search'), 'Search…'),
        ),
        h(
          'div',
          { class: 'set-pv-shell' },
          h(
            'div',
            { class: 'set-pv-side' },
            h('div', { class: 'set-pv-switch' }, h('span', { class: 'set-pv-guild' }, 'S'), h('div', { class: 'grow' }, line('80%', 'strong'), line('55%'))),
            link(null, '62%', true),
            link(null, '48%'),
            h('div', { class: 'set-pv-label' }, 'Community'),
            link('welcome', '70%'),
            link('levels', '50%'),
            link('tickets', '58%'),
          ),
          h(
            'div',
            { class: 'set-pv-main' },
            h('div', { class: 'set-pv-hero' }, h('div', null, h('b', null, 'Your server'), h('small', null, 'Runs while this app is open')), h('span', { class: 'num' }, '1,284')),
            h(
              'div',
              { class: 'set-pv-card' },
              h('div', { class: 'set-pv-card-head' }, h('span', { class: 'set-pv-icon' }, icon('door')), h('b', null, 'Welcome cards'), h('span', { class: 'set-pv-on' }, 'On')),
              h('p', null, 'Greets new members in #welcome.'),
              h('div', { class: 'set-pv-row' }, h('span', { class: 'set-pv-btn' }, 'Save'), h('span', { class: 'set-pv-alert' }, '1 problem'), h('span', { class: 'set-pv-info' }, 'Tip')),
            ),
          ),
        ),
      ),
    );
  },

  // "Server Builder" as "Server " + an accented "Builder", like the title bar.
  nameParts(name, cls) {
    const words = name.split(/\s+/);
    const last = words.length > 1 ? words.pop() : null;
    return h('span', { class: cls }, last ? `${words.join(' ')} ` : null, h('span', { class: 'set-accent' }, last ?? words.join(' ')));
  },

  // Name and logo changes, shown in the previews without redrawing the page.
  paintBrand() {
    const s = Theme.settings;
    for (const el of document.querySelectorAll('.set-pv-name, .set-bar-name')) el.replaceWith(SettingsPage.nameParts(s.appName, el.className));
    for (const el of document.querySelectorAll('.set-pv-logo, .set-bar-logo')) el.hidden = !s.showLogo;
  },

  /* ---------- Sections: each returns { content, action?, about? } ---------- */
  builders: {
    theme() {
      const s = Theme.settings;
      const customized = Object.keys(s.colors).length > 0;
      const choose = async (id) => {
        if (id === s.theme && !Object.keys(s.colors).length) return;
        if (Object.keys(s.colors).length && !(await confirmDialog({ title: 'Switch theme?', message: 'Your custom colours will be replaced by the new theme\'s colours.', confirmLabel: 'Switch theme' }))) return;
        SettingsPage.update({ theme: id, colors: {} }, { rerender: true });
      };
      const tag = { studio: 'Default', paper: 'New' };
      const cards = Object.entries(Appearance.THEMES).map(([id, theme]) => {
        const c = theme.colors;
        const active = s.theme === id;
        const bar = (bg, w, opacity = 1) => h('i', { style: { background: bg, width: w, opacity } });
        return h(
          'button',
          { class: `set-theme ${active ? 'active' : ''}`, onclick: () => choose(id), title: theme.name, 'aria-pressed': String(active) },
          h(
            'div',
            { class: 'set-theme-pv', style: { background: c.bg, color: c.text } },
            h('div', { class: 'set-theme-side', style: { background: c.surface } }, h('i', { class: 'sel', style: { background: c.glow2 } }), bar(c.text, '70%', 0.28), bar(c.text, '55%', 0.28), bar(c.text, '62%', 0.28)),
            h(
              'div',
              { class: 'set-theme-main' },
              h('div', { class: 'set-theme-hero', style: { background: c.glow1 } }),
              h(
                'div',
                { class: 'set-theme-card', style: { background: c.surface } },
                bar(c.text, '72%', 0.85),
                bar(c.text, '46%', 0.35),
                h('div', { class: 'set-theme-btns' }, h('b', { style: { background: c.accent } }), h('b', { style: { background: c.accent2 } }), h('b', { style: { background: c.accentMid } })),
              ),
            ),
          ),
          h(
            'div',
            { class: 'set-theme-foot' },
            h('span', { class: 'grow ellipsis' }, theme.name),
            tag[id] ? h('span', { class: 'badge' }, tag[id]) : null,
            h('span', { class: 'set-theme-scheme', title: theme.scheme === 'light' ? 'Light' : 'Dark' }, icon(active ? 'check' : theme.scheme === 'light' ? 'sun' : 'moon')),
          ),
        );
      });
      return {
        content: [
          customized
            ? h('div', { class: 'callout' }, icon('info'), h('div', null, `You changed ${Object.keys(s.colors).length} of the ${Appearance.THEMES[s.theme].name} theme’s colours. Picking a theme replaces them.`))
            : null,
          h('div', { class: 'set-themes' }, cards),
        ],
      };
    },

    colors() {
      const s = Theme.settings;
      const pal = Appearance.palette(s);
      const customized = Object.keys(s.colors).length > 0;
      const fieldFor = ([key, label, hint]) => {
        const picker = h('input', { type: 'color', value: pal[key], 'aria-label': label });
        const hex = h('input', { class: 'input sm mono set-hex', value: pal[key], maxlength: 7, spellcheck: 'false', 'aria-label': `${label} hex` });
        const reset = h('button', { class: 'icon-btn', title: 'Back to the theme colour', disabled: !(key in s.colors) }, icon('reset'));
        const set = (value) => {
          SettingsPage.update({ colors: { ...Theme.settings.colors, [key]: value } });
          reset.disabled = false;
          row.classList.add('changed');
        };
        picker.addEventListener('input', () => {
          hex.value = picker.value;
          set(picker.value);
        });
        hex.addEventListener('change', () => {
          const raw = hex.value.trim();
          if (!/^#?[0-9a-f]{6}$/i.test(raw)) {
            hex.value = picker.value;
            return toast('Use a 6-digit hex colour like #0bbfbc.', 'error');
          }
          const value = (raw.startsWith('#') ? raw : `#${raw}`).toLowerCase();
          picker.value = value;
          hex.value = value;
          set(value);
        });
        reset.addEventListener('click', () => {
          const colors = { ...Theme.settings.colors };
          delete colors[key];
          SettingsPage.update({ colors }, { rerender: true });
        });
        const row = h(
          'div',
          { class: `set-color ${key in s.colors ? 'changed' : ''}` },
          h('label', { class: 'set-swatch' }, picker),
          h('div', { class: 'set-color-text' }, h('b', null, label, h('span', { class: 'set-changed', title: 'Changed from the theme' })), h('small', { class: 'subtle' }, hint)),
          hex,
          reset,
        );
        return row;
      };
      // Grouped by what they colour; a field not listed here goes in the last group.
      const groups = [
        ['Surfaces and text', 'The window, its panels and the words on them.', ['bg', 'surface', 'text']],
        ['Accents', 'Buttons, problems and highlights.', ['accent', 'accent2', 'accentMid']],
        ['Hero and selection', 'The dashboard’s big tile, and what you have selected.', ['glow1', 'glow2']],
      ];
      const listed = new Set(groups.flatMap(([, , keys]) => keys));
      const extra = Appearance.COLOR_FIELDS.filter(([key]) => !listed.has(key)).map(([key]) => key);
      groups[groups.length - 1][2].push(...extra);
      return {
        about: `Fine-tune the ${Appearance.THEMES[s.theme].name} theme. Borders, hovers and soft tints are mixed from these.`,
        action: customized ? h('button', { class: 'btn sm', onclick: () => SettingsPage.update({ colors: {} }, { rerender: true }) }, icon('reset'), 'Reset colours') : null,
        content: groups.map(([title, note, keys]) =>
          SettingsPage.group(title, note, h('div', { class: 'set-colors' }, keys.map((k) => Appearance.COLOR_FIELDS.find(([key]) => key === k)).filter(Boolean).map(fieldFor))),
        ),
      };
    },

    brand() {
      const s = Theme.settings;
      const custom = Theme.hasCustomLogo();
      const upload = h('button', { class: 'btn primary' }, icon('upload'), 'Upload image…');
      upload.addEventListener(
        'click',
        withBusy(upload, async () => {
          const dataUrl = await api('settings:pickLogo');
          if (!dataUrl) return;
          SettingsPage.update({ logo: dataUrl }, { rerender: true });
          toast('Logo updated');
        }),
      );
      const nameInput = h('input', { class: 'input', value: s.appName, maxlength: 32, placeholder: Appearance.DEFAULTS.appName });
      nameInput.addEventListener('input', () => {
        SettingsPage.update({ appName: nameInput.value });
        SettingsPage.paintBrand();
      });
      nameInput.addEventListener('change', () => (nameInput.value = Theme.settings.appName));

      return {
        content: [
          SettingsPage.group(
            'Logo',
            'PNG, JPG, GIF, WebP or SVG up to 2 MB. Square images work best. PNG and JPG logos also become the window and taskbar icon.',
            h(
              'div',
              { class: 'set-logo-row' },
              h('div', { class: 'set-logo' }, h('img', { src: Theme.logoSrc(), alt: 'Current logo' })),
              h('div', { class: 'stack grow' }, h('div', { class: 'row wrap' }, upload, h('button', { class: 'btn', disabled: !custom, onclick: () => SettingsPage.update({ logo: null }, { rerender: true }) }, icon('reset'), 'Use default logo'))),
            ),
            SettingsPage.toggleRow('Show the logo in the title bar', null, s.showLogo, (v) => {
              SettingsPage.update({ showLogo: v });
              SettingsPage.paintBrand();
            }),
          ),
          SettingsPage.group(
            'App name',
            'Shown in the title bar. The last word gets the accent colour.',
            nameInput,
            h(
              'div',
              { class: 'set-bar' },
              h('img', { class: 'set-bar-logo', src: Theme.logoSrc(), alt: '', hidden: !s.showLogo }),
              SettingsPage.nameParts(s.appName, 'set-bar-name'),
              h('span', { class: 'set-bar-by' }, 'by Pixelplayz2215'),
            ),
            h('div', { class: 'set-locked' }, icon('lock'), 'The "by Pixelplayz2215" credit always stays in the title bar.'),
          ),
        ],
      };
    },

    size() {
      const s = Theme.settings;
      const d = Appearance.DEFAULTS;
      const changed = s.scale !== d.scale || s.textSize !== d.textSize || s.roundness !== d.roundness;
      return {
        action: changed ? h('button', { class: 'btn sm', onclick: () => SettingsPage.update({ scale: d.scale, textSize: d.textSize, roundness: d.roundness }, { rerender: true }) }, icon('reset'), 'Reset size') : null,
        content: SettingsPage.group(
          null,
          null,
          // Scale reflows the whole window, so it is applied when the slider is released.
          SettingsPage.range('UI scale', 'Zooms the whole window. Applied when you let go.', { min: 80, max: 140, step: 5, value: Math.round(s.scale * 100), base: Math.round(d.scale * 100), format: (v) => `${v}%`, onCommit: (v) => SettingsPage.update({ scale: v / 100 }) }),
          SettingsPage.range('Text size', 'Body text; headings and numbers grow with it.', { min: 12, max: 18, step: 1, value: s.textSize, base: d.textSize, format: (v) => `${v}px`, onInput: (v) => SettingsPage.update({ textSize: v }) }),
          SettingsPage.range('Corner roundness', '0 is square corners. Watch the preview.', { min: 0, max: 24, step: 1, value: s.roundness, base: d.roundness, format: (v) => `${v}px`, onInput: (v) => SettingsPage.update({ roundness: v }) }),
        ),
      };
    },

    type() {
      const s = Theme.settings;
      const cards = Object.entries(Appearance.FONTS).map(([id, label]) => {
        const stack = typeof FONT_STACKS !== 'undefined' ? FONT_STACKS[id] : null;
        const [name, note] = label.split(/ \((.+)\)$/);
        return h(
          'button',
          { class: `set-font ${s.font === id ? 'active' : ''}`, 'data-font': id, 'aria-pressed': String(s.font === id), onclick: () => pick(id) },
          h('span', { class: 'set-font-aa', style: stack ? { fontFamily: stack } : null }, 'Aa'),
          h('span', { class: 'set-font-name' }, h('b', { class: 'ellipsis' }, name), id === 'inter' ? h('span', { class: 'badge' }, 'Default') : note ? h('span', { class: 'badge' }, note) : null),
          h('span', { class: 'set-font-sample ellipsis', style: stack ? { fontFamily: stack } : null }, '1,284 members · Level 12'),
        );
      });
      const pick = (id) => {
        SettingsPage.update({ font: id });
        for (const c of cards) {
          c.classList.toggle('active', c.dataset.font === id);
          c.setAttribute('aria-pressed', String(c.dataset.font === id));
        }
      };
      return {
        content: [
          SettingsPage.group('Font', 'Inter pairs with Space Grotesk for headings and big numbers; any other font is used everywhere.', h('div', { class: 'set-fonts' }, cards)),
          SettingsPage.group(
            'Labels and motion',
            null,
            SettingsPage.toggleRow('Pixel-style labels', 'Small labels in a pixel font, like v1.', s.pixelLabels, (v) => SettingsPage.update({ pixelLabels: v })),
            SettingsPage.toggleRow('Animations', 'Page transitions, hovers and loading shimmer. Off: nothing moves.', s.effects, (v) => SettingsPage.update({ effects: v })),
          ),
        ],
      };
    },

    updates() {
      const s = Theme.settings;
      const version = h('span', { class: 'num set-version-num' }, '…');
      let releasesUrl = null;
      api('app:info')
        .then((info) => {
          version.textContent = `v${info.version}`;
          releasesUrl = info.releasesUrl;
        })
        .catch(() => (version.textContent = '?'));
      const checkBtn = h('button', { class: 'btn primary' }, icon('refresh'), 'Check for updates');
      checkBtn.addEventListener('click', withBusy(checkBtn, () => Updater.check()));
      return {
        content: [
          h(
            'section',
            { class: 'card set-version' },
            h('div', { class: 'set-version-main' }, h('small', { class: 'subtle' }, 'Installed version'), version),
            h('div', { class: 'row wrap' }, checkBtn, h('button', { class: 'btn', onclick: () => releasesUrl && openExternal(releasesUrl) }, icon('external'), 'View releases')),
          ),
          SettingsPage.group(
            null,
            null,
            SettingsPage.toggleRow('Watch for new versions', 'Checks GitHub every 2 minutes, in the tray too.', s.checkUpdates, (v) => SettingsPage.update({ checkUpdates: v })),
            h('p', { class: 'subtle set-small' }, 'The installed app and the portable .exe both update themselves in one click and restart. Your bots and settings carry over.'),
          ),
        ],
      };
    },

    background() {
      return {
        content: SettingsPage.group(
          null,
          null,
          SettingsPage.toggleRow('Keep running in the tray', 'The close button hides the window instead of quitting.', Theme.settings.closeToTray, (v) => SettingsPage.update({ closeToTray: v })),
          h(
            'p',
            { class: 'subtle set-small' },
            'Your bots stay online, and server logs and automatic backups keep running, until you quit. Click the tray icon to open the app again, or right-click it and choose Quit.',
          ),
        ),
      };
    },

    reset() {
      return {
        content: h(
          'section',
          { class: 'card set-danger' },
          h('div', { class: 'grow' }, h('b', null, 'Reset all appearance settings'), h('p', { class: 'muted' }, 'Theme, colours, logo, app name, size and fonts go back to the defaults. Your bots and templates are not affected.')),
          h('button', { class: 'btn danger', onclick: () => SettingsPage.resetAll() }, icon('reset'), 'Reset everything'),
        ),
      };
    },
  },

  range(label, hint, { min, max, step, value, base, format, onInput, onCommit }) {
    const valueEl = h('span', { class: 'set-range-value num' }, format(value));
    const input = h('input', { type: 'range', min, max, step, value: String(value), 'aria-label': label });
    input.addEventListener('input', () => {
      valueEl.textContent = format(Number(input.value));
      onInput?.(Number(input.value));
    });
    if (onCommit) input.addEventListener('change', () => onCommit(Number(input.value)));
    // A tick under the slider where the default is (the thumb's centre runs from 8px to width - 8px).
    const mark = base != null ? h('span', { class: 'set-range-mark', title: `Default: ${format(base)}`, style: { left: `calc(8px + (100% - 16px) * ${(base - min) / (max - min)})` } }) : null;
    return h(
      'div',
      { class: 'set-range' },
      h('div', { class: 'set-range-text' }, h('b', null, label), h('small', { class: 'subtle' }, hint)),
      h('div', { class: 'set-range-track' }, input, mark),
      valueEl,
    );
  },

  async resetAll() {
    const ok = await confirmDialog({
      title: 'Reset all appearance settings?',
      message: 'Theme, colours, logo, app name, size and fonts go back to the defaults. Your bots and templates are not affected.',
      confirmLabel: 'Reset everything',
      danger: true,
    });
    if (ok) SettingsPage.update(Appearance.DEFAULTS, { rerender: true });
  },
};
