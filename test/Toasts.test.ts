import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toasts, DEFAULT_CONFIG } from '../src/Toasts';
import { ToastBuilder } from '../src/ToastBuilder';
import { ToastColor, ToastSeverity } from '../src/ToastColor';
import { ToastPosition } from '../src/ToastPosition';
import { ToastAnimation, registerToastAnimation, getToastAnimation } from '../src/ToastAnimation';
import { ToastLayout, registerToastLayout } from '../src/ToastLayout';
import { ToastModifier, registerToastModifier } from '../src/ToastModifier';
import { ToastIcon, registerToastIcon } from '../src/ToastIcon';
import { ToastTransition, registerToastTransition } from '../src/ToastTransition';
import { recalculatePositions, TOAST_EDGE_OFFSET } from '../src/ToastStacking';
import { ToastQuickActions } from '../src/ToastQuickActions';

function nextFrame(): Promise<void> {
    return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

function cleanup(): void {
    document.body.innerHTML = '';
}

describe('showToast call shapes', () => {
    afterEach(cleanup);

    it('options-object and legacy-positional forms produce equivalent output', () => {
        const a = new Toasts();
        const b = new Toasts();
        const idA = a.showToast('hi', { color: ToastColor.ERROR, duration: 0, closable: false, allowHtml: false });
        const idB = b.showToast('hi', ToastColor.ERROR, 0, false, false);
        const elA = document.getElementById(idA)!;
        const elB = document.getElementById(idB)!;
        expect(elA.querySelector('.brents-toasts-toast-row')?.className).toBe(elB.querySelector('.brents-toasts-toast-row')?.className);
        expect(elA.querySelector('.brents-toasts-toast-message')?.textContent).toBe(elB.querySelector('.brents-toasts-toast-message')?.textContent);
        expect(elA.querySelector('.brents-toasts-toast-close')?.getAttribute('style')).toBe(elB.querySelector('.brents-toasts-toast-close')?.getAttribute('style'));
    });

    it('ToastBuilder produces the same result as an equivalent options object', () => {
        const t = new Toasts();
        const id1 = t.showToast('msg', { title: 'T', color: ToastColor.SUCCESS, duration: 0 });
        const id2 = new ToastBuilder('msg', t).withTitle('T').withColor(ToastColor.SUCCESS).withDuration(0).show();
        const el1 = document.getElementById(id1)!;
        const el2 = document.getElementById(id2)!;
        expect(el1.querySelector('.brents-toasts-toast-title')?.textContent).toBe(el2.querySelector('.brents-toasts-toast-title')?.textContent);
        expect(el1.querySelector('.brents-toasts-toast-message')?.textContent).toBe(el2.querySelector('.brents-toasts-toast-message')?.textContent);
    });

    it('returns a unique id usable with removeToast', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(document.getElementById(id)).not.toBeNull();
        t.removeToast(id);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('ids are guaranteed unique via a monotonic sequence, not just probabilistically via randomness (#96)', () => {
        const t = new Toasts();
        const ids = new Set<string>();
        for (let i = 0; i < 50; i++) ids.add(t.showToast('x', { duration: 0 }));
        expect(ids.size).toBe(50);
    });

    it('a custom id is used as-is, and works with removeToast/updateToast (#53)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { id: 'my-toast', duration: 0 });
        expect(id).toBe('my-toast');
        expect(document.getElementById('my-toast')).not.toBeNull();
        t.updateToast('my-toast', { message: 'y' });
        expect(document.getElementById('my-toast')!.querySelector('.brents-toasts-toast-message')?.textContent).toBe('y');
        t.removeToast('my-toast');
        expect(document.getElementById('my-toast')?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('a colliding custom id warns once and falls back to an auto-generated id', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id1 = t.showToast('x', { id: 'dup', duration: 0 });
        const id2 = t.showToast('y', { id: 'dup', duration: 0 });
        expect(id1).toBe('dup');
        expect(id2).not.toBe('dup');
        expect(document.getElementById(id2)?.querySelector('.brents-toasts-toast-message')?.textContent).toBe('y');
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy.mock.calls[0][0]).toContain('id "dup" is already in use');

        // Same colliding value again - deduped, no second warning.
        t.showToast('z', { id: 'dup', duration: 0 });
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('id is a no-op passed to updateToast - the id stays the same', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        t.updateToast(id, { id: 'renamed' });
        expect(document.getElementById(id)).not.toBeNull();
        expect(document.getElementById('renamed')).toBeNull();
    });

    it('ToastBuilder.withId mirrors ToastOptions.id', () => {
        const t = new Toasts();
        const id = new ToastBuilder('x', t).withId('built').withDuration(0).show();
        expect(id).toBe('built');
    });
});

describe('content rendering / XSS surface', () => {
    afterEach(cleanup);

    it('message is rendered as plain text when allowHtml is false (default)', () => {
        const t = new Toasts();
        const id = t.showToast('<b>bold</b>', { duration: 0 });
        const msg = document.getElementById(id)!.querySelector('.brents-toasts-toast-message')!;
        expect(msg.querySelector('b')).toBeNull();
        expect(msg.textContent).toBe('<b>bold</b>');
    });

    it('message is rendered as HTML when allowHtml is true', () => {
        const t = new Toasts();
        const id = t.showToast('<b>bold</b>', { duration: 0, allowHtml: true });
        const msg = document.getElementById(id)!.querySelector('.brents-toasts-toast-message')!;
        expect(msg.querySelector('b')).not.toBeNull();
    });

    it('title is never parsed as HTML even when allowHtml is true', () => {
        const t = new Toasts();
        const id = t.showToast('msg', { duration: 0, allowHtml: true, title: '<b>bold</b>' });
        const title = document.getElementById(id)!.querySelector('.brents-toasts-toast-title')!;
        expect(title.querySelector('b')).toBeNull();
        expect(title.textContent).toBe('<b>bold</b>');
    });

    it('a Node message is appended directly regardless of allowHtml', () => {
        const t = new Toasts();
        const span = document.createElement('span');
        span.textContent = 'custom';
        const id = t.showToast(span, { duration: 0 });
        const msg = document.getElementById(id)!.querySelector('.brents-toasts-toast-message')!;
        expect(msg.contains(span)).toBe(true);
    });

    it('literal "\\n" and "<br>" render as real line breaks in plain text mode', () => {
        const t = new Toasts();
        const id = t.showToast('line1\nline2<br>line3', { duration: 0 });
        const msg = document.getElementById(id)!.querySelector('.brents-toasts-toast-message')!;
        expect(msg.querySelectorAll('br').length).toBe(2);
    });

    it('allowLineBreaks: false renders "\\n"/"<br>" as inert text', () => {
        const t = new Toasts();
        const id = t.showToast('line1\nline2', { duration: 0, allowLineBreaks: false });
        const msg = document.getElementById(id)!.querySelector('.brents-toasts-toast-message')!;
        expect(msg.querySelectorAll('br').length).toBe(0);
        expect(msg.textContent).toBe('line1\nline2');
    });
});

describe('updateToast', () => {
    afterEach(cleanup);

    it('only touches keys present in the patch', () => {
        const t = new Toasts();
        const id = t.showToast('original', { title: 'T', duration: 0 });
        t.updateToast(id, { title: 'Updated' });
        const el = document.getElementById(id)!;
        expect(el.querySelector('.brents-toasts-toast-title')?.textContent).toBe('Updated');
        expect(el.querySelector('.brents-toasts-toast-message')?.textContent).toBe('original');
    });

    it('message can be patched independently of title', () => {
        const t = new Toasts();
        const id = t.showToast('original', { duration: 0 });
        t.updateToast(id, { message: 'changed' });
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-message')?.textContent).toBe('changed');
    });

    it('buttons is a whole-array replacement, not a merge', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, buttons: [{ label: 'A' }, { label: 'B' }] });
        t.updateToast(id, { buttons: [{ label: 'C' }] });
        const labels = Array.from(document.getElementById(id)!.querySelectorAll('.brents-toasts-toast-actions button')).map(b => b.textContent);
        expect(labels).toEqual(['C']);
    });

    it('position/animation/removeOtherToasts/reverseOrder are no-ops post-creation', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, position: ToastPosition.BOTTOM_CENTER });
        const before = document.getElementById(id)!.parentElement;
        t.updateToast(id, { position: ToastPosition.TOP_RIGHT, removeOtherToasts: true, reverseOrder: true });
        expect(document.getElementById(id)!.parentElement).toBe(before);
    });

    it('is a no-op for a nonexistent id', () => {
        const t = new Toasts();
        expect(() => t.updateToast('nope', { title: 'x' })).not.toThrow();
    });
});

describe('dismissal (click/keyboard)', () => {
    afterEach(cleanup);

    it('clicking the row dismisses when closable', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, duration: 0 });
        document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('clicking the row does nothing when not closable', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: false, duration: 0 });
        document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('clicking the row does nothing when dismissOnClick is false, but the close icon still dismisses (#113)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, dismissOnClick: false, duration: 0 });
        const container = document.getElementById(id)!;
        container.querySelector('.brents-toasts-toast-content')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(container.classList.contains('brents-toasts-hiding')).toBe(false);

        container.querySelector('.brents-toasts-toast-close')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(container.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('clicking the close icon dismisses exactly once when dismissOnClick is left at its default true (#113)', () => {
        const t = new Toasts();
        const onClose = vi.fn();
        const id = t.showToast('x', { closable: true, duration: 0, onClose });
        document.getElementById(id)!.querySelector('.brents-toasts-toast-close')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('dismissOnClick has no effect when not closable - neither the row nor the close icon dismiss (#113)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: false, dismissOnClick: false, duration: 0 });
        const container = document.getElementById(id)!;
        container.querySelector('.brents-toasts-toast-close')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(container.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('marks the row with brents-toasts-click-dismiss-disabled only when closable and dismissOnClick: false, so the close icon renders permanently visible (#113)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, dismissOnClick: false, duration: 0 });
        const row = document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!;
        expect(row.classList.contains('brents-toasts-click-dismiss-disabled')).toBe(true);

        const defaultId = t.showToast('x', { closable: true, duration: 0 });
        expect(document.getElementById(defaultId)!.querySelector('.brents-toasts-toast-row')!.classList.contains('brents-toasts-click-dismiss-disabled')).toBe(false);

        const nonClosableId = t.showToast('x', { closable: false, dismissOnClick: false, duration: 0 });
        expect(document.getElementById(nonClosableId)!.querySelector('.brents-toasts-toast-row')!.classList.contains('brents-toasts-click-dismiss-disabled')).toBe(false);
    });

    it('updateToast can flip dismissOnClick on an already-rendered toast (live-read, not captured at creation) (#113)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, dismissOnClick: false, duration: 0 });
        const container = document.getElementById(id)!;
        const row = container.querySelector('.brents-toasts-toast-row')!;
        expect(row.classList.contains('brents-toasts-click-dismiss-disabled')).toBe(true);

        t.updateToast(id, { dismissOnClick: true });
        expect(row.classList.contains('brents-toasts-click-dismiss-disabled')).toBe(false);
        row.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(container.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('Enter/Space and Escape still dismiss a closable toast when dismissOnClick is false (#113)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, dismissOnClick: false, duration: 0 });
        const row = document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!;
        row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);

        const escId = t.showToast('x', { closable: true, dismissOnClick: false, duration: 0 });
        document.getElementById(escId)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(document.getElementById(escId)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('updateToast can flip closable on an already-rendered toast (live-read, not captured at creation)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: false, duration: 0 });
        t.updateToast(id, { closable: true });
        document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('a closable row is focusable with role="button" and an accessible name; a non-closable one is neither (#41)', () => {
        const t = new Toasts();
        const closableId = t.showToast('x', { closable: true, duration: 0 });
        const closableRow = document.getElementById(closableId)!.querySelector('.brents-toasts-toast-row')!;
        expect(closableRow.getAttribute('tabindex')).toBe('0');
        expect(closableRow.getAttribute('role')).toBe('button');
        expect(closableRow.getAttribute('aria-label')).toBeTruthy();

        const nonClosableId = t.showToast('x', { closable: false, duration: 0 });
        const nonClosableRow = document.getElementById(nonClosableId)!.querySelector('.brents-toasts-toast-row')!;
        expect(nonClosableRow.getAttribute('tabindex')).toBeNull();
        expect(nonClosableRow.getAttribute('role')).toBeNull();
        expect(nonClosableRow.getAttribute('aria-label')).toBeNull();
    });

    it('updateToast keeps role/aria-label in sync when closable flips (#41)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: false, duration: 0 });
        const row = document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!;
        t.updateToast(id, { closable: true });
        expect(row.getAttribute('role')).toBe('button');
        expect(row.getAttribute('aria-label')).toBeTruthy();
        t.updateToast(id, { closable: false });
        expect(row.getAttribute('role')).toBeNull();
        expect(row.getAttribute('aria-label')).toBeNull();
    });

    it('Escape dismisses when focus is anywhere inside a closable toast (#78)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, duration: 0, buttons: [{ label: 'Undo', onClick: () => {} }] });
        const container = document.getElementById(id)!;
        const actionButton = container.querySelector<HTMLButtonElement>('.brents-toasts-toast-actions button')!;
        actionButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(container.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('Escape does nothing when not closable (#78)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: false, duration: 0 });
        document.getElementById(id)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('clicks inside the details block never trigger dismissal (structural sibling, not descendant, of the row)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, duration: 0, details: ['d1'] });
        const toggle = document.getElementById(id)!.querySelector('.brents-toasts-toast-actions button') as HTMLButtonElement;
        toggle.click();
        const detailsEl = document.getElementById(id)!.querySelector('.brents-toasts-toast-details')!;
        detailsEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('onClose fires exactly once, even if removeToast is called twice', () => {
        const t = new Toasts();
        const onClose = vi.fn();
        const id = t.showToast('x', { duration: 0, onClose });
        t.removeToast(id);
        t.removeToast(id);
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe('focus redirected off a dismissed toast (#42)', () => {
    afterEach(cleanup);

    it('moves focus to the next toast\'s row when the focused toast is dismissed via Escape', () => {
        const t = new Toasts();
        const id = t.showToast('first', { closable: true, duration: 0 });
        const nextId = t.showToast('second', { closable: true, duration: 0 });
        const row = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast-row')!;
        row.focus();
        expect(document.activeElement).toBe(row);

        row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

        const nextRow = document.getElementById(nextId)!.querySelector<HTMLElement>('.brents-toasts-toast-row')!;
        expect(document.activeElement).toBe(nextRow);
    });

    it('falls back to the previous toast\'s row when dismissing the last toast in the stack', () => {
        const t = new Toasts();
        const firstId = t.showToast('first', { closable: true, duration: 0 });
        const lastId = t.showToast('last', { closable: true, duration: 0 });
        const lastRow = document.getElementById(lastId)!.querySelector<HTMLElement>('.brents-toasts-toast-row')!;
        lastRow.focus();

        t.removeToast(lastId, 'user');

        const firstRow = document.getElementById(firstId)!.querySelector<HTMLElement>('.brents-toasts-toast-row')!;
        expect(document.activeElement).toBe(firstRow);
    });

    it('lands on an action button when the adjacent toast has no closable row', () => {
        const t = new Toasts();
        const id = t.showToast('first', { closable: true, duration: 0 });
        const nextId = t.showToast('second', { closable: false, duration: 0, buttons: [{ label: 'Undo', onClick: () => {} }] });
        const row = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast-row')!;
        row.focus();

        t.removeToast(id, 'user');

        const actionButton = document.getElementById(nextId)!.querySelector<HTMLElement>('.brents-toasts-toast-actions button')!;
        expect(document.activeElement).toBe(actionButton);
    });

    it('does not steal focus from the page when the dismissed toast is not the one focused', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, duration: 0 });
        const outside = document.createElement('button');
        document.body.appendChild(outside);
        outside.focus();
        expect(document.activeElement).toBe(outside);

        t.removeToast(id, 'user');
        expect(document.activeElement).toBe(outside);
    });

    it('does nothing special when the sole toast in its stack is dismissed while focused', () => {
        const t = new Toasts();
        const id = t.showToast('x', { closable: true, duration: 0 });
        const row = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast-row')!;
        row.focus();
        expect(() => t.removeToast(id, 'user')).not.toThrow();
    });
});

describe('timer lifecycle', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('auto-dismisses after duration, then is removed from the DOM after the transition', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
        vi.advanceTimersByTime(300);
        expect(document.getElementById(id)).toBeNull();
    });

    it('a sticky toast (duration: 0) never gets a timer and is never auto-dismissed', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(t.getToastTimer(id)).toBeNull();
        vi.advanceTimersByTime(1_000_000);
        expect(document.getElementById(id)).not.toBeNull();
    });

    it('pause/resume/reset/extend/remove are all safe no-ops for a sticky toast', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(() => {
            t.pauseToastTimer(id);
            t.resumeToastTimer(id);
            t.resetToastTimer(id);
            t.extendToastTimer(id, 500);
            t.removeToastTimer(id);
        }).not.toThrow();
        expect(t.getToastTimer(id)).toBeNull();
        expect(document.getElementById(id)).not.toBeNull();
    });

    it('pauseToastTimer freezes remaining time; resumeToastTimer continues from there', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        vi.advanceTimersByTime(400);
        t.pauseToastTimer(id);
        const info = t.getToastTimer(id)!;
        expect(info.paused).toBe(true);
        expect(info.remaining).toBeCloseTo(600, -1);

        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);

        t.resumeToastTimer(id);
        vi.advanceTimersByTime(600);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('resetToastTimer restarts the countdown, optionally at a new duration', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        vi.advanceTimersByTime(900);
        t.resetToastTimer(id, 2000);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('extendToastTimer adds time to the remaining countdown', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        t.extendToastTimer(id, 500);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        vi.advanceTimersByTime(500);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('extendToastTimer raises duration to match once remaining exceeds it, keeping the progress bar accurate', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        // Pushes remaining past the original 1000ms duration - without widening `duration` too,
        // `_syncProgressBar`'s remaining/duration fraction would clamp at "fully unelapsed" until
        // remaining drops back under 1000ms, instead of counting down accurately the whole time.
        t.extendToastTimer(id, 4000);
        expect(t.getToastTimer(id)).toEqual({ duration: 5000, remaining: 5000, paused: false });
        t.extendToastTimer(id, -2000);
        expect(t.getToastTimer(id)).toEqual({ duration: 5000, remaining: 3000, paused: false });
    });

    it('removeToastTimer cancels auto-dismiss and makes the toast sticky from then on', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        t.removeToastTimer(id);
        expect(t.getToastTimer(id)).toBeNull();
        vi.advanceTimersByTime(10_000);
        expect(document.getElementById(id)).not.toBeNull();
    });
});

describe('minVisibleDuration guard (#74)', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('defers a premature removeToast() until minVisibleDuration has elapsed, instead of dropping it', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, minVisibleDuration: 1000 });
        t.removeToast(id);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
        vi.advanceTimersByTime(300);
        expect(document.getElementById(id)).toBeNull();
    });

    it('plays a SHAKE_LR transition as feedback on a premature dismissal attempt', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, minVisibleDuration: 1000 });
        const toast = document.getElementById(id)!.querySelector('.brents-toasts-toast') as HTMLElement;
        t.removeToast(id);
        expect(toast.style.transform).toBe('translateX(-8px)');
    });

    it('a click-driven dismissal is guarded the same as an explicit removeToast() call', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, minVisibleDuration: 1000, closable: true });
        const row = document.getElementById(id)!.querySelector('.brents-toasts-toast-row') as HTMLElement;
        row.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('a second premature attempt during the guard window re-shakes but does not stack a duplicate deferred removal', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, minVisibleDuration: 1000 });
        t.removeToast(id);
        t.removeToast(id);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
        vi.advanceTimersByTime(300);
        expect(document.getElementById(id)).toBeNull();
    });

    it('never delays a timeout-driven removal, even when duration is shorter than minVisibleDuration', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 100, minVisibleDuration: 5000 });
        vi.advanceTimersByTime(100);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('never delays an eviction-driven removal', () => {
        const t = new Toasts();
        t.configure({ maxToasts: 1, evictOldest: true, minVisibleDuration: 5000 });
        const id1 = t.showToast('1', { duration: 0 });
        t.showToast('2', { duration: 0 });
        expect(document.getElementById(id1)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('0 (the default) disables the guard entirely - an immediate removeToast() dismisses right away', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        t.removeToast(id);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('a negative or NaN minVisibleDuration is invalid - warns once and falls back to the configured default', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, minVisibleDuration: -5 });
        t.removeToast(id);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });
});

