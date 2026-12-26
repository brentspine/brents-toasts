# Theming

`color` sets the accent bar/indicator, same as always. For the rest of a
toast's look (card background, text, the details block, action button
text), there's `theme`, settable library-wide (`configure({ theme })`),
per-toast (`showToast(msg, { theme })`), or entirely in plain CSS with no
API involvement at all:

```ts live
// Library-wide default
toasts.configure({
  theme: { background: '#1e1e2e', text: '#cdd6f4', actionColor: '#89b4fa' },
});

// Per-toast: merges key-by-key over the configured default, so you only
// need to give the field(s) you want to change
toasts.showToast('Heads up.', {
  theme: { background: '#2a2a3d' },
});
```

## Gradients

`color` (and `theme.background`, for the `filled-background` modifier - see
[Layouts](layouts.md)) accepts any CSS `background` value, including a
gradient. `ToastColor.gradient()`/`radialGradient()`/`conicGradient()` build
the CSS string for you from two or more colors - a hand-written gradient
string works identically, these are purely a discoverability convenience:

```ts live
toasts.showToast('Upgraded!', {
  color: ToastColor.gradient('#28a6f5', '#4bb543'),
});
```

`gradient()`/`conicGradient()` take an optional trailing number as the angle
in degrees, instead of a color stop (`gradient()` defaults to `135`;
`conicGradient()` defaults to CSS's own `0deg`). `radialGradient()` takes no
angle, since radial gradients have none:

```ts
ToastColor.gradient('#28a6f5', '#4bb543', 90);
// -> 'linear-gradient(90deg, #28a6f5, #4bb543)'

ToastColor.radialGradient('#28a6f5', '#4bb543');
// -> 'radial-gradient(#28a6f5, #4bb543)'

ToastColor.conicGradient('#28a6f5', '#4bb543', 45);
// -> 'conic-gradient(from 45deg, #28a6f5, #4bb543)'
```

## Fields

| Field | CSS var | Default |
|---|---|---|
| `background` | `--brents-toasts-background` | `#333` |
| `text` | `--brents-toasts-text` | `#fff` |
| `detailsBackground` | `--brents-toasts-details-background` | `rgba(0, 0, 0, 0.15)` |
| `actionColor` | `--brents-toasts-action-color` | defaults to `text` |
| `closeIcon` | `--brents-toasts-close-icon` | auto-computed for contrast (see below) |

Two more `--brents-toasts-*` properties are read by the bundled sheet but aren't `theme` fields:
`--brents-toasts-color` (set inline on `.brents-toasts-toast`/`.brents-toasts-toast-close` from the toast's `color`, painting
the accent bar) and `--brents-toasts-font-size` (default `14px`, defined on `.brents-toasts-snackbar`).

Every field except `closeIcon` mirrors a `--brents-toasts-*` custom property on
`.brents-toasts-toast`, so a plain stylesheet rule works just as well if you'd rather
not touch the JS API at all:

```css
.brents-toasts-toast {
  --brents-toasts-background: #1e1e2e;
  --brents-toasts-text: #cdd6f4;
}
```

A key left unset in `theme` is actively cleared (not just skipped), so a
later `updateToast` that drops a previously-set field falls back to plain
CSS: the stylesheet default, or your own `.brents-toasts-toast { --brents-toasts-background: ...
}` rule, rather than leaving a stale inline value behind.

## Automatic close-icon contrast

`closeIcon` is the one exception: its color is always picked for you, dark
(`#333`) or light (`#fff`), based on a perceived-brightness (luma) check
against the toast's own `color`, so a light accent (e.g. `#fff`) never
renders an invisible white-on-white close icon. The threshold is tuned so
every bundled `ToastColor` (info/success/warning/error, all in the ~120-171
luma range) keeps the light icon, while true light colors (white, pastels)
correctly flip to the dark one. Set `theme.closeIcon` to override the
automatic pick with a specific color instead:

```ts live
toasts.showToast('Heads up.', {
  color: '#fff',
  theme: { closeIcon: '#000' }, // skip the automatic contrast pick
});
```

Builder equivalent: `.withTheme(theme)`.

For structural changes rather than color - close button position/visibility,
and other non-color layout differences - see [Layouts](layouts.md)'s
`layout` option instead. `layout` is independent of `titleMode` (whether
`title` is a stacked block or an inline lead-in, see [Getting
started](getting-started.md#title-mode)); combine the two freely.
