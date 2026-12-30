import { describe, it, expect } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { createBattle, step, DASH_ENERGY_COST } from '../js/services/battleSim.js';
import {
    resolveArenaSides,
    getWeaponButtonState,
    getDashButtonState,
    getArenaControlsState,
    capturePartHpSnapshot,
    mapEventsToAnimations,
} from '../js/ui/arenaViewModel.js';

function makePart(id, instanceId, hpOverride = null) {
    const base = ALL_PARTS.find((p) => p.id === id);
    if (!base) throw new Error(`Unknown part: ${id}`);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId,
        currentHP: hpOverride !== null ? hpOverride : base.stats.hp,
    };
}

function createSampleBattle() {
    const robotA = {
        'L-Arm': makePart('wpn005', 'a-larm'), // Laser-Pistole (energyCost > 0)
        'R-Arm': makePart('wpn001', 'a-rarm'), // Rostiger Bohrer
        'Rumpf': makePart('arm001', 'a-rumpf'),
        'Beine': makePart('leg001', 'a-beine'),
        'Energie': makePart('pwr001', 'a-energie'),
    };
    const robotB = {
        'L-Arm': makePart('wpn003', 'b-larm'),
        'R-Arm': makePart('wpn006', 'b-rarm'),
        'Rumpf': makePart('arm002', 'b-rumpf'),
        'Beine': makePart('leg002', 'b-beine'),
        'Energie': makePart('pwr002', 'b-energie'),
    };
    return createBattle({ robotA, robotB, seed: 1337 });
}

