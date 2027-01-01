import { describe, it, expect } from 'vitest';
import * as THREE from '../js/vendor/three.module.min.js';
import { ALL_PARTS } from '../js/data/parts.js';
import { BASE_TORSO } from '../js/data/baseTorso.js';
import {
    PART_SPECS,
    SLOT_CONVENTIONS,
    SLOT_ANCHORS,
    getSlotKey,
    hasPartModel,
    getMissingPartModels,
    getPaletteForPart,
    SET_PALETTES,
    RARITY_PALETTES,
    createPartModel,
    createViewerRig,
} from '../js/models/index.js';
import { buildFromRecipe } from '../js/models/primitives.js';
import { createMaterialSet } from '../js/models/materials.js';

describe('3D-Bauteilmodelle (Daten-Vollständigkeit & Konventionen)', () => {
    it('jede Teile-ID aus ALL_PARTS besitzt ein 3D-Modell', () => {
        const missing = getMissingPartModels([...ALL_PARTS, BASE_TORSO]);
        expect(missing).toEqual([]);
        for (const part of ALL_PARTS) {
            expect(hasPartModel(part.id), `Modell fehlt für ${part.id} (${part.name})`).toBe(true);
        }
    });

    it('ein neues Teil ohne Modell macht den Vollständigkeits-Check rot', () => {
        const extended = [...ALL_PARTS, { id: 'wpn999', name: 'Unbekannte Waffe', type: 'Waffe', slot: 'Arm', rarity: 'selten' }];
        expect(hasPartModel('wpn999')).toBe(false);
        expect(getMissingPartModels(extended)).toEqual(['wpn999']);
    });

    it('jedes Modell-Rezept ist eine nicht-leere Liste aus gültigen Deskriptoren', () => {
        const partIds = new Set([...ALL_PARTS, BASE_TORSO].map((p) => p.id));
        for (const [id, recipe] of Object.entries(PART_SPECS)) {
            expect(partIds.has(id), `Verwaistes Modell-Rezept ${id}`).toBe(true);
            expect(Array.isArray(recipe) && recipe.length > 0, `Leeres Rezept für ${id}`).toBe(true);
            for (const item of recipe) {
                expect(typeof item.t).toBe('string');
            }
        }
    });

    it('Slot-Konventionen und Roboter-Anker decken alle Slots ab', () => {
        for (const part of ALL_PARTS) {
            const slotKey = getSlotKey(part);
            expect(SLOT_CONVENTIONS[slotKey], `Fehlende Konvention für ${slotKey}`).toBeDefined();
        }
        expect(Object.keys(SLOT_ANCHORS).sort()).toEqual(['Beine', 'Energie', 'L-Arm', 'R-Arm', 'Rumpf']);
    });

    it('Seltenheiten und Sets liefern definierte Farbpaletten', () => {
        for (const rarity of Object.keys(RARITY_PALETTES)) {
            expect(getPaletteForPart({ rarity })).toBe(RARITY_PALETTES[rarity]);
        }
        const vampPart = ALL_PARTS.find((p) => p.setName === 'Waffen des Blutsaugers');
        expect(vampPart).toBeDefined();
        expect(getPaletteForPart(vampPart)).toBe(SET_PALETTES['Waffen des Blutsaugers']);
    });

    it('alle Eckpunkte jedes Modells bleiben über eine volle Drehung mit Rand im Sichtbereich', () => {
        const angleSteps = 36;
        const maxAllowedNdc = 0.96;
        const v = new THREE.Vector3();
        const clipped = [];
        const undersized = [];

        for (const part of [...ALL_PARTS, BASE_TORSO]) {
            const model = createPartModel(THREE, part.id, { partData: part });
            const { pivot, camera } = createViewerRig(THREE, model.group, 1);

            const meshes = [];
            model.group.traverse((obj) => {
                if (obj.isMesh && obj.geometry?.attributes?.position) {
                    meshes.push(obj);
                }
            });

            let maxAbsNdc = 0;
            let maxSpan = 0;

            for (let step = 0; step < angleSteps; step++) {
                pivot.rotation.y = (step / angleSteps) * Math.PI * 2;
                pivot.updateMatrixWorld(true);

                let minX = Infinity;
                let maxX = -Infinity;
                let minY = Infinity;
                let maxY = -Infinity;

                for (const mesh of meshes) {
                    const pos = mesh.geometry.attributes.position;
                    for (let i = 0; i < pos.count; i++) {
                        v.fromBufferAttribute(pos, i)
                            .applyMatrix4(mesh.matrixWorld)
                            .project(camera);
                        maxAbsNdc = Math.max(maxAbsNdc, Math.abs(v.x), Math.abs(v.y));
                        if (v.z < -1 || v.z > 1) {
                            maxAbsNdc = Math.max(maxAbsNdc, 2);
                        }
                        if (v.x < minX) minX = v.x;
                        if (v.x > maxX) maxX = v.x;
                        if (v.y < minY) minY = v.y;
                        if (v.y > maxY) maxY = v.y;
                    }
                }

                maxSpan = Math.max(maxSpan, maxX - minX, maxY - minY);
            }

            model.dispose();

            if (maxAbsNdc > maxAllowedNdc) {
                clipped.push(`${part.id} (maxNDC=${maxAbsNdc.toFixed(3)})`);
            }
            if (maxSpan < 1.1) {
                undersized.push(`${part.id} (maxSpan=${maxSpan.toFixed(3)})`);
            }
        }

        expect(clipped, `Abgeschnittene Modelle: ${clipped.join(', ')}`).toEqual([]);
        expect(undersized, `Zu kleine Modelle: ${undersized.join(', ')}`).toEqual([]);
    });

    it('unbekannter Geometrie-Typ in buildFromRecipe wirft einen Fehler', () => {
        const mats = createMaterialSet(THREE, ALL_PARTS[0]);
        try {
            expect(() => buildFromRecipe(THREE, [{ t: 'unbekannter_typ' }], mats)).toThrow(/unbekannter_typ/i);
        } finally {
            mats.dispose();
        }
    });

    it('keines der 61 Modelle hat deckungsgleiche oder fast deckungsgleiche Flächen (< 0,004) zwischen verschiedenen Meshes', () => {
        const THRESHOLD = 0.004;
        const NORMAL_DOT = 0.999;
        const OVERLAP_EPS = 1e-4;
        const vA = new THREE.Vector3();
        const vB = new THREE.Vector3();
        const vC = new THREE.Vector3();
        const e1 = new THREE.Vector3();
        const e2 = new THREE.Vector3();
        const n = new THREE.Vector3();
        const u = new THREE.Vector3();
        const v = new THREE.Vector3();
        const refX = new THREE.Vector3(1, 0, 0);
        const refY = new THREE.Vector3(0, 1, 0);

        function triOverlap2D(p1, p2) {
            const polys = [p1, p2];
            for (let p = 0; p < 2; p++) {
                const poly = polys[p];
                for (let i = 0; i < 3; i++) {
                    const a = poly[i];
                    const b = poly[(i + 1) % 3];
                    const ax = -(b[1] - a[1]);
                    const ay = b[0] - a[0];
                    const len = Math.hypot(ax, ay);
                    if (len < 1e-9) continue;
                    const nx = ax / len;
                    const ny = ay / len;
                    let min1 = Infinity, max1 = -Infinity, min2 = Infinity, max2 = -Infinity;
                    for (let k = 0; k < 3; k++) {
                        const d1 = p1[k][0] * nx + p1[k][1] * ny;
                        const d2 = p2[k][0] * nx + p2[k][1] * ny;
                        if (d1 < min1) min1 = d1;
                        if (d1 > max1) max1 = d1;
                        if (d2 < min2) min2 = d2;
                        if (d2 > max2) max2 = d2;
                    }
                    if (max1 <= min2 + OVERLAP_EPS || max2 <= min1 + OVERLAP_EPS) return false;
                }
            }
            return true;
        }

        const findings = [];

        for (const part of ALL_PARTS) {
            const model = createPartModel(THREE, part.id, { partData: part });
            model.group.updateMatrixWorld(true);
            const meshes = [];
            model.group.traverse((o) => {
                if (o.isMesh && o.geometry?.attributes?.position) meshes.push(o);
            });

            const allTris = [];
            meshes.forEach((mesh, meshIdx) => {
                const geom = mesh.geometry;
                const pos = geom.attributes.position;
                const idx = geom.index;
                const count = idx ? idx.count : pos.count;
                for (let i = 0; i < count; i += 3) {
                    const i0 = idx ? idx.getX(i) : i;
                    const i1 = idx ? idx.getX(i + 1) : i + 1;
                    const i2 = idx ? idx.getX(i + 2) : i + 2;
                    vA.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
                    vB.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
                    vC.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
                    e1.subVectors(vB, vA);
                    e2.subVectors(vC, vA);
                    n.crossVectors(e1, e2);
                    const area2 = n.length();
                    if (area2 < 1e-8) continue;
                    n.divideScalar(area2);
                    allTris.push({
                        meshIdx,
                        a: vA.clone(),
                        b: vB.clone(),
                        c: vC.clone(),
                        n: n.clone(),
                        d: n.dot(vA),
                        minX: Math.min(vA.x, vB.x, vC.x),
                        maxX: Math.max(vA.x, vB.x, vC.x),
                        minY: Math.min(vA.y, vB.y, vC.y),
                        maxY: Math.max(vA.y, vB.y, vC.y),
                        minZ: Math.min(vA.z, vB.z, vC.z),
                        maxZ: Math.max(vA.z, vB.z, vC.z),
                    });
                }
            });

            const seenPairs = new Set();
            for (let i = 0; i < allTris.length; i++) {
                const t1 = allTris[i];
                for (let j = i + 1; j < allTris.length; j++) {
                    const t2 = allTris[j];
                    if (t1.meshIdx === t2.meshIdx) continue;
                    const pairKey = `${t1.meshIdx}-${t2.meshIdx}`;
                    if (seenPairs.has(pairKey)) continue;
                    if (t1.maxX + THRESHOLD < t2.minX || t2.maxX + THRESHOLD < t1.minX) continue;
                    if (t1.maxY + THRESHOLD < t2.minY || t2.maxY + THRESHOLD < t1.minY) continue;
                    if (t1.maxZ + THRESHOLD < t2.minZ || t2.maxZ + THRESHOLD < t1.minZ) continue;
                    const dot = t1.n.dot(t2.n);
                    if (Math.abs(dot) < NORMAL_DOT) continue;
                    const dA = Math.abs(t1.n.dot(t2.a) - t1.d);
                    if (dA >= THRESHOLD) continue;
                    const dB = Math.abs(t1.n.dot(t2.b) - t1.d);
                    const dC = Math.abs(t1.n.dot(t2.c) - t1.d);
                    const maxD = Math.max(dA, dB, dC);
                    if (maxD >= THRESHOLD) continue;

                    const ref = Math.abs(t1.n.x) < 0.9 ? refX : refY;
                    u.crossVectors(t1.n, ref).normalize();
                    v.crossVectors(t1.n, u).normalize();
                    const p1 = [
                        [t1.a.dot(u), t1.a.dot(v)],
                        [t1.b.dot(u), t1.b.dot(v)],
                        [t1.c.dot(u), t1.c.dot(v)],
                    ];
                    const p2 = [
                        [t2.a.dot(u), t2.a.dot(v)],
                        [t2.b.dot(u), t2.b.dot(v)],
                        [t2.c.dot(u), t2.c.dot(v)],
                    ];
                    if (!triOverlap2D(p1, p2)) continue;
                    seenPairs.add(pairKey);
                    findings.push(`${part.id} (mesh ${t1.meshIdx}/${t2.meshIdx}, dist=${maxD.toFixed(4)})`);
                }
            }

            model.dispose();
        }

        expect(findings, `Deckungsgleiche Flächen gefunden: ${findings.join(', ')}`).toEqual([]);
    });

    it('Kamera near/far liegt eng um jedes Modell (16-Bit-Tiefenpuffer-tauglich)', () => {
        for (const part of ALL_PARTS) {
            const model = createPartModel(THREE, part.id, { partData: part });
            const { camera } = createViewerRig(THREE, model.group, 1);
            expect(camera.far / camera.near, `${part.id}: far/near zu groß`).toBeLessThanOrEqual(4);
            model.dispose();
        }
    });

    it('Hologramm-Flimmern und Kanten-Deckkraft schwanken zwischen aufeinanderfolgenden Frames nur minimal', () => {
        const mats = createMaterialSet(THREE, ALL_PARTS[0]);
        try {
            const dt = 1 / 60;
            let prevFlicker = null;
            let prevEdge = null;
            let maxFlickerStep = 0;
            let maxEdgeStep = 0;
            let minFlicker = Infinity;
            let maxFlicker = -Infinity;

            for (let f = 0; f <= 180; f++) {
                mats.updateHolo(f * dt, true);
                const flicker = mats.holo.base.uniforms.uFlicker.value;
                const edge = mats.holo.edge.opacity;
                minFlicker = Math.min(minFlicker, flicker);
                maxFlicker = Math.max(maxFlicker, flicker);
                if (prevFlicker !== null) {
                    maxFlickerStep = Math.max(maxFlickerStep, Math.abs(flicker - prevFlicker));
                    maxEdgeStep = Math.max(maxEdgeStep, Math.abs(edge - prevEdge));
                }
                prevFlicker = flicker;
                prevEdge = edge;
            }

            expect(maxFlickerStep).toBeLessThanOrEqual(0.01);
            expect(maxEdgeStep).toBeLessThanOrEqual(0.01);
            expect(maxFlicker - minFlicker).toBeGreaterThanOrEqual(0.04);
            expect(maxFlicker - minFlicker).toBeLessThanOrEqual(0.12);
        } finally {
            mats.dispose();
        }
    });
});
