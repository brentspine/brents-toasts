# Upgrading

What to change in your own code when a release breaks something. Every breaking release
is flagged with a "⚠️ Breaking release" notice at the top of its
[changelog](../changelogs/) entry and GitHub Release, linking here.

## From 2.6 to 2.7

The JavaScript API is unchanged: every `showToast()`/`ToastBuilder`/`configure()` call that
worked in 2.6 works the same in 2.7. What changed is the DOM and CSS surface the library
renders into the page. Everything is now prefixed with `brents-toasts`, so it can't collide
with a host page's own markup or CSS (see
[Running on pages you don't own](config.md#running-on-pages-you-dont-own)).

You only need to change anything if your own CSS, tests or scripts target the library's
rendered DOM: custom styling, `injectStyles: false` design systems, custom
layouts/modifiers, or end-to-end tests that select toasts by class.

### Class names

Every `bt-` class is now `brents-toasts-`. A find-and-replace of `.bt-` with
`.brents-toasts-` in your stylesheets covers all of them:

| 2.6 and earlier | 2.7 |
|---|---|
| `.bt-toasts-root` | `.brents-toasts-root` |
| `.bt-snackbar` | `.brents-toasts-snackbar` |
| `.bt-toast-container` | `.brents-toasts-toast-container` |
| `.bt-toast` | `.brents-toasts-toast` |
| `.bt-toast-row` | `.brents-toasts-toast-row` |
| `.bt-toast-content`, `.bt-toast-title`, `.bt-toast-message` | `.brents-toasts-toast-content`, `.brents-toasts-toast-title`, `.brents-toasts-toast-message` |
| `.bt-toast-icon`, `.bt-toast-icon-spin` | `.brents-toasts-toast-icon`, `.brents-toasts-toast-icon-spin` |
| `.bt-toast-close` | `.brents-toasts-toast-close` |
| `.bt-toast-actions`, `.bt-toast-action` | `.brents-toasts-toast-actions`, `.brents-toasts-toast-action` |
| `.bt-toast-details`, `.bt-toast-detail-*` | `.brents-toasts-toast-details`, `.brents-toasts-toast-detail-*` |
| `.bt-toast-progress`, `.bt-toast-progress-fill` | `.brents-toasts-toast-progress`, `.brents-toasts-toast-progress-fill` |
| `.bt-closable`, `.bt-click-dismiss-disabled`, `.bt-open`, `.bt-hiding` | `.brents-toasts-closable`, `.brents-toasts-click-dismiss-disabled`, `.brents-toasts-open`, `.brents-toasts-hiding` |

### CSS custom properties

| 2.6 and earlier | 2.7 |
|---|---|
| `--bt-background` | `--brents-toasts-background` |
| `--bt-text` | `--brents-toasts-text` |
| `--bt-details-background` | `--brents-toasts-details-background` |
| `--bt-action-color` | `--brents-toasts-action-color` |
| `--bt-close-icon` | `--brents-toasts-close-icon` |
| `--bt-z-index` | `--brents-toasts-z-index` |
| `--data-background` (the toast's `color`) | `--brents-toasts-color` |
| `--font-size` | `--brents-toasts-font-size` |

Values set through the JS API (`theme`, `color`, `zIndex`) need no change; only hand-written
CSS that sets or reads these properties does. See [Theming](theming.md) for what each one does.

### Data attributes

Custom [layouts and modifiers](layouts.md) are matched by attribute selectors, which were
renamed too:

| 2.6 and earlier | 2.7 |
|---|---|
| `[data-bt-layout="name"]` | `[data-brents-toasts-layout="name"]` |
| `[data-bt-modifiers~="name"]` | `[data-brents-toasts-modifiers~="name"]` |

`registerToastLayout()`/`registerToastModifier()` themselves are unchanged.

### Injected `<style>` tags and ids

- The injected stylesheets are no longer `<style id="toasts-styles">` and
  `<style id="toasts-layout-styles">`. They are now marked with
  `data-brents-toasts-styles="styles"`/`"layout"` plus `data-brents-toasts-version`, and
  deduplicated per library version. If you used to detect or remove them by id, select
  `style[data-brents-toasts-styles]` instead.
- The library no longer reuses or creates an element with `id="snackbar"`. Snackbars are
  found again through in-memory references, so pre-placing a `#snackbar` element in your
  page no longer has any effect, and nothing should look one up.
- Generated toast ids (the return value of `showToast()` when you don't pass your own `id`)
  are now `brents-toasts-toast-<n>-<random>` instead of `toast-<n>-<random>`. Code that only
  stores and passes the id back is unaffected; code that parses it or matches the `toast-`
  prefix needs updating. Ids you pass yourself are used exactly as given, as before.

### Other changes in 2.7

- The bundled CSS now ships minified inside the JS bundle, and every build ships with a
  source map (`dist/*.js.map`). No action needed.