describe('Arena ViewModel: Seitenauflösung & Knöpfe', () => {
    it('löst ownSide symmetrisch für a und b auf', () => {
        expect(resolveArenaSides('a')).toEqual({ ownSide: 'a', enemySide: 'b' });
        expect(resolveArenaSides('b')).toEqual({ ownSide: 'b', enemySide: 'a' });
        expect(resolveArenaSides()).toEqual({ ownSide: 'a', enemySide: 'b' });
    });

    it('meldet bereite Waffen- und Dash-Knöpfe am Kampfstart', () => {
        const sim = createSampleBattle();
        const controls = getArenaControlsState(sim, 'a');

        expect(controls.ownSide).toBe('a');
        expect(controls.weapons).toHaveLength(2);
        expect(controls.weapons[0]).toMatchObject({
            slot: 'L-Arm',
            present: true,
            disabled: false,
            reason: null,
            reasonLabel: 'Bereit',
            ready: true,
        });
        expect(controls.dash).toMatchObject({
            slot: 'Beine',
            present: true,
            disabled: false,
            reason: null,
            reasonLabel: 'Bereit',
            energyCost: DASH_ENERGY_COST,
            ready: true,
        });
    });

    it('zeigt Sperrgrund lädt, zu wenig Energie und zerstört mit korrekter Priorität', () => {
        const sim = createSampleBattle();
        const weapon = sim.sides.a.parts['L-Arm'];
        weapon.stats.energyCost = 20;

        // 1. Cooldown aktiv
        sim.sides.a.lastAttackMs['L-Arm'] = 0;
        sim.timeMs = 500;
        let state = getWeaponButtonState(sim, 'a', 'L-Arm');
        expect(state.disabled).toBe(true);
        expect(state.reason).toBe('cooldown');
        expect(state.reasonLabel).toContain('Lädt');

        // 2. Cooldown fertig, aber zu wenig Energie
        sim.timeMs = 10000;
        sim.sides.a.currentEnergy = 5;
        state = getWeaponButtonState(sim, 'a', 'L-Arm');
        expect(state.disabled).toBe(true);
        expect(state.reason).toBe('energy');
        expect(state.reasonLabel).toBe('Zu wenig Energie');

        // 3. Zerstört hat höchste Priorität (auch wenn Cooldown und Energie fehlen)
        sim.sides.a.lastAttackMs['L-Arm'] = 9900;
        weapon.currentHP = 0;
        state = getWeaponButtonState(sim, 'a', 'L-Arm');
        expect(state.disabled).toBe(true);
        expect(state.reason).toBe('destroyed');
        expect(state.reasonLabel).toBe('Zerstört');
    });

    it('behandelt fehlende Waffen und fehlende Beine sauber', () => {
        const sim = createSampleBattle();
        sim.sides.a.parts['R-Arm'] = null;
        sim.sides.a.parts['Beine'] = null;

        const rArm = getWeaponButtonState(sim, 'a', 'R-Arm');
        expect(rArm.present).toBe(false);
        expect(rArm.disabled).toBe(true);
        expect(rArm.reason).toBe('missing');

        const dash = getDashButtonState(sim, 'a');
        expect(dash.present).toBe(false);
        expect(dash.disabled).toBe(true);
        expect(dash.reason).toBe('missing');
        expect(dash.reasonLabel).toBe('Keine Beine');
    });

    it('zeigt Sperrgründe auch für Dash-Knopf (lädt, Energie, zerstört)', () => {
        const sim = createSampleBattle();

        // Dash auf Cooldown
        sim.sides.a.lastDashMs = 0;
        sim.timeMs = 1000;
        let dash = getDashButtonState(sim, 'a');
        expect(dash.disabled).toBe(true);
        expect(dash.reason).toBe('cooldown');
        expect(dash.reasonLabel).toContain('Lädt');

        // Zu wenig Energie
        sim.timeMs = 8000;
        sim.sides.a.currentEnergy = 3;
        dash = getDashButtonState(sim, 'a');
        expect(dash.disabled).toBe(true);
        expect(dash.reason).toBe('energy');
        expect(dash.reasonLabel).toBe('Zu wenig Energie');

        // Zerstört
        sim.sides.a.parts['Beine'].currentHP = 0;
        dash = getDashButtonState(sim, 'a');
        expect(dash.disabled).toBe(true);
        expect(dash.reason).toBe('destroyed');
        expect(dash.reasonLabel).toBe('Zerstört');
    });

    it('funktioniert genauso für ownSide = "b" (Online-Vorbereitung)', () => {
        const sim = createSampleBattle();
        sim.sides.b.parts['L-Arm'].currentHP = 0;
        const controls = getArenaControlsState(sim, 'b');

        expect(controls.ownSide).toBe('b');
        expect(controls.weapons[0].reason).toBe('destroyed');
        expect(controls.weapons[1].ready).toBe(true);
    });
});