describe('pauseOnHover (mouse + focus)', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('defaults to true and pauses the timer on focusin, not just mouseenter', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new FocusEvent('focusin'));
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('resumes on focusout once focus leaves the toast entirely', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new FocusEvent('focusin'));
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        container.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('does not resume on focusout when focus moves to another element still inside the toast', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        const closeBtn = container.querySelector('.brents-toasts-toast-close') as HTMLElement;
        container.dispatchEvent(new FocusEvent('focusin'));
        container.dispatchEvent(new FocusEvent('focusout', { relatedTarget: closeBtn }));
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('pauseOnHover: false leaves the timer running through focusin too', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000, pauseOnHover: false });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new FocusEvent('focusin'));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('stays paused via focus after the mouse leaves while still focused', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new Event('mouseenter'));
        container.dispatchEvent(new FocusEvent('focusin'));
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('only resumes once both hover and focus release', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new Event('mouseenter'));
        container.dispatchEvent(new FocusEvent('focusin'));
        container.dispatchEvent(new Event('mouseleave'));
        container.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('a click-focused button (mousedown before focusin) resumes on mouseleave alone, without needing a blur too', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new Event('mouseenter'));
        // Simulates clicking a button inside the toast: mousedown moves focus, then focusin
        // fires, same order a real click produces - the resulting focus shouldn't count as a
        // separate "keyboard focus" pause reason, since it's already covered by hovering.
        container.dispatchEvent(new Event('mousedown'));
        container.dispatchEvent(new FocusEvent('focusin'));
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('a genuine Tab-focus (no preceding mousedown) still requires focusout to resume, even after mouseleave', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new Event('mouseenter'));
        container.dispatchEvent(new FocusEvent('focusin')); // no mousedown - keyboard Tab
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        container.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('is a safe no-op for a sticky toast (duration: 0)', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        const container = document.getElementById(id)!;
        expect(() => {
            container.dispatchEvent(new FocusEvent('focusin'));
            container.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }));
        }).not.toThrow();
        expect(t.getToastTimer(id)).toBeNull();
    });
});

describe('pauseOnPageHidden', () => {
    afterEach(() => {
        vi.useRealTimers();
        // Clear the DOM before resetting visibility so the reset dispatch
        // below doesn't find any live toast containers to resume (which
        // would schedule a real, un-mocked setTimeout) - it only needs to
        // reset the module-static `Toasts._pageHidden` flag so it doesn't
        // leak `true` into unrelated tests later in this file.
        cleanup();
        Object.defineProperty(document, 'hidden', { value: false, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
    });

    function setHidden(hidden: boolean): void {
        Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
    }

    it('defaults to true and pauses the timer while the page is hidden', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        setHidden(true);
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('resumes once the page becomes visible again', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        setHidden(true);
        vi.advanceTimersByTime(5000);
        setHidden(false);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('a toast shown while the page is already hidden starts paused', () => {
        vi.useFakeTimers();
        setHidden(true);
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        setHidden(false);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('pauseOnPageHidden: false leaves the timer running while the page is hidden', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000, pauseOnPageHidden: false });
        setHidden(true);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('only resumes once both page-hidden and hover/focus release', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        setHidden(true);
        container.dispatchEvent(new Event('mouseenter'));
        setHidden(false);
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('is a safe no-op for a sticky toast (duration: 0)', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(() => setHidden(true)).not.toThrow();
        expect(t.getToastTimer(id)).toBeNull();
    });
});

describe('manual pause/resume vs hover/focus/page-hidden', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('manualPaused stays paused through mouseleave until resumeToastTimer is also called', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new Event('mouseenter'));
        t.pauseToastTimer(id);
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        t.resumeToastTimer(id);
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('resumeToastTimer does not override an active hover pause - resumes only once hover also releases', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new Event('mouseenter'));
        t.pauseToastTimer(id);
        t.resumeToastTimer(id); // clears the manual reason, but hover still holds it paused
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('resumeToastTimer while a Tab-focused button inside the toast stays paused until focusout', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        t.pauseToastTimer(id);
        container.dispatchEvent(new FocusEvent('focusin')); // no mousedown - a genuine keyboard Tab
        t.resumeToastTimer(id);
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        container.dispatchEvent(new FocusEvent('focusout', { relatedTarget: document.body }));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it("clicking a toast's own Resume button resumes as soon as the mouse leaves, with no extra click elsewhere needed", () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', {
            duration: 1000,
            buttons: [{ label: 'Resume', onClick: (_e, toastId) => t.resumeToastTimer(toastId) }],
        });
        const container = document.getElementById(id)!;
        const resumeBtn = container.querySelector('.brents-toasts-toast-actions button') as HTMLButtonElement;
        container.dispatchEvent(new Event('mouseenter'));
        t.pauseToastTimer(id);
        // A real click: the browser moves focus onto the button (mousedown, then focusin) before
        // the click handler runs.
        container.dispatchEvent(new Event('mousedown'));
        container.dispatchEvent(new FocusEvent('focusin'));
        resumeBtn.click();
        vi.advanceTimersByTime(5000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false); // still hover-paused
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(1000);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('extendToastTimer updates remaining time while hover-paused without resuming it', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;
        container.dispatchEvent(new Event('mouseenter'));
        t.extendToastTimer(id, 2000);
        expect(t.getToastTimer(id)?.paused).toBe(true);
        expect(t.getToastTimer(id)?.remaining).toBe(3000);
        container.dispatchEvent(new Event('mouseleave'));
        vi.advanceTimersByTime(2999);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(false);
        vi.advanceTimersByTime(1);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('pause/resume events fire only once when manual and hover reasons overlap', () => {
        vi.useFakeTimers();
        const onPause = vi.fn();
        const onResume = vi.fn();
        const t = new Toasts();
        t.on('pause', onPause);
        t.on('resume', onResume);
        const id = t.showToast('x', { duration: 1000 });
        const container = document.getElementById(id)!;

        container.dispatchEvent(new Event('mouseenter')); // hover pauses
        expect(onPause).toHaveBeenCalledTimes(1);
        t.pauseToastTimer(id); // already paused via hover - no extra event
        expect(onPause).toHaveBeenCalledTimes(1);

        t.resumeToastTimer(id); // clears the manual reason, but hover still active - no resume yet
        expect(onResume).toHaveBeenCalledTimes(0);
        container.dispatchEvent(new Event('mouseleave')); // now truly resumes
        expect(onResume).toHaveBeenCalledTimes(1);
    });
});

describe('progress bar sync', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('renders no progress bar unless opted into', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000 });
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-progress')).toBeNull();
    });

    it('hides the bar when there is no active timer (sticky toast)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, progress: true });
        const wrap = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress') as HTMLElement;
        expect(wrap.style.display).toBe('none');
    });

    it('freezes the fill at the correct elapsed fraction on pause (default drain mode)', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000, progress: true });
        vi.advanceTimersByTime(500);
        t.pauseToastTimer(id);
        const fill = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress-fill') as HTMLElement;
        expect(fill.style.transition).toBe('none');
        const scale = parseFloat(fill.style.transform.match(/scaleX\(([\d.]+)\)/)![1]);
        expect(scale).toBeCloseTo(0.5, 1);
    });

    function fillScale(id: string): number {
        const fill = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress-fill') as HTMLElement;
        return parseFloat(fill.style.transform.match(/scaleX\(([\d.]+)\)/)![1]);
    }

    it('setToastProgress moves a manual-mode bar to the given (clamped) fraction', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, progress: { mode: 'manual' } });

        expect(fillScale(id)).toBe(0);
        t.setToastProgress(id, 0.4);
        expect(fillScale(id)).toBeCloseTo(0.4, 5);
        t.setToastProgress(id, 5);
        expect(fillScale(id)).toBe(1);
        t.setToastProgress(id, -1);
        expect(fillScale(id)).toBe(0);
    });

    it('a manual-mode bar stays visible on a sticky toast, unlike fill/drain', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, progress: { mode: 'manual', value: 0.2 } });
        const wrap = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress') as HTMLElement;
        expect(wrap.style.display).not.toBe('none');
        expect(fillScale(id)).toBeCloseTo(0.2, 5);
    });

    it('setToastProgress is a no-op for a fill/drain bar and for a nonexistent toast', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000, progress: true });
        const before = fillScale(id);
        t.setToastProgress(id, 0.9);
        expect(fillScale(id)).toBe(before);
        expect(() => t.setToastProgress('nonexistent', 0.5)).not.toThrow();
    });

    it('updateToast({ color }) alone does not reset a manual bar\'s live setToastProgress value', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, progress: { mode: 'manual', value: 1 } });
        t.setToastProgress(id, 0.35);
        expect(fillScale(id)).toBeCloseTo(0.35, 5);

        t.updateToast(id, { color: '#123456' });
        expect(fillScale(id)).toBeCloseTo(0.35, 5);
    });

    it('updateToast({ progress }) still lets an explicit new value win over the live one', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, progress: { mode: 'manual', value: 1 } });
        t.setToastProgress(id, 0.35);

        t.updateToast(id, { progress: { mode: 'manual', value: 0.7 } });
        expect(fillScale(id)).toBeCloseTo(0.7, 5);
    });

    it('updateToast({ color }) patches a defaulted progress bar color in place, without replacing the fill element', () => {
        const t = new Toasts();
        const id = t.showToast('x', { color: '#111111', duration: 0, progress: { mode: 'manual', value: 0.3 } });
        const fillBefore = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress-fill') as HTMLElement;
        expect(fillBefore.style.background).toContain('17, 17, 17');

        t.updateToast(id, { color: '#222222' });
        const fillAfter = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress-fill') as HTMLElement;
        expect(fillAfter).toBe(fillBefore); // same node - not rebuilt, so any in-flight transition survives
        expect(fillAfter.style.background).toContain('34, 34, 34');
    });

    it('updateToast({ color }) leaves an explicit progress.color untouched', () => {
        const t = new Toasts();
        const id = t.showToast('x', { color: '#111111', duration: 0, progress: { mode: 'manual', value: 0.3, color: '#abcdef' } });
        const fillBefore = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress-fill') as HTMLElement;
        const colorBefore = fillBefore.style.background;

        t.updateToast(id, { color: '#222222' });
        expect(fillBefore.style.background).toBe(colorBefore);
    });

    it('exposes role=progressbar with a valuemin/valuemax/valuenow/label reflecting the manual value', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, progress: { mode: 'manual', value: 0.4 } });
        const wrap = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress') as HTMLElement;
        expect(wrap.getAttribute('role')).toBe('progressbar');
        expect(wrap.getAttribute('aria-valuemin')).toBe('0');
        expect(wrap.getAttribute('aria-valuemax')).toBe('100');
        expect(wrap.getAttribute('aria-valuenow')).toBe('40');
        expect(wrap.getAttribute('aria-label')).toBe('Progress');

        t.setToastProgress(id, 0.75);
        expect(wrap.getAttribute('aria-valuenow')).toBe('75');
    });

    it('progress.label overrides the default accessible name', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, progress: { mode: 'manual', label: 'Uploading file' } });
        const wrap = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress') as HTMLElement;
        expect(wrap.getAttribute('aria-label')).toBe('Uploading file');
    });

    it('keeps aria-valuenow in sync with a fill/drain bar on pause', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 1000, progress: { mode: 'drain' } });
        vi.advanceTimersByTime(500);
        t.pauseToastTimer(id);
        const wrap = document.getElementById(id)!.querySelector('.brents-toasts-toast-progress') as HTMLElement;
        expect(Number(wrap.getAttribute('aria-valuenow'))).toBeCloseTo(50, 0);
    });
});

