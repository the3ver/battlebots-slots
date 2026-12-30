import { describe, it, expect, vi } from 'vitest';
import { createPartViewerManager } from '../js/ui/partViewerManager.js';

function createFakeHost(className = 'part-preview', title = '') {
    const attrs = new Map();
    if (title) attrs.set('title', title);
    const host = {
        className,
        dataset: {},
        isConnected: true,
        replacedWith: null,
        getAttribute: (k) => attrs.get(k) ?? null,
        setAttribute: (k, v) => attrs.set(k, v),
        replaceWith(node) {
            this.replacedWith = node;
        },
    };
    return host;
}

function flushMicrotasks() {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('partViewerManager (js/ui/partViewerManager.js)', () => {
    it('lädt das Modell-Modul erst beim ersten attach() (lazy)', async () => {
        const loadModels = vi.fn(async () => ({
            mountPart: vi.fn(() => {
                const p = Promise.resolve({ ok: true, unmount: vi.fn() });
                p.unmount = vi.fn();
                return p;
            }),
        }));

        const mgr = createPartViewerManager({ loadModels });
        expect(loadModels).not.toHaveBeenCalled();

        const container = { id: 'market-items' };
        const host = createFakeHost();
        mgr.beginRender(container);
        mgr.attach(container, host, { key: 'wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);

        expect(loadModels).toHaveBeenCalledTimes(1);
        await flushMicrotasks();
        expect(host.dataset.mountState).toBe('ok');
        expect(host.dataset.partMode).toBe('hologramm');
        expect(mgr.getActiveCount(container)).toBe(1);
    });

    it('übernimmt unveränderte Hosts beim Neuzeichnen ohne unmount/remount und baut entfernte ab', async () => {
        const handles = [];
        const mountPart = vi.fn((el, partId, opts) => {
            const handle = { ok: true, partId, mode: opts.mode, unmount: vi.fn() };
            handles.push(handle);
            const p = Promise.resolve(handle);
            p.unmount = vi.fn();
            return p;
        });
        const mgr = createPartViewerManager({ loadModels: async () => ({ mountPart }) });
        const container = { id: 'market-items' };

        // 1. Initiales Rendern mit 2 Teilen
        const hostA = createFakeHost('part-preview', 'Waffe');
        const hostB = createFakeHost('part-preview', 'Panzerung');
        mgr.beginRender(container);
        mgr.attach(container, hostA, { key: 'wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.attach(container, hostB, { key: 'arm001:0', partId: 'arm001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();

        expect(mountPart).toHaveBeenCalledTimes(2);
        expect(mgr.getActiveCount(container)).toBe(2);

        // 2. Filtern: nur wpn001 bleibt -> hostA wird wiederverwendet, hostB abgebaut
        const placeholderA = createFakeHost('part-preview updated', 'Waffe');
        mgr.beginRender(container);
        mgr.attach(container, placeholderA, { key: 'wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();

        expect(mountPart).toHaveBeenCalledTimes(2); // Kein neues mountPart für wpn001!
        expect(placeholderA.replacedWith).toBe(hostA);
        expect(hostA.className).toBe('part-preview updated');
        expect(handles[0].unmount).not.toHaveBeenCalled();
        expect(handles[1].unmount).toHaveBeenCalledTimes(1);
        expect(mgr.getActiveCount(container)).toBe(1);
    });

    it('baut laufende Mounts ab, wenn unmountContainer vor Abschluss des Ladens aufgerufen wird', async () => {
        let resolveModels;
        const modelsDeferred = new Promise((res) => { resolveModels = res; });
        const mountPart = vi.fn();
        const mgr = createPartViewerManager({ loadModels: () => modelsDeferred });
        const container = { id: 'market-items' };
        const host = createFakeHost();

        mgr.beginRender(container);
        mgr.attach(container, host, { key: 'wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);

        // Container wird abgebaut, bevor das Modul fertig geladen ist
        mgr.unmountContainer(container);
        expect(mgr.getActiveCount(container)).toBe(0);

        resolveModels({ mountPart });
        await flushMicrotasks();

        expect(mountPart).not.toHaveBeenCalled();
    });

    it('ruft promise.unmount() auf, wenn unmountContainer während eines laufenden mountPart() aufgerufen wird', async () => {
        let resolveMount;
        const promiseUnmount = vi.fn();
        const handleUnmount = vi.fn();
        const mountPart = vi.fn(() => {
            const p = new Promise((res) => { resolveMount = res; });
            p.unmount = promiseUnmount;
            return p;
        });
        const mgr = createPartViewerManager({ loadModels: async () => ({ mountPart }) });
        const container = { id: 'workshop-slots' };
        const host = createFakeHost();

        mgr.beginRender(container);
        mgr.attach(container, host, { key: 'slot:L-Arm:1', partId: 'wpn001', mode: 'fest' });
        mgr.endRender(container);
        await flushMicrotasks();

        expect(mountPart).toHaveBeenCalledTimes(1);
        mgr.unmountContainer(container);
        expect(promiseUnmount).toHaveBeenCalledTimes(1);

        // Selbst wenn mountPart danach noch ein Handle liefert, wird es sofort abgebaut
        resolveMount({ ok: true, unmount: handleUnmount });
        await flushMicrotasks();
        expect(handleUnmount).toHaveBeenCalledTimes(1);
    });

    it('setzt data-mount-state auf fallback bei WebGL-Ausfall oder Ladefehler und erlaubt Retry nach Ladefehler', async () => {
        let attempt = 0;
        const loadModels = vi.fn(() => {
            attempt += 1;
            if (attempt === 1) {
                return Promise.reject(new Error('network down'));
            }
            return Promise.resolve({
                mountPart: vi.fn(() => {
                    const p = Promise.resolve({ ok: false, reason: 'webgl-unavailable', unmount: vi.fn() });
                    p.unmount = vi.fn();
                    return p;
                }),
            });
        });

        const mgr = createPartViewerManager({ loadModels });
        const container = { id: 'market-items' };

        const host1 = createFakeHost();
        mgr.beginRender(container);
        mgr.attach(container, host1, { key: 'wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();
        expect(host1.dataset.mountState).toBe('fallback');

        // Zweiter Versuch nach Ladefehler lädt erneut und setzt bei webgl-unavailable ebenfalls fallback
        const host2 = createFakeHost();
        mgr.beginRender(container);
        mgr.attach(container, host2, { key: 'arm001:0', partId: 'arm001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();
        expect(loadModels).toHaveBeenCalledTimes(2);
        expect(host2.dataset.mountState).toBe('fallback');
    });

    it('übernimmt fallback-Einträge nach load-error nicht und versucht denselben Key beim Neuzeichnen erneut', async () => {
        let attempt = 0;
        const mountPart = vi.fn(() => {
            attempt += 1;
            const handle = attempt === 1
                ? { ok: false, reason: 'load-error', unmount: vi.fn() }
                : { ok: true, unmount: vi.fn() };
            const p = Promise.resolve(handle);
            p.unmount = vi.fn();
            return p;
        });
        const mgr = createPartViewerManager({ loadModels: async () => ({ mountPart }) });
        const container = { id: 'market-items' };

        const host1 = createFakeHost();
        mgr.beginRender(container);
        mgr.attach(container, host1, { key: 'market:wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();
        expect(host1.dataset.mountState).toBe('fallback');

        // Neuzeichnen mit demselben Key -> darf nicht übernommen werden, muss erneut mountPart aufrufen
        const host2 = createFakeHost();
        mgr.beginRender(container);
        mgr.attach(container, host2, { key: 'market:wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();
        expect(mountPart).toHaveBeenCalledTimes(2);
        expect(host2.replacedWith).toBeNull();
        expect(host2.dataset.mountState).toBe('ok');
    });

    it('behält fallback-Einträge bei webgl-unavailable ohne Dauerversuche beim Neuzeichnen', async () => {
        const mountPart = vi.fn(() => {
            const p = Promise.resolve({ ok: false, reason: 'webgl-unavailable', unmount: vi.fn() });
            p.unmount = vi.fn();
            return p;
        });
        const mgr = createPartViewerManager({ loadModels: async () => ({ mountPart }) });
        const container = { id: 'market-items' };

        const host1 = createFakeHost();
        mgr.beginRender(container);
        mgr.attach(container, host1, { key: 'market:wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();
        expect(host1.dataset.mountState).toBe('fallback');

        const host2 = createFakeHost();
        mgr.beginRender(container);
        mgr.attach(container, host2, { key: 'market:wpn001:0', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(container);
        await flushMicrotasks();
        expect(mountPart).toHaveBeenCalledTimes(1);
        expect(host2.replacedWith).toBe(host1);
    });

    it('unmountAll baut alle Container sauber ab', async () => {
        const unmounts = [];
        const mountPart = vi.fn(() => {
            const u = vi.fn();
            unmounts.push(u);
            const p = Promise.resolve({ ok: true, unmount: u });
            p.unmount = vi.fn();
            return p;
        });
        const mgr = createPartViewerManager({ loadModels: async () => ({ mountPart }) });
        const c1 = { id: 'market' };
        const c2 = { id: 'workshop' };

        mgr.beginRender(c1);
        mgr.attach(c1, createFakeHost(), { key: 'a', partId: 'wpn001', mode: 'hologramm' });
        mgr.endRender(c1);

        mgr.beginRender(c2);
        mgr.attach(c2, createFakeHost(), { key: 'b', partId: 'arm001', mode: 'fest' });
        mgr.endRender(c2);

        await flushMicrotasks();
        expect(mgr.getActiveCount()).toBe(2);

        mgr.unmountAll();
        expect(mgr.getActiveCount()).toBe(0);
        expect(unmounts[0]).toHaveBeenCalledTimes(1);
        expect(unmounts[1]).toHaveBeenCalledTimes(1);
    });
});
