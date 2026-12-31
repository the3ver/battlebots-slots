import { createPartModel, hasPartModel } from './factory.js';

const MAX_PIXEL_RATIO = 2;
const INITIAL_ANGLE_Y = 0.55;
const ROTATION_SPEED = 0.85; // rad/s
const CAMERA_FOV = 34;
const CAMERA_ELEVATION_Y = 0.22;
const FRAME_MARGIN = 1.12;
const ATLAS_CELL_PAD = 2;
const ATLAS_DEFAULT_MAX_DIM = 4096;
const MAX_RENDERER_FAILURES = 5; // in Folge; danach bleibt es bis zum Neuladen beim 2D-Symbol

let threePromise = null;
let threeLoadAttempt = 0;
let sharedRenderer = null;
let rendererFailures = 0;
let rendererRetryBlocked = false;
let sharedCanvas = null;
let contextLost = false;
let atlasWidth = 0;
let atlasHeight = 0;
let maxAtlasDim = ATLAS_DEFAULT_MAX_DIM;

const instances = new Set();
let rafId = null;
let startTime = 0;
let observer = null;
let listenersBound = false;
let reducedMotionQuery = null;
let mountTokenSeq = 0;

function isReducedMotion() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return false;
    }
    if (!reducedMotionQuery) {
        reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (typeof reducedMotionQuery.addEventListener === 'function') {
            reducedMotionQuery.addEventListener('change', onMotionPreferenceChange);
        }
    }
    return reducedMotionQuery.matches;
}

function onMotionPreferenceChange() {
    if (isReducedMotion()) {
        stopLoop();
        for (const inst of instances) {
            inst.dirty = true;
        }
        scheduleFrame();
    } else {
        scheduleFrame();
    }
}

function onVisibilityChange() {
    if (document.hidden) {
        stopLoop();
    } else {
        scheduleFrame();
    }
}

function onResize() {
    if (instances.size === 0) return;
    for (const inst of instances) {
        if (inst.disposed) continue;
        inst.dirty = true;
    }
    scheduleFrame();
}

function isGlContextLost(gl) {
    return !gl || (typeof gl.isContextLost === 'function' && gl.isContextLost());
}

function handleContextLost() {
    if (contextLost) return;
    contextLost = true;
    stopLoop();
    for (const inst of instances) {
        if (inst.disposed) continue;
        inst.rendered = false;
        inst.dirty = true;
        if (inst.canvas?.style) {
            inst.canvas.style.visibility = 'hidden';
        }
        if (inst.element?.dataset) {
            delete inst.element.dataset.partRendered;
        }
    }
}

function onContextLost(event) {
    if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
    }
    handleContextLost();
}

function onContextRestored() {
    if (!sharedRenderer) return;
    contextLost = false;
    atlasWidth = 0;
    atlasHeight = 0;
    for (const inst of instances) {
        if (inst.disposed) continue;
        inst.dirty = true;
    }
    scheduleFrame();
}

function bindGlobalListeners() {
    if (listenersBound || typeof document === 'undefined') return;
    listenersBound = true;
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', onResize);
    }
}

function getIntersectionObserver() {
    if (observer || typeof IntersectionObserver === 'undefined') return observer;
    observer = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                const inst = entry.target.__partViewerInstance;
                if (inst) {
                    inst.visible = entry.isIntersecting;
                }
            }
            scheduleFrame();
        },
        { rootMargin: '60px' }
    );
    return observer;
}

async function loadThree() {
    if (!threePromise) {
        const attempt = ++threeLoadAttempt;
        const url = attempt === 1
            ? '../vendor/three.module.min.js'
            : `../vendor/three.module.min.js?retry=${attempt}`;
        threePromise = import(url).catch((err) => {
            threePromise = null;
            throw err;
        });
    }
    return threePromise;
}

