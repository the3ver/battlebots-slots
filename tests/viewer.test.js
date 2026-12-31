import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as REAL_THREE from '../js/vendor/three.module.min.js';

function createMockEnvironment(options = {}) {
    const maxTextureSize = options.maxTextureSize ?? 4096;
    const maxViewportDims = options.maxViewportDims ?? maxTextureSize;
    const docListeners = new Map();
    const winListeners = new Map();
    const mediaListeners = new Set();
    const observers = [];
    const renderers = [];
    const callLog = [];
    let rafSeq = 0;
    const activeRafs = new Map();
    let glContextLost = false;
    let onRenderHook = null;

    function createMockElement(tag = 'div', connected = true, size = { width: 160, height: 160 }) {
        const children = [];
        const attrs = new Map();
        const elListeners = new Map();
        let currentSize = { width: size.width, height: size.height };
        let ctx2d = null;
        let ctxGl = null;
        const el = {
            tagName: tag.toUpperCase(),
            className: '',
            style: {},
            dataset: {},
            children,
            parentNode: null,
            isConnected: connected,
            get clientWidth() { return currentSize.width; },
            get clientHeight() { return currentSize.height; },
            setSizeForTest(w, h) {
                currentSize = { width: w, height: h };
            },
            width: 0,
            height: 0,
            listeners: elListeners,
            addEventListener: vi.fn((ev, fn) => {
                if (!elListeners.has(ev)) elListeners.set(ev, new Set());
                elListeners.get(ev).add(fn);
            }),
            removeEventListener: vi.fn((ev, fn) => {
                elListeners.get(ev)?.delete(fn);
            }),
            dispatchEvent(ev) {
                const fns = elListeners.get(ev.type);
                if (fns) {
                    for (const fn of [...fns]) fn(ev);
                }
            },
            setAttribute(k, v) { attrs.set(k, v); },
            getAttribute(k) { return attrs.get(k) ?? null; },
            getBoundingClientRect() { return { width: currentSize.width, height: currentSize.height }; },
            appendChild(child) {
                child.parentNode = el;
                children.push(child);
                return child;
            },
            removeChild(child) {
                const idx = children.indexOf(child);
                if (idx >= 0) {
                    children.splice(idx, 1);
                    child.parentNode = null;
                }
                return child;
            },
            getContext(type) {
                if (type === '2d') {
                    if (!ctx2d) {
                        ctx2d = {
                            clearRect: vi.fn(),
                            drawImage: vi.fn(() => {
                                callLog.push('drawImage');
                            }),
                        };
                    }
                    return ctx2d;
                }
                if (type === 'webgl2' || type === 'webgl') {
                    if (!ctxGl) {
                        const loseContext = vi.fn();
                        ctxGl = {
                            MAX_TEXTURE_SIZE: 0x0D33,
                            MAX_VIEWPORT_DIMS: 0x0D3A,
                            DEPTH_BITS: 0x0D56,
                            RENDERER: 0x1F01,
                            isContextLost: vi.fn(() => glContextLost),
                            getParameter: vi.fn((param) => {
                                if (param === 0x0D33) return maxTextureSize;
                                if (param === 0x0D3A) return new Int32Array([maxViewportDims, maxViewportDims]);
                                if (param === 0x0D56) return 24;
                                if (param === 0x1F01) return 'MockGPU';
                                return 0;
                            }),
                            getExtension: vi.fn((name) => (name === 'WEBGL_lose_context' ? { loseContext } : null)),
                            __loseContext: loseContext,
                        };
                    }
                    return ctxGl;
                }
                return null;
            },
        };
        return el;
    }

    const mockMediaQuery = {
        matches: false,
        addEventListener: vi.fn((ev, fn) => {
            if (ev === 'change') mediaListeners.add(fn);
        }),
        removeEventListener: vi.fn((ev, fn) => {
            if (ev === 'change') mediaListeners.delete(fn);
        }),
    };

    const mockDocument = {
        hidden: false,
        createElement: vi.fn((tag) => createMockElement(tag, true)),
        addEventListener: vi.fn((ev, fn) => {
            if (!docListeners.has(ev)) docListeners.set(ev, new Set());
            docListeners.get(ev).add(fn);
        }),
        removeEventListener: vi.fn((ev, fn) => {
            docListeners.get(ev)?.delete(fn);
        }),
    };

    const mockWindow = {
        devicePixelRatio: 1,
        matchMedia: vi.fn(() => mockMediaQuery),
        addEventListener: vi.fn((ev, fn) => {
            if (!winListeners.has(ev)) winListeners.set(ev, new Set());
            winListeners.get(ev).add(fn);
        }),
        removeEventListener: vi.fn((ev, fn) => {
            winListeners.get(ev)?.delete(fn);
        }),
        dispatchEvent(ev) {
            const fns = winListeners.get(ev.type);
            if (fns) {
                for (const fn of [...fns]) fn(ev);
            }
        },
    };

    class MockIntersectionObserver {
        constructor(cb) {
            this.cb = cb;
            this.observed = new Set();
            this.disconnected = false;
            observers.push(this);
        }
        observe(target) {
            this.observed.add(target);
        }
        unobserve(target) {
            this.observed.delete(target);
        }
        disconnect() {
            this.disconnected = true;
            this.observed.clear();
        }
    }

    function createMockThree() {
        class MockWebGLRenderer {
            constructor(opts = {}) {
                this.domElement = opts.canvas;
                this._context = opts.context;
                this.disposed = false;
                this.dispose = vi.fn(() => { this.disposed = true; });
                this.setClearColor = vi.fn();
                this.setPixelRatio = vi.fn();
                this.setSize = vi.fn((w, h) => {
                    callLog.push('setSize');
                    if (this.domElement) {
                        this.domElement.width = w;
                        this.domElement.height = h;
                    }
                });
                this.setViewport = vi.fn();
                this.setScissor = vi.fn();
                this.setScissorTest = vi.fn();
                this.clear = vi.fn();
                this.render = vi.fn(() => {
                    callLog.push('render');
                    if (onRenderHook) onRenderHook();
                });
                this.getContext = vi.fn(() => this._context);
                renderers.push(this);
            }
        }
        return {
            ...REAL_THREE,
            WebGLRenderer: MockWebGLRenderer,
        };
    }

    const requestAnimationFrame = vi.fn((cb) => {
        const id = ++rafSeq;
        activeRafs.set(id, cb);
        return id;
    });
    const cancelAnimationFrame = vi.fn((id) => {
        activeRafs.delete(id);
    });

    function flushNextRaf(now = 100) {
        const first = activeRafs.entries().next();
        if (first.done) return false;
        const [id, cb] = first.value;
        activeRafs.delete(id);
        cb(now);
        return true;
    }

    vi.stubGlobal('document', mockDocument);
    vi.stubGlobal('window', mockWindow);
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame);
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame);

    return {
        createMockElement,
        createMockThree,
        docListeners,
        winListeners,
        mockWindow,
        mediaListeners,
        mockMediaQuery,
        observers,
        renderers,
        activeRafs,
        callLog,
        flushNextRaf,
        setContextLost(val) { glContextLost = val; },
        setOnRenderHook(fn) { onRenderHook = fn; },
    };
}

