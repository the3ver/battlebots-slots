import { describe, it, expect, vi } from 'vitest';
import * as THREE from '../js/vendor/three.module.min.js';
import { ARENAS } from '../js/data/arenas.js';
import { ALL_PARTS } from '../js/data/parts.js';
import {
    ARENA_THEMES,
    NEUTRAL_ARENA_THEME,
    ARENA_THEME_CSS_VARS,
    getArenaTheme,
} from '../js/data/arenaThemes.js';
import { buildArenaBackdrop } from '../js/ui/arenaScenery.js';
import { createBattle } from '../js/services/battleSim.js';
import { mountArenaScene } from '../js/ui/arenaScene.js';

function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
    const l1 = relativeLuminance(fgHex);
    const l2 = relativeLuminance(bgHex);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
}

function makePart(id, instanceId) {
    const base = ALL_PARTS.find((p) => p.id === id);
    return {
        ...JSON.parse(JSON.stringify(base)),
        instanceId,
        currentHP: base.stats.hp,
    };
}

function createSampleBattle() {
    const robotA = {
        'L-Arm': makePart('wpn005', 'a-larm'),
        'R-Arm': makePart('wpn001', 'a-rarm'),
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
    return createBattle({ robotA, robotB, seed: 42 });
}

function createMiniDom() {
    const makeEl = (tag) => {
        const el = {
            tagName: tag.toUpperCase(),
            className: '',
            dataset: {},
            style: {
                _props: new Map(),
                setProperty(k, v) { this._props.set(k, String(v)); },
                removeProperty(k) { this._props.delete(k); },
                getPropertyValue(k) { return this._props.get(k) || ''; },
            },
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
            getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 220 }; },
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
            querySelector(sel) {
                for (const ch of this.children) {
                    if (sel === '.arena-2d-stage' && ch.className.includes('arena-2d-stage')) return ch;
                    const nested = ch.querySelector?.(sel);
                    if (nested) return nested;
                }
                return null;
            },
            getContext(type) {
                if (type === 'webgl2' || type === 'webgl') {
                    return {
                        getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext: vi.fn() } : null),
                    };
                }
                return null;
            },
        };
        return el;
    };
    return { makeEl };
}

describe('Arena-Themen: Vollständigkeit & Datenstruktur', () => {
    it('jede Arena aus arenas.js hat ein vollständiges Thema mit eigenem Schlüssel und eigener Szenerie', () => {
        const seenKeys = new Set();
        const seenScenery = new Set();

        for (const arena of ARENAS) {
            const theme = ARENA_THEMES[arena.id];
            expect(theme, `Thema für Arena ${arena.id} (${arena.name}) fehlt`).toBeDefined();
            expect(theme.id).toBe(arena.id);
            expect(theme.key).toBe(`arena-${arena.id}`);
            expect(seenKeys.has(theme.key)).toBe(false);
            seenKeys.add(theme.key);

            // Licht, Boden, Nebel, Hintergrund, Farben, CSS-Variablen, Leiter
            expect(theme.light).toMatchObject({
                ambient: expect.any(Number),
                hemiSky: expect.any(Number),
                hemiGround: expect.any(Number),
                key: expect.any(Number),
            });
            expect(theme.floor).toMatchObject({
                deck: expect.any(Number),
                rim: expect.any(Number),
                divider: expect.any(Number),
            });
            expect(theme.fog).toMatchObject({
                color: expect.any(Number),
                near: expect.any(Number),
                far: expect.any(Number),
            });
            expect(theme.background).toMatchObject({
                scenery: expect.any(String),
                skyTop: expect.any(Number),
                skyHorizon: expect.any(Number),
                skyBottom: expect.any(Number),
            });
            expect(seenScenery.has(theme.background.scenery)).toBe(false);
            seenScenery.add(theme.background.scenery);

            for (const cssVar of ARENA_THEME_CSS_VARS) {
                expect(theme.cssVars[cssVar], `${cssVar} fehlt in Arena ${arena.id}`).toBeTruthy();
            }

            expect(theme.ladder).toMatchObject({
                bg: expect.any(String),
                border: expect.any(String),
                selectedBg: expect.any(String),
                selectedBorder: expect.any(String),
                accent: expect.any(String),
            });

            expect(getArenaTheme(arena.id)).toBe(theme);
        }
    });

    it('liefert für Online-Kampf (null/undefined) und unbekannte IDs das neutrale Thema', () => {
        expect(getArenaTheme(null)).toBe(NEUTRAL_ARENA_THEME);
        expect(getArenaTheme(undefined)).toBe(NEUTRAL_ARENA_THEME);
        expect(getArenaTheme(999)).toBe(NEUTRAL_ARENA_THEME);
        expect(NEUTRAL_ARENA_THEME.key).toBe('neutral');
        expect(NEUTRAL_ARENA_THEME.background).toBeNull();
        for (const cssVar of ARENA_THEME_CSS_VARS) {
            expect(NEUTRAL_ARENA_THEME.cssVars[cssVar]).toBeTruthy();
        }
    });
});

