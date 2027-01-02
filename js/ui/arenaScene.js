/**
 * Arena 3D Scene (single WebGL context for both bots) with 2D fallback,
 * simulation-event-driven animations, prefers-reduced-motion support,
 * slot-addressable parts (prep for Task 6), and deterministic teardown.
 */
import { createPartModel, hasPartModel } from '../models/factory.js';
import { SLOT_ANCHORS } from '../models/conventions.js';
import { ROBOT_SLOTS } from '../services/battleSim.js';
import { getArenaTheme, NEUTRAL_ARENA_THEME } from '../data/arenaThemes.js';
import { resolveArenaSides, getSlotShortLabel, resolveValidTargetSlot } from './arenaViewModel.js';
import { screenCandidates } from './screenPick.js';
import { buildArenaBackdrop } from './arenaScenery.js';

const CAMERA_FOV = 34;
const BOT_X_OFFSET = 1.65;
const BOT_YAW = Math.PI * 0.21;
const MAX_DPR_DESKTOP = 1.75;
const MAX_DPR_MOBILE = 1.25;

let threeModulePromise = null;
let threeLoadAttempt = 0;

function defaultLoadThree() {
    if (!threeModulePromise) {
        const attempt = ++threeLoadAttempt;
        const url = attempt === 1
            ? '../vendor/three.module.min.js'
            : `../vendor/three.module.min.js?retry=${attempt}`;
        threeModulePromise = import(url).catch((err) => {
            threeModulePromise = null;
            throw err;
        });
    }
    return threeModulePromise;
}

function queryReducedMotion() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return null;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)');
}

function createStageCalloutLayer(container) {
    const layer = document.createElement('div');
    layer.className = 'arena-stage-callouts';
    layer.setAttribute('aria-hidden', 'true');
    container.appendChild(layer);
    return layer;
}

function createNameplatesLayer(container, ownSide, enemySide) {
    const bar = document.createElement('div');
    bar.className = 'arena-stage-nameplates';

    const ownBadge = document.createElement('span');
    ownBadge.className = 'arena-nameplate arena-nameplate--own';
    ownBadge.dataset.side = ownSide;
    ownBadge.textContent = '🛡️ Dein Bot';

    const vsBadge = document.createElement('span');
    vsBadge.className = 'arena-nameplate arena-nameplate--vs';
    vsBadge.textContent = 'VS';

    const enemyBadge = document.createElement('span');
    enemyBadge.className = 'arena-nameplate arena-nameplate--enemy';
    enemyBadge.dataset.side = enemySide;
    enemyBadge.textContent = '⚔️ Gegner';

    bar.appendChild(ownBadge);
    bar.appendChild(vsBadge);
    bar.appendChild(enemyBadge);
    container.appendChild(bar);
    return bar;
}

const FALLBACK_2D_SLOT_COORDS = {
    left: {
        'L-Arm': { x: 74, y: 88 },
        'R-Arm': { x: 138, y: 88 },
        'Rumpf': { x: 106, y: 66 },
        'Energie': { x: 106, y: 112 },
        'Beine': { x: 106, y: 156 },
    },
    right: {
        'L-Arm': { x: 262, y: 88 },
        'R-Arm': { x: 326, y: 88 },
        'Rumpf': { x: 294, y: 66 },
        'Energie': { x: 294, y: 112 },
        'Beine': { x: 294, y: 156 },
    },
};

/**
 * 2D Fallback Renderer (used when WebGL is unavailable).
 * Renders both bots facing each other with all 5 slots, hit/attack/dash/dodge/destroyed/KO visuals.
 */