describe('3D-Viewer Lebenszyklus & Nebenläufigkeit (js/models/viewer.js)', () => {
    let env;

    beforeEach(() => {
        vi.resetModules();
        env = createMockEnvironment();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.doUnmock('../js/vendor/three.module.min.js');
        vi.doUnmock('../js/models/factory.js');
    });

    it('baut beim letzten unmount() Renderer, Kontext, Listener und Observer ab und erlaubt erneutes mountPart()', async () => {
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);

        const { mountPart } = await import('../js/models/viewer.js');
        const el1 = env.createMockElement('div', true);
        const el2 = env.createMockElement('div', true);

        const h1 = await mountPart(el1, 'wpn001', { mode: 'fest' });
        const h2 = await mountPart(el2, 'arm001', { mode: 'hologramm' });
        expect(h1.ok).toBe(true);
        expect(h2.ok).toBe(true);
        expect(env.renderers).toHaveLength(1);
        expect(env.observers).toHaveLength(1);
        expect(env.docListeners.get('visibilitychange')?.size).toBe(1);
        expect(env.mediaListeners.size).toBe(1);

        // Erstes unmount baut gemeinsame Ressourcen noch nicht ab
        h1.unmount();
        expect(env.renderers[0].dispose).not.toHaveBeenCalled();
        expect(env.observers[0].disconnected).toBe(false);

        // Letztes unmount baut alles ab
        h2.unmount();
        expect(env.renderers[0].dispose).toHaveBeenCalledTimes(1);
        expect(env.renderers[0].getContext().__loseContext).toHaveBeenCalledTimes(1);
        expect(env.observers[0].disconnected).toBe(true);
        expect(env.docListeners.get('visibilitychange')?.size ?? 0).toBe(0);
        expect(env.mediaListeners.size).toBe(0);
        expect(env.activeRafs.size).toBe(0);
        expect(el1.children).toHaveLength(0);
        expect(el2.children).toHaveLength(0);

        // Danach funktioniert ein neues mountPart() wieder normal
        const el3 = env.createMockElement('div', true);
        const h3 = await mountPart(el3, 'leg001', { mode: 'fest' });
        expect(h3.ok).toBe(true);
        expect(env.renderers).toHaveLength(2);
        expect(env.flushNextRaf(100)).toBe(true);
        expect(env.renderers[1].render).toHaveBeenCalled();
        expect(env.observers).toHaveLength(2);
        expect(env.docListeners.get('visibilitychange')?.size).toBe(1);
        expect(env.mediaListeners.size).toBe(1);
        expect(el3.children).toHaveLength(1);

        h3.unmount();
    });

    it('Doppel-Mount auf demselben Element (nacheinander) lässt höchstens ein Canvas und baut die ältere Instanz ab', async () => {
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true);

        const h1 = await mountPart(el, 'wpn001', { mode: 'fest' });
        expect(h1.ok).toBe(true);
        expect(el.children).toHaveLength(1);
        const firstCanvas = el.children[0];

        const h2 = await mountPart(el, 'wpn002', { mode: 'hologramm' });
        expect(h2.ok).toBe(true);
        expect(el.children).toHaveLength(1);
        expect(el.children[0]).not.toBe(firstCanvas);

        // Nachträgliches h1.unmount() darf die neue Instanz nicht entfernen
        h1.unmount();
        expect(el.children).toHaveLength(1);

        h2.unmount();
        expect(el.children).toHaveLength(0);
        expect(env.renderers[0].dispose).toHaveBeenCalledTimes(1);
    });

    it('gleichzeitiger Doppel-Mount auf demselben Element: letzter Aufruf gewinnt, höchstens ein Canvas', async () => {
        const mockThree = env.createMockThree();
        let resolveThree;
        const threeDeferred = new Promise((res) => { resolveThree = res; });
        vi.doMock('../js/vendor/three.module.min.js', () => threeDeferred);

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true);

        const p1 = mountPart(el, 'wpn001', { mode: 'fest' });
        const p2 = mountPart(el, 'wpn002', { mode: 'hologramm' });

        resolveThree(mockThree);
        const [h1, h2] = await Promise.all([p1, p2]);

        expect(h1.ok).toBe(false);
        expect(h2.ok).toBe(true);
        expect(el.children).toHaveLength(1);

        h2.unmount();
        expect(el.children).toHaveLength(0);
    });

    it('wird das Element während des Ladens entfernt, wird nicht gemountet', async () => {
        const mockThree = env.createMockThree();
        let resolveThree;
        const threeDeferred = new Promise((res) => { resolveThree = res; });
        vi.doMock('../js/vendor/three.module.min.js', () => threeDeferred);

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true);

        const p = mountPart(el, 'wpn001', { mode: 'fest' });
        el.isConnected = false;

        resolveThree(mockThree);
        const h = await p;

        expect(h.ok).toBe(false);
        expect(el.children).toHaveLength(0);
        expect(env.renderers).toHaveLength(0);
    });

    it('unmount() während des Ladens bricht das Mounten ab', async () => {
        const mockThree = env.createMockThree();
        let resolveThree;
        const threeDeferred = new Promise((res) => { resolveThree = res; });
        vi.doMock('../js/vendor/three.module.min.js', () => threeDeferred);

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true);

        const p = mountPart(el, 'wpn001', { mode: 'fest' });
        expect(typeof p.unmount).toBe('function');
        p.unmount();

        resolveThree(mockThree);
        const h = await p;

        expect(h.ok).toBe(false);
        expect(el.children).toHaveLength(0);
        expect(env.renderers).toHaveLength(0);
    });

    it('setzt threePromise nach einem Ladefehler zurück und nutzt für den nächsten Versuch eine neue URL', async () => {
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => Promise.reject(new Error('network error')));
        vi.doMock('../js/vendor/three.module.min.js?retry=2', () => Promise.resolve(mockThree));

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true);

        const first = await mountPart(el, 'wpn001', { mode: 'fest' });
        expect(first.ok).toBe(false);
        expect(first.reason).toBe('load-error');

        const second = await mountPart(el, 'wpn001', { mode: 'fest' });
        expect(second.ok).toBe(true);
        expect(el.children).toHaveLength(1);

        second.unmount();
    });

    it('räumt gemeinsame Ressourcen auf, wenn createPartModel wirft', async () => {
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);
        vi.doMock('../js/models/factory.js', () => ({
            hasPartModel: () => true,
            createPartModel: () => {
                throw new Error('broken recipe');
            },
        }));

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true);

        const res = await mountPart(el, 'wpn001', { mode: 'fest' });
        expect(res.ok).toBe(false);
        expect(res.reason).toBe('model-error');
        expect(el.children).toHaveLength(0);
        expect(env.renderers).toHaveLength(1);
        expect(env.renderers[0].dispose).toHaveBeenCalledTimes(1);
        expect(env.renderers[0].getContext().__loseContext).toHaveBeenCalledTimes(1);
    });

    it('räumt Modell und gemeinsame Ressourcen auf, wenn createViewerRig wirft', async () => {
        const mockThree = env.createMockThree();
        const disposeSpy = vi.fn();
        vi.doMock('../js/vendor/three.module.min.js', () => ({
            ...mockThree,
            Box3: class BrokenBox3 {
                setFromObject() {
                    throw new Error('rig failure');
                }
            },
        }));
        vi.doMock('../js/models/factory.js', () => ({
            hasPartModel: () => true,
            createPartModel: () => ({
                group: new mockThree.Group(),
                dispose: disposeSpy,
                update: vi.fn(),
                setMode: vi.fn(),
            }),
        }));

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true);

        const res = await mountPart(el, 'wpn001', { mode: 'fest' });
        expect(res.ok).toBe(false);
        expect(res.reason).toBe('model-error');
        expect(disposeSpy).toHaveBeenCalledTimes(1);
        expect(el.children).toHaveLength(0);
        expect(env.renderers).toHaveLength(1);
        expect(env.renderers[0].dispose).toHaveBeenCalledTimes(1);
        expect(env.renderers[0].getContext().__loseContext).toHaveBeenCalledTimes(1);
    });

    it('zeichnet je Frame zuerst alle sichtbaren Karten in den Atlas und kopiert danach erst alle heraus', async () => {
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);

        const { mountPart } = await import('../js/models/viewer.js');
        const el1 = env.createMockElement('div', true, { width: 160, height: 160 });
        const el2 = env.createMockElement('div', true, { width: 64, height: 64 });
        const el3 = env.createMockElement('div', true, { width: 128, height: 128 });

        const h1 = await mountPart(el1, 'wpn001', { mode: 'fest' });
        const h2 = await mountPart(el2, 'arm001', { mode: 'hologramm' });
        const h3 = await mountPart(el3, 'leg001', { mode: 'fest' });

        // Call-Log für den eigentlichen Animationsframe zurücksetzen
        env.callLog.length = 0;
        expect(env.flushNextRaf(100)).toBe(true);

        const renderAndCopy = env.callLog.filter((op) => op === 'render' || op === 'drawImage');
        expect(renderAndCopy).toEqual([
            'render', 'render', 'render',
            'drawImage', 'drawImage', 'drawImage',
        ]);

        // Kein setSize zwischen zwei render()-Aufrufen oder zwischen render() und drawImage()
        const firstRenderIdx = env.callLog.indexOf('render');
        const setSizeAfterFirstRender = env.callLog.slice(firstRenderIdx).filter((op) => op === 'setSize');
        expect(setSizeAfterFirstRender).toEqual([]);

        // Zweiter Frame bei gleichen Größen braucht überhaupt kein setSize mehr
        env.callLog.length = 0;
        expect(env.flushNextRaf(116)).toBe(true);
        expect(env.callLog.filter((op) => op === 'setSize')).toEqual([]);
        expect(env.callLog.filter((op) => op === 'render' || op === 'drawImage')).toEqual([
            'render', 'render', 'render',
            'drawImage', 'drawImage', 'drawImage',
        ]);

        h1.unmount();
        h2.unmount();
        h3.unmount();
    });

    it.each([
        ['normal', false],
        ['prefers-reduced-motion', true],
    ])('6 gleichzeitige mounts und 6 setMode ergeben genau einen Durchgang je Frame (%s)', async (_label, reducedMotion) => {
        env.mockMediaQuery.matches = reducedMotion;
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);

        const { mountPart } = await import('../js/models/viewer.js');
        const parts = ['wpn001', 'arm001', 'leg001', 'pwr002', 'wpn009', 'tool002'];
        const elements = parts.map((_, i) => env.createMockElement('div', true, {
            width: 64 + (i % 3) * 32,
            height: 64 + (i % 3) * 32,
        }));

        // 6 gleichzeitige Mounts: kein sofortiges render/drawImage, Symbol bleibt bis zum ersten Frame sichtbar
        const handles = await Promise.all(
            parts.map((id, i) => mountPart(elements[i], id, { mode: i % 2 === 0 ? 'fest' : 'hologramm' }))
        );
        expect(handles.every((h) => h.ok)).toBe(true);
        expect(env.callLog.filter((op) => op === 'render' || op === 'drawImage')).toEqual([]);
        expect(elements.every((el) => el.dataset.partRendered !== 'true')).toBe(true);
        expect(env.activeRafs.size).toBe(1);

        // Ein Frame zeichnet alle 6 in einem einzigen Atlas-Durchgang
        expect(env.flushNextRaf(100)).toBe(true);
        expect(env.callLog.filter((op) => op === 'render' || op === 'drawImage')).toEqual([
            'render', 'render', 'render', 'render', 'render', 'render',
            'drawImage', 'drawImage', 'drawImage', 'drawImage', 'drawImage', 'drawImage',
        ]);
        expect(elements.every((el) => el.dataset.partRendered === 'true')).toBe(true);
        expect(env.activeRafs.size).toBe(reducedMotion ? 0 : 1);

        // 6 gleichzeitige setMode()-Aufrufe: wieder kein sofortiges Zeichnen, sondern 1 Durchgang im nächsten Frame
        env.callLog.length = 0;
        for (const h of handles) {
            h.setMode('hologramm');
        }
        expect(env.callLog.filter((op) => op === 'render' || op === 'drawImage')).toEqual([]);
        expect(env.activeRafs.size).toBe(1);

        expect(env.flushNextRaf(116)).toBe(true);
        expect(env.callLog.filter((op) => op === 'render' || op === 'drawImage')).toEqual([
            'render', 'render', 'render', 'render', 'render', 'render',
            'drawImage', 'drawImage', 'drawImage', 'drawImage', 'drawImage', 'drawImage',
        ]);
        expect(env.activeRafs.size).toBe(reducedMotion ? 0 : 1);

        for (const h of handles) h.unmount();
    });

    it.each([
        ['normal', false],
        ['prefers-reduced-motion', true],
    ])('Kontextverlust wischt keine Karten leer, zeigt 2D-Symbol wieder und zeichnet nach Restore neu (%s)', async (_label, reducedMotion) => {
        env.mockMediaQuery.matches = reducedMotion;
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);

        const { mountPart } = await import('../js/models/viewer.js');
        const el1 = env.createMockElement('div', true, { width: 128, height: 128 });
        const el2 = env.createMockElement('div', true, { width: 96, height: 96 });

        const h1 = await mountPart(el1, 'wpn001', { mode: 'fest' });
        const h2 = await mountPart(el2, 'arm001', { mode: 'hologramm' });
        expect(env.flushNextRaf(100)).toBe(true);
        expect(el1.dataset.partRendered).toBe('true');
        expect(el2.dataset.partRendered).toBe('true');

        const ctx1 = el1.children[0].getContext('2d');
        const ctx2 = el2.children[0].getContext('2d');
        const sharedCanvas = env.renderers[0].domElement;
        ctx1.clearRect.mockClear();
        ctx1.drawImage.mockClear();
        ctx2.clearRect.mockClear();
        ctx2.drawImage.mockClear();
        env.renderers[0].render.mockClear();

        // WebGL-Kontextverlust simulieren
        env.setContextLost(true);
        const lostEvent = { type: 'webglcontextlost', preventDefault: vi.fn() };
        sharedCanvas.dispatchEvent(lostEvent);

        expect(lostEvent.preventDefault).toHaveBeenCalledTimes(1);
        expect(ctx1.clearRect).not.toHaveBeenCalled();
        expect(ctx1.drawImage).not.toHaveBeenCalled();
        expect(ctx2.clearRect).not.toHaveBeenCalled();
        expect(ctx2.drawImage).not.toHaveBeenCalled();
        expect(el1.dataset.partRendered).toBeUndefined();
        expect(el2.dataset.partRendered).toBeUndefined();
        expect(env.activeRafs.size).toBe(0);

        // Während Kontextverlust darf weder setMode noch ein Frame zeichnen oder leerwischen
        h1.setMode('hologramm');
        expect(env.activeRafs.size).toBe(0);
        expect(env.renderers[0].render).not.toHaveBeenCalled();

        // Wiederherstellung: alle sichtbaren Karten werden neu gezeichnet (auch bei reduced-motion)
        env.setContextLost(false);
        sharedCanvas.dispatchEvent({ type: 'webglcontextrestored' });
        expect(env.activeRafs.size).toBe(1);

        expect(env.flushNextRaf(200)).toBe(true);
        expect(env.renderers[0].render).toHaveBeenCalledTimes(2);
        expect(ctx1.drawImage).toHaveBeenCalledTimes(1);
        expect(ctx2.drawImage).toHaveBeenCalledTimes(1);
        expect(el1.dataset.partRendered).toBe('true');
        expect(el2.dataset.partRendered).toBe('true');

        h1.unmount();
        h2.unmount();
        expect(sharedCanvas.listeners.get('webglcontextlost')?.size ?? 0).toBe(0);
        expect(sharedCanvas.listeners.get('webglcontextrestored')?.size ?? 0).toBe(0);
    });

    it('Kontextverlust mitten im renderBatch markiert keine leere Karte als fertig und wischt nichts leer', async () => {
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);

        const { mountPart } = await import('../js/models/viewer.js');
        const el1 = env.createMockElement('div', true, { width: 128, height: 128 });
        const el2 = env.createMockElement('div', true, { width: 128, height: 128 });

        const h1 = await mountPart(el1, 'wpn001', { mode: 'fest' });
        const h2 = await mountPart(el2, 'arm001', { mode: 'hologramm' });

        // Kontext geht direkt nach dem ersten render()-Aufruf verloren
        let renderCount = 0;
        env.setOnRenderHook(() => {
            renderCount += 1;
            if (renderCount === 1) {
                env.setContextLost(true);
            }
        });

        expect(env.flushNextRaf(100)).toBe(true);

        const ctx1 = el1.children[0].getContext('2d');
        const ctx2 = el2.children[0].getContext('2d');
        expect(ctx1.clearRect).not.toHaveBeenCalled();
        expect(ctx1.drawImage).not.toHaveBeenCalled();
        expect(ctx2.clearRect).not.toHaveBeenCalled();
        expect(ctx2.drawImage).not.toHaveBeenCalled();
        expect(el1.dataset.partRendered).toBeUndefined();
        expect(el2.dataset.partRendered).toBeUndefined();
        expect(env.activeRafs.size).toBe(0);

        h1.unmount();
        h2.unmount();
    });

    it('packAtlasCells hält bei kleinem MAX_TEXTURE_SIZE (256/512) gerade Koordinaten und Atlas-Grenzen ein', async () => {
        vi.resetModules();
        env = createMockEnvironment({ maxTextureSize: 512 });
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);
        vi.doMock('../js/models/factory.js', () => ({
            hasPartModel: () => true,
            createPartModel: () => ({
                group: new mockThree.Group(),
                dispose: vi.fn(),
                update: vi.fn(),
                setMode: vi.fn(),
            }),
        }));

        let { mountPart } = await import('../js/models/viewer.js');
        // 20 Karten à 130x130 bei MAX_TEXTURE_SIZE=512 erzwingen scale < 1
        const elements512 = Array.from({ length: 20 }, () => env.createMockElement('div', true, { width: 130, height: 130 }));
        const handles512 = await Promise.all(elements512.map((el) => mountPart(el, 'wpn001', { mode: 'fest' })));
        expect(env.flushNextRaf(100)).toBe(true);

        const renderer512 = env.renderers[0];
        const [atlasW512, atlasH512] = renderer512.setSize.mock.calls.at(-1);
        expect(atlasW512).toBeLessThanOrEqual(512);
        expect(atlasH512).toBeLessThanOrEqual(512);
        expect(atlasW512 % 2).toBe(0);
        expect(atlasH512 % 2).toBe(0);

        // setViewport-Aufrufe ab Index 1 sind die Zellen-Viewports
        const cellViewports512 = renderer512.setViewport.mock.calls.slice(1);
        expect(cellViewports512).toHaveLength(20);
        for (const [x, glY, w, h] of cellViewports512) {
            expect(x % 2).toBe(0);
            expect(glY % 2).toBe(0);
            expect(w % 2).toBe(0);
            expect(h % 2).toBe(0);
            expect(glY).toBeGreaterThanOrEqual(0);
            expect(x + w).toBeLessThanOrEqual(atlasW512);
            expect(glY + h).toBeLessThanOrEqual(atlasH512);
        }
        for (const h of handles512) h.unmount();

        // Überlauf-Fall: 220 Karten bei MAX_TEXTURE_SIZE=256 (selbst bei scale=0.1 passen nicht alle)
        vi.resetModules();
        env = createMockEnvironment({ maxTextureSize: 256 });
        const mockThree256 = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree256);
        vi.doMock('../js/models/factory.js', () => ({
            hasPartModel: () => true,
            createPartModel: () => ({
                group: new mockThree256.Group(),
                dispose: vi.fn(),
                update: vi.fn(),
                setMode: vi.fn(),
            }),
        }));

        ({ mountPart } = await import('../js/models/viewer.js'));
        const elements256 = Array.from({ length: 220 }, () => env.createMockElement('div', true, { width: 128, height: 128 }));
        const handles256 = await Promise.all(elements256.map((el) => mountPart(el, 'wpn001', { mode: 'fest' })));
        expect(env.flushNextRaf(100)).toBe(true);

        const renderer256 = env.renderers[0];
        const [atlasW256, atlasH256] = renderer256.setSize.mock.calls.at(-1);
        expect(atlasW256).toBeLessThanOrEqual(256);
        expect(atlasH256).toBeLessThanOrEqual(256);
        expect(atlasW256 % 2).toBe(0);
        expect(atlasH256 % 2).toBe(0);

        const cellViewports256 = renderer256.setViewport.mock.calls.slice(1);
        expect(cellViewports256.length).toBeGreaterThan(0);
        for (const [x, glY, w, h] of cellViewports256) {
            expect(x % 2).toBe(0);
            expect(glY % 2).toBe(0);
            expect(w % 2).toBe(0);
            expect(h % 2).toBe(0);
            expect(glY).toBeGreaterThanOrEqual(0);
            expect(x + w).toBeLessThanOrEqual(atlasW256);
            expect(glY + h).toBeLessThanOrEqual(atlasH256);
        }
        for (const el of elements256) {
            const ctx = el.children[0].getContext('2d');
            for (const call of ctx.drawImage.mock.calls) {
                const [, sx, sy, sw, sh] = call;
                expect(sx + sw).toBeLessThanOrEqual(atlasW256);
                expect(sy + sh).toBeLessThanOrEqual(atlasH256);
            }
        }
        for (const h of handles256) h.unmount();

        // Rand ohne Abschluss-Pad: 2 Karten à 128px in MAX_TEXTURE_SIZE=258 (128 + 2 + 128 = 258) passen unskaliert
        vi.resetModules();
        env = createMockEnvironment({ maxTextureSize: 258 });
        const mockThreeEdge = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThreeEdge);
        vi.doMock('../js/models/factory.js', () => ({
            hasPartModel: () => true,
            createPartModel: () => ({
                group: new mockThreeEdge.Group(),
                dispose: vi.fn(),
                update: vi.fn(),
                setMode: vi.fn(),
            }),
        }));

        ({ mountPart } = await import('../js/models/viewer.js'));
        const edgeA = env.createMockElement('div', true, { width: 128, height: 128 });
        const edgeB = env.createMockElement('div', true, { width: 128, height: 128 });
        const hEdgeA = await mountPart(edgeA, 'wpn001', { mode: 'fest' });
        const hEdgeB = await mountPart(edgeB, 'wpn001', { mode: 'fest' });
        expect(env.flushNextRaf(100)).toBe(true);

        const edgeViewports = env.renderers[0].setViewport.mock.calls.slice(1);
        expect(edgeViewports).toHaveLength(2);
        for (const [, , w, h] of edgeViewports) {
            expect(w).toBe(128);
            expect(h).toBe(128);
        }
        hEdgeA.unmount();
        hEdgeB.unmount();
    });

    it('unter prefers-reduced-motion löst window-resize ein Neuzeichnen mit aktualisierter Canvas-Größe aus', async () => {
        env.mockMediaQuery.matches = true;
        const mockThree = env.createMockThree();
        vi.doMock('../js/vendor/three.module.min.js', () => mockThree);

        const { mountPart } = await import('../js/models/viewer.js');
        const el = env.createMockElement('div', true, { width: 160, height: 160 });
        const h = await mountPart(el, 'wpn001', { mode: 'fest' });

        expect(env.flushNextRaf(100)).toBe(true);
        expect(el.children[0].width).toBe(160);
        expect(el.children[0].height).toBe(160);
        expect(env.activeRafs.size).toBe(0);

        env.callLog.length = 0;
        el.setSizeForTest(200, 120);
        env.mockWindow.dispatchEvent({ type: 'resize' });

        expect(env.activeRafs.size).toBe(1);
        expect(env.flushNextRaf(200)).toBe(true);
        expect(el.children[0].width).toBe(200);
        expect(el.children[0].height).toBe(120);
        expect(env.callLog.filter((op) => op === 'render' || op === 'drawImage')).toEqual(['render', 'drawImage']);
        expect(env.activeRafs.size).toBe(0);

        h.unmount();
        expect(env.winListeners.get('resize')?.size ?? 0).toBe(0);
    });
});
