import { ALL_PARTS } from '../data/parts.js';
import { BASE_TORSO } from '../data/baseTorso.js';
import { PART_SPECS } from './partSpecs.js';
import { createMaterialSet } from './materials.js';
import { buildFromRecipe } from './primitives.js';
import { SLOT_CONVENTIONS, getSlotKey } from './conventions.js';

const PARTS_BY_ID = new Map([...ALL_PARTS, BASE_TORSO].map((p) => [p.id, p]));

export function hasPartModel(partId) {
    return Object.prototype.hasOwnProperty.call(PART_SPECS, partId);
}

export function getMissingPartModels(parts = ALL_PARTS) {
    return parts.filter((p) => !hasPartModel(p.id)).map((p) => p.id);
}

/**
 * Erzeugt ein 3D-Modell für eine Teile-ID im lokalen Slot-Koordinatensystem.
 * Geeignet sowohl für den Einzelteil-Betrachter als auch für den Zusammenbau
 * kompletter Roboter in der Arena (Aufgabe 5).
 */
export function createPartModel(THREE, partId, options = {}) {
    const recipe = PART_SPECS[partId];
    if (!recipe) {
        return null;
    }

    const part = options.partData || PARTS_BY_ID.get(partId) || { id: partId, rarity: 'gewöhnlich' };
    const slotKey = getSlotKey(part);
    const materials = createMaterialSet(THREE, part);
    const entries = [];
    const group = buildFromRecipe(THREE, recipe, materials, entries);
    group.name = `part:${partId}`;
    group.userData = {
        partId,
        slot: slotKey,
        convention: SLOT_CONVENTIONS[slotKey],
    };

    let currentMode = options.mode === 'hologramm' ? 'hologramm' : 'fest';

    function applyMode(mode) {
        currentMode = mode === 'hologramm' ? 'hologramm' : 'fest';
        const isHolo = currentMode === 'hologramm';
        for (const e of entries) {
            e.mesh.material = isHolo ? e.holoMat : e.solidMat;
            e.wire.visible = isHolo;
        }
        if (isHolo) {
            materials.updateHolo(0, false);
        }
    }

    applyMode(currentMode);

    return {
        group,
        part,
        slot: slotKey,
        convention: SLOT_CONVENTIONS[slotKey],
        getMode() {
            return currentMode;
        },
        setMode(mode) {
            applyMode(mode);
        },
        update(elapsed, animated = true, pixelSize = 160) {
            if (currentMode === 'hologramm') {
                materials.updateHolo(elapsed, animated, pixelSize);
            }
        },
        dispose() {
            for (const e of entries) {
                e.geom.dispose();
                e.edgesGeom.dispose();
            }
            materials.dispose();
        },
    };
}