describe('eviction and stacking', () => {
    afterEach(cleanup);

    it('evicts the oldest toast by creation order (not DOM position) once maxToasts is exceeded', () => {
        const t = new Toasts();
        t.configure({ maxToasts: 2, evictOldest: true });
        const id1 = t.showToast('1', { duration: 0 });
        const id2 = t.showToast('2', { duration: 0 });
        const id3 = t.showToast('3', { duration: 0 });
        expect(document.getElementById(id1)?.classList.contains('brents-toasts-hiding')).toBe(true);
        expect(document.getElementById(id2)).not.toBeNull();
        expect(document.getElementById(id3)).not.toBeNull();
    });

    it('does not evict when evictOldest is false', () => {
        const t = new Toasts();
        t.configure({ maxToasts: 2, evictOldest: false });
        const id1 = t.showToast('1', { duration: 0 });
        t.showToast('2', { duration: 0 });
        t.showToast('3', { duration: 0 });
        expect(document.getElementById(id1)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('reverseOrder prepends into the snackbar instead of appending', () => {
        const t = new Toasts();
        const id1 = t.showToast('1', { duration: 0 });
        const id2 = t.showToast('2', { duration: 0, reverseOrder: true });
        const snackbar = document.getElementById(id1)!.parentElement!;
        expect(Array.from(snackbar.children).map(c => c.id)).toEqual([id2, id1]);
    });

    it('removeAllToasts dismisses every visible toast across positions', () => {
        const t = new Toasts();
        const id1 = t.showToast('1', { duration: 0, position: ToastPosition.BOTTOM_CENTER });
        const id2 = t.showToast('2', { duration: 0, position: ToastPosition.TOP_RIGHT });
        t.removeAllToasts();
        expect(document.getElementById(id1)?.classList.contains('brents-toasts-hiding')).toBe(true);
        expect(document.getElementById(id2)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('gives simultaneously-visible snackbar regions distinct aria-labels per position', () => {
        const t = new Toasts();
        const idBottom = t.showToast('1', { duration: 0, position: ToastPosition.BOTTOM_CENTER });
        const idTop = t.showToast('2', { duration: 0, position: ToastPosition.TOP_RIGHT });
        const bottomLabel = document.getElementById(idBottom)!.parentElement!.getAttribute('aria-label');
        const topLabel = document.getElementById(idTop)!.parentElement!.getAttribute('aria-label');
        expect(bottomLabel).not.toBe(topLabel);
        expect(bottomLabel).toBe('Notifications, bottom center');
        expect(topLabel).toBe('Notifications, top right');
    });
});

describe('configurable gap and z-index (#76, #77)', () => {
    afterEach(cleanup);

    it('defaults the stacking gap to 8px, matching the library\'s previous hardcoded spacing', () => {
        const t = new Toasts();
        const id1 = t.showToast('1', { duration: 0, animation: ToastAnimation.NONE });
        t.showToast('2', { duration: 0, animation: ToastAnimation.NONE });
        expect(document.getElementById(id1)!.style.bottom).toBe(`${TOAST_EDGE_OFFSET + 8}px`);
    });

    it('configure({ gap }) changes the spacing applied between stacked toasts', () => {
        const t = new Toasts();
        t.configure({ gap: 50 });
        const id1 = t.showToast('1', { duration: 0, animation: ToastAnimation.NONE });
        t.showToast('2', { duration: 0, animation: ToastAnimation.NONE });
        expect(document.getElementById(id1)!.style.bottom).toBe(`${TOAST_EDGE_OFFSET + 50}px`);
    });

    it('a negative or NaN gap is invalid - warns once and falls back to the previous default', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        t.configure({ gap: -5 });
        expect(t.config.gap).toBe(8);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('defaults every snackbar\'s --brents-toasts-z-index to 10000', () => {
        const t = new Toasts();
        const id = t.showToast('1', { duration: 0 });
        const snackbar = document.getElementById(id)!.parentElement!;
        expect(snackbar.style.getPropertyValue('--brents-toasts-z-index')).toBe('10000');
    });

    it('configure({ zIndex }) sets the snackbar\'s --brents-toasts-z-index custom property', () => {
        const t = new Toasts();
        t.configure({ zIndex: 5000 });
        const id = t.showToast('1', { duration: 0 });
        const snackbar = document.getElementById(id)!.parentElement!;
        expect(snackbar.style.getPropertyValue('--brents-toasts-z-index')).toBe('5000');
    });

    it('a later configure({ zIndex }) updates an already-rendered snackbar live, same as locale/aria-label', () => {
        const t = new Toasts();
        const id = t.showToast('1', { duration: 0 });
        const snackbar = document.getElementById(id)!.parentElement!;
        t.configure({ zIndex: 42 });
        t.showToast('2', { duration: 0 });
        expect(snackbar.style.getPropertyValue('--brents-toasts-z-index')).toBe('42');
    });
});

describe('responsive position collapsing', () => {
    const originalInnerWidth = window.innerWidth;

    function setViewportWidth(width: number): void {
        Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true });
    }

    afterEach(() => {
        setViewportWidth(originalInnerWidth);
        cleanup();
    });

    it('collapses *-left/*-right into *-center on a narrow viewport', () => {
        setViewportWidth(350);
        const t = new Toasts();
        const idLeft = t.showToast('l', { duration: 0, position: ToastPosition.BOTTOM_LEFT });
        const idCenter = t.showToast('c', { duration: 0, position: ToastPosition.BOTTOM_CENTER });
        const idRight = t.showToast('r', { duration: 0, position: ToastPosition.BOTTOM_RIGHT });
        const snackbar = document.getElementById(idLeft)!.parentElement;
        expect(document.getElementById(idCenter)!.parentElement).toBe(snackbar);
        expect(document.getElementById(idRight)!.parentElement).toBe(snackbar);
        expect(snackbar!.dataset.position).toBe(ToastPosition.BOTTOM_CENTER);
    });

    it('keeps *-left/*-right in separate containers on a wide viewport', () => {
        setViewportWidth(1024);
        const t = new Toasts();
        const idLeft = t.showToast('l', { duration: 0, position: ToastPosition.TOP_LEFT });
        const idRight = t.showToast('r', { duration: 0, position: ToastPosition.TOP_RIGHT });
        expect(document.getElementById(idLeft)!.parentElement).not.toBe(document.getElementById(idRight)!.parentElement);
    });

    it('responsiveBreakpoint: 0 disables collapsing even on a narrow viewport', () => {
        setViewportWidth(350);
        const t = new Toasts();
        t.configure({ responsiveBreakpoint: 0 });
        const idLeft = t.showToast('l', { duration: 0, position: ToastPosition.BOTTOM_LEFT });
        const idCenter = t.showToast('c', { duration: 0, position: ToastPosition.BOTTOM_CENTER });
        expect(document.getElementById(idLeft)!.parentElement).not.toBe(document.getElementById(idCenter)!.parentElement);
    });

    it('migrates an already-shown toast into the shared container on resize, and back on widen', async () => {
        setViewportWidth(1024);
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, position: ToastPosition.TOP_LEFT });
        const wideParent = document.getElementById(id)!.parentElement!;
        expect(wideParent.dataset.position).toBe(ToastPosition.TOP_LEFT);

        setViewportWidth(350);
        window.dispatchEvent(new Event('resize'));
        await nextFrame();
        const narrowParent = document.getElementById(id)!.parentElement!;
        expect(narrowParent.dataset.position).toBe(ToastPosition.TOP_CENTER);
        expect(narrowParent).not.toBe(wideParent);
        expect(wideParent.children.length).toBe(0);

        setViewportWidth(1024);
        window.dispatchEvent(new Event('resize'));
        await nextFrame();
        expect(document.getElementById(id)!.parentElement).toBe(wideParent);
    });
});

describe('multiple instances sharing a snackbar', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('removing a toast via a different instance still uses the owning instance\'s onClose/animation', () => {
        vi.useFakeTimers();
        const a = new Toasts();
        const b = new Toasts();
        const onClose = vi.fn();
        const id = b.showToast('x', { duration: 0, animation: ToastAnimation.NONE, onClose });
        a.removeToast(id); // cross-instance removal, both default to BOTTOM_CENTER
        vi.advanceTimersByTime(0);
        // NONE's exitDurationMs is 0 (instant removal) - if `a`'s own
        // fallback (SLIDE) animation had been used instead, the element
        // would still be mid-exit-transition here.
        expect(document.getElementById(id)).toBeNull();
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('evicts by true cross-instance creation order, not a per-instance fallback', () => {
        const a = new Toasts();
        a.configure({ maxToasts: 2, evictOldest: true });
        const idA1 = a.showToast('a1', { duration: 0 }); // globally oldest
        const b = new Toasts();
        const idB1 = b.showToast('b1', { duration: 0 }); // created after idA1, foreign to `a`
        a.showToast('a2', { duration: 0 }); // 2 active toasts >= maxToasts(2) triggers eviction
        expect(document.getElementById(idA1)?.classList.contains('brents-toasts-hiding')).toBe(true);
        expect(document.getElementById(idB1)?.classList.contains('brents-toasts-hiding')).toBe(false);
    });

    it('removeAllToasts on one instance correctly closes toasts owned by another', () => {
        const a = new Toasts();
        const b = new Toasts();
        const onClose = vi.fn();
        b.showToast('mine', { duration: 0, onClose });
        a.removeAllToasts();
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('updateToast via a different instance patches the owning instance\'s state', () => {
        const a = new Toasts();
        const b = new Toasts();
        const id = b.showToast('mine', { duration: 0 });
        a.updateToast(id, { message: 'changed' });
        expect(document.getElementById(id)?.querySelector('.brents-toasts-toast-content')?.textContent).toBe('changed');
    });

    it('getToastData/setToastData via a different instance read/write the owning instance\'s data', () => {
        const a = new Toasts();
        const b = new Toasts();
        const id = b.showToast('mine', { duration: 0, data: 'original' });
        expect(a.getToastData(id)).toBe('original');
        a.setToastData(id, 'updated');
        expect(b.getToastData(id)).toBe('updated');
    });

    it('pause/resume/reset/extend/removeToastTimer via a different instance act on the owning instance\'s timer', () => {
        vi.useFakeTimers();
        const a = new Toasts();
        const b = new Toasts();
        const id = b.showToast('mine', { duration: 1000 });

        a.pauseToastTimer(id);
        expect(a.getToastTimer(id)?.paused).toBe(true);

        a.resumeToastTimer(id);
        expect(a.getToastTimer(id)?.paused).toBe(false);

        a.resetToastTimer(id, 5000);
        expect(a.getToastTimer(id)?.duration).toBe(5000);

        a.extendToastTimer(id, 1000);
        expect(a.getToastTimer(id)?.remaining).toBeGreaterThan(5000);

        a.removeToastTimer(id);
        expect(a.getToastTimer(id)).toBeNull();

        // Since the timer was removed (toast is now sticky), it must not
        // auto-dismiss even though `b` is the actual owner.
        vi.advanceTimersByTime(10000);
        expect(document.getElementById(id)).not.toBeNull();
    });

    it('addToastButton/removeToastButton/addToastDetail/removeToastDetail via a different instance mutate the owning instance\'s state', () => {
        const a = new Toasts();
        const b = new Toasts();
        const id = b.showToast('mine', { duration: 0 });

        a.addToastButton(id, { label: 'Click me', onClick: () => {} });
        expect(document.getElementById(id)?.querySelectorAll('.brents-toasts-toast-action').length).toBe(1);

        a.removeToastButton(id, 0);
        expect(document.getElementById(id)?.querySelectorAll('.brents-toasts-toast-action').length).toBe(0);

        a.addToastDetail(id, 'detail line');
        expect(document.getElementById(id)?.querySelector('.brents-toasts-toast-details')).not.toBeNull();

        a.removeToastDetail(id, 0);
        expect(document.getElementById(id)?.querySelector('.brents-toasts-toast-details')).toBeNull();
    });
});

describe('locale resolution', () => {
    afterEach(cleanup);

    it('configure({ locale }) resolves the matching bundled translation pack', () => {
        const t = new Toasts();
        t.configure({ locale: 'de' });
        expect(t.closeButton().label).toBe('Schließen');
    });

    it('falls back to en and warns only once for an unrecognized locale', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        t.configure({ locale: 'xx' });
        expect(t.closeButton().label).toBe('Close');
        expect(t.closeButton().label).toBe('Close');
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('translations partial overrides layer on top of the resolved locale pack', () => {
        const t = new Toasts();
        t.configure({ translations: { close: 'Dismiss' } });
        expect(t.closeButton().label).toBe('Dismiss');
        // The closable row's accessible name (#41) reuses the same translated string.
        const id = t.showToast('x', { closable: true, duration: 0 });
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!.getAttribute('aria-label')).toBe('Dismiss');
    });
});

describe('theme', () => {
    afterEach(cleanup);

    it('per-toast theme merges key-by-key over the configured default', () => {
        const t = new Toasts();
        t.configure({ theme: { background: '#111', text: '#eee' } });
        const id = t.showToast('x', { duration: 0, theme: { background: '#222' } });
        const toast = document.getElementById(id)!.querySelector('.brents-toasts-toast') as HTMLElement;
        expect(toast.style.getPropertyValue('--brents-toasts-background')).toBe('#222');
        expect(toast.style.getPropertyValue('--brents-toasts-text')).toBe('#eee');
    });
});

describe('icon', () => {
    afterEach(cleanup);

    function iconOf(id: string): HTMLElement | null {
        return document.getElementById(id)!.querySelector('.brents-toasts-toast-icon');
    }

    it('renders no icon unless opted into', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(iconOf(id)).toBeNull();
    });

    it('renders a built-in icon by name, decorative and positioned before the message', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, icon: ToastIcon.SUCCESS });
        const el = iconOf(id)!;
        expect(el.getAttribute('aria-hidden')).toBe('true');
        expect(el.querySelector('svg')).not.toBeNull();
        const row = document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!;
        const children = Array.from(row.children);
        expect(children.indexOf(el)).toBeLessThan(children.indexOf(row.querySelector('.brents-toasts-toast-content')!));
    });

    it('{ src } renders an <img>', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, icon: { src: '/icon.svg' } });
        const img = iconOf(id)!.querySelector('img')!;
        expect(img.src).toContain('/icon.svg');
    });

    it('{ class } renders an empty span carrying the given class', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, icon: { class: 'my-icon-font' } });
        const span = iconOf(id)!.querySelector('span.my-icon-font');
        expect(span).not.toBeNull();
        expect(span!.textContent).toBe('');
    });

    it('a Node is appended directly', () => {
        const t = new Toasts();
        const node = document.createElement('b');
        node.textContent = 'N';
        const id = t.showToast('x', { duration: 0, icon: node });
        expect(iconOf(id)!.contains(node)).toBe(true);
    });

    it('a renderer function is called and its returned Node appended', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, icon: () => {
            const el = document.createElement('i');
            el.className = 'fn-icon';
            return el;
        } });
        expect(iconOf(id)!.querySelector('i.fn-icon')).not.toBeNull();
    });

    it('drops an unrecognized icon name and warns only once for it', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id1 = t.showToast('1', { duration: 0, icon: 'nope' });
        const id2 = t.showToast('2', { duration: 0, icon: 'nope' });
        expect(iconOf(id1)).toBeNull();
        expect(iconOf(id2)).toBeNull();
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('registerToastIcon() makes a custom name resolvable', () => {
        registerToastIcon('custom-icon-test', { class: 'registered-custom-icon' });
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, icon: 'custom-icon-test' });
        expect(iconOf(id)!.querySelector('span.registered-custom-icon')).not.toBeNull();
    });

    it('updateToast({ icon }) rebuilds the icon in place, and clears it back off with icon: undefined', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(iconOf(id)).toBeNull();

        t.updateToast(id, { icon: ToastIcon.WARNING });
        expect(iconOf(id)!.querySelector('svg')).not.toBeNull();

        t.updateToast(id, { icon: undefined });
        expect(iconOf(id)).toBeNull();
    });

    it('configure({ icon }) sets a library-wide default, overridable per toast', () => {
        const t = new Toasts();
        t.configure({ icon: ToastIcon.INFO });
        const defaulted = t.showToast('x', { duration: 0 });
        expect(iconOf(defaulted)).not.toBeNull();

        const overridden = t.showToast('y', { duration: 0, icon: { class: 'overridden-icon' } });
        expect(iconOf(overridden)!.querySelector('span.overridden-icon')).not.toBeNull();
    });
});

describe('promise icons', () => {
    afterEach(cleanup);

    function iconOf(id: string): HTMLElement | null {
        return document.getElementById(id)!.querySelector('.brents-toasts-toast-icon');
    }

    it('configure({ promiseIcons: true }) shows the built-in spinner while pending, then the success/error icon', async () => {
        const t = new Toasts();
        t.configure({ promiseIcons: true });
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...', success: 'Done!' });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;
        expect(iconOf(toastId)!.querySelector('svg.brents-toasts-toast-icon-spin')).not.toBeNull();

        await Promise.resolve();
        await Promise.resolve();
        expect(iconOf(toastId)!.querySelector('svg')).not.toBeNull();
        expect(iconOf(toastId)!.querySelector('svg.brents-toasts-toast-icon-spin')).toBeNull();
    });

    it('renders no promise icons unless promiseIcons is configured', async () => {
        const t = new Toasts();
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...', success: 'Done!' });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;
        expect(iconOf(toastId)).toBeNull();

        await Promise.resolve();
        await Promise.resolve();
        expect(iconOf(toastId)).toBeNull();
    });

    it('a partial promiseIcons object only sets the outcomes given', async () => {
        const t = new Toasts();
        t.configure({ promiseIcons: { error: { class: 'my-error-icon' } } });
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...', success: 'Done!' });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;
        expect(iconOf(toastId)).toBeNull(); // no `pending` entry given

        await Promise.resolve();
        await Promise.resolve();
        expect(iconOf(toastId)).toBeNull(); // success outcome has no configured icon either
    });

    it('a per-outcome messages.X.icon override wins over the configured promiseIcons default', async () => {
        const t = new Toasts();
        t.configure({ promiseIcons: true });
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...', success: { message: 'Done!', icon: { class: 'my-success-icon' } } });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

        await Promise.resolve();
        await Promise.resolve();
        expect(iconOf(toastId)!.querySelector('span.my-success-icon')).not.toBeNull();
    });
});