function teardownSharedResources() {
    stopLoop();
    startTime = 0;

    if (observer) {
        observer.disconnect();
        observer = null;
    }

    if (listenersBound && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('resize', onResize);
        }
        listenersBound = false;
    }

    if (reducedMotionQuery) {
        if (typeof reducedMotionQuery.removeEventListener === 'function') {
            reducedMotionQuery.removeEventListener('change', onMotionPreferenceChange);
        }
        reducedMotionQuery = null;
    }

    if (sharedCanvas && typeof sharedCanvas.removeEventListener === 'function') {
        sharedCanvas.removeEventListener('webglcontextlost', onContextLost, false);
        sharedCanvas.removeEventListener('webglcontextrestored', onContextRestored, false);
    }
    contextLost = false;

    if (sharedRenderer) {
        const gl = typeof sharedRenderer.getContext === 'function' ? sharedRenderer.getContext() : null;
        sharedRenderer.dispose();
        if (gl && typeof gl.getExtension === 'function') {
            const loseCtx = gl.getExtension('WEBGL_lose_context');
            if (loseCtx && typeof loseCtx.loseContext === 'function') {
                loseCtx.loseContext();
            }
        }
        sharedRenderer = null;
    }
    sharedCanvas = null;
    atlasWidth = 0;
    atlasHeight = 0;
    maxAtlasDim = ATLAS_DEFAULT_MAX_DIM;
}

function unmountInstance(inst, { skipTeardown = false } = {}) {
    if (!inst || inst.disposed) return;
    inst.disposed = true;
    instances.delete(inst);
    if (observer) observer.unobserve(inst.element);
    if (inst.element.__partViewerInstance === inst) {
        delete inst.element.__partViewerInstance;
        if (inst.element.dataset) {
            delete inst.element.dataset.partRendered;
        }
    }
    if (inst.canvas.parentNode === inst.element) {
        inst.element.removeChild(inst.canvas);
    }
    inst.model.dispose();
    if (!skipTeardown && instances.size === 0) {
        teardownSharedResources();
    }
}

/**
 * Räumt nach einem fehlgeschlagenen Aufbau auf. Ein späterer Ansichtswechsel darf es erneut versuchen,
 * die übrigen Karten desselben Durchgangs nicht: die Sperre fällt erst im nächsten Task.
 */
function abortRendererSetup(gl) {
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
    sharedRenderer = null;
    sharedCanvas = null;
    rendererFailures += 1;
    rendererRetryBlocked = true;
    setTimeout(() => {
        rendererRetryBlocked = false;
    }, 0);
    return null;
}

function ensureRenderer(THREE) {
    if (sharedRenderer) return sharedRenderer;
    if (rendererRetryBlocked || rendererFailures >= MAX_RENDERER_FAILURES) return null;

    let gl = null;
    try {
        sharedCanvas = document.createElement('canvas');
        const ctxAttrs = {
            alpha: true,
            antialias: true,
            powerPreference: 'high-performance',
            preserveDrawingBuffer: false,
        };
        // Nur WebGL 2: Das eingebundene Three.js kann kein WebGL 1.
        gl = sharedCanvas.getContext('webgl2', ctxAttrs);
        if (!gl) return abortRendererSetup(null);
        const maxTex = (typeof gl.getParameter === 'function' && gl.getParameter(gl.MAX_TEXTURE_SIZE)) || ATLAS_DEFAULT_MAX_DIM;
        const maxVp = typeof gl.getParameter === 'function' ? gl.getParameter(gl.MAX_VIEWPORT_DIMS) : null;
        const maxVpDim = maxVp && maxVp.length >= 2 ? Math.min(maxVp[0], maxVp[1]) : maxTex;
        maxAtlasDim = Math.max(256, Math.min(maxTex, maxVpDim, ATLAS_DEFAULT_MAX_DIM));

        sharedRenderer = new THREE.WebGLRenderer({
            canvas: sharedCanvas,
            context: gl,
            alpha: true,
            antialias: true,
            powerPreference: 'high-performance',
            preserveDrawingBuffer: false,
        });
        sharedRenderer.autoClear = false;
        sharedRenderer.setClearColor(0x000000, 0);
        sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
        sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
        sharedRenderer.toneMappingExposure = 1.15;
        contextLost = isGlContextLost(gl);
        if (typeof sharedCanvas.addEventListener === 'function') {
            sharedCanvas.addEventListener('webglcontextlost', onContextLost, false);
            sharedCanvas.addEventListener('webglcontextrestored', onContextRestored, false);
        }
        rendererFailures = 0;
        return sharedRenderer;
    } catch (err) {
        console.warn('3D-Vorschau konnte nicht starten:', err);
        return abortRendererSetup(gl);
    }
}

function createLights(THREE, scene) {
    const ambient = new THREE.AmbientLight(0xcbd5e1, 0.7);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 1.5);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(2.4, 3.4, 3.4);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.35);
    rim.position.set(-2.8, 1.6, -2.4);
    scene.add(rim);

    const fill = new THREE.DirectionalLight(0xfde68a, 0.8);
    fill.position.set(-2.2, -1.2, 2.2);
    scene.add(fill);
}

