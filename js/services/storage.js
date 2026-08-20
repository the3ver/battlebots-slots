/**
 * Storage Service for Battlebots-Slots
 */
import { SAVE_GAME_KEY } from '../config/constants.js';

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
        return parsed;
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
