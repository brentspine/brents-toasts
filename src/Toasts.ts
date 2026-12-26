/*
  Brents-Toasts ("Snackbar System v2")
  Under Apache License 2.0
  Brentspine 2026
  https://github.com/brentspine/brents-toasts
*/

import { ToastColor, ToastSeverity, detectSeverityFromColor, DEFAULT_SEVERITY_DETECTION_THRESHOLD, type ToastColorPalette, type ToastSeverityValue } from './ToastColor';
import { ToastPosition, IMPLEMENTED_POSITIONS, POSITION_EDGE, collapsedPosition, DEFAULT_RESPONSIVE_BREAKPOINT, type ToastPositionValue } from './ToastPosition';
import { ToastAnimation, getToastAnimation, systemPrefersReducedMotion, type ToastAnimationValue, type ToastAnimationDefinition } from './ToastAnimation';
import { ToastLayout, isKnownLayout, getLayoutModifiers, type ToastLayoutValue } from './ToastLayout';
import { isKnownModifier, type ToastModifierValue } from './ToastModifier';
import { ToastTransition, getToastTransition, type ToastTransitionValue, type ToastTransitionDefinition } from './ToastTransition';
import { createStepButton, isStepButtonActive, type ToastButton, type ToastButtonStep } from './ToastButton';
import { ToastLocales, matchToastLocale, detectBrowserLocales, type ToastTranslations } from './ToastLocale';
import type { ToastTheme } from './ToastTheme';
import { ToastIcon, getIconSource, type ToastIconValue, type ToastIconSource } from './ToastIcon';
import { applyColor, applyContent, applyIcon, applyProgress, renderActions, setProgressAriaValue, type ResolvedProgress } from './ToastRender';
import { TOAST_EDGE_OFFSET, TOAST_GAP, recalculatePositions, stackExistingAway, totalStackedExtent, edgeFor } from './ToastStacking';
import toastsCss from './toasts.css';
import toastsLayoutCss from './toasts-layout.css';
import VERSION from 'virtual:version';

export type { ToastButton, ToastButtonStep } from './ToastButton';
export type { ToastTranslations } from './ToastLocale';
export type { ToastTheme } from './ToastTheme';

const MAX_TOASTS = 5;

export interface ToastDetailItem {
    /** Optional label shown before the value, e.g. "Status". Rendered as plain text, like `title` - "\n" and literal "<br>"/"<br/>" are still honored as line breaks, same `allowLineBreaks` opt-out. */
    label?: string;
    /** Rendered as plain text, like `title` - "\n" and literal "<br>"/"<br/>" are still honored as line breaks, same `allowLineBreaks` opt-out. */
    value: string;
    /** Extra action buttons rendered after this item's value - e.g. `toasts.detailsCopyButton(item.value)` to opt this item into a "Copy" button. Same shape and click/keyboard behavior as the top-level `buttons` option. */
    buttons?: ToastButton[];
}

export interface ToastProgressOptions {
    /** Which edge of the toast card the bar sits on. Default 'bottom'. */
    position?: 'top' | 'bottom';
    /** Anchor point the bar grows from/shrinks toward. Physical, not
     *  RTL-aware - `left`/`right` always mean the physical edge regardless
     *  of `dir`. Default 'left'. */
    origin?: 'left' | 'right' | 'center';
    /** 'fill': starts empty, grows to full over the toast's remaining
     *  lifetime. 'drain': starts full, shrinks to empty. For `origin:
     *  'center'`, fill grows outward from a zero-width center sliver;
     *  drain shrinks inward from both edges toward the center. 'manual':
     *  the bar doesn't move on its own at all - call `setToastProgress(id,
     *  value)` yourself as real work progresses (e.g. an upload's `progress`
     *  event), instead of a duration guess. Ignores the toast's auto-dismiss
     *  timer entirely, so unlike `'fill'`/`'drain'` it doesn't hide on a
     *  sticky (`duration: 0`) toast. Default 'drain'. */
    mode?: 'fill' | 'drain' | 'manual';
    /** Initial fill fraction (0-1) when `mode: 'manual'`. Ignored for
     *  `'fill'`/`'drain'`. Update it later via `setToastProgress(id,
     *  value)`, not by re-passing `progress` through `updateToast`. Default 0. */
    value?: number;
    /** Fill color. Defaults to this toast's own resolved `color`, and stays
     *  linked to it - changing the toast's `color` later (via
     *  `updateToast`) re-syncs an unset `progress.color` too. */
    color?: string;
    /** Color of the unfilled track. Default `'transparent'` (no visible track). */
    trackColor?: string;
    /** Bar thickness in px. Overlaps toast content if set too large -
     *  keeping it small is the consumer's responsibility, not enforced here. Default 3. */
    height?: number;
    /** Accessible name for the bar (rendered with `role="progressbar"`, plus
     *  `aria-valuemin`/`aria-valuemax`/`aria-valuenow` kept in sync as the
     *  fill changes) - e.g. `"Uploading file"`. Defaults to the resolved
     *  locale's generic "Progress" string; set this when the bar represents
     *  something more specific so screen reader users hear what's actually
     *  progressing, not just a bare percentage. */
    label?: string;
}

export interface ToastOptions {
    /** Semantic severity - the sole driver of accessibility semantics: `'WARNING'`/`'ERROR'` render
     *  `role="alert"`/`aria-live="assertive"`; `'INFO'`/`'SUCCESS'` render `role="status"`/`aria-live="polite"`.
     *  Also picks this toast's default `color` (via `configure()`'s `colors` palette - see `ToastsConfig.colors`)
     *  when `color` itself isn't set, so `severity: ToastSeverity.WARNING` alone gets you both the right look
     *  and the right role for free. Defaults to `ToastSeverity.INFO` or the configured default, *unless*
     *  `ToastsConfig.autoDetectSeverity` is opted into and `color` is set without `severity` - see there. */
    severity?: ToastSeverityValue;
    /** Background color of the indicator bar. Purely presentational - has no effect on `role`/`aria-live`,
     *  which come from `severity` alone (see above). Defaults to `configure()`'s `colors[severity]` (see
     *  `ToastsConfig.colors`) unless set here. Passing a custom `color` never changes this toast's
     *  accessibility semantics *by default*; set `severity` for that, independently of whatever `color`
     *  looks like - or opt into `ToastsConfig.autoDetectSeverity` to infer it from `color` instead. */
    color?: string;
    /** Auto-dismiss after ms. Use `0` to disable. Defaults to `3000` or the configured default. A negative or `NaN` value is invalid - warns once and falls back to the configured default. */
    duration?: number;
    /** Milliseconds a toast must stay on screen before a `'user'`/`'programmatic'`/`'promise'`-reason
     *  `removeToast()` call (including a click, if `closable`) is actually allowed to dismiss it -
     *  guards against accidentally closing a toast the instant it appears. A call that arrives too
     *  early plays a `ToastTransition.SHAKE_LR` on the card as feedback and is deferred (not dropped)
     *  until the remaining time elapses, so the dismissal still happens, just not before the minimum
     *  has passed. Never delays a `'timeout'` or `'evicted'` removal - the auto-dismiss timer and
     *  `maxToasts` capacity management both still act immediately. `0` disables the guard entirely.
     *  Defaults to `0` or the configured default. A negative or `NaN` value is invalid - warns once
     *  and falls back to the configured default. */
    minVisibleDuration?: number;
    /** Whether the toast can be dismissed by the user at all. Governs keyboard dismissal - a
     *  closable toast's row is focusable (`tabindex="0"`) with `role="button"` and an
     *  accessible name, and can be dismissed with Enter/Space while the row itself is focused,
     *  or Escape while focus is anywhere inside the toast - and the close icon's own click,
     *  independently of `dismissOnClick` below. Defaults to `true` or the configured default. */
    closable?: boolean;
    /** Whether clicking the row body (not just the close icon) dismisses a closable toast.
     *  `false` disables that specific click-anywhere behavior while leaving every other
     *  `closable` dismissal path untouched - the close icon still dismisses on its own click
     *  (and, since it can no longer rely on a hover/focus-visible reveal to be discoverable,
     *  renders permanently visible instead - see `docs/guide/config.md`), and Enter/Space/Escape
     *  still work from keyboard focus. No effect when `closable` is `false` - there's nothing to
     *  disable click-dismissal on. Defaults to `true` or the configured default. */
    dismissOnClick?: boolean;
    /** If true, `message` is rendered as HTML. XSS: sanitize input yourself if it may contain user-controlled content. */
    allowHtml?: boolean;
    /** Whether a literal "\n" or "<br>"/"<br/>" in `message`, `title`, button/step labels, and `details` label/value renders as a real line break. Defaults to `true` or the configured default; set `false` to render them as inert text instead - independent of `allowHtml`, which only governs full HTML in `message`. */
    allowLineBreaks?: boolean;
    /** Optional bold title line rendered above the message. Rendered as plain text (never affected by `allowHtml`), except "\n" and literal "<br>"/"<br/>" are still honored as line breaks - same rule as `message`, and same `allowLineBreaks` opt-out. */
    title?: string;
    /** Whether `title` renders on its own line above `message` (`'stacked'`, conceptually `<b>Title</b><br>message`) or as a bold lead-in sharing the message's own line (`'inline'`, `<b>Title</b> message`). No effect when `title` is unset. Defaults to `'stacked'` or the configured default. */
    titleMode?: 'inline' | 'stacked';
    /** See `ToastPosition`. Defaults to `ToastPosition.BOTTOM_CENTER` or the configured default. */
    position?: ToastPositionValue;
    /** See `ToastAnimation`/`docs/guide/animations.md`. `slide` (default), `fade`, `none`, or a name registered via `registerToastAnimation`. */
    animation?: ToastAnimationValue;
    /** Structural "look", mutually exclusive - only one applies at a time. `'default'` (today's hover-revealed left accent bar) plus `'prominent'` (always-visible close button pinned to the row's trailing edge, card filled with the toast's own color) - see `ToastLayout`/`docs/guide/layouts.md` - or a name registered via `registerToastLayout`. Each non-default built-in is itself a preset composed from `modifiers` below (e.g. `'prominent'` is `[ToastModifier.CLOSE_PINNED_RIGHT, ToastModifier.FILLED_BACKGROUND]`), so pairing a `layout` with extra `modifiers` never produces contradictory CSS for whatever they share. `layout` deliberately doesn't have an entry for every single modifier (e.g. there's no `'compact'`/`'wide'` layout, and no combined layout for every modifier pairing) - reach for `modifiers` directly for a tweak that isn't itself a named "look". Independent of `theme` (color) and `titleMode` (title DOM shape) - any combination works. Defaults to `'default'` or the configured default. */
    layout?: ToastLayoutValue;
    /** Small, composable design tweaks layered on top of `layout` - unlike `layout` itself, any number of these can be active at once, e.g. `modifiers: [ToastModifier.COMPACT, ToastModifier.STACKED_ACTIONS]`. A built-in `layout` preset already implies its own modifiers (see `layout`'s doc) - this field is for adding more on top of one, or assembling a custom look ad hoc without picking a named `layout` at all. See `ToastModifier`/`docs/guide/layouts.md`. Defaults to `[]` or the configured default. */
    modifiers?: ToastModifierValue[];
    /** Called as soon as the toast starts closing (manually or via duration timeout), with `reason` (see `ToastCloseReason`) saying why. A throwing `onClose` is caught and warned about, not propagated - the rest of `removeToast`'s cleanup (timer/animation/DOM removal) always still runs. */
    onClose?: (reason: ToastCloseReason) => void;
    /** If true, dismisses every other currently-visible toast before showing this one. */
    removeOtherToasts?: boolean;
    /** If true, inserts this toast at the far end of its position's stack (away from the anchor edge) instead of nearest it. No-op if passed to `updateToast` - only meaningful at creation time. */
    reverseOrder?: boolean;
    /** Action buttons rendered to the right of the message, vertically centered regardless of whether `title` is present. Styled as plain clickable text, not native-looking buttons, by default. Clicks never trigger `closable` dismissal. */
    buttons?: ToastButton[];
    /** Extra detail lines revealed by an auto-added "Details" toggle button, rendered in a visually distinct block below the message - structurally outside the clickable/dismissable part of the toast. Strings are shorthand for `{ value }`. */
    details?: (string | ToastDetailItem)[];
    /** Label for the auto-added details toggle button. Defaults to `"Details"`. */
    detailsLabel?: string;
    /** Label for the toggle button while details are expanded. Defaults to `"Hide details"`. */
    detailsHideLabel?: string;
    /** Whether hovering the toast, or *keyboard*-focusing it or anything inside it (tabbing to its close button, an action button, ...), pauses its auto-dismiss timer, resuming once the mouse leaves and keyboard focus has also moved outside the toast entirely. The focus half covers keyboard/screen-reader users, who can't "leave" a toast by moving a mouse - it deliberately ignores focus left behind by a mouse click (e.g. clicking a "Resume" button), since that's already covered by hovering and would otherwise keep the toast paused until something else stole focus, even after the mouse moved away. Has no effect on sticky toasts (`duration: 0`) - they have no timer to pause. Defaults to `true` or the configured default. */
    pauseOnHover?: boolean;
    /** Whether the page becoming hidden (tab switched away, window minimized/backgrounded - detected via the
     *  Page Visibility API) pauses this toast's auto-dismiss timer, resuming once the page is visible again.
     *  Independent of `pauseOnHover` - either one pausing is enough to stop the countdown, and (like the
     *  hover/focus pair) both must release before it actually resumes if both are active at once. Has no
     *  effect on sticky toasts (`duration: 0`) - they have no timer to pause. Defaults to `true` or the
     *  configured default. */
    pauseOnPageHidden?: boolean;
    /** Adds a thin progress bar synced to the toast's auto-dismiss countdown via
     *  the same timer state `getToastTimer`/`pauseToastTimer`/etc. use. `true` is
     *  shorthand for all defaults. Falsy/omitted renders no bar at all - opt-in,
     *  doesn't change appearance for existing consumers. No-op for sticky toasts
     *  (`duration: 0`) - same "no timer state = no-op" rule the rest of the
     *  timer system follows. */
    progress?: boolean | ToastProgressOptions;
    /** Custom id for this toast, used instead of an auto-generated one - pass this to
     *  `removeToast`/`updateToast`/`getToastData`/etc. instead of capturing the string
     *  `showToast()` returns. Must be unique among elements currently on the page (every
     *  id-based lookup uses `document.getElementById` under the hood) - a collision warns
     *  once and falls back to an auto-generated id instead of silently making the older
     *  element unreachable. No-op if passed to `updateToast` - a toast's id can't be changed
     *  after creation, only chosen at creation time. */
    id?: string;
    /** Arbitrary data to associate with this toast, readable later via `getToastData(id)` - e.g. the item an "Undo" button should restore, so one shared `onClick` can look up what a specific toast represents instead of a new closure per toast. Never rendered or read internally. */
    data?: unknown;
    /** Arbitrary grouping label - e.g. the feature/module that showed this toast - so a whole
     *  group can be dismissed at once via `clearBySource(source)` without tracking each toast's
     *  `id` yourself. Never rendered or read internally. Unset toasts aren't matched by any
     *  `clearBySource` call. */
    source?: string;
    /** Extra color knobs (background, text, close icon, ...) beyond `color`. Merges key-by-key over `configure()`'s `theme` - only the fields you set here change, the rest still come from the configured default (or the built-in look, if neither sets them). See `ToastTheme`. */
    theme?: ToastTheme;
    /** Opt-in icon rendered between the accent bar and the message - a built-in/registered name (see
     *  `ToastIcon`/`registerToastIcon`), an image URL (`{ src }`), a consumer-owned CSS class (`{ class }`,
     *  icon-font/background-image style), an arbitrary `Node`, or a renderer function called fresh on every
     *  render. Nothing renders unless this (or `configure()`'s `icon`) is set - there is no automatic
     *  severity-derived icon. Purely decorative (`aria-hidden`) - has no effect on `role`/`aria-live`, which
     *  come from `severity` alone, same independence `color` already has. Defaults to `configure()`'s `icon`
     *  or unset. See `docs/guide/icons.md`. */
    icon?: ToastIconValue;
    /** Only meaningful passed to `updateToast` (directly, or via `promise()`'s `messages`/shared `options`) - animates the whole toast card's transition to the patched content instead of an instant swap, e.g. for a `promise()` loading→success/error transition. `ToastTransition.FADE` (crossfade), `ToastTransition.SHAKE_LR` (shake left-right to draw attention, then apply), or a name registered via `registerToastTransition()`. `ToastTransition.NONE`/omitted applies instantly. No-op passed to `showToast`/`ToastBuilder` - there's nothing to transition from on a toast's first render. */
    transition?: ToastTransitionValue;
}