function computeBoundingRadius(THREE, object) {
    object.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let maxDistSq = 0;
    object.traverse((child) => {
        if (!child.isMesh || !child.geometry?.attributes?.position) return;
        const pos = child.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
            const distSq = v.lengthSq();
            if (distSq > maxDistSq) maxDistSq = distSq;
        }
    });
    return Math.max(Math.sqrt(maxDistSq), 0.1);
}

function positionCameraForSphere(camera, radius, aspect) {
    const safeAspect = Math.max(aspect || 1, 0.1);
    const halfV = ((CAMERA_FOV * Math.PI) / 180) / 2;
    const halfH = Math.atan(Math.tan(halfV) * safeAspect);
    const halfMin = Math.min(halfV, halfH);
    const distance = (radius / Math.sin(halfMin)) * FRAME_MARGIN;
    const dirLen = Math.hypot(CAMERA_ELEVATION_Y, 1);

    camera.aspect = safeAspect;
    camera.near = Math.max(0.05, distance - radius * 1.15);
    camera.far = distance + radius * 1.15;
    camera.position.set(0, (CAMERA_ELEVATION_Y / dirLen) * distance, (1 / dirLen) * distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
}

function syncCanvasSize(inst) {
    const rect = inst.element.getBoundingClientRect();
    const cssW = Math.max(64, Math.round(rect.width || inst.element.clientWidth || 160));
    const cssH = Math.max(64, Math.round(rect.height || inst.element.clientHeight || 160));
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);

    inst.cssW = cssW;
    inst.cssH = cssH;

    if (inst.canvas.width !== pxW || inst.canvas.height !== pxH) {
        inst.canvas.width = pxW;
        inst.canvas.height = pxH;
        positionCameraForSphere(inst.camera, inst.boundingRadius, cssW / cssH);
    }
    return { pxW, pxH };
}

function packAtlasCells(entries, maxDim) {
    const evenMaxDim = Math.max(2, maxDim & ~1);

    function tryPack(scale) {
        let totalArea = 0;
        let maxW = 0;
        const sized = entries.map((e) => {
            const w = Math.max(16, Math.min(evenMaxDim, Math.floor(e.pxW * scale) & ~1));
            const h = Math.max(16, Math.min(evenMaxDim, Math.floor(e.pxH * scale) & ~1));
            totalArea += (w + ATLAS_CELL_PAD) * (h + ATLAS_CELL_PAD);
            if (w > maxW) maxW = w;
            return { inst: e.inst, w, h };
        });

        const targetW = Math.min(evenMaxDim, Math.max(maxW, Math.ceil(Math.sqrt(totalArea * 1.15))));
        const cells = [];
        let x = 0;
        let y = 0;
        let rowH = 0;
        let usedW = 0;

        for (const item of sized) {
            if (x > 0 && x + item.w > targetW) {
                x = 0;
                y += (rowH + ATLAS_CELL_PAD + 1) & ~1;
                rowH = 0;
            }
            cells.push({ inst: item.inst, x, y, w: item.w, h: item.h });
            const cellRight = x + item.w;
            if (cellRight > usedW) usedW = cellRight;
            x += (item.w + ATLAS_CELL_PAD + 1) & ~1;
            if (item.h > rowH) rowH = item.h;
        }

        const rawW = Math.max(2, (usedW + 1) & ~1);
        const rawH = Math.max(2, (y + rowH + 1) & ~1);
        return {
            cells,
            rawW,
            rawH,
            reqW: Math.min(evenMaxDim, rawW),
            reqH: Math.min(evenMaxDim, rawH),
            fits: rawW <= evenMaxDim && rawH <= evenMaxDim,
        };
    }

    let scale = 1;
    let packed = tryPack(scale);
    while (!packed.fits && scale > 0.1) {
        const ratio = Math.min(evenMaxDim / packed.rawW, evenMaxDim / packed.rawH);
        scale = Math.max(0.1, scale * Math.min(0.9, ratio * 0.95));
        packed = tryPack(scale);
    }
    if (!packed.fits) {
        packed.cells = packed.cells.filter(
            (cell) => cell.x + cell.w <= packed.reqW && cell.y + cell.h <= packed.reqH
        );
    }
    return packed;
}

