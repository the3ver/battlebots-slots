import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { BASE_TORSO, applyBattleDamage } from '../js/data/baseTorso.js';
import { createInitialPlayer } from '../js/state/gameState.js';
import { createBattle, step } from '../js/services/battleSim.js';
import { generateOpponent, getRobotPower } from '../js/services/battleEngine.js';
import { checkDeadEndStatus, isRobotBattleReady } from '../js/services/progression.js';
import { isValidPlayerSave } from '../js/services/autoSave.js';
import { validateAndBuildRemoteBot } from '../js/net/botPayload.js';

const byId = (id) => ALL_PARTS.find((p) => p.id === id);
const part = (id, over = {}) => ({ ...structuredClone(byId(id)), instanceId: `t-${id}`, currentHP: byId(id).stats.hp, ...over });
const bot = (slots) => ({ 'L-Arm': null, 'R-Arm': null, Rumpf: null, Beine: null, Energie: null, ...slots });

/** Seite a greift immer das Ziel an, Seite b steht still. */
function attackUntilEnd(robotA, robotB, targetSlot, maxTicks = 4000) {
    const sim = createBattle({ robotA, robotB, seed: 3 });
    const events = [];
    while (!sim.ended && sim.tick < maxTicks) {
        events.push(...step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot }] }));
    }
    return { sim, events };
}

describe('Basis-Rumpf', () => {
    const noTorso = () => bot({ 'L-Arm': part('wpn002'), Beine: part('leg001'), Energie: part('pwr001') });

    it('ein Bot ohne Rumpf verliert durch "Rumpf zerstört"', () => {
        const { sim } = attackUntilEnd(bot({ 'L-Arm': part('wpn002') }), noTorso(), 'Rumpf');
        expect(sim.result).toEqual({ winner: 'a', reason: 'torso' });
    });

    it.each([
        ['fehlt', null],
        ['ist zerstört', part('arm012', { currentHP: 0 })],
    ])('springt ein, wenn der Rumpf %s, voll und ohne den Bot zu ändern', (_, torso) => {
        const robot = bot({ 'L-Arm': part('wpn001'), Rumpf: torso });
        const before = structuredClone(robot);
        const side = createBattle({ robotA: robot, robotB: robot }).sides.a;
        expect(side.parts.Rumpf).toMatchObject({ id: BASE_TORSO.id, name: 'Basis-Rumpf', currentHP: BASE_TORSO.stats.hp });
        expect(side.parts.Rumpf.special).toBeUndefined();
        expect(side.parts.Rumpf.setName).toBeUndefined();
        expect(robot).toEqual(before);
    });

    it('ist klar schwächer als die Schrottplatten, wertlos und nirgends zu haben', () => {
        expect(BASE_TORSO.stats.hp).toBeLessThanOrEqual(byId('arm001').stats.hp / 2);
        expect(getRobotPower(bot({ Rumpf: BASE_TORSO }))).toBe(0);
        expect(byId(BASE_TORSO.id)).toBeUndefined();
    });

    it('hat auf jeder Seite eine eigene instanceId', () => {
        const robot = bot({ 'L-Arm': part('wpn001') });
        const { a, b } = createBattle({ robotA: robot, robotB: robot }).sides;
        expect(a.parts.Rumpf.instanceId).not.toBe(b.parts.Rumpf.instanceId);
    });

    it('ersetzt keinen heilen gekauften Rumpf', () => {
        const side = createBattle({ robotA: bot({ Rumpf: part('arm001', { currentHP: 1 }) }), robotB: bot({}) }).sides.a;
        expect(side.parts.Rumpf).toMatchObject({ id: 'arm001', currentHP: 1 });
    });

    it('macht Waffe allein und Waffe mit zerstörtem Rumpf kampfbereit, ohne Sackgasse', () => {
        const player = createInitialPlayer();
        player.credits = 0;
        player.robot['L-Arm'] = part('wpn001');
        for (const torso of [null, part('arm001', { currentHP: 0 })]) {
            player.robot.Rumpf = torso;
            expect(isRobotBattleReady(player.robot)).toBe(true);
            expect(checkDeadEndStatus(player, [], ALL_PARTS).isDeadEnd).toBe(false);
            expect(isValidPlayerSave(JSON.parse(JSON.stringify(player)))).toBe(true);
        }
    });

    it('gilt auch für einen Online-Partner ohne Rumpf', () => {
        const remote = validateAndBuildRemoteBot({ 'L-Arm': 'wpn001' });
        expect(remote.ok).toBe(true);
        const side = createBattle({ robotA: remote.robot, robotB: remote.robot }).sides.b;
        expect(side.parts.Rumpf.id).toBe(BASE_TORSO.id);
    });

    it('Kampfschaden bleibt nicht am Bot: ein zerstörter Rumpf bleibt zerstört, ohne Rumpf bleibt leer', () => {
        const broken = part('arm001', { currentHP: 0 });
        for (const torso of [broken, null]) {
            const robot = bot({ 'L-Arm': part('wpn001'), Rumpf: torso && { ...torso } });
            const sim = createBattle({ robotA: robot, robotB: robot });
            sim.sides.a.parts['L-Arm'].currentHP = 7;
            applyBattleDamage(robot, sim.sides.a.parts);
            expect(robot['L-Arm'].currentHP).toBe(7);
            expect(robot.Rumpf).toEqual(torso);
        }
    });

    it('Lebensraub heilt ihn nur bis zu seinem Maximum', () => {
        const attacker = bot({ 'L-Arm': part('wpn016') });
        const sim = createBattle({ robotA: attacker, robotB: bot({ Rumpf: part('arm012') }) });
        sim.sides.a.parts.Rumpf.currentHP = BASE_TORSO.stats.hp - 1;
        step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });
        expect(sim.sides.a.parts.Rumpf.currentHP).toBe(BASE_TORSO.stats.hp);
    });

    it('Reflexion trifft ihn und kann ihn zerstören', () => {
        const { sim, events } = attackUntilEnd(bot({ 'L-Arm': part('wpn014') }), bot({ 'L-Arm': part('wpn001'), Rumpf: part('arm012') }), 'Rumpf');
        expect(events.some((e) => e.type === 'reflect' && e.targetSlot === 'Rumpf')).toBe(true);
        expect(sim.result).toEqual({ winner: 'b', reason: 'torso' });
    });

    it('die Wiederbelebung des Blutsauger-Sets gibt ihm einmal 30 % zurück', () => {
        const vampire = bot({ 'L-Arm': part('wpn018'), 'R-Arm': part('wpn018'), Beine: part('leg014'), Energie: part('pwr013') });
        const { sim, events } = attackUntilEnd(bot({ 'L-Arm': part('wpn002') }), vampire, 'Rumpf');
        expect(events.find((e) => e.type === 'revive')).toMatchObject({ healAmount: Math.round(BASE_TORSO.stats.hp * 0.3) });
        expect(sim.result).toEqual({ winner: 'a', reason: 'torso' });
    });

    it('beim Gegnerbau zählt er wie Schrottplatten: Weglassen ändert die Zahl der Gegnerteile nicht', () => {
        const filled = (robot) => Object.entries(generateOpponent(robot, ALL_PARTS, () => 0.5))
            .filter(([, p]) => p).map(([slot]) => slot);
        const withPlates = bot({ 'L-Arm': part('wpn002'), Rumpf: part('arm001'), Beine: part('leg001') });
        expect(filled({ ...withPlates, Rumpf: null })).toEqual(filled(withPlates));
    });
});