describe('role/aria-live derivation from severity (#56)', () => {
    afterEach(cleanup);

    function roleOf(id: string): { role: string | null; ariaLive: string | null } {
        const toast = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!;
        return { role: toast.getAttribute('role'), ariaLive: toast.getAttribute('aria-live') };
    }

    function colorOf(id: string): string {
        const toastClose = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast-close')!;
        return toastClose.style.getPropertyValue('--brents-toasts-color');
    }

    it('WARNING/ERROR severities get role="alert"/aria-live="assertive"; INFO/SUCCESS get "status"/"polite"', () => {
        const t = new Toasts();
        expect(roleOf(t.showToast('x', { severity: ToastSeverity.WARNING, duration: 0 }))).toEqual({ role: 'alert', ariaLive: 'assertive' });
        expect(roleOf(t.showToast('x', { severity: ToastSeverity.ERROR, duration: 0 }))).toEqual({ role: 'alert', ariaLive: 'assertive' });
        expect(roleOf(t.showToast('x', { severity: ToastSeverity.INFO, duration: 0 }))).toEqual({ role: 'status', ariaLive: 'polite' });
        expect(roleOf(t.showToast('x', { severity: ToastSeverity.SUCCESS, duration: 0 }))).toEqual({ role: 'status', ariaLive: 'polite' });
        // No severity at all defaults to INFO, same as no color did pre-#56.
        expect(roleOf(t.showToast('x', { duration: 0 }))).toEqual({ role: 'status', ariaLive: 'polite' });
    });

    it('every toast gets aria-atomic="true", so a screen reader re-announces the whole toast on later updates (#90)', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        const toast = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!;
        expect(toast.getAttribute('aria-atomic')).toBe('true');
        // Still set after an update that doesn't touch color/severity/theme - it was already
        // applied at creation and is never removed.
        t.updateToast(id, { title: 'new title' });
        expect(toast.getAttribute('aria-atomic')).toBe('true');
    });

    it('an arbitrary custom color, with no severity set, never implies an alert role - color and severity are independent axes', () => {
        const t = new Toasts();
        expect(roleOf(t.showToast('x', { color: ToastColor.ERROR, duration: 0 }))).toEqual({ role: 'status', ariaLive: 'polite' });
        expect(roleOf(t.showToast('x', { color: '#ffc107', duration: 0 }))).toEqual({ role: 'status', ariaLive: 'polite' });
    });

    it('severity picks a default color from the configured palette when color is unset, but an explicit color always wins', () => {
        const t = new Toasts();
        const idDefault = t.showToast('x', { severity: ToastSeverity.WARNING, duration: 0 });
        expect(colorOf(idDefault)).toBe(ToastColor.WARNING);

        const idOverridden = t.showToast('x', { severity: ToastSeverity.WARNING, color: '#ffc107', duration: 0 });
        expect(colorOf(idOverridden)).toBe('#ffc107');
        expect(roleOf(idOverridden)).toEqual({ role: 'alert', ariaLive: 'assertive' });
    });

    it('configure({ colors }) retargets severity → default color without affecting role, merging key-by-key', () => {
        const t = new Toasts();
        t.configure({ colors: { WARNING: '#ffc107' } });

        const id = t.showToast('x', { severity: ToastSeverity.WARNING, duration: 0 });
        expect(colorOf(id)).toBe('#ffc107');
        expect(roleOf(id)).toEqual({ role: 'alert', ariaLive: 'assertive' });
        // ERROR, untouched by the partial override, still defaults to its bundled color.
        expect(colorOf(t.showToast('x', { severity: ToastSeverity.ERROR, duration: 0 }))).toBe(ToastColor.ERROR);
    });

    it('configure({ severity }) sets the library-wide default severity for calls that omit it', () => {
        const t = new Toasts();
        t.configure({ severity: ToastSeverity.WARNING });
        const id = t.showToast('x', { duration: 0 });
        expect(roleOf(id)).toEqual({ role: 'alert', ariaLive: 'assertive' });
        expect(colorOf(id)).toBe(ToastColor.WARNING);
    });

    it('updateToast re-derives role/aria-live when severity changes, independently of color', () => {
        const t = new Toasts();
        const id = t.showToast('x', { severity: ToastSeverity.INFO, color: '#123456', duration: 0 });
        expect(roleOf(id)).toEqual({ role: 'status', ariaLive: 'polite' });
        // Severity-only update flips the role but leaves the existing color alone.
        t.updateToast(id, { severity: ToastSeverity.ERROR });
        expect(roleOf(id)).toEqual({ role: 'alert', ariaLive: 'assertive' });
        expect(colorOf(id)).toBe('#123456');
    });

    it("promise()'s success/error/timeout outcomes carry the right severity, tracking a reskinned configure({ colors }) palette", async () => {
        const t = new Toasts();
        t.configure({ colors: { SUCCESS: '#00cc66', ERROR: '#cc0000' } });

        let resolveFn!: (v: string) => void;
        const p = new Promise<string>((resolve) => { resolveFn = resolve; });
        t.promise(p, { loading: 'Loading...', success: 'Done!' });
        const id = document.querySelector('.brents-toasts-toast-container')!.id;

        resolveFn('ok');
        await Promise.resolve();
        await Promise.resolve();

        // SUCCESS is a passive severity - role stays "status", same as INFO.
        expect(roleOf(id)).toEqual({ role: 'status', ariaLive: 'polite' });
        expect(colorOf(id)).toBe('#00cc66');
    });
});

describe('ToastColor.gradient / radialGradient / conicGradient', () => {
    afterEach(cleanup);

    it('gradient() joins two or more colors with a default 135deg angle', () => {
        expect(ToastColor.gradient('#28a6f5', '#4bb543')).toBe('linear-gradient(135deg, #28a6f5, #4bb543)');
        expect(ToastColor.gradient('#28a6f5', '#4bb543', '#dfb200')).toBe('linear-gradient(135deg, #28a6f5, #4bb543, #dfb200)');
    });

    it('gradient() takes a trailing number as an explicit angle instead of a color stop', () => {
        expect(ToastColor.gradient('#28a6f5', '#4bb543', 90)).toBe('linear-gradient(90deg, #28a6f5, #4bb543)');
    });

    it('radialGradient() joins colors with no angle, since radial gradients have none', () => {
        expect(ToastColor.radialGradient('#28a6f5', '#4bb543')).toBe('radial-gradient(#28a6f5, #4bb543)');
    });

    it('conicGradient() omits "from" when no angle is given, and includes it when one is', () => {
        expect(ToastColor.conicGradient('#28a6f5', '#4bb543')).toBe('conic-gradient(#28a6f5, #4bb543)');
        expect(ToastColor.conicGradient('#28a6f5', '#4bb543', 45)).toBe('conic-gradient(from 45deg, #28a6f5, #4bb543)');
    });

    it('a gradient() string used as a toast color is stored verbatim on --brents-toasts-color, reaching the accent bar/filled-background CSS unmodified', () => {
        const t = new Toasts();
        const grad = ToastColor.gradient('#28a6f5', '#4bb543');
        const id = t.showToast('x', { color: grad, duration: 0 });
        const toastClose = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast-close')!;
        expect(toastClose.style.getPropertyValue('--brents-toasts-color')).toBe(grad);
    });
});

describe('autoDetectSeverity (#118)', () => {
    afterEach(cleanup);

    function roleOf(id: string): { role: string | null; ariaLive: string | null } {
        const toast = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!;
        return { role: toast.getAttribute('role'), ariaLive: toast.getAttribute('aria-live') };
    }

    it('is off by default - a custom color close to a severity color still never implies one', () => {
        const t = new Toasts();
        expect(roleOf(t.showToast('x', { color: '#dc3545', duration: 0 }))).toEqual({ role: 'status', ariaLive: 'polite' });
    });

    it('configure({ autoDetectSeverity: true }) infers severity from a color close to a palette entry', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true });
        const onShow = vi.fn();
        t.on('show', onShow);

        // Close to bundled WARNING (#dfb200ff); no severity given.
        const id = t.showToast('x', { color: '#ffc107', duration: 0 });
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.WARNING, message: 'x' });
        expect(roleOf(id)).toEqual({ role: 'alert', ariaLive: 'assertive' });
    });

    it('infers ERROR from literal pure red (#ff0000), not just near-matches of the bundled hex', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true });
        const onShow = vi.fn();
        t.on('show', onShow);

        // Pure red's hue is a few degrees from the bundled ERROR's (#ff4433) - matching on hue (not
        // raw RGB distance) is what makes this match; see detectSeverityFromColor's JSDoc.
        const id = t.showToast('x', { color: '#ff0000', duration: 0 });
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.ERROR, message: 'x' });
        expect(roleOf(id)).toEqual({ role: 'alert', ariaLive: 'assertive' });
    });

    it('works via the legacy positional form too - the call shape with no severity parameter at all', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true });
        const onShow = vi.fn();
        t.on('show', onShow);

        // Close to bundled ERROR (#ff4433ff).
        const id = t.showToast('x', '#dc3545', 0);
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.ERROR, message: 'x' });
    });

    it('leaves severity untouched when color is not close enough to any palette entry - no false positives', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true });
        const onShow = vi.fn();
        t.on('show', onShow);

        // A neutral gray - too desaturated to have a meaningful hue at all, so it's excluded by
        // the saturation gate regardless of threshold (its hue happens to fall right next to
        // INFO's, which is exactly why saturation is checked first).
        const id = t.showToast('x', { color: '#6c757d', duration: 0 });
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.INFO, message: 'x' });
    });

    it('an explicit severity always wins outright, even alongside a mismatched color', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true });
        const onShow = vi.fn();
        t.on('show', onShow);

        const id = t.showToast('x', { severity: ToastSeverity.SUCCESS, color: '#dc3545', duration: 0 });
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.SUCCESS, message: 'x' });
    });

    it('updateToast infers severity from a color-only patch, but not when severity is also in the patch', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true });
        const id = t.showToast('x', { duration: 0 });
        expect(roleOf(id)).toEqual({ role: 'status', ariaLive: 'polite' });

        t.updateToast(id, { color: '#dc3545' });
        expect(roleOf(id)).toEqual({ role: 'alert', ariaLive: 'assertive' });

        t.updateToast(id, { color: '#ffc107', severity: ToastSeverity.SUCCESS });
        expect(roleOf(id)).toEqual({ role: 'status', ariaLive: 'polite' });
    });

    it('threshold is tunable via { threshold } - a looser threshold matches a color a stricter one would reject', () => {
        const t = new Toasts();
        const onShow = vi.fn();
        t.on('show', onShow);

        // #ff8000 sits ~18 degrees of hue from bundled WARNING (#dfb200) - closer than any other
        // palette entry, but outside a strict threshold and inside a loose one.
        t.configure({ autoDetectSeverity: { threshold: 10 } });
        const idStrict = t.showToast('x', { color: '#ff8000', duration: 0 });
        expect(onShow).toHaveBeenLastCalledWith({ id: idStrict, severity: ToastSeverity.INFO, message: 'x' });

        t.configure({ autoDetectSeverity: { threshold: 30 } });
        const idLoose = t.showToast('x', { color: '#ff8000', duration: 0 });
        expect(onShow).toHaveBeenLastCalledWith({ id: idLoose, severity: ToastSeverity.WARNING, message: 'x' });
    });

    it('matches against the live (possibly reskinned) colors palette, not the bundled ToastColor defaults', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true, colors: { WARNING: '#123456' } });
        const onShow = vi.fn();
        t.on('show', onShow);

        // Close to the custom WARNING, far from the bundled #dfb200ff.
        const id = t.showToast('x', { color: '#12345a', duration: 0 });
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.WARNING, message: 'x' });
    });

    it('an unparseable/named CSS color (e.g. "red") never matches - a known resolveRgb limitation', () => {
        const t = new Toasts();
        t.configure({ autoDetectSeverity: true });
        const onShow = vi.fn();
        t.on('show', onShow);

        const id = t.showToast('x', { color: 'red', duration: 0 });
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.INFO, message: 'x' });
    });
});

describe('button/detail helpers', () => {
    afterEach(cleanup);

    it('addToastButton appends by default, and inserts at a given index', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, buttons: [{ label: 'A' }] });
        t.addToastButton(id, { label: 'C' });
        t.addToastButton(id, { label: 'B' }, 1);
        const labels = Array.from(document.getElementById(id)!.querySelectorAll('.brents-toasts-toast-actions button')).map(b => b.textContent);
        expect(labels).toEqual(['A', 'B', 'C']);
    });

    it('removeToastButton removes by index', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, buttons: [{ label: 'A' }, { label: 'B' }] });
        t.removeToastButton(id, 0);
        const labels = Array.from(document.getElementById(id)!.querySelectorAll('.brents-toasts-toast-actions button')).map(b => b.textContent);
        expect(labels).toEqual(['B']);
    });

    it('addToastDetail/removeToastDetail manage the details array', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, details: ['first'] });
        t.addToastDetail(id, 'second');
        let values = Array.from(document.getElementById(id)!.querySelectorAll('.brents-toasts-toast-detail-value')).map(v => v.textContent);
        expect(values).toEqual(['first', 'second']);

        t.removeToastDetail(id, 0);
        values = Array.from(document.getElementById(id)!.querySelectorAll('.brents-toasts-toast-detail-value')).map(v => v.textContent);
        expect(values).toEqual(['second']);
    });
});

describe('animations', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.runAllTimers();
        vi.useRealTimers();
        cleanup();
    });

    it('slide starts at the anchor edge (0px) and opacity 0 before the entrance frame runs', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.SLIDE });
        const el = document.getElementById(id)!;
        expect(el.style.bottom).toBe('0px');
        expect(el.style.opacity).toBe('0');
    });

    it('fade starts already at its resting offset - only opacity animates, nothing slides', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.FADE });
        const el = document.getElementById(id)!;
        expect(el.style.bottom).not.toBe('0px');
        expect(el.style.opacity).toBe('0');
    });

    it('none has no transition and is fully visible/positioned immediately, with instant removal', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.NONE });
        const el = document.getElementById(id)!;
        expect(el.style.transition).toBe('none');
        expect(el.style.opacity).toBe('1');
        expect(el.style.bottom).not.toBe('0px');

        t.removeToast(id);
        vi.advanceTimersByTime(0);
        expect(document.getElementById(id)).toBeNull();
    });

    it('falls back to slide and warns only once for an unimplemented animation value', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const slideTransition = getToastAnimation(ToastAnimation.SLIDE)!.containerTransition;
        const id1 = t.showToast('1', { duration: 0, animation: 'nope' });
        const id2 = t.showToast('2', { duration: 0, animation: 'nope' });
        expect(document.getElementById(id1)!.style.transition).toBe(slideTransition);
        expect(document.getElementById(id2)!.style.transition).toBe(slideTransition);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('registerToastAnimation() lets a custom name drive enter/exit and exitDurationMs', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const enterFrom = vi.fn();
        const enterTo = vi.fn();
        const exit = vi.fn();
        registerToastAnimation('custom-test', {
            containerTransition: 'opacity 50ms linear',
            enterFrom,
            enterTo,
            exit,
            exitDurationMs: 50,
        });

        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, animation: 'custom-test' });
        expect(enterFrom).toHaveBeenCalledTimes(1);
        expect(enterTo).not.toHaveBeenCalled();

        vi.useRealTimers();
        await nextFrame();
        expect(enterTo).toHaveBeenCalledTimes(1);

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        t.removeToast(id);
        expect(exit).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(50);
        expect(document.getElementById(id)).toBeNull();
    });

    it('an entering NONE toast reflows a SLIDE sibling using its own (none) transition, then restores the sibling\'s SLIDE transition', () => {
        const slideTransition = getToastAnimation(ToastAnimation.SLIDE)!.containerTransition;
        const t = new Toasts();
        const id1 = t.showToast('a', { duration: 0, animation: ToastAnimation.SLIDE });
        const el1 = document.getElementById(id1)!;
        const initialBottom = el1.style.bottom;

        t.showToast('b', { duration: 0, animation: ToastAnimation.NONE });

        expect(el1.style.transition).toBe(slideTransition);
        expect(el1.style.bottom).not.toBe(initialBottom);
    });

    it('an entering SLIDE toast reflows a NONE sibling using its own (slide) transition, then restores the sibling\'s none transition', () => {
        const t = new Toasts();
        const id1 = t.showToast('a', { duration: 0, animation: ToastAnimation.NONE });
        const el1 = document.getElementById(id1)!;
        const initialBottom = el1.style.bottom;

        t.showToast('b', { duration: 0, animation: ToastAnimation.SLIDE });

        expect(el1.style.transition).toBe('none');
        expect(el1.style.bottom).not.toBe(initialBottom);
    });

    it('removing a NONE toast reflows a SLIDE sibling using the exiting toast\'s transition, restoring the sibling\'s own afterward', () => {
        vi.useFakeTimers();
        const slideTransition = getToastAnimation(ToastAnimation.SLIDE)!.containerTransition;
        const t = new Toasts();
        const id1 = t.showToast('a', { duration: 0, animation: ToastAnimation.SLIDE });
        const id2 = t.showToast('b', { duration: 0, animation: ToastAnimation.NONE });
        const el1 = document.getElementById(id1)!;

        t.removeToast(id2);
        expect(el1.style.transition).toBe(slideTransition);

        vi.advanceTimersByTime(0);
        expect(el1.style.transition).toBe(slideTransition);
    });

    it('recalculatePositions without a causingTransition (the resize path) leaves a toast\'s own transition untouched', () => {
        const t = new Toasts();
        const id = t.showToast('a', { duration: 0, animation: ToastAnimation.SLIDE });
        const el = document.getElementById(id)!;
        const ownTransition = el.style.transition;

        recalculatePositions(el.parentElement!);

        expect(el.style.transition).toBe(ownTransition);
    });
});

