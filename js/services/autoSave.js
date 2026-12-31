/**
 * Auto-Save & Startup Save Resolution Coordinator for Battlebots-Slots
 * Single place for automatic persistence and corrupted-save recovery without
 * modifying storage.js or the save format.
 */
import { savePlayerData, loadPlayerData, hasSavedGame, clearSavedGame } from './storage.js';

export const SAVE_ERROR_MESSAGE =
    'Speichern fehlgeschlagen (Speicher voll oder gesperrt). Du kannst weiterspielen, dein Fortschritt wird aber nicht gesichert.';

export const SAVE_PAUSED_MESSAGE =
    'Defekter Spielstand behalten – Es wird nicht gespeichert.';

export function createAutoSaver({ save = savePlayerData, onSaveError = () => {} } = {}) {
    let errorNotified = false;
    let paused = false;

    return {
        persist(player) {
            if (paused) {
                return { saved: false, notified: false, paused: true };
            }
            const saved = Boolean(save(player));
            if (saved) {
                errorNotified = false;
                return { saved: true, notified: false };
            }
            if (!errorNotified) {
                errorNotified = true;
                onSaveError(SAVE_ERROR_MESSAGE);
                return { saved: false, notified: true };
            }
            return { saved: false, notified: false };
        },
        pause() {
            paused = true;
        },
        resume() {
            paused = false;
        },
        isPaused() {
            return paused;
        },
        resetErrorState() {
            errorNotified = false;
        },
        hasNotifiedError() {
            return errorNotified;
        },
    };
}

export async function resolveStartupSave({
    hasSave = hasSavedGame,
    load = loadPlayerData,
    clear = clearSavedGame,
    confirmResetCorrupted = async () => false,
} = {}) {
    if (!hasSave()) {
        return { status: 'fresh', player: null };
    }

    const loadedPlayer = load();
    if (loadedPlayer) {
        return { status: 'loaded', player: loadedPlayer };
    }

    const shouldReset = Boolean(await confirmResetCorrupted());
    if (shouldReset) {
        clear();
        return { status: 'corrupted-reset', player: null };
    }

    return { status: 'corrupted-kept', player: null };
}