function create2DArenaRenderer(container, sim, ownSide, enemySide, isReducedMotionFn, stageConfig = NEUTRAL_ARENA_THEME) {
    container.dataset.renderMode = '2d';
    container.dataset.arenaTheme = stageConfig?.key || 'neutral';

    const root = document.createElement('div');
    root.className = 'arena-2d-stage';
    if (stageConfig?.cssVars?.['--arena-2d-bg'] && root.style) {
        root.style.background = stageConfig.cssVars['--arena-2d-bg'];
    }
    root.innerHTML = `
        <svg class="arena-2d-fx" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
            <line class="arena-2d-beam" x1="115" y1="90" x2="285" y2="90" />
        </svg>
        <div class="arena-2d-bots"></div>
    `;
    const botsWrap = root.querySelector('.arena-2d-bots');

    const ownBotEl = document.createElement('div');
    ownBotEl.className = 'arena-2d-bot arena-2d-bot--own';
    ownBotEl.dataset.side = ownSide;
    ownBotEl.dataset.role = 'player';

    const enemyBotEl = document.createElement('div');
    enemyBotEl.className = 'arena-2d-bot arena-2d-bot--enemy';
    enemyBotEl.dataset.side = enemySide;
    enemyBotEl.dataset.role = 'opponent';

    if (botsWrap) {
        botsWrap.appendChild(ownBotEl);
        botsWrap.appendChild(enemyBotEl);
    }
    container.appendChild(root);

    const beamEl = root.querySelector('.arena-2d-beam');
    const botEls = {
        [ownSide]: ownBotEl,
        [enemySide]: enemyBotEl,
    };
    const slotEls = { a: {}, b: {} };
    const timers = new Set();

    function scheduleTimer(fn, ms) {
        const id = setTimeout(() => {
            timers.delete(id);
            fn();
        }, ms);
        timers.add(id);
        return id;
    }

    function buildBotDOM(side) {
        const host = botEls[side];
        if (!host) return;
        const parts = sim?.sides?.[side]?.parts || {};
        host.innerHTML = '';

        const aura = document.createElement('div');
        aura.className = 'arena-2d-aura';
        aura.setAttribute('aria-hidden', 'true');
        host.appendChild(aura);

        const mech = document.createElement('div');
        mech.className = 'arena-2d-mech';

        for (const slot of ROBOT_SLOTS) {
            const part = parts[slot];
            const cls = slot.toLowerCase().replace(/[^a-z0-9]/g, '-');
            const isEmpty = !part;
            const isDestroyed = Boolean(part && part.currentHP <= 0);
            const stateClass = isEmpty
                ? 'is-empty'
                : (isDestroyed ? 'is-destroyed' : 'is-intact');

            const partEl = document.createElement('div');
            partEl.className = `arena-2d-part arena-2d-part--${cls} ${stateClass}`;
            partEl.dataset.side = side;
            partEl.dataset.slot = slot;
            partEl.setAttribute('title', part ? String(part.name ?? '') : `${slot}: Leer`);

            const labelEl = document.createElement('span');
            labelEl.className = 'arena-2d-part-label';
            labelEl.textContent = getSlotShortLabel(slot);
            partEl.appendChild(labelEl);

            mech.appendChild(partEl);
            slotEls[side][slot] = partEl;
        }

        host.appendChild(mech);
    }

    buildBotDOM(ownSide);
    buildBotDOM(enemySide);

    function get2DSlotPoint(side, slot) {
        const fallbackSide = side === ownSide ? 'left' : 'right';
        const fallback = FALLBACK_2D_SLOT_COORDS[fallbackSide][slot]
            || FALLBACK_2D_SLOT_COORDS[fallbackSide]['Rumpf'];
        const partEl = slotEls[side]?.[slot] || slotEls[side]?.['Rumpf'];
        if (!partEl || typeof root.getBoundingClientRect !== 'function' || typeof partEl.getBoundingClientRect !== 'function') {
            return fallback;
        }
        const rootRect = root.getBoundingClientRect();
        const partRect = partEl.getBoundingClientRect();
        if (!rootRect || rootRect.width <= 0 || rootRect.height <= 0 || !partRect || partRect.width <= 0) {
            return fallback;
        }
        const cx = ((partRect.left + partRect.width / 2) - rootRect.left) / rootRect.width;
        const cy = ((partRect.top + partRect.height / 2) - rootRect.top) / rootRect.height;
        return {
            x: Math.round(cx * 400),
            y: Math.round(cy * 200),
        };
    }

    function syncFromSim(currentSim) {
        if (!currentSim?.sides) return;
        for (const side of ['a', 'b']) {
            const parts = currentSim.sides[side]?.parts || {};
            for (const slot of ROBOT_SLOTS) {
                const el = slotEls[side]?.[slot];
                if (!el) continue;
                const part = parts[slot];
                el.classList.toggle('is-empty', !part);
                el.classList.toggle('is-destroyed', Boolean(part && part.currentHP <= 0));
                el.classList.toggle('is-intact', Boolean(part && part.currentHP > 0));
            }
        }
    }

    function flashClass(el, className, durationMs) {
        if (!el) return;
        el.classList.remove(className);
        void el.offsetWidth;
        el.classList.add(className);
        scheduleTimer(() => el.classList.remove(className), durationMs);
    }

    function playAnimation(anim) {
        const reduced = isReducedMotionFn();
        switch (anim.type) {
            case 'attack': {
                const attackerSlotEl = slotEls[anim.side]?.[anim.slot];
                if (attackerSlotEl) {
                    flashClass(attackerSlotEl, reduced ? 'is-attack-static' : 'is-attacking', 260);
                }
                if (beamEl) {
                    const fromLeft = anim.side === ownSide;
                    const targetSide = anim.targetSide || (fromLeft ? enemySide : ownSide);
                    const fromPt = get2DSlotPoint(anim.side, anim.slot);
                    const toPt = get2DSlotPoint(targetSide, anim.targetSlot || 'Rumpf');
                    beamEl.setAttribute('x1', String(fromPt.x));
                    beamEl.setAttribute('y1', String(fromPt.y));
                    beamEl.setAttribute('x2', String(toPt.x));
                    beamEl.setAttribute('y2', String(toPt.y));
                    beamEl.classList.toggle('is-enemy', !fromLeft);
                    flashClass(beamEl, 'is-active', 240);
                }
                break;
            }
            case 'hit': {
                const partEl = slotEls[anim.side]?.[anim.slot];
                const botEl = botEls[anim.side];
                if (partEl) flashClass(partEl, 'is-hit', 320);
                if (botEl && !reduced) flashClass(botEl, 'is-recoil', 260);
                break;
            }
            case 'dodge': {
                const botEl = botEls[anim.side];
                if (botEl) {
                    flashClass(botEl, reduced ? 'is-dodge-static' : 'is-dodging', 340);
                }
                break;
            }
            case 'dash': {
                const botEl = botEls[anim.side];
                if (botEl) {
                    flashClass(botEl, reduced ? 'is-dash-static' : 'is-dashing', Math.min(anim.durationMs || 1200, 1400));
                }
                break;
            }
            case 'part_destroyed': {
                const partEl = slotEls[anim.side]?.[anim.slot];
                if (partEl) {
                    partEl.classList.remove('is-intact');
                    partEl.classList.add('is-destroyed');
                    flashClass(partEl, 'is-burst', 420);
                }
                break;
            }
            case 'ko': {
                const applyKo = (side) => {
                    const botEl = botEls[side];
                    if (botEl) {
                        botEl.classList.add(reduced ? 'is-ko-static' : 'is-ko');
                    }
                };
                if (anim.loser === 'both') {
                    applyKo('a');
                    applyKo('b');
                } else if (anim.loser === 'a' || anim.loser === 'b') {
                    applyKo(anim.loser);
                }
                break;
            }
            default:
                break;
        }
    }

    function getPartObject(side, slot) {
        return slotEls[side]?.[slot] || null;
    }

    function setSelectedTarget(slot) {
        for (const s of ROBOT_SLOTS) {
            const el = slotEls[enemySide]?.[s];
            if (el) {
                const active = Boolean(slot && s === slot && !el.classList.contains('is-destroyed') && !el.classList.contains('is-empty'));
                el.classList.toggle('is-targeted', active);
                el.dataset.targeted = active ? 'true' : 'false';
            }
        }
    }

    function pickPartAtClientPoint(clientX, clientY) {
        if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') {
            return null;
        }
        const el = document.elementFromPoint(clientX, clientY)?.closest?.('[data-side][data-slot]');
        if (!el || !root.contains(el)) return null;
        return { side: el.dataset.side, slot: el.dataset.slot };
    }

    function destroy() {
        for (const id of timers) clearTimeout(id);
        timers.clear();
        if (root.parentNode === container) {
            container.removeChild(root);
        }
    }

    return {
        mode: '2d',
        syncFromSim,
        playAnimation,
        getPartObject,
        setSelectedTarget,
        pickPartAtClientPoint,
        getRenderStats: () => ({ mode: '2d', calls: 0, triangles: 0, geometries: 0, textures: 0 }),
        destroy,
    };
}

// Fingertipp-Toleranz: 22 px Radius entsprechen einer Trefferfläche von mindestens 44 px.
const TOUCH_TOLERANCE_PX = 22;
// Obergrenze für die Rechenzeit eines Tipps.
const MAX_PICK_RAYCASTS = 60;

const DEFAULT_STAGE_CONFIG = NEUTRAL_ARENA_THEME;