describe('reduced motion', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        cleanup();
    });

    it('overrides a requested animation with NONE when the system reports prefers-reduced-motion: reduce', () => {
        vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.SLIDE });
        const el = document.getElementById(id)!;
        expect(el.style.transition).toBe('none');
        expect(el.style.opacity).toBe('1');
    });

    it('leaves the requested animation alone when the system does not prefer reduced motion', () => {
        vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
        const slideTransition = getToastAnimation(ToastAnimation.SLIDE)!.containerTransition;
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.SLIDE });
        expect(document.getElementById(id)!.style.transition).toBe(slideTransition);
    });

    it('config.reducedMotion: true forces NONE regardless of the system preference', () => {
        vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
        const t = new Toasts();
        t.configure({ reducedMotion: true });
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.SLIDE });
        expect(document.getElementById(id)!.style.transition).toBe('none');
    });

    it('config.reducedMotion: false keeps the requested animation even if the system prefers reduced motion', () => {
        vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
        const slideTransition = getToastAnimation(ToastAnimation.SLIDE)!.containerTransition;
        const t = new Toasts();
        t.configure({ reducedMotion: false });
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.SLIDE });
        expect(document.getElementById(id)!.style.transition).toBe(slideTransition);
    });

    it('still warns once for an unimplemented animation value even when reduced motion overrides the resolved result', () => {
        vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, animation: 'nope' });
        expect(document.getElementById(id)!.style.transition).toBe('none');
        expect(warnSpy).toHaveBeenCalledTimes(1);
    });
});

describe('layouts', () => {
    afterEach(cleanup);

    function layoutOf(id: string): string | undefined {
        return document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!.dataset.brentsToastsLayout;
    }

    it('defaults to ToastLayout.DEFAULT when unset', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(layoutOf(id)).toBe(ToastLayout.DEFAULT);
    });

    it('stamps data-brents-toasts-layout from an explicit layout option', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, layout: ToastLayout.PROMINENT });
        expect(layoutOf(id)).toBe(ToastLayout.PROMINENT);
    });

    it('falls back to default and warns only once for an unrecognized layout value', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id1 = t.showToast('1', { duration: 0, layout: 'nope' });
        const id2 = t.showToast('2', { duration: 0, layout: 'nope' });
        expect(layoutOf(id1)).toBe(ToastLayout.DEFAULT);
        expect(layoutOf(id2)).toBe(ToastLayout.DEFAULT);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('every built-in ToastLayout value stamps correctly with no warning', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        for (const layout of Object.values(ToastLayout)) {
            const id = t.showToast('x', { duration: 0, layout });
            expect(layoutOf(id)).toBe(layout);
        }
        expect(warnSpy).not.toHaveBeenCalled();
        warnSpy.mockRestore();
    });

    it('registerToastLayout() lets a custom name through with no warning', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        registerToastLayout('custom-layout-test');
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, layout: 'custom-layout-test' });
        expect(layoutOf(id)).toBe('custom-layout-test');
        expect(warnSpy).not.toHaveBeenCalled();
        warnSpy.mockRestore();
    });

    it('updateToast() changes an already-rendered toast\'s layout without touching message/buttons', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, buttons: [{ label: 'Undo', onClick: () => {} }] });
        expect(layoutOf(id)).toBe(ToastLayout.DEFAULT);
        t.updateToast(id, { layout: ToastLayout.PROMINENT });
        expect(layoutOf(id)).toBe(ToastLayout.PROMINENT);
        const toast = document.getElementById(id)!;
        expect(toast.querySelector('.brents-toasts-toast-message')!.textContent).toBe('x');
        expect(toast.querySelectorAll('.brents-toasts-toast-action').length).toBe(1);
    });
});

describe('modifiers', () => {
    afterEach(cleanup);

    function modifiersOf(id: string): string[] {
        const attr = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!.dataset.brentsToastsModifiers;
        return attr ? attr.split(' ') : [];
    }

    it('defaults to no data-brents-toasts-modifiers attribute when unset and layout implies none', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!.dataset.brentsToastsModifiers).toBeUndefined();
    });

    it('stamps data-brents-toasts-modifiers from an explicit modifiers option', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, modifiers: [ToastModifier.COMPACT, ToastModifier.STACKED_ACTIONS] });
        expect(modifiersOf(id).sort()).toEqual(['compact', 'stacked-actions']);
    });

    it('unions explicit modifiers with the ones the active layout implies, deduplicated', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, layout: ToastLayout.PROMINENT, modifiers: [ToastModifier.FILLED_BACKGROUND, ToastModifier.COMPACT] });
        expect(modifiersOf(id).sort()).toEqual(['close-pinned-right', 'compact', 'filled-background']);
    });

    it('drops an unrecognized modifier and warns only once for it', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id1 = t.showToast('1', { duration: 0, modifiers: ['nope' as never] });
        const id2 = t.showToast('2', { duration: 0, modifiers: ['nope' as never] });
        expect(modifiersOf(id1)).toEqual([]);
        expect(modifiersOf(id2)).toEqual([]);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('every built-in ToastModifier value stamps correctly with no warning', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        for (const modifier of Object.values(ToastModifier)) {
            const id = t.showToast('x', { duration: 0, modifiers: [modifier] });
            expect(modifiersOf(id)).toEqual([modifier]);
        }
        expect(warnSpy).not.toHaveBeenCalled();
        warnSpy.mockRestore();
    });

    it('registerToastModifier() lets a custom name through with no warning', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        registerToastModifier('custom-modifier-test');
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, modifiers: ['custom-modifier-test'] });
        expect(modifiersOf(id)).toEqual(['custom-modifier-test']);
        expect(warnSpy).not.toHaveBeenCalled();
        warnSpy.mockRestore();
    });

    it('registerToastLayout() composes the given modifiers for a custom layout', () => {
        registerToastLayout('custom-composed-layout-test', [ToastModifier.WIDE, ToastModifier.CLOSE_HIDDEN]);
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, layout: 'custom-composed-layout-test' });
        expect(modifiersOf(id).sort()).toEqual(['close-hidden', 'wide']);
    });

    it('updateToast() changes modifiers on an already-rendered toast, and can clear them back off', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        t.updateToast(id, { modifiers: [ToastModifier.COMPACT] });
        expect(modifiersOf(id)).toEqual(['compact']);
        t.updateToast(id, { modifiers: [] });
        expect(document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!.dataset.brentsToastsModifiers).toBeUndefined();
    });

    it('updateToast() re-resolves modifiers when only layout changes, without needing modifiers in the same patch', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        t.updateToast(id, { layout: ToastLayout.PROMINENT });
        expect(modifiersOf(id).sort()).toEqual(['close-pinned-right', 'filled-background']);
    });
});

describe('toast data', () => {
    afterEach(cleanup);

    it('getToastData/setToastData round-trip arbitrary data', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, data: { foo: 1 } });
        expect(t.getToastData(id)).toEqual({ foo: 1 });
        t.setToastData(id, { foo: 2 });
        expect(t.getToastData(id)).toEqual({ foo: 2 });
    });

    it('returns undefined for a nonexistent id or unset data', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(t.getToastData(id)).toBeUndefined();
        expect(t.getToastData('nope')).toBeUndefined();
    });
});

describe('clearBySource', () => {
    afterEach(cleanup);

    it('dismisses only toasts matching the given source, across positions', () => {
        const t = new Toasts();
        const upload1 = t.showToast('1', { duration: 0, source: 'upload', position: ToastPosition.BOTTOM_CENTER });
        const upload2 = t.showToast('2', { duration: 0, source: 'upload', position: ToastPosition.TOP_RIGHT });
        const other = t.showToast('3', { duration: 0, source: 'chat' });
        const unsourced = t.showToast('4', { duration: 0 });

        t.clearBySource('upload');

        expect(document.getElementById(upload1)?.classList.contains('brents-toasts-hiding')).toBe(true);
        expect(document.getElementById(upload2)?.classList.contains('brents-toasts-hiding')).toBe(true);
        expect(document.getElementById(other)?.classList.contains('brents-toasts-hiding')).toBeFalsy();
        expect(document.getElementById(unsourced)?.classList.contains('brents-toasts-hiding')).toBeFalsy();
    });

    it('is a no-op when nothing matches the given source', () => {
        const t = new Toasts();
        const id = t.showToast('1', { duration: 0, source: 'chat' });
        t.clearBySource('upload');
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBeFalsy();
    });

    it('via a different instance still dismisses toasts owned by another instance', () => {
        const a = new Toasts();
        const b = new Toasts();
        const onClose = vi.fn();
        b.showToast('mine', { duration: 0, source: 'upload', onClose });
        a.clearBySource('upload');
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe('getVisibleToastIds', () => {
    afterEach(cleanup);

    it('returns ids of all visible toasts across all snackbars', () => {
        const t = new Toasts();
        const id1 = t.showToast('a', { duration: 0, position: ToastPosition.BOTTOM_CENTER });
        const id2 = t.showToast('b', { duration: 0, position: ToastPosition.TOP_RIGHT });
        const ids = t.getVisibleToastIds();
        expect(ids).toContain(id1);
        expect(ids).toContain(id2);
    });

    it('filters by position when given', () => {
        const t = new Toasts();
        const id1 = t.showToast('a', { duration: 0, position: ToastPosition.BOTTOM_CENTER });
        const id2 = t.showToast('b', { duration: 0, position: ToastPosition.TOP_RIGHT });
        const bottom = t.getVisibleToastIds(ToastPosition.BOTTOM_CENTER);
        expect(bottom).toContain(id1);
        expect(bottom).not.toContain(id2);
    });

    it('excludes brents-toasts-hiding (exit-animating) toasts', () => {
        const t = new Toasts();
        const id = t.showToast('a', { duration: 0 });
        t.removeToast(id);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
        expect(t.getVisibleToastIds()).not.toContain(id);
    });
});

describe('ToastButton.disabled', () => {
    afterEach(cleanup);

    it('renders the button in a disabled state when disabled: true', () => {
        const t = new Toasts();
        const id = t.showToast('m', { duration: 0, buttons: [{ label: 'Go', disabled: true }] });
        const btn = document.getElementById(id)!.querySelector<HTMLButtonElement>('.brents-toasts-toast-action');
        expect(btn?.disabled).toBe(true);
    });

    it('leaves other buttons enabled when only one has disabled: true', () => {
        const t = new Toasts();
        const id = t.showToast('m', { duration: 0, buttons: [
            { label: 'Disabled', disabled: true },
            { label: 'Enabled' },
        ] });
        const btns = Array.from(document.getElementById(id)!.querySelectorAll<HTMLButtonElement>('.brents-toasts-toast-action'));
        expect(btns[0].disabled).toBe(true);
        expect(btns[1].disabled).toBe(false);
    });
});

describe('confirmButton', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    function actionLabels(id: string): (string | null)[] {
        return Array.from(document.getElementById(id)!.querySelectorAll('.brents-toasts-toast-actions button')).map(b => b.textContent);
    }

    function clickAction(id: string, label: string): void {
        const btn = Array.from(document.getElementById(id)!.querySelectorAll<HTMLButtonElement>('.brents-toasts-toast-actions button'))
            .find(b => b.textContent === label);
        btn!.click();
    }

    it('clicking it swaps the whole toast (message + every button), not just its own label', () => {
        const t = new Toasts();
        const onConfirm = vi.fn();
        const id = t.showToast('3 items selected.', { duration: 0, buttons: [t.confirmButton('Delete', onConfirm)] });

        expect(actionLabels(id)).toEqual(['Delete']);
        clickAction(id, 'Delete');

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Are you sure?');
        expect(actionLabels(id)).toEqual(['Yes', 'No']);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('"No" restores the original message and buttons without running onConfirm', () => {
        const t = new Toasts();
        const onConfirm = vi.fn();
        const id = t.showToast('3 items selected.', { duration: 0, buttons: [t.confirmButton('Delete', onConfirm)] });

        clickAction(id, 'Delete');
        clickAction(id, 'No');

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('3 items selected.');
        expect(actionLabels(id)).toEqual(['Delete']);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('"Yes" runs onConfirm, flashes the done message, then restores the original content', async () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const onConfirm = vi.fn();
        const id = t.showToast('3 items selected.', { duration: 0, buttons: [t.confirmButton('Delete', onConfirm)] });

        clickAction(id, 'Delete');
        clickAction(id, 'Yes');

        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Done');
        expect(actionLabels(id)).toEqual([]);

        await vi.advanceTimersByTimeAsync(2000);
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('3 items selected.');
        expect(actionLabels(id)).toEqual(['Delete']);
    });

    it('disables every action while an async onConfirm is pending, then restores after it resolves', async () => {
        const t = new Toasts();
        let resolveConfirm: () => void;
        const onConfirm = vi.fn(() => new Promise<void>(resolve => { resolveConfirm = resolve; }));
        const id = t.showToast('x', { duration: 0, buttons: [t.confirmButton('Delete', onConfirm, { doneMessage: null })] });

        clickAction(id, 'Delete');
        clickAction(id, 'Yes');

        const buttons = Array.from(document.getElementById(id)!.querySelectorAll<HTMLButtonElement>('.brents-toasts-toast-actions button'));
        expect(buttons.every(b => b.disabled)).toBe(true);

        resolveConfirm!();
        await Promise.resolve();
        await Promise.resolve();

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('x');
        expect(actionLabels(id)).toEqual(['Delete']);
    });

    it('doneMessage: null skips the "Done" flash and restores immediately', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, buttons: [t.confirmButton('Delete', () => {}, { doneMessage: null })] });

        clickAction(id, 'Delete');
        clickAction(id, 'Yes');

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('x');
        expect(actionLabels(id)).toEqual(['Delete']);
    });

    it('honors custom confirmMessage/yesLabel/noLabel', () => {
        const t = new Toasts();
        const id = t.showToast('x', {
            duration: 0,
            buttons: [t.confirmButton('Delete', () => {}, { confirmMessage: 'Really delete?', yesLabel: 'Confirm', noLabel: 'Cancel' })],
        });

        clickAction(id, 'Delete');
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Really delete?');
        expect(actionLabels(id)).toEqual(['Confirm', 'Cancel']);
    });

    it('resets the toast timer on every click of the flow', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 5000, buttons: [t.confirmButton('Delete', () => {}, { doneMessage: null })] });

        vi.advanceTimersByTime(4000);
        clickAction(id, 'Delete');
        expect(t.getToastTimer(id)!.remaining).toBe(5000);

        vi.advanceTimersByTime(4000);
        clickAction(id, 'No');
        expect(t.getToastTimer(id)!.remaining).toBe(5000);
    });

    function colorOf(id: string): string {
        return document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast-close')!.style.getPropertyValue('--brents-toasts-color');
    }

    it('confirmColor/pendingColor/doneColor swap the toast color per step, "No" restores the original', async () => {
        vi.useFakeTimers();
        const t = new Toasts();
        let resolveConfirm: () => void;
        const onConfirm = vi.fn(() => new Promise<void>(resolve => { resolveConfirm = resolve; }));
        const id = t.showToast('x', {
            duration: 0,
            color: ToastColor.WARNING,
            buttons: [t.confirmButton('Delete', onConfirm, {
                confirmColor: ToastColor.ERROR,
                pendingColor: ToastColor.INFO,
                doneColor: ToastColor.SUCCESS,
            })],
        });

        expect(colorOf(id)).toBe(ToastColor.WARNING);
        clickAction(id, 'Delete');
        expect(colorOf(id)).toBe(ToastColor.ERROR);

        clickAction(id, 'Yes');
        expect(colorOf(id)).toBe(ToastColor.INFO);

        resolveConfirm!();
        await vi.advanceTimersByTimeAsync(0);
        expect(colorOf(id)).toBe(ToastColor.SUCCESS);

        await vi.advanceTimersByTimeAsync(2000);
        expect(colorOf(id)).toBe(ToastColor.WARNING);
    });

    it('"No" restores the original color after a confirmColor step, without ever confirming', () => {
        const t = new Toasts();
        const id = t.showToast('x', {
            duration: 0,
            color: ToastColor.WARNING,
            buttons: [t.confirmButton('Delete', () => {}, { confirmColor: ToastColor.ERROR })],
        });

        clickAction(id, 'Delete');
        expect(colorOf(id)).toBe(ToastColor.ERROR);
        clickAction(id, 'No');
        expect(colorOf(id)).toBe(ToastColor.WARNING);
    });

    it('pendingMessage replaces the content (and clears buttons) while an async onConfirm is pending', async () => {
        const t = new Toasts();
        let resolveConfirm: () => void;
        const onConfirm = vi.fn(() => new Promise<void>(resolve => { resolveConfirm = resolve; }));
        const id = t.showToast('x', {
            duration: 0,
            buttons: [t.confirmButton('Delete', onConfirm, { pendingMessage: 'Processing...', doneMessage: null })],
        });

        clickAction(id, 'Delete');
        clickAction(id, 'Yes');

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Processing...');
        expect(actionLabels(id)).toEqual([]);

        resolveConfirm!();
        await Promise.resolve();
        await Promise.resolve();

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('x');
        expect(actionLabels(id)).toEqual(['Delete']);
    });

    it('doneAction: "close" removes the toast instead of restoring, after the doneMessage flash', async () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', {
            duration: 0,
            buttons: [t.confirmButton('Delete', () => {}, { doneMessage: 'Deleted!', doneTimeoutMs: 500, doneAction: 'close' })],
        });

        clickAction(id, 'Delete');
        clickAction(id, 'Yes');
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Deleted!');
        expect(document.getElementById(id)).not.toBeNull();

        await vi.advanceTimersByTimeAsync(500);
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
        // removeToast() itself still runs the exit animation (300ms for the default
        // SLIDE animation) before actually detaching the element from the DOM.
        await vi.advanceTimersByTimeAsync(300);
        expect(document.getElementById(id)).toBeNull();
    });

    it('doneAction: "close" with doneMessage: null closes immediately, without a flash', async () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', {
            duration: 0,
            buttons: [t.confirmButton('Delete', () => {}, { doneMessage: null, doneAction: 'close' })],
        });

        clickAction(id, 'Delete');
        clickAction(id, 'Yes');
        expect(document.getElementById(id)?.classList.contains('brents-toasts-hiding')).toBe(true);
        await vi.advanceTimersByTimeAsync(300);
        expect(document.getElementById(id)).toBeNull();
    });

    it('a rejected onConfirm always restores, even with doneAction: "close"', async () => {
        const t = new Toasts();
        const onConfirm = vi.fn(() => Promise.reject(new Error('boom')));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const id = t.showToast('x', {
            duration: 0,
            buttons: [t.confirmButton('Delete', onConfirm, { doneMessage: null, doneAction: 'close' })],
        });

        clickAction(id, 'Delete');
        clickAction(id, 'Yes');
        await Promise.resolve();
        await Promise.resolve();

        expect(document.getElementById(id)).not.toBeNull();
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('x');
        expect(actionLabels(id)).toEqual(['Delete']);
        warn.mockRestore();
    });
});

