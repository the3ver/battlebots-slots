/**
 * Procedural 3D Arena Backdrop & Scenery Builder.
 * Builds sky gradient + geometric silhouettes + subtle ambient motion from pure code
 * (no image textures, no extra dependencies). Every created geometry and material is
 * registered via `trackGeo` / `trackMat` for deterministic disposal.
 */

function createSkyBackdrop(THREE, trackGeo, trackMat, bg) {
    // Vertical 3-band gradient via vertex colors on a segmented plane (1 draw call, 0 textures)
    const geo = trackGeo(new THREE.PlaneGeometry(38, 22, 1, 2));
    const pos = geo.attributes.position;
    const topColor = new THREE.Color(bg.skyTop);
    const midColor = new THREE.Color(bg.skyHorizon);
    const botColor = new THREE.Color(bg.skyBottom);

    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const c = y > 2 ? topColor : (y < -2 ? botColor : midColor);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = trackMat(new THREE.MeshBasicMaterial({
        vertexColors: true,
        depthWrite: false,
        fog: false,
    }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 2.2, -14.5);
    mesh.renderOrder = -10;
    return mesh;
}

/**
 * Deterministic pseudo-random helper so particles start in clean, repeatable positions.
 */
function seededUnit(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
}

function createAmbientParticles(THREE, trackGeo, trackMat, bg, count, mode) {
    const positions = new Float32Array(count * 3);
    const baseData = [];
    for (let i = 0; i < count; i++) {
        const rx = (seededUnit(i * 3 + 1) - 0.5) * 12.5;
        const ry = 0.2 + seededUnit(i * 3 + 2) * 4.8;
        const rz = -3.8 - seededUnit(i * 3 + 3) * 5.2;
        positions[i * 3] = rx;
        positions[i * 3 + 1] = ry;
        positions[i * 3 + 2] = rz;
        baseData.push({
            x: rx,
            y: ry,
            z: rz,
            speed: 0.28 + seededUnit(i * 7 + 5) * 0.55,
            phase: seededUnit(i * 11 + 9) * Math.PI * 2,
        });
    }

    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = trackMat(new THREE.PointsMaterial({
        color: bg.particleColor,
        size: mode === 'sparks' ? 0.16 : 0.11,
        transparent: true,
        opacity: bg.particleOpacity ?? 0.4,
        depthWrite: false,
    }));

    const points = new THREE.Points(geo, mat);
    points.name = `scenery:particles:${mode}`;

    function update(dt, nowSec, reduced) {
        if (reduced || dt <= 0) return;
        const attr = geo.attributes.position;
        for (let i = 0; i < count; i++) {
            const b = baseData[i];
            if (mode === 'sparks') {
                let y = attr.getY(i) + dt * b.speed * 1.45;
                if (y > 5.2) y = 0.15;
                const x = b.x + Math.sin(nowSec * 1.8 + b.phase) * 0.22;
                attr.setXYZ(i, x, y, b.z);
            } else {
                const x = b.x + Math.sin(nowSec * 0.45 * b.speed + b.phase) * 0.35;
                const y = b.y + Math.cos(nowSec * 0.55 * b.speed + b.phase) * 0.16;
                attr.setXYZ(i, x, y, b.z);
            }
        }
        attr.needsUpdate = true;
    }

    return { points, update };
}

function addBox(THREE, group, trackGeo, trackMat, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    group.add(mesh);
    return mesh;
}

function buildScrapyardScenery(THREE, group, trackGeo, trackMat, bg) {
    const darkMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteDark }));
    const midMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteMid }));
    const glowMat = trackMat(new THREE.MeshBasicMaterial({
        color: bg.accentGlow,
        transparent: true,
        opacity: 0.26,
    }));

    // Distant jagged scrap mounds (3 low faceted heaps)
    const moundSpecs = [
        { r: 2.8, h: 1.8, segs: 5, x: -4.2, z: -8.6, mat: darkMat },
        { r: 3.4, h: 2.1, segs: 6, x: 0.4, z: -10.2, mat: midMat },
        { r: 2.9, h: 1.9, segs: 5, x: 4.5, z: -8.4, mat: darkMat },
    ];
    for (const m of moundSpecs) {
        const mesh = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(m.r, m.h, m.segs)), m.mat);
        mesh.position.set(m.x, m.h * 0.45 - 0.2, m.z);
        group.add(mesh);
    }

    // Industrial crane mast + angled boom on left-back (framed cleanly inside viewport)
    addBox(THREE, group, trackGeo, trackMat, 0.26, 3.2, 0.26, -3.5, 1.4, -7.6, darkMat, 0, 0, 0.04);
    addBox(THREE, group, trackGeo, trackMat, 3.4, 0.20, 0.20, -1.9, 2.75, -7.6, darkMat, 0, 0, 0.18);
    addBox(THREE, group, trackGeo, trackMat, 0.05, 1.15, 0.05, -0.5, 2.45, -7.6, midMat);

    // Bent steel girders / scrap slabs on right-back
    addBox(THREE, group, trackGeo, trackMat, 0.20, 2.7, 0.20, 3.2, 1.15, -7.2, midMat, 0, 0, -0.28);
    addBox(THREE, group, trackGeo, trackMat, 0.18, 2.3, 0.18, 4.0, 1.0, -7.5, darkMat, 0, 0, 0.22);

    // Subtle dusty sun-glow horizon strip
    const haze = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(18, 1.6)), glowMat);
    haze.position.set(0, 1.2, -12.8);
    group.add(haze);

    const particles = createAmbientParticles(THREE, trackGeo, trackMat, bg, 18, 'dust');
    group.add(particles.points);
    return particles.update;
}