function buildArenaLighting(THREE, scene, lightCfg) {
    scene.add(new THREE.AmbientLight(lightCfg.ambient, lightCfg.ambientIntensity));
    scene.add(new THREE.HemisphereLight(lightCfg.hemiSky, lightCfg.hemiGround, lightCfg.hemiIntensity));

    const keyLight = new THREE.DirectionalLight(lightCfg.key, lightCfg.keyIntensity);
    keyLight.position.set(0.4, 5.2, 6.0);
    scene.add(keyLight);

    // Eigener Bot bleibt grün, Gegner rot — unverändert über alle Themen.
    const ownRim = new THREE.DirectionalLight(0x34d399, 1.35);
    ownRim.position.set(-4.2, 2.6, -2.0);
    scene.add(ownRim);

    const enemyRim = new THREE.DirectionalLight(0xf87171, 1.35);
    enemyRim.position.set(4.2, 2.6, -2.0);
    scene.add(enemyRim);
}

function buildArenaFloor(THREE, scene, trackGeo, trackMat, floorCfg) {
    const floorGroup = new THREE.Group();
    scene.add(floorGroup);

    const deckGeo = trackGeo(new THREE.CylinderGeometry(3.7, 4.0, 0.16, 24));
    const deckMat = trackMat(new THREE.MeshStandardMaterial({
        color: floorCfg.deck,
        metalness: floorCfg.deckMetalness,
        roughness: floorCfg.deckRoughness,
    }));
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.y = -0.09;
    floorGroup.add(deckMesh);

    const rimGeo = trackGeo(new THREE.TorusGeometry(3.72, 0.035, 8, 48));
    const rimMat = trackMat(new THREE.MeshBasicMaterial({
        color: floorCfg.rim,
        transparent: true,
        opacity: floorCfg.rimOpacity,
    }));
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = -0.01;
    floorGroup.add(rimMesh);

    const dividerGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.015, 4.8));
    const dividerMat = trackMat(new THREE.MeshBasicMaterial({
        color: floorCfg.divider,
        transparent: true,
        opacity: floorCfg.dividerOpacity,
    }));
    const dividerMesh = new THREE.Mesh(dividerGeo, dividerMat);
    dividerMesh.position.y = 0.005;
    floorGroup.add(dividerMesh);

    return floorGroup;
}

/**
 * 3D WebGL Arena Renderer (single WebGL context for both bots).
 */
