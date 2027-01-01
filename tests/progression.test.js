import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { ARENAS, TOTAL_ARENAS, getArenaById, getBossPartsSummary } from '../js/data/arenas.js';
import { createInitialPlayer } from '../js/state/gameState.js';
import { isValidPlayerSave } from '../js/services/autoSave.js';
import { generateOpponent, getRobotPower, calculateBattleRewards } from '../js/services/battleEngine.js';
import {
    createInitialProgression,
    normalizeProgression,
    getArenaWins,
    isArenaUnlocked,
    isBossUnlocked,
    isBossDefeated,
    selectArena,
    buildBossRobot,
    getArenaRewardMultiplier,
    recordArenaBattleOutcome,
    isRobotBattleReady,
    checkDeadEndStatus,
    applyEmergencyRecovery,
} from '../js/services/progression.js';

function makePart(id, overrides = {}) {
    const base = ALL_PARTS.find((p) => p.id === id);
    if (!base) throw new Error(`Part not found: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId: `test-${id}-${Math.random().toString(36).slice(2, 7)}`,
        currentHP: base.stats?.hp ?? 50,
        ...overrides,
    };
}

describe('Arenen-Leiter Daten (js/data/arenas.js)', () => {
    it('defines 5 arenas with rising recommended power from ~100 C to endgame', () => {
        expect(ARENAS).toHaveLength(5);
        expect(TOTAL_ARENAS).toBe(5);
        expect(ARENAS[0].recommendedPower).toBeGreaterThanOrEqual(90);
        expect(ARENAS[0].recommendedPower).toBeLessThanOrEqual(150);
        expect(ARENAS[4].recommendedPower).toBeGreaterThanOrEqual(1800);

        for (let i = 1; i < ARENAS.length; i++) {
            expect(ARENAS[i].recommendedPower).toBeGreaterThan(ARENAS[i - 1].recommendedPower);
            expect(ARENAS[i].powerRange.min).toBeGreaterThan(ARENAS[i - 1].powerRange.min);
            expect(ARENAS[i].powerRange.max).toBeGreaterThan(ARENAS[i - 1].powerRange.max);
        }
    });

    it('every boss has unique name, valid parts from ALL_PARTS, trait, weaknessHint and valid reward', () => {
        const partIds = new Set(ALL_PARTS.map((p) => p.id));
        const bossNames = new Set();

        for (const arena of ARENAS) {
            // Arena 1: fünf Siege, weil ihre Gegner leicht sind (Aufgabe 27)
            expect(arena.winsRequired).toBe(arena.id === 1 ? 5 : 3);
            expect(arena.boss.name).toBeTruthy();
            expect(bossNames.has(arena.boss.name)).toBe(false);
            bossNames.add(arena.boss.name);

            expect(arena.boss.trait.length).toBeGreaterThan(15);
            expect(arena.boss.weaknessHint.length).toBeGreaterThan(15);
            expect(arena.boss.recommendedCategories.length).toBeGreaterThan(0);

            const summary = getBossPartsSummary(arena.boss, ALL_PARTS);
            expect(summary).toHaveLength(5);
            for (const { part } of summary) {
                if (part) expect(partIds.has(part.id)).toBe(true);
            }

            expect(arena.boss.reward.credits).toBeGreaterThan(0);
            expect(partIds.has(arena.boss.reward.partId)).toBe(true);
        }
    });

    it('builds fixed boss robots with full HP and deterministic parts', () => {
        for (const arena of ARENAS) {
            const bossBot = buildBossRobot(arena.id, ALL_PARTS);
            expect(bossBot).not.toBeNull();
            expect(isRobotBattleReady(bossBot)).toBe(true);
            for (const [slot, partId] of Object.entries(arena.boss.parts)) {
                if (partId) {
                    expect(bossBot[slot]?.id).toBe(partId);
                    expect(bossBot[slot]?.currentHP).toBe(bossBot[slot]?.stats?.hp);
                } else {
                    expect(bossBot[slot]).toBeNull();
                }
            }
        }
    });
});

describe('Arena-Matchmaking & Belohnungen', () => {
    it('clamps normal opponents to arena powerRange when player bot is stronger than lower arena', () => {
        const strongBot = {
            'L-Arm': makePart('wpn016'),
            'R-Arm': makePart('wpn015'),
            'Rumpf': makePart('arm012'),
            'Beine': makePart('leg012'),
            'Energie': makePart('pwr011'),
        };
        const arena1 = getArenaById(1);
        for (let i = 0; i < 20; i++) {
            const opp = generateOpponent(strongBot, ALL_PARTS, () => (i % 10) / 10, { powerRange: arena1.powerRange });
            const oppPower = getRobotPower(opp);
            expect(oppPower).toBeLessThanOrEqual(arena1.powerRange.max + 30);
            expect(oppPower).toBeGreaterThanOrEqual(arena1.powerRange.min - 15);
        }
    });

    it('keeps normal opponents within 85-115% of player power when inside arena span', () => {
        const midBot = {
            'L-Arm': makePart('wpn005'),
            'R-Arm': makePart('wpn006'),
            'Rumpf': makePart('arm005'),
            'Beine': makePart('leg004'),
            'Energie': makePart('pwr004'),
        }; // 365 C, inside Arena 2 (180..440)
        const playerPower = getRobotPower(midBot);
        const arena2 = getArenaById(2);
        const opp = generateOpponent(midBot, ALL_PARTS, () => 0.5, { powerRange: arena2.powerRange });
        const oppPower = getRobotPower(opp);
        expect(oppPower).toBeGreaterThanOrEqual(Math.floor(playerPower * 0.85));
        expect(oppPower).toBeLessThanOrEqual(Math.ceil(playerPower * 1.15));
    });

    it('pays less for replaying earlier unlocked arenas than advancing', () => {
        const prog = { ...createInitialProgression(), highestUnlockedArena: 3 };
        const multArena1 = getArenaRewardMultiplier(1, prog);
        const multArena3 = getArenaRewardMultiplier(3, prog);
        expect(multArena1).toBeLessThan(multArena3);

        const opp1 = buildBossRobot(1, ALL_PARTS);
        const opp3 = buildBossRobot(3, ALL_PARTS);
        const r1 = calculateBattleRewards('win', opp1, 200, 180, { rewardMultiplier: multArena1 });
        const r3 = calculateBattleRewards('win', opp3, 200, 180, { rewardMultiplier: multArena3 });
        expect(r3.totalReward).toBeGreaterThan(r1.totalReward);
    });
});

describe('Fortschritt, Bosse & Niederlagen', () => {
    it('unlocks boss after 5 normal wins, defeats boss to unlock next arena + one-time reward', () => {
        const player = createInitialPlayer();
        expect(isBossUnlocked(player.progression, 1)).toBe(false);
        expect(isArenaUnlocked(player.progression, 2)).toBe(false);

        for (let i = 1; i <= 5; i++) {
            const out = recordArenaBattleOutcome(player, { arenaId: 1, isBoss: false, result: 'win' }, ALL_PARTS);
            expect(out.winsAfter).toBe(i);
            expect(out.bossNewlyUnlocked).toBe(i === 5);
        }
        expect(isBossUnlocked(player.progression, 1)).toBe(true);

        const creditsBefore = player.credits;
        const invBefore = player.inventory.length;
        const bossOut = recordArenaBattleOutcome(player, { arenaId: 1, isBoss: true, result: 'win_torso' }, ALL_PARTS);
        expect(bossOut.bossDefeatedFirstTime).toBe(true);
        expect(bossOut.nextArenaUnlocked?.id).toBe(2);
        expect(player.credits).toBe(creditsBefore + ARENAS[0].boss.reward.credits);
        expect(player.inventory.length).toBe(invBefore + 1);
        expect(player.inventory[invBefore].id).toBe(ARENAS[0].boss.reward.partId);
        expect(isArenaUnlocked(player.progression, 2)).toBe(true);
        expect(isBossDefeated(player.progression, 1)).toBe(true);

        // Re-defeating Boss 1 gives no duplicate one-time reward
        const creditsAfterFirst = player.credits;
        const invAfterFirst = player.inventory.length;
        const repeatOut = recordArenaBattleOutcome(player, { arenaId: 1, isBoss: true, result: 'win' }, ALL_PARTS);
        expect(repeatOut.bossDefeatedFirstTime).toBe(false);
        expect(repeatOut.bossBonusCredits).toBe(0);
        expect(player.credits).toBe(creditsAfterFirst);
        expect(player.inventory.length).toBe(invAfterFirst);
    });

    it('never removes progress on loss, tko, surrender, or draw', () => {
        const player = createInitialPlayer();
        recordArenaBattleOutcome(player, { arenaId: 1, isBoss: false, result: 'win' }, ALL_PARTS);
        recordArenaBattleOutcome(player, { arenaId: 1, isBoss: false, result: 'win' }, ALL_PARTS);

        for (const res of ['loss', 'loss_tko', 'loss_torso', 'surrender', 'draw']) {
            recordArenaBattleOutcome(player, { arenaId: 1, isBoss: false, result: res }, ALL_PARTS);
        }
        expect(getArenaWins(player.progression, 1)).toBe(2);
        expect(player.progression.highestUnlockedArena).toBe(1);
    });

    it('allows selecting unlocked earlier arenas and rejects locked arenas', () => {
        const player = createInitialPlayer();
        player.progression.highestUnlockedArena = 3;
        expect(selectArena(player, 1).success).toBe(true);
        expect(player.progression.selectedArenaId).toBe(1);
        expect(selectArena(player, 4).success).toBe(false);
        expect(player.progression.selectedArenaId).toBe(1);
    });

    it('marks ladder completed after defeating final boss (Arena 5)', () => {
        const player = createInitialPlayer();
        player.progression.highestUnlockedArena = 5;
        player.progression.selectedArenaId = 5;
        player.progression.arenaWins['5'] = 3;

        const out = recordArenaBattleOutcome(player, { arenaId: 5, isBoss: true, result: 'win' }, ALL_PARTS);
        expect(out.ladderCompletedFirstTime).toBe(true);
        expect(player.progression.completedLadder).toBe(true);

        // Subsequent wins still work for free play
        const secondOut = recordArenaBattleOutcome(player, { arenaId: 5, isBoss: true, result: 'win' }, ALL_PARTS);
        expect(secondOut.ladderCompletedFirstTime).toBe(false);
    });
});

describe('Keine Sackgasse (Dead-End Erkennung & Notfall-Hilfe)', () => {
    it('detects dead end with 0 credits and only broken parts, and recovers to battle-ready', () => {
        const player = createInitialPlayer();
        player.credits = 0;
        player.robot['L-Arm'] = makePart('wpn001', { currentHP: 0 });
        player.robot['Rumpf'] = makePart('arm001', { currentHP: 0 });

        const status = checkDeadEndStatus(player, [], ALL_PARTS);
        expect(status.isDeadEnd).toBe(true);

        const rec = applyEmergencyRecovery(player, [], ALL_PARTS);
        expect(rec.success).toBe(true);
        expect(isRobotBattleReady(player.robot)).toBe(true);
        expect(player.robot['L-Arm'].currentHP).toBe(player.robot['L-Arm'].stats.hp);
        // The broken Rumpf stays equipped and broken, the Basis-Rumpf steps in
        expect(player.robot['Rumpf']).toMatchObject({ id: 'arm001', currentHP: 0 });
    });

    it('grants only an emergency weapon when player has 0 credits and no parts at all', () => {
        const player = createInitialPlayer();
        player.credits = 0;

        const status = checkDeadEndStatus(player, [], ALL_PARTS);
        expect(status.isDeadEnd).toBe(true);
        expect(status.reason).toBe('no_weapon');

        const rec = applyEmergencyRecovery(player, [], ALL_PARTS);
        expect(rec.success).toBe(true);
        expect(isRobotBattleReady(player.robot)).toBe(true);
        expect(player.robot['L-Arm']).not.toBeNull();
        expect(player.robot['Rumpf']).toBeNull();
    });

    it('detects dead end when player has 25 C but market offers no affordable weapon', () => {
        const player = createInitialPlayer();
        player.credits = 25;
        const expensiveMarket = [
            ALL_PARTS.find((p) => p.id === 'wpn015'), // 380 C
            ALL_PARTS.find((p) => p.id === 'arm009'), // 280 C
        ];

        const status = checkDeadEndStatus(player, expensiveMarket, ALL_PARTS);
        expect(status.isDeadEnd).toBe(true);
        const rec = applyEmergencyRecovery(player, expensiveMarket, ALL_PARTS);
        expect(rec.success).toBe(true);
        expect(isRobotBattleReady(player.robot)).toBe(true);
    });

    it('does not trigger free emergency repair when player can afford normal repair', () => {
        const player = createInitialPlayer();
        player.credits = 100;
        player.robot['L-Arm'] = makePart('wpn001', { currentHP: 0 }); // repair cost <= 10 C

        const status = checkDeadEndStatus(player, [], ALL_PARTS);
        expect(status.isDeadEnd).toBe(false);
        expect(applyEmergencyRecovery(player, [], ALL_PARTS).success).toBe(false);
    });
});

describe('Speicherstand-Validierung & Abwärtskompatibilität (isValidPlayerSave)', () => {
    it('accepts legacy saves without progression and normalizes them to Arena 1', () => {
        const legacySave = {
            credits: 250,
            inventory: [makePart('wpn002')],
            tools: [],
            robot: { 'L-Arm': makePart('wpn001'), 'R-Arm': null, 'Rumpf': makePart('arm001'), 'Beine': null, 'Energie': null },
        };
        expect(isValidPlayerSave(legacySave)).toBe(true);
        const prog = normalizeProgression(legacySave);
        expect(prog.highestUnlockedArena).toBe(1);
        expect(prog.selectedArenaId).toBe(1);
        expect(prog.defeatedBosses).toEqual([]);
    });

    it('accepts valid progression saves and rejects invalid progression fields', () => {
        const valid = createInitialPlayer();
        valid.progression.highestUnlockedArena = 3;
        valid.progression.selectedArenaId = 2;
        valid.progression.arenaWins = { '1': 3, '2': 3, '3': 1 };
        valid.progression.defeatedBosses = [1, 2];
        expect(isValidPlayerSave(valid)).toBe(true);

        const badHighest = JSON.parse(JSON.stringify(valid));
        badHighest.progression.highestUnlockedArena = 99;
        expect(isValidPlayerSave(badHighest)).toBe(false);

        const badSelected = JSON.parse(JSON.stringify(valid));
        badSelected.progression.selectedArenaId = 4; // > highestUnlockedArena (3)
        expect(isValidPlayerSave(badSelected)).toBe(false);

        const badWins = JSON.parse(JSON.stringify(valid));
        badWins.progression.arenaWins = { '1': -2 };
        expect(isValidPlayerSave(badWins)).toBe(false);

        const badBosses = JSON.parse(JSON.stringify(valid));
        badBosses.progression.defeatedBosses = [1, 'boss'];
        expect(isValidPlayerSave(badBosses)).toBe(false);

        const badCompleted = JSON.parse(JSON.stringify(valid));
        badCompleted.progression.completedLadder = 'yes';
        expect(isValidPlayerSave(badCompleted)).toBe(false);
    });
});