function buildForgeScenery(THREE, group, trackGeo, trackMat, bg) {
    const darkMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteDark }));
    const midMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteMid }));
    const moltenMat = trackMat(new THREE.MeshBasicMaterial({
        color: bg.accentGlow,
        transparent: true,
        opacity: 0.42,
    }));

    // Molten furnace glow strip along back floor
    const moltenBand = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(14, 1.35)), moltenMat);
    moltenBand.position.set(0, 0.7, -10.5);
    group.add(moltenBand);

    // Two tall forge smokestacks / pillars flanking left & right
    const stackGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.68, 5.6, 10));
    const leftStack = new THREE.Mesh(stackGeo, darkMat);
    leftStack.position.set(-4.6, 2.6, -8.2);
    group.add(leftStack);

    const rightStack = new THREE.Mesh(stackGeo, darkMat);
    rightStack.position.set(4.6, 2.6, -8.2);
    group.add(rightStack);

    // Heavy overhead steel gantry beam + inner furnace frame pillars
    addBox(THREE, group, trackGeo, trackMat, 10.6, 0.34, 0.45, 0, 3.05, -8.2, darkMat);
    addBox(THREE, group, trackGeo, trackMat, 0.36, 3.2, 0.36, -2.1, 1.5, -8.4, midMat);
    addBox(THREE, group, trackGeo, trackMat, 0.36, 3.2, 0.36, 2.1, 1.5, -8.4, midMat);

    // Anvil / crucible block silhouette in center-back
    addBox(THREE, group, trackGeo, trackMat, 2.4, 1.1, 0.6, 0, 0.45, -8.8, darkMat);
    addBox(THREE, group, trackGeo, trackMat, 3.0, 0.35, 0.65, 0, 1.1, -8.8, midMat);

    const particles = createAmbientParticles(THREE, trackGeo, trackMat, bg, 24, 'sparks');
    group.add(particles.points);

    return (dt, nowSec, reduced) => {
        particles.update(dt, nowSec, reduced);
        if (!reduced) {
            moltenMat.opacity = 0.36 + Math.sin(nowSec * 2.2) * 0.06;
        } else {
            moltenMat.opacity = 0.38;
        }
    };
}

