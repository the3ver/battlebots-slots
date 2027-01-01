import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { BASE_ENERGY_MAX, BASE_ENERGY_REGEN } from '../js/config/constants.js';
import { TICK_MS, createBattle, step } from '../js/services/battleSim.js';
import { renderArena } from '../js/ui/renderArena.js';
import { gameState } from '../js/state/gameState.js';

function clonePart(id, instanceId = `inst-${id}`) {
    const part = ALL_PARTS.find(p => p.id === id);
    if (!part) throw new Error(`Unknown part id: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(part)),
        instanceId,
        currentHP: part.stats?.hp ?? 50
    };
}

function createFakeElement() {
    return {
        innerHTML: '',
        innerText: '',
        style: {},
        disabled: false,
        classList: {
            add: () => {},
            remove: () => {},
            toggle: () => {},
        },
        querySelector: () => null,
        appendChild: () => {},
        addEventListener: () => {},
    };
}

describe('Arena Bugs Regression Suite (Issue #4 Task 1, migrated to battleSim)', () => {
    let elements;
    let mainModule;

    beforeEach(async () => {
        elements = {
            'player-robot-parts': createFakeElement(),
            'opponent-robot-parts': createFakeElement(),
            'player-arena-sets': createFakeElement(),
            'opponent-arena-sets': createFakeElement(),
            'player-energy-bar': createFakeElement(),
            'opponent-energy-bar': createFakeElement(),
        };

        globalThis.document = {
            readyState: 'loading',
            getElementById: (id) => elements[id] || null,
            addEventListener: () => {},
            createElement: () => createFakeElement(),
        };
        globalThis.requestAnimationFrame = vi.fn();

        if (!mainModule) {
            mainModule = await import('../js/main.js');
        }
        gameState.reset();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe('Bug 1: Flags and setBonuses separated from slot parts', () => {
        it('keeps only the 5 robot slots in sim.sides.a/b.parts and renders only 5 slot cards', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-larm'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': clonePart('leg001', 'p-beine'),
                'Energie': clonePart('pwr001', 'p-energie'),
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn002', 'o-larm'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': null,
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            const expectedSlots = ['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie'];

            expect(Object.keys(sim.sides.a.parts)).toEqual(expectedSlots);
            expect(Object.keys(sim.sides.b.parts)).toEqual(expectedSlots);

            renderArena({ sim }, playerRobot, opponentRobot);
            const playerCards = (elements['player-robot-parts'].innerHTML.match(/class="card /g) || []).length;
            const opponentCards = (elements['opponent-robot-parts'].innerHTML.match(/class="card /g) || []).length;

            expect(playerCards).toBe(5);
            expect(opponentCards).toBe(5);
            expect(elements['player-robot-parts'].innerHTML).not.toContain('lastStandUsed');
            expect(elements['player-robot-parts'].innerHTML).not.toContain('setBonuses');
        });
    });

    describe('Bug 2: energy_drain (wpn013) for side a and side b', () => {
        it('drains side b energy and restores side a energy through step()', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn013', 'p-disruptor'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr004', 'p-pwr'), // maxEnergy = 20 + 50 = 70
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr004', 'o-pwr'), // maxEnergy = 70
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            sim.sides.a.currentEnergy = 50; // +0.6 regen -> 50.6, pays 20 -> 30.6, drains +25 -> 55.6
            sim.sides.b.currentEnergy = 40; // +0.6 regen -> 40.6, loses 25 -> 15.6

            step(sim, { a: [{ type: 'attack', slot: 'L-Arm' }] });

            expect(sim.sides.a.currentEnergy).toBeCloseTo(55.6, 5);
            expect(sim.sides.b.currentEnergy).toBeCloseTo(15.6, 5);
        });

        it('drains side a energy (down to 0) and restores side b energy (up to max) through step()', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr004', 'p-pwr'), // maxEnergy = 70
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn013', 'o-disruptor'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr004', 'o-pwr'), // maxEnergy = 70
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            sim.sides.b.currentEnergy = 65; // +0.6 -> 65.6, pays 20 -> 45.6, drains +25 -> capped at 70
            sim.sides.a.currentEnergy = 10; // +0.6 -> 10.6, loses 25 -> clamped to 0

            step(sim, { b: [{ type: 'attack', slot: 'L-Arm' }] });

            expect(sim.sides.b.currentEnergy).toBe(70);
            expect(sim.sides.a.currentEnergy).toBe(0);
        });
    });

    describe('Bug 3: cooldown_haste (leg013) for side a and side b', () => {
        it('reduces side a running weapon cooldowns by 250ms when side a with Chrono-Antrieb is hit', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm009', 'p-rumpf'),
                'Beine': clonePart('leg013', 'p-chrono'),
                'Energie': null,
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': null,
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            sim.sides.a.parts['Beine'].stats.dodge = 0; // ensure hit lands deterministically
            sim.sides.a.lastAttackMs['L-Arm'] = 10000;

            step(sim, { b: [{ type: 'attack', slot: 'L-Arm' }] });

            expect(sim.sides.a.lastAttackMs['L-Arm']).toBe(9750);
        });

        it('reduces side b running weapon cooldowns by 250ms when side b with Chrono-Antrieb is hit', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': null,
                'Energie': null,
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm009', 'o-rumpf'),
                'Beine': clonePart('leg013', 'o-chrono'),
                'Energie': null,
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            sim.sides.b.parts['Beine'].stats.dodge = 0; // ensure hit lands deterministically
            sim.sides.b.lastAttackMs['L-Arm'] = 10000;

            step(sim, { a: [{ type: 'attack', slot: 'L-Arm' }] });

            expect(sim.sides.b.lastAttackMs['L-Arm']).toBe(9750);
        });
    });

    describe('Bug 4: initial_boost (pwr009) surplus persists across ticks and energy_drain', () => {
        it('preserves initial_boost surplus during step() and regenerates only up to maxEnergy once below max', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr009', 'p-overdrive'), // maxEnergy = 20 + 60 = 80, initial = 120
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': null,
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            expect(sim.sides.a.maxEnergy).toBe(80);
            expect(sim.sides.a.currentEnergy).toBe(120);

            for (let i = 0; i < 10; i++) step(sim, {});
            expect(sim.sides.a.currentEnergy).toBe(120);

            // Spend below maxEnergy and verify regen caps at maxEnergy
            sim.sides.a.currentEnergy = 75;
            for (let i = 0; i < 1000 / TICK_MS; i++) step(sim, {}); // regen = 12 -> capped at 80
            expect(sim.sides.a.currentEnergy).toBe(80);
        });

        it('does not cap existing attacker energy surplus when energy_drain triggers', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn013', 'p-disruptor'), // cost 20, drain 25
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr009', 'p-overdrive'), // maxEnergy = 80, start = 120
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr004', 'o-pwr'),
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            // 120 - 20 cost = 100 (still above maxEnergy 80); energy_drain must not clamp 100 down to 80
            step(sim, { a: [{ type: 'attack', slot: 'L-Arm' }] });

            expect(sim.sides.a.currentEnergy).toBe(100);
            expect(sim.sides.b.currentEnergy).toBe(45);
        });

        it('ignores destroyed energy core maxEnergy and initial_boost at battle start for both sides', () => {
            const destroyedPlayerCore = clonePart('pwr009', 'p-overdrive-dead');
            destroyedPlayerCore.currentHP = 0;
            const destroyedOpponentCore = clonePart('pwr009', 'o-overdrive-dead');
            destroyedOpponentCore.currentHP = 0;

            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': null,
                'Energie': destroyedPlayerCore,
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': destroyedOpponentCore,
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            expect(sim.sides.a.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.a.currentEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.b.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.b.currentEnergy).toBe(BASE_ENERGY_MAX);

            for (let i = 0; i < 500 / TICK_MS; i++) step(sim, {});
            expect(sim.sides.a.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.a.currentEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.b.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.b.currentEnergy).toBe(BASE_ENERGY_MAX);
        });

        it('clamps currentEnergy down to new maxEnergy when energy core is destroyed during combat for both sides', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'p-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr009', 'p-overdrive'), // max 80, start 120
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': clonePart('pwr009', 'o-overdrive'), // max 80, start 120
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            sim.sides.a.currentEnergy = 95;
            sim.sides.b.currentEnergy = 95;

            // Core still intact -> surplus stays
            for (let i = 0; i < 500 / TICK_MS; i++) step(sim, {});
            expect(sim.sides.a.currentEnergy).toBe(95);
            expect(sim.sides.b.currentEnergy).toBe(95);

            // Both cores destroyed in combat -> energy drops to BASE_ENERGY_MAX (20)
            sim.sides.a.parts['Energie'].currentHP = 0;
            sim.sides.b.parts['Energie'].currentHP = 0;
            for (let i = 0; i < 500 / TICK_MS; i++) step(sim, {});

            expect(sim.sides.a.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.a.currentEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.b.maxEnergy).toBe(BASE_ENERGY_MAX);
            expect(sim.sides.b.currentEnergy).toBe(BASE_ENERGY_MAX);
        });
    });

    describe('Bug 5: energyGen on torso (arm010) and legs (leg009)', () => {
        it('counts energyGen from all intact parts and excludes destroyed parts', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm010', 'p-arm010'), // energyGen: 5
                'Beine': clonePart('leg009', 'p-leg009'), // energyGen: 3
                'Energie': clonePart('pwr001', 'p-pwr001'), // energyGen: 4, maxEnergy: 30
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm001', 'o-rumpf'),
                'Beine': null,
                'Energie': null,
            };

            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            expect(sim.sides.a.energyRegen).toBe(BASE_ENERGY_REGEN + 5 + 3 + 4);

            sim.sides.a.currentEnergy = 0;
            for (let i = 0; i < 1000 / TICK_MS; i++) step(sim, {});
            expect(sim.sides.a.energyRegen).toBe(BASE_ENERGY_REGEN + 5 + 3 + 4);
            expect(sim.sides.a.currentEnergy).toBeCloseTo(BASE_ENERGY_REGEN + 5 + 3 + 4, 5);

            // Destroy legs (leg009) -> loses its +3 energyGen
            sim.sides.a.parts['Beine'].currentHP = 0;
            sim.sides.a.currentEnergy = 0;
            for (let i = 0; i < 1000 / TICK_MS; i++) step(sim, {});
            expect(sim.sides.a.energyRegen).toBe(BASE_ENERGY_REGEN + 5 + 4);
            expect(sim.sides.a.currentEnergy).toBeCloseTo(BASE_ENERGY_REGEN + 5 + 4, 5);

            // Destroy energy core (pwr001) -> loses its +4 energyGen
            sim.sides.a.parts['Energie'].currentHP = 0;
            sim.sides.a.currentEnergy = 0;
            for (let i = 0; i < 1000 / TICK_MS; i++) step(sim, {});
            expect(sim.sides.a.energyRegen).toBe(BASE_ENERGY_REGEN + 5);
            expect(sim.sides.a.currentEnergy).toBeCloseTo(BASE_ENERGY_REGEN + 5, 5);

            // Destroy torso (arm010) -> loses its +5 energyGen on tick before battle ends
            sim.sides.a.parts['Rumpf'].currentHP = 0;
            sim.sides.a.currentEnergy = 0;
            step(sim, {});
            expect(sim.sides.a.energyRegen).toBe(BASE_ENERGY_REGEN);
            expect(sim.ended).toBe(true);
        });
    });

    describe('Bug 6: AI opponent start offset relative to combat start after countdown & accumulator clamp', () => {
        it('delays opponent first attack from combat start (after countdown) instead of firing immediately', () => {
            vi.useFakeTimers();
            vi.spyOn(Math, 'random').mockReturnValue(0.5);
            let now = 10000;
            vi.spyOn(performance, 'now').mockImplementation(() => now);

            gameState.player.robot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'R-Arm': null,
                'Rumpf': clonePart('arm009', 'p-rumpf'), // 500 HP
                'Beine': null,
                'Energie': null,
            };

            elements['arena-countdown-overlay'] = createFakeElement();
            elements['countdown-number'] = createFakeElement();
            elements['countdown-subtext'] = createFakeElement();

            // Arena 2: Die Anfänger-Gegner aus Arena 1 haben ihre eigene Reaktionszeit
            gameState.player.progression = {
                highestUnlockedArena: 2, selectedArenaId: 2, arenaWins: {}, defeatedBosses: [1], completedLadder: false,
            };
            mainModule.startBattle();

            // Advance 4000ms for the 3-2-1-KÄMPFEN countdown
            now = 14000;
            vi.advanceTimersByTime(4000);
            vi.useRealTimers();

            const bs = gameState.battleState;
            expect(bs.active).toBe(true);

            const oppWeapon = bs.sim.sides.b.parts['L-Arm'];
            expect(oppWeapon).toBeTruthy();
            const cooldown = oppWeapon.stats.cooldown;

            const playerHPBefore = Object.values(bs.sim.sides.a.parts)
                .reduce((sum, p) => sum + (p?.currentHP || 0), 0);

            // First tick right after countdown (50ms after battle start): opponent must NOT fire yet
            mainModule.gameLoop(14050);
            const playerHPAfterFirstTick = Object.values(bs.sim.sides.a.parts)
                .reduce((sum, p) => sum + (p?.currentHP || 0), 0);
            expect(playerHPAfterFirstTick).toBe(playerHPBefore);

            // Step forward in 50ms increments up to startDelay + TICK_MS: opponent MUST fire now
            const targetTime = 14000 + Math.round(cooldown * 0.5) + TICK_MS;
            for (let t = 14100; t <= targetTime; t += TICK_MS) {
                mainModule.gameLoop(t);
            }
            const playerHPAfterDelay = Object.values(bs.sim.sides.a.parts)
                .reduce((sum, p) => sum + (p?.currentHP || 0), 0);
            expect(playerHPAfterDelay).toBeLessThan(playerHPBefore);
        });

        it('clamps frame delta after a long tab switch instead of catching up unboundedly', () => {
            const playerRobot = {
                'L-Arm': clonePart('wpn001', 'p-wpn'),
                'Rumpf': clonePart('arm009', 'p-rumpf'),
            };
            const opponentRobot = {
                'L-Arm': clonePart('wpn001', 'o-wpn'),
                'Rumpf': clonePart('arm009', 'o-rumpf'),
            };
            const sim = createBattle({ robotA: playerRobot, robotB: opponentRobot, seed: 1 });
            gameState.battleState = {
                active: true,
                inCountdown: false,
                sim,
                pendingInputs: { a: [], b: [] },
                aiStartDelays: { 'L-Arm': 999999 },
                accumulatorMs: 0,
                lastFrameTime: 1000,
            };

            // Simulate a 60-second tab switch
            mainModule.gameLoop(61000);
            // Clamped to MAX_FRAME_DELTA_MS (250ms) = 5 ticks
            expect(sim.tick).toBe(5);
            expect(sim.timeMs).toBe(250);
        });
    });
});