function renderBatch(targetInstances) {
    if (!sharedRenderer || contextLost || targetInstances.length === 0) return;

    const gl = typeof sharedRenderer.getContext === 'function' ? sharedRenderer.getContext() : null;
    if (isGlContextLost(gl)) {
        handleContextLost();
        return;
    }

    const entries = [];
    for (const inst of targetInstances) {
        if (!inst || inst.disposed || !inst.ctx) continue;
        const { pxW, pxH } = syncCanvasSize(inst);
        entries.push({ inst, pxW, pxH });
    }
    if (entries.length === 0) return;

    const { cells, reqW, reqH } = packAtlasCells(entries, maxAtlasDim);

    // Atlas-Fläche nur vergrößern, niemals innerhalb des Zeichen-Durchgangs ändern
    const nextW = Math.max(atlasWidth, reqW);
    const nextH = Math.max(atlasHeight, reqH);
    if (nextW !== atlasWidth || nextH !== atlasHeight) {
        atlasWidth = nextW;
        atlasHeight = nextH;
        sharedRenderer.setPixelRatio(1);
        sharedRenderer.setSize(atlasWidth, atlasHeight, false);
    }

    // Durchgang 1: Alle sichtbaren Karten in den gemeinsamen Atlas zeichnen
    sharedRenderer.setScissorTest(false);
    sharedRenderer.setViewport(0, 0, atlasWidth, atlasHeight);
    sharedRenderer.clear(true, true, true);
    sharedRenderer.setScissorTest(true);

    for (const cell of cells) {
        if (contextLost || isGlContextLost(gl)) {
            sharedRenderer.setScissorTest(false);
            handleContextLost();
            return;
        }
        const glY = atlasHeight - cell.y - cell.h;
        sharedRenderer.setViewport(cell.x, glY, cell.w, cell.h);
        sharedRenderer.setScissor(cell.x, glY, cell.w, cell.h);
        sharedRenderer.render(cell.inst.scene, cell.inst.camera);
    }

    sharedRenderer.setScissorTest(false);

    if (contextLost || isGlContextLost(gl)) {
        handleContextLost();
        return;
    }

    // Durchgang 2: Erst danach alle Zellen aus dem Atlas in die 2D-Karten kopieren
    for (const cell of cells) {
        const { inst } = cell;
        inst.ctx.clearRect(0, 0, inst.canvas.width, inst.canvas.height);
        inst.ctx.drawImage(
            sharedCanvas,
            cell.x, cell.y, cell.w, cell.h,
            0, 0, inst.canvas.width, inst.canvas.height
        );
        inst.dirty = false;
        if (inst.canvas?.style) {
            inst.canvas.style.visibility = '';
        }
        if (!inst.rendered) {
            inst.rendered = true;
            if (inst.element.dataset) {
                inst.element.dataset.partRendered = 'true';
            }
        }
    }
}

function hasWorkToRender() {
    const reduced = isReducedMotion();
    for (const inst of instances) {
        if (!inst.visible) continue;
        if (!reduced || inst.dirty) return true;
    }
    return false;
}

function tick(now) {
    rafId = null;
    if (contextLost || document.hidden || instances.size === 0) {
        return;
    }

    if (isReducedMotion()) {
        const dirtyVisible = [];
        for (const inst of instances) {
            if (!inst.visible || !inst.dirty) continue;
            inst.pivot.rotation.y = INITIAL_ANGLE_Y;
            inst.model.update(0, false, inst.cssH || 160);
            dirtyVisible.push(inst);
        }
        if (dirtyVisible.length > 0) {
            renderBatch(dirtyVisible);
        }
        return;
    }

    const visible = [];
    for (const inst of instances) {
        if (!inst.visible) continue;
        visible.push(inst);
    }
    if (visible.length === 0) {
        return;
    }

    if (!startTime) startTime = now;
    const elapsed = (now - startTime) * 0.001;

    for (const inst of visible) {
        inst.pivot.rotation.y = INITIAL_ANGLE_Y + elapsed * ROTATION_SPEED;
        inst.model.update(elapsed, true, inst.cssH || 160);
    }

    renderBatch(visible);
    if (!contextLost) {
        rafId = requestAnimationFrame(tick);
    }
}

function scheduleFrame() {
    if (rafId !== null) return;
    if (contextLost) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (instances.size === 0 || !hasWorkToRender()) return;
    rafId = requestAnimationFrame(tick);
}

function stopLoop() {
    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
}

/**
 * Erzeugt Pivot und Kamera für die Kartenvorschau eines Modells.
 * Der Kameraabstand wird aus der Hüllkugel des zentrierten Modells berechnet,
 * sodass Modellgrößen und SLOT_ANCHORS unverändert bleiben.
 */
