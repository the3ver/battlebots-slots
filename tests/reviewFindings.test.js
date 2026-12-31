import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { ARENAS } from '../js/data/arenas.js';
import { BASE_ENERGY_MAX } from '../js/config/constants.js';
import { createInitialPlayer } from '../js/state/gameState.js';
import {
    checkDeadEndStatus,
    isRobotBattleReady,
    normalizeProgression,
    recordArenaBattleOutcome,
} from '../js/services/progression.js';
import { equipItem, unequipItem, repairItem, sellItem } from '../js/services/workshop.js';
import { buyMarketItem } from '../js/services/market.js';

const byId = (id) => ALL_PARTS.find((p) => p.id === id);

let counter = 0;
function makePart(id, state = 'intact') {
    const base = JSON.parse(JSON.stringify(byId(id)));
    return {
        ...base,
        instanceId: `m-${++counter}`,
        currentHP: state === 'broken' ? 0 : base.stats.hp,
        ...(state === 'loaner' ? { loaner: true } : {}),
    };
}

// Brute force over every legal player action: can the bot become battle ready?
function canReachBattleReady(start, market) {
    const offer = market.length ? market : ALL_PARTS;
    const key = (p) => JSON.stringify([p.credits, ...Object.values(p.robot).map((x) => x?.id && [x.id, x.currentHP]),
        p.inventory.map((x) => `${x.id}:${x.currentHP}`).sort()]);
    const seen = new Set();
    const queue = [start];
    while (queue.length) {
        const player = queue.pop();
        if (isRobotBattleReady(player.robot)) return true;
        if (seen.has(key(player))) continue;
        seen.add(key(player));

        const tryAction = (action) => {
            const next = JSON.parse(JSON.stringify(player));
            if (action(next).success) queue.push(next);
        };
        const owned = [...Object.values(player.robot).filter(Boolean), ...player.inventory];
        for (const part of owned) tryAction((p) => repairItem(p, part.instanceId));
        for (const part of player.inventory) {
            tryAction((p) => equipItem(p, part.instanceId));
            tryAction((p) => sellItem(p, part.instanceId));
        }
        for (const slot of Object.keys(player.robot)) tryAction((p) => unequipItem(p, slot));
        // one weapon is enough, buying anything else never helps
        if (!owned.some((x) => x.type === 'Waffe' && x.currentHP > 0)) {
            for (const item of offer.filter((x) => x.type === 'Waffe')) {
                tryAction((p) => buyMarketItem(p, ALL_PARTS, item.id));
            }
        }
    }
    return false;
}

describe('Sackgasse = aus eigener Kraft nicht kampfbereit zu machen', () => {
    it('stimmt in jeder Kombination aus Credits, Roboter, Inventar und Markt', () => {
        const arms = [null, ['wpn001', 'broken'], ['wpn016', 'broken'], ['wpn001', 'intact']];
        const torsos = [null, ['arm013', 'broken'], ['arm012', 'intact']];
        const spares = [null, ['arm012', 'intact'], ['wpn001', 'broken'], ['wpn001', 'loaner'], ['arm001', 'loaner']];
        const markets = [[], [byId('arm009')], [byId('wpn010')]];
        const wrong = [];
        for (const credits of [0, 10, 25, 100, 150, 500]) {
            for (const arm of arms) for (const torso of torsos) for (const spare of spares) for (const market of markets) {
                const player = createInitialPlayer();
                player.credits = credits;
                if (arm) player.robot['L-Arm'] = makePart(...arm);
                if (torso) player.robot.Rumpf = makePart(...torso);
                if (spare) player.inventory.push(makePart(...spare));
                const expected = !canReachBattleReady(JSON.parse(JSON.stringify(player)), market);
                if (checkDeadEndStatus(player, market, ALL_PARTS).isDeadEnd !== expected) {
                    wrong.push(`${credits}C arm=${arm} torso=${torso} spare=${spare} market=${market.map((m) => m.id)}`);
                }
            }
        }
        expect(wrong).toEqual([]);
    }, 30000); // brute force over 2160 states, slow on a loaded CI runner
});

describe('Fortschritt bei ungültigen Daten', () => {
    it('bricht bei unbekannter Arena ab, ohne den Stand zu ändern', () => {
        const player = createInitialPlayer();
        const before = JSON.stringify(player);
        expect(() => recordArenaBattleOutcome(player, { arenaId: 99, isBoss: true, result: 'win' })).toThrow();
        expect(JSON.stringify(player)).toBe(before);
    });

    it('leitet die freie Arena aus den besiegten Bossen ab', () => {
        const player = createInitialPlayer();
        player.progression.defeatedBosses = [1];
        player.progression.completedLadder = true;
        const prog = normalizeProgression(player);
        expect(prog.highestUnlockedArena).toBe(2);
        expect(prog.completedLadder).toBe(false);
    });
});

describe('Boss-Texte passen zu den Kampfregeln', () => {
    const partsOf = (boss) => Object.values(boss.parts).filter(Boolean).map(byId);

    it.each(ARENAS.map((a) => [a.boss.name, a.boss]))('%s', (_, boss) => {
        const text = `${boss.trait} ${boss.weaknessHint}`;
        // Weapons that the base energy can still pay keep firing without a core
        if (partsOf(boss).some((p) => p.stats.energyCost > 0 && p.stats.energyCost <= BASE_ENERGY_MAX)) {
            expect(text).not.toMatch(/beide[^.]*(verstumm|lahm)|(verstumm|lahm)[^.]*beide/);
        }
        // A part named in connection with dodging must have a dodge value
        for (const part of partsOf(boss).filter((p) => !p.stats.dodge)) {
            const shortName = part.name.split(' ').pop();
            for (const sentence of text.split(/[.;,:&]/)) {
                expect(sentence.includes(shortName) && /[Aa]usweich/.test(sentence), `${part.name}: ${sentence}`).toBe(false);
            }
        }
    });
});