describe('title-only / undefined message (#26)', () => {
    afterEach(cleanup);

    it('ToastBuilder with no message and only a title does not throw', () => {
        const t = new Toasts();
        expect(() => new ToastBuilder(undefined, t).withTitle('some title').show()).not.toThrow();
    });

    it('renders the title with an empty message instead of crashing', () => {
        const t = new Toasts();
        const id = new ToastBuilder(undefined, t).withTitle('some title').show();
        const el = document.getElementById(id)!;
        expect(el.querySelector('.brents-toasts-toast-title')?.textContent).toBe('some title');
        expect(el.querySelector('.brents-toasts-toast-message')?.textContent).toBe('');
    });

    it('renderTextWithBreaks-backed fields tolerate an undefined value directly via showToast', () => {
        const t = new Toasts();
        expect(() => t.showToast(undefined as unknown as string, { duration: 0 })).not.toThrow();
    });
});

describe('withX(boolean) builder defaults (#28)', () => {
    afterEach(cleanup);

    it('withAllowHtml() with no argument enables it, while the library default stays false', () => {
        const t = new Toasts();
        expect(t.config.allowHtml).toBe(false);
        const id = new ToastBuilder('<b>x</b>', t).withAllowHtml().show();
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-message b')).not.toBeNull();
    });

    it('withClosable()/withPauseOnHover()/withAllowLineBreaks() with no argument all default to true', () => {
        const t = new Toasts();
        const id = new ToastBuilder('x', t).withClosable().withPauseOnHover().withAllowLineBreaks().withDuration(0).show();
        const row = document.getElementById(id)!.querySelector('.brents-toasts-toast-row')!;
        expect(row.classList.contains('brents-toasts-closable')).toBe(true);
    });
});

describe('titleMode (#27)', () => {
    afterEach(cleanup);

    it('defaults to stacked: title is a sibling block before the message', () => {
        const t = new Toasts();
        const id = t.showToast('body', { title: 'Head', duration: 0 });
        const content = document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!;
        const title = content.querySelector('.brents-toasts-toast-title')!;
        const message = content.querySelector('.brents-toasts-toast-message')!;
        expect(title.tagName).toBe('DIV');
        expect(message.contains(title)).toBe(false);
        expect(message.textContent).toBe('body');
    });

    it('titleMode: "inline" renders the title as a bold lead-in inside the message', () => {
        const t = new Toasts();
        const id = t.showToast('body', { title: 'Head', titleMode: 'inline', duration: 0 });
        const content = document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!;
        const message = content.querySelector('.brents-toasts-toast-message')!;
        const inlineTitle = message.querySelector('b.brents-toasts-toast-title')!;
        expect(inlineTitle).not.toBeNull();
        expect(inlineTitle.textContent).toBe('Head');
        expect(message.textContent).toBe('Head body');
        // No separate stacked title block - the only .brents-toasts-toast-title in the
        // whole content is the inline one nested inside .brents-toasts-toast-message.
        expect(content.querySelectorAll('.brents-toasts-toast-title').length).toBe(1);
        expect(message.contains(content.querySelector('.brents-toasts-toast-title')!)).toBe(true);
    });

    it('titleMode never lets title HTML through, even inline', () => {
        const t = new Toasts();
        const id = t.showToast('msg', { title: '<b>bold</b>', titleMode: 'inline', allowHtml: true, duration: 0 });
        const inlineTitle = document.getElementById(id)!.querySelector('b.brents-toasts-toast-title')!;
        expect(inlineTitle.querySelector('b')).toBeNull();
        expect(inlineTitle.textContent).toBe('<b>bold</b>');
    });

    it('configure({ titleMode }) sets the library-wide default; ToastBuilder.withTitle(title, mode) overrides per toast', () => {
        const t = new Toasts();
        t.configure({ titleMode: 'inline' });
        const id1 = t.showToast('body', { title: 'Head', duration: 0 });
        expect(document.getElementById(id1)!.querySelector('.brents-toasts-toast-message b.brents-toasts-toast-title')).not.toBeNull();

        const id2 = new ToastBuilder('body', t).withTitle('Head', 'stacked').withDuration(0).show();
        const el2 = document.getElementById(id2)!;
        const title2 = el2.querySelector('.brents-toasts-toast-title')!;
        expect(title2).not.toBeNull();
        expect(el2.querySelector('.brents-toasts-toast-message')!.contains(title2)).toBe(false);
    });

    it('updateToast({ titleMode }) rebuilds the content in the new mode', () => {
        const t = new Toasts();
        const id = t.showToast('body', { title: 'Head', duration: 0 });
        t.updateToast(id, { titleMode: 'inline' });
        const content = document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!;
        expect(content.querySelector('.brents-toasts-toast-message b.brents-toasts-toast-title')).not.toBeNull();
    });

    it('ToastBuilder.withTitleMode() sets titleMode independently of withTitle()', () => {
        const t = new Toasts();
        const id = new ToastBuilder('body', t).withTitle('Head').withTitleMode('inline').withDuration(0).show();
        const content = document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!;
        expect(content.querySelector('.brents-toasts-toast-message b.brents-toasts-toast-title')).not.toBeNull();
    });
});

describe('transition', () => {
    afterEach(() => { vi.useRealTimers(); cleanup(); });

    function toastOf(id: string): HTMLElement {
        return document.getElementById(id)!.querySelector('.brents-toasts-toast') as HTMLElement;
    }

    it('defers the DOM update behind a fade when transition: FADE, instead of applying it instantly', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.updateToast(id, { message: 'Updated', transition: ToastTransition.FADE });

        // Not applied yet - still mid fade-out.
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Original');
        expect(toast.style.opacity).toBe('0');

        vi.advanceTimersByTime(150);
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Updated');
        expect(toast.style.opacity).toBe('1');
    });

    it('applies instantly, with no opacity change, when transition is omitted', () => {
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.updateToast(id, { message: 'Updated' });

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Updated');
        expect(toast.style.opacity).toBe('');
    });

    it('applies instantly, with no opacity change, when transition: NONE', () => {
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.updateToast(id, { message: 'Updated', transition: ToastTransition.NONE });

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Updated');
        expect(toast.style.opacity).toBe('');
    });

    it('does not fade when transition: FADE but the patch has no visual keys', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.updateToast(id, { data: { foo: 1 }, transition: ToastTransition.FADE });

        expect(toast.style.opacity).toBe('');
        expect(t.getToastData(id)).toEqual({ foo: 1 });
    });

    it('shakes left-right and applies the mutation immediately when transition: SHAKE_LR', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.updateToast(id, { message: 'Updated', transition: ToastTransition.SHAKE_LR });

        // Applied right away - shake plays over the new content, doesn't hide it first.
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Updated');
        expect(toast.style.transform).toBe('translateX(-8px)');

        vi.advanceTimersByTime(7 * 60);
        expect(toast.style.transform).toBe('');
    });

    it('falls back to FADE with a one-time warning for an unregistered transition name', () => {
        vi.useFakeTimers();
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.updateToast(id, { message: 'Updated', transition: 'nope' });
        expect(toast.style.opacity).toBe('0'); // fell back to the fade
        vi.advanceTimersByTime(150);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('runs a custom transition registered via registerToastTransition', () => {
        const runSpy = vi.fn((toast: HTMLElement, mutate: () => void) => mutate());
        registerToastTransition('custom-test', { run: runSpy });
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });

        t.updateToast(id, { message: 'Updated', transition: 'custom-test' });

        expect(runSpy).toHaveBeenCalledTimes(1);
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Updated');
    });
});

describe('playToastTransition', () => {
    afterEach(() => { vi.useRealTimers(); cleanup(); });

    function toastOf(id: string): HTMLElement {
        return document.getElementById(id)!.querySelector('.brents-toasts-toast') as HTMLElement;
    }

    it('plays SHAKE_LR on the toast card with no content change', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.playToastTransition(id, ToastTransition.SHAKE_LR);

        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Original');
        expect(toast.style.transform).toBe('translateX(-8px)');

        vi.advanceTimersByTime(7 * 60);
        expect(toast.style.transform).toBe('');
    });

    it('plays FADE on the toast card with no content change', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t.playToastTransition(id, ToastTransition.FADE);
        expect(toast.style.opacity).toBe('0');

        vi.advanceTimersByTime(150);
        expect(toast.style.opacity).toBe('1');
        expect(document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Original');
    });

    it('is a no-op for a nonexistent id', () => {
        const t = new Toasts();
        expect(() => t.playToastTransition('nope', ToastTransition.SHAKE_LR)).not.toThrow();
    });

    it('runs a custom transition registered via registerToastTransition', () => {
        const runSpy = vi.fn((_toast: HTMLElement, mutate: () => void) => mutate());
        registerToastTransition('custom-play-test', { run: runSpy });
        const t = new Toasts();
        const id = t.showToast('Original', { duration: 0 });

        t.playToastTransition(id, 'custom-play-test');

        expect(runSpy).toHaveBeenCalledTimes(1);
    });

    it('delegates to the owning instance for a toast created by another same-position instance', () => {
        vi.useFakeTimers();
        const t1 = new Toasts();
        const t2 = new Toasts();
        const id = t1.showToast('Original', { duration: 0 });
        const toast = toastOf(id);

        t2.playToastTransition(id, ToastTransition.SHAKE_LR);

        expect(toast.style.transform).toBe('translateX(-8px)');
    });
});

describe('getToastState (#68)', () => {
    afterEach(() => { vi.useRealTimers(); cleanup(); });

    it('returns null for a nonexistent id', () => {
        const t = new Toasts();
        expect(t.getToastState('nope')).toBeNull();
    });

    it('returns the resolved options and message for a freshly shown toast', () => {
        const t = new Toasts();
        const id = t.showToast('Hello', { title: 'T', severity: ToastSeverity.SUCCESS, duration: 0, closable: true });
        const state = t.getToastState(id)!;
        expect(state.message).toBe('Hello');
        expect(state.title).toBe('T');
        expect(state.severity).toBe(ToastSeverity.SUCCESS);
        expect(state.closable).toBe(true);
        expect(state.timer).toBeNull();
        expect(state.detailsOpen).toBe(false);
        expect(state.transitioning).toBe(false);
        expect(state.inStepAction).toBe(false);
    });

    it('reflects updateToast patches, not just the original showToast() call', () => {
        const t = new Toasts();
        const id = t.showToast('a', { duration: 0 });
        t.updateToast(id, { message: 'b', color: '#123456' });
        const state = t.getToastState(id)!;
        expect(state.message).toBe('b');
        expect(state.color).toBe('#123456');
    });

    it('timer mirrors getToastTimer for a timed toast, and is null for a sticky one', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const timedId = t.showToast('x', { duration: 5000 });
        expect(t.getToastState(timedId)!.timer).toEqual({ duration: 5000, remaining: 5000, paused: false });

        const stickyId = t.showToast('y', { duration: 0 });
        expect(t.getToastState(stickyId)!.timer).toBeNull();
    });

    it('detailsOpen reflects whether the details block is currently expanded', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, details: ['d1'] });
        expect(t.getToastState(id)!.detailsOpen).toBe(false);

        (document.getElementById(id)!.querySelector('.brents-toasts-toast-actions button') as HTMLButtonElement).click();
        expect(t.getToastState(id)!.detailsOpen).toBe(true);
    });

    it('transitioning is true while a playToastTransition() FADE/SHAKE_LR is playing, false once it settles', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });

        t.playToastTransition(id, ToastTransition.FADE);
        expect(t.getToastState(id)!.transitioning).toBe(true);
        vi.advanceTimersByTime(300); // FADE_DURATION_MS * 2
        expect(t.getToastState(id)!.transitioning).toBe(false);

        t.playToastTransition(id, ToastTransition.SHAKE_LR);
        expect(t.getToastState(id)!.transitioning).toBe(true);
        vi.advanceTimersByTime(7 * 60);
        expect(t.getToastState(id)!.transitioning).toBe(false);
    });

    it('transitioning tracks an updateToast(id, { transition }) transition too', () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });

        t.updateToast(id, { message: 'y', transition: ToastTransition.FADE });
        expect(t.getToastState(id)!.transitioning).toBe(true);
        vi.advanceTimersByTime(300);
        expect(t.getToastState(id)!.transitioning).toBe(false);
    });

    it('never reports transitioning for NONE or a custom transition without durationMs', () => {
        vi.useFakeTimers();
        registerToastTransition('custom-no-duration', { run: (_toast, mutate) => mutate() });
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });

        t.playToastTransition(id, ToastTransition.NONE);
        expect(t.getToastState(id)!.transitioning).toBe(false);

        t.playToastTransition(id, 'custom-no-duration');
        expect(t.getToastState(id)!.transitioning).toBe(false);
    });

    it('inStepAction reflects a stepButton() past its first step', () => {
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, buttons: [t.stepButton([{ label: 'Copy' }, { label: 'Copied!' }])] });
        expect(t.getToastState(id)!.inStepAction).toBe(false);

        (document.getElementById(id)!.querySelector('.brents-toasts-toast-action') as HTMLButtonElement).click();
        expect(t.getToastState(id)!.inStepAction).toBe(true);
    });

    it('inStepAction is true while an async step\'s onClick is still settling', async () => {
        const t = new Toasts();
        let resolveStep: () => void;
        const id = t.showToast('x', {
            duration: 0,
            buttons: [t.stepButton([{ label: 'Go', onClick: () => new Promise<void>(resolve => { resolveStep = resolve; }) }, { label: 'Done' }])],
        });

        (document.getElementById(id)!.querySelector('.brents-toasts-toast-action') as HTMLButtonElement).click();
        expect(t.getToastState(id)!.inStepAction).toBe(true);

        resolveStep!();
        await Promise.resolve();
        await Promise.resolve();
        expect(t.getToastState(id)!.inStepAction).toBe(true); // advanced to step index 1, still non-first
    });

    it('inStepAction also catches confirmButton()\'s pending onConfirm, but not its Yes/No prompt', async () => {
        const t = new Toasts();
        let resolveConfirm: () => void;
        const onConfirm = vi.fn(() => new Promise<void>(resolve => { resolveConfirm = resolve; }));
        const id = t.showToast('x', { duration: 0, buttons: [t.confirmButton('Delete', onConfirm, { doneMessage: null })] });

        const click = (label: string) => {
            const btn = Array.from(document.getElementById(id)!.querySelectorAll<HTMLButtonElement>('.brents-toasts-toast-action'))
                .find(b => b.textContent === label)!;
            btn.click();
        };

        click('Delete');
        expect(t.getToastState(id)!.inStepAction).toBe(false); // Yes/No prompt shown, nothing disabled yet

        click('Yes');
        expect(t.getToastState(id)!.inStepAction).toBe(true); // pending onConfirm disables every button

        resolveConfirm!();
        await Promise.resolve();
        await Promise.resolve();
        expect(t.getToastState(id)!.inStepAction).toBe(false);
    });

    it('delegates to the owning instance for a toast created by another same-position instance', () => {
        const t1 = new Toasts();
        const t2 = new Toasts();
        const id = t1.showToast('x', { duration: 0, title: 'from t1' });
        expect(t2.getToastState(id)!.title).toBe('from t1');
    });
});

