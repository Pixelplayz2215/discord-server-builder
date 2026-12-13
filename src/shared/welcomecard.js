// Welcome and goodbye cards: the settings, the {placeholders}, and the drawing. The app's preview
// and the image the bot posts are drawn by this same code, so they match.
// Loaded with require() in main (settings only) and as a plain <script> in the app and in the hidden
// card window, where it defines window.WelcomeCard.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WelcomeCard = api;
})(typeof self !== 'undefined' ? self : this, () => {
  // The card is laid out on WIDTH × HEIGHT and drawn SCALE times bigger, so it stays sharp when
  // opened full size in Discord and on high-resolution screens.
  const WIDTH = 1024;
  const HEIGHT = 450;
  const SCALE = 2;
  const KINDS = ['welcome', 'goodbye'];
  const LAYOUTS = ['center', 'left', 'right'];
  const BACKGROUNDS = ['gradient', 'color', 'image'];
  const DIRECTIONS = ['diagonal', 'horizontal', 'vertical', 'radial'];
  // Decorations drawn over the background, and the ways the avatar can be framed.
  const DECORS = ['none', 'glow', 'glass', 'shapes', 'sparkles', 'confetti', 'waves', 'grid'];
  const RINGS = ['solid', 'gradient', 'glow', 'none'];
  // Fonts on every Windows PC, plus the two the app ships with.
  const FONTS = ['Poppins', 'Silkscreen', 'Segoe UI', 'Arial Black', 'Georgia', 'Impact', 'Comic Sans MS', 'Consolas'];
  const PLACEHOLDERS = ['user', 'username', 'mention', 'server', 'count'];
  const LIMITS = { message: 1500, title: 80, subtitle: 120, extra: 120 };
  // The card's lines of text (the third only shows when it has words): the size each starts at
  // (Silkscreen runs wider), its weight, and the smallest it shrinks to before being cut.
  const LINES = ['title', 'subtitle', 'extra'];
  const LINE_STYLE = { title: { size: 58, pixelSize: 50, weight: 800, min: 26 }, subtitle: { size: 32, pixelSize: 28, weight: 600, min: 18 }, extra: { size: 26, pixelSize: 22, weight: 500, min: 16 } };
  const SIZE_RANGE = [0.6, 1.4];

  // Quick styles: colours, font, decoration and avatar frame in one click (your words stay).
  const grad = (from, to, direction = 'diagonal') => ({ type: 'gradient', from, to, direction });
  const PRESETS = {
    pixelplayz: { name: 'Pixelplayz', background: grad('#7f8cf0', '#0bbfbc'), title: '#ffffff', subtitle: '#eef0ff', ring: '#ffffff', accent: '#ffffff', font: 'Poppins', decor: 'shapes', ringStyle: 'solid', divider: true },
    glass: { name: 'Glass', background: grad('#4f46e5', '#06b6d4'), title: '#ffffff', subtitle: '#eef6ff', ring: '#ffffff', accent: '#a5f3fc', font: 'Poppins', decor: 'glass', ringStyle: 'solid', divider: true },
    aurora: { name: 'Aurora', background: grad('#061a2b', '#3b1d5e'), title: '#ffffff', subtitle: '#c9f2ec', ring: '#5ef2d0', accent: '#b06cff', font: 'Poppins', decor: 'glow', ringStyle: 'gradient', divider: true },
    midnight: { name: 'Midnight', background: grad('#0f0c22', '#2f2160', 'vertical'), title: '#ffffff', subtitle: '#b9b3d6', ring: '#7f8cf0', accent: '#c4c9ff', font: 'Poppins', decor: 'sparkles', ringStyle: 'glow', divider: true },
    party: { name: 'Party', background: grad('#ff9ad5', '#a78bfa'), title: '#ffffff', subtitle: '#fff0fa', ring: '#ffffff', accent: '#fff176', font: 'Poppins', decor: 'confetti', ringStyle: 'solid', divider: true },
    sunset: { name: 'Sunset', background: grad('#fc354c', '#fdb44b'), title: '#ffffff', subtitle: '#fff3e6', ring: '#ffffff', accent: '#fff3e6', font: 'Poppins', decor: 'waves', ringStyle: 'solid', divider: true },
    ocean: { name: 'Ocean', background: grad('#023e7d', '#00b4d8', 'vertical'), title: '#ffffff', subtitle: '#e0f7ff', ring: '#ffffff', accent: '#90e0ef', font: 'Poppins', decor: 'waves', ringStyle: 'solid', divider: true },
    neon: { name: 'Neon', background: { type: 'color', color: '#0a0a14' }, title: '#ffffff', subtitle: '#ff6ad5', ring: '#29f0ff', accent: '#ff2fb0', font: 'Poppins', decor: 'grid', ringStyle: 'glow', divider: true },
    synthwave: { name: 'Synthwave', background: grad('#1b0b3a', '#c2307f', 'vertical'), title: '#ffffff', subtitle: '#ffd6f5', ring: '#ff9a3c', accent: '#ff7ad9', font: 'Poppins', decor: 'grid', ringStyle: 'gradient', divider: true },
    royal: { name: 'Royal', background: grad('#0f1b4c', '#2a1260'), title: '#f7d774', subtitle: '#e8e3ff', ring: '#f7d774', accent: '#c9932c', font: 'Poppins', decor: 'sparkles', ringStyle: 'gradient', divider: true },
    forest: { name: 'Forest', background: grad('#0b3d2e', '#3a7d44'), title: '#ffffff', subtitle: '#dff5e1', ring: '#c7f9cc', accent: '#a7e8a0', font: 'Poppins', decor: 'shapes', ringStyle: 'solid', divider: true },
    lava: { name: 'Lava', background: grad('#ff5e3a', '#1a0505', 'radial'), title: '#ffffff', subtitle: '#ffd8c9', ring: '#ffb199', accent: '#ff5e3a', font: 'Poppins', decor: 'glow', ringStyle: 'glow', divider: true },
    noir: { name: 'Noir', background: grad('#0d0d0d', '#2e2e2e'), title: '#ffffff', subtitle: '#a8a8a8', ring: '#e5e5e5', accent: '#e5e5e5', font: 'Poppins', decor: 'none', ringStyle: 'solid', divider: true },
    sakura: { name: 'Sakura', background: grad('#fff0f5', '#ffc1d6'), title: '#6b2140', subtitle: '#8c4a63', ring: '#ffffff', accent: '#ff7aa8', font: 'Poppins', decor: 'sparkles', ringStyle: 'solid', divider: true, shadow: false },
    frost: { name: 'Frost', background: grad('#f0f8ff', '#a5d8ff', 'vertical'), title: '#0b3954', subtitle: '#1d5d80', ring: '#ffffff', accent: '#4dabf7', font: 'Poppins', decor: 'shapes', ringStyle: 'solid', divider: true, shadow: false },
    clean: { name: 'Clean', background: { type: 'color', color: '#ffffff' }, title: '#23272a', subtitle: '#5c6370', ring: '#7f8cf0', accent: '#7f8cf0', font: 'Poppins', decor: 'none', ringStyle: 'solid', divider: true, shadow: false },
    retro: { name: 'Retro pixel', background: { type: 'color', color: '#1a1530' }, title: '#0bbfbc', subtitle: '#fc8a9a', ring: '#0bbfbc', accent: '#fc8a9a', font: 'Silkscreen', decor: 'sparkles', ringStyle: 'solid', divider: false },
  };

  const DEFAULTS = {
    welcome: {
      enabled: false,
      channelId: '',
      channelName: '',
      message: 'Hey {mention}, welcome to **{server}**! 🎉',
      ping: true,
      skipBots: true,
      showCard: true,
      card: { layout: 'center', background: { type: 'gradient', color: '#1a1530', from: '#7f8cf0', to: '#0bbfbc', direction: 'diagonal', image: '', darken: 0.35 }, title: { text: 'Welcome, {user}!', color: '#ffffff', size: 1 }, subtitle: { text: 'You are member #{count} of {server}', color: '#eef0ff', size: 1 }, extra: { text: '', color: '#eef0ff', size: 1 }, font: 'Poppins', ring: '#ffffff', accent: '#ffffff', decor: 'shapes', ringStyle: 'solid', divider: true, shadow: true },
    },
    goodbye: {
      enabled: false,
      channelId: '',
      channelName: '',
      message: '**{user}** left the server. 👋',
      ping: false,
      skipBots: true,
      showCard: true,
      card: { layout: 'center', background: { type: 'gradient', color: '#1a1530', from: '#2f2160', to: '#fc354c', direction: 'diagonal', image: '', darken: 0.35 }, title: { text: 'Goodbye, {user}', color: '#ffffff', size: 1 }, subtitle: { text: '{server} now has {count} members', color: '#ffe9ec', size: 1 }, extra: { text: '', color: '#ffe9ec', size: 1 }, font: 'Poppins', ring: '#ffffff', accent: '#ffb3c1', decor: 'glow', ringStyle: 'solid', divider: true, shadow: true },
    },
  };
  // A card saved before decorations existed keeps its plain look until a new style is picked.
  const BEFORE_DECOR = { decor: 'none', ringStyle: 'solid', divider: false };

  const HEX = /^#[0-9a-f]{6}$/i;
  const color = (value, fallback) => (HEX.test(String(value || '')) ? String(value).toLowerCase() : fallback);
  const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
  const text = (value, max, fallback) => (typeof value === 'string' ? value.slice(0, max) : fallback);

  // Tidies one card's settings (from the app or a saved file), filling gaps from the defaults.
  function normalizeCard(input, kind = 'welcome') {
    const d = DEFAULTS[kind].card;
    const bg = input?.background || {};
    const darken = Number(bg.darken);
    const line = (key) => {
      const size = Number(input?.[key]?.size);
      return { text: text(input?.[key]?.text, LIMITS[key], d[key].text), color: color(input?.[key]?.color, d[key].color), size: Number.isFinite(size) ? Math.min(SIZE_RANGE[1], Math.max(SIZE_RANGE[0], size)) : 1 };
    };
    return {
      layout: pick(input?.layout, LAYOUTS, d.layout),
      background: {
        type: pick(bg.type, BACKGROUNDS, d.background.type),
        color: color(bg.color, d.background.color),
        from: color(bg.from, d.background.from),
        to: color(bg.to, d.background.to),
        direction: pick(bg.direction, DIRECTIONS, d.background.direction),
        image: /^[\w-]{1,80}\.(png|jpe?g|webp|gif)$/i.test(String(bg.image || '')) ? String(bg.image) : '',
        darken: Number.isFinite(darken) ? Math.min(0.85, Math.max(0, darken)) : d.background.darken,
      },
      title: line('title'),
      subtitle: line('subtitle'),
      extra: line('extra'),
      font: pick(input?.font, FONTS, d.font),
      ring: color(input?.ring, d.ring),
      accent: color(input?.accent, input ? color(input.ring, d.ring) : d.accent),
      decor: pick(input?.decor, DECORS, input ? BEFORE_DECOR.decor : d.decor),
      ringStyle: pick(input?.ringStyle, RINGS, input ? BEFORE_DECOR.ringStyle : d.ringStyle),
      divider: typeof input?.divider === 'boolean' ? input.divider : input ? BEFORE_DECOR.divider : d.divider,
      shadow: input?.shadow !== false,
    };
  }

  // One kind's settings: where it posts, the message, and its card.
  function normalizeKind(input, kind) {
    const d = DEFAULTS[kind];
    return {
      enabled: !!input?.enabled,
      channelId: /^\d{15,21}$/.test(String(input?.channelId || '')) ? String(input.channelId) : '',
      channelName: text(input?.channelName, 100, ''),
      message: text(input?.message, LIMITS.message, d.message),
      ping: kind === 'welcome' ? input?.ping !== false : false,
      skipBots: input?.skipBots !== false,
      showCard: input?.showCard !== false,
      card: normalizeCard(input?.card, kind),
    };
  }

  function applyPreset(card, presetId) {
    const p = PRESETS[presetId];
    if (!p) return card;
    return {
      ...card,
      background: { ...card.background, ...p.background },
      title: { ...card.title, color: p.title },
      subtitle: { ...card.subtitle, color: p.subtitle },
      extra: { ...card.extra, color: p.subtitle },
      ring: p.ring,
      accent: p.accent,
      font: p.font,
      decor: p.decor,
      ringStyle: p.ringStyle,
      divider: p.divider,
      shadow: p.shadow !== false,
    };
  }

  // vars: { user, username, mention, server, count }. In card text a mention can't ping, so it shows
  // as @name.
  function fill(template, vars, { inImage = false } = {}) {
    return String(template || '').replace(/\{(user|username|mention|server|count)\}/g, (_, key) => {
      if (key === 'mention') return inImage ? `@${vars.user ?? ''}` : vars.mention ?? '';
      if (key === 'count') return vars.count == null ? '?' : Number(vars.count).toLocaleString('en-US');
      return String(vars[key] ?? '');
    });
  }

  // Twemoji draws emoji the way Discord shows them, on the portal too (it has no emoji font of its own).
  const fontFor = (family, weight, size) => `${family === 'Silkscreen' ? 400 : weight} ${size}px "${family}", "Twemoji", "Segoe UI", "Segoe UI Emoji", sans-serif`;

  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  // The characters as people see them, so an emoji made of several parts stays whole.
  const graphemes = (value) => (segmenter ? Array.from(segmenter.segment(value), (s) => s.segment) : Array.from(value));

  // Names from "fancy text" sites use look-alike symbols instead of letters (𝓢𝓹𝓲𝓭𝓮𝓻, ｆａｎｃｙ, Ⓐ, ᴘɪxᴇʟ,
  // 🅿🅸🆇). The card's fonts have no such symbols, so they'd come out as empty boxes; these turn them
  // back into the plain letters. Emoji are left alone (ℹ️ and Ⓜ️ would otherwise become i and M).
  const SMALL_CAPS = { ᴀ: 'a', ʙ: 'b', ᴄ: 'c', ᴅ: 'd', ᴇ: 'e', ꜰ: 'f', ɢ: 'g', ʜ: 'h', ɪ: 'i', ᴊ: 'j', ᴋ: 'k', ʟ: 'l', ᴍ: 'm', ɴ: 'n', ᴏ: 'o', ᴘ: 'p', ꞯ: 'q', ʀ: 'r', ꜱ: 's', ᴛ: 't', ᴜ: 'u', ᴠ: 'v', ᴡ: 'w', ʏ: 'y', ᴢ: 'z' };
  const BOXED_LETTER = /^[\u{1F130}-\u{1F149}\u{1F150}-\u{1F169}\u{1F170}-\u{1F189}]$/u; // 🄰 🅐 🅰 and the rest of A–Z
  const EMOJI = /️|⃣|\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
  const PLAIN_BASE = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}\p{P}\p{S}\p{Zs}]/u;

  function plainLetters(value) {
    return graphemes(String(value ?? ''))
      .map((g) => {
        if (BOXED_LETTER.test(g)) return String.fromCharCode(65 + ((g.codePointAt(0) - 0x1f130) % 32));
        if (EMOJI.test(g)) return g;
        return g.normalize('NFKC').replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘꞯʀꜱᴛᴜᴠᴡʏᴢ]/gu, (ch) => SMALL_CAPS[ch]);
      })
      .join('');
  }

  // Whether a character can be drawn with the card's fonts: it's drawn on a small spare canvas and
  // compared with the empty box that a character no font has (U+0378) comes out as. One that reaches
  // far above or below the line (꧁ ꧂, stacked "zalgo" marks) counts as not drawable too, since it
  // would run into the next line. Answers are remembered for each font.
  const known = new Map();
  const boxes = new Map();
  let spare = null;
  const spareCanvas = () => {
    if (!spare && typeof document !== 'undefined') spare = Object.assign(document.createElement('canvas'), { width: 96, height: 48 });
    return spare;
  };

  function canDraw(g, family, canvas) {
    if (!g.trim()) return true;
    const key = `${family}\n${g}`;
    if (known.has(key)) return known.get(key);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const shape = (s) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillText(s, 4, canvas.height / 2);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const alpha = new Uint8Array(data.length / 4);
      for (let i = 0; i < alpha.length; i += 1) alpha[i] = data[i * 4 + 3];
      return alpha;
    };
    let ok;
    ctx.save();
    try {
      ctx.font = fontFor(family, 600, 32);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      if (!boxes.has(family)) boxes.set(family, shape('͸'));
      const box = boxes.get(family);
      const mine = shape(g);
      const m = ctx.measureText(g);
      ok = mine.some((a) => a > 0) && mine.some((a, i) => a !== box[i]) && !(Math.max(m.actualBoundingBoxAscent || 0, m.actualBoundingBoxDescent || 0) > 32);
    } catch {
      return true; // can't tell here; draw it as it is
    } finally {
      ctx.restore();
    }
    if (known.size > 5000) known.clear();
    known.set(key, ok);
    return ok;
  }

  // A line of card text ready to draw: plain letters, and nothing that would show as an empty box.
  // canvas: a spare canvas for the check (the app makes its own; the portal passes one).
  function cardText(value, family = 'Poppins', canvas = spareCanvas()) {
    const plain = plainLetters(value);
    if (!canvas) return plain;
    const parts = graphemes(plain);
    const kept = parts.map((g) => {
      if (EMOJI.test(g)) return canDraw(g, family, canvas) ? g : '';
      // Letters and their accents are already joined into one character (é, ñ, й) by plainLetters, so
      // marks still left on a Latin, Greek or Cyrillic letter are "zalgo" piles: keep just the letter.
      const piece = PLAIN_BASE.test(g) ? g.replace(/\p{M}+/gu, '') : g;
      if (piece && canDraw(piece, family, canvas)) return piece;
      // A letter the fonts only have without its accent (ệ on the portal) keeps the letter.
      const bare = PLAIN_BASE.test(g) ? piece.normalize('NFD').replace(/\p{M}+/gu, '') : '';
      return bare && bare !== piece && canDraw(bare, family, canvas) ? bare : '';
    });
    // Where something was left out, tidy the gap it leaves.
    return kept.every((g, i) => g === parts[i]) ? plain : kept.join('').replace(/\s{2,}/g, ' ').trim();
  }

  const letterCount = (value) => (String(value).match(/[\p{L}\p{N}]/gu) || []).length;

  // A member's name for the card. When some of its letters can't be drawn (a script the card's fonts
  // don't have, like Cyrillic or Japanese on the portal), their username is used instead, since
  // usernames are only plain letters, digits, _ and .
  function cardName(name, username, family = 'Poppins', canvas = spareCanvas()) {
    const shown = cardText(name, family, canvas);
    if (username && letterCount(shown) < letterCount(plainLetters(name))) return cardText(username, family, canvas);
    return shown;
  }

  // The largest size (down to min) at which the text fits; too long even then, it's cut with "…".
  function fitText(ctx, value, family, weight, size, min, maxWidth) {
    let s = size;
    ctx.font = fontFor(family, weight, s);
    while (s > min && ctx.measureText(value).width > maxWidth) {
      s -= 2;
      ctx.font = fontFor(family, weight, s);
    }
    const parts = graphemes(value);
    let shown = value;
    let n = parts.length;
    while (n > 1 && ctx.measureText(shown).width > maxWidth) {
      n -= 1;
      shown = `${parts.slice(0, n).join('').trimEnd()}…`;
    }
    return shown;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // '#rrggbb' at some opacity.
  function rgba(hex, alpha) {
    const n = parseInt(String(hex).slice(1), 16) || 0;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  // The same "random" numbers every time, so the app's preview matches the card the bot posts.
  function seeded(seed) {
    let s = seed;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A soft round light: colour in the middle fading to nothing.
  function glowAt(ctx, x, y, r, hex, alpha) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(hex, alpha));
    g.addColorStop(1, rgba(hex, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function paintBackground(ctx, c, images) {
    const bg = c.background;
    if (bg.type === 'image' && images.background) {
      const img = images.background;
      const scale = Math.max(WIDTH / img.width, HEIGHT / img.height);
      ctx.drawImage(img, (WIDTH - img.width * scale) / 2, (HEIGHT - img.height * scale) / 2, img.width * scale, img.height * scale);
      if (bg.darken > 0) {
        ctx.fillStyle = `rgba(0, 0, 0, ${bg.darken})`;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
      }
      return;
    }
    if (bg.type === 'gradient') {
      let gradient;
      if (bg.direction === 'radial') gradient = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 0, WIDTH / 2, HEIGHT / 2, WIDTH * 0.62);
      else {
        const end = { diagonal: [WIDTH, HEIGHT], horizontal: [WIDTH, 0], vertical: [0, HEIGHT] }[bg.direction];
        gradient = ctx.createLinearGradient(0, 0, end[0], end[1]);
      }
      gradient.addColorStop(0, bg.from);
      gradient.addColorStop(1, bg.to);
      ctx.fillStyle = gradient;
    } else ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  // A four-pointed sparkle.
  function sparkle(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.quadraticCurveTo(x, y, x + s, y);
    ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y);
    ctx.quadraticCurveTo(x, y, x, y - s);
    ctx.closePath();
    ctx.fill();
  }

  // The decoration over the background. keepClear(x, y) is true where the avatar or text is, so
  // scattered pieces stay out of their way.
  function paintDecor(ctx, c, keepClear) {
    const rand = seeded(7);
    const a = c.accent;
    switch (c.decor) {
      case 'glow':
      case 'glass':
        glowAt(ctx, WIDTH * 0.1, HEIGHT * 0.05, 360, a, 0.5);
        glowAt(ctx, WIDTH * 0.92, HEIGHT * 1.0, 400, c.ring, 0.38);
        glowAt(ctx, WIDTH * 0.7, -60, 260, a, 0.22);
        break;
      case 'shapes':
        ctx.lineWidth = 26;
        ctx.strokeStyle = rgba(a, 0.16);
        ctx.beginPath();
        ctx.arc(WIDTH - 70, -20, 180, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = rgba(a, 0.12);
        ctx.beginPath();
        ctx.arc(40, HEIGHT + 30, 170, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 6;
        ctx.strokeStyle = rgba(a, 0.28);
        ctx.beginPath();
        ctx.arc(WIDTH - 120, HEIGHT - 70, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = rgba(a, 0.3);
        for (const [x, y, r] of [[90, 70, 9], [WIDTH - 260, 52, 6], [150, HEIGHT - 150, 5], [WIDTH - 48, HEIGHT / 2, 7]]) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case 'sparkles':
        for (let i = 0; i < 46; i++) {
          const x = rand() * WIDTH;
          const y = rand() * HEIGHT;
          const big = rand() < 0.3;
          const s = big ? 9 + rand() * 9 : 2 + rand() * 4;
          if (keepClear(x, y)) continue;
          ctx.fillStyle = rgba(rand() < 0.5 ? '#ffffff' : a, 0.45 + rand() * 0.5);
          if (big) sparkle(ctx, x, y, s);
          else {
            ctx.beginPath();
            ctx.arc(x, y, s / 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      case 'confetti': {
        const colors = [a, c.ring, '#ffd166', '#06d6a0', '#ef476f', '#4cc9f0', '#ffffff'];
        for (let i = 0; i < 110; i++) {
          const x = rand() * WIDTH;
          const y = rand() * HEIGHT;
          const w = 7 + rand() * 9;
          const h = 4 + rand() * 4;
          const turn = rand() * Math.PI;
          const fill = colors[Math.floor(rand() * colors.length)];
          const round = rand() < 0.25;
          if (keepClear(x, y)) continue;
          ctx.fillStyle = rgba(fill, 0.9);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(turn);
          if (round) {
            ctx.beginPath();
            ctx.arc(0, 0, h / 1.4, 0, Math.PI * 2);
            ctx.fill();
          } else ctx.fillRect(-w / 2, -h / 2, w, h);
          ctx.restore();
        }
        break;
      }
      case 'waves':
        for (let i = 0; i < 3; i++) {
          const base = HEIGHT - 92 + i * 30;
          const amp = 16 - i * 3;
          const len = WIDTH / (1.1 + i * 0.45);
          ctx.beginPath();
          ctx.moveTo(0, HEIGHT);
          for (let x = 0; x <= WIDTH; x += 8) ctx.lineTo(x, base + Math.sin((x / len) * Math.PI * 2 + i * 1.9) * amp);
          ctx.lineTo(WIDTH, HEIGHT);
          ctx.closePath();
          ctx.fillStyle = rgba(a, 0.14 + i * 0.07);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(0, 0);
        for (let x = 0; x <= WIDTH; x += 8) ctx.lineTo(x, 34 + Math.sin((x / WIDTH) * Math.PI * 3 + 0.6) * 12);
        ctx.lineTo(WIDTH, 0);
        ctx.closePath();
        ctx.fillStyle = rgba(a, 0.1);
        ctx.fill();
        break;
      case 'grid': {
        // A glowing horizon and a floor of lines running off into the distance.
        const horizon = HEIGHT * (c.layout === 'center' ? 0.58 : 0.76); // below the text when it's beside the avatar
        const band = ctx.createLinearGradient(0, horizon - 90, 0, horizon + 6);
        band.addColorStop(0, rgba(a, 0));
        band.addColorStop(1, rgba(a, 0.32));
        ctx.fillStyle = band;
        ctx.fillRect(0, horizon - 90, WIDTH, 96);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, horizon, WIDTH, HEIGHT - horizon);
        ctx.clip();
        const floor = ctx.createLinearGradient(0, horizon, 0, HEIGHT);
        floor.addColorStop(0, rgba(a, 0.7));
        floor.addColorStop(1, rgba(a, 0.22));
        ctx.strokeStyle = floor;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = -16; i <= 16; i++) {
          ctx.moveTo(WIDTH / 2 + i * 22, horizon);
          ctx.lineTo(WIDTH / 2 + i * 170, HEIGHT);
        }
        for (let j = 1; j <= 9; j++) {
          const y = horizon + (HEIGHT - horizon) * (j / 9) ** 2;
          ctx.moveTo(0, y);
          ctx.lineTo(WIDTH, y);
        }
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = rgba(a, 0.9);
        ctx.fillRect(0, horizon - 1, WIDTH, 2);
        break;
      }
      default:
        break;
    }
  }

  // Draws a card. The canvas can be any size with the card's shape (the bot's is WIDTH × HEIGHT
  // times SCALE); the drawing is scaled to fill it. images: { avatar, background } (loaded images or
  // null); vars fill the {placeholders}. spare: a small canvas for checking which characters can be
  // drawn (made automatically in the app).
  function draw(ctx, card, vars, images = {}, { spare: spareGiven, scale } = {}) {
    const c = normalizeCard(card);
    const k = scale || (ctx.canvas?.width > 0 ? ctx.canvas.width / WIDTH : 1);
    ctx.save();
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    roundRect(ctx, 0, 0, WIDTH, HEIGHT, 28);
    ctx.clip();
    // Shadow sizes are in canvas pixels, not scaled with the drawing.
    const shadow = (on, blur = 14, y = 3, tint = 'rgba(0, 0, 0, 0.45)') => {
      const yes = on && c.shadow;
      ctx.shadowColor = yes ? tint : 'transparent';
      ctx.shadowBlur = yes ? blur * k : 0;
      ctx.shadowOffsetY = yes ? y * k : 0;
    };

    // Where things go.
    const spare = spareGiven || spareCanvas();
    const shownVars = { ...vars, user: cardName(vars?.user ?? '', vars?.username, c.font, spare), server: cardText(vars?.server ?? '', c.font, spare) };
    const lines = LINES.map((key) => ({ key, ...c[key], value: cardText(fill(c[key].text, shownVars, { inImage: true }), c.font, spare) })).filter((l) => l.key !== 'extra' || l.value.trim());
    const three = lines.length === 3;
    const bar = c.divider;
    let avatar;
    let area;
    if (c.layout === 'center') {
      // A third line moves the avatar up a little to make room.
      avatar = { x: WIDTH / 2, y: three ? 124 : 146, r: three ? 82 : 94 };
      const ys = three ? (bar ? [258, 340, 390] : [272, 334, 388]) : bar ? [300, 392] : [318, 378];
      area = { x: WIDTH / 2, width: WIDTH - 120, align: 'center', ys, barY: three ? 302 : 350 };
    } else {
      const right = c.layout === 'right';
      avatar = { x: right ? WIDTH - 210 : 210, y: HEIGHT / 2, r: 124 };
      const m = HEIGHT / 2;
      const ys = three ? (bar ? [m - 84, m + 8, m + 60] : [m - 60, m + 2, m + 56]) : bar ? [m - 40, m + 52] : [m - 14, m + 48];
      area = { x: right ? 56 : 380, width: WIDTH - 380 - 56, align: 'left', ys, barY: three ? m - 36 : m + 10 };
    }
    const textTop = area.ys[0] - 46;
    const textBottom = area.ys[area.ys.length - 1] + 30;
    const textLeft = area.align === 'center' ? 90 : area.x - 20;
    const textRight = area.align === 'center' ? WIDTH - 90 : area.x + area.width + 20;
    const keepClear = (x, y) => Math.hypot(x - avatar.x, y - avatar.y) < avatar.r + 34 || (x > textLeft && x < textRight && y > textTop && y < textBottom);

    // The background, its decoration, and darker edges for depth.
    paintBackground(ctx, c, images);
    paintDecor(ctx, c, keepClear);
    if (c.shadow) {
      const v = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.45, WIDTH / 2, HEIGHT / 2, WIDTH * 0.68);
      v.addColorStop(0, 'rgba(0, 0, 0, 0)');
      v.addColorStop(1, 'rgba(0, 0, 0, 0.26)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    // Glass: a frosted panel behind the text.
    if (c.decor === 'glass') {
      const x = area.align === 'center' ? 64 : area.x - 34;
      const w = area.align === 'center' ? WIDTH - 128 : area.width + 34 + 24;
      shadow(true, 30, 8, 'rgba(0, 0, 0, 0.22)');
      roundRect(ctx, x, textTop - 6, w, textBottom - textTop + 18, 24);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      shadow(false);
      const shine = ctx.createLinearGradient(0, textTop - 6, 0, textBottom + 12);
      shine.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = shine;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.stroke();
    }

    // The avatar in its frame.
    const { x: ax, y: ay, r } = avatar;
    if (c.ringStyle === 'glow') glowAt(ctx, ax, ay, r + 70, c.ring, 0.6);
    shadow(true, 26, 8, 'rgba(0, 0, 0, 0.35)');
    ctx.beginPath();
    if (c.ringStyle === 'none') {
      ctx.arc(ax, ay, r, 0, Math.PI * 2);
      ctx.fillStyle = '#000000';
    } else {
      ctx.arc(ax, ay, r + 9, 0, Math.PI * 2);
      if (c.ringStyle === 'gradient') {
        const g = ctx.createLinearGradient(ax - r, ay - r, ax + r, ay + r);
        g.addColorStop(0, c.ring);
        g.addColorStop(1, c.accent);
        ctx.fillStyle = g;
      } else ctx.fillStyle = c.ring;
    }
    ctx.fill();
    shadow(false);
    if (c.ringStyle !== 'none') {
      // A thin dark line between the ring and the picture, for a crisp edge.
      ctx.beginPath();
      ctx.arc(ax, ay, r + 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fill();
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, r, 0, Math.PI * 2);
    ctx.clip();
    if (images.avatar) ctx.drawImage(images.avatar, ax - r, ay - r, r * 2, r * 2);
    else {
      ctx.fillStyle = '#5865f2';
      ctx.fillRect(ax - r, ay - r, r * 2, r * 2);
    }
    ctx.restore();

    // A short line under the big text.
    if (bar && lines.length > 1) {
      const w = 64;
      shadow(true, 8, 2, 'rgba(0, 0, 0, 0.3)');
      roundRect(ctx, area.align === 'center' ? WIDTH / 2 - w / 2 : area.x + 2, area.barY - 3, w, 6, 3);
      ctx.fillStyle = c.accent;
      ctx.fill();
      shadow(false);
    }

    // The text: each line at its own size, shrunk (then cut) to fit the width.
    ctx.textAlign = area.align;
    ctx.textBaseline = 'middle';
    shadow(true, 16, 3);
    lines.forEach((l, i) => {
      const style = LINE_STYLE[l.key];
      const start = Math.round((c.font === 'Silkscreen' ? style.pixelSize : style.size) * l.size);
      ctx.fillStyle = l.color;
      ctx.fillText(fitText(ctx, l.value, c.font, style.weight, start, Math.min(style.min, start), area.width), area.x, area.ys[i]);
    });
    shadow(false);
    ctx.restore();
  }

  return { WIDTH, HEIGHT, SCALE, KINDS, LAYOUTS, DECORS, RINGS, FONTS, PRESETS, DEFAULTS, PLACEHOLDERS, LIMITS, SIZE_RANGE, normalizeCard, normalizeKind, applyPreset, fill, plainLetters, cardText, cardName, draw };
});
