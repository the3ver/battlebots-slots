import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { BASE_ENERGY_MAX, BASE_ENERGY_REGEN } from '../js/config/constants.js';
import {
    TICK_MS,
    DASH_ENERGY_COST,
    DASH_COOLDOWN_MS,
    DASH_DURATION_MS,
    createBattle,
    step,
    chooseInputs,
    getEffectiveCooldown,
    checkEndCondition,
    mapSimResultForSide,
} from '../js/services/battleSim.js';

function clonePart(id, instanceId = `inst-${id}`) {
    const part = ALL_PARTS.find(p => p.id === id);
    if (!part) throw new Error(`Unknown part id: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(part)),
        instanceId,
        currentHP: part.stats?.hp ?? 50,
    };
}

function makeStandardBot(prefix = 'a') {
    return {
        'L-Arm': clonePart('wpn005', `${prefix}-larm`), // Laser-Pistole (energyCost 8)
        'R-Arm': clonePart('wpn003', `${prefix}-rarm`), // Kreissäge
        'Rumpf': clonePart('arm004', `${prefix}-rumpf`), // Stahlpanzer
        'Beine': clonePart('leg004', `${prefix}-beine`), // Hydraulik-Beine
        'Energie': clonePart('pwr004', `${prefix}-energie`), // Fusionskern
    };
}

function runAiBattle(robotA, robotB, seed, maxTicks = 2000) {
    const state = createBattle({ robotA, robotB, seed });
    const allEvents = [];
    while (!state.ended && state.tick < maxTicks) {
        const inputs = {
            a: chooseInputs(state, 'a'),
            b: chooseInputs(state, 'b'),
        };
        const events = step(state, inputs);
        allEvents.push(...events);
    }
    return { state, events: allEvents };
}

describe('Battle Simulation (js/services/battleSim.js)', () => {
    describe('Determinism & Serialization', () => {
        it('produces identical final state and events for the same seed and inputs', () => {
            const botA = makeStandardBot('a');
            const botB = makeStandardBot('b');

            const run1 = runAiBattle(botA, botB, 424242);
            const run2 = runAiBattle(botA, botB, 424242);

            expect(run1.state.ended).toBe(true);
            expect(run1.state).toEqual(run2.state);
            expect(run1.events).toEqual(run2.events);
        });

        it('produces identical final state when serialized through JSON.stringify/parse and structuredClone mid-battle', () => {
            const botA = makeStandardBot('a');
            const botB = makeStandardBot('b');

            // Reference run without interruption
            const ref = runAiBattle(botA, botB, 1337);
            expect(ref.state.ended).toBe(true);
            expect(ref.state.tick).toBeGreaterThan(20);

            // Run with mid-battle JSON roundtrip and structuredClone
            let state = createBattle({ robotA: botA, robotB: botB, seed: 1337 });
            const events = [];
            const splitTick1 = Math.floor(ref.state.tick / 3);
            const splitTick2 = Math.floor((ref.state.tick * 2) / 3);

            while (!state.ended && state.tick < 2000) {
                if (state.tick === splitTick1) {
                    state = JSON.parse(JSON.stringify(state));
                }
                if (state.tick === splitTick2) {
                    state = structuredClone(state);
                }
                const inputs = {
                    a: chooseInputs(state, 'a'),
                    b: chooseInputs(state, 'b'),
                };
                events.push(...step(state, inputs));
            }

            expect(state).toEqual(ref.state);
            expect(events).toEqual(ref.events);
        });

        it('produces different outcomes for different seeds including 0 vs 1', () => {
            const botA = makeStandardBot('a');
            const botB = makeStandardBot('b');

            const run0 = runAiBattle(botA, botB, 0);
            const run1 = runAiBattle(botA, botB, 1);
            const run2 = runAiBattle(botA, botB, 2);

            expect(run0.state.seed).toBe(0);
            expect(run1.state.seed).toBe(1);
            expect(run0.state.rng).not.toBe(run1.state.rng);
            expect(run1.state.rng).not.toBe(run2.state.rng);
            expect(run0.events).not.toEqual(run1.events);
        });

        it('produces identical outcomes regardless of robot part key insertion order across 50 seeds', () => {
            const botA = makeStandardBot('a');
            const botB = makeStandardBot('b');
            const reversedBotA = Object.fromEntries(Object.entries(botA).reverse());
            const reversedBotB = Object.fromEntries(Object.entries(botB).reverse());

            for (let seed = 1; seed <= 50; seed++) {
                const normal = runAiBattle(botA, botB, seed);
                const reversed = runAiBattle(reversedBotA, reversedBotB, seed);
                expect(reversed.state).toEqual(normal.state);
                expect(reversed.events).toEqual(normal.events);
            }
        });
    });

    describe('Seed & Robot Validation (Crash Early)', () => {
        it.each([
            ['NaN', NaN],
            ['Infinity', Infinity],
            ['-Infinity', -Infinity],
            ['negative integer', -1],
            ['non-integer float', 1.5],
            ['uint32 overflow', 2 ** 32],
            ['empty string', ''],
            ['null', null],
            ['object', {}],
            ['array', []],
            ['boolean', true],
        ])('rejects invalid seed (%s)', (_label, badSeed) => {
            expect(() => createBattle({
                robotA: makeStandardBot('a'),
                robotB: makeStandardBot('b'),
                seed: badSeed,
            })).toThrow();
        });

        it('accepts boundary valid seeds (0, 2^32-1, non-empty string)', () => {
            const botA = makeStandardBot('a');
            const botB = makeStandardBot('b');

            expect(() => createBattle({ robotA: botA, robotB: botB, seed: 0 })).not.toThrow();
            expect(() => createBattle({ robotA: botA, robotB: botB, seed: 0xFFFFFFFF })).not.toThrow();
            expect(() => createBattle({ robotA: botA, robotB: botB, seed: 'seed-ä-€' })).not.toThrow();
        });

        it('rejects non-object robots and unknown extra slots', () => {
            const validBot = makeStandardBot('a');

            expect(() => createBattle({ robotA: 'abc', robotB: validBot, seed: 1 })).toThrow();
            expect(() => createBattle({ robotA: null, robotB: validBot, seed: 1 })).toThrow();
            expect(() => createBattle({ robotA: [], robotB: validBot, seed: 1 })).toThrow();

            const extraSlotBot = {
                ...makeStandardBot('a'),
                'X-Arm': clonePart('wpn001', 'extra-wpn'),
            };
            expect(() => createBattle({ robotA: extraSlotBot, robotB: validBot, seed: 1 })).toThrow();
        });

        it('rejects parts that do not match their slot type', () => {
            const validBot = makeStandardBot('b');

            const armorInWeaponSlot = {
                'L-Arm': clonePart('arm001', 'wrong-slot'),
                'Rumpf': clonePart('arm001', 'a-rumpf'),
            };
            expect(() => createBattle({ robotA: armorInWeaponSlot, robotB: validBot, seed: 1 })).toThrow();

            const weaponInTorsoSlot = {
                'L-Arm': clonePart('wpn001', 'a-wpn'),
                'Rumpf': clonePart('wpn001', 'wrong-torso'),
            };
            expect(() => createBattle({ robotA: weaponInTorsoSlot, robotB: validBot, seed: 1 })).toThrow();

            const toolInEnergySlot = {
                'L-Arm': clonePart('wpn001', 'a-wpn'),
                'Energie': { ...clonePart('tool001', 'wrong-tool'), currentHP: 10 },
            };
            expect(() => createBattle({ robotA: toolInEnergySlot, robotB: validBot, seed: 1 })).toThrow();
        });

        it('rejects non-finite or negative stat/HP/special values while allowing upgraded finite values', () => {
            const validBot = makeStandardBot('b');

            const negDamage = makeStandardBot('a');
            negDamage['L-Arm'].stats.damage = -10;
            expect(() => createBattle({ robotA: negDamage, robotB: validBot, seed: 1 })).toThrow();

            const infCooldown = makeStandardBot('a');
            infCooldown['L-Arm'].stats.cooldown = Infinity;
            expect(() => createBattle({ robotA: infCooldown, robotB: validBot, seed: 1 })).toThrow();

            const nanHP = makeStandardBot('a');
            nanHP['Rumpf'].currentHP = NaN;
            expect(() => createBattle({ robotA: nanHP, robotB: validBot, seed: 1 })).toThrow();

            const negHP = makeStandardBot('a');
            negHP['Rumpf'].currentHP = -1;
            expect(() => createBattle({ robotA: negHP, robotB: validBot, seed: 1 })).toThrow();

            const negSpecial = makeStandardBot('a');
            negSpecial['Rumpf'].special = { effect: 'damage_reflect', value: -0.1 };
            expect(() => createBattle({ robotA: negSpecial, robotB: validBot, seed: 1 })).toThrow();

            // Upgraded weapon with custom higher finite damage is allowed (not rebuilt from ALL_PARTS)
            const upgraded = makeStandardBot('a');
            upgraded['L-Arm'].stats.damage = 77;
            const sim = createBattle({ robotA: upgraded, robotB: validBot, seed: 1 });
            expect(sim.sides.a.parts['L-Arm'].stats.damage).toBe(77);
        });
    });

    describe('Mirror Test (Spiegeltest): Symmetry & Fairness', () => {
        it('yields near 50/50 win rate for identical bots across 400 seeds (AI vs AI)', () => {
            const botA = makeStandardBot('a');
            const botB = makeStandardBot('b');

            let winsA = 0;
            let winsB = 0;
            let draws = 0;
            const totalSeeds = 400;

            for (let seed = 1; seed <= totalSeeds; seed++) {
                const { state } = runAiBattle(botA, botB, seed);
                expect(state.ended).toBe(true);
                if (state.result.winner === 'a') winsA++;
                else if (state.result.winner === 'b') winsB++;
                else draws++;
            }

            const decided = winsA + winsB;
            expect(decided).toBeGreaterThan(300);
            const rateA = winsA / decided;
            const rateB = winsB / decided;

            // Both sides must be close to 50% (within 42%..58%)
            expect(rateA).toBeGreaterThan(0.42);
            expect(rateA).toBeLessThan(0.58);
            expect(rateB).toBeGreaterThan(0.42);
            expect(rateB).toBeLessThan(0.58);
        });
    });

    describe('Input Validation & Robustness', () => {
        it('silently ignores invalid inputs without throwing', () => {
            const botA = {
                'L-Arm': clonePart('wpn005', 'a-laser'), // energyCost 8, cooldown 1800
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'a-rumpf'),
                'Beine': null,
                'Energie': null,
            };
            const botB = {
                'L-Arm': clonePart('wpn001', 'b-bohrer'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'b-rumpf'),
                'Beine': null,
                'Energie': null,
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 7 });

            // Unknown slot, non-weapon slot, unknown action, dash without legs, null/malformed inputs
            expect(() => step(state, null)).not.toThrow();
            expect(() => step(state, {
                a: [
                    null,
                    { type: 'unknown' },
                    { type: 'attack', slot: 'NonExistent' },
                    { type: 'attack', slot: 'Rumpf' },
                    { type: 'attack', slot: 'R-Arm' },
                    { type: 'dash' }, // no legs
                ],
                b: 'not-an-array',
            })).not.toThrow();

            // Cooldown violation: fire twice in a row
            const evts1 = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(evts1.length).toBeGreaterThan(0);
            const evts2 = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(evts2).toEqual([]);

            // Energy violation: drain energy below cost and wait for cooldown
            state.sides.a.currentEnergy = 0;
            state.sides.a.lastAttackMs['L-Arm'] = null;
            state.sides.a.energyRegen = 0;
            const evts3 = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(evts3).toEqual([]);

            // Destroyed weapon
            state.sides.a.currentEnergy = 20;
            state.sides.a.parts['L-Arm'].currentHP = 0;
            const evts4 = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(evts4.some(e => e.type === 'damage')).toBe(false);
            expect(state.ended).toBe(true);

            // Stepping after ended returns []
            expect(step(state, { b: [{ type: 'attack', slot: 'L-Arm' }] })).toEqual([]);
        });

        it('does not advance state.rng when one side sends only invalid or non-executable attacks', () => {
            const botA = {
                'L-Arm': clonePart('wpn005', 'a-laser'), // cost 8
                'Rumpf': clonePart('arm004', 'a-rumpf'),
            };
            const botB = {
                'L-Arm': clonePart('wpn005', 'b-laser'), // cost 8
                'Rumpf': clonePart('arm004', 'b-rumpf'),
            };

            // Baseline: only side A attacks
            const baseline = createBattle({ robotA: botA, robotB: botB, seed: 7 });
            const baseEvents = step(baseline, { a: [{ type: 'attack', slot: 'L-Arm' }] });

            // Case 1: side B sends bogus slots / non-weapon / malformed entries
            const withBogus = createBattle({ robotA: botA, robotB: botB, seed: 7 });
            const bogusEvents = step(withBogus, {
                a: [{ type: 'attack', slot: 'L-Arm' }],
                b: [
                    { type: 'attack', slot: 'nope' },
                    { type: 'attack', slot: '__proto__' },
                    { type: 'attack', slot: 'Rumpf' },
                    { type: 'attack', slot: 123 },
                ],
            });
            expect(withBogus.rng).toBe(baseline.rng);
            expect(bogusEvents).toEqual(baseEvents);

            // Case 2: side B's weapon is on cooldown
            const withCooldown = createBattle({ robotA: botA, robotB: botB, seed: 7 });
            withCooldown.sides.b.lastAttackMs['L-Arm'] = 0;
            step(withCooldown, {
                a: [{ type: 'attack', slot: 'L-Arm' }],
                b: [{ type: 'attack', slot: 'L-Arm' }],
            });
            expect(withCooldown.rng).toBe(baseline.rng);

            // Case 3: side B lacks energy
            const withNoEnergy = createBattle({ robotA: botA, robotB: botB, seed: 7 });
            withNoEnergy.sides.b.currentEnergy = 0;
            step(withNoEnergy, {
                a: [{ type: 'attack', slot: 'L-Arm' }],
                b: [{ type: 'attack', slot: 'L-Arm' }],
            });
            expect(withNoEnergy.rng).toBe(baseline.rng);

            // Case 4: side B's weapon is destroyed
            const withDeadWpn = createBattle({ robotA: botA, robotB: botB, seed: 7 });
            withDeadWpn.sides.b.parts['L-Arm'].currentHP = 0;
            step(withDeadWpn, {
                a: [{ type: 'attack', slot: 'L-Arm' }],
                b: [{ type: 'attack', slot: 'L-Arm' }],
            });
            expect(withDeadWpn.rng).toBe(baseline.rng);
        });

        it('allows at most one attack per slot and at most one dash per side in a single tick', () => {
            const botA = {
                'L-Arm': clonePart('wpn001', 'a-larm'),
                'R-Arm': clonePart('wpn003', 'a-rarm'),
                'Rumpf': clonePart('arm009', 'a-rumpf'),
                'Beine': clonePart('leg001', 'a-beine'),
                'Energie': clonePart('pwr004', 'a-pwr'),
            };
            const botB = {
                'L-Arm': clonePart('wpn001', 'b-larm'),
                'Rumpf': clonePart('arm009', 'b-rumpf'),
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 19 });
            // Duplicate L-Arm attacks and duplicate dashes in one tick
            const events = step(state, {
                a: [
                    { type: 'dash' },
                    { type: 'dash' },
                    { type: 'attack', slot: 'L-Arm' },
                    { type: 'attack', slot: 'L-Arm' },
                    { type: 'attack', slot: 'R-Arm' },
                    { type: 'attack', slot: 'R-Arm' },
                ],
            });

            expect(events.filter(e => e.type === 'dash')).toHaveLength(1);
            expect(events.filter(e => e.type === 'damage' && e.slot === 'L-Arm')).toHaveLength(1);
            expect(events.filter(e => e.type === 'damage' && e.slot === 'R-Arm')).toHaveLength(1);
        });
    });

    describe('Dash & Simultaneous Actions', () => {
        it('resolves dash before attack in the same tick symmetrically for both sides', () => {
            for (const [dashSide, attackSide] of [['a', 'b'], ['b', 'a']]) {
                const botA = {
                    'L-Arm': clonePart('wpn001', 'a-wpn'),
                    'Rumpf': clonePart('arm001', 'a-rumpf'),
                    'Beine': clonePart('leg001', 'a-beine'),
                };
                const botB = {
                    'L-Arm': clonePart('wpn001', 'b-wpn'),
                    'Rumpf': clonePart('arm001', 'b-rumpf'),
                    'Beine': clonePart('leg001', 'b-beine'),
                };

                const state = createBattle({ robotA: botA, robotB: botB, seed: 99 });
                const events = step(state, {
                    [dashSide]: [{ type: 'dash' }],
                    [attackSide]: [{ type: 'attack', slot: 'L-Arm' }],
                });

                const dashEvt = events.find(e => e.type === 'dash');
                const dodgeEvt = events.find(e => e.type === 'dodge');
                expect(dashEvt).toMatchObject({ type: 'dash', side: dashSide, slot: 'Beine' });
                expect(dodgeEvt).toMatchObject({ type: 'dodge', side: attackSide, targetSide: dashSide, isDashing: true });
                expect(state.sides[dashSide].currentEnergy).toBe(BASE_ENERGY_MAX - DASH_ENERGY_COST);
                expect(state.sides[dashSide].dashUntilMs).toBe(TICK_MS + DASH_DURATION_MS);
            }
        });

        it('respects dash cooldown in simulation time', () => {
            const botA = {
                'L-Arm': clonePart('wpn001', 'a-wpn'),
                'Rumpf': clonePart('arm001', 'a-rumpf'),
                'Beine': clonePart('leg001', 'a-beine'),
                'Energie': clonePart('pwr004', 'a-pwr'),
            };
            const botB = {
                'L-Arm': clonePart('wpn001', 'b-wpn'),
                'Rumpf': clonePart('arm001', 'b-rumpf'),
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 10 });
            const e1 = step(state, { a: [{ type: 'dash' }] });
            expect(e1.some(e => e.type === 'dash')).toBe(true);

            // Advance just shy of DASH_COOLDOWN_MS (5000ms = 100 ticks; 99 more ticks -> elapsed 4950ms)
            for (let i = 0; i < (DASH_COOLDOWN_MS / TICK_MS) - 1; i++) {
                const ev = step(state, { a: [{ type: 'dash' }] });
                expect(ev.some(e => e.type === 'dash')).toBe(false);
            }

            // Next tick: elapsed === 5000ms -> dash allowed again
            const eReady = step(state, { a: [{ type: 'dash' }] });
            expect(eReady.some(e => e.type === 'dash')).toBe(true);
        });
    });

    describe('Combat Mechanics, Special Effects & Set Bonuses', () => {
        it('applies passive leg speed and cooldown_reduction on createBattle', () => {
            const botA = {
                'L-Arm': { id: 'wpn001', name: 'Bohrer', type: 'Waffe', slot: 'Arm', stats: { damage: 20, cooldown: 2000, hp: 50 }, currentHP: 50 },
                'Rumpf': clonePart('arm001', 'a-rumpf'),
                'Beine': { id: 'leg008', type: 'Antrieb', slot: 'Beine', stats: { speed: 0.20, hp: 100 }, currentHP: 100 },
                'Energie': clonePart('pwr011', 'a-pwr'), // cooldown_reduction 500
            };
            const botB = {
                'L-Arm': clonePart('wpn001', 'b-wpn'),
                'Rumpf': clonePart('arm001', 'b-rumpf'),
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 1 });
            // 2000 * (1 - 0.20) = 1600, minus 500 = 1100
            expect(state.sides.a.parts['L-Arm'].stats.cooldown).toBe(1100);
            expect(state.sides.a.maxEnergy).toBe(BASE_ENERGY_MAX + 80);
        });

        it('applies armor_pierce, damage_reflect, lifesteal, last_stand, energy_drain, and cooldown_haste', () => {
            // armor_pierce + damage_reflect + lifesteal
            const botA = {
                'L-Arm': {
                    instanceId: 'a-w',
                    type: 'Waffe',
                    slot: 'Arm',
                    stats: { damage: 100, cooldown: 2000, hp: 100 },
                    special: { effect: 'armor_pierce', value: 1.3 },
                    currentHP: 100,
                },
                'Rumpf': { instanceId: 'a-t', slot: 'Rumpf', stats: { hp: 200 }, currentHP: 150 },
            };
            const botB = {
                'L-Arm': { instanceId: 'b-w', type: 'Waffe', slot: 'Arm', stats: { damage: 10, cooldown: 2000, hp: 100 }, currentHP: 0 },
                'Rumpf': {
                    instanceId: 'b-t',
                    slot: 'Rumpf',
                    stats: { hp: 300 },
                    special: { effect: 'damage_reflect', value: 0.10 },
                    currentHP: 300,
                },
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 5 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const dmgEvt = events.find(e => e.type === 'damage');
            const reflectEvt = events.find(e => e.type === 'reflect');
            expect(dmgEvt).toBeDefined();
            expect(dmgEvt.damage).toBeGreaterThanOrEqual(Math.round(80 * 1.3));
            expect(reflectEvt).toBeDefined();
            expect(reflectEvt.damage).toBe(Math.round(dmgEvt.damage * 0.10));
            expect(state.sides.a.parts['Rumpf'].currentHP).toBe(150 - reflectEvt.damage);
        });

        it('triggers last_stand once and protects torso at 1 HP', () => {
            const botA = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', slot: 'Arm', stats: { damage: 200, cooldown: 500, hp: 100 }, currentHP: 100 },
                'Rumpf': clonePart('arm001', 'a-t'),
            };
            const botB = {
                'L-Arm': { instanceId: 'b-w', type: 'Waffe', slot: 'Arm', stats: { damage: 10, cooldown: 2000, hp: 50 }, currentHP: 0 },
                'Rumpf': { instanceId: 'b-t', slot: 'Rumpf', stats: { hp: 50 }, special: { effect: 'last_stand' }, currentHP: 50 },
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 3 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(events.some(e => e.type === 'last_stand')).toBe(true);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(1);
            expect(state.sides.b.lastStandUsed).toBe(true);
        });

        it('handles Bloodsucker set bonuses (Durst 2, Jagd 3, Unsterblichkeit 4)', () => {
            const vampBot = {
                'L-Arm': clonePart('wpn018', 'v-larm'),
                'Rumpf': clonePart('arm014', 'v-rumpf'),
                'Beine': clonePart('leg014', 'v-beine'),
                'Energie': clonePart('pwr013', 'v-energie'),
            };
            const dummyBot = {
                'L-Arm': { instanceId: 'd-w', type: 'Waffe', slot: 'Arm', stats: { damage: 900, cooldown: 2000, hp: 100 }, currentHP: 100 },
                'Rumpf': { instanceId: 'd-t', slot: 'Rumpf', stats: { hp: 400 }, currentHP: 140 }, // 240/500 = 48% (< 50%), survives 1 hit
            };

            const state = createBattle({ robotA: vampBot, robotB: dummyBot, seed: 11 });
            expect(state.sides.a.setBonuses['Waffen des Blutsaugers']).toBe(4);

            // Jagd (3): defender at 140/300 (< 50%) -> 20% faster cooldown
            const baseCd = state.sides.a.parts['L-Arm'].stats.cooldown;
            expect(getEffectiveCooldown(state.sides.a.parts['L-Arm'], state.sides.a, state.sides.b)).toBe(Math.round(baseCd * 0.80));

            // Durst (2): lifesteal heals damaged vampire torso
            state.sides.a.parts['Rumpf'].currentHP = 400;
            const e1 = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const healEvt = e1.find(e => e.type === 'heal');
            expect(healEvt).toBeDefined();
            expect(state.sides.a.parts['Rumpf'].currentHP).toBe(400 + healEvt.healAmount);

            // Unsterblichkeit (4): lethal hit to vampire torso revives to 30% HP
            const expectedReviveHp = Math.round(state.sides.a.parts['Rumpf'].stats.hp * 0.30);
            state.sides.a.parts['L-Arm'].currentHP = 0;
            state.sides.a.parts['Beine'].currentHP = 0;
            state.sides.a.parts['Energie'].currentHP = 0;
            state.sides.a.parts['Rumpf'].currentHP = 50;
            const e2 = step(state, { b: [{ type: 'attack', slot: 'L-Arm' }] });
            const reviveEvt = e2.find(e => e.type === 'revive');
            expect(reviveEvt).toBeDefined();
            expect(reviveEvt.healAmount).toBe(expectedReviveHp);
            expect(state.sides.a.parts['Rumpf'].currentHP).toBe(expectedReviveHp);
            expect(state.sides.a.setReviveUsed).toBe(true);
        });

        it('handles energy_drain, cooldown_haste, initial_boost, energyGen on all parts, and shield_recharge', () => {
            const botA = {
                'L-Arm': clonePart('wpn013', 'a-disruptor'), // cost 20, drain 25
                'Rumpf': clonePart('arm010', 'a-shield'), // energyGen 5, shield_recharge 5
                'Beine': clonePart('leg009', 'a-legs'), // energyGen 3
                'Energie': clonePart('pwr009', 'a-overdrive'), // maxEnergy 60 -> 80, initial 120, energyGen 10
            };
            const botB = {
                'L-Arm': clonePart('wpn001', 'b-wpn'),
                'Rumpf': clonePart('arm009', 'b-rumpf'),
                'Beine': clonePart('leg013', 'b-chrono'), // cooldown_haste 250
                'Energie': clonePart('pwr004', 'b-pwr'), // maxEnergy 50 -> 70
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 2 });
            expect(state.sides.a.maxEnergy).toBe(80);
            expect(state.sides.a.currentEnergy).toBe(120);
            expect(state.sides.a.energyRegen).toBe(BASE_ENERGY_REGEN + 5 + 3 + 10);

            // Set b's weapon on cooldown & disable b's dodge so hit lands reliably
            state.sides.b.lastAttackMs['L-Arm'] = 1000;
            state.sides.b.parts['Beine'].stats.dodge = 0;

            // Damage a's torso slightly to verify shield_recharge
            state.sides.a.parts['Rumpf'].currentHP = 200;

            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            // shield_recharge: +5 * 0.05 = +0.25 HP
            expect(state.sides.a.parts['Rumpf'].currentHP).toBeCloseTo(200.25, 5);
            // initial_boost surplus preserved: 120 - 20 = 100 (not clamped down to 80)
            expect(state.sides.a.currentEnergy).toBe(100);
            // defender energy drained: 70 - 25 = 45
            expect(state.sides.b.currentEnergy).toBe(45);
            expect(events.some(e => e.type === 'energy_drain')).toBe(true);
            // cooldown_haste: b's lastAttackMs reduced by 250ms (1000 -> 750)
            expect(state.sides.b.lastAttackMs['L-Arm']).toBe(750);
        });

        it('evaluates end conditions and maps results symmetrically for both sides', () => {
            expect(checkEndCondition({ Rumpf: { currentHP: 0 } }, { Rumpf: { currentHP: 0 } }))
                .toEqual({ winner: null, reason: 'draw' });
            expect(checkEndCondition({ Rumpf: { currentHP: 50 }, 'L-Arm': { type: 'Waffe', currentHP: 10 } }, { Rumpf: { currentHP: 50 }, 'L-Arm': { type: 'Waffe', currentHP: 0 } }))
                .toEqual({ winner: 'a', reason: 'tko' });

            expect(mapSimResultForSide({ winner: 'a', reason: 'tko' }, 'a')).toBe('win_tko');
            expect(mapSimResultForSide({ winner: 'a', reason: 'tko' }, 'b')).toBe('loss_tko');
            expect(mapSimResultForSide({ winner: 'b', reason: 'destroyed' }, 'a')).toBe('loss');
            expect(mapSimResultForSide({ winner: null, reason: 'draw' }, 'a')).toBe('draw');
        });

        it('ends in a draw when both robots are destroyed in the same tick', () => {
            const botA = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', slot: 'Arm', stats: { damage: 200, cooldown: 2000, hp: 50 }, currentHP: 50 },
                'Rumpf': { instanceId: 'a-t', type: 'Panzerung', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 1 },
            };
            const botB = {
                'L-Arm': { instanceId: 'b-w', type: 'Waffe', slot: 'Arm', stats: { damage: 10, cooldown: 2000, hp: 50 }, currentHP: 0 },
                'Rumpf': {
                    instanceId: 'b-t',
                    type: 'Panzerung',
                    slot: 'Rumpf',
                    stats: { hp: 100 },
                    special: { effect: 'damage_reflect', value: 0.10 },
                    currentHP: 10,
                },
            };

            const sim = createBattle({ robotA: botA, robotB: botB, seed: 1 });
            sim.sides.a.parts['L-Arm'].currentHP = 0;
            sim.sides.a.parts['Rumpf'].currentHP = 0;
            sim.sides.b.parts['Rumpf'].currentHP = 0;

            const events = step(sim, {});
            expect(sim.ended).toBe(true);
            expect(sim.result).toEqual({ winner: null, reason: 'draw' });
            expect(events).toContainEqual({ type: 'end', winner: null, reason: 'draw' });
            expect(mapSimResultForSide(sim.result, 'a')).toBe('draw');
            expect(mapSimResultForSide(sim.result, 'b')).toBe('draw');
        });
    });

    describe('Energy core integrity and initial_boost clamping', () => {
        it('ignores destroyed energy core for maxEnergy and initial_boost at battle start', () => {
            const brokenCore = clonePart('pwr009', 'a-overdrive');
            brokenCore.currentHP = 0;

            const botA = {
                'L-Arm': clonePart('wpn001', 'a-wpn'),
                'Rumpf': clonePart('arm001', 'a-rumpf'),
                'Energie': brokenCore,
            };
            const botB = makeStandardBot('b');

            const state = createBattle({ robotA: botA, robotB: botB, seed: 7 });
            expect(state.sides.a.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(state.sides.a.currentEnergy).toBe(BASE_ENERGY_MAX);
        });

        it('keeps initial_boost surplus while core is intact, but clamps energy to new maxEnergy when core is destroyed', () => {
            const botA = {
                'L-Arm': clonePart('wpn001', 'a-wpn'),
                'Rumpf': clonePart('arm001', 'a-rumpf'),
                'Energie': clonePart('pwr009', 'a-overdrive'), // maxEnergy 60 -> 80, initial 120
            };
            const botB = {
                'L-Arm': clonePart('wpn011', 'b-heavy'), // high damage weapon
                'Rumpf': clonePart('arm001', 'b-rumpf'),
                'Energie': clonePart('pwr004', 'b-pwr'),
            };

            const state = createBattle({ robotA: botA, robotB: botB, seed: 11 });
            expect(state.sides.a.maxEnergy).toBe(80);
            expect(state.sides.a.currentEnergy).toBe(120);

            // Intact core: boost surplus persists across ticks
            for (let i = 0; i < 10; i++) {
                step(state, {});
            }
            expect(state.sides.a.maxEnergy).toBe(80);
            expect(state.sides.a.currentEnergy).toBe(120);

            // Destroy core via combat hit: leave only Energie and a weapon alive? Keep weapon & rumpf at 0?
            // Set a's Energie HP to 1 and temporarily remove other targets so b's attack hits Energie directly
            state.sides.a.parts['Energie'].currentHP = 1;
            const savedWpnHP = state.sides.a.parts['L-Arm'].currentHP;
            const savedTorsoHP = state.sides.a.parts['Rumpf'].currentHP;
            state.sides.a.parts['L-Arm'].currentHP = 0;
            state.sides.a.parts['Rumpf'].currentHP = 0;

            step(state, { b: [{ type: 'attack', slot: 'L-Arm' }] });

            expect(state.sides.a.parts['Energie'].currentHP).toBe(0);
            expect(state.sides.a.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(state.sides.a.currentEnergy).toBe(BASE_ENERGY_MAX);

            // Also verify passive tick clamping if core HP drops to 0 before step()
            const state2 = createBattle({ robotA: botA, robotB: botB, seed: 12 });
            state2.sides.a.parts['L-Arm'].currentHP = savedWpnHP;
            state2.sides.a.parts['Rumpf'].currentHP = savedTorsoHP;
            expect(state2.sides.a.currentEnergy).toBe(120);
            state2.sides.a.parts['Energie'].currentHP = 0;

            step(state2, {});

            expect(state2.sides.a.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(state2.sides.a.currentEnergy).toBe(BASE_ENERGY_MAX);
        });
    });

    describe('Side flags contract (Crash Early, no silent fallback)', () => {
        it.each(['lastStandUsed', 'setReviveUsed', 'dashUntilMs', 'setBonuses'])(
            'throws in step() when %s is missing from a side state',
            (flagName) => {
                const state = createBattle({
                    robotA: makeStandardBot('a'),
                    robotB: makeStandardBot('b'),
                    seed: 5,
                });
                delete state.sides.b[flagName];

                expect(() => step(state, {})).toThrow(flagName);
            }
        );

        it('throws in getEffectiveCooldown() when setBonuses is missing instead of silently recomputing', () => {
            const attackerSide = {
                parts: { 'L-Arm': clonePart('wpn015', 'a-vamp') },
            };
            const defenderSide = {
                parts: { 'Rumpf': clonePart('arm001', 'b-rumpf') },
            };

            expect(() => getEffectiveCooldown(attackerSide.parts['L-Arm'], attackerSide, defenderSide))
                .toThrow('setBonuses');
        });
    });
});
