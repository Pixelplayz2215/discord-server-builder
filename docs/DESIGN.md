# Discord Server Builder v2 — design guide

v2 is a new app on the same engine. The look is **Studio** (calm graphite, one accent, Inter) with
parts of **Bento** (bold Space Grotesk headings and numbers, a colour per Community feature, tiles).
Everything here is built from `src/renderer/css/base.css` (tokens and components) and
`src/renderer/css/shell.css` (the frame). Pages add their own rules in `src/renderer/css/pages/`.

## Principles

1. **Server-first.** You pick a server once (the switcher at the top of the sidebar, or Ctrl+K) and
   every page is about that server: `App.current` is `{ botId, guildId, name, guild }`. Community
   pages show the current server's settings and set new things up in it, never a list of every
   server. `Community.scope()` gives the server (or null), `Community.inScope(item)` tests an item
   with `botId` and `guildId`, `Community.pickServer(page)` is the page to show without one.
2. **Calm surfaces, loud data.** Panels are flat (`--surface`, a 1px `--border`), no glows, no
   gradients, no pixel fonts by default. The numbers and states are what stand out: big
   `var(--font-display)` numbers, coloured status, feature colours.
3. **One primary action per view.** `btn primary` is the main thing to do; everything else is a
   plain `btn` or `btn ghost`. Destructive actions are `btn danger` (outlined) and confirm first.
4. **Say what it does, in plain words.** Labels and hints say what happens, for whom, and when.
   Empty states explain the feature and offer the one button that starts it.
5. **Less chrome, more content.** No eyebrow + gradient title + paragraph on every card. Cards have
   a short `h3`, maybe a muted line, then the content. Put rarely used options behind a disclosure.
6. **Every screen works from 900px wide** (the window can be narrow); grids drop columns, long
   names end with "…", nothing scrolls sideways.

## Tokens (css/base.css)

- Surfaces: `--bg` (page), `--surface` (cards, sidebar, dialogs), `--surface-2/3` (raised, hover),
  `--bg-2` (inputs, wells). Lines: `--border`, `--border-strong`, `--border-hover`. Hover: `--hover`.
- Text: `--text`, `--muted` (secondary), `--subtle` (hints, labels).
- Colour: `--accent` (primary), `--accent-2` (alert/danger), `--accent-mid` (info/highlight),
  `--green`, `--gold`, `--pink`, `--blue`, each with `-soft` (tinted background) and `--accent-line`
  / `--accent-2-line` / `--mid-line` (tinted border). `--selection` is the selected-item background,
  `--hero` / `--on-hero` the dashboard hero tile.
- Features: `--f-welcome`, `--f-autoroles`, `--f-levels`, `--f-reactionroles`, `--f-tickets`,
  `--f-announce`, `--f-giveaways`, `--f-polls`, `--f-stats`, `--f-social`. Every Community page is
  wrapped in `.community-page` with `--feature` set to its colour: use `var(--feature)` for its
  accents (icon tiles, active states, highlights), not `--accent`.
- Type: `--font-body` (Inter), `--font-display` (Space Grotesk: h1, h2, big numbers; class `num` for
  tabular display numbers). Sizes are rem-based (`calc(13.5rem / 14)` = 13.5px at the default).
- Shape: `--radius` (cards), `--radius-lg` (dialogs, hero), `--radius-sm` (buttons, inputs, wells),
  `--radius-xs` (small controls). They follow the user's roundness setting, so never hard-code radii.
- Light themes (Paper, Daylight, Sakura) exist: use tokens, never fixed light or dark colours, except
  inside Discord previews (`.rr-preview`), which always look like Discord's dark theme.

## Components (css/base.css)

`btn` (`primary`, `ghost`, `danger`, `danger solid`, `discord`, `sm`, `lg`), `icon-btn`, `input`,
`select`, `textarea`, `field` + `label` + `hint`, `input-wrap` (icon inside an input), `switch`
(via `switchEl()`), `check`, `seg` + `seg-btn` (segmented control), `card` (+ `flush`, `card-head`),
`stat` + `stat-value` + `stat-label`, `callout` (`warn`, `ok`), `badge` (`ok`, `coral`, `peri`,
`gold`, `blue`), `chip` (+ `toggle`, `on`), `chip-picker`, `avatar`, `guild-icon`, `empty`,
`skeleton`, `loading-block`, `progress` (+ `indeterminate`), `kv`, `list` + `list-row` + `list-head`,
`kbd`, the page layout `settings` > `settings-inner` > `settings-head` (+ `page-icon`), and the shared
editor pieces: `rr-editor` (form left, preview right), `ticket-section` (a group of settings in a
well), `ticket-line` (label: value lines), `rr-preview` and the `rr-*` / `md-*` Discord preview
classes, `emoji-*`.

Helpers in `js/core.js`: `h(tag, props, ...children)`, `icon(name)`, `api()`, `rest()`, `toast()`,
`toastError()`, `openModal({ title, body, actions, wide })`, `confirmDialog()`, `field()`,
`switchEl()`, `selectEl()`, `searchBox()`, `withBusy()`, `userAvatar()`, `guildIcon()`,
`displayName()`, `fmtNum()`, `fmtDate()`, `fmtRelative()`, `roleColor()`. Icons are SVG paths in
`ICON_PATHS` (js/core.js); a page that needs a new one adds it in its own file
(`ICON_PATHS.name = '<path …/>'`).

## Page anatomy

```
.settings (scrolls)
  .settings-inner (max 1180px, padded)
    Community.header(page, description, ...actions)   // coloured icon tile, server name, title
    [a summary row: stat tiles or a status card]
    [the content: cards, lists, editors]
```

Server pages (members, safety, channels, roles & info, build, logs) are drawn inside `#bot-main`
by `ServerPage`, under a v2 page header; the sidebar (`SERVER_NAV` in js/app.js) is their tab bar.

## What changed from v1 (don't bring these back)

- No icon rail, no per-feature menu, no per-bot server column: one sidebar.
- No background glows, gradient text, pixel-font eyebrows or neon shadows (pixel labels are an
  opt-in setting).
- No pill-shaped primary buttons in coral: the primary is the theme's accent, slightly rounded.
- No "eyebrow + giant title + paragraph" on every card; one header per page.
- Lists of every server on a feature page are gone: one server at a time.
