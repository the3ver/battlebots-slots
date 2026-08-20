/**
 * Toast Notification Module for Battlebots-Slots
 */

let toastTimeout = null;

export function showToast(message, duration = 3000) {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    if (!toast || !toastMessage) return;

    if (toastTimeout) {
        clearTimeout(toastTimeout);
    }

    toastMessage.innerText = message;
    toast.classList.remove('hidden');

    toastTimeout = setTimeout(() => {
        toast.classList.add('hidden');
    }, duration);
}
