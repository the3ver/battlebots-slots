import { describe, it, expect } from 'vitest';
import { savePlayerData, loadPlayerData, hasSavedGame, clearSavedGame } from '../js/services/storage.js';
import { SAVE_GAME_KEY } from '../js/config/constants.js';

describe('Storage Service', () => {
    function createMockStorage(initial = {}) {
        const store = { ...initial };
        return {
            getItem(key) {
                return store[key] || null;
            },
            setItem(key, value) {
                store[key] = String(value);
            },
            removeItem(key) {
                delete store[key];
            }
        };
    }

    it('saves and loads player data correctly', () => {
        const mockStorage = createMockStorage();
        const player = {
            credits: 250,
            inventory: [{ instanceId: 'inv-1', name: 'Klinge' }],
            tools: [{ instanceId: 'tool-1', name: 'Plasmaschneider' }],
            robot: { 'L-Arm': null, 'R-Arm': null, 'Rumpf': null, 'Beine': null, 'Energie': null }
        };

        const saveSuccess = savePlayerData(player, mockStorage);
        expect(saveSuccess).toBe(true);
        expect(hasSavedGame(mockStorage)).toBe(true);

        const loaded = loadPlayerData(mockStorage);
        expect(loaded).toEqual(player);
    });

    it('returns null and handles corrupted save data gracefully', () => {
        const mockStorage = createMockStorage({ [SAVE_GAME_KEY]: 'invalid json string {' });
        const loaded = loadPlayerData(mockStorage);
        expect(loaded).toBeNull();
    });

    it('returns null for incomplete/invalid schema', () => {
        const mockStorage = createMockStorage({ [SAVE_GAME_KEY]: JSON.stringify({ name: 'foo' }) });
        const loaded = loadPlayerData(mockStorage);
        expect(loaded).toBeNull();
    });

    it('clears saved game properly', () => {
        const mockStorage = createMockStorage({ [SAVE_GAME_KEY]: '{"credits":100}' });
        expect(hasSavedGame(mockStorage)).toBe(true);
        clearSavedGame(mockStorage);
        expect(hasSavedGame(mockStorage)).toBe(false);
    });
});
