# ToastBuilder reference

`ToastBuilder` is a fluent wrapper that accumulates the exact same
`ToastOptions` object `showToast()` accepts, then calls `showToast` with it
on `.show()`; it never has behavior independent of the options-object form.

```ts
new ToastBuilder('Saved!', toastsInstance?) // message defaults to '', instance defaults to the shared `toasts` singleton
  .withTitle('Done')
  .asSuccess()
  .show();
```

Pass a second constructor argument to target a [page-scoped `Toasts`
instance](config.md) instead of the shared singleton.

Every method returns `this` (chainable) except `.show()`, which returns the
toast's id, same as `showToast()`.

| Method | Mirrors | Notes |
|---|---|---|
| `withTitle(title, mode?)` | `ToastOptions.title`/`titleMode` | `mode` is optional; omitted leaves the configured `titleMode` default in place |
| `withTitleMode(mode)` | `ToastOptions.titleMode` | Standalone alternative to `withTitle()`'s second argument. No effect when `title` is unset |
| `withSeverity(severity)` | `ToastOptions.severity` | Drives `role`/`aria-live`; also picks the default `color` unless `withColor()` also sets one - see [Config](config.md) |
| `withColor(color)` | `ToastOptions.color` | Purely presentational - has no effect on `role`/`aria-live` |
| `asInfo()` / `asSuccess()` / `asWarning()` / `asError()` | `ToastOptions.severity` | Shorthand for `withSeverity(ToastSeverity.INFO / SUCCESS / WARNING / ERROR)` |
| `withDuration(durationMs)` | `ToastOptions.duration` | |
| `withClosable(closable = true)` | `ToastOptions.closable` | Called with no argument, enables closability |
| `withDismissOnClick(dismissOnClick = true)` | `ToastOptions.dismissOnClick` | Called with no argument, disables click-anywhere dismissal (close icon/Enter/Space/Escape still work) |
| `withAllowHtml(allowHtml = true)` | `ToastOptions.allowHtml` | Called with no argument, enables HTML rendering |
| `withAllowLineBreaks(allowLineBreaks = true)` | `ToastOptions.allowLineBreaks` | Called with no argument, enables it |
| `withPosition(position)` | `ToastOptions.position` | |
| `withAnimation(animation)` | `ToastOptions.animation` | See [Animations](animations.md) |
| `withOnClose(onClose)` | `ToastOptions.onClose` | |
| `withPauseOnHover(pauseOnHover = true)` | `ToastOptions.pauseOnHover` | Called with no argument, enables it; also governs focus-to-pause |
| `withPauseOnPageHidden(pauseOnPageHidden = true)` | `ToastOptions.pauseOnPageHidden` | Called with no argument, enables it; pauses while the page is hidden |
| `withProgress(progress = true)` | `ToastOptions.progress` | See [Progress bar](progress.md) |
| `withId(id)` | `ToastOptions.id` | Custom id instead of an auto-generated one; must be unique among elements currently on the page. See [Removing toasts](lifecycle.md#choosing-a-toasts-id) |
| `withData(data)` | `ToastOptions.data` | See [Per-toast data](data.md) |
| `withSource(source)` | `ToastOptions.source` | Grouping label - dismiss every toast sharing it via `clearBySource(source)`. See [Removing toasts](lifecycle.md#clearing-toasts-by-source) |
| `withTheme(theme)` | `ToastOptions.theme` | Merges key-by-key over the configured default at `.show()` time |
| `withTransition(transition = ToastTransition.FADE)` | `ToastOptions.transition` | No-op via `.show()`: nothing to transition from on first render. Only takes effect if the built options later reach `updateToast`/`promise()` some other way |
| `andRemoveOtherToasts()` | `ToastOptions.removeOtherToasts` | Sets it to `true` |
| `andReverseOrder()` | `ToastOptions.reverseOrder` | Sets it to `true` |
| `withButton(label, onClick?, className?)` | `ToastOptions.buttons` | Appends one button; repeatable, call once per button |
| `withDetails(details, detailsLabel?, detailsHideLabel?)` | `ToastOptions.details`/`detailsLabel`/`detailsHideLabel` | See [Details](details.md) |
| `withCloseButton(label?, className?)` | `Toasts.closeButton()` | Appends a ready-made dismiss button |
| `withConfirmButton(label, onConfirm, options?)` | `Toasts.confirmButton()` | Appends a ready-made confirm-before-action button; see [Buttons](buttons.md) for the full `options` shape |
| `withStepButton(steps, className?)` | `Toasts.stepButton()` | Appends a general-purpose multi-step button |
| `withDetailsCopyButton(text, label?, copiedLabel?, className?)` | `Toasts.detailsCopyButton()` | Appends a ready-made "Copy" button that copies `text` to the clipboard and flashes the copied label for 2s; see [Buttons](buttons.md) |
| `show()` | `Toasts.showToast()` | Terminal call: returns the toast's id |

`withButton`/`withCloseButton`/`withConfirmButton`/`withStepButton`/`withDetailsCopyButton` all
append to the same underlying `buttons` array, so they can be freely mixed
in one chain and called multiple times.
