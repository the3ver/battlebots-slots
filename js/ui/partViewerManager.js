/**
 * Gemeinsame Verwaltung von 3D-Bauteilbetrachtern je DOM-Container.
 *
 * - Lädt `js/models/index.js` erst bei Bedarf per dynamischem `import()`.
 * - Baut abgelöste Betrachter beim Neuzeichnen oder Ansichts-Wechsel sauber per `unmount()` ab.
 * - Übernimmt unveränderte Hosts (`key`, `partId`, `mode`) beim Neuzeichnen ohne Flackern.
 */

let modelsLoadAttempt = 0;

function defaultLoadModels() {
    const attempt = ++modelsLoadAttempt;
    const url = attempt === 1
        ? '../models/index.js'
        : `../models/index.js?retry=${attempt}`;
    return import(/* @vite-ignore */ url);
}

function disposeEntry(entry) {
    if (!entry || entry.cancelled) return;
    entry.cancelled = true;
    if (entry.handle && typeof entry.handle.unmount === 'function') {
        entry.handle.unmount();
        entry.handle = null;
    } else if (entry.promise && typeof entry.promise.unmount === 'function') {
        entry.promise.unmount();
    }
    entry.promise = null;
}

export function createPartViewerManager({ loadModels = defaultLoadModels } = {}) {
    /** @type {Map<HTMLElement, Map<string, object>>} */
    const activeByContainer = new Map();
    /** @type {Map<HTMLElement, Map<string, object>>} */
    const pendingReuseByContainer = new Map();

    let modelsModulePromise = null;

    function getModelsModule() {
        if (!modelsModulePromise) {
            modelsModulePromise = new Promise((resolve) => {
                resolve(loadModels());
            }).catch((err) => {
                modelsModulePromise = null;
                throw err;
            });
        }
        return modelsModulePromise;
    }

    /**
     * Bereitet das Neuzeichnen eines Containers vor. Bestehende Betrachter werden
     * zurückgelegt, damit unveränderte Karten ihren lebenden Host übernehmen können.
     * Alle nicht übernommenen Betrachter werden bei `endRender(container)` abgebaut.
     */
    function beginRender(container) {
        if (!container) return;
        const leftover = pendingReuseByContainer.get(container);
        if (leftover) {
            for (const entry of leftover.values()) {
                disposeEntry(entry);
            }
            pendingReuseByContainer.delete(container);
        }

        const current = activeByContainer.get(container);
        if (current && current.size > 0) {
            pendingReuseByContainer.set(container, current);
        }
        activeByContainer.set(container, new Map());
    }

    /**
     * Montiert (oder übernimmt) ein 3D-Modell für einen Platzhalter innerhalb eines Containers.
     *
     * @param {HTMLElement} container Verwalteter Eltern-Container
     * @param {HTMLElement} placeholderEl Ziel-Host mit Fallback-Symbol
     * @param {{ key: string, partId: string, mode?: 'fest' | 'hologramm', partData?: object }} spec
     */
    function attach(container, placeholderEl, { key, partId, mode = 'fest', partData } = {}) {
        if (!container || !placeholderEl || !key || !partId) return;

        let active = activeByContainer.get(container);
        if (!active) {
            active = new Map();
            activeByContainer.set(container, active);
        }

        const reusable = pendingReuseByContainer.get(container);
        const existing = reusable?.get(key);
        if (
            existing &&
            !existing.cancelled &&
            !existing.retryable &&
            existing.partId === partId &&
            existing.mode === mode &&
            existing.hostEl
        ) {
            reusable.delete(key);
            if (typeof placeholderEl.replaceWith === 'function') {
                existing.hostEl.className = placeholderEl.className;
                const title = placeholderEl.getAttribute?.('title');
                if (title) existing.hostEl.setAttribute?.('title', title);
                placeholderEl.replaceWith(existing.hostEl);
            }
            active.set(key, existing);
            return;
        }

        const replaced = active.get(key);
        if (replaced) {
            disposeEntry(replaced);
            active.delete(key);
        }

        const hostEl = placeholderEl;
        if (hostEl.dataset) {
            hostEl.dataset.partId = partId;
            hostEl.dataset.partMode = mode;
            hostEl.dataset.mountState = 'loading';
        }

        const entry = {
            key,
            partId,
            mode,
            hostEl,
            promise: null,
            handle: null,
            cancelled: false,
            retryable: false,
        };
        active.set(key, entry);

        getModelsModule()
            .then((mod) => {
                if (entry.cancelled) return null;
                if (hostEl.isConnected === false) {
                    entry.cancelled = true;
                    if (active.get(key) === entry) active.delete(key);
                    return null;
                }
                const mountPromise = mod.mountPart(hostEl, partId, { mode, partData });
                entry.promise = mountPromise;
                return mountPromise;
            })
            .then((handle) => {
                if (!handle) return;
                if (entry.cancelled) {
                    if (typeof handle.unmount === 'function') handle.unmount();
                    return;
                }
                entry.handle = handle;
                entry.retryable = !handle.ok && handle.reason === 'load-error';
                if (hostEl.dataset) {
                    hostEl.dataset.mountState = handle.ok ? 'ok' : 'fallback';
                }
            })
            .catch(() => {
                if (entry.cancelled) return;
                entry.retryable = true;
                if (hostEl.dataset) {
                    hostEl.dataset.mountState = 'fallback';
                }
            });
    }

    /**
     * Beendet das Neuzeichnen eines Containers und baut alle nicht übernommenen Betrachter ab.
     */
    function endRender(container) {
        if (!container) return;
        const unused = pendingReuseByContainer.get(container);
        if (unused) {
            for (const entry of unused.values()) {
                disposeEntry(entry);
            }
            pendingReuseByContainer.delete(container);
        }
        const active = activeByContainer.get(container);
        if (active && active.size === 0) {
            activeByContainer.delete(container);
        }
    }

    /**
     * Baut alle Betrachter eines Containers ab (z. B. beim Schließen eines Modals oder Ansichts-Wechsel).
     */
    function unmountContainer(container) {
        if (!container) return;
        const unused = pendingReuseByContainer.get(container);
        if (unused) {
            for (const entry of unused.values()) {
                disposeEntry(entry);
            }
            pendingReuseByContainer.delete(container);
        }
        const active = activeByContainer.get(container);
        if (active) {
            for (const entry of active.values()) {
                disposeEntry(entry);
            }
            activeByContainer.delete(container);
        }
    }

    /**
     * Baut alle verwalteten Betrachter über alle Container ab.
     */
    function unmountAll() {
        const containers = new Set([
            ...activeByContainer.keys(),
            ...pendingReuseByContainer.keys(),
        ]);
        for (const container of containers) {
            unmountContainer(container);
        }
    }

    function getActiveCount(container) {
        if (container) {
            return activeByContainer.get(container)?.size || 0;
        }
        let total = 0;
        for (const map of activeByContainer.values()) {
            total += map.size;
        }
        return total;
    }

    return {
        beginRender,
        attach,
        endRender,
        unmountContainer,
        unmountAll,
        getActiveCount,
    };
}

export const partViewerManager = createPartViewerManager();