describe('Arena ViewModel: Zuordnung Ereignis zu Animation', () => {
    it('ordnet damage zu attack + hit und bei 0 HP zusätzlich part_destroyed zu', () => {
        const sim = createSampleBattle();
        const prevSnap = capturePartHpSnapshot(sim);

        // Gegner-Rumpf auf 0 setzen, als wäre er durch den Treffer zerstört worden
        sim.sides.b.parts['Rumpf'].currentHP = 0;

        const anims = mapEventsToAnimations(
            [
                {
                    type: 'damage',
                    side: 'a',
                    slot: 'L-Arm',
                    targetSide: 'b',
                    targetSlot: 'Rumpf',
                    targetInstanceId: 'b-rumpf',
                    damage: 42,
                },
            ],
            sim,
            prevSnap
        );

        expect(anims).toEqual([
            { type: 'attack', side: 'a', slot: 'L-Arm', targetSide: 'b', targetSlot: 'Rumpf' },
            {
                type: 'hit',
                side: 'b',
                slot: 'Rumpf',
                attackerSide: 'a',
                attackerSlot: 'L-Arm',
                damage: 42,
                reflected: false,
                targetInstanceId: 'b-rumpf',
            },
            {
                type: 'part_destroyed',
                side: 'b',
                slot: 'Rumpf',
                targetInstanceId: 'b-rumpf',
            },
        ]);
    });

    it('emittiert part_destroyed nicht doppelt, wenn das Teil vorher schon bei 0 HP lag', () => {
        const sim = createSampleBattle();
        sim.sides.b.parts['Rumpf'].currentHP = 0;
        const prevSnap = capturePartHpSnapshot(sim);

        const anims = mapEventsToAnimations(
            [
                {
                    type: 'damage',
                    side: 'a',
                    slot: 'L-Arm',
                    targetSide: 'b',
                    targetSlot: 'Rumpf',
                    targetInstanceId: 'b-rumpf',
                    damage: 10,
                },
            ],
            sim,
            prevSnap
        );

        expect(anims.some((a) => a.type === 'part_destroyed')).toBe(false);
    });

    it('ordnet dodge, dash, reflect, last_stand, revive, heal, energy_drain und end (K.o.) zu', () => {
        const sim = createSampleBattle();
        const events = [
            { type: 'dash', side: 'a', slot: 'Beine', targetInstanceId: 'a-beine', durationMs: 1200, text: 'DASH! 💨' },
            { type: 'dodge', side: 'b', slot: 'L-Arm', targetSide: 'a', targetSlot: 'Rumpf', targetInstanceId: 'a-rumpf', isDashing: true, text: 'DASH!' },
            { type: 'reflect', side: 'b', slot: 'Rumpf', targetSide: 'a', targetSlot: 'Rumpf', targetInstanceId: 'a-rumpf', damage: 5 },
            { type: 'last_stand', side: 'a', slot: 'R-Arm', targetSide: 'b', targetSlot: 'Rumpf', targetInstanceId: 'b-rumpf', damage: 30, text: 'Überlebt!' },
            { type: 'revive', side: 'a', slot: 'R-Arm', targetSide: 'b', targetSlot: 'Rumpf', targetInstanceId: 'b-rumpf', healAmount: 30, text: '🩸 WIEDERBELEBT!' },
            { type: 'heal', side: 'a', slot: 'L-Arm', targetSide: 'a', targetSlot: 'Rumpf', targetInstanceId: 'a-rumpf', healAmount: 6, text: '+6 🩸' },
            { type: 'energy_drain', side: 'a', slot: 'L-Arm', targetSide: 'b', drainAmount: 10 },
            { type: 'end', winner: 'a', reason: 'tko' },
        ];

        const anims = mapEventsToAnimations(events, sim);
        const types = anims.map((a) => a.type);

        expect(types).toEqual([
            'dash',
            'attack',
            'dodge',
            'hit',
            'attack',
            'hit',
            'attack',
            'revive',
            'heal',
            'energy_drain',
            'ko',
        ]);

        const ko = anims.find((a) => a.type === 'ko');
        expect(ko).toEqual({ type: 'ko', winner: 'a', loser: 'b', reason: 'tko' });

        const drawAnims = mapEventsToAnimations([{ type: 'end', winner: null, reason: 'draw' }], sim);
        expect(drawAnims).toEqual([{ type: 'ko', winner: null, loser: 'both', reason: 'draw' }]);
    });

    it('arbeitet direkt mit echten step()-Ereignissen aus battleSim.js zusammen', () => {
        const sim = createSampleBattle();
        const prevSnap = capturePartHpSnapshot(sim);
        const events = step(sim, {
            a: [{ type: 'dash' }, { type: 'attack', slot: 'L-Arm' }],
            b: [{ type: 'attack', slot: 'L-Arm' }],
        });

        const anims = mapEventsToAnimations(events, sim, prevSnap);
        expect(anims.some((a) => a.type === 'dash' && a.side === 'a')).toBe(true);
        expect(anims.some((a) => a.type === 'attack' && a.side === 'a' && a.slot === 'L-Arm')).toBe(true);
        expect(anims.some((a) => a.type === 'dodge' && a.side === 'a' && a.isDashing === true)).toBe(true);
    });
});
