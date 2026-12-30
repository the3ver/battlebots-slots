import { describe, it, expect } from 'vitest';
import * as THREE from '../js/vendor/three.module.min.js';
import { ALL_PARTS } from '../js/data/parts.js';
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
        const missing = getMissingPartModels(ALL_PARTS);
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
        const partIds = new Set(ALL_PARTS.map((p) => p.id));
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

        for (const part of ALL_PARTS) {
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
});
