# Theme and tokens

The look lives in `src/app/theme.css`, not in component props. Import it after
`@admigo/ui/styles.css`. `admigo init` and `admigo theme` write a managed
`admigo-theme` layer from a preset (Harbor, Linen, Graphite, Field, Plum); your own
rules below that layer are kept when the theme is rewritten.

```css
@layer admigo, admigo-theme;
@import "@admigo/ui/fonts/inter.css";

@layer admigo-theme {
  :root {
    --admigo-accent: oklch(0.52 0.21 292);
    --admigo-font-sans: "Inter Variable", ui-sans-serif, system-ui, sans-serif;
  }
}
```

## Match the project's site first

An admin should look like the product it belongs to. Run `admigo theme --from
<path|url>` with the site's folder, its CSS entry file or its public URL (MCP:
`plan` with `look: { from }`). It takes the brand accent, brand-tinted neutrals,
the font, radius, logo and an accent-tinted current navigation item, fixes contrast in both schemes and records the source
in `--admigo-theme-source`. It follows the site's CSS `@import`s into relative
files and installed packages, so colors kept in a workspace package
(`@import "@acme/ui/theme.css"`) are found once the repo is installed. Good:
`admigo theme --from ../frontend`. Bad: keeping
the default preset on an admin for a site with its own brand. Use a preset only
when the project has no site or the user asks for one; `admigo doctor` shows the
active source.

## Rules

**Change color through `--admigo-*` tokens, never raw hex in components.**
Tokens derive hover, pressed, selection, focus ring, chart series and dark-mode
values from one source, so a raw hex breaks the whole chain and the dark theme.
Good: `color: var(--admigo-accent);`. Bad: `color: #5b21b6;` in a `.tsx` or a
custom stylesheet. `admigo doctor` flags raw hex outside the theme file.

**Keep surfaces near-neutral; let the accent be the only loud color.**
A tinted canvas or panel reads as mud, especially in dark mode, and fights the
status and chart hues. Set the gray tint with `--admigo-neutral-hue` and
`--admigo-neutral-chroma` (a multiplier from 0 to 2; 0 is pure gray). Good: a cool near-neutral canvas
with one restrained accent. Bad: a brown canvas with a terracotta accent and
saturated rainbow status colors.

**Use one accent, sparingly.**
The accent marks primary actions, selection and focus. Repeating it on every
surface removes its meaning. Good: accent on the primary button and active state
only. Bad: accent fills on cards, tiles, avatars and the sidebar at once.

**Keep text, focus ring, icons and chart marks readable in light and dark.**
Contrast is checked in both schemes. `admigo theme` and `admigo doctor` report
failures with a suggested value; apply it. Good: body text at 4.5:1 or better on
its surface in both schemes. Bad: light-gray text on a white card that passes in
light mode and disappears in dark.

**Derive radius and spacing from the token scale, not new numbers.**
`--admigo-radius` drives the radius steps; the type and spacing scales are fixed.
One-off values produce the oversized corners and bloated controls the design
avoids. Good: `border-radius: var(--admigo-radius-md);`. Bad:
`border-radius: 24px;` on a card, or `padding: 40px;` inside a tile.

**Pick fonts from the bundled set and import them explicitly.**
Golos Text and JetBrains Mono are bundled; Inter, Geist, IBM Plex Sans, Manrope,
Onest, Geist Mono and IBM Plex Mono load from `@admigo/ui/fonts/<name>.css` only
when imported. Good: `@import "@admigo/ui/fonts/inter.css";` then set
`--admigo-font-sans`. Bad: naming a font in the stack without importing it.

**Choose a surface and sidebar treatment as a whole, not per component.**
`--admigo-surface-inset`, `--admigo-surface-border` and `--admigo-surface-shadow`
select flat hairlines, a bordered panel or an elevated panel;
`--admigo-sidebar-tint` and `--admigo-sidebar-invert` select the navigation
surface, and `--admigo-nav-accent` (`admigo theme --nav-active accent`) marks the
current navigation item with a soft accent fill and accent text instead of the
neutral fill; `--from` turns it on when the site marks its own active link that way. Good: one consistent treatment across the app. Bad: mixing bordered and
elevated panels on the same screen.

**Let panels draw their own edges and dividers.**
Panels clip their content to the rounded corner and draw hairlines that stop at
the inner edge. Extra borders, outlines or shadows on your own wrappers produce
doubled lines and dividers that run into the corner. Good: content placed inside
`Main` with no extra border. Bad: a `border border-gray-200 rounded-xl` wrapper
around a view or a dashboard row.

**Offer a scheme switch only when both schemes are meant to be used.**
By default the header has a light, dark and system switch. `colorScheme` on
`AdmigoApp` pins `"light"`, `"dark"` or `"system"`; a pinned app hides the
switch and the ⌘K theme action and ignores a stored choice. Good: `admigo theme
--scheme dark` for a control room screen. Bad: removing `ThemeSwitch` from the
header while the ⌘K action can still flip the scheme.

Keep `<meta name="color-scheme">` in `index.html` in step with the scheme:
`"light dark"` for a switch or the system scheme, `"light"` or `"dark"` for a
pinned one. The browser paints the page before the app loads, so a missing tag
flashes a white page on a dark system; `admigo theme` writes it and
`admigo doctor` reports a page without it.

## Verify

Run `admigo doctor` after any theme edit; it resolves the file in light and dark
and prints contrast failures with suggested values. Run `admigo check ui`
to catch loud fills, oversized controls and clipped borders on the running app.