describe('Arena-Themen: Kontrast >= 4,5:1 per Rechnung (WCAG AA)', () => {
    const allThemes = [NEUTRAL_ARENA_THEME, ...ARENAS.map((a) => ARENA_THEMES[a.id])];

    for (const theme of allThemes) {
        it(`erfüllt mindestens 4,5:1 Kontrast für alle Textfarben in Thema "${theme.key}"`, () => {
            const c = theme.colors;
            const pairs = [
                ['textPrimary on pageBg', c.textPrimary, c.pageBg],
                ['textMuted on pageBg', c.textMuted, c.pageBg],
                ['accent on pageBg', c.accent, c.pageBg],
                ['badgeText on badgeBg', c.badgeText, c.badgeBg],
                ['white on ladderBg', '#ffffff', c.ladderBg],
                ['white on ladderSelectedBg', '#ffffff', c.ladderSelectedBg],
                ['ladderAccent on ladderBg', c.ladderAccent, c.ladderBg],
                ['ladderAccent on ladderSelectedBg', c.ladderAccent, c.ladderSelectedBg],
            ];

            for (const [label, fg, bg] of pairs) {
                const ratio = contrastRatio(fg, bg);
                expect(ratio, `${theme.key} -> ${label} (${fg} auf ${bg}): ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
            }
        });
    }
});

describe('Arena-Szenerie (3D-Hintergrund): Draw-Calls, Disposal & reduced-motion', () => {
    for (const arena of ARENAS) {
        it(`Arena ${arena.id} (${arena.name}): baut Hintergrund mit <= 30 Draw-Calls und gibt alle Geometrien/Materialien frei`, () => {
            const theme = ARENA_THEMES[arena.id];
            const scene = new THREE.Scene();
            const geos = [];
            const mats = [];

            const backdrop = buildArenaBackdrop(
                THREE,
                scene,
                (g) => { geos.push(g); return g; },
                (m) => { mats.push(m); return m; },
                theme.background
            );
            expect(backdrop).not.toBeNull();

            // Zähle alle zeichenbaren Objekte (Mesh, Points, Line)
            let drawables = 0;
            const sceneGeos = new Set();
            const sceneMats = new Set();
            backdrop.group.traverse((obj) => {
                if (obj.isMesh || obj.isPoints || obj.isLine) {
                    drawables += 1;
                    sceneGeos.add(obj.geometry);
                    sceneMats.add(obj.material);
                }
            });

            expect(drawables).toBeGreaterThan(1);
            expect(drawables).toBeLessThanOrEqual(30);

            // Jede Geometrie und jedes Material muss getrackt sein, damit beim Verlassen nichts leckt
            for (const g of sceneGeos) {
                expect(geos.includes(g)).toBe(true);
            }
            for (const m of sceneMats) {
                expect(mats.includes(m)).toBe(true);
            }

            // prefers-reduced-motion: Partikel bleiben still
            const particlesObj = backdrop.group.children.find((c) => c.isPoints);
            expect(particlesObj).toBeDefined();
            const posBefore = Float32Array.from(particlesObj.geometry.attributes.position.array);
            backdrop.update(0.5, 2.0, true);
            expect(Array.from(particlesObj.geometry.attributes.position.array)).toEqual(Array.from(posBefore));

            // Normale Bewegung: keine Fehler
            backdrop.update(0.05, 2.0, false);

            // Sauber freigeben
            geos.forEach((g) => g.dispose());
            mats.forEach((m) => m.dispose());
        });
    }
});

describe('Arena-Scene: 2D-Rückfall, Themenwechsel & Speicher nach 10 Kämpfen', () => {
    it('2D-Rückfall übernimmt Themenfarben für alle 5 Arenen und neutral ohne Fehler', () => {
        const { makeEl } = createMiniDom();
        const origDocument = globalThis.document;
        globalThis.document = { createElement: makeEl };

        try {
            const sim = createSampleBattle();
            for (const arenaId of [null, 1, 2, 3, 4, 5]) {
                const container = makeEl('div');
                const handle = mountArenaScene(container, sim, { ownSide: 'a', arenaId, force2D: true });
                const expectedTheme = getArenaTheme(arenaId);
                expect(handle.getMode()).toBe('2d');
                expect(container.dataset.arenaTheme).toBe(expectedTheme.key);
                const stage2d = container.querySelector('.arena-2d-stage');
                expect(stage2d).not.toBeNull();
                expect(stage2d.style.background).toBe(expectedTheme.cssVars['--arena-2d-bg']);
                handle.destroy();
                expect(container.dataset.arenaTheme).toBeUndefined();
            }
        } finally {
            globalThis.document = origDocument;
        }
    });

    it('Themenwechsel über 10 Kämpfe hinterlässt keine offenen Geometrien oder Reste des alten Themas', async () => {
        const { makeEl } = createMiniDom();
        const origDocument = globalThis.document;
        const origWindow = globalThis.window;
        const origRaf = globalThis.requestAnimationFrame;
        const origCancelRaf = globalThis.cancelAnimationFrame;

        globalThis.document = {
            createElement: makeEl,
            hidden: false,
            addEventListener() {},
            removeEventListener() {},
        };
        globalThis.window = { devicePixelRatio: 1, matchMedia: () => ({ matches: true }) };
        globalThis.requestAnimationFrame = () => 1;
        globalThis.cancelAnimationFrame = () => {};

        // Track every BufferGeometry created and disposed across all 10 mounts
        const liveGeometries = new Set();
        const origDispose = THREE.BufferGeometry.prototype.dispose;
        const origGeoCtorSet = new Set();

        const fakeThree = {
            ...THREE,
            WebGLRenderer: class {
                constructor() {
                    this.info = {
                        render: { calls: 0, triangles: 0 },
                        memory: { geometries: 0, textures: 0 },
                    };
                }
                setClearColor() {}
                setPixelRatio() {}
                setSize() {}
                render(scene) {
                    let calls = 0;
                    scene.traverse((obj) => {
                        if (obj.isMesh || obj.isPoints || obj.isLine) {
                            calls += 1;
                            if (obj.geometry && !origGeoCtorSet.has(obj.geometry)) {
                                origGeoCtorSet.add(obj.geometry);
                                liveGeometries.add(obj.geometry);
                                const geo = obj.geometry;
                                const prevDispose = geo.dispose.bind(geo);
                                geo.dispose = () => {
                                    liveGeometries.delete(geo);
                                    prevDispose();
                                };
                            }
                        }
                    });
                    this.info.render.calls = calls;
                    this.info.memory.geometries = liveGeometries.size;
                }
                dispose() {}
            },
        };

        try {
            const container = makeEl('div');
            const sim = createSampleBattle();
            const sequence = [1, 2, 3, 4, 5, 1, 4, 2, 5, 3];

            for (const arenaId of sequence) {
                const handle = mountArenaScene(container, sim, {
                    ownSide: 'a',
                    arenaId,
                    loadThree: () => Promise.resolve(fakeThree),
                });
                await new Promise((r) => setTimeout(r, 10));
                expect(handle.getMode()).toBe('webgl');
                expect(container.dataset.arenaTheme).toBe(`arena-${arenaId}`);
                const stats = handle.getRenderStats();
                expect(stats.calls).toBeGreaterThan(0);
                handle.destroy();
                expect(container.dataset.arenaTheme).toBeUndefined();
                expect(liveGeometries.size).toBe(0);
            }
        } finally {
            THREE.BufferGeometry.prototype.dispose = origDispose;
            globalThis.document = origDocument;
            globalThis.window = origWindow;
            globalThis.requestAnimationFrame = origRaf;
            globalThis.cancelAnimationFrame = origCancelRaf;
        }
    });
});