/**
 * `ToastOptions` plus `promise()`-only knobs - only meaningful passed to `promise()`'s own
 * `options` parameter, not `showToast`/`updateToast`/`ToastBuilder`.
 */
export interface ToastPromiseOptions extends ToastOptions {
    /** Milliseconds to wait for the promise to settle before treating the loading toast as
     *  timed out (see `promise()`). Falls back to `configure()`'s `promiseTimeout`. `0`
     *  disables the timeout - the loading toast waits indefinitely. Default `0`. */
    timeout?: number;
}

export interface ToastsConfig {
    /** Library-wide default `ToastOptions.severity`. Default `ToastSeverity.INFO`. */
    severity: ToastSeverityValue;
    duration: number;
    /** Library-wide default for `ToastOptions.minVisibleDuration`. See there. Default `0` (no guard). */
    minVisibleDuration: number;
    closable: boolean;
    /** Library-wide default for `ToastOptions.dismissOnClick`. See there. Default `true`. */
    dismissOnClick: boolean;
    allowHtml: boolean;
    /** Library-wide default for `ToastOptions.allowLineBreaks`. See there. */
    allowLineBreaks: boolean;
    /** Library-wide default for `ToastOptions.titleMode`. See there. */
    titleMode: 'inline' | 'stacked';
    position: ToastPositionValue;
    /** Viewport width (px) at/below which `*-left`/`*-right` positions collapse into their edge's `*-center` equivalent, so they share one container/stack instead of visually overlapping on narrow (mobile) screens. Re-evaluated live on window resize/orientation-change, moving already-shown toasts into the right container. `0` disables collapsing entirely. Defaults to `800`. See `collapsedPosition`. */
    responsiveBreakpoint: number;
    animation: ToastAnimationValue;
    /** Overrides every toast's resolved `animation` (per-call, `configure()`'s own default, or a
     *  registered custom one) with `ToastAnimation.NONE` whenever reduced motion is in effect, so
     *  a user who's asked their OS/browser for less motion doesn't get toasts sliding/fading
     *  regardless of what a page's own `animation` choice is. Unset (default) auto-detects from
     *  the `prefers-reduced-motion: reduce` media query, re-checked on every `showToast()` (not
     *  latched once at page load, so toggling the OS setting mid-session is honored by the next
     *  toast shown - already-shown toasts keep whatever animation they entered with, same as any
     *  other `configure()` change). Set explicitly to `true`/`false` to force reduced motion on/off
     *  regardless of the system preference - e.g. for a test that doesn't want to mock
     *  `matchMedia`, or a page that intentionally offers its own in-app motion toggle instead of
     *  deferring to the OS one. */
    reducedMotion?: boolean;
    /** Library-wide default for `ToastOptions.layout`. See there. */
    layout: ToastLayoutValue;
    /** Library-wide default for `ToastOptions.modifiers`. See there. */
    modifiers: ToastModifierValue[];
    /** Caps visible toasts per position (see "Capacity and eviction" in `docs/guide/config.md`). A value below `1` is invalid - warns once and falls back to the previous default. */
    maxToasts: number;
    evictOldest: boolean;
    /** Whether hovering/focusing a toast pauses its auto-dismiss timer by default. See `ToastOptions.pauseOnHover`. */
    pauseOnHover: boolean;
    /** Whether the page becoming hidden pauses a toast's auto-dismiss timer by default. See `ToastOptions.pauseOnPageHidden`. */
    pauseOnPageHidden: boolean;
    /** Library-wide default for `ToastOptions.progress`. See there. */
    progress: boolean | ToastProgressOptions;
    /** Force a specific bundled locale (e.g. `"de"`). Omit to auto-detect from `navigator.language`(s), falling back to `"en"` if nothing bundled matches. See `ToastLocales` for the bundled packs. */
    locale?: string;
    /** Partial string overrides layered on top of the resolved locale pack - for unbundled languages, or tweaking individual defaults. */
    translations?: Partial<ToastTranslations>;
    /** Library-wide default for `ToastOptions.theme` - see there and `ToastTheme`. */
    theme?: ToastTheme;
    /** Library-wide default for `ToastOptions.icon` - see there and `ToastIcon`. Unset by default - opt-in, no automatic icon. */
    icon?: ToastIconValue;
    /** Default icons for `promise()`'s `pending`/`success`/`error`/`timeout` outcomes - overridable per call via
     *  `promise()`'s own `options`/`messages`, same as `severity`/`color` already are there. `true` is shorthand
     *  for the built-in set (`{ pending: ToastIcon.SPINNER, success: ToastIcon.SUCCESS, error: ToastIcon.ERROR,
     *  timeout: ToastIcon.WARNING }`); a partial object only sets the outcomes given. Unset/`false` by default -
     *  fully opt-in, disable again any time by re-`configure()`-ing this to `false`/`undefined`. */
    promiseIcons?: boolean | { pending?: ToastIconValue; success?: ToastIconValue; error?: ToastIconValue; timeout?: ToastIconValue };
    /** Library-wide default for `promise()`'s `timeout` - see there. `0` disables the timeout. Default `0`. */
    promiseTimeout: number;
    /** Whether the library injects its bundled toast-card CSS (colors, borders, spacing, modifier looks -
     *  everything under `.brents-toasts-toast`) into `<head>` on first use. Default `true`. Set `false` for a design
     *  system that wants to style `.brents-toasts-toast`/`.brents-toasts-toast-row`/`.brents-toasts-toast-details`/etc. from scratch rather
     *  than fighting specificity against the bundled sheet - those class names are the public styling
     *  surface either way. This does NOT affect `injectLayoutStyles` (positioning/stacking) - the two are
     *  independent so you can opt out of just the look and keep working positioning/stacking for free; set
     *  both `false` for a strict CSP `style-src` that blocks runtime-injected `<style>` tags entirely (you'll
     *  need to supply equivalent positioning CSS yourself in that case - see toasts-layout.css/"Headless /
     *  unstyled mode" in docs/guide/config.md). Only has an effect if set (via the constructor-time default
     *  or an early `configure()` call) before the *first* `showToast()` across *any* `Toasts` instance on
     *  the page - the injected `<style data-brents-toasts-styles="styles">` is a single document-wide resource, not one per
     *  instance, so once it's been injected by any instance, a later `configure({ injectStyles: false })` on
     *  a different instance can't retroactively remove it. */
    injectStyles: boolean;
    /** Whether the library injects its bundled positioning/stacking CSS (`.brents-toasts-snackbar`/`.brents-toasts-toast-container`
     *  - fixed positioning, z-index, the flex layout that anchors toasts to their configured edge and stacks
     *  them without overlapping) into `<head>` on first use. Default `true`. Independent of `injectStyles`
     *  (the toast card's own look) - see there for why they're split and the same "only has an effect if set
     *  before the first `showToast()` anywhere on the page" caveat, which applies here identically (own
     *  document-wide `<style data-brents-toasts-styles="layout">` tag). Setting this `false` without supplying
     *  equivalent CSS of your own means toasts render in normal document flow instead of as fixed, stacked
     *  notifications - only do this if you're prepared to reproduce toasts-layout.css's rules yourself. */
    injectLayoutStyles: boolean;
    /** The severity → default-`color` lookup: what an unset `ToastOptions.color` resolves to for a given
     *  `severity` (see `ToastOptions.severity`), and what `promise()` defaults `color` to for its
     *  `timeout`/`success`/`error` outcomes. Defaults to the bundled `ToastColor` (`{ INFO, SUCCESS, WARNING,
     *  ERROR }`). Reskinning your palette is just `configure({ colors: { WARNING: '#ffc107', ERROR: '#dc3545' } })`
     *  - accessibility semantics are never affected, since those come from `severity` alone, not from matching
     *  a `color` value against this table. Merges key-by-key over the current value (like `theme` does
     *  per-toast), so a partial override doesn't drop the other severities' colors. */
    colors: ToastColorPalette;
    /** Opt-in: when a toast's `color` is set but `severity` isn't, infer `severity` from how close
     *  `color` is to one of `colors`' four entries (`detectSeverityFromColor` in `ToastColor.ts`) instead
     *  of leaving it at the default. Off by default - color and severity stay fully independent unless
     *  this is turned on (see #56/#118: an earlier version of this library inferred severity from color
     *  unconditionally, and that was reverted for exactly this reason - a silent, unrequested
     *  accessibility semantics change isn't something to default on). `true` uses
     *  `DEFAULT_SEVERITY_DETECTION_THRESHOLD`; pass `{ threshold }` to tune how close counts as "close
     *  enough" (hue distance in degrees, 0-180 - lower is stricter; grayish/desaturated colors never
     *  match regardless of threshold). An explicit `severity` always wins
     *  outright regardless of this setting, same as it already wins over any other `color`-derived
     *  default. Matches against the *current* `colors` palette, so a reskinned palette (see above) is
     *  matched against, not the bundled `ToastColor` defaults. */
    autoDetectSeverity?: boolean | { threshold?: number };
    /** Pixel spacing between stacked toasts within the same snackbar - what `ToastStacking.ts`'s
     *  positioning math (`recalculatePositions`/`stackExistingAway`/`totalStackedExtent`) adds on
     *  top of each toast's own rendered height. Default `8`. A negative or `NaN` value is invalid -
     *  warns once and falls back to the previous default. */
    gap: number;
    /** `z-index` of every snackbar (`.brents-toasts-snackbar`), applied as the `--brents-toasts-z-index` CSS custom
     *  property (same inline-override-over-stylesheet-default pattern as `ToastTheme`) so plain CSS
     *  targeting `.brents-toasts-snackbar` still works. Re-applied to already-rendered snackbars on every
     *  `configure()` call, not just at creation - same "refreshed live" treatment the snackbar's
     *  `aria-label` gets for `locale`. Default `10000`. Shared across every same-position `Toasts`
     *  instance the same way the physical snackbar itself is - whichever instance's `configure()`
     *  runs last for a given position wins. */
    zIndex: number;
}

/**
 * Why a toast was dismissed - passed to `ToastOptions.onClose` and the `'close'`/`'remove'`
 * lifecycle events (see `ToastEventMap`). `'user'` covers every direct human interaction (row
 * click, Enter/Space on a focused row, Escape while focus is anywhere inside the toast, the
 * built-in close button, a built-in button's own close-on-done step, e.g.
 * `confirmButton({ doneAction: 'close' })`); `'timeout'` is the
 * toast's own `duration` timer expiring; `'evicted'` is `maxToasts`+`evictOldest` removing the
 * oldest toast to make room for a new one; `'promise'` is `promise()` auto-closing its loading
 * toast (including its own `timeout` option elapsing) because no message was configured for
 * that outcome; `'programmatic'` is every other direct `removeToast`/`removeAllToasts` call -
 * the default `removeToast` uses when a reason isn't given explicitly.
 */
export type ToastCloseReason = 'user' | 'timeout' | 'evicted' | 'promise' | 'programmatic';

/**
 * Payload shapes for every `Toasts.on()`/`off()` lifecycle event - see `docs/guide/lifecycle.md`'s
 * "Lifecycle events" section. Every event carries at least `id`, so a shared handler across
 * several toasts (or several event types) can always tell which toast fired it.
 */
export interface ToastEventMap {
    /** A toast was just requested via `showToast()` - fired synchronously before anything is
     *  rendered, regardless of which of the three call shapes (options object, legacy positional,
     *  `ToastBuilder`) was used, and regardless of any other option passed alongside `severity`/
     *  `message`. `message` is always a plain string, even for a `Node` message (reduced to its
     *  `textContent`, `''` if that's `null`) - a stable, easily-asserted-on shape rather than a
     *  live DOM reference. This is the event to use for testing "did my code show a toast", since
     *  its two fields stay the same no matter how `showToast`'s own call shape/internals change
     *  later - point a `vi.fn()`/`jest.fn()` at it instead of spying on `showToast` itself. */
    show: { id: string; severity: ToastSeverityValue; message: string };
    /** The toast's DOM element has just been mounted into its snackbar - after `show`, before the
     *  entrance animation has necessarily finished (see `visible` for that). */
    open: { id: string };
    /** The toast's entrance animation has finished (or, for an animation with no
     *  `enterDurationMs`, fires on the next tick after mounting) - this is "the toast is now
     *  actually on screen", as distinct from `open`'s "the toast now exists in the DOM". */
    visible: { id: string };
    /** `updateToast(id, update)` was just applied - `update` is the exact patch object passed to
     *  it, unmodified. Fired once per `updateToast` call, regardless of which keys `update`
     *  actually set. Not fired for the initial `showToast()` render itself (that's `show`/`open`/
     *  `visible`) - only for a later patch, including the internal `updateToast` calls `promise()`
     *  makes for its success/error/timeout outcomes. */
    update: { id: string; update: ToastUpdateOptions };
    /** The toast started closing - fired at the same moment as `onClose` (before the exit
     *  animation runs, so the element is still in the DOM), with the same `reason` (see
     *  `ToastCloseReason`). This is `onClose` as a subscribable event: use it instead when more
     *  than one independent listener needs to know a toast is dismissing, or when the listener
     *  isn't set up until after the toast that's about to close was already created. */
    close: { id: string; reason: ToastCloseReason };
    /** The toast's DOM element has actually been detached - after `close`'s exit animation
     *  finishes (`exitDurationMs` later), as distinct from `close`'s "started closing". `reason`
     *  is the same one `close` fired with for this toast. Use this over `close` when what matters
     *  is the toast being fully gone (e.g. freeing up something keyed to its slot on screen)
     *  rather than the moment dismissal began. */
    remove: { id: string; reason: ToastCloseReason };
    /** The toast's auto-dismiss timer just paused - manually via `pauseToastTimer(id)`, or via
     *  `pauseOnHover`/`pauseOnPageHidden`. Only fires on a real pause→running transition, never for
     *  an already-paused toast or a sticky one (`duration: 0`, which never has timer state at all -
     *  same "no timer = no-op" rule every other timer method follows). */
    pause: { id: string };
    /** The toast's auto-dismiss timer just resumed - the `resume` counterpart to `pause` above,
     *  with the same "only on a real transition" and "no-op for sticky toasts" rules. */
    resume: { id: string };
}

/** Every event name `Toasts.on()`/`off()` accept - see `ToastEventMap`. */
export type ToastEventName = keyof ToastEventMap;

/** Handler shape for `Toasts.on(event, handler)`/`off(event, handler)` - see `ToastEventMap`. */
export type ToastEventHandler<E extends ToastEventName> = (payload: ToastEventMap[E]) => void;

/** A toast's fully-resolved options - every default (`configure()`'s or the library's own)
 *  already applied, unlike `ToastOptions` where almost everything is optional. The `options`
 *  portion of `getToastState()`'s return value. */
export interface ResolvedToastOptions {
    severity: ToastSeverityValue;
    color: string;
    duration: number;
    minVisibleDuration: number;
    closable: boolean;
    dismissOnClick: boolean;
    allowHtml: boolean;
    allowLineBreaks: boolean;
    position: ToastPositionValue;
    animation: ToastAnimationValue;
    layout: ToastLayoutValue;
    modifiers: ToastModifierValue[];
    title?: string;
    titleMode: 'inline' | 'stacked';
    onClose?: (reason: ToastCloseReason) => void;
    removeOtherToasts: boolean;
    reverseOrder: boolean;
    buttons?: ToastButton[];
    details?: (string | ToastDetailItem)[];
    detailsLabel?: string;
    detailsHideLabel?: string;
    pauseOnHover: boolean;
    pauseOnPageHidden: boolean;
    progress: boolean | ToastProgressOptions;
    data?: unknown;
    source?: string;
    theme?: ToastTheme;
    icon?: ToastIconValue;
}

/**
 * Patch object for `updateToast(id, update)` - the same shape as `ToastOptions`
 * (so an update reads exactly like a fresh `showToast(message, options)` call),
 * plus `message` since that's normally the separate first positional argument.
 * Only the keys present are applied; `position`/`animation`/`removeOtherToasts`
 * are accepted for shape-compatibility but are no-ops post-creation.
 */
export type ToastUpdateOptions = Partial<ToastOptions> & { message?: string | Node };

// The state `updateToast`/`addToastButton`/etc. read and merge into - the
// only place a toast's currently-effective options are remembered after
// `showToast` returns.
type ToastState = ResolvedToastOptions & { message: string | Node };

/**
 * The library's built-in `ToastsConfig` defaults - what a fresh `Toasts` instance starts with,
 * and what `resetConfig()` reverts `configure()`'s changes back to. Exported (read-only in
 * practice - mutate it and every instance that hasn't overridden the field you touched would
 * see the change) so a consumer can diff against it or read a specific default without
 * constructing a throwaway `Toasts` instance just to inspect `.config`.
 */
