/**
 * Storage Service for Battlebots-Slots
 */
import { SAVE_GAME_KEY, LAST_SEEN_VERSION_KEY, CURRENT_VERSION } from '../config/constants.js';
import { ALL_PARTS } from '../data/parts.js';

const PARTS_BY_ID = new Map(ALL_PARTS.map((p) => [p.id, p]));

/**
 * Keeps saved item HP values aligned with current ALL_PARTS max HP scaling
 * while preserving the exact damage ratio (0 stays 0, full stays full).
 */
function syncSavedItemHp(item) {
    if (!item || typeof item !== 'object' || !item.id || !item.stats || typeof item.stats.hp !== 'number') {
        return item;
    }
    const def = PARTS_BY_ID.get(item.id);
    if (!def?.stats || typeof def.stats.hp !== 'number') {
        return item;
    }
    const newMax = def.stats.hp;
    const oldMax = item.stats.hp;
    if (oldMax === newMax) {
        return item;
    }
    item.stats.hp = newMax;
    if (typeof item.currentHP === 'number') {
        if (item.currentHP <= 0) {
            item.currentHP = 0;
        } else if (oldMax > 0 && item.currentHP >= oldMax) {
            item.currentHP = newMax;
        } else if (oldMax > 0) {
            item.currentHP = Math.max(1, Math.min(newMax, Math.round((item.currentHP / oldMax) * newMax)));
        } else {
            item.currentHP = newMax;
        }
    }
    return item;
}

function migrateSavedPlayer(player) {
    if (player.robot && typeof player.robot === 'object') {
        for (const slot of Object.keys(player.robot)) {
            if (player.robot[slot]) {
                syncSavedItemHp(player.robot[slot]);
            }
        }
    }
    if (Array.isArray(player.inventory)) {
        for (const item of player.inventory) {
            syncSavedItemHp(item);
        }
    }
    return player;
}

export function savePlayerData(player, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    if (!storage) return false;
    try {
        storage.setItem(SAVE_GAME_KEY, JSON.stringify(player));
        return true;
    } catch (e) {
        console.error("Fehler beim Speichern des Spiels:", e);
        return false;
    }
}

export function loadPlayerData(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    if (!storage) return null;
    try {
        const savedData = storage.getItem(SAVE_GAME_KEY);
        if (!savedData) return null;
        const parsed = JSON.parse(savedData);
        if (!parsed || typeof parsed !== 'object') return null;
        // Basic schema verification
        if (typeof parsed.credits !== 'number' || !parsed.robot || !Array.isArray(parsed.inventory)) {
            return null;
        }
        return migrateSavedPlayer(parsed);
    } catch (e) {
        console.error("Fehler beim Laden des Spiels:", e);
        return null;
    }
}

export function hasSavedGame(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    if (!storage) return false;
    try {
        return !!storage.getItem(SAVE_GAME_KEY);
    } catch {
        return false;
    }
}

export function clearSavedGame(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    if (!storage) return;
    try {
        storage.removeItem(SAVE_GAME_KEY);
    } catch (e) {
        console.error("Fehler beim Löschen des Spielstands:", e);
    }
}

export function getLastSeenVersion(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    if (!storage) return null;
    try {
        return storage.getItem(LAST_SEEN_VERSION_KEY);
    } catch {
        return null;
    }
}

export function setLastSeenVersion(version = CURRENT_VERSION, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    if (!storage) return false;
    try {
        storage.setItem(LAST_SEEN_VERSION_KEY, version);
        return true;
    } catch (e) {
        console.error("Fehler beim Speichern der Versionsinfo:", e);
        return false;
    }
}

export function shouldShowWhatsNew(currentVersion = CURRENT_VERSION, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    const lastSeen = getLastSeenVersion(storage);
    return lastSeen !== currentVersion;
}

