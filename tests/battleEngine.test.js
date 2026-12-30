import { describe, it, expect } from 'vitest';
import {
    getRobotPower,
    generateOpponent,
    setupBattleState,
    performDash,
    handleAttack,
    updateCombatTick,
    checkEndCondition,
    calculateBattleRewards,
    getEffectiveCooldown
} from '../js/services/battleEngine.js';


describe('Battle Engine Service', () => {
    const mockPlayerRobot = {
        'L-Arm': { id: 'wpn001', name: 'Bohrer', type: 'Waffe', slot: 'Arm', cost: 50, stats: { damage: 20, cooldown: 2000, hp: 50 }, currentHP: 50 },
        'R-Arm': null,
        'Rumpf': { id: 'arm001', name: 'Panzer', type: 'Panzerung', slot: 'Rumpf', cost: 60, stats: { hp: 200 }, currentHP: 200 },
        'Beine': { id: 'leg001', name: 'Räder', type: 'Antrieb', slot: 'Beine', cost: 30, stats: { hp: 100 }, currentHP: 100 },
        'Energie': { id: 'pwr001', name: 'Batterie', type: 'Energie', slot: 'Energie', cost: 40, stats: { hp: 80, energyGen: 5, maxEnergy: 30 }, currentHP: 80 }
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
        it('generates an opponent with valid parts and power scaled to player', () => {
            const opponent = generateOpponent(mockPlayerRobot);
            expect(opponent).toBeDefined();
            expect(typeof opponent).toBe('object');
            const oppPower = getRobotPower(opponent);
            const playerPower = getRobotPower(mockPlayerRobot);
            // Power should be close to player power (within ~50% margin)
            expect(oppPower).toBeGreaterThan(playerPower * 0.7);
            expect(oppPower).toBeLessThan(playerPower * 1.4);
        });

        it('adapts slot count and budget for beginner bots (1 weapon + 1 torso)', () => {
            const beginnerBot = {
                'L-Arm': { id: 'wpn001', cost: 20, type: 'Waffe', slot: 'Arm', stats: { hp: 30 } },
                'R-Arm': null,
                'Rumpf': { id: 'arm001', cost: 25, type: 'Panzerung', slot: 'Rumpf', stats: { hp: 120 } },
                'Beine': null,
                'Energie': null
            };

            const opponent = generateOpponent(beginnerBot);
            const oppPower = getRobotPower(opponent);

            // Beginner budget is 45 C -> Opponent shouldn't be over 60 C
            expect(oppPower).toBeLessThanOrEqual(60);
            expect(oppPower).toBeGreaterThanOrEqual(30);

            // Opponent should only have 1 weapon and not dual-wield against a beginner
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

    describe('setupBattleState', () => {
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

            const state = setupBattleState(cdrRobot, oppRobot);
            expect(state.active).toBe(true);
            // Cooldown was 2000, with 500ms reduction -> 1500ms
            expect(state.playerBattleParts['L-Arm'].stats.cooldown).toBe(1500);
            expect(state.playerMaxEnergy).toBe(20 + 80);
            expect(state.playerCurrentEnergy).toBe(100);
        });
    });

    describe('handleAttack & Special Effects', () => {
        it('deals damage to a defender part', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 20, hp: 50 }, currentHP: 50 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 }
            };

            // Deterministic RNG (returns 0.5)
            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5);
            expect(result.success).toBe(true);
            // Damage = round(20 * (0.8 + 0.5 * 0.4)) = round(20 * 1.0) = 20
            expect(result.damage).toBe(20);
            expect(defender['Rumpf'].currentHP).toBe(80);
        });

        it('triggers armor_pierce against torso', () => {
            const attacker = {
                'L-Arm': {
                    type: 'Waffe',
                    stats: { damage: 100, hp: 50 },
                    currentHP: 50,
                    special: { effect: 'armor_pierce', value: 1.3 }
                }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 300 }, currentHP: 300 }
            };

            // RNG = 0.5 -> base damage = 100, pierced = 100 * 1.3 = 130
            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5);
            expect(result.damage).toBe(130);
            expect(defender['Rumpf'].currentHP).toBe(170);
        });

        it('triggers damage_reflect back to attacker torso', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 100, hp: 50 }, currentHP: 50 },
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

            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5);
            expect(result.damage).toBe(100);
            // 10% of 100 reflected = 10 damage to attacker torso
            expect(attacker['Rumpf'].currentHP).toBe(190);
        });

        it('triggers lifesteal healing attacker torso', () => {
            const attacker = {
                'L-Arm': {
                    type: 'Waffe',
                    stats: { damage: 100, hp: 50 },
                    currentHP: 50,
                    special: { effect: 'lifesteal', value: 0.15 }
                },
                'Rumpf': { instanceId: 'att-torso', slot: 'Rumpf', stats: { hp: 200 }, currentHP: 100 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 300 }, currentHP: 300 }
            };

            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5);
            expect(result.damage).toBe(100);
            // Heals 15% of 100 = 15 HP
            expect(attacker['Rumpf'].currentHP).toBe(115);
        });

        it('triggers last_stand to survive with 1 HP once', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 200, hp: 50 }, currentHP: 50 }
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
            const defenderFlags = { lastStandUsed: false };

            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5, 0, { defenderFlags });
            expect(result.success).toBe(true);
            expect(defender['Rumpf'].currentHP).toBe(1);
            expect(defenderFlags.lastStandUsed).toBe(true);
        });

        it('triggers dodge_chance and takes 0 damage', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 50, hp: 50 }, currentHP: 50 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
                'Beine': {
                    instanceId: 'def-legs',
                    slot: 'Beine',
                    stats: { hp: 100 },
                    currentHP: 100,
                    special: { effect: 'dodge_chance', value: 0.50 }
                }
            };

            // RNG returns 0.1 (< 0.5 dodge chance)
            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.1);
            expect(result.dodged).toBe(true);
            expect(defender['Rumpf'].currentHP).toBe(100);
        });
    });

    describe('updateCombatTick', () => {
        it('regenerates energy and shield over time', () => {
            const state = {
                playerBattleParts: {
                    'Rumpf': {
                        instanceId: 't1',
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
                },
                opponentBattleParts: {},
                playerMaxEnergy: 60,
                playerCurrentEnergy: 10,
                playerEnergyRegen: 12,
                opponentMaxEnergy: 20,
                opponentCurrentEnergy: 0,
                opponentEnergyRegen: 2
            };

            updateCombatTick(state, 1.0); // 1 second deltaTime
            // Energy: 10 + 12 = 22
            expect(state.playerCurrentEnergy).toBe(22);
            // Shield recharge: 50 + 10 = 60
            expect(state.playerBattleParts['Rumpf'].currentHP).toBe(60);
        });
    });

    describe('checkEndCondition & calculateBattleRewards', () => {
        it('detects loss when all player parts are destroyed', () => {
            const playerParts = {
                'Rumpf': { currentHP: 0 }
            };
            const opponentParts = {
                'Rumpf': { currentHP: 50 },
                'L-Arm': { type: 'Waffe', currentHP: 50 }
            };
            expect(checkEndCondition(playerParts, opponentParts)).toBe('loss');
        });

        it('detects win when all opponent parts are destroyed', () => {
            const playerParts = {
                'Rumpf': { currentHP: 50 },
                'L-Arm': { type: 'Waffe', currentHP: 50 }
            };
            const opponentParts = {
                'Rumpf': { currentHP: 0 }
            };
            expect(checkEndCondition(playerParts, opponentParts)).toBe('win');
        });

        it('detects win_tko when opponent has no active weapons left but still has torso', () => {
            const playerParts = {
                'Rumpf': { currentHP: 50 },
                'L-Arm': { type: 'Waffe', currentHP: 30 }
            };
            const opponentParts = {
                'Rumpf': { currentHP: 150 }, // Torso still alive
                'L-Arm': { type: 'Waffe', currentHP: 0 } // Weapon destroyed
            };
            expect(checkEndCondition(playerParts, opponentParts)).toBe('win_tko');
        });

        it('detects loss_tko when player has no active weapons left', () => {
            const playerParts = {
                'Rumpf': { currentHP: 100 },
                'L-Arm': { type: 'Waffe', currentHP: 0 }
            };
            const opponentParts = {
                'Rumpf': { currentHP: 100 },
                'L-Arm': { type: 'Waffe', currentHP: 40 }
            };
            expect(checkEndCondition(playerParts, opponentParts)).toBe('loss_tko');
        });

        it('detects draw when both bots have no active weapons left', () => {
            const playerParts = {
                'Rumpf': { currentHP: 100 },
                'L-Arm': { type: 'Waffe', currentHP: 0 }
            };
            const opponentParts = {
                'Rumpf': { currentHP: 100 },
                'L-Arm': { type: 'Waffe', currentHP: 0 }
            };
            expect(checkEndCondition(playerParts, opponentParts)).toBe('draw');
        });

        it('calculates win reward with efficiency bonus for win and win_tko', () => {
            const opponent = {
                'Rumpf': { cost: 100 },
                'L-Arm': { cost: 50 }
            }; // total power = 150 -> base = 50 + round(150 * 0.2) = 80
            const rewards = calculateBattleRewards('win_tko', opponent, 200, 200); // 0 HP lost -> 100% efficiency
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
        it('reduces weapon cooldown based on passive leg speed in setupBattleState', () => {
            const botWithFastLegs = {
                'L-Arm': { type: 'Waffe', stats: { cooldown: 2000, damage: 10, hp: 50 }, currentHP: 50 },
                'Beine': { type: 'Antrieb', slot: 'Beine', stats: { speed: 0.20, hp: 100 }, currentHP: 100 }
            };
            const dummyOpp = {};

            const state = setupBattleState(botWithFastLegs, dummyOpp);
            // 2000 * (1 - 0.20) = 1600ms
            expect(state.playerBattleParts['L-Arm'].stats.cooldown).toBe(1600);
        });

        it('triggers passive dodge from leg stats', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 50, hp: 50 }, currentHP: 50 }
            };
            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
                'Beine': {
                    instanceId: 'def-legs',
                    slot: 'Beine',
                    stats: { hp: 100, dodge: 0.25 },
                    currentHP: 100
                }
            };

            // RNG returns 0.1 (< 0.25 dodge chance) -> dodge successful
            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.1);
            expect(result.dodged).toBe(true);
            expect(defender['Rumpf'].currentHP).toBe(100);
        });

        it('performs active dash, consumes energy, and guarantees dodge during dash window', () => {
            const state = {
                playerBattleParts: {
                    'Rumpf': { instanceId: 't1', slot: 'Rumpf', stats: { hp: 100 }, currentHP: 100 },
                    'Beine': { instanceId: 'b1', slot: 'Beine', stats: { hp: 100 }, currentHP: 100 }
                },
                playerCurrentEnergy: 20,
                lastPlayerDash: 0,
                playerDashCooldown: 0
            };

            const now = 10000;
            const dashResult = performDash(state, true, 8, 5000, 1200, now);
            expect(dashResult.success).toBe(true);
            expect(state.playerCurrentEnergy).toBe(12); // 20 - 8 = 12
            expect(state.playerFlags.dashUntil).toBe(11200); // 10000 + 1200

            // Attacker attacks during dash window (at timestamp 10500)
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 50, hp: 50 }, currentHP: 50 }
            };
            const attackResult = handleAttack(
                attacker,
                state.playerBattleParts,
                'L-Arm',
                null,
                null,
                () => 0.99,
                10500,
                { defenderFlags: state.playerFlags }
            );
            expect(attackResult.dodged).toBe(true);
            expect(attackResult.isDashing).toBe(true);
            expect(state.playerBattleParts['Rumpf'].currentHP).toBe(100);
        });

        it('prevents dash when legs are destroyed or energy is insufficient', () => {
            const stateNoEnergy = {
                playerBattleParts: {
                    'Beine': { instanceId: 'b1', slot: 'Beine', stats: { hp: 100 }, currentHP: 100 }
                },
                playerCurrentEnergy: 5,
                lastPlayerDash: 0
            };
            const res1 = performDash(stateNoEnergy, true, 8, 5000, 1200, 1000);
            expect(res1.success).toBe(false);

            const stateDeadLegs = {
                playerBattleParts: {
                    'Beine': { instanceId: 'b1', slot: 'Beine', stats: { hp: 100 }, currentHP: 0 }
                },
                playerCurrentEnergy: 20,
                lastPlayerDash: 0
            };
            const res2 = performDash(stateDeadLegs, true, 8, 5000, 1200, 1000);
            expect(res2.success).toBe(false);
        });
    });

    describe('Set-Boni Mechanics ("Waffen des Blutsaugers")', () => {
        it('initializes set bonuses in setupBattleState', () => {
            const bloodsuckerBot = {
                'L-Arm': { id: 'wpn018', name: 'Vampirzähne', type: 'Waffe', slot: 'Arm', setName: 'Waffen des Blutsaugers', stats: { damage: 50, cooldown: 2000, hp: 100 }, currentHP: 100 },
                'R-Arm': null,
                'Rumpf': { id: 'arm014', name: 'Vampirumhang', type: 'Panzerung', slot: 'Rumpf', setName: 'Waffen des Blutsaugers', stats: { hp: 500 }, currentHP: 500 },
                'Beine': { id: 'leg014', name: 'Fledermausflügel', type: 'Antrieb', slot: 'Beine', setName: 'Waffen des Blutsaugers', stats: { hp: 300 }, currentHP: 300 },
                'Energie': { id: 'pwr013', name: 'Stählerner Blutspender', type: 'Energie', slot: 'Energie', setName: 'Waffen des Blutsaugers', stats: { hp: 200 }, currentHP: 200 }
            };

            const opp = {
                'L-Arm': { id: 'wpn001', stats: { hp: 50 } },
                'Rumpf': { id: 'arm001', stats: { hp: 100 } }
            };

            const state = setupBattleState(bloodsuckerBot, opp);
            expect(state.playerFlags.setBonuses['Waffen des Blutsaugers']).toBe(4);
            expect(state.playerFlags.setReviveUsed).toBe(false);
        });

        it('Durst (2 Teile): applies +10% lifesteal to regular weapons and heals attacker torso', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 100, hp: 100 }, currentHP: 100 },
                'Rumpf': { instanceId: 'att-torso', slot: 'Rumpf', stats: { hp: 500 }, currentHP: 200 },
            };
            const attackerFlags = { setBonuses: { 'Waffen des Blutsaugers': 2 } };

            const defender = {
                'Rumpf': { instanceId: 'def-torso', slot: 'Rumpf', stats: { hp: 500 }, currentHP: 500 }
            };

            // deterministic rng: 0.5 -> damage = 100 * (0.8 + 0.5 * 0.4) = 100
            const result = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5, 0, { attackerFlags });
            expect(result.success).toBe(true);
            expect(result.damage).toBe(100);
            expect(defender['Rumpf'].currentHP).toBe(400);

            // 10% of 100 damage = 10 heal -> Torso goes from 200 to 210
            expect(attacker['Rumpf'].currentHP).toBe(210);
            const healEvent = result.events.find(e => e.type === 'heal');
            expect(healEvent).toBeDefined();
            expect(healEvent.healAmount).toBe(10);
        });

        it('Jagd (3 Teile): reduces cooldown by 20% when defender total HP is below 50%', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { cooldown: 2000, hp: 100 } },
            };
            const attackerFlags = { setBonuses: { 'Waffen des Blutsaugers': 3 } };

            // Full HP defender (100%) -> normal cooldown 2000ms
            const healthyDefender = {
                'Rumpf': { slot: 'Rumpf', stats: { hp: 200 }, currentHP: 200 },
                'L-Arm': { slot: 'Arm', stats: { hp: 100 }, currentHP: 100 }
            };
            expect(getEffectiveCooldown(attacker['L-Arm'], attacker, healthyDefender, attackerFlags)).toBe(2000);

            // Weakened defender (40% HP: 120/300) -> 20% faster cooldown: 2000 * 0.8 = 1600ms
            const weakenedDefender = {
                'Rumpf': { slot: 'Rumpf', stats: { hp: 200 }, currentHP: 70 },
                'L-Arm': { slot: 'Arm', stats: { hp: 100 }, currentHP: 50 }
            };
            expect(getEffectiveCooldown(attacker['L-Arm'], attacker, weakenedDefender, attackerFlags)).toBe(1600);
        });

        it('Unsterblichkeit (4 Teile): intercepts fatal damage to torso and revives to 30% HP once per battle', () => {
            const attacker = {
                'L-Arm': { type: 'Waffe', stats: { damage: 200, hp: 100 }, currentHP: 100 }
            };

            const defender = {
                'Rumpf': { instanceId: 'vamp-torso', slot: 'Rumpf', stats: { hp: 300 }, currentHP: 50 },
            };
            const defenderFlags = {
                setBonuses: { 'Waffen des Blutsaugers': 4 },
                setReviveUsed: false
            };

            // Attack deals 200 damage to 50 HP torso -> lethal damage!
            const result1 = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5, 0, { defenderFlags });
            expect(result1.success).toBe(true);
            // Revives to 30% of 300 max HP = 90 HP
            expect(defender['Rumpf'].currentHP).toBe(90);
            expect(defenderFlags.setReviveUsed).toBe(true);
            const reviveEvent = result1.events.find(e => e.type === 'revive');
            expect(reviveEvent).toBeDefined();
            expect(reviveEvent.healAmount).toBe(90);

            // Subsequent fatal attack -> cannot revive second time, torso is destroyed
            const result2 = handleAttack(attacker, defender, 'L-Arm', null, null, () => 0.5, 0, { defenderFlags });
            expect(result2.success).toBe(true);
            expect(defender['Rumpf'].currentHP).toBe(0);
        });
    });
});