describe('promise', () => {
    afterEach(cleanup);

    function messageOf(id: string): string | null {
        return document.getElementById(id)!.querySelector('.brents-toasts-toast-content')!.textContent;
    }
    function colorOf(id: string): string {
        return document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast-close')!.style.getPropertyValue('--brents-toasts-color');
    }

    it('shows the loading message as a sticky toast, then patches it to success on resolve', async () => {
        const t = new Toasts();
        let resolve!: (v: string) => void;
        const p = new Promise<string>(r => { resolve = r; });

        const returned = t.promise(p, { loading: 'Loading...', success: (data) => `Got ${data}` });
        expect(returned).toBe(p);

        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;
        expect(messageOf(toastId)).toBe('Loading...');
        expect(t.getToastTimer(toastId)).toBeNull(); // sticky while pending

        resolve('posts');
        await Promise.resolve();
        await Promise.resolve();

        expect(messageOf(toastId)).toBe('Got posts');
        expect(colorOf(toastId)).toBe(ToastColor.SUCCESS);
    });

    it('patches to an error message and color on rejection', async () => {
        const t = new Toasts();
        let reject!: (e: unknown) => void;
        const p = new Promise<string>((_res, rej) => { reject = rej; });
        p.catch(() => {}); // the returned promise is the caller's to handle

        t.promise(p, { loading: 'Loading...', error: (err) => `Failed: ${(err as Error).message}` });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

        reject(new Error('boom'));
        await Promise.resolve();
        await Promise.resolve();

        expect(messageOf(toastId)).toBe('Failed: boom');
        expect(colorOf(toastId)).toBe(ToastColor.ERROR);
    });

    it('dismisses the toast on an outcome with no matching message', async () => {
        const t = new Toasts();
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...' });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

        await Promise.resolve();
        await Promise.resolve();

        expect(document.getElementById(toastId)?.classList.contains('brents-toasts-hiding')).toBe(true);
    });

    it('accepts a plain string/object for loading and success/error alike', async () => {
        const t = new Toasts();
        const p = Promise.resolve('x');
        t.promise(p, { loading: { message: 'Loading...', closable: false }, success: 'Done!' });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;
        expect(document.getElementById(toastId)!.querySelector('.brents-toasts-toast-row')?.classList.contains('brents-toasts-closable')).toBe(false);

        await Promise.resolve();
        await Promise.resolve();
        expect(messageOf(toastId)).toBe('Done!');
    });

    it('shared options apply to loading and outcome toasts, with per-state message overrides winning', async () => {
        const t = new Toasts();
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...', success: { message: 'Done!', color: ToastColor.WARNING } }, { closable: false });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;
        expect(document.getElementById(toastId)!.querySelector('.brents-toasts-toast-row')?.classList.contains('brents-toasts-closable')).toBe(false);

        await Promise.resolve();
        await Promise.resolve();
        expect(colorOf(toastId)).toBe(ToastColor.WARNING);
        expect(document.getElementById(toastId)!.querySelector('.brents-toasts-toast-row')?.classList.contains('brents-toasts-closable')).toBe(false);
    });

    it('crossfades the loading -> success patch when transition: FADE is set on the outcome', async () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...', success: { message: 'Done!', transition: ToastTransition.FADE } });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;
        const toast = document.getElementById(toastId)!.querySelector('.brents-toasts-toast') as HTMLElement;

        await vi.advanceTimersByTimeAsync(0); // flush the promise's .then microtask

        // Mid-fade: opacity dropped, but the DOM swap hasn't happened yet.
        expect(toast.style.opacity).toBe('0');
        expect(messageOf(toastId)).toBe('Loading...');

        await vi.advanceTimersByTimeAsync(150);
        expect(messageOf(toastId)).toBe('Done!');
        expect(toast.style.opacity).toBe('1');
        vi.useRealTimers();
    });

    describe('timeout', () => {
        afterEach(() => vi.useRealTimers());

        it('is disabled by default - the loading toast waits indefinitely', async () => {
            vi.useFakeTimers();
            const t = new Toasts();
            const p = new Promise<string>(() => {}); // never settles
            t.promise(p, { loading: 'Loading...', timeout: 'Timed out' });
            const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

            await vi.advanceTimersByTimeAsync(1_000_000);
            expect(messageOf(toastId)).toBe('Loading...');
        });

        it('patches the toast to messages.timeout if the promise has not settled within options.timeout', async () => {
            vi.useFakeTimers();
            const t = new Toasts();
            const p = new Promise<string>(() => {}); // never settles
            t.promise(p, { loading: 'Loading...', timeout: () => 'Taking too long' }, { timeout: 5000 });
            const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

            await vi.advanceTimersByTimeAsync(5000);
            expect(messageOf(toastId)).toBe('Taking too long');
            expect(colorOf(toastId)).toBe(ToastColor.WARNING);
        });

        it('dismisses the toast on timeout when messages.timeout is omitted', async () => {
            vi.useFakeTimers();
            const t = new Toasts();
            const p = new Promise<string>(() => {});
            t.promise(p, { loading: 'Loading...' }, { timeout: 5000 });
            const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

            await vi.advanceTimersByTimeAsync(5000);
            expect(document.getElementById(toastId)?.classList.contains('brents-toasts-hiding')).toBe(true);
        });

        it('falls back to configure()\'s promiseTimeout when options.timeout is unset', async () => {
            vi.useFakeTimers();
            const t = new Toasts();
            t.configure({ promiseTimeout: 3000 });
            const p = new Promise<string>(() => {});
            t.promise(p, { loading: 'Loading...', timeout: 'Timed out' });
            const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

            await vi.advanceTimersByTimeAsync(3000);
            expect(messageOf(toastId)).toBe('Timed out');
        });

        it('does not fire the timeout if the promise settles first', async () => {
            vi.useFakeTimers();
            const t = new Toasts();
            const p = Promise.resolve('x');
            // duration: 0 keeps the success toast sticky so this test can advance past the
            // (now-cleared) timeout without the default auto-dismiss timer removing it first.
            t.promise(p, { loading: 'Loading...', success: { message: 'Done!', duration: 0 }, timeout: 'Timed out' }, { timeout: 5000 });
            const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

            await vi.advanceTimersByTimeAsync(0);
            expect(messageOf(toastId)).toBe('Done!');

            await vi.advanceTimersByTimeAsync(5000);
            expect(messageOf(toastId)).toBe('Done!'); // unaffected by the now-cleared timeout
        });

        it('ignores a late success/error settle after the toast has already timed out', async () => {
            vi.useFakeTimers();
            const t = new Toasts();
            let resolve!: (v: string) => void;
            const p = new Promise<string>(r => { resolve = r; });
            t.promise(p, { loading: 'Loading...', success: 'Done!', timeout: 'Timed out' }, { timeout: 5000 });
            const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

            await vi.advanceTimersByTimeAsync(5000);
            expect(messageOf(toastId)).toBe('Timed out');

            resolve('late');
            await vi.advanceTimersByTimeAsync(0);
            expect(messageOf(toastId)).toBe('Timed out'); // the late resolve no longer touches the toast
        });
    });
});

describe('error handling / dev diagnostics', () => {
    afterEach(cleanup);

    it('a throwing onClose is caught and warned about, but cleanup still completes', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0, onClose: () => { throw new Error('boom'); } });
        expect(() => t.removeToast(id)).not.toThrow();
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(t.getToastTimer(id)).toBeNull();
        warnSpy.mockRestore();
    });

    it('a throwing button onClick is caught and warned about, not propagated', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id = t.showToast('x', {
            duration: 0,
            buttons: [{ label: 'Go', onClick: () => { throw new Error('boom'); } }],
        });
        const button = document.getElementById(id)!.querySelector<HTMLButtonElement>('.brents-toasts-toast-action')!;
        expect(() => button.click()).not.toThrow();
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('a throwing promise() message resolver is caught and warned about, leaving the prior message untouched', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const p = Promise.resolve('x');
        t.promise(p, { loading: 'Loading...', success: () => { throw new Error('boom'); } });
        const toastId = document.querySelector('.brents-toasts-toast-container')!.id;

        await Promise.resolve();
        await Promise.resolve();

        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(document.getElementById(toastId)!.querySelector('.brents-toasts-toast-content')!.textContent).toBe('Loading...');
        warnSpy.mockRestore();
    });

    it('configure({ maxToasts: invalid }) warns once and falls back to the library default', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        t.configure({ maxToasts: -1 });
        expect(t.config.maxToasts).toBe(5);
        t.configure({ maxToasts: NaN });
        expect(t.config.maxToasts).toBe(5);
        expect(warnSpy).toHaveBeenCalledTimes(2);
        warnSpy.mockRestore();
    });

    it('configurePosition({ maxToasts: invalid }) warns and drops back to the global default', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        t.configure({ maxToasts: 7 });
        t.configurePosition(ToastPosition.TOP_RIGHT, { maxToasts: 0 });
        for (let i = 0; i < 8; i++) t.showToast(`toast ${i}`, { duration: 0, position: ToastPosition.TOP_RIGHT });
        const snackbar = document.querySelector('.brents-toasts-snackbar[data-position="top-right"]')!;
        const active = Array.from(snackbar.children).filter(c => !c.classList.contains('brents-toasts-hiding'));
        expect(active.length).toBe(7); // fell back to the global maxToasts, not unbounded
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it('resetConfig() reverts configure() changes back to DEFAULT_CONFIG, leaving positionConfig untouched (#70)', () => {
        const t = new Toasts();
        t.configure({ duration: 9999, closable: false, maxToasts: 2 });
        t.configurePosition(ToastPosition.TOP_RIGHT, { maxToasts: 1 });
        t.resetConfig();
        expect(t.config).toEqual(DEFAULT_CONFIG);
        expect(t.positionConfig.get(ToastPosition.TOP_RIGHT)).toEqual({ maxToasts: 1 });
    });

    it('an invalid duration (negative or NaN) warns once per bad value and falls back to the configured default', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        t.configure({ duration: 4000 });
        const id1 = t.showToast('x', { duration: -1 });
        expect(t.getToastTimer(id1)?.duration).toBe(4000);
        const id2 = t.showToast('y', { duration: NaN });
        expect(t.getToastTimer(id2)?.duration).toBe(4000);
        expect(warnSpy).toHaveBeenCalledTimes(2);
        warnSpy.mockRestore();
    });

    it('duration: 0 (sticky) is still valid and does not warn', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const id = t.showToast('x', { duration: 0 });
        expect(t.getToastTimer(id)).toBeNull();
        expect(warnSpy).not.toHaveBeenCalled();
        warnSpy.mockRestore();
    });
});

describe('headless / unstyled mode: configure({ injectStyles, injectLayoutStyles }) (#86)', () => {
    // Both injected <style> tags are single document-wide resources (not per-instance, see
    // _appendStyle/_appendStyleSheet), so they must be cleared before *and* after each test
    // here regardless of what other describe blocks in this file did first.
    const styleTag = (kind: 'styles' | 'layout') => document.querySelector(`style[data-brents-toasts-styles="${kind}"]`);
    const clearInjectedStyles = () => {
        document.querySelectorAll('style[data-brents-toasts-styles]').forEach((el) => el.remove());
    };
    beforeEach(clearInjectedStyles);
    afterEach(clearInjectedStyles);

    it('injects both toasts.css and toasts-layout.css on first showToast() by default', () => {
        const t = new Toasts();
        t.showToast('x', { duration: 0 });
        expect(styleTag('styles')).not.toBeNull();
        expect(styleTag('layout')).not.toBeNull();
    });

    it('configure({ injectStyles: false }) before the first showToast() skips only the toast-card CSS', () => {
        const t = new Toasts();
        t.configure({ injectStyles: false });
        t.showToast('x', { duration: 0 });
        expect(styleTag('styles')).toBeNull();
        expect(styleTag('layout')).not.toBeNull();
    });

    it('configure({ injectLayoutStyles: false }) before the first showToast() skips only the positioning CSS', () => {
        const t = new Toasts();
        t.configure({ injectLayoutStyles: false });
        t.showToast('x', { duration: 0 });
        expect(styleTag('styles')).not.toBeNull();
        expect(styleTag('layout')).toBeNull();
    });

    it('configure({ injectStyles: false, injectLayoutStyles: false }) skips both', () => {
        const t = new Toasts();
        t.configure({ injectStyles: false, injectLayoutStyles: false });
        t.showToast('x', { duration: 0 });
        expect(styleTag('styles')).toBeNull();
        expect(styleTag('layout')).toBeNull();
    });

    it('does not retroactively remove a stylesheet another instance already injected', () => {
        const a = new Toasts();
        a.showToast('x', { duration: 0 });
        expect(styleTag('styles')).not.toBeNull();
        expect(styleTag('layout')).not.toBeNull();

        const b = new Toasts();
        b.configure({ injectStyles: false, injectLayoutStyles: false });
        b.showToast('y', { duration: 0 });
        expect(styleTag('styles')).not.toBeNull();
        expect(styleTag('layout')).not.toBeNull();
    });

    it('class names/DOM structure stay the same public styling surface with both false', () => {
        const t = new Toasts();
        t.configure({ injectStyles: false, injectLayoutStyles: false });
        const id = t.showToast('x', { duration: 0, closable: true });
        const el = document.getElementById(id)!;
        expect(el.classList.contains('brents-toasts-toast-container')).toBe(true);
        expect(el.querySelector('.brents-toasts-toast-row')).not.toBeNull();
        expect(el.querySelector('.brents-toasts-toast-close')).not.toBeNull();
    });
});

