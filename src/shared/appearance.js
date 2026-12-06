// Appearance settings shared by the main process (window chrome, zoom, icon) and the UI (CSS variables).
// Loaded with require() in main and as a plain <script> in the renderer, where it defines window.Appearance.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Appearance = api;
})(typeof self !== 'undefined' ? self : this, () => {
  // colors: the editable palette. extra: hand-tuned values that only fit the theme's own colours.
  const THEMES = {
    studio: {
      name: 'Studio',
      scheme: 'dark',
      colors: { bg: '#0d0e11', surface: '#15171c', text: '#e8eaef', accent: '#3d8bff', accent2: '#f2555a', accentMid: '#b48bff', glow1: '#ff6b3d', glow2: '#1f2533' },
      extra: { muted: '#a3a9b5', subtle: '#7d8490' },
    },
    paper: {
      name: 'Paper',
      scheme: 'light',
      colors: { bg: '#f6f5f2', surface: '#ffffff', text: '#1d1c1a', accent: '#1f5fd6', accent2: '#d23a33', accentMid: '#7048e8', glow1: '#ff6b3d', glow2: '#e7eefb' },
      extra: { muted: '#47443e', subtle: '#69655d', pink: '#b8337f', blue: '#2f55c7', gold: '#8f5a00' },
    },
    pixelplayz: {
      name: 'Pixelplayz',
      scheme: 'dark',
      colors: { bg: '#0f0c22', surface: '#1a1538', text: '#fbf9fc', accent: '#0bbfbc', accent2: '#fc354c', accentMid: '#7f8cf0', glow1: '#fc354c', glow2: '#2a2257' },
      extra: { muted: '#b8aecb', subtle: '#8a80a3' },
    },
    midnight: {
      name: 'Midnight',
      scheme: 'dark',
      colors: { bg: '#0a0f1e', surface: '#121a2c', text: '#e8eefc', accent: '#4cc9f0', accent2: '#f72585', accentMid: '#7b6cf6', glow1: '#7b6cf6', glow2: '#1b2a47' },
    },
    blurple: {
      name: 'Blurple',
      scheme: 'dark',
      colors: { bg: '#1e1f22', surface: '#2b2d31', text: '#f2f3f5', accent: '#5865f2', accent2: '#ed4245', accentMid: '#949cf7', glow1: '#5865f2', glow2: '#35373c' },
      extra: { muted: '#b5bac1', subtle: '#80848e' },
    },
    synthwave: {
      name: 'Synthwave',
      scheme: 'dark',
      colors: { bg: '#1a0b2e', surface: '#251040', text: '#fff0fb', accent: '#f9c80e', accent2: '#ff3cac', accentMid: '#9d4edd', glow1: '#ff3cac', glow2: '#3a1a63' },
    },
    emerald: {
      name: 'Emerald',
      scheme: 'dark',
      colors: { bg: '#08130f', surface: '#0f2019', text: '#ecfdf5', accent: '#34d399', accent2: '#f59e0b', accentMid: '#5eead4', glow1: '#34d399', glow2: '#173a2c' },
    },
    amoled: {
      name: 'AMOLED Black',
      scheme: 'dark',
      colors: { bg: '#000000', surface: '#0d0d10', text: '#ffffff', accent: '#3d8bff', accent2: '#fc354c', accentMid: '#7f8cf0', glow1: '#ff6b3d', glow2: '#1a1d26' },
    },
    daylight: {
      name: 'Daylight',
      scheme: 'light',
      colors: { bg: '#f4f2fa', surface: '#ffffff', text: '#1c1836', accent: '#0a8f8c', accent2: '#d81f36', accentMid: '#5b6ad8', glow1: '#5b6ad8', glow2: '#e6e9fb' },
      extra: { muted: '#5b5476', subtle: '#878099', pink: '#b8337f', blue: '#3f52c4', gold: '#9a6200' },
    },
    sakura: {
      name: 'Sakura',
      scheme: 'light',
      colors: { bg: '#fff4f7', surface: '#ffffff', text: '#3a1d2e', accent: '#c2306a', accent2: '#c62828', accentMid: '#7c4dff', glow1: '#d63c74', glow2: '#fbe3ec' },
      extra: { muted: '#6e4b5e', subtle: '#9b7d8c', pink: '#c2185b', blue: '#5e35b1', gold: '#a35f00' },
    },
  };

  // glow1 and glow2 keep their v1 names so saved colours carry over; v2 uses them for the
  // dashboard's hero tile and the tint behind selected items.
  const COLOR_FIELDS = [
    ['bg', 'Background', 'Window background'],
    ['surface', 'Panels', 'Cards, the sidebar and dialogs'],
    ['text', 'Text', 'Main text colour'],
    ['accent', 'Primary', 'Main buttons, switches, links and focus rings'],
    ['accent2', 'Alert', 'Warnings, problems and delete buttons'],
    ['accentMid', 'Highlight', 'Info notes and secondary highlights'],
    ['glow1', 'Hero tile', 'The big tile at the top of each server dashboard'],
    ['glow2', 'Selection', 'Behind the page you are on in the sidebar'],
  ];

  const FONTS = { inter: 'Inter', poppins: 'Poppins (v1)', system: 'System (Segoe UI)', mono: 'Monospace' };

  // The look this version of the app was made for; settings from v1 are moved over once (upgrade).
  const UI_VERSION = 2;

  const DEFAULTS = {
    uiVersion: UI_VERSION,
    theme: 'studio',
    colors: {},
    appName: 'Server Builder',
    logo: null,
    showLogo: true,
    scale: 1,
    textSize: 14,
    roundness: 10,
    font: 'inter',
    pixelLabels: false,
    effects: true,
    checkUpdates: true,
    closeToTray: true,
  };

  const HEX = /^#[0-9a-f]{6}$/i;
  const LOGO = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/;
  const MAX_LOGO_CHARS = 3000000;

  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  function normalize(input) {
    const s = { ...DEFAULTS, ...(input && typeof input === 'object' ? input : {}) };
    const colors = {};
    for (const [key] of COLOR_FIELDS) if (HEX.test(s.colors?.[key])) colors[key] = s.colors[key].toLowerCase();
    return {
      uiVersion: Number(s.uiVersion) || 0,
      theme: THEMES[s.theme] ? s.theme : DEFAULTS.theme,
      colors,
      appName: String(s.appName || '').trim().slice(0, 32) || DEFAULTS.appName,
      logo: typeof s.logo === 'string' && LOGO.test(s.logo) && s.logo.length < MAX_LOGO_CHARS ? s.logo : null,
      showLogo: s.showLogo !== false,
      scale: Math.round(clamp(s.scale, 0.8, 1.4, 1) * 100) / 100,
      textSize: Math.round(clamp(s.textSize, 12, 18, 14)),
      roundness: Math.round(clamp(s.roundness, 0, 24, DEFAULTS.roundness)),
      font: FONTS[s.font] ? s.font : DEFAULTS.font,
      pixelLabels: s.pixelLabels !== false,
      effects: s.effects !== false,
      checkUpdates: s.checkUpdates !== false,
      closeToTray: s.closeToTray !== false,
    };
  }

  // v1 settings, moved to v2 once: the v1 defaults become v2's (Studio, Inter, roundness 10, no
  // pixel labels); anything the user picked themselves is kept.
  function upgrade(input) {
    const s = input && typeof input === 'object' ? { ...input } : {};
    if (Number(s.uiVersion) >= UI_VERSION) return s;
    if (!s.theme || s.theme === 'pixelplayz') {
      s.theme = 'studio';
      s.colors = {};
    }
    if (s.roundness === undefined || Number(s.roundness) === 16) s.roundness = DEFAULTS.roundness;
    if (!s.font || s.font === 'poppins') s.font = DEFAULTS.font;
    s.pixelLabels = false;
    s.uiVersion = UI_VERSION;
    return s;
  }

  function palette(settings) {
    const theme = THEMES[settings.theme] || THEMES[DEFAULTS.theme];
    const pal = { scheme: theme.scheme, ...theme.colors, ...theme.extra, ...settings.colors };
    // Hand-tuned muted/subtle text only fits the theme's own text and panel colours.
    if (settings.colors.text || settings.colors.surface) {
      delete pal.muted;
      delete pal.subtle;
    }
    return pal;
  }

  return { THEMES, COLOR_FIELDS, FONTS, DEFAULTS, UI_VERSION, normalize, upgrade, palette };
});