function create3DArenaRenderer(THREE, container, sim, ownSide, enemySide, isReducedMotionFn, onContextLost, stageConfig = DEFAULT_STAGE_CONFIG) {
    const canvas = document.createElement('canvas');
    canvas.className = 'arena-3d-canvas';
    canvas.setAttribute('aria-hidden', 'true');

    const ctxAttrs = {
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
    };

    let latestSim = sim;
    let gl = null;
    let renderer = null;
    try {
        // Nur WebGL 2: Das eingebundene Three.js kann kein WebGL 1.
        gl = canvas.getContext('webgl2', ctxAttrs);
        if (!gl) return null;
        renderer = new THREE.WebGLRenderer({
            canvas,
            context: gl,
            alpha: true,
            antialias: true,
            powerPreference: 'high-performance',
            preserveDrawingBuffer: false,
        });
    } catch (err) {
        console.warn('3D-Arena konnte nicht starten:', err);
        gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
        return null;
    }

    // Track disposable resources so setup failures clean up cleanly
    const ownedGeometries = [];
    const ownedMaterials = [];
    const bots = {};
    const activeEffects = [];
    let resizeObserver = null;
    let disposed = false;
    let rafId = null;
    let reducedFlushTimer = null;
    let onVisibility = null;
    let onWebGLContextLost = null;

    function releaseWebGLContext() {
        if (gl && typeof gl.getExtension === 'function') {
            const loseCtx = gl.getExtension('WEBGL_lose_context');
            if (loseCtx && typeof loseCtx.loseContext === 'function') {
                loseCtx.loseContext();
            }
        }
    }

    function cleanupResources({ skipLoseContext = false } = {}) {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (reducedFlushTimer) {
            clearTimeout(reducedFlushTimer);
            reducedFlushTimer = null;
        }
        if (resizeObserver) {
            resizeObserver.disconnect();
            resizeObserver = null;
        }
        if (onVisibility && typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', onVisibility);
            onVisibility = null;
        }
        if (onWebGLContextLost && typeof canvas.removeEventListener === 'function') {
            canvas.removeEventListener('webglcontextlost', onWebGLContextLost);
            onWebGLContextLost = null;
        }

        for (const fx of activeEffects) {
            fx.mat?.dispose?.();
        }
        activeEffects.length = 0;

        for (const side of [ownSide, enemySide]) {
            const bot = bots[side];
            if (!bot) continue;
            for (const slot of ROBOT_SLOTS) {
                bot.slots?.[slot]?.model?.dispose?.();
            }
        }

        for (const g of ownedGeometries) g.dispose?.();
        for (const m of ownedMaterials) m.dispose?.();
        ownedGeometries.length = 0;
        ownedMaterials.length = 0;

        renderer?.dispose?.();
        if (!skipLoseContext) {
            releaseWebGLContext();
        }

        if (canvas.parentNode === container) {
            container.removeChild(canvas);
        }
    }

    try {
        container.dataset.renderMode = 'webgl';
        container.dataset.arenaTheme = stageConfig?.key || 'neutral';
        container.appendChild(canvas);

        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = stageConfig.exposure ?? DEFAULT_STAGE_CONFIG.exposure;

        const scene = new THREE.Scene();
        if (stageConfig.fog && typeof THREE.Fog === 'function') {
            scene.fog = new THREE.Fog(stageConfig.fog.color, stageConfig.fog.near, stageConfig.fog.far);
        }
        const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1.7, 0.1, 50);

        const trackGeo = (g) => { ownedGeometries.push(g); return g; };
        const trackMat = (m) => { ownedMaterials.push(m); return m; };

    // --- Lighting ---
    buildArenaLighting(THREE, scene, stageConfig.light || DEFAULT_STAGE_CONFIG.light);

    // --- Procedural 3D Backdrop & Scenery ---
    const backdrop = buildArenaBackdrop(THREE, scene, trackGeo, trackMat, stageConfig.background || null);

    // --- Arena Floor & Pads ---
    const floorGroup = buildArenaFloor(THREE, scene, trackGeo, trackMat, stageConfig.floor || DEFAULT_STAGE_CONFIG.floor);

    // Shared materials for destroyed / hit flash states
    const destroyedMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0x1e2430,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.55,
        roughness: 0.92,
        metalness: 0.15,
        transparent: true,
        opacity: 0.58,
    }));
    const hitFlashMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xffedd5,
        transparent: true,
        opacity: 0.95,
    }));
    const reflectFlashMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.92,
    }));

    // --- Assemble Both Bots ---

    function createBotPad(x, colorHex) {
        const padRingGeo = trackGeo(new THREE.RingGeometry(0.82, 0.96, 32));
        const padRingMat = trackMat(new THREE.MeshBasicMaterial({
            color: colorHex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.55,
        }));
        const ring = new THREE.Mesh(padRingGeo, padRingMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(x, 0.01, 0);
        floorGroup.add(ring);

        // Dash aura ring (hidden until dashing)
        const auraGeo = trackGeo(new THREE.TorusGeometry(0.95, 0.055, 8, 32));
        const auraMat = trackMat(new THREE.MeshBasicMaterial({
            color: 0x06b6d4,
            transparent: true,
            opacity: 0.85,
        }));
        const aura = new THREE.Mesh(auraGeo, auraMat);
        aura.rotation.x = Math.PI / 2;
        aura.position.set(0, 0.25, 0);
        aura.visible = false;
        return { ring, aura };
    }

    function assembleBot(side, isOwn) {
        const baseX = isOwn ? -BOT_X_OFFSET : BOT_X_OFFSET;
        const baseYaw = isOwn ? BOT_YAW : -BOT_YAW;
        const accentHex = isOwn ? 0x10b981 : 0xef4444;

        const root = new THREE.Group();
        root.name = `bot:${side}`;
        root.position.set(baseX, 0, 0);
        root.rotation.y = baseYaw;
        scene.add(root);

        const { aura } = createBotPad(baseX, accentHex);
        root.add(aura);

        const chassis = new THREE.Group();
        root.add(chassis);

        const partsData = sim?.sides?.[side]?.parts || {};
        const slots = {};

        for (const slot of ROBOT_SLOTS) {
            const part = partsData[slot];
            if (!part || !hasPartModel(part.id)) {
                slots[slot] = null;
                continue;
            }

            const anchor = SLOT_ANCHORS[slot] || [0, 0, 0];
            const slotGroup = new THREE.Group();
            slotGroup.name = `bot:${side}:slot:${slot}`;
            slotGroup.position.set(anchor[0], anchor[1], anchor[2]);
            slotGroup.userData = {
                side,
                slot,
                partId: part.id,
                instanceId: part.instanceId || null,
            };

            const model = createPartModel(THREE, part.id, { mode: 'fest', partData: part });
            if (!model) {
                slots[slot] = null;
                continue;
            }

            const meshEntries = [];
            model.group.traverse((obj) => {
                if (obj.isMesh) {
                    obj.userData.side = side;
                    obj.userData.slot = slot;
                    obj.userData.partId = part.id;
                    meshEntries.push({
                        mesh: obj,
                        origMaterial: obj.material,
                    });
                }
            });

            slotGroup.add(model.group);
            chassis.add(slotGroup);

            slots[slot] = {
                slot,
                part,
                model,
                slotGroup,
                anchor: [...anchor],
                meshEntries,
                destroyed: false,
                hitTimer: 0,
                hitDuration: 0.28,
                hitReflected: false,
                attackTimer: 0,
                attackDuration: 0.28,
            };
        }

        // Ground the assembled bot cleanly on y = 0
        chassis.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(chassis);
        let baseY = 1.05;
        if (Number.isFinite(bounds.min.y) && Number.isFinite(bounds.max.y)) {
            const hasLegs = Boolean(slots['Beine']);
            baseY = hasLegs ? -bounds.min.y : Math.max(-bounds.min.y + 0.18, 0.55);
        }
        chassis.position.y = baseY;

        const bot = {
            side,
            isOwn,
            baseX,
            baseY,
            baseYaw,
            root,
            chassis,
            aura,
            slots,
            recoilTimer: 0,
            dodgeTimer: 0,
            dashTimer: 0,
            koState: false,
            koProgress: 0,
            idlePhase: isOwn ? 0 : Math.PI,
        };

        // Sync initial destroyed states (if any part starts at 0 HP)
        for (const slot of ROBOT_SLOTS) {
            const entry = slots[slot];
            if (entry && partsData[slot]?.currentHP <= 0) {
                setSlotDestroyed(entry, true, isReducedMotionFn());
            }
        }

        bots[side] = bot;
    }

    function setSlotDestroyed(entry, destroyed, reducedMotion) {
        if (!entry || entry.destroyed === destroyed) return;
        entry.destroyed = destroyed;
        for (const item of entry.meshEntries) {
            item.mesh.material = destroyed ? destroyedMat : item.origMaterial;
        }
        if (destroyed && !reducedMotion) {
            if (entry.slot === 'L-Arm' || entry.slot === 'R-Arm') {
                entry.slotGroup.rotation.x = 0.52;
                entry.slotGroup.rotation.z = entry.slot === 'L-Arm' ? 0.18 : -0.18;
            } else if (entry.slot === 'Energie') {
                entry.slotGroup.rotation.x = -0.25;
            }
        } else if (!destroyed) {
            entry.slotGroup.rotation.set(0, 0, 0);
        }
    }

    assembleBot(ownSide, true);
    assembleBot(enemySide, false);

    // --- Reusable Combat Effects (Beam + Impact/Explosion Rings + Target Reticle) ---
    const beamGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1, 8));
    beamGeo.rotateX(Math.PI / 2);
    const ringEffectGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.055, 8, 20));
    const reticleGeo = trackGeo(new THREE.TorusGeometry(0.42, 0.045, 8, 28));
    const reticleMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
    }));
    const targetReticle = new THREE.Mesh(reticleGeo, reticleMat);
    targetReticle.visible = false;
    targetReticle.renderOrder = 999;
    scene.add(targetReticle);
    let selectedTargetSlot = null;

    const tmpVecA = new THREE.Vector3();
    const tmpVecB = new THREE.Vector3();
    const tmpMid = new THREE.Vector3();

    function getSlotWorldPos(side, slot, outVec) {
        const bot = bots[side];
        if (!bot) return outVec.set(0, 1.0, 0);
        const entry = bot.slots[slot] || bot.slots['Rumpf'];
        if (entry) {
            entry.slotGroup.updateMatrixWorld(true);
            entry.slotGroup.getWorldPosition(outVec);
            return outVec;
        }
        bot.chassis.updateMatrixWorld(true);
        bot.chassis.getWorldPosition(outVec);
        outVec.y += 0.4;
        return outVec;
    }

    function spawnBeam(fromSide, fromSlot, toSide, toSlot, colorHex) {
        getSlotWorldPos(fromSide, fromSlot, tmpVecA);
        getSlotWorldPos(toSide, toSlot, tmpVecB);
        const dist = Math.max(0.2, tmpVecA.distanceTo(tmpVecB));
        tmpMid.addVectors(tmpVecA, tmpVecB).multiplyScalar(0.5);

        const mat = new THREE.MeshBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.92,
        });
        const mesh = new THREE.Mesh(beamGeo, mat);
        mesh.position.copy(tmpMid);
        mesh.lookAt(tmpVecB);
        mesh.scale.set(1, 1, dist);
        scene.add(mesh);

        activeEffects.push({
            mesh,
            mat,
            type: 'beam',
            age: 0,
            duration: 0.24,
        });
    }

    function spawnBurstRing(side, slot, colorHex, maxScale = 2.4, duration = 0.36) {
        getSlotWorldPos(side, slot, tmpVecA);
        const mat = new THREE.MeshBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.95,
        });
        const mesh = new THREE.Mesh(ringEffectGeo, mat);
        mesh.position.copy(tmpVecA);
        mesh.lookAt(camera.position);
        scene.add(mesh);

        activeEffects.push({
            mesh,
            mat,
            type: 'ring',
            age: 0,
            duration,
            maxScale,
        });
    }

    // --- Camera & Sizing ---
    let lastCssW = 0;
    let lastCssH = 0;

    function updateCameraAndSize() {
        const rect = container.getBoundingClientRect();
        const cssW = Math.max(160, Math.round(rect.width || container.clientWidth || 360));
        const cssH = Math.max(140, Math.round(rect.height || container.clientHeight || 220));
        const isNarrow = cssW < 640;
        const dpr = Math.min(window.devicePixelRatio || 1, isNarrow ? MAX_DPR_MOBILE : MAX_DPR_DESKTOP);

        if (cssW !== lastCssW || cssH !== lastCssH) {
            lastCssW = cssW;
            lastCssH = cssH;
            renderer.setPixelRatio(dpr);
            renderer.setSize(cssW, cssH, false);

            const aspect = cssW / cssH;
            const halfV = ((CAMERA_FOV * Math.PI) / 180) / 2;
            const tanHalfV = Math.tan(halfV);
            const distH = (1.42 / tanHalfV) * 1.15;
            const distW = (3.05 / (tanHalfV * aspect)) * 1.12;
            const distance = Math.max(distH, distW);

            camera.aspect = aspect;
            camera.position.set(0, 1.25 + distance * 0.22, distance);
            camera.lookAt(0, 0.96, 0);
            camera.updateProjectionMatrix();
        }
    }

    // --- Animation Step & Render Loop ---
    let lastTime = 0;

    function applyBotFrame(bot, dt, nowSec, reduced) {
        const dir = bot.isOwn ? 1 : -1;

        // Idle subtle breathing/hover (disabled in reduced motion or KO)
        const idleY = (!reduced && !bot.koState)
            ? Math.sin(nowSec * 2.4 + bot.idlePhase) * 0.035
            : 0;

        // Recoil offset
        let recoilX = 0;
        if (bot.recoilTimer > 0) {
            bot.recoilTimer = Math.max(0, bot.recoilTimer - dt);
            if (!reduced) {
                const t = bot.recoilTimer / 0.24;
                recoilX = -dir * Math.sin(t * Math.PI) * 0.26;
            }
        }

        // Dodge sidestep
        let dodgeZ = 0;
        let dodgeTilt = 0;
        if (bot.dodgeTimer > 0) {
            bot.dodgeTimer = Math.max(0, bot.dodgeTimer - dt);
            if (!reduced) {
                const t = bot.dodgeTimer / 0.34;
                dodgeZ = Math.sin(t * Math.PI) * 0.45;
                dodgeTilt = -dir * Math.sin(t * Math.PI) * 0.22;
            }
        }

        // Dash aura & forward lean
        let dashLean = 0;
        if (bot.dashTimer > 0) {
            bot.dashTimer = Math.max(0, bot.dashTimer - dt);
            bot.aura.visible = true;
            if (!reduced) {
                bot.aura.rotation.z += dt * 3.5;
                dashLean = dir * 0.12;
            }
        } else {
            bot.aura.visible = false;
        }

        // KO tilt
        let koRoll = 0;
        let koDrop = 0;
        if (bot.koState) {
            bot.koProgress = Math.min(1, bot.koProgress + dt * 2.6);
            if (!reduced) {
                const ease = 1 - Math.pow(1 - bot.koProgress, 3);
                koRoll = -dir * ease * 1.15;
                koDrop = -ease * 0.48;
            }
        }

        bot.root.position.set(bot.baseX + recoilX, Math.max(-0.55, koDrop), dodgeZ);
        bot.root.rotation.set(0, bot.baseYaw, dodgeTilt + koRoll + dashLean);
        bot.chassis.position.y = bot.baseY + idleY;

        // Per-slot attack lunge & hit flash
        for (const slot of ROBOT_SLOTS) {
            const entry = bot.slots[slot];
            if (!entry) continue;

            if (entry.attackTimer > 0) {
                entry.attackTimer = Math.max(0, entry.attackTimer - dt);
                if (!reduced) {
                    const t = entry.attackTimer / entry.attackDuration;
                    const lunge = Math.sin(t * Math.PI) * 0.42;
                    entry.slotGroup.position.set(entry.anchor[0], entry.anchor[1], entry.anchor[2] + lunge);
                }
            } else {
                entry.slotGroup.position.set(entry.anchor[0], entry.anchor[1], entry.anchor[2]);
            }

            if (entry.hitTimer > 0) {
                entry.hitTimer = Math.max(0, entry.hitTimer - dt);
                const matToUse = entry.hitTimer > 0
                    ? (entry.hitReflected ? reflectFlashMat : hitFlashMat)
                    : (entry.destroyed ? destroyedMat : null);
                for (const m of entry.meshEntries) {
                    m.mesh.material = matToUse || m.origMaterial;
                }
            }
        }
    }

    function updateEffects(dt, reduced) {
        for (let i = activeEffects.length - 1; i >= 0; i--) {
            const fx = activeEffects[i];
            fx.age += dt;
            const progress = Math.min(1, fx.age / fx.duration);
            if (fx.type === 'ring') {
                const scale = reduced ? (fx.maxScale * 0.65) : (0.5 + progress * fx.maxScale);
                fx.mesh.scale.set(scale, scale, scale);
                fx.mat.opacity = 1 - progress;
            } else if (fx.type === 'beam') {
                fx.mat.opacity = 1 - progress;
            }
            if (fx.age >= fx.duration) {
                scene.remove(fx.mesh);
                fx.mat.dispose();
                activeEffects.splice(i, 1);
            }
        }
    }

    function updateTargetReticle(nowSec, reduced) {
        const entry = selectedTargetSlot ? bots[enemySide]?.slots?.[selectedTargetSlot] : null;
        if (!entry || entry.destroyed) {
            targetReticle.visible = false;
            return;
        }
        getSlotWorldPos(enemySide, selectedTargetSlot, tmpVecA);
        targetReticle.position.copy(tmpVecA);
        targetReticle.lookAt(camera.position);
        const pulse = reduced ? 1 : (1 + Math.sin(nowSec * 6.5) * 0.1);
        targetReticle.scale.set(pulse, pulse, pulse);
        targetReticle.visible = true;
    }

    function renderSingleFrame(dt = 0, nowMs = performance.now()) {
        if (disposed) return;
        updateCameraAndSize();
        const reduced = isReducedMotionFn();
        const nowSec = nowMs * 0.001;
        backdrop?.update(dt, nowSec, reduced);
        applyBotFrame(bots[ownSide], dt, nowSec, reduced);
        applyBotFrame(bots[enemySide], dt, nowSec, reduced);
        updateTargetReticle(nowSec, reduced);
        updateEffects(dt, reduced);
        renderer.render(scene, camera);
    }

    function hasTransientWork() {
        if (activeEffects.length > 0) return true;
        for (const side of [ownSide, enemySide]) {
            const b = bots[side];
            if (b.recoilTimer > 0 || b.dodgeTimer > 0 || b.dashTimer > 0) return true;
            if (b.koState && b.koProgress < 1) return true;
            for (const slot of ROBOT_SLOTS) {
                const e = b.slots[slot];
                if (e && (e.hitTimer > 0 || e.attackTimer > 0)) return true;
            }
        }
        return false;
    }

    function loop(nowMs) {
        rafId = null;
        if (disposed) return;
        if (typeof document !== 'undefined' && document.hidden) return;

        const dt = lastTime ? Math.min(0.1, Math.max(0, (nowMs - lastTime) * 0.001)) : 0.016;
        lastTime = nowMs;
        renderSingleFrame(dt, nowMs);

        if (!isReducedMotionFn() || hasTransientWork()) {
            rafId = requestAnimationFrame(loop);
        } else {
            lastTime = 0;
        }
    }

    function ensureLoop() {
        if (disposed || rafId !== null) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        if (isReducedMotionFn() && !hasTransientWork()) {
            renderSingleFrame(0, performance.now());
            return;
        }
        lastTime = 0;
        rafId = requestAnimationFrame(loop);
    }

    function stopLoop() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        lastTime = 0;
    }

    // ResizeObserver, visibility & webglcontextlost
    if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => {
            if (!disposed) renderSingleFrame(0, performance.now());
        });
        resizeObserver.observe(container);
    }

    onVisibility = () => {
        if (document.hidden) stopLoop();
        else ensureLoop();
    };
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibility);
    }

    onWebGLContextLost = (event) => {
        if (disposed) return;
        if (event && typeof event.preventDefault === 'function') {
            event.preventDefault();
        }
        destroy({ skipLoseContext: true });
        if (typeof onContextLost === 'function') {
            onContextLost();
        }
    };
    if (typeof canvas.addEventListener === 'function') {
        canvas.addEventListener('webglcontextlost', onWebGLContextLost);
    }

    function syncFromSim(currentSim) {
        if (disposed || !currentSim?.sides) return;
        latestSim = currentSim;
        const reduced = isReducedMotionFn();
        let changed = false;
        for (const side of [ownSide, enemySide]) {
            const parts = currentSim.sides[side]?.parts || {};
            const bot = bots[side];
            for (const slot of ROBOT_SLOTS) {
                const entry = bot.slots[slot];
                if (!entry) continue;
                const isDestroyed = Boolean(parts[slot] && parts[slot].currentHP <= 0);
                if (entry.destroyed !== isDestroyed) {
                    setSlotDestroyed(entry, isDestroyed, reduced);
                    changed = true;
                }
            }
        }
        if (changed && isReducedMotionFn()) {
            renderSingleFrame(0, performance.now());
        }
    }

    function playAnimation(anim) {
        if (disposed || !anim) return;
        const reduced = isReducedMotionFn();
        switch (anim.type) {
            case 'attack': {
                const attacker = bots[anim.side];
                const entry = attacker?.slots?.[anim.slot];
                if (entry) {
                    entry.attackTimer = entry.attackDuration;
                }
                const beamColor = anim.side === ownSide ? 0x34d399 : 0xf87171;
                spawnBeam(anim.side, anim.slot, anim.targetSide, anim.targetSlot || 'Rumpf', beamColor);
                break;
            }
            case 'hit': {
                const defender = bots[anim.side];
                const entry = defender?.slots?.[anim.slot];
                if (entry) {
                    entry.hitTimer = entry.hitDuration;
                    entry.hitReflected = Boolean(anim.reflected);
                }
                if (defender) {
                    defender.recoilTimer = 0.24;
                }
                spawnBurstRing(anim.side, anim.slot || 'Rumpf', anim.reflected ? 0xc084fc : 0xfbbf24, 1.8, 0.30);
                break;
            }
            case 'dodge': {
                const defender = bots[anim.side];
                if (defender) {
                    defender.dodgeTimer = 0.34;
                }
                spawnBurstRing(anim.side, 'Rumpf', 0x06b6d4, 2.2, 0.36);
                break;
            }
            case 'dash': {
                const bot = bots[anim.side];
                if (bot) {
                    bot.dashTimer = Math.max(0.4, (anim.durationMs || 1200) / 1000);
                }
                spawnBurstRing(anim.side, 'Beine', 0x22d3ee, 2.0, 0.32);
                break;
            }
            case 'part_destroyed': {
                const bot = bots[anim.side];
                const entry = bot?.slots?.[anim.slot];
                if (entry) {
                    setSlotDestroyed(entry, true, reduced);
                }
                spawnBurstRing(anim.side, anim.slot || 'Rumpf', 0xef4444, 2.8, 0.48);
                break;
            }
            case 'revive':
            case 'heal': {
                spawnBurstRing(anim.side, anim.slot || 'Rumpf', anim.type === 'revive' ? 0xf43f5e : 0x10b981, 2.1, 0.40);
                break;
            }
            case 'ko': {
                const triggerKo = (side) => {
                    const bot = bots[side];
                    if (!bot) return;
                    bot.koState = true;
                    if (reduced) {
                        bot.koProgress = 1;
                        for (const slot of ROBOT_SLOTS) {
                            if (bot.slots[slot]) setSlotDestroyed(bot.slots[slot], true, true);
                        }
                    }
                    spawnBurstRing(side, 'Rumpf', 0xef4444, 3.2, 0.55);
                };
                if (anim.loser === 'both') {
                    triggerKo('a');
                    triggerKo('b');
                } else if (anim.loser === 'a' || anim.loser === 'b') {
                    triggerKo(anim.loser);
                }
                break;
            }
            default:
                break;
        }
        ensureLoop();
        if (reduced && !reducedFlushTimer) {
            reducedFlushTimer = setTimeout(() => {
                reducedFlushTimer = null;
                if (!disposed) renderSingleFrame(0.05, performance.now());
            }, 60);
        }
    }

    function getPartObject(side, slot) {
        return bots[side]?.slots?.[slot]?.slotGroup || null;
    }

    function setSelectedTarget(slot) {
        selectedTargetSlot = typeof slot === 'string' ? slot : null;
        if (!disposed && isReducedMotionFn()) {
            renderSingleFrame(0, performance.now());
        }
    }

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    /**
     * Vorderstes Teil unter dem Punkt, geprüft nur gegen die Flächen der übergebenen Slots.
     * Die Wireframe-Linien darunter bleiben außen vor, sie kosten ein Vielfaches der Flächen.
     */
    function partAtClientPoint(clientX, clientY, rect, slotEntries) {
        pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);

        const [hit] = raycaster.intersectObjects(meshesOf(slotEntries), false);
        return hit ? { side: hit.object.userData.side, slot: hit.object.userData.slot } : null;
    }

    function meshesOf(slotEntries) {
        return slotEntries.flatMap((entry) => entry?.meshEntries.map(({ mesh }) => mesh) ?? []);
    }

    /**
     * Teil unter dem Punkt. Liegt dort kein wählbares Gegner-Teil, zählt das nächstgelegene
     * im Umkreis von `tolerance` px: Die sichtbaren Teile sind für eine Fingerkuppe zu schmal.
     * Wracks und der eigene Bot verdecken dabei nichts.
     */
    function pickPartAtClientPoint(clientX, clientY, { tolerance = TOUCH_TOLERANCE_PX } = {}) {
        if (disposed) return null;
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;

        const selectable = (slot) => resolveValidTargetSlot(latestSim, enemySide, slot) !== null;

        const all = [ownSide, enemySide].flatMap((side) => Object.values(bots[side].slots));
        const direct = partAtClientPoint(clientX, clientY, rect, all);
        if (tolerance <= 0 || (direct?.side === enemySide && selectable(direct.slot))) return direct;

        const targets = ROBOT_SLOTS.filter(selectable).map((slot) => bots[enemySide].slots[slot]);
        const candidates = screenCandidates(THREE, meshesOf(targets), camera, rect, { x: clientX, y: clientY }, tolerance);
        // Der erste Kandidat trifft fast immer; die Grenze deckelt nur Fehlschüsse an Kanten.
        for (const candidate of candidates.slice(0, MAX_PICK_RAYCASTS - 1)) {
            const near = partAtClientPoint(candidate.x, candidate.y, rect, targets);
            if (near) return near;
        }
        return direct;
    }

    function onMotionChange() {
        if (disposed) return;
        if (isReducedMotionFn()) {
            stopLoop();
            renderSingleFrame(0, performance.now());
        } else {
            ensureLoop();
        }
    }

    function destroy(opts = {}) {
        if (disposed) return;
        disposed = true;
        stopLoop();
        for (const fx of activeEffects) {
            scene.remove(fx.mesh);
        }
        cleanupResources(opts);
    }

    function getRenderStats() {
        return {
            mode: 'webgl',
            calls: renderer?.info?.render?.calls ?? 0,
            triangles: renderer?.info?.render?.triangles ?? 0,
            geometries: renderer?.info?.memory?.geometries ?? 0,
            textures: renderer?.info?.memory?.textures ?? 0,
        };
    }

    // Initial render immediately
    renderSingleFrame(0, performance.now());
    ensureLoop();

    return {
        mode: 'webgl',
        syncFromSim,
        playAnimation,
        getPartObject,
        setSelectedTarget,
        pickPartAtClientPoint,
        getRenderStats,
        onMotionChange,
        destroy,
    };
    } catch (err) {
        disposed = true;
        cleanupResources();
        throw err;
    }
}

