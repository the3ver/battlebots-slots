/**
 * Datengetriebener Geometrie-Baukasten für 3D-Bauteile.
 * Interpretiert kompakte Deskriptor-Listen aus partSpecs.js in Three.js-Meshes.
 */

function createGeometry(THREE, desc) {
    const a = desc.args || [];
    switch (desc.t) {
        case 'box':
            return new THREE.BoxGeometry(a[0] ?? 0.5, a[1] ?? 0.5, a[2] ?? 0.5);
        case 'cyl':
            return new THREE.CylinderGeometry(a[0] ?? 0.2, a[1] ?? a[0] ?? 0.2, a[2] ?? 0.5, a[3] ?? 12);
        case 'cone':
            return new THREE.ConeGeometry(a[0] ?? 0.2, a[1] ?? 0.5, a[2] ?? 12);
        case 'sphere':
            return new THREE.SphereGeometry(a[0] ?? 0.25, a[1] ?? 14, a[2] ?? 10);
        case 'torus':
            return new THREE.TorusGeometry(a[0] ?? 0.25, a[1] ?? 0.05, a[2] ?? 10, a[3] ?? 20, a[4]);
        case 'octa':
            return new THREE.OctahedronGeometry(a[0] ?? 0.25, a[1] ?? 0);
        case 'dodeca':
            return new THREE.DodecahedronGeometry(a[0] ?? 0.25, a[1] ?? 0);
        case 'capsule':
            return new THREE.CapsuleGeometry(a[0] ?? 0.14, a[1] ?? 0.3, a[2] ?? 6, a[3] ?? 12);
        case 'ring':
            return new THREE.RingGeometry(a[0] ?? 0.15, a[1] ?? 0.3, a[2] ?? 20);
        case 'extrude': {
            const pts = desc.pts || [[0, 0], [0.2, 0], [0.1, 0.4]];
            const shape = new THREE.Shape();
            shape.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) {
                shape.lineTo(pts[i][0], pts[i][1]);
            }
            shape.closePath();
            const depth = desc.depth ?? 0.08;
            const bevel = desc.bevel ?? 0.015;
            const geom = new THREE.ExtrudeGeometry(shape, {
                depth,
                bevelEnabled: bevel > 0,
                bevelThickness: bevel,
                bevelSize: bevel,
                bevelSegments: 2,
            });
            geom.translate(0, 0, -depth / 2);
            return geom;
        }
        case 'spring': {
            const radius = a[0] ?? 0.14;
            const height = a[1] ?? 0.7;
            const turns = a[2] ?? 5;
            const tube = a[3] ?? 0.028;
            const pts = [];
            const steps = turns * 14;
            for (let i = 0; i <= steps; i++) {
                const u = i / steps;
                const ang = u * turns * Math.PI * 2;
                pts.push(new THREE.Vector3(Math.cos(ang) * radius, (0.5 - u) * height, Math.sin(ang) * radius));
            }
            const curve = new THREE.CatmullRomCurve3(pts);
            return new THREE.TubeGeometry(curve, steps, tube, 7, false);
        }
        case 'tread': {
            // Ovale Panzerkette in der YZ-Ebene, Dicke entlang X
            const len = a[0] ?? 0.75;
            const h = a[1] ?? 0.32;
            const w = a[2] ?? 0.22;
            const r = h / 2;
            const half = Math.max(0.05, (len - h) / 2);
            const shape = new THREE.Shape();
            shape.absarc(half, 0, r, -Math.PI / 2, Math.PI / 2, false);
            shape.absarc(-half, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
            shape.closePath();
            const geom = new THREE.ExtrudeGeometry(shape, {
                depth: w,
                bevelEnabled: true,
                bevelThickness: 0.015,
                bevelSize: 0.015,
                bevelSegments: 1,
            });
            geom.translate(0, 0, -w / 2);
            geom.rotateY(Math.PI / 2);
            return geom;
        }
        default:
            return new THREE.BoxGeometry(0.4, 0.4, 0.4);
    }
}

