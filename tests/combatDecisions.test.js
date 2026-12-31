import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import {
    WEAPON_EFFECTIVENESS,
    getCategoryMultiplier,
    isStrongAgainst,
    getStrongTargetsForCategory,
    getCategoryStrengthInfo,
} from '../js/data/weaponEffectiveness.js';
import {
    createBattle,
    step,
    chooseInputs,
    checkEndCondition,
    mapSimResultForSide,
} from '../js/services/battleSim.js';
import { calculateBattleRewards } from '../js/services/battleEngine.js';
import { chooseStrategyInputs } from '../scripts/balanceStrategies.mjs';

function clonePart(id, instanceId = `inst-${id}`) {
    const part = ALL_PARTS.find((p) => p.id === id);
    if (!part) throw new Error(`Unknown part id: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(part)),
        instanceId,
        currentHP: part.stats?.hp ?? 50,
    };
}

function makeFullBot(prefix, overrides = {}) {
    return {
        'L-Arm': clonePart(overrides.lArm || 'wpn005', `${prefix}-larm`), // Energie
        'R-Arm': clonePart(overrides.rArm || 'wpn003', `${prefix}-rarm`), // Klinge
        'Rumpf': clonePart(overrides.rumpf || 'arm004', `${prefix}-rumpf`),
        'Beine': clonePart(overrides.beine || 'leg004', `${prefix}-beine`),
        'Energie': clonePart(overrides.energie || 'pwr004', `${prefix}-energie`),
    };
}

describe('Waffenkategorien & Stärketabelle (weaponEffectiveness.js)', () => {
    it('definiert alle 5 Kategorien ohne Abzug auf anderen Slots', () => {
        const expected = [
            ['Schlag', ['Rumpf']],
            ['Stich', ['Energie']],
            ['Klinge', ['Beine']],
            ['Energie', ['L-Arm', 'R-Arm']],
            ['Explosiv', ['Rumpf']],
        ];

        for (const [category, strongSlots] of expected) {
            expect(WEAPON_EFFECTIVENESS[category]).toBeDefined();
            expect(getStrongTargetsForCategory(category)).toEqual(strongSlots);
            for (const slot of ['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie']) {
                const mult = getCategoryMultiplier(category, slot);
                if (strongSlots.includes(slot)) {
                    expect(mult).toBeGreaterThan(1);
                    expect(isStrongAgainst(category, slot)).toBe(true);
                } else {
                    expect(mult).toBe(1);
                    expect(isStrongAgainst(category, slot)).toBe(false);
                }
            }
            const info = getCategoryStrengthInfo(category);
            expect(info).not.toBeNull();
            expect(info.bonusPct).toBeGreaterThan(0);
            expect(info.summary).toContain(category);
        }

        expect(getCategoryMultiplier('Unbekannt', 'Rumpf')).toBe(1);
        expect(getCategoryMultiplier(undefined, 'Rumpf')).toBe(1);
        expect(getCategoryStrengthInfo(null)).toBeNull();
    });

    it('deckt jede Waffe in ALL_PARTS über ihre category ab', () => {
        const weapons = ALL_PARTS.filter((p) => p.type === 'Waffe');
        expect(weapons.length).toBeGreaterThan(0);
        for (const w of weapons) {
            expect(WEAPON_EFFECTIVENESS[w.category], `Missing category for ${w.id}`).toBeDefined();
        }
    });
});

describe('Zielwahl in der Simulation (targetSlot)', () => {
    it('trifft bei gültigem intakten targetSlot exakt dieses Teil', () => {
        const botA = makeFullBot('a');
        const botB = makeFullBot('b');
        botB['Beine'].stats.dodge = 0;

        for (const targetSlot of ['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie']) {
            const sim = createBattle({ robotA: botA, robotB: botB, seed: 42 });
            const events = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot }] });
            const dmg = events.find((e) => e.type === 'damage');
            expect(dmg).toBeDefined();
            expect(dmg.targetSlot).toBe(targetSlot);
        }
    });

    it('fällt bei unbekanntem, zerstörtem oder ungültigem targetSlot auf zufälliges intaktes Teil zurück', () => {
        const botA = makeFullBot('a');
        const botB = makeFullBot('b');
        botB['Beine'].stats.dodge = 0;

        const badTargets = ['Unbekannt', '__proto__', 'constructor', '', null, 123];
        for (const bad of badTargets) {
            const sim = createBattle({ robotA: botA, robotB: botB, seed: 7 });
            const events = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: bad }] });
            const dmg = events.find((e) => e.type === 'damage');
            expect(dmg).toBeDefined();
            expect(['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie']).toContain(dmg.targetSlot);
        }

        // Destroyed targetSlot falls back to another intact part
        const simDead = createBattle({ robotA: botA, robotB: botB, seed: 7 });
        simDead.sides.b.parts['Beine'].currentHP = 0;
        const eventsDead = step(simDead, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Beine' }] });
        const dmgDead = eventsDead.find((e) => e.type === 'damage');
        expect(dmgDead).toBeDefined();
        expect(dmgDead.targetSlot).not.toBe('Beine');
    });

    it('wendet Kategorie-Bonus (+Schaden & strong=true) nur auf starke Ziele an', () => {
        const botA = makeFullBot('a', { lArm: 'wpn007', rArm: 'wpn005' }); // Schlag (Rumpf), Energie (Arme)
        const botB = makeFullBot('b');
        botB['Beine'].stats.dodge = 0;

        // Schlag against Rumpf -> strong
        const simStrong = createBattle({ robotA: botA, robotB: botB, seed: 100 });
        const evStrong = step(simStrong, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });
        const dmgStrong = evStrong.find((e) => e.type === 'damage');
        expect(dmgStrong.strong).toBe(true);

        // Schlag against Beine -> not strong (same seed -> exact multiplier ratio)
        const simNormal = createBattle({ robotA: botA, robotB: botB, seed: 100 });
        const evNormal = step(simNormal, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Beine' }] });
        const dmgNormal = evNormal.find((e) => e.type === 'damage');
        expect(dmgNormal.strong).toBe(false);

        const expectedMult = getCategoryMultiplier('Schlag', 'Rumpf');
        expect(dmgStrong.damage).toBe(Math.round(dmgNormal.damage * expectedMult));
    });
});

describe('Kampfende durch zerstörten Rumpf', () => {
    it('beendet den Kampf sofort bei zerstörtem Rumpf trotz intakter Waffen', () => {
        const partsA = {
            'Rumpf': { currentHP: 100 },
            'L-Arm': { type: 'Waffe', currentHP: 50 },
        };
        const partsB = {
            'Rumpf': { currentHP: 0 },
            'L-Arm': { type: 'Waffe', currentHP: 50 },
        };

        const res = checkEndCondition(partsA, partsB);
        expect(res).toEqual({ winner: 'a', reason: 'torso' });
        expect(mapSimResultForSide(res, 'a')).toBe('win_torso');
        expect(mapSimResultForSide(res, 'b')).toBe('loss_torso');

        const rewardsWin = calculateBattleRewards('win_torso', { Rumpf: { cost: 100 } }, 150, 150);
        expect(rewardsWin.baseReward).toBe(70);
        expect(rewardsWin.bonusReward).toBe(70);
        expect(rewardsWin.totalReward).toBe(140);

        const rewardsLoss = calculateBattleRewards('loss_torso', { Rumpf: { cost: 100 } }, 150, 50);
        expect(rewardsLoss.totalReward).toBe(10);
    });

    it('lässt Blutsauger-Rumpf-Wiederbelebung vor dem Kampfende wirken', () => {
        const attacker = {
            'L-Arm': { instanceId: 'a-w', type: 'Waffe', slot: 'Arm', stats: { damage: 200, cooldown: 1000, hp: 100 }, currentHP: 100 },
            'Rumpf': clonePart('arm004', 'a-rumpf'),
        };
        const defender = {
            'L-Arm': clonePart('wpn018', 'v-larm'),
            'Rumpf': clonePart('arm014', 'v-rumpf'),
            'Beine': clonePart('leg014', 'v-beine'),
            'Energie': clonePart('pwr013', 'v-energie'),
        };
        defender['Beine'].stats.dodge = 0;
        defender['Rumpf'].currentHP = 20;

        const sim = createBattle({ robotA: attacker, robotB: defender, seed: 11 });
        const events = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });
        expect(events.some((e) => e.type === 'revive')).toBe(true);
        expect(sim.ended).toBe(false);
        expect(sim.sides.b.parts['Rumpf'].currentHP).toBeGreaterThan(0);

        // Second fatal torso hit ends battle with reason 'torso'
        sim.sides.b.parts['Rumpf'].currentHP = 20;
        sim.sides.a.lastAttackMs['L-Arm'] = null;
        const events2 = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });
        expect(sim.ended).toBe(true);
        expect(sim.result).toEqual({ winner: 'a', reason: 'torso' });
        expect(events2).toContainEqual({ type: 'end', winner: 'a', reason: 'torso' });
    });

    it('wertet gleichzeitige Rumpf-Zerstörung im selben Tick als Unentschieden', () => {
        const botA = {
            'L-Arm': { instanceId: 'a-w', type: 'Waffe', slot: 'Arm', stats: { damage: 200, cooldown: 1000, hp: 100 }, currentHP: 100 },
            'Rumpf': { instanceId: 'a-t', type: 'Panzerung', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 10 },
        };
        const botB = {
            'L-Arm': { instanceId: 'b-w', type: 'Waffe', slot: 'Arm', stats: { damage: 200, cooldown: 1000, hp: 100 }, currentHP: 100 },
            'Rumpf': { instanceId: 'b-t', type: 'Panzerung', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 10 },
        };

        const sim = createBattle({ robotA: botA, robotB: botB, seed: 5 });
        const events = step(sim, {
            a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }],
            b: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }],
        });
        expect(sim.ended).toBe(true);
        expect(sim.result).toEqual({ winner: null, reason: 'draw' });
        expect(events).toContainEqual({ type: 'end', winner: null, reason: 'draw' });
    });

    it('lässt last_stand (arm013) gegen tödlichen damage_reflect greifen', () => {
        const attacker = {
            'L-Arm': clonePart('wpn007', 'a-w'),
            'Rumpf': clonePart('arm013', 'a-rumpf'), // last_stand
        };
        attacker['Rumpf'].currentHP = 5;
        const defender = {
            'L-Arm': clonePart('wpn001', 'b-w'),
            'Rumpf': clonePart('arm012', 'b-rumpf'), // damage_reflect
        };

        const sim = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
        const events = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });

        expect(events.some((e) => e.type === 'last_stand' && e.targetSide === 'a' && e.targetSlot === 'Rumpf')).toBe(true);
        expect(sim.sides.a.lastStandUsed).toBe(true);
        expect(sim.sides.a.parts['Rumpf'].currentHP).toBe(1);
        expect(sim.ended).toBe(false);
    });

    it('lässt 4er-Blutsauger-Wiederbelebung gegen tödlichen damage_reflect greifen', () => {
        const attacker = {
            'L-Arm': clonePart('wpn018', 'a-larm'),
            'Rumpf': clonePart('arm014', 'a-rumpf'),
            'Beine': clonePart('leg014', 'a-beine'),
            'Energie': clonePart('pwr013', 'a-energie'),
        };
        attacker['Rumpf'].currentHP = 5;
        const defender = {
            'L-Arm': clonePart('wpn001', 'b-w'),
            'Rumpf': clonePart('arm012', 'b-rumpf'), // damage_reflect
        };

        const sim = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
        const events = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });

        expect(events.some((e) => e.type === 'revive' && e.targetSide === 'a' && e.targetSlot === 'Rumpf')).toBe(true);
        expect(sim.sides.a.setReviveUsed).toBe(true);
        expect(sim.sides.a.parts['Rumpf'].currentHP).toBeGreaterThan(0);
        expect(sim.ended).toBe(false);
    });

    it('heilt keinen bereits auf 0 HP gefallenen Rumpf per lifesteal nach damage_reflect', () => {
        const attacker = {
            'L-Arm': clonePart('wpn016', 'a-larm'), // lifesteal
            'Rumpf': clonePart('arm004', 'a-rumpf'), // kein last_stand, kein 4er-Set
        };
        attacker['Rumpf'].currentHP = 5;
        const defender = {
            'L-Arm': clonePart('wpn001', 'b-w'),
            'Rumpf': clonePart('arm012', 'b-rumpf'), // damage_reflect
        };

        const sim = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
        const events = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });

        expect(sim.sides.a.parts['Rumpf'].currentHP).toBe(0);
        expect(events.some((e) => e.type === 'heal' && e.targetSide === 'a')).toBe(false);
        expect(sim.ended).toBe(true);
        expect(sim.result).toEqual({ winner: 'b', reason: 'torso' });
    });

    it('wertet gleichzeitigen Tod beider Rümpfe durch Angriff + damage_reflect als Unentschieden', () => {
        const attacker = {
            'L-Arm': clonePart('wpn007', 'a-w'),
            'Rumpf': clonePart('arm004', 'a-rumpf'),
        };
        attacker['Rumpf'].currentHP = 5;
        const defender = {
            'L-Arm': clonePart('wpn001', 'b-w'),
            'Rumpf': clonePart('arm012', 'b-rumpf'), // damage_reflect
        };
        defender['Rumpf'].currentHP = 5;

        const sim = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
        const events = step(sim, { a: [{ type: 'attack', slot: 'L-Arm', targetSlot: 'Rumpf' }] });

        expect(sim.sides.a.parts['Rumpf'].currentHP).toBe(0);
        expect(sim.sides.b.parts['Rumpf'].currentHP).toBe(0);
        expect(sim.ended).toBe(true);
        expect(sim.result).toEqual({ winner: null, reason: 'draw' });
        expect(events).toContainEqual({ type: 'end', winner: null, reason: 'draw' });
    });
});

describe('Gegner-KI in chooseInputs (Ziele, Dash, Determinismus)', () => {
    it('wählt Ziele (targetSlot) und nutzt Dash bei drohendem Angriff deterministisch über den Seed', () => {
        const botA = makeFullBot('a', { lArm: 'wpn007', rArm: 'wpn005' });
        const botB = makeFullBot('b', { lArm: 'wpn007', rArm: 'wpn005' });

        let sawTarget = false;
        let sawDash = false;
        let sawStrongTarget = false;
        let sawNonStrongTarget = false;

        for (let seed = 1; seed <= 30; seed++) {
            const sim1 = createBattle({ robotA: botA, robotB: botB, seed });
            const sim2 = createBattle({ robotA: botA, robotB: botB, seed });

            for (let t = 0; t < 60 && !sim1.ended; t++) {
                const in1A = chooseInputs(sim1, 'a');
                const in1B = chooseInputs(sim1, 'b');
                const in2A = chooseInputs(sim2, 'a');
                const in2B = chooseInputs(sim2, 'b');
                expect(in1A).toEqual(in2A);
                expect(in1B).toEqual(in2B);

                for (const act of [...in1A, ...in1B]) {
                    if (act.type === 'dash') sawDash = true;
                    if (act.type === 'attack' && act.targetSlot) {
                        sawTarget = true;
                        const side = in1A.includes(act) ? 'a' : 'b';
                        const w = sim1.sides[side].parts[act.slot];
                        if (isStrongAgainst(w.category, act.targetSlot)) sawStrongTarget = true;
                        else sawNonStrongTarget = true;
                    }
                }

                step(sim1, { a: in1A, b: in1B });
                step(sim2, { a: in2A, b: in2B });
            }
            expect(sim1).toEqual(sim2);
        }

        expect(sawTarget).toBe(true);
        expect(sawDash).toBe(true);
        expect(sawStrongTarget).toBe(true);
        expect(sawNonStrongTarget).toBe(true);
    });

    it('unterstützt Mess-Strategien always_weapons, weakest_first und category_human deterministisch', () => {
        const botA = makeFullBot('a', { lArm: 'wpn007', rArm: 'wpn005' });
        const botB = makeFullBot('b', { lArm: 'wpn007', rArm: 'wpn005' });
        const sim = createBattle({ robotA: botA, robotB: botB, seed: 77 });
        sim.sides.b.parts['L-Arm'].currentHP = 120;
        sim.sides.b.parts['R-Arm'].currentHP = 80;
        sim.sides.b.parts['Energie'].currentHP = 30;

        const wpnActions = chooseStrategyInputs(sim, 'a', 'always_weapons');
        expect(wpnActions.filter((a) => a.type === 'attack').every((a) => a.targetSlot === 'R-Arm')).toBe(true);

        const weakActions = chooseStrategyInputs(sim, 'a', 'weakest_first');
        expect(weakActions.filter((a) => a.type === 'attack').every((a) => a.targetSlot === 'Energie')).toBe(true);

        const humanActions1 = chooseStrategyInputs(sim, 'a', 'category_human');
        const humanActions2 = chooseStrategyInputs(sim, 'a', 'category_human');
        expect(humanActions1).toEqual(humanActions2);
        expect(humanActions1.some((a) => a.type === 'attack' && a.targetSlot)).toBe(true);
    });
});
