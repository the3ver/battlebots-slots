/**
 * Custom Dialog & Modal Accessibility Module for Battlebots-Slots
 * Replaces browser alert()/confirm() with styled, accessible, Promise-based dialogs
 * and provides shared focus-trap, keyboard, and double-tap protection for all modals.
 */

const FOCUSABLE_SELECTOR = [
    'button:not([disabled])',
    '[href]',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

const TONE_STYLES = {
    info: {
        panelClass: 'app-dialog-panel--info',
        titleClass: 'text-cyan-400',
        confirmClass: 'btn-primary',
    },
    warning: {
        panelClass: 'app-dialog-panel--warning',
        titleClass: 'text-amber-400',
        confirmClass: 'btn-primary',
    },
    danger: {
        panelClass: 'app-dialog-panel--danger',
        titleClass: 'text-red-400',
        confirmClass: 'btn-danger',
    },
};

const activeModals = [];
let dialogCounter = 0;

function isElementVisible(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains('hidden')) return false;
    let current = el.parentElement;
    while (current) {
        if (current.classList && current.classList.contains('hidden')) return false;
        current = current.parentElement;
    }
    return true;
}

function getFocusableElements(container) {
    if (!container || typeof container.querySelectorAll !== 'function') return [];
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(isElementVisible);
}

function safeFocus(el) {
    if (!el || typeof el.focus !== 'function') return;
    try {
        el.focus();
    } catch {
        // Ignore focus errors in detached/non-focusable environments
    }
}

function getTopModal() {
    return activeModals.length > 0 ? activeModals[activeModals.length - 1] : null;
}

function handleGlobalKeydown(event) {
    const top = getTopModal();
    if (!top) return;

    if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (typeof top.onCancel === 'function') {
            top.onCancel();
        }
        return;
    }

    if (event.key === 'Tab') {
        const focusables = getFocusableElements(top.panel);
        if (focusables.length === 0) {
            event.preventDefault();
            safeFocus(top.panel);
            return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (!top.panel.contains(active)) {
            event.preventDefault();
            safeFocus(event.shiftKey ? last : first);
            return;
        }

        if (event.shiftKey && active === first) {
            event.preventDefault();
            safeFocus(last);
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            safeFocus(first);
        }
        return;
    }

    if (event.key === 'Enter') {
        const active = document.activeElement;
        const isInteractive = active && (
            active.tagName === 'BUTTON' ||
            active.tagName === 'A' ||
            active.tagName === 'TEXTAREA' ||
            active.tagName === 'SELECT'
        );
        if (!isInteractive && typeof top.onConfirm === 'function') {
            event.preventDefault();
            top.onConfirm();
        }
    }
}

let keydownAttached = false;

function ensureKeydownListener() {
    if (!keydownAttached && typeof document !== 'undefined') {
        document.addEventListener('keydown', handleGlobalKeydown, true);
        keydownAttached = true;
    }
}

function maybeRemoveKeydownListener() {
    if (keydownAttached && activeModals.length === 0 && typeof document !== 'undefined') {
        document.removeEventListener('keydown', handleGlobalKeydown, true);
        keydownAttached = false;
    }
}

export function isDialogOpen() {
    return activeModals.length > 0;
}

export function openModalDialog(backdropEl, options = {}) {
    if (!backdropEl) return null;

    const existingIdx = activeModals.findIndex((entry) => entry.backdrop === backdropEl);
    if (existingIdx !== -1) {
        activeModals.splice(existingIdx, 1);
    }

    const panel = options.panel || backdropEl.querySelector('[role="dialog"], .card') || backdropEl;
    if (!panel.getAttribute('role')) {
        panel.setAttribute('role', 'dialog');
    }
    panel.setAttribute('aria-modal', 'true');
    if (options.labelledBy) panel.setAttribute('aria-labelledby', options.labelledBy);
    if (options.describedBy) panel.setAttribute('aria-describedby', options.describedBy);
    if (!panel.hasAttribute('tabindex')) {
        panel.setAttribute('tabindex', '-1');
    }

    const previousFocus = (typeof document !== 'undefined' && document.activeElement)
        ? document.activeElement
        : null;

    const onBackdropClick = (event) => {
        if (options.closeOnBackdrop !== false && event.target === backdropEl) {
            if (typeof options.onCancel === 'function') {
                options.onCancel();
            }
        }
    };

    backdropEl.classList.remove('hidden');
    backdropEl.addEventListener('click', onBackdropClick);

    const entry = {
        backdrop: backdropEl,
        panel,
        previousFocus,
        onCancel: options.onCancel || null,
        onConfirm: options.onConfirm || null,
        onBackdropClick,
    };

    activeModals.push(entry);
    ensureKeydownListener();

    const targetFocus = options.initialFocus || getFocusableElements(panel)[0] || panel;
    safeFocus(targetFocus);

    return entry;
}