function buildTeslaScenery(THREE, group, trackGeo, trackMat, bg) {
    const darkMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteDark }));
    const midMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteMid }));
    const glowMat = trackMat(new THREE.MeshBasicMaterial({
        color: bg.accentGlow,
        transparent: true,
        opacity: 0.62,
    }));

    // Dome structural ribs arching over the background
    const ribGeo1 = trackGeo(new THREE.TorusGeometry(5.6, 0.09, 6, 32, Math.PI));
    const rib1 = new THREE.Mesh(ribGeo1, midMat);
    rib1.position.set(0, -1.6, -8.6);
    group.add(rib1);

    const ribGeo2 = trackGeo(new THREE.TorusGeometry(7.2, 0.08, 6, 32, Math.PI));
    const rib2 = new THREE.Mesh(ribGeo2, darkMat);
    rib2.position.set(0, -2.4, -10.4);
    group.add(rib2);

    // Symmetrical Tesla coils (left & right, toroids + glowing orbs cleanly in frame)
    const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.26, 2.4, 10));
    const toroidGeo = trackGeo(new THREE.TorusGeometry(0.46, 0.11, 8, 20));
    const orbGeo = trackGeo(new THREE.SphereGeometry(0.24, 12, 10));

    for (const xPos of [-2.85, 2.85]) {
        const shaft = new THREE.Mesh(shaftGeo, darkMat);
        shaft.position.set(xPos, 1.15, -7.8);
        group.add(shaft);

        const toroid = new THREE.Mesh(toroidGeo, midMat);
        toroid.rotation.x = Math.PI / 2;
        toroid.position.set(xPos, 2.25, -7.8);
        group.add(toroid);

        const orb = new THREE.Mesh(orbGeo, glowMat);
        orb.position.set(xPos, 2.6, -7.8);
        group.add(orb);
    }

    // Subtle jagged lightning arc between the two coil orbs (1 draw call)
    const arcSegments = 9;
    const arcPositions = new Float32Array((arcSegments + 1) * 3);
    const fillArc = (seed) => {
        for (let i = 0; i <= arcSegments; i++) {
            const t = i / arcSegments;
            const x = -2.85 + t * 5.7;
            const jitter = (i === 0 || i === arcSegments) ? 0 : (seededUnit(seed + i * 17) - 0.5) * 0.55;
            const y = 2.6 + Math.sin(t * Math.PI) * 0.35 + jitter;
            arcPositions[i * 3] = x;
            arcPositions[i * 3 + 1] = y;
            arcPositions[i * 3 + 2] = -7.8;
        }
    };
    fillArc(1);
    const arcGeo = trackGeo(new THREE.BufferGeometry());
    arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
    const arcMat = trackMat(new THREE.LineBasicMaterial({
        color: bg.accentGlow,
        transparent: true,
        opacity: 0.42,
    }));
    const arcLine = new THREE.Line(arcGeo, arcMat);
    group.add(arcLine);

    const particles = createAmbientParticles(THREE, trackGeo, trackMat, bg, 16, 'dust');
    group.add(particles.points);

    let arcBucket = 0;
    return (dt, nowSec, reduced) => {
        particles.update(dt, nowSec, reduced);
        if (reduced) {
            arcMat.opacity = 0.28;
            return;
        }
        // Subtle intermittent pulse (max 0.45 — stays clearly dimmer than hit beams)
        const pulse = Math.sin(nowSec * 3.1) * Math.sin(nowSec * 7.3);
        const bucket = Math.floor(nowSec * 6);
        if (bucket !== arcBucket) {
            arcBucket = bucket;
            fillArc(bucket * 13);
            arcGeo.attributes.position.needsUpdate = true;
        }
        arcMat.opacity = pulse > 0.2 ? 0.42 : 0.14;
    };
}

function buildCitadelScenery(THREE, group, trackGeo, trackMat, bg) {
    const darkMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteDark }));
    const midMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteMid }));
    const moonMat = trackMat(new THREE.MeshBasicMaterial({
        color: bg.accentGlow,
        fog: false,
    }));
    const haloMat = trackMat(new THREE.MeshBasicMaterial({
        color: bg.accentGlow,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        fog: false,
    }));

    // Iconic crimson Blood Moon centered cleanly inside the upper sky
    const moon = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.25, 32)), moonMat);
    moon.position.set(0, 2.35, -12.0);
    group.add(moon);

    const halo = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.85, 32)), haloMat);
    halo.position.set(0, 2.35, -12.2);
    group.add(halo);

    // Gothic citadel towers + pointed spires flanking the blood moon (spires clearly visible)
    const towerSpecs = [
        { x: -3.7, w: 0.85, h: 2.3, spireH: 1.25, z: -9.0, mat: darkMat },
        { x: -2.15, w: 0.68, h: 1.85, spireH: 1.05, z: -9.8, mat: midMat },
        { x: 2.15, w: 0.68, h: 1.85, spireH: 1.05, z: -9.8, mat: midMat },
        { x: 3.7, w: 0.85, h: 2.3, spireH: 1.25, z: -9.0, mat: darkMat },
    ];
    for (const t of towerSpecs) {
        addBox(THREE, group, trackGeo, trackMat, t.w, t.h, 0.8, t.x, t.h * 0.5 - 0.2, t.z, t.mat);
        const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(t.w * 0.72, t.spireH, 4)), t.mat);
        spire.position.set(t.x, t.h - 0.2 + t.spireH * 0.5, t.z);
        spire.rotation.y = Math.PI / 4;
        group.add(spire);
    }

    // Low curtain wall connecting the towers
    addBox(THREE, group, trackGeo, trackMat, 10.6, 1.4, 0.6, 0, 0.5, -9.8, darkMat);

    const particles = createAmbientParticles(THREE, trackGeo, trackMat, bg, 16, 'dust');
    group.add(particles.points);
    return particles.update;
}

