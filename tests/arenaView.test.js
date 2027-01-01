import { describe, it, expect, vi } from 'vitest';
import { ALL_PARTS } from '../js/data/parts.js';
import { createBattle, step, DASH_ENERGY_COST } from '../js/services/battleSim.js';
import {
    resolveArenaSides,
    getWeaponButtonState,
    getDashButtonState,
    getArenaControlsState,
    capturePartHpSnapshot,
    mapEventsToAnimations,
    resolveValidTargetSlot,
    isTargetStrongForSide,
    getEnemyWeaponStatus,
} from '../js/ui/arenaViewModel.js';
import { mountArenaScene } from '../js/ui/arenaScene.js';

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
                strong: false,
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

    it('prüft Zielvalidierung und Stärke-Hinweis im ViewModel', () => {
        const sim = createSampleBattle();
        // L-Arm is wpn005 (Energie -> stark gg. L-Arm/R-Arm), R-Arm is wpn001 (Stich -> stark gg. Energie)
        expect(resolveValidTargetSlot(sim, 'b', 'L-Arm')).toBe('L-Arm');
        expect(resolveValidTargetSlot(sim, 'b', 'Unbekannt')).toBeNull();
        expect(isTargetStrongForSide(sim, 'a', 'L-Arm')).toBe(true);
        expect(isTargetStrongForSide(sim, 'a', 'Energie')).toBe(true);
        expect(isTargetStrongForSide(sim, 'a', 'Rumpf')).toBe(false);

        const controls = getArenaControlsState(sim, 'a', 'L-Arm');
        expect(controls.selectedTargetSlot).toBe('L-Arm');
        expect(controls.weapons[0].strongAgainstTarget).toBe(true);
        expect(controls.weapons[1].strongAgainstTarget).toBe(false);

        sim.sides.b.parts['L-Arm'].currentHP = 0;
        expect(resolveValidTargetSlot(sim, 'b', 'L-Arm')).toBeNull();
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

describe('Arena Scene: Fehler-Abbau & Unentschieden-Callouts', () => {
    function createMiniDom() {
        const makeEl = (tag) => {
            const el = {
                tagName: tag.toUpperCase(),
                className: '',
                dataset: {},
                style: {},
                attributes: {},
                children: [],
                parentNode: null,
                isConnected: true,
                _innerHTML: '',
                _textContent: '',
                setAttribute(k, v) { this.attributes[k] = String(v); },
                getAttribute(k) { return this.attributes[k] ?? null; },
                appendChild(child) {
                    child.parentNode = this;
                    this.children.push(child);
                    return child;
                },
                removeChild(child) {
                    const idx = this.children.indexOf(child);
                    if (idx >= 0) this.children.splice(idx, 1);
                    child.parentNode = null;
                    return child;
                },
                remove() {
                    if (this.parentNode) this.parentNode.removeChild(this);
                },
                addEventListener() {},
                removeEventListener() {},
                getBoundingClientRect() { return { left: 0, top: 0, width: 360, height: 220 }; },
                get innerHTML() { return this._innerHTML; },
                set innerHTML(v) {
                    this._innerHTML = String(v);
                    if (v === '') this.children = [];
                },
                get textContent() { return this._textContent; },
                set textContent(v) { this._textContent = String(v); },
                classList: {
                    _set: new Set(),
                    add(...cls) { cls.forEach((c) => this._set.add(c)); },
                    remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
                    toggle(c, force) {
                        if (force === undefined) {
                            if (this._set.has(c)) this._set.delete(c);
                            else this._set.add(c);
                        } else if (force) this._set.add(c);
                        else this._set.delete(c);
                    },
                    contains(c) { return this._set.has(c); },
                },
                querySelector() { return null; },
                querySelectorAll(sel) {
                    const found = [];
                    const walk = (node) => {
                        for (const ch of node.children) {
                            if (sel === 'canvas' && ch.tagName === 'CANVAS') found.push(ch);
                            if (sel === '.arena-callout' && ch.className.includes('arena-callout')) found.push(ch);
                            walk(ch);
                        }
                    };
                    walk(this);
                    return found;
                },
                getContext(type) {
                    if (type === 'webgl2' || type === 'webgl') {
                        return {
                            getExtension: (name) => name === 'WEBGL_lose_context' ? { loseContext: loseContextSpy } : null,
                        };
                    }
                    return null;
                },
            };
            return el;
        };
        const loseContextSpy = vi.fn();
        return { makeEl, loseContextSpy };
    }

    it('baut Renderer und Canvas bei Fehler in der 3D-Einrichtung sauber ab und wechselt auf 2D', async () => {
        const { makeEl, loseContextSpy } = createMiniDom();
        const origDocument = globalThis.document;
        globalThis.document = { createElement: makeEl };

        const disposeSpy = vi.fn();
        const fakeThree = {
            SRGBColorSpace: 'srgb',
            ACESFilmicToneMapping: 1,
            WebGLRenderer: class {
                constructor() {
                    this.dispose = disposeSpy;
                }
                setClearColor() {}
            },
            Scene: class {
                constructor() {
                    throw new Error('simulated 3D setup failure after canvas append');
                }
            },
        };

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const container = makeEl('div');
            const sim = createSampleBattle();
            const handle = mountArenaScene(container, sim, {
                ownSide: 'a',
                loadThree: () => Promise.resolve(fakeThree),
            });

            await new Promise((r) => setTimeout(r, 20));

            expect(handle.getMode()).toBe('2d');
            expect(container.dataset.renderMode).toBe('2d');
            expect(container.querySelectorAll('canvas')).toHaveLength(0);
            expect(disposeSpy).toHaveBeenCalledTimes(1);
            expect(loseContextSpy).toHaveBeenCalledTimes(1);
            expect(warnSpy).toHaveBeenCalledTimes(1);
            handle.destroy();
        } finally {
            warnSpy.mockRestore();
            globalThis.document = origDocument;
        }
    });

    it('zeigt bei Unentschieden (loser === "both") K.O.! auf beiden Seiten', () => {
        const { makeEl } = createMiniDom();
        const origDocument = globalThis.document;
        globalThis.document = { createElement: makeEl };

        try {
            const container = makeEl('div');
            const sim = createSampleBattle();
            const handle = mountArenaScene(container, sim, { ownSide: 'a', force2D: true });
            handle.playAnimations([{ type: 'ko', winner: null, loser: 'both', reason: 'draw' }]);

            const callouts = container.querySelectorAll('.arena-callout');
            const leftKo = callouts.filter((c) => c.className.includes('is-left') && c.textContent === 'K.O.!');
            const rightKo = callouts.filter((c) => c.className.includes('is-right') && c.textContent === 'K.O.!');
            expect(leftKo).toHaveLength(1);
            expect(rightKo).toHaveLength(1);
            handle.destroy();
        } finally {
            globalThis.document = origDocument;
        }
    });
});

describe('Anzeige der Gegner-Abklingzeit', () => {
    const sim = () => {
        const weapon = (id) => {
            const base = ALL_PARTS.find((p) => p.id === id);
            return { ...structuredClone(base), instanceId: id, currentHP: base.stats.hp };
        };
        const robot = { 'L-Arm': weapon('wpn005'), 'R-Arm': weapon('wpn001') };
        return createBattle({ robotA: robot, robotB: structuredClone(robot), seed: 1 });
    };

    it('ist vor dem ersten Schuss bereit und lädt danach mit Restzeit', () => {
        const state = sim();
        expect(getEnemyWeaponStatus(state, 'b', 'R-Arm')).toEqual({ state: 'ready', label: 'Bereit', progressPct: 100 });

        step(state, { b: [{ type: 'attack', slot: 'R-Arm' }] });
        state.timeMs += 500;
        expect(getEnemyWeaponStatus(state, 'b', 'R-Arm')).toEqual({ state: 'cooldown', label: 'Lädt 1.5s', progressPct: 25 });
        expect(getEnemyWeaponStatus(state, 'b', 'L-Arm').state).toBe('ready');

        state.timeMs += 1500;
        expect(getEnemyWeaponStatus(state, 'b', 'R-Arm').state).toBe('ready');
    });

    it('meldet fehlende Energie und zerstörte Waffen, ohne Waffe nichts', () => {
        const state = sim();
        state.sides.b.currentEnergy = 0;
        expect(getEnemyWeaponStatus(state, 'b', 'L-Arm')).toMatchObject({ state: 'energy', label: 'E fehlt' });
        state.sides.b.parts['L-Arm'].currentHP = 0;
        expect(getEnemyWeaponStatus(state, 'b', 'L-Arm')).toMatchObject({ state: 'destroyed', label: '' });
        expect(getEnemyWeaponStatus(state, 'b', 'Rumpf')).toBeNull();
    });
});
