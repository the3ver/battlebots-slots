import { describe, it, expect, afterEach } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { createInitialPlayer } from '../js/state/gameState.js';
import { generateMarketItems } from '../js/services/market.js';
import { RARITY_CONFIG } from '../js/config/rarity.js';
import {
    applyEmergencyRecovery,
    checkDeadEndStatus,
    createInitialProgression,
    isRobotBattleReady,
} from '../js/services/progression.js';

// Ohne vi.spyOn: der Spy protokolliert jeden Aufruf, das kostet bei 6000 Angeboten den Großteil der Zeit
const realRandom = Math.random;
function seed(start) {
    let r = start;
    Math.random = () => (r = (r * 16807) % 2147483647) / 2147483647;
}
afterEach(() => { Math.random = realRandom; });

const offerFor = (credits) => generateMarketItems(ALL_PARTS, 6, RARITY_CONFIG, credits);
const cheapestWeapon = Math.min(...ALL_PARTS.filter((p) => p.type === 'Waffe').map((p) => p.cost));

describe('Jedes Angebot enthält eine bezahlbare Waffe', () => {
    it.each([cheapestWeapon, 100, 5000])('bei %i C, über viele Seeds, ohne Notfall-Hilfe', (credits) => {
        for (let s = 1; s <= 2000; s++) {
            seed(s);
            const offer = offerFor(credits);
            expect(offer).toHaveLength(6);
            expect(new Set(offer.map((p) => p.id)).size).toBe(6);
            expect(offer.some((p) => p.type === 'Waffe' && p.cost <= credits), `Seed ${s}`).toBe(true);

            const player = createInitialPlayer();
            player.credits = credits;
            expect(checkDeadEndStatus(player, offer, ALL_PARTS).isDeadEnd).toBe(false);
        }
    });

    it('lässt das Angebot unter dem billigsten Waffenpreis unangetastet', () => {
        seed(7);
        const plain = generateMarketItems(ALL_PARTS, 6);
        seed(7);
        expect(offerFor(cheapestWeapon - 1)).toEqual(plain);
    });
});

describe('Notfall-Hilfe: nur eine Leihwaffe', () => {
    const noWeapons = ALL_PARTS.filter((p) => p.type !== 'Waffe').slice(0, 6);

    it('gibt keinen Leihrumpf und lässt einen kaputten Rumpf, wo er ist', () => {
        const player = createInitialPlayer();
        player.credits = 0;
        const torso = ALL_PARTS.find((p) => p.id === 'arm001');
        player.robot.Rumpf = { ...torso, instanceId: 't', currentHP: 0 };

        expect(applyEmergencyRecovery(player, noWeapons, ALL_PARTS).success).toBe(true);
        expect(isRobotBattleReady(player.robot)).toBe(true);
        expect(player.robot.Rumpf).toMatchObject({ instanceId: 't', currentHP: 0 });
        expect(player.inventory).toEqual([]);
    });

    it('hilft auch mit Geld, wenn das Angebot keine Waffe führt, und sagt warum', () => {
        const player = createInitialPlayer();
        player.credits = 500;
        const status = checkDeadEndStatus(player, noWeapons, ALL_PARTS);
        expect(status).toMatchObject({ isDeadEnd: true, marketLacksWeapon: true });

        player.credits = 0;
        expect(checkDeadEndStatus(player, noWeapons, ALL_PARTS).marketLacksWeapon).toBe(false);
    });
});

describe('Startwerte des Fortschritts', () => {
    it('sind im neuen Spielstand dieselben wie in progression.js', () => {
        expect(createInitialPlayer().progression).toEqual(createInitialProgression());
    });
});
