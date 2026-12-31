/**
 * Toast Notification Module for Battlebots-Slots
 * Auto-dismissing non-blocking status notifications (text-only, accessible).
 */

const TONE_CLASSES = ['toast--success', 'toast--info', 'toast--warning', 'toast--error'];
const DEFAULT_DURATIONS = {
    success: 3000,
    info: 3000,
    warning: 4000,
    error: 5000,
};

let toastTimeout = null;

export function showToast(message, optionsOrDuration) {
    if (typeof document === 'undefined') return;
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    if (!toast || !toastMessage) return;

    const options = typeof optionsOrDuration === 'number'
        ? { duration: optionsOrDuration, tone: 'success' }
        : (optionsOrDuration || {});

    const tone = DEFAULT_DURATIONS[options.tone] ? options.tone : 'success';
    const duration = typeof options.duration === 'number' ? options.duration : DEFAULT_DURATIONS[tone];

    if (toastTimeout) {
        clearTimeout(toastTimeout);
        toastTimeout = null;
    }

    toast.classList.remove(...TONE_CLASSES);
    toast.classList.add(`toast--${tone}`);
    toast.dataset.toastTone = tone;
    toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    toast.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');

    toastMessage.textContent = String(message ?? '');
    toast.classList.remove('hidden');

    toastTimeout = setTimeout(() => {
        toast.classList.add('hidden');
        toastTimeout = null;
    }, duration);
}

export function hideToast() {
    if (toastTimeout) {
        clearTimeout(toastTimeout);
        toastTimeout = null;
    }
    if (typeof document === 'undefined') return;
    const toast = document.getElementById('toast');
    if (toast) toast.classList.add('hidden');
}