export function createViewerRig(THREE, modelGroup, aspect = 1) {
    const pivot = new THREE.Group();
    const box = new THREE.Box3().setFromObject(modelGroup);
    const center = box.getCenter(new THREE.Vector3());

    modelGroup.position.copy(center).negate();
    pivot.add(modelGroup);

    const boundingRadius = computeBoundingRadius(THREE, pivot);
    pivot.rotation.y = INITIAL_ANGLE_Y;

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, aspect, 0.1, 20);
    positionCameraForSphere(camera, boundingRadius, aspect);

    return { pivot, camera, boundingRadius };
}

/**
 * Montiert ein rotierendes 3D-Bauteilmodell in ein DOM-Element.
 * Das zurückgegebene Promise trägt zusätzlich eine synchrone `unmount()`-Methode,
 * um laufende oder fertige Mounts direkt abzubrechen bzw. abzubauen.
 *
 * @param {HTMLElement} element Ziel-Container
 * @param {string} partId Teile-ID aus ALL_PARTS
 * @param {{ mode?: 'fest' | 'hologramm', partData?: object }} [options]
 * @returns {Promise<{ ok: boolean, reason?: string, setMode?: (mode: string) => void, unmount: () => void }> & { unmount: () => void }}
 */
export function mountPart(element, partId, options = {}) {
    let cancelled = false;
    let mountedInst = null;

    const promise = (async () => {
        if (!element || !hasPartModel(partId)) {
            return { ok: false, reason: 'unknown-part', unmount() {} };
        }
        if (element.isConnected === false) {
            return { ok: false, reason: 'detached', unmount() {} };
        }

        const token = ++mountTokenSeq;
        element.__partViewerMountToken = token;

        let THREE;
        try {
            THREE = await loadThree();
        } catch {
            return { ok: false, reason: 'load-error', unmount() {} };
        }

        if (cancelled) {
            return { ok: false, reason: 'unmounted', unmount() {} };
        }
        if (element.__partViewerMountToken !== token) {
            return { ok: false, reason: 'superseded', unmount() {} };
        }
        if (element.isConnected === false) {
            if (element.__partViewerInstance) {
                unmountInstance(element.__partViewerInstance);
            }
            return { ok: false, reason: 'detached', unmount() {} };
        }

        const renderer = ensureRenderer(THREE);
        if (!renderer) {
            return { ok: false, reason: 'webgl-unavailable', unmount() {} };
        }

        let model = null;
        let rig = null;
        try {
            model = createPartModel(THREE, partId, options);
            if (!model) {
                if (instances.size === 0) teardownSharedResources();
                return { ok: false, reason: 'unknown-part', unmount() {} };
            }
            rig = createViewerRig(THREE, model.group, 1);
        } catch {
            if (model) model.dispose();
            if (instances.size === 0) teardownSharedResources();
            return { ok: false, reason: 'model-error', unmount() {} };
        }

        const scene = new THREE.Scene();
        createLights(THREE, scene);

        const { pivot, camera, boundingRadius } = rig;
        scene.add(pivot);

        const canvas = document.createElement('canvas');
        canvas.className = 'part-3d-canvas';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        canvas.setAttribute('aria-hidden', 'true');

        const ctx = canvas.getContext('2d');
        if (!ctx) {
            model.dispose();
            if (instances.size === 0) teardownSharedResources();
            return { ok: false, reason: 'canvas-unavailable', unmount() {} };
        }

        if (element.__partViewerInstance) {
            unmountInstance(element.__partViewerInstance, { skipTeardown: true });
        }

        element.appendChild(canvas);

        const inst = {
            element,
            canvas,
            ctx,
            scene,
            camera,
            boundingRadius,
            pivot,
            model,
            visible: true,
            dirty: true,
            rendered: false,
            disposed: false,
        };
        mountedInst = inst;

        bindGlobalListeners();
        element.__partViewerInstance = inst;
        const io = getIntersectionObserver();
        if (io) io.observe(element);

        instances.add(inst);

        // Größe ohne WebGL-Aufruf vorbereiten; gezeichnet wird gesammelt im nächsten Frame
        syncCanvasSize(inst);
        scheduleFrame();

        return {
            ok: true,
            setMode(newMode) {
                if (inst.disposed) return;
                model.setMode(newMode);
                inst.dirty = true;
                scheduleFrame();
            },
            unmount() {
                unmountInstance(inst);
            },
        };
    })();

    promise.unmount = () => {
        cancelled = true;
        if (mountedInst) {
            unmountInstance(mountedInst);
        }
    };

    return promise;
}
