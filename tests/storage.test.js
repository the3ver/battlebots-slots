import { describe, it, expect } from 'vitest';
import { savePlayerData, loadPlayerData, hasSavedGame, clearSavedGame } from '../js/services/storage.js';
import { SAVE_GAME_KEY } from '../js/config/constants.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { calculateRepairCost } from '../js/services/workshop.js';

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

    it('migrates saved item HP proportionally to current ALL_PARTS scaling without changing repair cost', () => {
        const wpnDef = ALL_PARTS.find((p) => p.id === 'wpn007'); // Hydraulik-Presse
        const armDef = ALL_PARTS.find((p) => p.id === 'arm004'); // Stahlpanzer
        const oldWpn = { ...JSON.parse(JSON.stringify(wpnDef)), instanceId: 'old-wpn', stats: { ...wpnDef.stats, hp: 90 }, currentHP: 45 }; // 50% HP
        const oldArm = { ...JSON.parse(JSON.stringify(armDef)), instanceId: 'old-arm', stats: { ...armDef.stats, hp: 200 }, currentHP: 200 }; // 100% HP
        const brokenInv = { ...JSON.parse(JSON.stringify(wpnDef)), instanceId: 'old-inv', stats: { ...wpnDef.stats, hp: 90 }, currentHP: 0 }; // 0% HP

        const repairBefore = calculateRepairCost(oldWpn, []);
        const mockStorage = createMockStorage({
            [SAVE_GAME_KEY]: JSON.stringify({
                credits: 300,
                inventory: [brokenInv],
                tools: [],
                robot: { 'L-Arm': oldWpn, 'R-Arm': null, 'Rumpf': oldArm, 'Beine': null, 'Energie': null },
            }),
        });

        const loaded = loadPlayerData(mockStorage);
        expect(loaded.robot['L-Arm'].stats.hp).toBe(wpnDef.stats.hp);
        expect(loaded.robot['L-Arm'].currentHP).toBe(Math.round(wpnDef.stats.hp * 0.5));
        expect(loaded.robot['Rumpf'].stats.hp).toBe(armDef.stats.hp);
        expect(loaded.robot['Rumpf'].currentHP).toBe(armDef.stats.hp);
        expect(loaded.inventory[0].stats.hp).toBe(wpnDef.stats.hp);
        expect(loaded.inventory[0].currentHP).toBe(0);

        const repairAfter = calculateRepairCost(loaded.robot['L-Arm'], []);
        expect(repairAfter).toBe(repairBefore);
    });
});
