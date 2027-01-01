import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { currentPart, currentRobot } from '../js/services/catalog.js';

// So liegt eine Partikel-Kanone aus 1.5.0 im Spielstand, angeschlagen
const oldCannon = () => {
    const base = structuredClone(ALL_PARTS.find((p) => p.id === 'wpn017'));
    return { ...base, cost: 580, instanceId: 'c', currentHP: 100, stats: { ...base.stats, damage: 50 } };
};

describe('Gespeicherte Teile lesen', () => {
    it('gelten mit den heutigen Werten, HP und bezahlter Preis bleiben', () => {
        const stored = oldCannon();
        const now = currentPart(stored);
        expect(now.stats.damage).toBe(65);
        expect(now).toMatchObject({ instanceId: 'c', currentHP: 100, cost: 580 });
        expect(now.stats.hp).toBe(stored.stats.hp);
    });

    it('ändert den Spielstand nicht', () => {
        const stored = oldCannon();
        const before = structuredClone(stored);
        currentRobot({ 'L-Arm': stored, 'R-Arm': null });
        expect(stored).toEqual(before);
    });

    it('behält bei Teilen von vor 1.3.8 das alte Maximum, sonst gälten sie als beschädigt', () => {
        const stored = { ...oldCannon(), currentHP: 40, stats: { damage: 50, cooldown: 3000, hp: 40 } };
        expect(currentPart(stored)).toMatchObject({ currentHP: 40, stats: { hp: 40, damage: 65 } });
    });

    it('lässt Leihwaffe, unbekannte Teile und leere Slots, wie sie sind', () => {
        const loaner = { ...oldCannon(), loaner: true };
        const unknown = { ...oldCannon(), id: 'gibt-es-nicht' };
        expect(currentRobot({ a: loaner, b: unknown, c: null })).toEqual({ a: loaner, b: unknown, c: null });
    });
});
