import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { getArenaById, getBossPartsSummary } from '../js/data/arenas.js';
import { generateArenaOpponent, getRobotPower, holdBackAttacks } from '../js/services/battleEngine.js';
import { createBattle, getEffectiveCooldown } from '../js/services/battleSim.js';
import { buildBossRobot } from '../js/services/progression.js';
import { buildRobotFromIds } from '../scripts/balanceLadder.mjs';

const arena2 = getArenaById(2);
const ROLLS = [0, 0.25, 0.5, 0.75, 0.99];
const opponents = (ids, arena = arena2) => ROLLS.map((roll) =>
    generateArenaOpponent(buildRobotFromIds(ids, 'p'), arena, ALL_PARTS, () => roll));
const powers = (ids, arena) => opponents(ids, arena).map(getRobotPower);
// Einzelne Würfe schwanken um ein paar Credits, weil nur ganze Teile zur Wahl stehen
const meanPower = (ids) => powers(ids).reduce((sum, v) => sum + v, 0) / ROLLS.length;

// Stich-Waffen ziehen keine Energie. Teuerstes Teil ist eine Waffe: Nur wer sein teuerstes
// Teil weglässt, senkt den Gegner noch, und Waffe, Rumpf oder Beine fehlen dann im Kampf
const FULL = { 'L-Arm': 'wpn006', 'R-Arm': 'wpn004', Rumpf: 'arm004', Beine: 'leg004', Energie: 'pwr004' };

describe('Gegnerbau ab Arena 2: Weglassen bringt keinen schwächeren Gegner', () => {
    it.each(['R-Arm', 'Rumpf', 'Beine', 'Energie'])('ohne %s', (slot) => {
        expect(meanPower({ ...FULL, [slot]: null })).toBeGreaterThanOrEqual(meanPower(FULL));
    });

    it('ein Bot mit einer Waffe trifft trotzdem auf zwei', () => {
        for (const opp of opponents({ ...FULL, 'R-Arm': null })) {
            expect(opp['R-Arm']).not.toBeNull();
        }
    });

    it('ein teurer Kern ohne Energiewaffe zählt nur wie der Schnitt der anderen Teile', () => {
        // Dyson-Fragment (250 C) neben Teilen für im Schnitt 58 C
        expect(powers({ ...FULL, Energie: 'pwr012' })).toEqual(powers({ ...FULL, Energie: 'pwr004' }));
    });

    it('mit Energiewaffe zählt der Kern voll', () => {
        const laser = { ...FULL, 'L-Arm': 'wpn005' };
        expect(meanPower({ ...laser, Energie: 'pwr008' })).toBeGreaterThan(meanPower({ ...laser, Energie: 'pwr004' }) + 100);
    });
});

describe('Boss 1: träge mit einem Arm', () => {
    const boss = buildBossRobot(1, ALL_PARTS);
    const summary = getBossPartsSummary(getArenaById(1).boss, ALL_PARTS);

    it('kämpft mit eigenen Werten, Vorschau und Kampf zeigen dieselben, der Katalog bleibt', () => {
        expect(boss['R-Arm']).toBeNull();
        expect(boss['L-Arm'].stats).toMatchObject({ damage: 11, hp: 506 });
        expect(boss.Rumpf.currentHP).toBe(735);
        expect(summary.find((e) => e.slot === 'Rumpf').part.stats.hp).toBe(735);
        expect(ALL_PARTS.find((p) => p.id === 'arm006').stats.hp).not.toBe(735);
    });

    it('wartet nach dem Laden 2,5 bis 3,5 s, nur der erste Schlag kommt sofort', () => {
        const { windupMs } = getArenaById(1).boss;
        const sim = createBattle({ robotA: boss, robotB: boss, seed: 3 });
        const attack = [{ type: 'attack', slot: 'L-Arm' }, { type: 'dash' }];
        expect(holdBackAttacks(sim, 'b', attack, windupMs)).toEqual(attack);
        sim.sides.b.lastAttackMs['L-Arm'] = 0;
        const ready = getEffectiveCooldown(sim.sides.b.parts['L-Arm'], sim.sides.b, sim.sides.a);
        const heldAt = (wait) => {
            sim.timeMs = ready + wait;
            return holdBackAttacks(sim, 'b', attack, windupMs).length === 1;
        };
        expect(heldAt(windupMs[0] - 1)).toBe(true);
        expect(heldAt(windupMs[1])).toBe(false);
        expect(holdBackAttacks(sim, 'b', attack, undefined)).toEqual(attack);
    });
});