function buildColosseumScenery(THREE, group, trackGeo, trackMat, bg) {
    const darkMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteDark, side: THREE.DoubleSide }));
    const midMat = trackMat(new THREE.MeshBasicMaterial({ color: bg.silhouetteMid, side: THREE.DoubleSide }));
    const trimMat = trackMat(new THREE.MeshBasicMaterial({
        color: bg.accentGlow,
        transparent: true,
        opacity: 0.45,
    }));
    const lampMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    const beamMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xd1fae5,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
    }));

    // Curved multi-tier stadium bowl (back half-cylinder arcs)
    const tier1 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(8.5, 8.2, 1.6, 24, 1, true, Math.PI * 0.72, Math.PI * 0.56)),
        darkMat
    );
    tier1.position.set(0, 0.75, -1.5);
    group.add(tier1);

    const tier2 = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(9.6, 9.2, 1.8, 24, 1, true, Math.PI * 0.70, Math.PI * 0.60)),
        midMat
    );
    tier2.position.set(0, 2.25, -1.5);
    group.add(tier2);

    // Emerald stadium accent ring along upper bowl rim
    const trimArc = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(9.2, 0.06, 6, 32, Math.PI * 0.6)),
        trimMat
    );
    trimArc.rotation.x = Math.PI / 2;
    trimArc.rotation.z = Math.PI * 0.2;
    trimArc.position.set(0, 3.1, -1.5);
    group.add(trimArc);

    // 4 tall stadium floodlight pylons + lamp heads + soft light cones (heads visible in upper frame)
    const pylonGeo = trackGeo(new THREE.BoxGeometry(0.20, 3.2, 0.20));
    const headGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.28, 0.20));
    const coneGeo = trackGeo(new THREE.ConeGeometry(1.45, 4.2, 12, 1, true));

    const pylons = [
        { x: -4.1, z: -8.6, tilt: -0.34 },
        { x: -1.75, z: -9.6, tilt: -0.14 },
        { x: 1.75, z: -9.6, tilt: 0.14 },
        { x: 4.1, z: -8.6, tilt: 0.34 },
    ];
    for (const p of pylons) {
        const pole = new THREE.Mesh(pylonGeo, darkMat);
        pole.position.set(p.x, 1.5, p.z);
        group.add(pole);

        const head = new THREE.Mesh(headGeo, lampMat);
        head.position.set(p.x, 3.05, p.z + 0.12);
        group.add(head);

        const cone = new THREE.Mesh(coneGeo, beamMat);
        cone.position.set(p.x * 0.72, 1.45, p.z + 1.4);
        cone.rotation.z = p.tilt;
        cone.rotation.x = 0.28;
        group.add(cone);
    }

    const particles = createAmbientParticles(THREE, trackGeo, trackMat, bg, 18, 'dust');
    group.add(particles.points);
    return particles.update;
}

/**
 * Builds the 3D background and scenery for a given `backdropConfig`.
 * Returns `{ group, update(dt, nowSec, reduced) }` or null when no background is configured.
 */
export function buildArenaBackdrop(THREE, scene, trackGeo, trackMat, backdropConfig) {
    if (!backdropConfig || !THREE || !scene) return null;

    const group = new THREE.Group();
    group.name = `arena-backdrop:${backdropConfig.scenery || 'custom'}`;
    scene.add(group);

    group.add(createSkyBackdrop(THREE, trackGeo, trackMat, backdropConfig));

    let updateFn = null;
    switch (backdropConfig.scenery) {
        case 'scrapyard':
            updateFn = buildScrapyardScenery(THREE, group, trackGeo, trackMat, backdropConfig);
            break;
        case 'forge':
            updateFn = buildForgeScenery(THREE, group, trackGeo, trackMat, backdropConfig);
            break;
        case 'tesla':
            updateFn = buildTeslaScenery(THREE, group, trackGeo, trackMat, backdropConfig);
            break;
        case 'citadel':
            updateFn = buildCitadelScenery(THREE, group, trackGeo, trackMat, backdropConfig);
            break;
        case 'colosseum':
            updateFn = buildColosseumScenery(THREE, group, trackGeo, trackMat, backdropConfig);
            break;
        default:
            break;
    }

    return {
        group,
        update(dt, nowSec, reduced) {
            if (typeof updateFn === 'function') {
                updateFn(dt, nowSec, reduced);
            }
        },
    };
}