export function closeModalDialog(backdropEl) {
    if (!backdropEl) return;

    const idx = activeModals.findIndex((entry) => entry.backdrop === backdropEl);
    let entry = null;
    if (idx !== -1) {
        entry = activeModals.splice(idx, 1)[0];
        backdropEl.removeEventListener('click', entry.onBackdropClick);
    }

    backdropEl.classList.add('hidden');
    maybeRemoveKeydownListener();

    if (entry?.previousFocus && typeof document !== 'undefined' && document.contains(entry.previousFocus)) {
        safeFocus(entry.previousFocus);
    }
}

function buildDynamicDialog({
    title,
    message,
    confirmText,
    cancelText,
    tone = 'info',
    showCancel = false,
    defaultFocus = 'confirm',
}) {
    const toneStyle = TONE_STYLES[tone] || TONE_STYLES.info;
    dialogCounter += 1;
    const titleId = `app-dialog-title-${dialogCounter}`;
    const descId = `app-dialog-desc-${dialogCounter}`;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop app-dialog-backdrop';
    backdrop.dataset.appDialog = showCancel ? 'confirm' : 'alert';

    const panel = document.createElement('div');
    panel.className = `card app-dialog-panel ${toneStyle.panelClass} p-5 md:p-6 rounded-2xl w-11/12 sm:w-96 text-center`;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', titleId);
    panel.setAttribute('aria-describedby', descId);
    panel.setAttribute('tabindex', '-1');

    const heading = document.createElement('h3');
    heading.id = titleId;
    heading.className = `text-lg font-black mb-2 ${toneStyle.titleClass}`;
    heading.textContent = String(title ?? '');

    const body = document.createElement('p');
    body.id = descId;
    body.className = 'mb-5 text-gray-200 text-xs md:text-sm leading-relaxed';
    body.textContent = String(message ?? '');

    const actions = document.createElement('div');
    actions.className = 'flex flex-wrap justify-center gap-3';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = `btn ${toneStyle.confirmClass} dialog-btn px-5 text-xs font-bold`;
    confirmBtn.dataset.dialogAction = 'confirm';
    confirmBtn.textContent = String(confirmText ?? 'OK');
    actions.appendChild(confirmBtn);

    let cancelBtn = null;
    if (showCancel) {
        cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary dialog-btn px-5 text-xs font-bold';
        cancelBtn.dataset.dialogAction = 'cancel';
        cancelBtn.textContent = String(cancelText ?? 'Abbrechen');
        actions.appendChild(cancelBtn);
    }

    panel.appendChild(heading);
    panel.appendChild(body);
    panel.appendChild(actions);
    backdrop.appendChild(panel);

    const initialFocus = (showCancel && defaultFocus === 'cancel' && cancelBtn) ? cancelBtn : confirmBtn;

    return { backdrop, panel, confirmBtn, cancelBtn, initialFocus, titleId, descId };
}

export function showAlert({
    title = 'Hinweis',
    message = '',
    confirmText = 'OK',
    tone = 'info',
} = {}) {
    if (typeof document === 'undefined' || !document.body) {
        return Promise.resolve();
    }

    return new Promise((resolve) => {
        const { backdrop, panel, confirmBtn, initialFocus, titleId, descId } = buildDynamicDialog({
            title,
            message,
            confirmText,
            tone,
            showCancel: false,
        });

        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            closeModalDialog(backdrop);
            backdrop.remove();
            resolve();
        };

        confirmBtn.addEventListener('click', finish);
        document.body.appendChild(backdrop);

        openModalDialog(backdrop, {
            panel,
            initialFocus,
            labelledBy: titleId,
            describedBy: descId,
            onConfirm: finish,
            onCancel: finish,
        });
    });
}

export function showConfirm({
    title = 'Bestätigen',
    message = '',
    confirmText = 'Bestätigen',
    cancelText = 'Abbrechen',
    tone = 'info',
    defaultFocus = 'confirm',
} = {}) {
    if (typeof document === 'undefined' || !document.body) {
        return Promise.resolve(false);
    }

    return new Promise((resolve) => {
        const { backdrop, panel, confirmBtn, cancelBtn, initialFocus, titleId, descId } = buildDynamicDialog({
            title,
            message,
            confirmText,
            cancelText,
            tone,
            showCancel: true,
            defaultFocus,
        });

        let settled = false;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            closeModalDialog(backdrop);
            backdrop.remove();
            resolve(result);
        };

        confirmBtn.addEventListener('click', () => finish(true));
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => finish(false));
        }
        document.body.appendChild(backdrop);

        openModalDialog(backdrop, {
            panel,
            initialFocus,
            labelledBy: titleId,
            describedBy: descId,
            onConfirm: () => finish(true),
            onCancel: () => finish(false),
        });
    });
}

export function resetDialogs() {
    while (activeModals.length > 0) {
        const entry = activeModals[activeModals.length - 1];
        closeModalDialog(entry.backdrop);
        if (entry.backdrop.dataset?.appDialog) {
            entry.backdrop.remove();
        }
    }
}
