import { describe, it, expect } from 'vitest';
import {
    getRobotPower,
    generateOpponent,
    calculateBattleRewards,
} from '../js/services/battleEngine.js';
import {
    TICK_MS,
    DASH_ENERGY_COST,
    DASH_DURATION_MS,
    createBattle,
    step,
    checkEndCondition,
    mapSimResultForSide,
    getEffectiveCooldown,
} from '../js/services/battleSim.js';

describe('Battle Engine & Simulation Service', () => {
    const mockPlayerRobot = {
        'L-Arm': { id: 'test-wpn001', name: 'Bohrer', type: 'Waffe', slot: 'Arm', cost: 50, stats: { damage: 20, cooldown: 2000, hp: 50 }, currentHP: 50 },
        'R-Arm': null,
        'Rumpf': { id: 'test-arm001', name: 'Panzer', type: 'Panzerung', slot: 'Rumpf', cost: 60, stats: { hp: 200 }, currentHP: 200 },
        'Beine': { id: 'test-leg001', name: 'Räder', type: 'Antrieb', slot: 'Beine', cost: 30, stats: { hp: 100 }, currentHP: 100 },
        'Energie': { id: 'test-pwr001', name: 'Batterie', type: 'Energie', slot: 'Energie', cost: 40, stats: { hp: 80, energyGen: 5, maxEnergy: 30 }, currentHP: 80 }
    };

    describe('getRobotPower', () => {
        it('calculates total cost of all equipped robot parts', () => {
            const power = getRobotPower(mockPlayerRobot);
            expect(power).toBe(50 + 60 + 30 + 40); // 180
        });

        it('returns 0 for empty robot', () => {
            expect(getRobotPower({})).toBe(0);
            expect(getRobotPower(null)).toBe(0);
        });
    });

    describe('generateOpponent', () => {
        const playerPower = getRobotPower(mockPlayerRobot);
        const expectPowerInBounds = (opponent, basePower = playerPower) => {
            const oppPower = getRobotPower(opponent);
            expect(oppPower).toBeGreaterThanOrEqual(Math.floor(basePower * 0.85));
            expect(oppPower).toBeLessThanOrEqual(Math.ceil(basePower * 1.15));
        };

        it.each([0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 0.999])('generates an opponent with valid parts and power scaled to player (rng %s)', (value) => {
            const opponent = generateOpponent(mockPlayerRobot, undefined, () => value);
            expect(opponent['L-Arm']).not.toBeNull();
            expect(opponent['Rumpf']).not.toBeNull();
            expectPowerInBounds(opponent);
        });

        // Issue #13: generateOpponent hält 85 bis 115 % ein, auch auf ungünstigen Pick-Pfaden.
        it('keeps opponent power within 85-115% bounds on a low-budget pick path', () => {
            const rolls = [0, 0.99, 0.99, 0.99, 0];
            expectPowerInBounds(generateOpponent(mockPlayerRobot, undefined, () => rolls.shift() ?? 0));
        });

        it('keeps opponent power within 85-115% bounds across 100 deterministic seeds', () => {
            for (let seed = 1; seed <= 100; seed++) {
                let s = seed >>> 0;
                const rng = () => {
                    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
                    return s / 4294967296;
                };
                const opponent = generateOpponent(mockPlayerRobot, undefined, rng);
                expectPowerInBounds(opponent);
            }
        });

        it('adapts slot count and budget for beginner bots (1 weapon + 1 torso)', () => {
            const beginnerBot = {
                'L-Arm': { id: 'test-wpn001', cost: 20, type: 'Waffe', slot: 'Arm', stats: { hp: 30 } },
                'R-Arm': null,
                'Rumpf': { id: 'test-arm001', cost: 25, type: 'Panzerung', slot: 'Rumpf', stats: { hp: 120 } },
                'Beine': null,
                'Energie': null
            };

            const opponent = generateOpponent(beginnerBot);
            const oppPower = getRobotPower(opponent);

            expect(oppPower).toBeLessThanOrEqual(60);
            expect(oppPower).toBeGreaterThanOrEqual(30);

            const weaponCount = (opponent['L-Arm'] ? 1 : 0) + (opponent['R-Arm'] ? 1 : 0);
            expect(weaponCount).toBe(1);
        });

        it('gives opponent dual weapons when player dual-wields with sufficient budget', () => {
            const dualWieldBot = {
                'L-Arm': { id: 'wpn005', cost: 70, type: 'Waffe', slot: 'Arm', stats: { hp: 50 }, rarity: 'selten' },
                'R-Arm': { id: 'wpn006', cost: 80, type: 'Waffe', slot: 'Arm', stats: { hp: 60 }, rarity: 'selten' },
                'Rumpf': { id: 'arm004', cost: 60, type: 'Panzerung', slot: 'Rumpf', stats: { hp: 200 }, rarity: 'selten' },
                'Beine': { id: 'leg004', cost: 50, type: 'Antrieb', slot: 'Beine', stats: { hp: 150 }, rarity: 'selten' },
                'Energie': { id: 'pwr004', cost: 80, type: 'Energie', slot: 'Energie', stats: { hp: 120 }, rarity: 'selten' }
            };

            const opponent = generateOpponent(dualWieldBot);
            expect(opponent['L-Arm']).not.toBeNull();
            expect(opponent['R-Arm']).not.toBeNull();
        });
    });

    describe('createBattle (migrated from setupBattleState)', () => {
        it('initializes battle state, energies, and applies cooldown reductions', () => {
            const cdrRobot = {
                ...mockPlayerRobot,
                'Energie': {
                    id: 'pwr011',
                    name: 'Singularitäts-Reaktor',
                    type: 'Energie',
                    slot: 'Energie',
                    stats: { hp: 250, energyGen: 20, maxEnergy: 80 },
                    special: { effect: 'cooldown_reduction', value: 500 },
                    currentHP: 250
                }
            };

            const oppRobot = {
                'L-Arm': { id: 'wpn002', name: 'Kugel', type: 'Waffe', slot: 'Arm', stats: { damage: 15, cooldown: 3000, hp: 50 }, currentHP: 50 },
                'R-Arm': null,
                'Rumpf': { id: 'arm001', name: 'Panzer', type: 'Panzerung', slot: 'Rumpf', stats: { hp: 150 }, currentHP: 150 },
                'Beine': null,
                'Energie': null
            };

            const state = createBattle({ robotA: cdrRobot, robotB: oppRobot, seed: 1 });
            expect(state.ended).toBe(false);
            // Cooldown was 2000, with 500ms reduction -> 1500ms
            expect(state.sides.a.parts['L-Arm'].stats.cooldown).toBe(1500);
            expect(state.sides.a.maxEnergy).toBe(20 + 80);
            expect(state.sides.a.currentEnergy).toBe(100);
        });
    });

    describe('Attack & Special Effects (migrated from handleAttack)', () => {
        it('deals damage to a defender part', () => {
            const attacker = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 20, cooldown: 2000, hp: 50 }, currentHP: 50 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const dmgEvt = events.find(e => e.type === 'damage');
            expect(dmgEvt).toBeDefined();
            expect(dmgEvt.damage).toBe(20);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(80);
        });

        it('triggers armor_pierce against torso', () => {
            const attacker = {
                'L-Arm': {
                    instanceId: 'a-w',
                    type: 'Waffe',
                    stats: { damage: 100, cooldown: 2000, hp: 50 },
                    currentHP: 50,
                    special: { effect: 'armor_pierce', value: 1.3 }
                }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 300 }, currentHP: 300 }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const dmgEvt = events.find(e => e.type === 'damage');
            expect(dmgEvt.damage).toBe(127);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(173);
        });

        it('triggers damage_reflect back to attacker torso', () => {
            const attacker = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 100, cooldown: 2000, hp: 50 }, currentHP: 50 },
                'Rumpf': { instanceId: 'att-torso', slot: 'Rumpf', stats: { hp: 200 }, currentHP: 200 }
            };
            const defender = {
                'Rumpf': {
                    instanceId: 'def-torso',
                    slot: 'Rumpf',
                    stats: { hp: 300 },
                    currentHP: 300,
                    special: { effect: 'damage_reflect', value: 0.10 }
                }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const dmgEvt = events.find(e => e.type === 'damage');
            const reflectEvt = events.find(e => e.type === 'reflect');
            expect(dmgEvt.damage).toBe(98);
            expect(reflectEvt).toBeDefined();
            expect(reflectEvt.damage).toBe(10);
            expect(state.sides.a.parts['Rumpf'].currentHP).toBe(190);
        });

        it('triggers lifesteal healing attacker torso', () => {
            const attacker = {
                'L-Arm': {
                    instanceId: 'a-w',
                    type: 'Waffe',
                    stats: { damage: 100, cooldown: 2000, hp: 50 },
                    currentHP: 50,
                    special: { effect: 'lifesteal', value: 0.15 }
                },
                'Rumpf': { instanceId: 'att-torso', slot: 'Rumpf', stats: { hp: 200 }, currentHP: 100 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 300 }, currentHP: 300 }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const dmgEvt = events.find(e => e.type === 'damage');
            const healEvt = events.find(e => e.type === 'heal');
            expect(dmgEvt.damage).toBe(98);
            expect(healEvt.healAmount).toBe(15);
            expect(state.sides.a.parts['Rumpf'].currentHP).toBe(115);
        });

        it('triggers last_stand to survive with 1 HP once', () => {
            const attacker = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 200, cooldown: 2000, hp: 50 }, currentHP: 50 }
            };
            const defender = {
                'Rumpf': {
                    instanceId: 'def-torso',
                    slot: 'Rumpf',
                    stats: { hp: 50 },
                    currentHP: 50,
                    special: { effect: 'last_stand' }
                }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(events.some(e => e.type === 'last_stand')).toBe(true);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(1);
            expect(state.sides.b.lastStandUsed).toBe(true);
        });

        it('triggers dodge_chance and takes 0 damage', () => {
            const attacker = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 50, cooldown: 2000, hp: 50 }, currentHP: 50 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
                'Beine': {
                    instanceId: 'def-legs',
                    slot: 'Beine',
                    stats: { hp: 100 },
                    currentHP: 100,
                    special: { effect: 'dodge_chance', value: 1.0 }
                }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 1 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(events.some(e => e.type === 'dodge')).toBe(true);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(100);
        });
    });

    describe('Passive Tick Effects (migrated from updateCombatTick)', () => {
        it('regenerates energy and shield over time', () => {
            const robotA = {
                'L-Arm': { instanceId: 'w1', type: 'Waffe', stats: { hp: 50, damage: 10, cooldown: 2000 }, currentHP: 50 },
                'Rumpf': {
                    instanceId: 't1',
                    slot: 'Rumpf',
                    stats: { hp: 100 },
                    currentHP: 50,
                    special: { effect: 'shield_recharge', value: 10 }
                },
                'Energie': {
                    instanceId: 'e1',
                    slot: 'Energie',
                    stats: { hp: 50, energyGen: 10, maxEnergy: 40 },
                    currentHP: 50
                }
            };
            const robotB = {
                'L-Arm': { instanceId: 'w2', type: 'Waffe', stats: { hp: 50, damage: 10, cooldown: 2000 }, currentHP: 50 },
                'Rumpf': { instanceId: 't2', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
            };

            const state = createBattle({ robotA, robotB, seed: 1 });
            state.sides.a.currentEnergy = 10;

            // 1.0 second = 20 ticks of 50ms
            for (let i = 0; i < 1000 / TICK_MS; i++) {
                step(state, {});
            }

            // Energy: 10 + 12 = 22
            expect(state.sides.a.currentEnergy).toBeCloseTo(22, 5);
            // Shield recharge: 50 + 10 = 60
            expect(state.sides.a.parts['Rumpf'].currentHP).toBeCloseTo(60, 5);
        });
    });

    describe('checkEndCondition & calculateBattleRewards', () => {
        it('detects loss when all player parts are destroyed', () => {
            const partsA = { 'Rumpf': { currentHP: 0 } };
            const partsB = { 'Rumpf': { currentHP: 50 }, 'L-Arm': { type: 'Waffe', currentHP: 50 } };
            expect(mapSimResultForSide(checkEndCondition(partsA, partsB), 'a')).toBe('loss');
        });

        it('detects win when all opponent parts are destroyed', () => {
            const partsA = { 'Rumpf': { currentHP: 50 }, 'L-Arm': { type: 'Waffe', currentHP: 50 } };
            const partsB = { 'Rumpf': { currentHP: 0 } };
            expect(mapSimResultForSide(checkEndCondition(partsA, partsB), 'a')).toBe('win');
        });

        it('detects win_tko when opponent has no active weapons left but still has torso', () => {
            const partsA = { 'Rumpf': { currentHP: 50 }, 'L-Arm': { type: 'Waffe', currentHP: 30 } };
            const partsB = { 'Rumpf': { currentHP: 150 }, 'L-Arm': { type: 'Waffe', currentHP: 0 } };
            expect(mapSimResultForSide(checkEndCondition(partsA, partsB), 'a')).toBe('win_tko');
        });

        it('detects loss_tko when player has no active weapons left', () => {
            const partsA = { 'Rumpf': { currentHP: 100 }, 'L-Arm': { type: 'Waffe', currentHP: 0 } };
            const partsB = { 'Rumpf': { currentHP: 100 }, 'L-Arm': { type: 'Waffe', currentHP: 40 } };
            expect(mapSimResultForSide(checkEndCondition(partsA, partsB), 'a')).toBe('loss_tko');
        });

        it('detects draw when both bots have no active weapons left', () => {
            const partsA = { 'Rumpf': { currentHP: 100 }, 'L-Arm': { type: 'Waffe', currentHP: 0 } };
            const partsB = { 'Rumpf': { currentHP: 100 }, 'L-Arm': { type: 'Waffe', currentHP: 0 } };
            expect(mapSimResultForSide(checkEndCondition(partsA, partsB), 'a')).toBe('draw');
        });

        it('calculates win reward with efficiency bonus for win and win_tko', () => {
            const opponent = {
                'Rumpf': { cost: 100 },
                'L-Arm': { cost: 50 }
            };
            const rewards = calculateBattleRewards('win_tko', opponent, 200, 200);
            expect(rewards.baseReward).toBe(80);
            expect(rewards.bonusReward).toBe(80);
            expect(rewards.totalReward).toBe(160);
        });

        it('calculates loss reward', () => {
            const rewards = calculateBattleRewards('loss', null, 200, 0);
            expect(rewards.baseReward).toBe(10);
            expect(rewards.bonusReward).toBe(0);
            expect(rewards.totalReward).toBe(10);
        });

        it('calculates draw reward', () => {
            const rewards = calculateBattleRewards('draw', null, 200, 100);
            expect(rewards.baseReward).toBe(25);
            expect(rewards.bonusReward).toBe(0);
            expect(rewards.totalReward).toBe(25);
        });
    });

    describe('Antrieb (Beine) Mechanics: Passive Speed, Dodge & Active Dash', () => {
        it('reduces weapon cooldown based on passive leg speed in createBattle', () => {
            const botWithFastLegs = {
                'L-Arm': { type: 'Waffe', stats: { cooldown: 2000, damage: 10, hp: 50 }, currentHP: 50 },
                'Beine': { type: 'Antrieb', slot: 'Beine', stats: { speed: 0.20, hp: 100 }, currentHP: 100 }
            };

            const state = createBattle({ robotA: botWithFastLegs, robotB: {}, seed: 1 });
            // 2000 * (1 - 0.20) = 1600ms
            expect(state.sides.a.parts['L-Arm'].stats.cooldown).toBe(1600);
        });

        it('triggers passive dodge from leg stats', () => {
            const attacker = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 50, cooldown: 2000, hp: 50 }, currentHP: 50 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
                'Beine': {
                    instanceId: 'def-legs',
                    slot: 'Beine',
                    stats: { hp: 100, dodge: 1.0 },
                    currentHP: 100
                }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 1 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(events.some(e => e.type === 'dodge')).toBe(true);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(100);
        });

        it('performs active dash, consumes energy, and guarantees dodge during dash window', () => {
            const robotA = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 10, cooldown: 2000, hp: 50 }, currentHP: 50 },
                'Rumpf': { instanceId: 't1', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
                'Beine': { instanceId: 'b1', slot: 'Beine', stats: { hp: 100 }, currentHP: 100 }
            };
            const robotB = {
                'L-Arm': { instanceId: 'b-w', type: 'Waffe', stats: { damage: 50, cooldown: 2000, hp: 50 }, currentHP: 50 },
                'Rumpf': { instanceId: 't2', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
            };

            const state = createBattle({ robotA, robotB, seed: 1 });
            const dashEvents = step(state, { a: [{ type: 'dash' }] });
            expect(dashEvents.some(e => e.type === 'dash')).toBe(true);
            expect(state.sides.a.currentEnergy).toBe(20 - DASH_ENERGY_COST);
            expect(state.sides.a.dashUntilMs).toBe(TICK_MS + DASH_DURATION_MS);

            // Attacker attacks during dash window (next tick)
            const attackEvents = step(state, { b: [{ type: 'attack', slot: 'L-Arm' }] });
            const dodgeEvt = attackEvents.find(e => e.type === 'dodge');
            expect(dodgeEvt).toBeDefined();
            expect(dodgeEvt.isDashing).toBe(true);
            expect(state.sides.a.parts['Rumpf'].currentHP).toBe(100);
        });

        it('prevents dash when legs are destroyed or energy is insufficient', () => {
            const bot = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 10, cooldown: 2000, hp: 50 }, currentHP: 50 },
                'Beine': { instanceId: 'b1', slot: 'Beine', stats: { hp: 100 }, currentHP: 100 }
            };
            const opp = {
                'L-Arm': { instanceId: 'b-w', type: 'Waffe', stats: { damage: 10, cooldown: 2000, hp: 50 }, currentHP: 50 },
            };

            const stateNoEnergy = createBattle({ robotA: bot, robotB: opp, seed: 1 });
            stateNoEnergy.sides.a.currentEnergy = 5;
            const res1 = step(stateNoEnergy, { a: [{ type: 'dash' }] });
            expect(res1.some(e => e.type === 'dash')).toBe(false);

            const stateDeadLegs = createBattle({ robotA: bot, robotB: opp, seed: 1 });
            stateDeadLegs.sides.a.parts['Beine'].currentHP = 0;
            const res2 = step(stateDeadLegs, { a: [{ type: 'dash' }] });
            expect(res2.some(e => e.type === 'dash')).toBe(false);
        });
    });

    describe('Set-Boni Mechanics ("Waffen des Blutsaugers")', () => {
        it('initializes set bonuses in createBattle', () => {
            const bloodsuckerBot = {
                'L-Arm': { id: 'wpn018', name: 'Vampirzähne', type: 'Waffe', slot: 'Arm', setName: 'Waffen des Blutsaugers', stats: { damage: 50, cooldown: 2000, hp: 100 }, currentHP: 100 },
                'R-Arm': null,
                'Rumpf': { id: 'arm014', name: 'Vampirumhang', type: 'Panzerung', slot: 'Rumpf', setName: 'Waffen des Blutsaugers', stats: { hp: 500 }, currentHP: 500 },
                'Beine': { id: 'leg014', name: 'Fledermausflügel', type: 'Antrieb', slot: 'Beine', setName: 'Waffen des Blutsaugers', stats: { hp: 300 }, currentHP: 300 },
                'Energie': { id: 'pwr013', name: 'Stählerner Blutspender', type: 'Energie', slot: 'Energie', setName: 'Waffen des Blutsaugers', stats: { hp: 200 }, currentHP: 200 }
            };

            const opp = {
                'L-Arm': { id: 'wpn001', type: 'Waffe', stats: { hp: 50 }, currentHP: 50 },
                'Rumpf': { id: 'arm001', stats: { hp: 100 }, currentHP: 100 }
            };

            const state = createBattle({ robotA: bloodsuckerBot, robotB: opp, seed: 1 });
            expect(state.sides.a.setBonuses['Waffen des Blutsaugers']).toBe(4);
            expect(state.sides.a.setReviveUsed).toBe(false);
        });

        it('Durst (2 Teile): applies +10% lifesteal to regular weapons and heals attacker torso', () => {
            const attacker = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', setName: 'Waffen des Blutsaugers', stats: { damage: 100, cooldown: 2000, hp: 100 }, currentHP: 100 },
                'Rumpf': { instanceId: 'att-torso', slot: 'Rumpf', setName: 'Waffen des Blutsaugers', stats: { hp: 500 }, currentHP: 200 },
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 500 }, currentHP: 500 }
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
            const events = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const dmgEvt = events.find(e => e.type === 'damage');
            const healEvt = events.find(e => e.type === 'heal');
            expect(dmgEvt.damage).toBe(98);
            expect(healEvt).toBeDefined();
            expect(healEvt.healAmount).toBe(10);
            expect(state.sides.a.parts['Rumpf'].currentHP).toBe(210);
        });

        it('Jagd (3 Teile): reduces cooldown by 20% when defender total HP is below 50%', () => {
            const attackerSide = {
                parts: { 'L-Arm': { type: 'Waffe', stats: { cooldown: 2000, hp: 100 } } },
                setBonuses: { 'Waffen des Blutsaugers': 3 },
            };

            const healthyDefender = {
                parts: {
                    'Rumpf': { slot: 'Rumpf', stats: { hp: 200 }, currentHP: 200 },
                    'L-Arm': { slot: 'Arm', stats: { hp: 100 }, currentHP: 100 },
                }
            };
            expect(getEffectiveCooldown(attackerSide.parts['L-Arm'], attackerSide, healthyDefender)).toBe(2000);

            const weakenedDefender = {
                parts: {
                    'Rumpf': { slot: 'Rumpf', stats: { hp: 200 }, currentHP: 70 },
                    'L-Arm': { slot: 'Arm', stats: { hp: 100 }, currentHP: 50 },
                }
            };
            expect(getEffectiveCooldown(attackerSide.parts['L-Arm'], attackerSide, weakenedDefender)).toBe(1600);
        });

        it('Unsterblichkeit (4 Teile): intercepts fatal damage to torso and revives to 30% HP once per battle', () => {
            const attacker = {
                'L-Arm': { instanceId: 'a-w', type: 'Waffe', stats: { damage: 200, cooldown: 500, hp: 100 }, currentHP: 100 }
            };
            const defender = {
                'L-Arm': { instanceId: 'd-w', type: 'Waffe', setName: 'Waffen des Blutsaugers', stats: { damage: 10, cooldown: 2000, hp: 100 }, currentHP: 0 },
                'Rumpf': { instanceId: 'vamp-torso', slot: 'Rumpf', setName: 'Waffen des Blutsaugers', stats: { hp: 300 }, currentHP: 50 },
                'Beine': { instanceId: 'd-b', slot: 'Beine', setName: 'Waffen des Blutsaugers', stats: { hp: 100 }, currentHP: 0 },
                'Energie': { instanceId: 'd-e', slot: 'Energie', setName: 'Waffen des Blutsaugers', stats: { hp: 100 }, currentHP: 0 },
            };

            const state = createBattle({ robotA: attacker, robotB: defender, seed: 42 });
            // Temporarily give defender an alive weapon? No: checkEndCondition would end with TKO after tick 1 if no weapon.
            // Keep defender weapon alive only after first attack? Better: set defender weapon HP = 0 after revive check, or just check revive event on tick 1!
            const events1 = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            const reviveEvent = events1.find(e => e.type === 'revive');
            expect(reviveEvent).toBeDefined();
            expect(reviveEvent.healAmount).toBe(90);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(90);
            expect(state.sides.b.setReviveUsed).toBe(true);

            // Second fatal attack when not ended -> cannot revive a second time
            state.ended = false;
            state.result = null;
            state.sides.a.lastAttackMs['L-Arm'] = null;
            const events2 = step(state, { a: [{ type: 'attack', slot: 'L-Arm' }] });
            expect(events2.some(e => e.type === 'revive')).toBe(false);
            expect(state.sides.b.parts['Rumpf'].currentHP).toBe(0);
        });
    });
});
