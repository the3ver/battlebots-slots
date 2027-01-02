import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { getArenaById } from '../js/data/arenas.js';
import { createBattle, step, chooseInputs } from '../js/services/battleSim.js';
import { generateArenaOpponent, generateOpponent, getRobotPower } from '../js/services/battleEngine.js';
import { listStartBuilds, measureFirstFight, summarizeStartBuilds, startChecks } from '../scripts/balanceStart.mjs';

const arena1 = getArenaById(1);
const byId = (id) => ALL_PARTS.find((p) => p.id === id);
const part = (id) => ({ ...structuredClone(byId(id)), instanceId: `t-${id}`, currentHP: byId(id).stats.hp });
const bot = (ids) => Object.fromEntries(['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie']
    .map((slot) => [slot, ids[slot] ? part(ids[slot]) : null]));

const dps = (p) => p.stats.damage / p.stats.cooldown;

describe('Erster Kampf eines neuen Spielers', () => {
    // Die drei Aufbauten aus der Meldung (Aufgabe 27)
    it.each([
        ['Bohrer', { 'L-Arm': 'wpn001', Rumpf: 'arm001', Beine: 'leg001' }],
        ['Skorpionstachel', { 'L-Arm': 'wpn004', Rumpf: 'arm001', Beine: 'leg001' }],
        ['Stahlkugel', { 'L-Arm': 'wpn002', Rumpf: 'arm001', Beine: 'leg001', Energie: 'pwr001' }],
    ])('ist mit %s meist gewonnen', (_, ids) => {
        expect(measureFirstFight(ids, 200)).toBeGreaterThanOrEqual(50);
    });

    it('die Startaufbauten sind alles, was 100 C kaufen: eine Waffe Pflicht, der Rest frei', () => {
        const builds = listStartBuilds();
        expect(builds.every((b) => b.cost <= 100 && b.ids['L-Arm'])).toBe(true);
        expect(builds).toContainEqual(expect.objectContaining({ cost: 10 }));
        expect(builds.some((b) => b.ids['R-Arm'] === b.ids['L-Arm'] && !b.ids.Rumpf)).toBe(true);
    });

    // Regel zu Aufgabe 26: Weglassen darf sich nicht lohnen
    it.each([
        { 'L-Arm': 'wpn001', Rumpf: 'arm001', Beine: 'leg001', Energie: 'pwr001' },
        { 'L-Arm': 'wpn002', Rumpf: 'arm001', Beine: 'leg002', Energie: 'pwr001' },
        { 'L-Arm': 'wpn004', 'R-Arm': 'wpn001', Rumpf: 'arm001', Beine: 'leg001', Energie: 'pwr002' },
        { 'L-Arm': 'wpn005', Rumpf: 'arm001', Energie: 'pwr001' },
        { 'L-Arm': 'wpn003', 'R-Arm': 'wpn003', Rumpf: 'arm001' },
    ])('gewinnt durch Weglassen eines Teils nicht deutlich öfter: %o', { timeout: 60_000 }, (ids) => {
        const full = measureFirstFight(ids, 200);
        for (const slot of ['R-Arm', 'Beine', 'Energie', 'Rumpf'].filter((s) => ids[s])) {
            const without = measureFirstFight({ ...ids, [slot]: null }, 200);
            // Ohne Rumpf nie besser als mit Schrottplatten, beim Rest etwas Spiel
            expect(without - full, `ohne ${slot}`).toBeLessThanOrEqual(slot === 'Rumpf' ? 0 : 15);
        }
    });

    it('das Ziel wird rot, wenn ein Aufbau unter 50 % oder das Mittel daneben liegt', () => {
        const summary = summarizeStartBuilds([{ winPct: 90 }, { winPct: 80 }], [{ winPct: 49, ids: {} }]);
        expect(startChecks(summary).map((c) => c.ok)).toEqual([false, false]);
    });
});

describe('Gegner für Neulinge in Arena 1', () => {
    const weak = bot({ 'L-Arm': 'wpn002', Rumpf: 'arm002', Beine: 'leg003' });

    it('spiegelt die Slots mit höchstens gleich starken, angeschlagenen Teilen', () => {
        for (const roll of [0, 0.5, 0.99]) {
            const opp = generateArenaOpponent(weak, arena1, ALL_PARTS, () => roll);
            expect(Object.entries(opp).filter(([, p]) => p).map(([slot]) => slot)).toEqual(['L-Arm', 'Rumpf', 'Beine']);
            expect(dps(opp['L-Arm'])).toBeLessThanOrEqual(dps(weak['L-Arm']));
            for (const slot of ['L-Arm', 'Rumpf', 'Beine']) {
                expect(opp[slot].currentHP).toBeLessThanOrEqual(Math.round(weak[slot].stats.hp * arena1.rookie.condition));
            }
            expect(getRobotPower(opp)).toBeLessThanOrEqual(getRobotPower(weak) * 1.1);
        }
    });

    it('beantwortet eine Energiewaffe nur mit einer Energiewaffe', () => {
        const laser = bot({ 'L-Arm': 'wpn005' });
        for (const roll of [0, 0.5, 0.99]) {
            expect(generateArenaOpponent(laser, arena1, ALL_PARTS, () => roll)['L-Arm'].stats.energyCost).toBeGreaterThan(0);
        }
    });

    it('über der Arena-Spanne und ab Arena 2 bleibt für volle Bots der bisherige Gegnerbau', () => {
        const strong = bot({ 'L-Arm': 'wpn009', 'R-Arm': 'wpn003', Rumpf: 'arm007', Beine: 'leg001', Energie: 'pwr001' });
        expect(getRobotPower(strong)).toBeGreaterThan(arena1.powerRange.max);
        const compare = (robot, arena) => {
            const ids = (o) => Object.values(o).map((p) => p?.id ?? null);
            expect(ids(generateArenaOpponent(robot, arena, ALL_PARTS, () => 0.5)))
                .toEqual(ids(generateOpponent(robot, ALL_PARTS, () => 0.5, { powerRange: arena.powerRange })));
        };
        compare(strong, arena1);
        compare(bot({ 'L-Arm': 'wpn002', 'R-Arm': 'wpn003', Rumpf: 'arm002', Beine: 'leg003', Energie: 'pwr001' }), getArenaById(2));
        expect(getArenaById(2).rookie).toBeUndefined();
    });

    it('zielt nicht, weicht nicht aus und drückt erst nach der Reaktionszeit', () => {
        const sim = createBattle({ robotA: weak, robotB: weak, seed: 5 });
        const presses = [];
        while (!sim.ended && sim.tick < 200) {
            const actions = chooseInputs(sim, 'b', { rookie: arena1.rookie });
            actions.forEach((a) => presses.push({ ...a, atMs: sim.timeMs }));
            step(sim, { b: actions });
        }
        expect(presses.length).toBeGreaterThan(1);
        expect(presses.every((a) => a.type === 'attack' && a.targetSlot === undefined)).toBe(true);
        expect(presses[0].atMs).toBeGreaterThanOrEqual(arena1.rookie.minDelayMs);
        expect(presses[0].atMs).toBeLessThanOrEqual(arena1.rookie.maxDelayMs + 50);
    });
});