export const DEFAULT_CONFIG: ToastsConfig = {
    severity: ToastSeverity.INFO,
    duration: 3000,
    minVisibleDuration: 0,
    closable: true,
    dismissOnClick: true,
    allowHtml: false,
    allowLineBreaks: true,
    titleMode: 'stacked',
    position: ToastPosition.BOTTOM_CENTER,
    responsiveBreakpoint: DEFAULT_RESPONSIVE_BREAKPOINT,
    animation: ToastAnimation.SLIDE,
    layout: ToastLayout.DEFAULT,
    modifiers: [],
    maxToasts: MAX_TOASTS,
    evictOldest: true,
    pauseOnHover: true,
    pauseOnPageHidden: true,
    progress: false,
    promiseTimeout: 0,
    injectStyles: true,
    injectLayoutStyles: true,
    colors: { ...ToastColor },
    autoDetectSeverity: false,
    gap: TOAST_GAP,
    zIndex: 10000,
};

// Per-toast auto-dismiss timer bookkeeping, keyed off the toast's own root
// element like `_onCloseCallbacks`/`_resizeObservers` below - so state is
// automatically released once the toast is removed from the DOM. Only ever
// created for toasts with `duration > 0`; a sticky toast (`duration: 0`)
// never gets an entry, which is what makes every public timer method below
// a safe no-op for it - pause/resume-on-hover/focus included.
interface ToastTimerState {
    /** The "full" duration `resetToastTimer()` reverts to when called without `newDuration`. */
    duration: number;
    /** Time left, in ms. Authoritative while paused; while running, `startedAt` + this is when it fires. */
    remaining: number;
    /** `Date.now()` when the current countdown segment started, or `null` while paused. */
    startedAt: number | null;
    timeoutId: ReturnType<typeof setTimeout> | null;
    // Independent pause "reasons" - the countdown runs only while all three are false. Kept
    // separate (rather than inferring "paused" purely from `startedAt`) so a manual
    // pauseToastTimer()/resumeToastTimer() call and the built-in hover/focus/page-hidden
    // auto-pause never silently overwrite each other's intent - see `_applyPauseState`.
    hoverPaused: boolean;
    pageHiddenPaused: boolean;
    manualPaused: boolean;
}

/** Snapshot returned by `getToastTimer()` - computed fresh on every call, not live-updating. */
export interface ToastTimerInfo {
    /** The full duration `resetToastTimer(id)` (called without `newDuration`) reverts to. */
    duration: number;
    /** Time left until auto-dismiss, in ms, as of this call. */
    remaining: number;
    /** Whether the countdown is currently paused (e.g. via `pauseToastTimer`/hover). */
    paused: boolean;
}

/** Snapshot returned by `getToastState()` - the toast's currently-resolved options (`ResolvedToastOptions`,
 *  reflecting any `updateToast` patches applied since creation, not just the original `showToast()` call)
 *  plus its `message`, and what's happening to it right now. Computed fresh on every call, not
 *  live-updating - like `ToastTimerInfo`, `timer`/`transitioning` can be stale moments after this call
 *  returns. */
export interface ToastStateInfo extends ResolvedToastOptions {
    /** This toast's current content - a plain string, or the exact `Node` passed to `showToast`/`updateToast`, if any. */
    message: string | Node;
    /** Auto-dismiss countdown snapshot - same shape/semantics as `getToastTimer(id)`. `null` for a sticky toast (`duration: 0`). */
    timer: ToastTimerInfo | null;
    /** Whether this toast's `details` block is currently expanded. Always `false` if it has no details block at all. */
    detailsOpen: boolean;
    /** Whether an `updateToast(id, { transition })`/`playToastTransition()` transition is currently playing
     *  on this toast's card. Only tracked for a transition whose definition sets `durationMs` (the built-in
     *  `FADE`/`SHAKE_LR` do; `NONE` and a custom one registered via `registerToastTransition` without
     *  `durationMs` never report `true` here). */
    transitioning: boolean;
    /** Whether any of this toast's buttons (top-level `buttons`, or a `details` item's own `buttons`) is
     *  currently mid multi-step flow: a `stepButton()`/`detailsCopyButton()` (see `ToastButtonStep`) past
     *  its first step, or *any* action button disabled - which covers a step button's own async step still
     *  settling, and `confirmButton()`'s pending `onConfirm` (which disables every button on the toast, not
     *  just itself). Doesn't catch `confirmButton()`'s initial Yes/No prompt - that's a full toast content
     *  swap, not a disabled/stepped button, so there's nothing here to detect it by. */
    inStepAction: boolean;
}

/** Per-position `maxToasts`/`evictOldest` override - see `Toasts.configurePosition()`. */
export type PositionConfig = Partial<Pick<ToastsConfig, 'maxToasts' | 'evictOldest'>>;

// Shared across every `Toasts` instance, not per-instance - same-position
// instances (BOTTOM_CENTER by default) render into one physical snackbar
// (see `_getSnackbar`), so ownership and
// creation order have to be comparable across instances, not just within
// one, or `removeToast`/eviction can act on a toast in ways the instance
// that actually created it never agreed to (wrong onClose/timer/animation,
// wrong "oldest" pick).
const toastOwners = new WeakMap<HTMLElement, Toasts>();
// Creation order, independent of DOM position - needed because
// `reverseOrder` toasts are prepended rather than appended, so DOM
// position 0 is no longer reliably "the oldest toast" for eviction.
const toastSeq = new WeakMap<HTMLElement, number>();
let seqCounter = 0;

// The on-screen root and its per-position snackbars are shared by every
// `Toasts` instance in this copy of the library, so same-position instances
// stack into one physical container instead of overlapping each other.
// Shared in module memory rather than found again via a page-level id (the
// old `id="snackbar"` lookup, removed in #164), so it never collides with
// host-page markup - and a second, separate copy of the library on the same
// page keeps its own containers. An entry that's no longer connected (a
// framework or test wiping `document.body`) is treated as absent and rebuilt.
let sharedRoot: HTMLElement | null = null;
const sharedSnackbars = new Map<ToastPositionValue, HTMLElement>();

export class Toasts {
    // A single page-wide resize listener (bound once from `_init`, regardless
    // of how many `Toasts` instances exist - hence `static`) re-evaluates
    // every currently-shown toast's container against the current viewport
    // width, so `*-left`/`*-right` toasts already on screen migrate into (or
    // back out of) their edge's `*-center` container as
    // `config.responsiveBreakpoint` is crossed - not just newly-spawned
    // toasts. rAF-coalesced so a drag-resize firing dozens of `resize` events
    // only re-evaluates once per frame. Kept as private statics (rather than
    // module-level) so `_scheduleReconcile` can reach each toast's owning
    // instance's private `_reconcilePosition` - TS `private` is only
    // accessible from code lexically inside the class, which a module-level
    // function isn't.
    private static _resizeListenerBound = false;
    private static _resizeRaf: number | null = null;

    private static _scheduleReconcile(): void {
        if (Toasts._resizeRaf !== null) return;
        Toasts._resizeRaf = requestAnimationFrame(() => {
            Toasts._resizeRaf = null;
            document.querySelectorAll<HTMLElement>('.brents-toasts-toast-container').forEach((el) => {
                if (el.classList.contains('brents-toasts-hiding')) return;
                toastOwners.get(el)?._reconcilePosition(el);
            });
        });
    }

    // A single page-wide `visibilitychange` listener (bound once from
    // `_init`, regardless of how many `Toasts` instances exist - hence
    // `static`, same reasoning as the resize listener above) tracks whether
    // the page is currently hidden (tab switched away, window
    // minimized/backgrounded) and re-syncs every currently-shown toast's
    // pause state against it - see `pauseOnPageHidden`/`_syncPauseState`.
    private static _visibilityListenerBound = false;
    private static _pageHidden = false;

    private static _handleVisibilityChange(): void {
        Toasts._pageHidden = document.hidden;
        document.querySelectorAll<HTMLElement>('.brents-toasts-toast-container').forEach((el) => {
            if (el.classList.contains('brents-toasts-hiding')) return;
            toastOwners.get(el)?._syncPauseState(el, el.id);
        });
    }

    public config: ToastsConfig;
    /** Per-position snackbar containers. Shared by every `Toasts` instance (the same `Map` object), so same-position instances render into one physical stack. */
    public snackbars: Map<ToastPositionValue, HTMLElement>;
    /** Per-position `maxToasts`/`evictOldest` overrides set via `configurePosition()`. A position absent here (or a key left `undefined` within its entry) falls back to `config`. */
    public positionConfig: Map<ToastPositionValue, PositionConfig>;
    private _initialized: boolean;
    private _warned: Set<string>;
    private _onCloseCallbacks: WeakMap<HTMLElement, (reason: ToastCloseReason) => void>;
    private _resizeObservers: WeakMap<HTMLElement, ResizeObserver>;
    // The animation definition resolved for each toast at creation, so
    // `removeToast` runs the same one's `exit()`/`exitDurationMs` a toast
    // entered with, even if `configure()`'s default has changed since.
    private _toastAnimations: WeakMap<HTMLElement, ToastAnimationDefinition>;
    private _timers: WeakMap<HTMLElement, ToastTimerState>;
    private _progressConfig: WeakMap<HTMLElement, ResolvedProgress>;
    private _data: WeakMap<HTMLElement, unknown>;
    private _toastState: WeakMap<HTMLElement, ToastState>;
    // When an `updateToast(id, { transition })`/`playToastTransition()` transition with a
    // known `durationMs` (see `ToastTransitionDefinition`) is started, records when and for how
    // long - `getToastState()`'s `transitioning` field is computed fresh from this on every
    // call (`Date.now() - startedAt < durationMs`) rather than needing a completion callback
    // threaded back through `ToastTransitionDefinition.run()`. Never set at all for `NONE` or a
    // custom transition without `durationMs` - see there.
    private _transitionState: WeakMap<HTMLElement, { startedAt: number; durationMs: number }>;
    // Raw hover/focus presence, independent of `pauseOnHover` itself -
    // tracked separately from the timer's own paused/running state so
    // `_syncPauseState` can tell whether the *other* trigger is still
    // holding the toast open before actually resuming (e.g. tabbing to a
    // button focuses it, then the mouse leaves - the timer must stay paused
    // until the button itself loses focus too, for keyboard/screen-reader
    // users who can't "leave" a toast by moving a mouse).
    // `focused` only ever reflects *keyboard*-driven focus, not a mouse
    // click's residual focus - see `pointerDown` below and its use at the
    // `mousedown`/`focusin` listeners in `showToast`. A mouse click's own
    // focus is already covered by `hovering` (the pointer has to be over the
    // container to click something inside it), and unlike keyboard focus, it
    // doesn't naturally release when the pointer moves away - if it fed into
    // `focused` too, clicking a "Resume" button would stay paused forever
    // until something else stole focus, instead of resuming as soon as the
    // mouse actually leaves.
    private _pointerFocusState: WeakMap<HTMLElement, { hovering: boolean; focused: boolean; pointerDown: boolean }>;
    // `Date.now()` when each toast was actually mounted - what `removeToast`'s
    // `minVisibleDuration` guard measures elapsed visible time against. Set once in
    // `showToast`, never updated afterwards.
    private _shownAt: WeakMap<HTMLElement, number>;
    // A deferred `removeToast` re-attempt scheduled by the `minVisibleDuration` guard below -
    // tracked so a second premature dismissal attempt (e.g. a repeated click) during the same
    // guard window re-plays the shake feedback without stacking a second redundant timer.
    private _pendingMinVisibleRemoval: WeakMap<HTMLElement, ReturnType<typeof setTimeout>>;
    // Per-instance, per-event-name listener sets registered via `on()`/`off()` - see
    // `ToastEventMap`. Deliberately instance state (not shared like `toastOwners`/`toastSeq`),
    // same scoping as `config` itself: a page-scoped `new Toasts()`'s listeners only ever see
    // events for toasts it (or a delegating same-position instance, see `_ownerOf`) actually owns.
    // Untyped internally (TS can't relate a generic `E` to this mapped type at the assignment
    // site below) - `on`/`off`/`_emit` are what keep the *public* surface fully typed per event.
    private _listeners: Partial<Record<ToastEventName, Set<ToastEventHandler<ToastEventName>>>>;

    constructor() {
        this._initialized = false;
        this.snackbars = sharedSnackbars;
        this.positionConfig = new Map();
        this.config = { ...DEFAULT_CONFIG };
        this._warned = new Set();
        this._onCloseCallbacks = new WeakMap();
        this._resizeObservers = new WeakMap();
        this._toastAnimations = new WeakMap();
        this._timers = new WeakMap();
        this._progressConfig = new WeakMap();
        this._data = new WeakMap();
        this._toastState = new WeakMap();
        this._transitionState = new WeakMap();
        this._pointerFocusState = new WeakMap();
        this._shownAt = new WeakMap();
        this._pendingMinVisibleRemoval = new WeakMap();
        this._listeners = {};
    }

    /**
     * Subscribes `handler` to every `event` fired on this `Toasts` instance (see `ToastEventMap`
     * for the full list and each one's payload/timing) - `'show'`, `'open'`, `'visible'`,
     * `'update'`, `'close'`, `'remove'`, `'pause'`, `'resume'`. Multiple handlers on the same event all run, in
     * registration order, independent of each other (unlike a single `configure()`-style
     * callback, which one `configure()` call would silently replace) - e.g. your app's own
     * analytics and a test's spy can both listen to `'show'` at once without stepping on each
     * other. Returns an unsubscribe function equivalent to calling `off(event, handler)` yourself,
     * for a one-liner `const stop = toasts.on(...)` / `stop()` pattern.
     *
     * Scoped to this instance only, same as `configure()`: a page-scoped `new Toasts()`'s
     * listeners only fire for toasts shown via that instance (or later acted on through it -
     * `updateToast`/`pauseToastTimer`/etc. delegate to whichever instance actually owns a given
     * toast `id`, so the *owning* instance's listeners are the ones that run, same as its
     * `onClose`/timer state would).
     */
    on<E extends ToastEventName>(event: E, handler: ToastEventHandler<E>): () => void {
        let handlers = this._listeners[event];
        if (!handlers) {
            handlers = new Set();
            this._listeners[event] = handlers;
        }
        handlers.add(handler as ToastEventHandler<ToastEventName>);
        return () => this.off(event, handler);
    }

    /** Removes a handler previously registered via `on(event, handler)`. No-op if it isn't (or is no longer) registered. */
    off<E extends ToastEventName>(event: E, handler: ToastEventHandler<E>): void {
        this._listeners[event]?.delete(handler as ToastEventHandler<ToastEventName>);
    }

    // Runs every `on(event, ...)` handler with `payload`, in registration order. A throwing
    // handler is caught and warned about - same "never let a consumer callback break the toast
    // it's reporting on" rule `onClose`/button `onClick`/`promise()` resolvers already follow -
    // and doesn't stop the remaining handlers from still running.
    private _emit<E extends ToastEventName>(event: E, payload: ToastEventMap[E]): void {
        const handlers = this._listeners[event];
        if (!handlers || handlers.size === 0) return;
        for (const handler of handlers) {
            try {
                (handler as ToastEventHandler<E>)(payload);
            } catch (err) {
                console.warn(`[brents-toasts] a "${event}" listener threw:`, err);
            }
        }
    }

    /**
     * Merge library-wide defaults (position, maxToasts, animation, color, ...).
     * Per-call options passed to showToast still take precedence.
     */
    configure(config: Partial<ToastsConfig> = {}): void {
        // `colors` merges key-by-key against the *current* palette (like `theme` does
        // per-toast) rather than a whole-value replace, so `configure({ colors: { WARNING:
        // '#ffc107' } })` only changes WARNING - INFO/SUCCESS/ERROR keep whatever they
        // already resolved to instead of going undefined.
        const colors = config.colors ? { ...this.config.colors, ...config.colors } : undefined;
        this.config = { ...this.config, ...config };
        if (colors) this.config.colors = colors;
        if (!Number.isFinite(this.config.maxToasts) || this.config.maxToasts < 1) {
            this._warnInvalid('maxToasts', this.config.maxToasts, `${MAX_TOASTS}`);
            this.config.maxToasts = MAX_TOASTS;
        }
        if (!Number.isFinite(this.config.gap) || this.config.gap < 0) {
            this._warnInvalid('gap', this.config.gap, `${TOAST_GAP}`);
            this.config.gap = TOAST_GAP;
        }
    }