describe('lifecycle events: on()/off() (#69, #72, #73)', () => {
    afterEach(cleanup);

    it('show fires synchronously with { id, severity, message }, the same shape regardless of call shape', () => {
        const onShow = vi.fn();
        const t = new Toasts();
        t.on('show', onShow);

        const id1 = t.showToast('options object', { severity: ToastSeverity.WARNING, duration: 0 });
        const id2 = t.showToast('legacy positional', ToastColor.ERROR, 0);
        const id3 = new ToastBuilder('via builder', t).asSuccess().withDuration(0).show();

        expect(onShow).toHaveBeenCalledTimes(3);
        expect(onShow).toHaveBeenNthCalledWith(1, { id: id1, severity: ToastSeverity.WARNING, message: 'options object' });
        // Legacy positional has no severity param - stays at the configured default (INFO).
        expect(onShow).toHaveBeenNthCalledWith(2, { id: id2, severity: ToastSeverity.INFO, message: 'legacy positional' });
        expect(onShow).toHaveBeenNthCalledWith(3, { id: id3, severity: ToastSeverity.SUCCESS, message: 'via builder' });
    });

    it('show reduces a Node message to its textContent', () => {
        const onShow = vi.fn();
        const t = new Toasts();
        t.on('show', onShow);
        const node = document.createElement('span');
        node.textContent = 'from a node';
        const id = t.showToast(node, { duration: 0 });
        expect(onShow).toHaveBeenCalledWith({ id, severity: ToastSeverity.INFO, message: 'from a node' });
    });

    it('open fires once the toast is mounted into its snackbar, after show', () => {
        const events: string[] = [];
        const t = new Toasts();
        t.on('show', () => events.push('show'));
        t.on('open', () => events.push('open'));
        const id = t.showToast('x', { duration: 0 });
        expect(events).toEqual(['show', 'open']);
        expect(document.getElementById(id)?.parentElement).not.toBeNull();
    });

    it('visible fires once the entrance animation (enterDurationMs) finishes, not before', () => {
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => { cb(0); return 0; });
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const onVisible = vi.fn();
        const t = new Toasts();
        t.on('visible', onVisible);
        const id = t.showToast('x', { duration: 0 }); // default SLIDE, enterDurationMs 300

        expect(onVisible).not.toHaveBeenCalled();
        vi.advanceTimersByTime(299);
        expect(onVisible).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(onVisible).toHaveBeenCalledTimes(1);
        expect(onVisible).toHaveBeenCalledWith({ id });

        rafSpy.mockRestore();
    });

    it('visible fires immediately (no enterDurationMs) for ToastAnimation.NONE', () => {
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => { cb(0); return 0; });
        const onVisible = vi.fn();
        const t = new Toasts();
        t.on('visible', onVisible);
        const id = t.showToast('x', { duration: 0, animation: ToastAnimation.NONE });
        expect(onVisible).toHaveBeenCalledTimes(1);
        expect(onVisible).toHaveBeenCalledWith({ id });
        rafSpy.mockRestore();
    });

    it('never fires visible for a toast that finished exiting before its entrance timeout elapsed', () => {
        registerToastAnimation('fast-exit-test', {
            containerTransition: 'opacity 50ms linear',
            enterFrom() {},
            enterTo() {},
            enterDurationMs: 300,
            exit() {},
            exitDurationMs: 50,
        });
        const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => { cb(0); return 0; });
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const onVisible = vi.fn();
        const t = new Toasts();
        t.on('visible', onVisible);
        const id = t.showToast('x', { duration: 0, animation: 'fast-exit-test' });

        t.removeToast(id);
        vi.advanceTimersByTime(50);
        expect(document.getElementById(id)).toBeNull();

        vi.advanceTimersByTime(250); // total 300 - would have fired visible here if not guarded
        expect(onVisible).not.toHaveBeenCalled();

        rafSpy.mockRestore();
    });

    it('update fires once per updateToast() call, including promise() success/error swaps, with the raw patch', async () => {
        const onUpdate = vi.fn();
        const t = new Toasts();
        t.on('update', onUpdate);

        const id = t.showToast('initial', { duration: 0 });
        expect(onUpdate).not.toHaveBeenCalled(); // not fired for the initial showToast() render

        t.updateToast(id, { message: 'patched' });
        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(onUpdate).toHaveBeenCalledWith({ id, update: { message: 'patched' } });

        onUpdate.mockClear();
        await t.promise(Promise.resolve('x'), { loading: 'Loading...', success: 'Done!' });
        expect(onUpdate).toHaveBeenCalledTimes(1); // the loading -> success patch
        expect(onUpdate.mock.calls[0][0].update.message).toBe('Done!');
    });

    it('pause/resume fire only on a real transition, not for no-op repeats or sticky toasts', () => {
        vi.useFakeTimers();
        const onPause = vi.fn();
        const onResume = vi.fn();
        const t = new Toasts();
        t.on('pause', onPause);
        t.on('resume', onResume);

        const id = t.showToast('x', { duration: 5000 });
        t.pauseToastTimer(id);
        expect(onPause).toHaveBeenCalledTimes(1);
        expect(onPause).toHaveBeenCalledWith({ id });
        t.pauseToastTimer(id); // already paused - no-op, no extra event
        expect(onPause).toHaveBeenCalledTimes(1);

        t.resumeToastTimer(id);
        expect(onResume).toHaveBeenCalledTimes(1);
        expect(onResume).toHaveBeenCalledWith({ id });
        t.resumeToastTimer(id); // already running - no-op
        expect(onResume).toHaveBeenCalledTimes(1);

        const stickyId = t.showToast('sticky', { duration: 0 });
        t.pauseToastTimer(stickyId);
        t.resumeToastTimer(stickyId);
        expect(onPause).toHaveBeenCalledTimes(1); // unchanged
        expect(onResume).toHaveBeenCalledTimes(1); // unchanged
    });

    it('on() returns an unsubscribe function equivalent to off()', () => {
        const t = new Toasts();
        const onShow = vi.fn();
        const stop = t.on('show', onShow);
        t.showToast('a', { duration: 0 });
        expect(onShow).toHaveBeenCalledTimes(1);

        stop();
        t.showToast('b', { duration: 0 });
        expect(onShow).toHaveBeenCalledTimes(1); // no additional call

        const onOpen = vi.fn();
        t.on('open', onOpen);
        t.showToast('c', { duration: 0 });
        expect(onOpen).toHaveBeenCalledTimes(1);
        t.off('open', onOpen);
        t.showToast('d', { duration: 0 });
        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('supports multiple independent listeners on the same event, unlike a single overwritable callback', () => {
        const t = new Toasts();
        const first = vi.fn();
        const second = vi.fn();
        t.on('show', first);
        t.on('show', second);
        t.showToast('x', { duration: 0 });
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('a throwing listener is caught and warned about, without blocking the toast or other listeners', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const t = new Toasts();
        const good = vi.fn();
        t.on('show', () => { throw new Error('boom'); });
        t.on('show', good);

        const id = t.showToast('x', { duration: 0 });

        expect(document.getElementById(id)).not.toBeNull();
        expect(good).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledTimes(1);
        warnSpy.mockRestore();
    });

    it("listeners are scoped per Toasts instance, but the owning instance's listeners still fire when a sibling sharing the same snackbar triggers the mutation", () => {
        const a = new Toasts();
        const b = new Toasts(); // shares the same BOTTOM_CENTER snackbar as `a`
        const aShow = vi.fn();
        const bShow = vi.fn();
        const aUpdate = vi.fn();
        a.on('show', aShow);
        b.on('show', bShow);
        a.on('update', aUpdate);

        const id = a.showToast('mine', { duration: 0 });
        expect(aShow).toHaveBeenCalledTimes(1);
        expect(bShow).not.toHaveBeenCalled();

        b.updateToast(id, { message: 'patched via b' }); // delegates to `a`, the real owner
        expect(aUpdate).toHaveBeenCalledTimes(1);
        expect(aUpdate).toHaveBeenCalledWith({ id, update: { message: 'patched via b' } });
    });
});

describe('close/remove events + dismissal reason (#73)', () => {
    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    function clickAction(id: string, label: string): void {
        const btn = Array.from(document.getElementById(id)!.querySelectorAll<HTMLButtonElement>('.brents-toasts-toast-actions button'))
            .find(b => b.textContent === label);
        btn!.click();
    }

    it("onClose and the 'close' event both report 'user' for a row click, the close button, and confirmButton's close-on-done", () => {
        const t = new Toasts();
        const closeEvent = vi.fn();
        t.on('close', closeEvent);

        const onCloseClick = vi.fn();
        const clickId = t.showToast('x', { duration: 0, animation: ToastAnimation.NONE, onClose: onCloseClick });
        document.getElementById(clickId)!.querySelector('.brents-toasts-toast-row')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(onCloseClick).toHaveBeenCalledWith('user');
        expect(closeEvent).toHaveBeenLastCalledWith({ id: clickId, reason: 'user' });

        const onCloseButton = vi.fn();
        const buttonId = t.showToast('x', {
            duration: 0, animation: ToastAnimation.NONE, onClose: onCloseButton, buttons: [t.closeButton()],
        });
        (document.getElementById(buttonId)!.querySelector('.brents-toasts-toast-actions button') as HTMLButtonElement).click();
        expect(onCloseButton).toHaveBeenCalledWith('user');
        expect(closeEvent).toHaveBeenLastCalledWith({ id: buttonId, reason: 'user' });

        const onCloseConfirm = vi.fn();
        const confirmId = t.showToast('x', {
            duration: 0, animation: ToastAnimation.NONE, onClose: onCloseConfirm,
            buttons: [t.confirmButton('Delete', () => {}, { doneMessage: null, doneAction: 'close' })],
        });
        clickAction(confirmId, 'Delete');
        clickAction(confirmId, 'Yes');
        expect(onCloseConfirm).toHaveBeenCalledWith('user');
        expect(closeEvent).toHaveBeenLastCalledWith({ id: confirmId, reason: 'user' });
    });

    it("reports 'timeout' when the duration timer expires on its own", () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const onClose = vi.fn();
        const closeEvent = vi.fn();
        t.on('close', closeEvent);
        const id = t.showToast('x', { duration: 1000, animation: ToastAnimation.NONE, onClose });

        vi.advanceTimersByTime(1000);

        expect(onClose).toHaveBeenCalledWith('timeout');
        expect(closeEvent).toHaveBeenCalledWith({ id, reason: 'timeout' });
    });

    it("reports 'evicted' when maxToasts + evictOldest removes the oldest toast to make room", () => {
        const t = new Toasts();
        t.configure({ maxToasts: 1, evictOldest: true });
        const onClose = vi.fn();
        const closeEvent = vi.fn();
        t.on('close', closeEvent);
        const oldId = t.showToast('old', { duration: 0, animation: ToastAnimation.NONE, onClose });

        t.showToast('new', { duration: 0, animation: ToastAnimation.NONE });

        expect(onClose).toHaveBeenCalledWith('evicted');
        expect(closeEvent).toHaveBeenCalledWith({ id: oldId, reason: 'evicted' });
    });

    it("reports 'promise' when promise() auto-closes its loading toast for an outcome with no message", async () => {
        const t = new Toasts();
        const closeEvent = vi.fn();
        t.on('close', closeEvent);
        t.promise(Promise.resolve('x'), { loading: 'Loading...' });
        const id = document.querySelector('.brents-toasts-toast-container')!.id;

        await Promise.resolve();
        await Promise.resolve();

        expect(closeEvent).toHaveBeenCalledWith({ id, reason: 'promise' });
    });

    it("defaults to 'programmatic' for a direct removeToast(id) call, overridable via removeToast(id, reason)", () => {
        const t = new Toasts();
        const onClose = vi.fn();
        const closeEvent = vi.fn();
        t.on('close', closeEvent);

        const id1 = t.showToast('x', { duration: 0, animation: ToastAnimation.NONE, onClose });
        t.removeToast(id1);
        expect(onClose).toHaveBeenCalledWith('programmatic');
        expect(closeEvent).toHaveBeenCalledWith({ id: id1, reason: 'programmatic' });

        const id2 = t.showToast('y', { duration: 0, animation: ToastAnimation.NONE });
        const onCloseExplicit = vi.fn();
        t.updateToast(id2, { onClose: onCloseExplicit });
        t.removeToast(id2, 'user');
        expect(onCloseExplicit).toHaveBeenCalledWith('user');
    });

    it("'close' fires at the start of dismissal (element still in the DOM); 'remove' fires later, once the exit animation finishes, with the same reason", () => {
        vi.useFakeTimers();
        const t = new Toasts();
        const events: string[] = [];
        t.on('close', ({ reason }) => events.push(`close:${reason}`));
        t.on('remove', ({ reason }) => events.push(`remove:${reason}`));
        const id = t.showToast('x', { duration: 0 }); // default SLIDE, exitDurationMs 300

        t.removeToast(id, 'user');
        expect(events).toEqual(['close:user']);
        expect(document.getElementById(id)).not.toBeNull(); // still present, mid exit animation

        vi.advanceTimersByTime(299);
        expect(events).toEqual(['close:user']);
        vi.advanceTimersByTime(1);
        expect(events).toEqual(['close:user', 'remove:user']);
        expect(document.getElementById(id)).toBeNull();
    });
});

describe('ToastQuickActions (#22)', () => {
    it('returns pre-translated strings independent of any Toasts instance', () => {
        expect(ToastQuickActions.yes('en')).toBe('Yes');
        expect(ToastQuickActions.no('de')).toBe('Nein');
        expect(ToastQuickActions.cancel('fr')).toBe('Annuler');
    });

    it('all() returns the full bundled set for a locale', () => {
        const all = ToastQuickActions.all('es');
        expect(all.yes).toBe('Sí');
        expect(all.delete).toBe('Eliminar');
    });

    it('falls back to en for an unrecognized locale', () => {
        expect(ToastQuickActions.yes('xx')).toBe('Yes');
    });
});

describe('host-page isolation (#164)', () => {
    const clearInjectedStyles = () => document.querySelectorAll('style[data-brents-toasts-styles]').forEach((el) => el.remove());
    beforeEach(clearInjectedStyles);
    afterEach(() => {
        clearInjectedStyles();
        cleanup();
    });

    it('never adopts a page-owned #snackbar element, and never assigns that id itself', () => {
        const pageSnackbar = document.createElement('div');
        pageSnackbar.id = 'snackbar';
        document.body.appendChild(pageSnackbar);
        const id = new Toasts().showToast('x', { duration: 0 });
        expect(pageSnackbar.contains(document.getElementById(id))).toBe(false);
        expect(pageSnackbar.hasAttribute('aria-label')).toBe(false);
        expect(document.querySelectorAll('#snackbar')).toHaveLength(1);
    });

    it('a page element using one of the old style-tag ids does not block style injection', () => {
        const unrelated = document.createElement('div');
        unrelated.id = 'toasts-styles';
        document.body.appendChild(unrelated);
        new Toasts().showToast('x', { duration: 0 });
        expect(document.querySelector('style[data-brents-toasts-styles="styles"]')).not.toBeNull();
    });

    it('a stylesheet injected by a different library version does not suppress this version\'s', () => {
        const other = document.createElement('style');
        other.dataset.brentsToastsStyles = 'styles';
        other.dataset.brentsToastsVersion = '0.0.0-other';
        document.head.appendChild(other);
        new Toasts().showToast('x', { duration: 0 });
        expect(document.querySelectorAll('style[data-brents-toasts-styles="styles"]')).toHaveLength(2);
    });

    it('injects each stylesheet only once across instances', () => {
        new Toasts().showToast('x', { duration: 0 });
        new Toasts().showToast('y', { duration: 0 });
        expect(document.querySelectorAll('style[data-brents-toasts-styles="styles"]')).toHaveLength(1);
        expect(document.querySelectorAll('style[data-brents-toasts-styles="layout"]')).toHaveLength(1);
    });

    it('inserts no comment nodes into <head>, <body> or the toast root', () => {
        new Toasts().showToast('x', { duration: 0 });
        const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_COMMENT);
        expect(walker.nextNode()).toBeNull();
    });

    it('same-position instances share one snackbar at every position, not just bottom-center', () => {
        const a = new Toasts();
        const b = new Toasts();
        const idA = a.showToast('a', { duration: 0, position: ToastPosition.TOP_RIGHT });
        const idB = b.showToast('b', { duration: 0, position: ToastPosition.TOP_RIGHT });
        expect(document.getElementById(idA)!.parentElement).toBe(document.getElementById(idB)!.parentElement);
        expect(document.querySelectorAll('.brents-toasts-root')).toHaveLength(1);
    });

    it('rebuilds its root if the page wiped <body> after the first toast', () => {
        const t = new Toasts();
        t.showToast('x', { duration: 0 });
        document.body.innerHTML = '';
        const id = t.showToast('y', { duration: 0 });
        expect(document.getElementById(id)?.isConnected).toBe(true);
    });

    it('generated ids carry the library prefix', () => {
        expect(new Toasts().showToast('x', { duration: 0 })).toMatch(/^brents-toasts-toast-\d+-/);
    });

    it('CSS custom properties are brents-toasts-prefixed', () => {
        const id = new Toasts().showToast('x', { duration: 0, color: '#123456' });
        const el = document.getElementById(id)!.querySelector<HTMLElement>('.brents-toasts-toast')!;
        expect(el.style.getPropertyValue('--brents-toasts-color')).toBe('#123456');
        expect(el.style.getPropertyValue('--data-background')).toBe('');
    });
});