function applyTransform(obj, desc) {
    if (desc.pos) obj.position.set(desc.pos[0], desc.pos[1], desc.pos[2]);
    if (desc.rot) obj.rotation.set(desc.rot[0], desc.rot[1], desc.rot[2]);
    if (desc.scale) {
        if (typeof desc.scale === 'number') {
            obj.scale.setScalar(desc.scale);
        } else {
            obj.scale.set(desc.scale[0], desc.scale[1], desc.scale[2]);
        }
    }
}

function createMeshEntry(THREE, desc, materials, entries) {
    const geom = createGeometry(THREE, desc);
    const role = desc.mat || 'primary';
    const solidMat = materials.solid[role] || materials.solid.primary;
    const isAccent = role === 'glow' || role === 'accent' || role === 'blade' || role === 'glass';
    const holoMat = isAccent ? materials.holo.accent : materials.holo.base;

    const mesh = new THREE.Mesh(geom, solidMat);
    applyTransform(mesh, desc);

    const edgesGeom = new THREE.EdgesGeometry(geom, 28);
    const wire = new THREE.LineSegments(edgesGeom, materials.holo.edge);
    wire.visible = false;
    mesh.add(wire);

    entries.push({ mesh, wire, solidMat, holoMat, geom, edgesGeom });
    return mesh;
}

/**
 * Baut eine Three.js-Gruppe rekursiv aus einer Liste von Deskriptoren.
 * Unterstützt Komposita: 'group', 'mirrorX', 'radial', 'linear'.
 */
export function buildFromRecipe(THREE, recipe, materials, entries = []) {
    const root = new THREE.Group();

    for (const desc of recipe) {
        if (desc.t === 'group') {
            const sub = buildFromRecipe(THREE, desc.items || [], materials, entries);
            applyTransform(sub, desc);
            root.add(sub);
        } else if (desc.t === 'mirrorX') {
            for (const sign of [-1, 1]) {
                const sub = buildFromRecipe(THREE, desc.items || [], materials, entries);
                if (desc.offset) sub.position.set(sign * desc.offset[0], desc.offset[1] ?? 0, desc.offset[2] ?? 0);
                if (sign === -1 && desc.flip !== false) {
                    sub.scale.x *= -1;
                }
                root.add(sub);
            }
        } else if (desc.t === 'radial') {
            const count = desc.count || 6;
            const radius = desc.radius ?? 0;
            const axis = desc.axis || 'z';
            const startAngle = desc.startAngle ?? 0;
            const span = desc.span ?? Math.PI * 2;
            const container = new THREE.Group();
            applyTransform(container, desc);
            for (let i = 0; i < count; i++) {
                const angle = startAngle + (span * i) / count;
                const holder = new THREE.Group();
                const item = buildFromRecipe(THREE, desc.items || [], materials, entries);
                if (axis === 'z') {
                    holder.rotation.z = angle;
                    item.position.y += radius;
                } else if (axis === 'y') {
                    holder.rotation.y = angle;
                    item.position.z += radius;
                } else {
                    holder.rotation.x = angle;
                    item.position.y += radius;
                }
                holder.add(item);
                container.add(holder);
            }
            root.add(container);
        } else if (desc.t === 'linear') {
            const count = desc.count || 3;
            const step = desc.step || [0, 0, 0.2];
            const start = desc.start || [0, 0, 0];
            const container = new THREE.Group();
            applyTransform(container, desc);
            for (let i = 0; i < count; i++) {
                const item = buildFromRecipe(THREE, desc.items || [], materials, entries);
                item.position.set(
                    start[0] + step[0] * i,
                    start[1] + step[1] * i,
                    start[2] + step[2] * i
                );
                container.add(item);
            }
            root.add(container);
        } else {
            root.add(createMeshEntry(THREE, desc, materials, entries));
        }
    }

    return root;
}