    /**
     * Overrides `maxToasts`/`evictOldest` for one position only, layered on top of the
     * library-wide defaults from `configure()` - e.g. a small `TOP_RIGHT` notification
     * stack alongside a larger default `BOTTOM_CENTER` one. Merges into any existing
     * override for `position` (same merge behavior as `configure()`); pass a key as
     * `undefined` to drop that key back to the global `config` value.
     */
    configurePosition(position: ToastPositionValue, config: PositionConfig): void {
        if (config.maxToasts !== undefined && (!Number.isFinite(config.maxToasts) || config.maxToasts < 1)) {
            this._warnInvalid('maxToasts', config.maxToasts, 'the global default');
            config = { ...config, maxToasts: undefined };
        }
        this.positionConfig.set(position, { ...this.positionConfig.get(position), ...config });
    }

    /**
     * Reverts every `configure()` change back to the library's built-in defaults (see
     * `DEFAULT_CONFIG`) - the inverse of `configure()`, for e.g. restoring defaults between
     * tests. Only affects `config`; per-position overrides set via `configurePosition()` are
     * untouched (call that again with the fields you want reset, same as `configure()` itself
     * never touches `positionConfig`).
     */
    resetConfig(): void {
        this.config = { ...DEFAULT_CONFIG };
    }

    // Lazy init - sicher für SSR / Node-Umgebungen
    private _init(): void {
        if (this._initialized) return;
        this._initialized = true;
        this._appendStyle();
        if (!Toasts._resizeListenerBound) {
            Toasts._resizeListenerBound = true;
            window.addEventListener('resize', () => Toasts._scheduleReconcile());
        }
        if (!Toasts._visibilityListenerBound) {
            Toasts._visibilityListenerBound = true;
            Toasts._pageHidden = document.hidden;
            document.addEventListener('visibilitychange', () => Toasts._handleVisibilityChange());
        }
    }