/**
 * Mounts the Arena Scene into `container` for a given `sim` state and `ownSide`.
 * Returns a synchronous controller handle; Three.js loads asynchronously and falls back
 * gracefully to 2D if WebGL or Three.js is unavailable.
 */
export function mountArenaScene(container, sim, options = {}) {
    if (!container || !sim?.sides) {
        return {
            getMode: () => 'none',
            getRenderStats: () => ({ mode: 'none', calls: 0, triangles: 0, geometries: 0, textures: 0 }),
            syncFromSim() {},
            playAnimations() {},
            getPartObject: () => null,
            setSelectedTarget() {},
            pickPartAtClientPoint: () => null,
            destroy() {},
        };
    }

    const { ownSide, enemySide } = resolveArenaSides(options.ownSide);
    const loadThree = options.loadThree || defaultLoadThree;
    const force2D = Boolean(options.force2D);
    const stageConfig = options.theme || getArenaTheme(options.arenaId);

    let destroyed = false;
    let activeRenderer = null;
    const pendingAnimations = [];
    let latestSim = sim;
    let currentTargetSlot = null;
    let currentTargetStrong = false;

    const motionQuery = queryReducedMotion();
    const isReducedMotion = () => Boolean(motionQuery?.matches);
    const onMotionPrefChange = () => {
        if (activeRenderer?.onMotionChange) {
            activeRenderer.onMotionChange();
        }
    };
    if (motionQuery && typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', onMotionPrefChange);
    }

    container.innerHTML = '';
    container.dataset.renderMode = 'loading';
    createNameplatesLayer(container, ownSide, enemySide);
    const calloutLayer = createStageCalloutLayer(container);
    const targetPill = document.createElement('div');
    targetPill.className = 'arena-target-pill hidden';
    targetPill.dataset.targetSlot = '';
    targetPill.dataset.targetStrong = 'false';
    container.appendChild(targetPill);

    function syncTargetPill() {
        if (!targetPill) return;
        if (!currentTargetSlot) {
            targetPill.classList.add('hidden');
            targetPill.dataset.targetSlot = '';
            targetPill.dataset.targetStrong = 'false';
            targetPill.textContent = '';
            return;
        }
        targetPill.classList.remove('hidden');
        targetPill.dataset.targetSlot = currentTargetSlot;
        targetPill.dataset.targetStrong = currentTargetStrong ? 'true' : 'false';
        targetPill.classList.toggle('is-strong', currentTargetStrong);
        targetPill.textContent = currentTargetStrong
            ? `🎯 Ziel: ${getSlotShortLabel(currentTargetSlot)} · stark`
            : `🎯 Ziel: ${getSlotShortLabel(currentTargetSlot)}`;
    }
    const calloutTimers = new Set();
    const activeCallouts = { left: [], right: [] };

    function layoutCallouts(sideKey) {
        const list = activeCallouts[sideKey];
        if (!list) return;
        // Priority items (ZERSTÖRT, K.O.!) always occupy the top lanes
        list.sort((a, b) => Number(b.priority) - Number(a.priority) || a.seq - b.seq);
        list.forEach((entry, idx) => {
            entry.el.style.top = `${42 + idx * 26}px`;
        });
    }

    let calloutSeq = 0;

    function pushCallout(targetSide, text, tone, durationMs, priority = false) {
        if (!calloutLayer || destroyed || !text) return;
        const sideKey = targetSide === ownSide ? 'left' : 'right';
        const el = document.createElement('div');
        el.className = `arena-callout arena-callout--${tone} ${sideKey === 'left' ? 'is-left' : 'is-right'}`;
        el.textContent = text;
        if (isReducedMotion()) {
            el.classList.add('is-reduced');
        }
        calloutLayer.appendChild(el);

        const entry = { el, priority, seq: ++calloutSeq };
        activeCallouts[sideKey].push(entry);
        layoutCallouts(sideKey);

        const id = setTimeout(() => {
            calloutTimers.delete(id);
            const list = activeCallouts[sideKey];
            const idx = list.indexOf(entry);
            if (idx >= 0) list.splice(idx, 1);
            el.remove();
            layoutCallouts(sideKey);
        }, durationMs);
        calloutTimers.add(id);
    }

    function spawnCallout(anim) {
        if (!calloutLayer || destroyed) return;
        if (anim.type === 'ko') {
            if (anim.loser === 'both') {
                pushCallout(ownSide, 'K.O.!', 'destroyed', 1600, true);
                pushCallout(enemySide, 'K.O.!', 'destroyed', 1600, true);
            } else if (anim.loser === 'a' || anim.loser === 'b') {
                pushCallout(anim.loser, 'K.O.!', 'destroyed', 1600, true);
            }
            return;
        }

        let text = null;
        let tone = 'damage';
        let priority = false;

        if (anim.type === 'hit') {
            if (anim.special === 'last_stand') {
                text = anim.text || 'Überlebt!';
                tone = 'cyan';
            } else if (anim.strong) {
                text = `-${anim.damage} STARK!`;
                tone = 'strong';
            } else {
                text = `-${anim.damage}`;
                tone = anim.reflected ? 'purple' : 'damage';
            }
        } else if (anim.type === 'dodge') {
            text = anim.text || 'Ausgewichen!';
            tone = 'cyan';
        } else if (anim.type === 'dash') {
            text = anim.text || 'DASH!';
            tone = 'cyan';
        } else if (anim.type === 'part_destroyed') {
            text = `${getSlotShortLabel(anim.slot)} ZERSTÖRT!`;
            tone = 'destroyed';
            priority = true;
        } else if (anim.type === 'heal' || anim.type === 'revive') {
            text = anim.text || `+${anim.healAmount || 0}`;
            tone = anim.type === 'revive' ? 'revive' : 'heal';
        }

        if (text) {
            pushCallout(anim.side, text, tone, 950, priority);
        }
    }

    function activateFallback2D() {
        if (destroyed || activeRenderer) return;
        activeRenderer = create2DArenaRenderer(container, latestSim, ownSide, enemySide, isReducedMotion, stageConfig);
        flushPending();
    }

    function handleWebGLContextLost() {
        if (destroyed) return;
        activeRenderer = null;
        activateFallback2D();
    }

    function flushPending() {
        if (!activeRenderer || destroyed) return;
        activeRenderer.syncFromSim(latestSim);
        if (activeRenderer.setSelectedTarget) {
            activeRenderer.setSelectedTarget(currentTargetSlot);
        }
        while (pendingAnimations.length > 0) {
            const anim = pendingAnimations.shift();
            activeRenderer.playAnimation(anim);
        }
    }

    if (force2D) {
        activateFallback2D();
    } else {
        Promise.resolve()
            .then(() => loadThree())
            .then((THREE) => {
                if (destroyed) return;
                if (container.isConnected === false) return;
                const webgl = create3DArenaRenderer(
                    THREE,
                    container,
                    latestSim,
                    ownSide,
                    enemySide,
                    isReducedMotion,
                    handleWebGLContextLost,
                    stageConfig
                );
                if (webgl) {
                    activeRenderer = webgl;
                    flushPending();
                } else {
                    activateFallback2D();
                }
            })
            .catch((err) => {
                console.warn('[arenaScene] 3D-Initialisierung fehlgeschlagen, wechsle auf 2D-Rückfall:', err);
                activateFallback2D();
            });
    }

    return {
        getMode() {
            return activeRenderer ? activeRenderer.mode : 'loading';
        },
        getRenderStats() {
            if (!activeRenderer?.getRenderStats) {
                return { mode: 'loading', calls: 0, triangles: 0, geometries: 0, textures: 0 };
            }
            return activeRenderer.getRenderStats();
        },
        syncFromSim(currentSim) {
            latestSim = currentSim;
            if (activeRenderer) {
                activeRenderer.syncFromSim(currentSim);
            }
        },
        playAnimations(animations) {
            if (destroyed || !Array.isArray(animations) || animations.length === 0) return;
            for (const anim of animations) {
                spawnCallout(anim);
                if (activeRenderer) {
                    activeRenderer.playAnimation(anim);
                } else {
                    pendingAnimations.push(anim);
                }
            }
        },
        getPartObject(side, slot) {
            return activeRenderer ? activeRenderer.getPartObject(side, slot) : null;
        },
        setSelectedTarget(slot, opts = {}) {
            currentTargetSlot = typeof slot === 'string' ? slot : null;
            currentTargetStrong = Boolean(currentTargetSlot && opts.strong);
            syncTargetPill();
            if (activeRenderer?.setSelectedTarget) {
                activeRenderer.setSelectedTarget(currentTargetSlot);
            }
        },
        pickPartAtClientPoint(clientX, clientY, options) {
            return activeRenderer ? activeRenderer.pickPartAtClientPoint(clientX, clientY, options) : null;
        },
        destroy() {
            if (destroyed) return;
            destroyed = true;
            if (motionQuery && typeof motionQuery.removeEventListener === 'function') {
                motionQuery.removeEventListener('change', onMotionPrefChange);
            }
            for (const id of calloutTimers) clearTimeout(id);
            calloutTimers.clear();
            pendingAnimations.length = 0;
            if (activeRenderer) {
                activeRenderer.destroy();
                activeRenderer = null;
            }
            container.innerHTML = '';
            delete container.dataset.renderMode;
            delete container.dataset.arenaTheme;
        },
    };
}
