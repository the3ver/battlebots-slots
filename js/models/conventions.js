/**
 * Einheitliche Größen-, Ursprungs- und Ausrichtungskonventionen für alle 3D-Bauteile.
 *
 * Koordinatensystem (Three.js-Standard, rechtshändig):
 * - +Y: oben
 * - +Z: vorne (Blickrichtung des Roboters / Schuss- und Angriffsrichtung)
 * - +X: rechts (aus Sicht des Betrachters bei Frontalansicht)
 * - Maßstab: 1 Einheit ≈ 1 Standard-Modulbreite
 *
 * Die Einzelteil-Geometrie jedes Modells liegt relativ zum jeweiligen Slot-Ursprung,
 * damit Aufgabe 5 (Arena-Roboter) einen kompletten Mech direkt durch Einhängen der
 * Gruppen an SLOT_ANCHORS zusammensetzen kann.
 * Der Einzelteil-Betrachter (viewer.js) zentriert Modelle für die Kartenvorschau
 * automatisch anhand ihrer Bounding-Box.
 */

export const SLOT_CONVENTIONS = Object.freeze({
    Rumpf: Object.freeze({
        origin: 'Zentrum des Torsos (0, 0, 0)',
        forward: '+Z',
        up: '+Y',
        bounds: Object.freeze({ width: 1.0, height: 1.1, depth: 0.85 }),
    }),
    Arm: Object.freeze({
        origin: 'Schulter-/Montagepunkt hinten mittig (0, 0, 0); Waffe ragt nach +Z',
        forward: '+Z',
        up: '+Y',
        bounds: Object.freeze({ width: 0.65, height: 0.65, depth: 1.25 }),
    }),
    Beine: Object.freeze({
        origin: 'Hüft-/Becken-Montagepunkt oben mittig (0, 0, 0); Antrieb erstreckt sich nach -Y',
        forward: '+Z',
        up: '+Y',
        bounds: Object.freeze({ width: 1.1, height: 1.05, depth: 0.95 }),
    }),
    Energie: Object.freeze({
        origin: 'Zentrum des Energiekerns (0, 0, 0); Montagefläche am Rumpf bei +Z',
        forward: '+Z',
        up: '+Y',
        bounds: Object.freeze({ width: 0.85, height: 0.95, depth: 0.75 }),
    }),
    Werkzeug: Object.freeze({
        origin: 'Optisches Zentrum des Werkzeugs (0, 0, 0)',
        forward: '+Z',
        up: '+Y',
        bounds: Object.freeze({ width: 1.0, height: 0.75, depth: 0.65 }),
    }),
});

/**
 * Standard-Ankerpunkte relativ zum Rumpf-Ursprung (0, 0, 0) für den
 * Zusammenbau eines kompletten Roboters (Aufgabe 5).
 */
export const SLOT_ANCHORS = Object.freeze({
    'Rumpf':   Object.freeze([0, 0, 0]),
    'L-Arm':   Object.freeze([-0.68, 0.22, 0.05]),
    'R-Arm':   Object.freeze([0.68, 0.22, 0.05]),
    'Beine':   Object.freeze([0, -0.56, 0]),
    'Energie': Object.freeze([0, 0.12, -0.48]),
});

export function getSlotKey(part) {
    if (!part) return 'Werkzeug';
    if (part.slot && SLOT_CONVENTIONS[part.slot]) return part.slot;
    if (part.type === 'Werkzeug') return 'Werkzeug';
    return 'Rumpf';
}
