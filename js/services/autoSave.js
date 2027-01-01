/**
 * Auto-Save & Startup Save Resolution Coordinator for Battlebots-Slots
 * Single place for automatic persistence and corrupted-save recovery without
 * modifying storage.js or the save format.
 */
import { savePlayerData, loadPlayerData, hasSavedGame, clearSavedGame } from './storage.js';
import { SLOT_RULES } from './battleSim.js';
import { CATALOG, currentPart } from './catalog.js';
import { TOTAL_ARENAS } from '../data/arenas.js';

export const SAVE_ERROR_MESSAGE =
    'Speichern fehlgeschlagen (Speicher voll oder gesperrt). Du kannst weiterspielen, dein Fortschritt wird aber nicht gesichert.';

export const SAVE_PAUSED_MESSAGE =
    'Defekter Spielstand behalten – Es wird nicht gespeichert.';

const VALID_ITEM_SLOTS = new Set(Object.values(SLOT_RULES).map((rule) => rule.expectedSlot));

function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isNonNegativeFinite(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isValidSpecial(special) {
    if (special === undefined || special === null) return true;
    if (!isPlainObject(special)) return false;
    if (special.value !== undefined && !isNonNegativeFinite(special.value)) return false;
    return true;
}

function isValidPart(part, slotRule = null) {
    if (!isPlainObject(part)) return false;
    if (slotRule) {
        if (part.slot !== undefined && part.slot !== slotRule.expectedSlot) return false;
        if (part.type !== undefined && part.type !== slotRule.expectedType) return false;
    } else if (part.slot !== undefined && !VALID_ITEM_SLOTS.has(part.slot)) {
        return false;
    }
    if (!isNonNegativeFinite(part.currentHP)) return false;
    if (!isPlainObject(part.stats)) return false;
    for (const statVal of Object.values(part.stats)) {
        if (!isNonNegativeFinite(statVal)) return false;
    }
    if (part.cost !== undefined && !isNonNegativeFinite(part.cost)) return false;
    if (!isValidSpecial(part.special)) return false;
    return fitsCatalog(part, slotRule);
}

/** Bekannte IDs zählen mit Slot und Typ aus dem Katalog (currentPart), sie müssen passen. */
function fitsCatalog(part, slotRule) {
    const known = !part.loaner && CATALOG.get(part.id);
    if (!known) return true;
    const { slot, type } = currentPart(part);
    if (slotRule) return slot === slotRule.expectedSlot && type === slotRule.expectedType;
    return part.slot === undefined || part.slot === slot;
}

function isValidTool(tool) {
    if (!isPlainObject(tool)) return false;
    if (tool.cost !== undefined && !isNonNegativeFinite(tool.cost)) return false;
    if (!isValidSpecial(tool.special)) return false;
    return true;
}

function isValidArenaId(value) {
    return Number.isInteger(value) && value >= 1 && value <= TOTAL_ARENAS;
}

function isValidProgression(progression) {
    if (progression === undefined) return true; // Backwards-compatible with pre-1.4.0 saves
    if (!isPlainObject(progression)) return false;
    if (!isValidArenaId(progression.highestUnlockedArena)) return false;
    if (progression.selectedArenaId !== undefined) {
        if (!isValidArenaId(progression.selectedArenaId)) return false;
        if (progression.selectedArenaId > progression.highestUnlockedArena) return false;
    }
    if (progression.arenaWins !== undefined) {
        if (!isPlainObject(progression.arenaWins)) return false;
        for (const [key, wins] of Object.entries(progression.arenaWins)) {
            const arenaId = Number(key);
            if (!isValidArenaId(arenaId)) return false;
            if (!Number.isInteger(wins) || wins < 0) return false;
        }
    }
    if (progression.defeatedBosses !== undefined) {
        if (!Array.isArray(progression.defeatedBosses)) return false;
        for (const bossArenaId of progression.defeatedBosses) {
            if (!isValidArenaId(bossArenaId)) return false;
        }
    }
    if (progression.completedLadder !== undefined && typeof progression.completedLadder !== 'boolean') {
        return false;
    }
    return true;
}

export function isValidPlayerSave(player) {
    if (!isPlainObject(player)) return false;
    if (!isNonNegativeFinite(player.credits)) return false;
    if (!Array.isArray(player.inventory)) return false;
    for (const item of player.inventory) {
        if (!isValidPart(item)) return false;
    }
    if (player.tools !== undefined) {
        if (!Array.isArray(player.tools)) return false;
        for (const tool of player.tools) {
            if (!isValidTool(tool)) return false;
        }
    }
    if (!isPlainObject(player.robot)) return false;
    for (const [slotKey, part] of Object.entries(player.robot)) {
        if (!Object.prototype.hasOwnProperty.call(SLOT_RULES, slotKey)) return false;
        if (part === null || part === undefined) continue;
        if (!isValidPart(part, SLOT_RULES[slotKey])) return false;
    }
    if (!isValidProgression(player.progression)) return false;
    return true;
}

export function createAutoSaver({ save = savePlayerData, onSaveError = () => {} } = {}) {
    let errorNotified = false;
    let paused = false;

    function notifyErrorOnce() {
        if (!errorNotified) {
            errorNotified = true;
            onSaveError(SAVE_ERROR_MESSAGE);
            return true;
        }
        return false;
    }

    return {
        persist(player) {
            if (paused) {
                return { saved: false, notified: false, paused: true };
            }
            let saved = false;
            try {
                saved = Boolean(save(player));
            } catch {
                saved = false;
            }
            if (saved) {
                errorNotified = false;
                return { saved: true, notified: false };
            }
            const notified = notifyErrorOnce();
            return { saved: false, notified };
        },
        notifySaveUnavailable() {
            return notifyErrorOnce();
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
    let savedExists = false;
    try {
        savedExists = Boolean(hasSave());
    } catch {
        return { status: 'storage-unavailable', player: null };
    }

    if (!savedExists) {
        return { status: 'fresh', player: null };
    }

    let loadedPlayer = null;
    try {
        loadedPlayer = load();
    } catch {
        return { status: 'storage-unavailable', player: null };
    }

    if (loadedPlayer && isValidPlayerSave(loadedPlayer)) {
        return { status: 'loaded', player: loadedPlayer };
    }

    const shouldReset = Boolean(await confirmResetCorrupted());
    if (shouldReset) {
        try {
            clear();
        } catch {
            // Ignore storage clear errors when storage is blocked
        }
        return { status: 'corrupted-reset', player: null };
    }

    return { status: 'corrupted-kept', player: null };
}
