import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { BASE_ENERGY_MAX, BASE_ENERGY_REGEN } from '../js/config/constants.js';
import { setupBattleState, updateCombatTick } from '../js/services/battleEngine.js';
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

describe('Arena Bugs Regression Suite (Issue #4 Task 1)', () => {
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
        it('keeps only the 5 robot slots in playerBattleParts and opponentBattleParts and renders only 5 slot cards', () => {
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

            const state = setupBattleState(playerRobot, opponentRobot);
            const expectedSlots = ['L-Arm', 'R-Arm', 'Rumpf', 'Beine', 'Energie'];

            expect(Object.keys(state.playerBattleParts)).toEqual(expectedSlots);
            expect(Object.keys(state.opponentBattleParts)).toEqual(expectedSlots);

            renderArena(state, playerRobot, opponentRobot);
            const playerCards = (elements['player-robot-parts'].innerHTML.match(/class="card /g) || []).length;
            const opponentCards = (elements['opponent-robot-parts'].innerHTML.match(/class="card /g) || []).length;

            expect(playerCards).toBe(5);
            expect(opponentCards).toBe(5);
            expect(elements['player-robot-parts'].innerHTML).not.toContain('lastStandUsed');
            expect(elements['player-robot-parts'].innerHTML).not.toContain('setBonuses');
        });
    });

    describe('Bug 2: energy_drain (wpn013) via playerAttack and opponentAttack', () => {
        it('drains opponent energy and restores player energy through playerAttack', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.99);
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            bs.playerCurrentEnergy = 50; // pays 20 -> 30, drains +25 -> 55 (<= 70)
            bs.opponentCurrentEnergy = 40; // loses 25 -> 15
            gameState.battleState = bs;

            mainModule.playerAttack('L-Arm');

            expect(bs.playerCurrentEnergy).toBe(55);
            expect(bs.opponentCurrentEnergy).toBe(15);
        });

        it('drains player energy (down to 0) and restores opponent energy (up to max) through opponentAttack', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.99);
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            bs.opponentCurrentEnergy = 65; // pays 20 -> 45, drains +25 -> 70 (capped at max 70)
            bs.playerCurrentEnergy = 10; // loses 25 -> clamped to 0
            gameState.battleState = bs;

            mainModule.opponentAttack('L-Arm');

            expect(bs.opponentCurrentEnergy).toBe(70);
            expect(bs.playerCurrentEnergy).toBe(0);
        });
    });

    describe('Bug 3: cooldown_haste (leg013) via opponentAttack and playerAttack', () => {
        it('reduces player running weapon cooldowns by 250ms when player with Chrono-Antrieb is hit via opponentAttack', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.99); // avoids dodge (0.25)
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            bs.lastPlayerAttack['L-Arm'] = 10000;
            gameState.battleState = bs;

            mainModule.opponentAttack('L-Arm');

            expect(bs.lastPlayerAttack['L-Arm']).toBe(9750);
        });

        it('reduces opponent running weapon cooldowns by 250ms when opponent with Chrono-Antrieb is hit via playerAttack', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.99); // avoids dodge (0.25)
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            bs.lastOpponentAttack['L-Arm'] = 10000;
            gameState.battleState = bs;

            mainModule.playerAttack('L-Arm');

            expect(bs.lastOpponentAttack['L-Arm']).toBe(9750);
        });
    });

    describe('Bug 4: initial_boost (pwr009) surplus persists across ticks and energy_drain', () => {
        it('preserves initial_boost surplus during updateCombatTick and regenerates only up to maxEnergy once below max', () => {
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            expect(bs.playerMaxEnergy).toBe(80);
            expect(bs.playerCurrentEnergy).toBe(120);

            updateCombatTick(bs, 0.5);
            expect(bs.playerCurrentEnergy).toBe(120);

            // Spend below maxEnergy and verify regen caps at maxEnergy
            bs.playerCurrentEnergy = 75;
            updateCombatTick(bs, 1.0); // regen = 2 + 10 = 12 -> capped at 80
            expect(bs.playerCurrentEnergy).toBe(80);
        });

        it('does not cap existing attacker energy surplus when energy_drain triggers', () => {
            vi.spyOn(Math, 'random').mockReturnValue(0.99);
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            // 120 - 20 cost = 100 (still above maxEnergy 80); energy_drain must not clamp 100 down to 80
            gameState.battleState = bs;

            mainModule.playerAttack('L-Arm');

            expect(bs.playerCurrentEnergy).toBe(100);
            expect(bs.opponentCurrentEnergy).toBe(45);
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            expect(bs.playerMaxEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.playerCurrentEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.opponentMaxEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.opponentCurrentEnergy).toBe(BASE_ENERGY_MAX);

            updateCombatTick(bs, 0.5);
            expect(bs.playerMaxEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.playerCurrentEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.opponentMaxEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.opponentCurrentEnergy).toBe(BASE_ENERGY_MAX);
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            bs.playerCurrentEnergy = 95;
            bs.opponentCurrentEnergy = 95;

            // Core still intact -> surplus stays
            updateCombatTick(bs, 0.5);
            expect(bs.playerCurrentEnergy).toBe(95);
            expect(bs.opponentCurrentEnergy).toBe(95);

            // Both cores destroyed in combat -> energy drops to BASE_ENERGY_MAX (20)
            bs.playerBattleParts['Energie'].currentHP = 0;
            bs.opponentBattleParts['Energie'].currentHP = 0;
            updateCombatTick(bs, 0.5);

            expect(bs.playerMaxEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.playerCurrentEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.opponentMaxEnergy).toBe(BASE_ENERGY_MAX);
            expect(bs.opponentCurrentEnergy).toBe(BASE_ENERGY_MAX);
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

            const bs = setupBattleState(playerRobot, opponentRobot);
            expect(bs.playerEnergyRegen).toBe(BASE_ENERGY_REGEN + 5 + 3 + 4);

            bs.playerCurrentEnergy = 0;
            updateCombatTick(bs, 1.0);
            expect(bs.playerEnergyRegen).toBe(BASE_ENERGY_REGEN + 5 + 3 + 4);
            expect(bs.playerCurrentEnergy).toBe(BASE_ENERGY_REGEN + 5 + 3 + 4);

            // Destroy torso (arm010) -> loses its +5 energyGen
            bs.playerBattleParts['Rumpf'].currentHP = 0;
            bs.playerCurrentEnergy = 0;
            updateCombatTick(bs, 1.0);
            expect(bs.playerEnergyRegen).toBe(BASE_ENERGY_REGEN + 3 + 4);
            expect(bs.playerCurrentEnergy).toBe(BASE_ENERGY_REGEN + 3 + 4);

            // Destroy legs (leg009) -> loses its +3 energyGen
            bs.playerBattleParts['Beine'].currentHP = 0;
            bs.playerCurrentEnergy = 0;
            updateCombatTick(bs, 1.0);
            expect(bs.playerEnergyRegen).toBe(BASE_ENERGY_REGEN + 4);
            expect(bs.playerCurrentEnergy).toBe(BASE_ENERGY_REGEN + 4);
        });
    });

    describe('Bug 6: lastOpponentAttack start offset relative to combat start after countdown', () => {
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

            mainModule.startBattle();

            // Advance 4000ms for the 3-2-1-KÄMPFEN countdown
            now = 14000;
            vi.advanceTimersByTime(4000);
            vi.useRealTimers();

            const bs = gameState.battleState;
            expect(bs.active).toBe(true);

            const oppWeapon = bs.opponentBattleParts['L-Arm'];
            expect(oppWeapon).toBeTruthy();
            const cooldown = oppWeapon.stats.cooldown;

            const playerHPBefore = Object.values(bs.playerBattleParts)
                .reduce((sum, p) => sum + (p?.currentHP || 0), 0);

            // First frame right after countdown (16ms after battle start): opponent must NOT fire yet
            mainModule.gameLoop(14016);
            const playerHPAfterFirstFrame = Object.values(bs.playerBattleParts)
                .reduce((sum, p) => sum + (p?.currentHP || 0), 0);
            expect(playerHPAfterFirstFrame).toBe(playerHPBefore);

            // Frame at startTime + 0.5 * cooldown: opponent MUST fire now
            mainModule.gameLoop(14000 + cooldown * 0.5);
            const playerHPAfterDelay = Object.values(bs.playerBattleParts)
                .reduce((sum, p) => sum + (p?.currentHP || 0), 0);
            expect(playerHPAfterDelay).toBeLessThan(playerHPBefore);
        });
    });
});