    /**
     * @param message The text to display. HTML only if `allowHtml` is true;
     *   otherwise rendered as plain text, except "\n" and literal
     *   "<br>"/"<br/>" are still honored as line breaks unless
     *   `allowLineBreaks` is false (everything else in the string stays
     *   inert text - no other markup is parsed).
     *   Pass a `Node` (e.g. an `HTMLElement`/`DocumentFragment`) instead for
     *   fully custom, interactive content - it's appended directly, so
     *   `allowHtml`/XSS sanitization concerns don't apply to it.
     * @param options Per-toast overrides. See `ToastOptions`.
     * @returns The toast's unique ID (can be used with `removeToast`).
     *
     * Fires `'show'` synchronously (before anything renders), then `'open'` once mounted into the
     * DOM, then `'visible'` once the entrance animation finishes - see `on()`/`ToastEventMap`.
     */
    showToast(message: string | Node, options?: ToastOptions): string;
    /**
     * Legacy positional signature - equivalent to showToast(message, { color, duration, closable, allowHtml }).
     * @param message  The text to display. HTML only if `allowHtml` is true;
     *   otherwise "\n" and literal "<br>"/"<br/>" still render as line breaks.
     *   Pass a `Node` for fully custom content - `allowHtml` is ignored in that case.
     * @param color    Background color of the indicator bar. Defaults to `ToastColor.INFO`. Purely
     *   presentational - this legacy shape has no `severity` parameter, so role/aria-live always
     *   stay at the default (`status`/`polite`) regardless of `color`; use the options-object form
     *   and `ToastOptions.severity` if you need `role="alert"`.
     * @param duration Auto-dismiss after ms. Use `0` to disable. Defaults to `3000`.
     * @param closable Whether clicking the toast dismisses it. Defaults to `true`.
     * @param allowHtml If true, `message` is rendered as HTML. XSS: sanitize input yourself...
     * @returns The toast's unique ID (can be used with `removeToast`).
     */
    showToast(message: string | Node, color?: string, duration?: number, closable?: boolean, allowHtml?: boolean): string;
    showToast(
        message: string | Node,
        colorOrOptions?: string | ToastOptions,
        duration?: number,
        closable?: boolean,
        allowHtml?: boolean
    ): string {
        this._init();
        const opts = this._resolveOptions(colorOrOptions, duration, closable, allowHtml);
        const t = this._getTranslations();
        // Generated up front (rather than down where the DOM element is built) purely so `show`
        // can be emitted with a real `id` before anything is rendered - see `ToastEventMap.show`.
        // The `seq` component (shared, monotonically increasing across every `Toasts` instance -
        // see `toastSeq` above) makes a collision impossible outright, rather than merely
        // unlikely - two toasts can never be assigned the same `seq`, regardless of how
        // improbable a random-suffix collision would already be on its own. A caller-supplied
        // `ToastOptions.id` (only reachable via the options-object shape, not the legacy
        // positional one) is used as-is once confirmed unique - see `_resolveId`.
        const requestedId = typeof colorOrOptions === 'object' ? colorOrOptions.id : undefined;
        const seq = seqCounter++;
        const id = this._resolveId(requestedId, seq);
        this._emit('show', { id, severity: opts.severity, message: typeof message === 'string' ? message : (message?.textContent ?? '') });

        if (opts.removeOtherToasts) {
            this.removeAllToasts();
        }

        const position = this._resolvePosition(opts.position);
        const containerPosition = this._effectivePosition(position);
        const animationName = this._resolveAnimation(opts.animation);
        const animationDef = getToastAnimation(animationName)!;
        const snackbar = this._getSnackbar(containerPosition, t);
        const edge = POSITION_EDGE[containerPosition];

        const positionOverride = this.positionConfig.get(containerPosition);
        const maxToasts = positionOverride?.maxToasts ?? this.config.maxToasts;
        const evictOldest = positionOverride?.evictOldest ?? this.config.evictOldest;

        const activeToasts = Array.from(snackbar.children).filter(
            t => !t.classList.contains('brents-toasts-hiding')
        );
        if (activeToasts.length >= maxToasts && evictOldest) {
            // Oldest by creation order, not DOM position 0 - a `reverseOrder`
            // toast can be prepended, so DOM position alone no longer
            // reliably identifies the oldest toast.
            let oldest: Element | undefined;
            let oldestSeq = Infinity;
            for (const el of activeToasts) {
                const elSeq = toastSeq.get(el as HTMLElement) ?? -1;
                if (elSeq < oldestSeq) {
                    oldestSeq = elSeq;
                    oldest = el;
                }
            }
            if (oldest) this.removeToast(oldest.id, 'evicted');
        }

        const toastContainer = document.createElement('div');
        toastContainer.className = 'brents-toasts-toast-container';
        // `containerTransition` is deliberately NOT assigned here yet - see
        // the `enterFrom`/reflow/transition-assignment sequence below for why.
        toastContainer.id = id;
        this._toastAnimations.set(toastContainer, animationDef);
        toastOwners.set(toastContainer, this);
        toastSeq.set(toastContainer, seq);
        if (opts.onClose) this._onCloseCallbacks.set(toastContainer, opts.onClose);
        if (opts.data !== undefined) this._data.set(toastContainer, opts.data);
        this._toastState.set(toastContainer, { ...opts, message });
        this._shownAt.set(toastContainer, Date.now());

        const toast = document.createElement('div');
        toast.className = 'brents-toasts-toast';
        this._applyLayoutAttrs(toast, opts.layout, opts.modifiers);

        // Everything that dismisses the toast on click/Enter/Space lives on
        // this row, not on `toast` itself - so the details block below (a
        // sibling of this row, not a descendant) is structurally outside the
        // dismiss listener's reach and can never trigger it.
        const toastRow = document.createElement('div');
        toastRow.className = 'brents-toasts-toast-row';
        this._applyClosableAttrs(toastRow, opts.closable, opts.dismissOnClick, t);

        const toastClose = document.createElement('div');
        toastClose.className = 'brents-toasts-toast-close';
        const closeSpan = document.createElement('span');
        closeSpan.textContent = '\u00d7';
        // Purely a visual glyph - the row itself already carries the accessible
        // name/role for the dismiss action (see `_applyClosableAttrs`), so this
        // would otherwise just be redundant, unlabeled noise to a screen reader.
        closeSpan.setAttribute('aria-hidden', 'true');
        toastClose.appendChild(closeSpan);
        applyColor(toastClose, toast, opts.color, opts.severity, opts.theme);

        const toastContent = document.createElement('div');
        toastContent.className = 'brents-toasts-toast-content';
        applyContent(toastContent, message, opts);

        toastRow.appendChild(toastClose);
        toastRow.appendChild(toastContent);
        // Must run after toastContent is appended - insertBefore's reference node has to
        // already be a child of toastRow. Inserts .brents-toasts-toast-icon (if any) right before it,
        // giving DOM/flex order close -> icon -> content with no modifier needed.
        applyIcon(toastRow, toastContent, this._resolveIcon(opts.icon));
        toast.appendChild(toastRow);
        renderActions(toastRow, toast, opts, id, t, (toastId) => this.resetToastTimer(toastId));
        this._setProgressConfig(toastContainer, applyProgress(toast, opts.progress, opts.color, t));
        toastContainer.appendChild(toast);
        // Must run after the append above - `_syncProgressBar` looks up `.brents-toasts-toast-progress`
        // via `toastContainer.querySelector`, which can't find it while it's still only a
        // child of the (not yet attached) `toast`. For 'fill'/'drain' this call is still a
        // no-op either way (no `_timers` entry yet → starts hidden, same as the comment used
        // to say), but `mode: 'manual'` doesn't depend on a timer and needs the DOM in place
        // to show immediately.
        this._syncProgressBar(toastContainer);

        // `reverseOrder` toasts are prepended instead of appended - DOM order
        // is what `_recalculatePositions`/`_stackExistingAway` stack away from
        // the anchor edge, so this alone is what makes a reversed toast land
        // at the far end of the stack instead of nearest the edge.
        let targetOffset: number;
        if (opts.reverseOrder) {
            snackbar.insertBefore(toastContainer, snackbar.firstChild);
            // Existing toasts don't need to move - this one is landing
            // beyond all of them, not displacing them from the edge.
            targetOffset = TOAST_EDGE_OFFSET + totalStackedExtent(snackbar, toastContainer, this.config.gap);
        } else {
            snackbar.appendChild(toastContainer);
            stackExistingAway(snackbar, toastContainer, animationDef.containerTransition, this.config.gap);
            targetOffset = TOAST_EDGE_OFFSET;
        }
        // Mounted into the DOM now, as distinct from `show` (which fired before any rendering) -
        // see `ToastEventMap.open`.
        this._emit('open', { id });

        // Any later height change (details toggled open/closed, or a
        // consumer mutating the toast's own content in place) reflows the
        // whole stack, so an expanded toast never overlaps the ones above it.
        const resizeObserver = new ResizeObserver(() => recalculatePositions(snackbar, undefined, this.config.gap));
        resizeObserver.observe(toast);
        this._resizeObservers.set(toastContainer, resizeObserver);

        const animCtx = { container: toastContainer, edge };
        // No transition is active yet (still the browser default of "none"),
        // so `enterFrom` snaps the container to its hidden state instantly
        // instead of animating from whatever stale default (e.g. opacity's
        // initial value of 1) `stackExistingAway`'s layout reads above
        // already forced the engine to commit. Forcing a reflow makes that
        // snap its own committed checkpoint - matching the same
        // freeze-then-reflow-then-transition fix used for the progress bar
        // in `_syncProgressBar` - so that turning the transition on
        // afterwards and changing to `enterTo` on the next frame animates
        // cleanly from this state instead of from the stale one.
        animationDef.enterFrom(animCtx, targetOffset);
        void toastContainer.offsetHeight;
        toastContainer.style.transition = animationDef.containerTransition;
        // Minimal delay so the CSS transition set above actually registers
        // the `enterFrom` frame before `enterTo` changes it.
        requestAnimationFrame(() => {
            animationDef.enterTo(animCtx, targetOffset);
            // `visible` fires once the entrance visual is done, per `enterDurationMs` (0, i.e. next
            // tick, for an animation - built-in `none`, or a custom one - that doesn't set it). The
            // `document.getElementById` guard covers a toast dismissed (click, `removeToast`, a very
            // short `duration`) before its own entrance even finished - no point reporting "visible"
            // for a toast that's already on its way out, or gone.
            const enterDurationMs = animationDef.enterDurationMs ?? 0;
            const fireVisible = () => { if (document.getElementById(id)) this._emit('visible', { id }); };
            if (enterDurationMs > 0) setTimeout(fireVisible, enterDurationMs);
            else fireVisible();
        });

        // Listeners are always attached (not just `if (opts.closable)`/`if
        // (opts.pauseOnHover)`) and read the live flag from `_toastState` at
        // event time - not a value captured here at creation - so `updateToast`
        // can flip `closable`/`pauseOnHover` on an already-rendered toast.
        // `tabindex`/`role`/`aria-label` themselves are set by `_applyClosableAttrs`
        // above (and again on any `updateToast({ closable })`), not here.
        toastRow.addEventListener('click', () => {
            const s = this._toastState.get(toastContainer);
            if (s?.closable && s.dismissOnClick) this.removeToast(id, 'user');
        });
        // The close icon's own click always dismisses a closable toast, regardless of
        // `dismissOnClick` - `stopPropagation` keeps it from also bubbling into the row
        // listener above (which would otherwise attempt the exact same removal a second
        // time whenever `dismissOnClick` is left at its default `true`).
        toastClose.addEventListener('click', (e: MouseEvent) => {
            e.stopPropagation();
            if (this._toastState.get(toastContainer)?.closable) this.removeToast(id, 'user');
        });
        toastRow.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
            if (!this._toastState.get(toastContainer)?.closable) return;
            e.preventDefault();
            this.removeToast(id, 'user');
        });
        // Escape dismisses from anywhere inside the toast (the row itself, an
        // action button, the details toggle, ...) - attached on the container
        // rather than `toastRow` so it fires regardless of which descendant
        // currently has focus, via the same live `closable` read as click/Enter/Space.
        toastContainer.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (!this._toastState.get(toastContainer)?.closable) return;
            e.preventDefault();
            this.removeToast(id, 'user');
        });
        if (opts.duration > 0) {
            this._startToastTimer(toastContainer, opts.duration);
        }
        // No-ops for a sticky toast (`duration: 0`) - there's no timer state
        // for pause/resume to touch, so hovering and un-hovering it can never
        // start one. See `ToastTimerState` above.
        this._pointerFocusState.set(toastContainer, { hovering: false, focused: false, pointerDown: false });
        toastContainer.addEventListener('mouseenter', () => {
            this._pointerFocusState.get(toastContainer)!.hovering = true;
            this._syncPauseState(toastContainer, id);
        });
        toastContainer.addEventListener('mouseleave', () => {
            this._pointerFocusState.get(toastContainer)!.hovering = false;
            this._syncPauseState(toastContainer, id);
        });
        // Marks the *next* focusin as pointer-driven (a click, not Tab) so it can be excluded
        // from `focused` below - see `_pointerFocusState`'s comment.
        toastContainer.addEventListener('mousedown', () => {
            this._pointerFocusState.get(toastContainer)!.pointerDown = true;
        });
        // `focusin`/`focusout` bubble, so one pair of listeners on the
        // container covers the row and every focusable thing inside it
        // (close button, action buttons, the details toggle). `focusout`
        // only counts as "unfocused" once focus actually leaves the
        // container - checking `relatedTarget` - so tabbing between two
        // buttons in the same toast doesn't briefly resume the timer.
        toastContainer.addEventListener('focusin', () => {
            const pointer = this._pointerFocusState.get(toastContainer)!;
            const viaPointer = pointer.pointerDown;
            pointer.pointerDown = false;
            if (!viaPointer) pointer.focused = true;
            this._syncPauseState(toastContainer, id);
        });
        toastContainer.addEventListener('focusout', (e: FocusEvent) => {
            if (e.relatedTarget instanceof Node && toastContainer.contains(e.relatedTarget)) return;
            this._pointerFocusState.get(toastContainer)!.focused = false;
            this._syncPauseState(toastContainer, id);
        });
        // Picks up the page's *current* visibility immediately, rather than
        // waiting for the next `visibilitychange` - e.g. a toast spawned by
        // a background task while the tab is already hidden starts paused
        // instead of silently counting down unseen.
        this._syncPauseState(toastContainer, id);

        return id;
    }

    /**
     * Dismisses a toast. `reason` (see `ToastCloseReason`) is passed to `onClose` and the
     * `'close'`/`'remove'` [lifecycle events](docs/guide/lifecycle.md#lifecycle-events) - every
     * internal call site (click, timeout, eviction, `promise()`) passes its own real reason;
     * `'programmatic'` is only the default for a direct call that doesn't specify one.
     *
     * If focus is currently inside this toast (its row, an action button, the details toggle,
     * ...), it's redirected to the next toast in the same stack (or the previous one, if this
     * was the last) before the exit animation starts, instead of silently falling out to
     * `<body>` once the element is removed - see #42. A no-op when focus is elsewhere.
     */
    removeToast(id: string, reason: ToastCloseReason = 'programmatic'): void {
        const toastContainer = document.getElementById(id);
        if (!toastContainer) return;
        if (toastContainer.classList.contains('brents-toasts-hiding')) return;
        // A same-position instance (BOTTOM_CENTER by default) can share a
        // physical snackbar with other Toasts instances, so `id` may belong
        // to a toast this instance never created - delegate to whichever
        // instance actually owns it so its own onClose/timer/animation state
        // (not this instance's, which would simply miss) is what runs.
        const owner = this._ownerOf(toastContainer);
        if (owner !== this) {
            owner.removeToast(id, reason);
            return;
        }

        // Guards against dismissing a toast before it's been visible for `minVisibleDuration` -
        // doesn't apply to 'timeout' (already governed by `duration` itself) or 'evicted'
        // (`maxToasts` capacity has to be freed immediately, or a newly-shown toast could push
        // the visible count above the configured cap). A premature attempt plays a `SHAKE_LR` as
        // feedback and is deferred (not dropped) until the remaining time passes, so the
        // dismissal still happens rather than being silently swallowed.
        if (reason !== 'timeout' && reason !== 'evicted') {
            const state = this._toastState.get(toastContainer);
            const shownAt = this._shownAt.get(toastContainer);
            if (state && shownAt !== undefined && state.minVisibleDuration > 0) {
                const remaining = state.minVisibleDuration - (Date.now() - shownAt);
                if (remaining > 0) {
                    this.playToastTransition(id, ToastTransition.SHAKE_LR);
                    if (!this._pendingMinVisibleRemoval.has(toastContainer)) {
                        const timeoutId = setTimeout(() => {
                            this._pendingMinVisibleRemoval.delete(toastContainer);
                            this.removeToast(id, reason);
                        }, remaining);
                        this._pendingMinVisibleRemoval.set(toastContainer, timeoutId);
                    }
                    return;
                }
            }
        }
        const pendingRemoval = this._pendingMinVisibleRemoval.get(toastContainer);
        if (pendingRemoval) {
            clearTimeout(pendingRemoval);
            this._pendingMinVisibleRemoval.delete(toastContainer);
        }

        const parent = toastContainer.parentElement;
        this._redirectFocusFromDismissedToast(toastContainer, parent);

        const onClose = this._onCloseCallbacks.get(toastContainer);
        this._onCloseCallbacks.delete(toastContainer);
        if (onClose) {
            try {
                onClose(reason);
            } catch (err) {
                console.warn('[brents-toasts] a toast\'s onClose threw:', err);
            }
        }
        this._emit('close', { id, reason });

        const timer = this._timers.get(toastContainer);
        if (timer?.timeoutId) clearTimeout(timer.timeoutId);
        this._timers.delete(toastContainer);
        this._syncProgressBar(toastContainer);
        this._toastState.delete(toastContainer);

        const animationDef = this._toastAnimations.get(toastContainer) ?? getToastAnimation(ToastAnimation.SLIDE)!;
        const edge = parent ? edgeFor(parent) : 'bottom';

        toastContainer.classList.add('brents-toasts-hiding');
        animationDef.exit({ container: toastContainer, edge });
        // Reposition the remaining toasts now, in parallel with the exit
        // animation, instead of waiting for this one to finish disappearing.
        // The exiting toast is what's causing this reflow, so its own
        // transition (not each sibling's) governs how they move out of the
        // way - see applyOffset in ToastStacking.ts.
        if (parent) recalculatePositions(parent, animationDef.containerTransition, this.config.gap);

        setTimeout(() => {
            toastContainer.remove();
            this._resizeObservers.get(toastContainer)?.disconnect();
            this._resizeObservers.delete(toastContainer);
            this._toastAnimations.delete(toastContainer);
            if (parent) recalculatePositions(parent, animationDef.containerTransition, this.config.gap);
            this._emit('remove', { id, reason });
        }, animationDef.exitDurationMs);
    }

    /**
     * Updates an already-shown toast in place - same option shape as `showToast`'s
     * `options` (plus `message`, since that's normally the separate first argument),
     * applied as a patch: only the keys present in `update` change, everything else
     * about the toast is left exactly as it was. No-op if `id` doesn't exist.
     *
     * `buttons`/`details`/`theme` are whole-object replacements (unlike the
     * `theme` key-by-key merge `showToast`'s initial resolve does against
     * `configure()`'s default) - see `addToastButton`/`removeToastButton`/
     * `addToastDetail`/`removeToastDetail` for appending or index-based
     * insertion/removal without reconstructing the array yourself.
     * `position`/`animation`/`removeOtherToasts`/`reverseOrder` are accepted for
     * shape-compatibility with `ToastOptions` but don't describe a meaningful
     * post-creation change, so they're no-ops here.
     *
     * Fires the `'update'` event (see `on()`/`ToastEventMap`) once, with `update` unmodified -
     * including for the internal `updateToast` calls `promise()` makes for its success/error/
     * timeout outcomes. Not fired if `id` doesn't exist (nothing was actually updated).
     */
    updateToast(id: string, update: ToastUpdateOptions): void {
        const toastContainer = document.getElementById(id);
        if (!toastContainer) return;
        const owner = this._ownerOf(toastContainer);
        if (owner !== this) {
            owner.updateToast(id, update);
            return;
        }
        const prev = this._toastState.get(toastContainer);
        if (!prev) return;

        const toast = toastContainer.querySelector<HTMLElement>('.brents-toasts-toast');
        const toastRow = toastContainer.querySelector<HTMLElement>('.brents-toasts-toast-row');
        const toastClose = toastContainer.querySelector<HTMLElement>('.brents-toasts-toast-close');
        const toastContent = toastContainer.querySelector<HTMLElement>('.brents-toasts-toast-content');
        if (!toast || !toastRow || !toastClose || !toastContent) return;

        const state: ToastState = { ...prev, ...update };
        // Opt-in (`ToastsConfig.autoDetectSeverity`) - only when this patch sets `color` without
        // also setting `severity`, so an explicit `severity` in the same patch still always wins
        // outright, same precedence `_resolveOptions` already gives it at creation time.
        if ('color' in update && !('severity' in update) && typeof update.color === 'string') {
            const detected = this._detectSeverityForColor(update.color);
            if (detected !== undefined) state.severity = detected;
        }
        this._toastState.set(toastContainer, state);

        const hasVisualChange =
            'message' in update || 'title' in update || 'titleMode' in update || 'allowHtml' in update || 'allowLineBreaks' in update ||
            'color' in update || 'severity' in update || 'theme' in update || 'progress' in update || 'icon' in update ||
            'buttons' in update || 'details' in update || 'detailsLabel' in update || 'detailsHideLabel' in update;

        const applyVisuals = () => {
            if ('message' in update || 'title' in update || 'titleMode' in update || 'allowHtml' in update || 'allowLineBreaks' in update) {
                applyContent(toastContent, state.message, state);
            }
            // `severity` alone (no `color` in this patch) still re-derives role/aria-live - the two
            // are independent axes (see `ToastOptions.severity`), so a severity-only update changes
            // meaning without touching the toast's current look, same as a color-only update changes
            // the look without touching meaning.
            if ('color' in update || 'severity' in update || 'theme' in update) applyColor(toastClose, toast, state.color, state.severity, state.theme);
            if ('progress' in update) {
                // An explicit new `progress` config is a real config swap (mode,
                // position, height, ...), so a full rebuild (same as creation)
                // is correct here - including resetting `value` to whatever the
                // new config says.
                this._setProgressConfig(toastContainer, applyProgress(toast, state.progress, state.color, this._getTranslations()));
                this._syncProgressBar(toastContainer);
            } else if ('color' in update) {
                // progress.color defaults to "reuse the toast's own color", so a
                // color-only update still needs to re-sync a bar using that
                // default - but by patching the existing fill's background in
                // place, not by rebuilding the bar's DOM via applyProgress.
                // A rebuild replaces the fill element itself, which would snap
                // any in-flight setToastProgress animation straight to its
                // target instead of animating there (the fresh element starts
                // already at the target value, so the transition _syncProgressBar
                // applies right after has nothing to animate from).
                const cfg = this._progressConfig.get(toastContainer);
                const p = state.progress === true || !state.progress ? undefined : state.progress;
                if (cfg && p?.color === undefined) {
                    cfg.color = state.color;
                    const fill = toastContainer.querySelector<HTMLElement>('.brents-toasts-toast-progress-fill');
                    if (fill) fill.style.background = cfg.color;
                }
            }
            if ('buttons' in update || 'details' in update || 'detailsLabel' in update || 'detailsHideLabel' in update || 'allowLineBreaks' in update) {
                renderActions(toastRow, toast, state, id, this._getTranslations(), (toastId) => this.resetToastTimer(toastId));
            }
            if ('icon' in update) applyIcon(toastRow, toastContent, this._resolveIcon(state.icon));
        };

        if (update.transition && hasVisualChange) {
            const transitionDef = getToastTransition(this._resolveTransition(update.transition))!;
            this._recordTransition(toastContainer, transitionDef);
            transitionDef.run(toast, applyVisuals);
        } else {
            applyVisuals();
        }

        if ('data' in update) this.setToastData(id, update.data);
        if ('onClose' in update) {
            if (update.onClose) this._onCloseCallbacks.set(toastContainer, update.onClose);
            else this._onCloseCallbacks.delete(toastContainer);
        }
        if ('closable' in update || 'dismissOnClick' in update) {
            this._applyClosableAttrs(toastRow, !!state.closable, state.dismissOnClick, this._getTranslations());
        }
        if ('layout' in update || 'modifiers' in update) this._applyLayoutAttrs(toast, state.layout, state.modifiers);
        if ('duration' in update) {
            if (state.duration <= 0) {
                this.removeToastTimer(id);
            } else if (this._timers.get(toastContainer)) {
                this.resetToastTimer(id, state.duration);
            } else {
                this._startToastTimer(toastContainer, state.duration);
            }
        }
        // `pauseOnHover`/`pauseOnPageHidden` need no DOM change - the hover/
        // focus/visibilitychange listeners set up in `showToast`/`_init`
        // already read them live from `_toastState` on every
        // mouseenter/mouseleave/focusin/focusout/visibilitychange, so
        // updating the stored state above is enough.

        this._emit('update', { id, update });
    }

    /**
     * Plays a transition animation on `id`'s toast card in place, without changing any
     * content - e.g. to draw attention back to a toast that's still waiting on the user
     * (a `SHAKE_LR`) independent of any `updateToast` patch. Same named transitions as
     * `ToastOptions.transition`/`updateToast` (`ToastTransition.FADE`, `SHAKE_LR`, or a
     * name registered via `registerToastTransition`) - `NONE` is a no-op, same as
     * `updateToast`. No-op if `id` doesn't exist.
     */
    playToastTransition(id: string, transition: ToastTransitionValue): void {
        const toastContainer = document.getElementById(id);
        if (!toastContainer) return;
        const owner = this._ownerOf(toastContainer);
        if (owner !== this) return owner.playToastTransition(id, transition);
        const toast = toastContainer.querySelector<HTMLElement>('.brents-toasts-toast');
        if (!toast) return;
        const transitionDef = getToastTransition(this._resolveTransition(transition))!;
        this._recordTransition(toastContainer, transitionDef);
        transitionDef.run(toast, () => {});
    }

    // Records when a transition with a known `durationMs` started, for `getToastState()`'s
    // `transitioning` field to compute against - see `_transitionState`. No-op for `NONE`/a
    // custom transition that doesn't set `durationMs`.
    private _recordTransition(toastContainer: HTMLElement, transitionDef: ToastTransitionDefinition): void {
        if (!transitionDef.durationMs) return;
        this._transitionState.set(toastContainer, { startedAt: Date.now(), durationMs: transitionDef.durationMs });
    }

    /** Appends (or, with `index`, inserts) one button into `id`'s `buttons` - same as passing a
     *  full new array to `updateToast(id, { buttons })`, but without needing the current array. */
    addToastButton(id: string, button: ToastButton, index?: number): void {
        const state = this._getState(id);
        if (!state) return;
        const buttons = state.buttons ? [...state.buttons] : [];
        buttons.splice(index === undefined ? buttons.length : Math.max(0, Math.min(index, buttons.length)), 0, button);
        this.updateToast(id, { buttons });
    }

    /** Removes the button at `index` from `id`'s `buttons`. No-op if `id`/`index` don't exist. */
    removeToastButton(id: string, index: number): void {
        const state = this._getState(id);
        if (!state?.buttons) return;
        const buttons = [...state.buttons];
        buttons.splice(index, 1);
        this.updateToast(id, { buttons });
    }

    /** Appends (or, with `index`, inserts) one detail line into `id`'s `details` - same as passing
     *  a full new array to `updateToast(id, { details })`, but without needing the current array. */
    addToastDetail(id: string, detail: string | ToastDetailItem, index?: number): void {
        const state = this._getState(id);
        if (!state) return;
        const details = state.details ? [...state.details] : [];
        details.splice(index === undefined ? details.length : Math.max(0, Math.min(index, details.length)), 0, detail);
        this.updateToast(id, { details });
    }

    /** Removes the detail line at `index` from `id`'s `details`. No-op if `id`/`index` don't exist. */
    removeToastDetail(id: string, index: number): void {
        const state = this._getState(id);
        if (!state?.details) return;
        const details = [...state.details];
        details.splice(index, 1);
        this.updateToast(id, { details });
    }

    /**
     * Pauses `id`'s auto-dismiss countdown, remembering the time left so a later
     * `resumeToastTimer` continues from where it left off instead of restarting. Built-in
     * hover/focus-to-pause (see `pauseOnHover`) and page-hidden-to-pause (see
     * `pauseOnPageHidden`) are independent pause "reasons" of their own - call this yourself for
     * other pause triggers (e.g. while a related modal/dropdown is open), and it won't be
     * silently undone by (or silently undo) hover/focus/page-hidden pausing for the same toast;
     * every active reason has to release before the countdown actually resumes, same as hover
     * and focus already do between themselves.
     * No-op for a sticky toast (`duration: 0`) - it has no timer to pause - and for a toast
     * that's already paused for this reason. Fires the `'pause'` event (see `on()`) only the
     * first time any reason actually stops the countdown, not for a no-op or a reason added on
     * top of an already-paused toast.
     */
    pauseToastTimer(id: string): void {
        const el = document.getElementById(id);
        if (!el) return;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.pauseToastTimer(id);
        const state = this._timers.get(el);
        if (!state || state.manualPaused) return;
        state.manualPaused = true;
        this._applyPauseState(el, id);
    }

    /**
     * Clears `id`'s manual pause reason, resuming the auto-dismiss countdown from wherever
     * `pauseToastTimer` left it - but only once every other active pause reason (hover/focus via
     * `pauseOnHover`, or `pauseOnPageHidden`) has also released; a toast that's still hovered or
     * focused stays paused until the mouse leaves/focus moves away, then resumes automatically.
     * No-op for a sticky toast and for one that isn't manually paused - in particular, hovering
     * and un-hovering a sticky toast never starts a timer on it, since it never had timer state
     * to begin with (see `ToastTimerState`). Fires the `'resume'` event (see `on()`) only when
     * this actually restarts the countdown, not when another reason keeps it paused.
     */
    resumeToastTimer(id: string): void {
        const el = document.getElementById(id);
        if (!el) return;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.resumeToastTimer(id);
        const state = this._timers.get(el);
        if (!state || !state.manualPaused) return;
        state.manualPaused = false;
        this._applyPauseState(el, id);
    }

    /**
     * Resets `id`'s auto-dismiss countdown back to its full duration - or `newDuration`, if
     * given, which also becomes the new "full" duration for any future `resetToastTimer(id)`
     * call. Restarts the countdown immediately if it's currently running, or just refills the
     * remaining time if it's paused (stays paused until `resumeToastTimer`). No-op for a
     * sticky toast - there's no timer to reset, and this deliberately won't turn a sticky
     * toast into a timed one; pass `duration` at `showToast()` time for that instead.
     */
    resetToastTimer(id: string, newDuration?: number): void {
        const el = document.getElementById(id);
        if (!el) return;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.resetToastTimer(id, newDuration);
        const state = this._timers.get(el);
        if (!state) return;
        if (newDuration !== undefined) state.duration = newDuration;
        state.remaining = state.duration;
        if (state.startedAt !== null) {
            if (state.timeoutId) clearTimeout(state.timeoutId);
            state.startedAt = Date.now();
            state.timeoutId = setTimeout(() => this.removeToast(id, 'timeout'), state.remaining);
        }
        this._syncProgressBar(el);
    }

    /**
     * Adds `ms` (negative to shrink instead) to `id`'s remaining auto-dismiss time.
     * Rescheduled immediately if the timer's running, or just applied to the stored
     * remaining time if it's paused. Also raises the stored full `duration` to match whenever
     * this pushes `remaining` past it, so a `progress` bar's elapsed-fraction math always has an
     * accurate "full" reference to measure against instead of clamping at "fully unelapsed" for
     * however long `remaining` stays above the old duration. No-op for a sticky toast.
     */
    extendToastTimer(id: string, ms: number): void {
        const el = document.getElementById(id);
        if (!el) return;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.extendToastTimer(id, ms);
        const state = this._timers.get(el);
        if (!state) return;
        state.remaining = Math.max(0, state.remaining + ms);
        state.duration = Math.max(state.duration, state.remaining);
        if (state.startedAt !== null) {
            if (state.timeoutId) clearTimeout(state.timeoutId);
            state.startedAt = Date.now();
            state.timeoutId = setTimeout(() => this.removeToast(id, 'timeout'), state.remaining);
        }
        this._syncProgressBar(el);
    }

    /**
     * Cancels `id`'s auto-dismiss timer entirely and makes it sticky from now on - same as if
     * it had been shown with `duration: 0`. Every other timer method becomes a no-op for it
     * afterwards, same as for any sticky toast.
     */
    removeToastTimer(id: string): void {
        const el = document.getElementById(id);
        if (!el) return;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.removeToastTimer(id);
        const state = this._timers.get(el);
        if (!state) return;
        if (state.timeoutId) clearTimeout(state.timeoutId);
        this._timers.delete(el);
        this._syncProgressBar(el);
    }

    /**
     * Reads `id`'s current auto-dismiss countdown as a snapshot - `{ duration, remaining, paused }` -
     * computed fresh from this call, not a live-updating value. Returns `null` if `id` doesn't exist
     * or is sticky (`duration: 0`); there's no countdown to report for either. Useful for surfacing
     * "closes in Ns" to the user, or deciding whether an action still has time to run before the toast
     * disappears on its own.
     */
    getToastTimer(id: string): ToastTimerInfo | null {
        const el = document.getElementById(id);
        if (!el) return null;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.getToastTimer(id);
        const state = this._timers.get(el);
        if (!state) return null;
        const { startedAt } = state;
        const remaining = startedAt === null ? state.remaining : Math.max(0, state.remaining - (Date.now() - startedAt));
        return { duration: state.duration, remaining, paused: startedAt === null };
    }

    /**
     * Reads back arbitrary data attached to `id` - via `data` at `showToast()`/`ToastBuilder.withData()`
     * time, or a later `setToastData` call. Meant for a single shared `onClick` (e.g. on every "Undo"
     * button, reused across toasts instead of a bespoke closure per toast) to look up what the specific
     * toast it was called on actually represents, using nothing but the `id` that `onClick` already
     * receives. Returns `undefined` if `id` doesn't exist or has no data attached. Purely a bookkeeping
     * convenience for the consumer - never rendered or read internally.
     */
    getToastData<T = unknown>(id: string): T | undefined {
        const el = document.getElementById(id);
        if (!el) return undefined;
        const owner = this._ownerOf(el);
        return owner !== this ? owner.getToastData<T>(id) : (this._data.get(el) as T | undefined);
    }

    /**
     * Reads back `id`'s full current state as a fresh snapshot (see `ToastStateInfo`) - its
     * currently-resolved options (reflecting any `updateToast` patches applied since creation,
     * not just the original `showToast()` call) and `message`, plus what's happening to it right
     * now: `timer` (same as `getToastTimer(id)`), `detailsOpen`, `transitioning` (an
     * `updateToast`/`playToastTransition` transition currently playing), and `inStepAction` (a
     * `stepButton()`/`detailsCopyButton()` past its first step, or any button disabled - including
     * `confirmButton()`'s pending `onConfirm`). Computed fresh
     * on every call, not a live-updating value - like `getToastTimer`, `timer`/`transitioning`
     * can be stale moments after this call returns. Returns `null` if `id` doesn't exist.
     */
    getToastState(id: string): ToastStateInfo | null {
        const el = document.getElementById(id);
        if (!el) return null;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.getToastState(id);
        const state = this._toastState.get(el);
        if (!state) return null;

        const detailsOpen = el.querySelector('.brents-toasts-toast-details')?.classList.contains('brents-toasts-open') ?? false;

        const transition = this._transitionState.get(el);
        const transitioning = transition !== undefined && Date.now() - transition.startedAt < transition.durationMs;

        let inStepAction = false;
        el.querySelectorAll<HTMLButtonElement>('.brents-toasts-toast-action').forEach((btn) => {
            if (isStepButtonActive(btn)) inStepAction = true;
        });

        return { ...state, timer: this.getToastTimer(id), detailsOpen, transitioning, inStepAction };
    }

    /**
     * Attaches (or replaces) arbitrary data on an already-shown toast - the same slot `data` at
     * `showToast()` time fills, for setting or updating it after creation (e.g. once an async step
     * resolves the real payload a button's shared handler should act on).
     *
     * Not a good general-purpose state store: reaching into a specific toast by `id` to mutate its
     * data couples your logic to that one toast surviving on screen, and doesn't compose (nothing
     * stops two callers from clobbering the same toast's data). Prefer owning the data yourself
     * (e.g. in a closure or your app's own state) and only using this for the narrow case this was
     * built for - a payload a shared button handler looks up by the `id` it already receives, like
     * the "Undo" example in `getToastData`.
     */
    setToastData<T>(id: string, data: T): void {
        const el = document.getElementById(id);
        if (!el) return;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.setToastData(id, data);
        this._data.set(el, data);
    }

    /**
     * Sets a manual progress bar's fill fraction (`0`-`1`, clamped) - only meaningful for a
     * toast whose `progress.mode` is `'manual'` (see `ToastProgressOptions.mode`); a no-op
     * otherwise, or if `id`/its progress bar don't exist. Mutates the stored config and
     * re-syncs the bar directly, without the full DOM rebuild `updateToast(id, { progress })`
     * would do, so it's cheap to call repeatedly from a frequent progress event (e.g. an
     * upload's `progress` handler, or from inside `confirmButton()`'s `onConfirm` - it already
     * receives `id`).
     */
    setToastProgress(id: string, value: number): void {
        const el = document.getElementById(id);
        if (!el) return;
        const owner = this._ownerOf(el);
        if (owner !== this) return owner.setToastProgress(id, value);
        const cfg = this._progressConfig.get(el);
        if (!cfg || cfg.mode !== 'manual') return;
        cfg.value = Math.max(0, Math.min(1, value));
        this._syncProgressBar(el);
    }

    /**
     * A ready-made "Close" action button (for the `buttons` option / `ToastBuilder.withCloseButton()`)
     * that dismisses the toast it's on, wired to this `Toasts` instance's `removeToast`.
     * `label` is a plain parameter rather than a hardcoded string - like `detailsLabel` - so it can be
     * overridden by the caller; defaults to the resolved locale's translation (see `configure()`'s
     * `locale`/`translations`).
     */
    closeButton(label?: string, className?: string): ToastButton {
        return {
            label: label ?? this._getTranslations().close,
            className,
            onClick: (_event, id) => this.removeToast(id, 'user'),
        };
    }

    /**
     * A ready-made "Copy" action button for a `ToastDetailItem.buttons` entry - copies `text` to the
     * clipboard and flashes the button's own label to `copiedLabel` for 2s. Nothing copyable is added
     * automatically; push this into a specific item's `buttons` (or every item's, via `.map()`) to opt
     * that item in, same opt-in pattern as `closeButton()`. No-ops if the Clipboard API is unavailable
     * (e.g. insecure context). `label`/`copiedLabel` are plain parameters, not hardcoded - same
     * locale-defaulting as `closeButton()`'s `label`. Also calls `resetToastTimer(id)` on click, same
     * reasoning as `confirmButton()`'s clicks - the "Copied!" flash shouldn't get cut short by the
     * toast auto-dismissing underneath it. Built on `stepButton()` - see that for the underlying
     * multi-step mechanics.
     */
    detailsCopyButton(text: string, label?: string, copiedLabel?: string, className?: string): ToastButton {
        const t = this._getTranslations();
        return this.stepButton([
            {
                label: label ?? t.copy,
                onClick: (_event, id) => {
                    this.resetToastTimer(id);
                    return !navigator.clipboard ? false : navigator.clipboard.writeText(text);
                },
            },
            { label: copiedLabel ?? t.copied, revertAfterMs: 2000 },
        ], className);
    }

    /**
     * A ready-made confirm-before-action button. Rather than relabeling just itself to
     * "Are you sure?", clicking it swaps out the *whole toast's* content: `message`/`color`
     * become `confirmMessage`/`confirmColor` and every button on the toast (this one included)
     * is replaced with a `yesLabel`/`noLabel` pair. Clicking "Yes" runs `onConfirm`; while an
     * async `onConfirm` is pending, either the toast switches to `pendingMessage`/`pendingColor`
     * (buttons cleared), or - if `pendingMessage` isn't set - every action just disables in
     * place, same as before. On success it optionally flashes `doneMessage`/`doneColor` ("Done"
     * by default; pass `doneMessage: null` to skip it) for `doneTimeoutMs`, then either restores
     * the toast's original title/message/buttons/color (`doneAction: 'restore'`, the default) or
     * dismisses the toast entirely (`doneAction: 'close'`) - useful when reverting to the
     * pre-confirm content wouldn't make sense anymore (e.g. after a delete). Clicking "No"
     * restores immediately without running anything - no revert timer needed, since the explicit
     * "No" is the revert. A rejected `onConfirm` always restores (never closes) after logging a
     * warning. Every click also calls `resetToastTimer(id)` - see that method - so the toast's
     * own auto-dismiss timer can't fire out from under the user mid-confirmation; a no-op if the
     * toast is sticky. `onConfirm` still receives the toast's `id`, so a consumer wanting a real
     * progress bar during the pending step (rather than just `pendingMessage` text) can call
     * `setToastProgress(id, value)` themselves as their own async work reports progress - see
     * `ToastProgressOptions.mode: 'manual'`. For flows that don't fit this shape at all, build
     * them directly with `updateToast()`/`stepButton()` instead.
     */
    confirmButton(
        label: string,
        onConfirm: (event: MouseEvent, id: string) => void | Promise<void>,
        options?: {
            confirmMessage?: string;
            confirmColor?: string;
            yesLabel?: string;
            noLabel?: string;
            pendingMessage?: string;
            pendingColor?: string;
            doneMessage?: string | null;
            doneColor?: string;
            doneTimeoutMs?: number;
            doneAction?: 'restore' | 'close';
            className?: string;
        }
    ): ToastButton {
        const t = this._getTranslations();
        const {
            confirmMessage = t.areYouSure,
            confirmColor,
            yesLabel = t.yes,
            noLabel = t.no,
            pendingMessage,
            pendingColor,
            doneMessage = t.done,
            doneColor,
            doneTimeoutMs = 2000,
            doneAction = 'restore',
            className,
        } = options ?? {};

        return {
            label,
            className,
            onClick: (_event, id) => {
                this.resetToastTimer(id);
                const original = this._getState(id);
                if (!original) return;

                const restore = (): void => {
                    this.updateToast(id, {
                        title: original.title,
                        message: original.message,
                        buttons: original.buttons,
                        color: original.color,
                    });
                };
                const settle = (): void => {
                    if (doneAction === 'close') this.removeToast(id, 'user');
                    else restore();
                };

                const yesButton: ToastButton = {
                    label: yesLabel,
                    onClick: (event, confirmId) => {
                        this.resetToastTimer(confirmId);

                        const finish = (): void => {
                            if (doneMessage) {
                                const doneUpdate: ToastUpdateOptions = { message: doneMessage, buttons: [] };
                                if (doneColor !== undefined) doneUpdate.color = doneColor;
                                this.updateToast(confirmId, doneUpdate);
                                setTimeout(settle, doneTimeoutMs);
                            } else {
                                settle();
                            }
                        };
                        const fail = (err: unknown): void => {
                            console.warn('[brents-toasts] confirmButton\'s onConfirm rejected:', err);
                            restore();
                        };

                        let result: void | Promise<void>;
                        try {
                            result = onConfirm(event, confirmId);
                        } catch (err) {
                            fail(err);
                            return;
                        }
                        if (result instanceof Promise) {
                            const pendingUpdate: ToastUpdateOptions = {};
                            if (pendingColor !== undefined) pendingUpdate.color = pendingColor;
                            if (pendingMessage !== undefined) {
                                pendingUpdate.message = pendingMessage;
                                pendingUpdate.buttons = [];
                            }
                            if (Object.keys(pendingUpdate).length > 0) this.updateToast(confirmId, pendingUpdate);
                            if (pendingMessage === undefined) {
                                // Disable every action on the toast (not just this button)
                                // while onConfirm is pending, so "No" can't race a running confirm.
                                (event.currentTarget as HTMLButtonElement).closest<HTMLElement>('.brents-toasts-toast-actions')
                                    ?.querySelectorAll('button')
                                    .forEach((b) => { b.disabled = true; });
                            }
                            result.then(finish).catch(fail);
                        } else {
                            finish();
                        }
                    },
                };

                const noButton: ToastButton = {
                    label: noLabel,
                    onClick: (_event, cancelId) => {
                        this.resetToastTimer(cancelId);
                        restore();
                    },
                };

                const confirmUpdate: ToastUpdateOptions = { message: confirmMessage, buttons: [yesButton, noButton] };
                if (confirmColor !== undefined) confirmUpdate.color = confirmColor;
                this.updateToast(id, confirmUpdate);
            },
        };
    }

    /**
     * The general-purpose primitive behind `detailsCopyButton()` - builds a button whose `onClick`
     * walks through `steps` in order (each with its own label, optional `onClick`, and optional
     * auto-revert), for custom multi-step flows (temporary feedback, a guarded action, or anything
     * else with more than one click-driven state) that don't need the whole-toast content swap
     * `confirmButton()` does. See `ToastButtonStep` for the per-step options. Lives on `Toasts` (not
     * a free function) for discoverability/symmetry with `closeButton()`, even though - unlike
     * `closeButton()` - it doesn't need this instance.
     */
    stepButton(steps: ToastButtonStep[], className?: string): ToastButton {
        return createStepButton(steps, className);
    }

    /**
     * Ties a toast to a `Promise`'s lifecycle - shows `messages.loading` right away (forced
     * sticky, `duration: 0`, since there's nothing sensible to auto-dismiss into while the
     * promise is still pending), then patches that same toast to `messages.success`/
     * `messages.error` via `updateToast` once `promise` settles, defaulting the outcome's
     * `severity` to `ToastSeverity.SUCCESS`/`.ERROR` (and its `color` to
     * `config.colors.SUCCESS`/`.ERROR` accordingly - see `ToastsConfig.colors`) unless
     * overridden. Each of
     * `loading`/`success`/`error` is a plain message (`string`/`Node`, shorthand for
     * `{ message }`), a full `ToastUpdateOptions` patch, or - for `success`/`error` - a
     * function of the resolved value/rejection reason returning either, for outcome messages
     * that depend on the result (e.g. echoing the error). Omit `success`/`error` to just
     * dismiss the toast on that outcome instead of showing one. `options` is shared
     * `ToastOptions` applied under the loading toast and both outcomes alike (`position`,
     * `closable`, `theme`, ...); per-state entries in `messages` win over it. Set `transition:
     * ToastTransition.FADE`/`SHAKE_LR` (on `options`, or per-outcome in `messages.success`/
     * `error` - e.g. fade on success but shake on error) to animate the loading→success/error
     * swap instead of an instant jump - see `ToastOptions.transition`.
     *
     * `options.timeout` (falling back to `configure()`'s `promiseTimeout`, default disabled)
     * bounds how long the loading toast is allowed to stay sticky: if `promise` hasn't settled
     * within `timeout` ms, the toast is patched to `messages.timeout` (same shapes as
     * `success`/`error`, but with no resolved value/reason to pass through - just a plain
     * message/patch/thunk) instead, defaulting to `ToastSeverity.WARNING`/`config.colors.WARNING`,
     * or dismissed if
     * `messages.timeout` is omitted. `promise` itself is untouched either way - a timeout only
     * changes what the *toast* shows; if `promise` later settles anyway, that's ignored, since
     * the toast has already moved on. `0`/omitted disables the timeout entirely (the pre-#33
     * behavior - the loading toast waits indefinitely).
     * Returns
     * `promise` itself, unchanged, so it still resolves/rejects and can be `await`ed/chained
     * normally - turning a rejection into an `error` toast here doesn't count as handling it
     * for `promise` itself, so callers still need their own `.catch`/try-catch around it to
     * avoid an unhandled rejection.
     */
    promise<T>(
        promise: Promise<T>,
        messages: {
            loading: string | Node | ToastUpdateOptions;
            success?: string | Node | ToastUpdateOptions | ((data: T) => string | Node | ToastUpdateOptions);
            error?: string | Node | ToastUpdateOptions | ((err: unknown) => string | Node | ToastUpdateOptions);
            timeout?: string | Node | ToastUpdateOptions | (() => string | Node | ToastUpdateOptions);
        },
        options?: ToastPromiseOptions
    ): Promise<T> {
        // Resolved once per call - `true` is shorthand for the full built-in set, a partial
        // object only supplies the outcomes given, and unset/`false` (the default) means no
        // promise()-specific icon at all - see ToastsConfig.promiseIcons.
        const promiseIconsCfg = this.config.promiseIcons;
        const promiseIcons = promiseIconsCfg === true
            ? { pending: ToastIcon.SPINNER, success: ToastIcon.SUCCESS, error: ToastIcon.ERROR, timeout: ToastIcon.WARNING }
            : promiseIconsCfg || {};

        const loading = this._resolvePromiseMessage<void>(messages.loading);
        const id = this.showToast(loading.message ?? '', { icon: promiseIcons.pending, ...options, ...loading, duration: 0 });

        let settled = false;
        const timeoutMs = options?.timeout ?? this.config.promiseTimeout;
        const timeoutId = timeoutMs > 0 ? setTimeout(() => {
            settled = true;
            if (messages.timeout === undefined) { this.removeToast(id, 'promise'); return; }
            const update = this._resolvePromiseMessage(messages.timeout);
            this.updateToast(id, { icon: promiseIcons.timeout, severity: ToastSeverity.WARNING, color: this.config.colors.WARNING, duration: this.config.duration, ...options, ...update });
        }, timeoutMs) : undefined;

        promise.then(
            (data) => {
                if (settled) return;
                if (timeoutId !== undefined) clearTimeout(timeoutId);
                if (messages.success === undefined) { this.removeToast(id, 'promise'); return; }
                const update = this._resolvePromiseMessage(messages.success, data);
                this.updateToast(id, { icon: promiseIcons.success, severity: ToastSeverity.SUCCESS, color: this.config.colors.SUCCESS, duration: this.config.duration, ...options, ...update });
            },
            (err) => {
                if (settled) return;
                if (timeoutId !== undefined) clearTimeout(timeoutId);
                if (messages.error === undefined) { this.removeToast(id, 'promise'); return; }
                const update = this._resolvePromiseMessage(messages.error, err);
                this.updateToast(id, { icon: promiseIcons.error, severity: ToastSeverity.ERROR, color: this.config.colors.ERROR, duration: this.config.duration, ...options, ...update });
            }
        );

        return promise;
    }

    /**
     * Dismisses every currently visible toast, across all positions/snackbars -
     * each one animates out via `removeToast` rather than vanishing instantly.
     * Queries the DOM directly rather than iterating `this.snackbars`, since a
     * same-position instance (BOTTOM_CENTER by default) may share a physical
     * snackbar this instance never itself created/discovered - `removeToast`
     * still delegates each toast to its real owning instance either way.
     */
    removeAllToasts(): void {
        document.querySelectorAll<HTMLElement>('.brents-toasts-snackbar').forEach(snackbar => {
            Array.from(snackbar.children).forEach(child => this.removeToast(child.id));
        });
    }

    /**
     * Dismisses every currently visible toast whose `ToastOptions.source` equals `source`,
     * across all positions/snackbars - each one animates out via `removeToast` rather than
     * vanishing instantly. Toasts with no `source` set are never matched. Same DOM-querying
     * approach as `removeAllToasts` (see there) so it also reaches same-source toasts created
     * by a different page-scoped `Toasts` instance sharing a physical snackbar.
     */
    clearBySource(source: string): void {
        document.querySelectorAll<HTMLElement>('.brents-toasts-snackbar').forEach(snackbar => {
            Array.from(snackbar.children).forEach(child => {
                if (this._getState(child.id)?.source === source) this.removeToast(child.id);
            });
        });
    }

    /**
     * Returns the ids of every currently-visible toast (not yet exiting) across all snackbars -
     * or just those at `position` when given. Follows the same DOM-querying approach as
     * `removeAllToasts`/`clearBySource` (queries `.brents-toasts-snackbar` nodes directly rather than
     * iterating `this.snackbars`), so it also sees toasts created by a different same-position
     * `Toasts` instance sharing a physical snackbar.
     *
     * Excludes containers with the `brents-toasts-hiding` class (exit-animating toasts that are on their
     * way out but not yet removed from the DOM). Pass any returned id to
     * `getToastState`/`updateToast`/`removeToast`/etc. - all delegate to whichever instance
     * actually owns the toast, same as those methods already do.
     */
    getVisibleToastIds(position?: ToastPositionValue): string[] {
        const ids: string[] = [];
        document.querySelectorAll<HTMLElement>('.brents-toasts-snackbar').forEach(snackbar => {
            if (position !== undefined && snackbar.dataset.position !== position) return;
            Array.from(snackbar.children).forEach(child => {
                if (!child.classList.contains('brents-toasts-hiding')) ids.push(child.id);
            });
        });
        return ids;
    }

    // Shared by `promise()` for `loading`/`success`/`error` - each of which accepts a bare
    // message, a full `ToastUpdateOptions` patch, or (for success/error) a function of the
    // settled value/reason. Normalizes all three shapes down to a patch object.
    private _resolvePromiseMessage<T>(
        value: string | Node | ToastUpdateOptions | ((arg: T) => string | Node | ToastUpdateOptions),
        arg?: T
    ): ToastUpdateOptions {
        let resolved: string | Node | ToastUpdateOptions;
        if (typeof value === 'function') {
            try {
                resolved = value(arg as T);
            } catch (err) {
                console.warn('[brents-toasts] a promise() message resolver threw:', err);
                return {};
            }
        } else {
            resolved = value;
        }
        return typeof resolved === 'string' || resolved instanceof Node ? { message: resolved } : resolved;
    }

    private _getState(id: string): ToastState | undefined {
        const el = document.getElementById(id);
        if (!el) return undefined;
        const owner = this._ownerOf(el);
        return owner !== this ? owner._getState(id) : this._toastState.get(el);
    }

    // A same-position instance (BOTTOM_CENTER by default) can share a physical
    // snackbar with other Toasts instances, so any `id` handed to a public
    // method may belong to a toast this instance never created - its state
    // (timers, data, `_toastState`, ...) lives in the owning instance's own
    // WeakMaps, not this one's. Every method that reads/writes per-toast
    // state must resolve the true owner via this and delegate if it isn't
    // `this`, the same way `removeToast` does. Falls back to `this` only for
    // a toast somehow untracked (shouldn't happen - every toast is recorded
    // in `toastOwners` at creation in `showToast`).
    private _ownerOf(el: HTMLElement): Toasts {
        return toastOwners.get(el) ?? this;
    }

    // Stores (or clears) `toastContainer`'s resolved progress config -
    // shared by showToast/updateToast right after calling applyProgress(),
    // which returns `undefined` when `progress` is falsy.
    private _setProgressConfig(toastContainer: HTMLElement, cfg: ResolvedProgress | undefined): void {
        if (cfg) this._progressConfig.set(toastContainer, cfg);
        else this._progressConfig.delete(toastContainer);
    }

    // The single place that reconciles the progress bar's visual state with
    // `_timers`'s current duration/remaining/startedAt. Called after every
    // mutation of that state (start/pause/resume/reset/extend/remove) and
    // right after _applyProgress rebuilds the bar. No-op if the toast never
    // opted into `progress`; hides the bar (without discarding its config)
    // whenever there's no live timer - same "no timer = safe no-op" rule
    // sticky toasts already rely on elsewhere, so it also transparently covers
    // updateToast turning a sticky toast into a timed one later.
    private _syncProgressBar(toastContainer: HTMLElement): void {
        const cfg = this._progressConfig.get(toastContainer);
        if (!cfg) return; // opt-in feature - zero cost for toasts without it

        const wrap = toastContainer.querySelector<HTMLElement>('.brents-toasts-toast-progress');
        const fill = wrap?.querySelector<HTMLElement>('.brents-toasts-toast-progress-fill');
        if (!wrap || !fill) return;

        if (cfg.mode === 'manual') {
            // Entirely decoupled from `_timers` - never hides for lack of a
            // running countdown (unlike 'fill'/'drain' below), since a manual
            // bar is meant to reflect the consumer's own `setToastProgress`
            // calls even on a sticky (`duration: 0`) toast.
            wrap.style.display = '';
            fill.style.transition = 'transform 150ms linear';
            fill.style.transform = `scaleX(${cfg.value})`;
            setProgressAriaValue(wrap, cfg.value);
            return;
        }

        const timer = this._timers.get(toastContainer);
        if (!timer) {
            wrap.style.display = 'none';
            return;
        }
        wrap.style.display = '';

        const { duration, remaining, startedAt } = timer;
        // duration<=0 guard: resetToastTimer(id, 0) can leave a transient
        // _timers entry with duration 0 (about to fire via setTimeout(...,0)) -
        // treat as "fully elapsed" instead of dividing by zero.
        const elapsedFraction = duration > 0 ? 1 - Math.max(0, Math.min(1, remaining / duration)) : 1;
        const currentScale = cfg.mode === 'fill' ? elapsedFraction : 1 - elapsedFraction;

        fill.style.transition = 'none';
        fill.style.transform = `scaleX(${currentScale})`;
        setProgressAriaValue(wrap, currentScale);

        if (startedAt === null) return; // paused - stays frozen at currentScale

        void fill.offsetWidth; // force a reflow so the frozen frame above actually paints before re-enabling the transition
        const target = cfg.mode === 'fill' ? 1 : 0;
        fill.style.transition = `transform ${Math.max(0, remaining)}ms linear`;
        fill.style.transform = `scaleX(${target})`;
    }

    // Recomputes this toast's `hoverPaused`/`pageHiddenPaused` reasons - `pauseOnHover` against
    // the raw hover/focus presence tracked in `_pointerFocusState` (hovering and focusing both
    // feed the same flag), and `pauseOnPageHidden` against the page-wide `Toasts._pageHidden`
    // flag - then delegates to `_applyPauseState`, which also folds in `manualPaused` (set by
    // `pauseToastTimer`/`resumeToastTimer`). Called on every mouseenter/mouseleave/focusin/
    // focusout/visibilitychange rather than pausing/resuming directly from those handlers, so
    // e.g. a mouse leaving a toast while a button inside it still has keyboard focus (or a
    // manual `pauseToastTimer` call still active) can't resume the timer while another reason is
    // still active - every active reason has to release before the countdown actually continues.
    private _syncPauseState(el: HTMLElement, id: string): void {
        const toastState = this._toastState.get(el);
        const pointer = this._pointerFocusState.get(el);
        const timerState = this._timers.get(el);
        if (!toastState || !pointer || !timerState) return;
        timerState.hoverPaused = (pointer.hovering || pointer.focused) && toastState.pauseOnHover;
        timerState.pageHiddenPaused = Toasts._pageHidden && toastState.pauseOnPageHidden;
        this._applyPauseState(el, id);
    }

    // The single place that turns the three independent pause reasons
    // (`hoverPaused`/`pageHiddenPaused`/`manualPaused`) into the timer's actual running/paused
    // state - called after any one of them changes (`pauseToastTimer`/`resumeToastTimer`,
    // `_syncPauseState`). Only touches `clearTimeout`/`setTimeout`/`startedAt` and fires
    // `'pause'`/`'resume'` on a real transition, so setting a reason that's already covered by
    // another active one (or clearing one while others remain active) is a silent no-op - the
    // same "every active trigger has to release" rule `_syncPauseState`'s hover/page-hidden pair
    // already followed, generalized to include manual pausing too.
    private _applyPauseState(el: HTMLElement, id: string): void {
        const state = this._timers.get(el);
        if (!state) return;
        const shouldPause = state.hoverPaused || state.pageHiddenPaused || state.manualPaused;
        const isRunning = state.startedAt !== null;
        if (shouldPause && isRunning) {
            if (state.timeoutId) clearTimeout(state.timeoutId);
            state.remaining = Math.max(0, state.remaining - (Date.now() - state.startedAt!));
            state.startedAt = null;
            state.timeoutId = null;
            this._syncProgressBar(el);
            this._emit('pause', { id });
        } else if (!shouldPause && !isRunning) {
            state.startedAt = Date.now();
            state.timeoutId = setTimeout(() => this.removeToast(id, 'timeout'), state.remaining);
            this._syncProgressBar(el);
            this._emit('resume', { id });
        }
    }

    // Only called for `duration > 0` - a sticky toast never gets a `_timers`
    // entry at all, which is what every public pause/resume/reset/extend
    // method above relies on to no-op for it.
    private _startToastTimer(el: HTMLElement, duration: number): void {
        const state: ToastTimerState = {
            duration,
            remaining: duration,
            startedAt: Date.now(),
            timeoutId: null,
            hoverPaused: false,
            pageHiddenPaused: false,
            manualPaused: false,
        };
        state.timeoutId = setTimeout(() => this.removeToast(el.id, 'timeout'), duration);
        this._timers.set(el, state);
        this._syncProgressBar(el);
    }

    private _resolveOptions(
        colorOrOptions?: string | ToastOptions,
        duration?: number,
        closable?: boolean,
        allowHtml?: boolean
    ): ResolvedToastOptions {
        const base: ResolvedToastOptions = {
            severity: this.config.severity,
            color: this.config.colors[this.config.severity],
            duration: this.config.duration,
            minVisibleDuration: this.config.minVisibleDuration,
            closable: this.config.closable,
            dismissOnClick: this.config.dismissOnClick,
            allowHtml: this.config.allowHtml,
            allowLineBreaks: this.config.allowLineBreaks,
            position: this.config.position,
            animation: this.config.animation,
            layout: this.config.layout,
            modifiers: this.config.modifiers,
            title: undefined,
            titleMode: this.config.titleMode,
            onClose: undefined,
            removeOtherToasts: false,
            reverseOrder: false,
            buttons: undefined,
            details: undefined,
            detailsLabel: undefined,
            detailsHideLabel: undefined,
            pauseOnHover: this.config.pauseOnHover,
            pauseOnPageHidden: this.config.pauseOnPageHidden,
            progress: this.config.progress,
            data: undefined,
            source: undefined,
            theme: this.config.theme,
            icon: this.config.icon,
        };

        if (colorOrOptions !== null && typeof colorOrOptions === 'object') {
            const resolved: ResolvedToastOptions = { ...base, ...colorOrOptions };
            // An explicit `severity` with no explicit `color` picks up that
            // severity's default color from the palette - same as `base` above
            // does for the configured default severity - so `{ severity:
            // ToastSeverity.WARNING }` alone gets the right look for free. An
            // explicit `color` always wins outright, regardless of `severity`.
            if (colorOrOptions.severity !== undefined && colorOrOptions.color === undefined) {
                resolved.color = this.config.colors[resolved.severity];
            }
            // Opt-in (`ToastsConfig.autoDetectSeverity`) - only when `severity` wasn't given
            // explicitly, so an explicit `severity` still always wins outright.
            if (colorOrOptions.severity === undefined && colorOrOptions.color !== undefined) {
                const detected = this._detectSeverityForColor(colorOrOptions.color);
                if (detected !== undefined) resolved.severity = detected;
            }
            // Merged key-by-key (unlike every other object-shaped option,
            // e.g. `progress`, which is a whole-value replacement) so a
            // per-toast theme only needs to give the fields it wants to
            // change on top of the configured default.
            if (base.theme || colorOrOptions.theme) {
                resolved.theme = { ...base.theme, ...colorOrOptions.theme };
            }
            return this._validateDuration(resolved);
        }

        // Legacy positional signature has no `severity` parameter - it keeps
        // whatever the configured default severity is, same as it always has,
        // unless `autoDetectSeverity` is opted into - this call shape is the
        // more compelling case for it, since there's no other way to express
        // severity here at all.
        if (colorOrOptions !== undefined) {
            base.color = colorOrOptions;
            const detected = this._detectSeverityForColor(colorOrOptions);
            if (detected !== undefined) base.severity = detected;
        }
        if (duration !== undefined) base.duration = duration;
        if (closable !== undefined) base.closable = closable;
        if (allowHtml !== undefined) base.allowHtml = allowHtml;
        return this._validateDuration(base);
    }

    // Interprets `ToastsConfig.autoDetectSeverity`'s tri-state (`false`/`true`/`{ threshold }`)
    // in exactly one place - called from both `_resolveOptions` branches and from `updateToast`'s
    // color-only-update path, so the three never drift into interpreting it differently.
    private _detectSeverityForColor(color: string): ToastSeverityValue | undefined {
        const setting = this.config.autoDetectSeverity;
        if (!setting) return undefined;
        const threshold = typeof setting === 'object' && setting.threshold !== undefined
            ? setting.threshold
            : DEFAULT_SEVERITY_DETECTION_THRESHOLD;
        return detectSeverityFromColor(color, this.config.colors, threshold);
    }

    // `duration: 0` deliberately means "sticky" - only reject values that can't mean
    // anything (negative, NaN, Infinity), not 0 itself. Same treatment for
    // `minVisibleDuration` ("0" means "no guard").
    private _validateDuration(opts: ResolvedToastOptions): ResolvedToastOptions {
        if (!Number.isFinite(opts.duration) || opts.duration < 0) {
            this._warnInvalid('duration', opts.duration, `the configured default (${this.config.duration})`);
            opts.duration = this.config.duration;
        }
        if (!Number.isFinite(opts.minVisibleDuration) || opts.minVisibleDuration < 0) {
            this._warnInvalid('minVisibleDuration', opts.minVisibleDuration, `the configured default (${this.config.minVisibleDuration})`);
            opts.minVisibleDuration = this.config.minVisibleDuration;
        }
        return opts;
    }

    private _resolvePosition(position: ToastPositionValue): ToastPositionValue {
        if (IMPLEMENTED_POSITIONS.has(position)) return position;
        this._warnUnimplemented('position', position, ToastPosition.BOTTOM_CENTER);
        return ToastPosition.BOTTOM_CENTER;
    }

    /**
     * Which container a toast with the given identity `position` should
     * actually render into right now - collapsed to the edge's `*-center`
     * equivalent below `config.responsiveBreakpoint`. Never mutates the
     * toast's stored identity `position` (see `_toastState`); only the
     * container/edge/positionConfig lookups in `showToast`/`_reconcilePosition`
     * consume this.
     */
    private _effectivePosition(position: ToastPositionValue): ToastPositionValue {
        const bp = this.config.responsiveBreakpoint;
        if (!bp || window.innerWidth > bp) return position;
        return collapsedPosition(position);
    }

    private _resolveAnimation(animation: ToastAnimationValue): ToastAnimationValue {
        let resolved = animation;
        if (!getToastAnimation(resolved)) {
            this._warnUnimplemented('animation', resolved, ToastAnimation.SLIDE);
            resolved = ToastAnimation.SLIDE;
        }
        // Checked after the unimplemented-value fallback above (not instead of it) so an invalid
        // `animation` still warns even when reduced motion is going to override the result anyway
        // - the warning is about the config being wrong, independent of what it gets overridden to.
        if (this._prefersReducedMotion()) return ToastAnimation.NONE;
        return resolved;
    }

    // `config.reducedMotion` (explicit true/false) always wins outright; unset defers to the
    // system's own `prefers-reduced-motion: reduce` media query - see `ToastsConfig.reducedMotion`.
    private _prefersReducedMotion(): boolean {
        return this.config.reducedMotion ?? systemPrefersReducedMotion();
    }

    private _resolveLayout(layout: ToastLayoutValue): ToastLayoutValue {
        if (isKnownLayout(layout)) return layout;
        this._warnUnimplemented('layout', layout, ToastLayout.DEFAULT);
        return ToastLayout.DEFAULT;
    }

    // Unions `layout`'s own preset modifiers (see ToastLayout.ts's registry)
    // with the explicitly-passed `modifiers`, dropping (and warning about)
    // any unrecognized name - same one-time-per-bad-value dedup every other
    // enum-like option uses, just without a single fallback value to revert
    // to (an unknown modifier is simply excluded from the set).
    private _resolveModifiers(layout: ToastLayoutValue, modifiers: ToastModifierValue[]): string {
        const combined = new Set<string>(getLayoutModifiers(layout));
        for (const modifier of modifiers) {
            if (isKnownModifier(modifier)) combined.add(modifier);
            else this._warnUnknownModifier(modifier);
        }
        return Array.from(combined).join(' ');
    }

    // Stamps both data-brents-toasts-layout and data-brents-toasts-modifiers on `toast` - shared
    // by showToast (creation) and updateToast's layout/modifiers branch, so
    // the two attributes never drift out of sync with each other.
    private _applyLayoutAttrs(toast: HTMLElement, layout: ToastLayoutValue, modifiers: ToastModifierValue[]): void {
        const resolvedLayout = this._resolveLayout(layout);
        toast.dataset.brentsToastsLayout = resolvedLayout;
        const modifiersAttr = this._resolveModifiers(resolvedLayout, modifiers);
        if (modifiersAttr) toast.dataset.brentsToastsModifiers = modifiersAttr;
        else delete toast.dataset.brentsToastsModifiers;
    }

    private _resolveTransition(transition: ToastTransitionValue): ToastTransitionValue {
        if (getToastTransition(transition)) return transition;
        this._warnUnimplemented('transition', transition, ToastTransition.FADE);
        return ToastTransition.FADE;
    }

    private _resolveLocaleKey(): string {
        if (this.config.locale) {
            const match = matchToastLocale(this.config.locale);
            if (match) return match;
            this._warnUnimplemented('locale', this.config.locale, 'en');
            return 'en';
        }
        for (const candidate of detectBrowserLocales()) {
            const match = matchToastLocale(candidate);
            if (match) return match;
        }
        return 'en';
    }

    private _getTranslations(): ToastTranslations {
        const base = ToastLocales[this._resolveLocaleKey()]!;
        return this.config.translations ? { ...base, ...this.config.translations } : base;
    }

    // Shared by showToast (creation) and updateToast's `closable`/`dismissOnClick` branch -
    // keeps the row's focusability, its `role`/accessible-name pair, and the
    // `brents-toasts-closable` class (which drives the hover/focus-visible CSS in
    // toasts.css) all in sync with each other, so a closable toast is never
    // left focusable-but-unlabeled or labeled-but-unfocusable. `role="button"`
    // plus `aria-label` (reusing the same localized "Close" string a real
    // close-labeled button would use) is what gives the row a programmatically
    // determinable name/role - without it, a screen reader only ever
    // encounters a generic focusable container that happens to act like a
    // button (see #41). `brents-toasts-click-dismiss-disabled` (only meaningful alongside
    // `brents-toasts-closable`) is what makes the close icon render permanently visible
    // instead of hover/focus-revealed - see toasts.css - since with
    // `dismissOnClick: false` it's the only click-based dismiss target left,
    // and can't rely on a reveal a touch user (no hover) might never trigger.
    private _applyClosableAttrs(toastRow: HTMLElement, closable: boolean, dismissOnClick: boolean, t: ToastTranslations): void {
        toastRow.classList.toggle('brents-toasts-closable', closable);
        toastRow.classList.toggle('brents-toasts-click-dismiss-disabled', closable && !dismissOnClick);
        if (closable) {
            toastRow.setAttribute('tabindex', '0');
            toastRow.setAttribute('role', 'button');
            toastRow.setAttribute('aria-label', t.close);
        } else {
            toastRow.removeAttribute('tabindex');
            toastRow.removeAttribute('role');
            toastRow.removeAttribute('aria-label');
        }
    }

    // Removing a focused element from the DOM silently drops focus to <body> -
    // disorienting for a keyboard/screen-reader user who just dismissed the
    // toast themselves (Escape, Enter/Space on the row, or the close button)
    // and would otherwise lose their place in the page entirely (see #42).
    // Only fires when focus is actually inside the departing toast - a
    // 'timeout'/'evicted'/programmatic removal elsewhere on the page must
    // never steal focus from whatever the user is doing. Prefers the next
    // toast in the same stack so tabbing/Escape-ing through a burst of
    // toasts keeps moving in one direction; falls back to the previous one
    // (e.g. dismissing the last toast in the stack) - and does nothing
    // (matching the DOM's own default of falling back to <body>) if this
    // was the only toast in its snackbar.
    private _redirectFocusFromDismissedToast(toastContainer: HTMLElement, parent: HTMLElement | null): void {
        if (!parent) return;
        if (!(document.activeElement instanceof Node) || !toastContainer.contains(document.activeElement)) return;

        const siblings = Array.from(parent.children);
        const index = siblings.indexOf(toastContainer);
        const isCandidate = (el: Element): el is HTMLElement => el instanceof HTMLElement && el !== toastContainer && !el.classList.contains('brents-toasts-hiding');
        const next = siblings.slice(index + 1).find(isCandidate);
        const prev = siblings.slice(0, index).reverse().find(isCandidate);
        const target = next ?? prev;
        // The row itself (tabindex="0" on a closable toast) is the primary
        // dismiss control, so it's preferred over an action/details button
        // when both are present - same priority a Tab from outside the
        // toast would land on first.
        target?.querySelector<HTMLElement>('.brents-toasts-toast-row[tabindex], button:not([disabled]), a[href]')?.focus();
    }

    private _warnUnimplemented(kind: string, value: string, fallback: string): void {
        const key = `${kind}:${value}`;
        if (this._warned.has(key)) return;
        this._warned.add(key);
        console.warn(`[brents-toasts] ${kind} "${value}" is not implemented yet, falling back to "${fallback}".`);
    }

    // Resolves ToastOptions.id: a requested id is used as-is once confirmed free, otherwise
    // (unset, or colliding with an element already on the page) falls back to the same
    // seq-based generated id showToast has always produced.
    private _resolveId(requested: string | undefined, seq: number): string {
        const generated = `brents-toasts-toast-${seq}-${Math.random().toString(36).slice(2, 11)}`;
        if (!requested) return generated;
        if (document.getElementById(requested)) {
            this._warnDuplicateId(requested);
            return generated;
        }
        return requested;
    }

    // Same one-time-per-bad-value dedup as _warnUnimplemented, for a requested `id` that's
    // already in use.
    private _warnDuplicateId(id: string): void {
        const key = `duplicate-id:${id}`;
        if (this._warned.has(key)) return;
        this._warned.add(key);
        console.warn(`[brents-toasts] id "${id}" is already in use by an element on the page, falling back to an auto-generated id.`);
    }

    // Same one-time-per-bad-value dedup as _warnUnimplemented, but for an
    // array-valued option (modifiers) where there's no single fallback to
    // fall back to - the unrecognized entry is just dropped.
    private _warnUnknownModifier(name: string): void {
        const key = `modifier:${name}`;
        if (this._warned.has(key)) return;
        this._warned.add(key);
        console.warn(`[brents-toasts] modifier "${name}" is not implemented yet, ignoring it.`);
    }

    // Same one-time-per-bad-value dedup as _warnUnknownModifier, for an unrecognized icon name.
    private _warnUnknownIcon(name: string): void {
        const key = `icon:${name}`;
        if (this._warned.has(key)) return;
        this._warned.add(key);
        console.warn(`[brents-toasts] icon "${name}" is not registered, ignoring it.`);
    }

    // Resolves ToastOptions.icon into a concrete ToastIconSource applyIcon can render, doing
    // name lookup/warning here - not in ToastRender.ts/ToastIcon.ts - same split of
    // responsibility as _resolveModifiers/_resolveLayout own warning for their own options.
    // A non-string icon (Node/function/{src}/{class}) is already a concrete source.
    private _resolveIcon(icon: ToastIconValue | undefined): ToastIconSource | undefined {
        if (icon === undefined) return undefined;
        if (typeof icon !== 'string') return icon;
        const source = getIconSource(icon);
        if (source === undefined) this._warnUnknownIcon(icon);
        return source;
    }

    // Same one-time-per-bad-value dedup as _warnUnimplemented, for options that are
    // simply invalid (NaN/negative/etc.) rather than unrecognized enum values.
    private _warnInvalid(kind: string, value: unknown, fallback: string): void {
        const key = `invalid-${kind}:${String(value)}`;
        if (this._warned.has(key)) return;
        this._warned.add(key);
        console.warn(`[brents-toasts] ${kind} "${String(value)}" is invalid, falling back to ${fallback}.`);
    }

    private _appendStyle(): void {
        this._appendStyleSheet('styles', this.config.injectStyles, toastsCss);
        this._appendStyleSheet('layout', this.config.injectLayoutStyles, toastsLayoutCss);
    }

    // Marked with data attributes rather than an `id` (#164): a page-owned element that
    // happens to share a generic id must never make the library think its CSS is already
    // there. Keyed by version too, so a second, different copy of the library on the same
    // page (e.g. a browser extension's content script next to the site's own copy) injects
    // its own sheet instead of silently running against the other version's CSS.
    private _appendStyleSheet(kind: 'styles' | 'layout', enabled: boolean, css: string): void {
        if (!enabled) return;
        if (document.querySelector(`style[data-brents-toasts-styles="${kind}"][data-brents-toasts-version="${VERSION}"]`)) return;
        const style = document.createElement('style');
        style.dataset.brentsToastsStyles = kind;
        style.dataset.brentsToastsVersion = VERSION;
        style.textContent = css;
        document.head.appendChild(style);
    }

    /**
     * All freshly-created `.brents-toasts-snackbar` containers live inside this single
     * `.brents-toasts-root` on `document.body`, instead of each position adding
     * its own top-level sibling to `<body>`.
     */
    private _getRoot(): HTMLElement {
        if (sharedRoot?.isConnected) return sharedRoot;
        if (!document.body) {
            // Most likely a <script> tag calling showToast() synchronously from
            // <head>, before <body> exists yet - a clear, actionable error beats
            // the cryptic null-reference TypeError this would otherwise throw.
            throw new Error('[brents-toasts] document.body is not available yet - call showToast() after the document has a <body> (e.g. from a deferred script, or after DOMContentLoaded).');
        }
        const root = document.createElement('div');
        root.className = 'brents-toasts-root';
        document.body.appendChild(root);
        sharedRoot = root;
        return root;
    }

    /**
     * Distinct accessible name per position (e.g. "Notifications, top
     * left") so simultaneously-visible regions at different positions read
     * as separate landmarks to a screen reader instead of several
     * identically-named "Notifications" regions.
     */
    private _snackbarLabel(position: ToastPositionValue, t: ToastTranslations): string {
        return `${t.notificationsRegion}, ${t.positions[position]}`;
    }

    /**
     * Every position gets its own freshly created container, keyed by
     * position in `this.snackbars`. Never adopts or assigns a page-level
     * `id` (an old `id="snackbar"` reuse hook was removed in #164 - that id
     * is common in host-page markup, so the library ended up rendering into,
     * and being styled by, an element the page owned).
     */
    private _getSnackbar(position: ToastPositionValue, t: ToastTranslations): HTMLElement {
        const cached = this.snackbars.get(position);
        if (cached?.isConnected) {
            // Refreshed on every call (not just at creation) so a later
            // configure({ locale }) updates an already-rendered snackbar's
            // accessible name, not just newly-created ones - same live-refresh
            // treatment `zIndex`/`--brents-toasts-z-index` gets just below.
            cached.setAttribute('aria-label', this._snackbarLabel(position, t));
            cached.style.setProperty('--brents-toasts-z-index', String(this.config.zIndex));
            return cached;
        }

        const snackbar = document.createElement('div');
        snackbar.className = 'brents-toasts-snackbar';
        snackbar.dataset.position = position;
        snackbar.setAttribute('role', 'region');
        snackbar.setAttribute('aria-label', this._snackbarLabel(position, t));
        snackbar.style.setProperty('--brents-toasts-z-index', String(this.config.zIndex));
        const root = this._getRoot();
        root.appendChild(snackbar);
        this.snackbars.set(position, snackbar);
        return snackbar;
    }

    /**
     * Called for every live toast on window resize (see `scheduleReconcile`)
     * to move it into whichever container `_effectivePosition` currently
     * resolves its identity `position` to, if that's changed since it was
     * shown (or last reconciled). A plain DOM reparent - listeners, WeakMap
     * state, and the per-toast `ResizeObserver` are all keyed off `toastEl`
     * itself, so they survive unchanged across the move. Instant, not
     * animated - acceptable for a resize/rotate edge case.
     */
    private _reconcilePosition(toastEl: HTMLElement): void {
        const state = this._toastState.get(toastEl);
        if (!state) return; // mid-removal - removeToast deletes this first
        const target = this._effectivePosition(state.position);
        const source = toastEl.parentElement;
        if (source?.dataset.position === target) return;
        const targetSnackbar = this._getSnackbar(target, this._getTranslations());
        targetSnackbar.appendChild(toastEl);
        if (source) recalculatePositions(source, undefined, this.config.gap);
        recalculatePositions(targetSnackbar, undefined, this.config.gap);
    }
}

export const toasts = new Toasts();
