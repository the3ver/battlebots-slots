/**
 * Datengetriebene 3D-Bauteil-Rezepte für alle 61 Einträge aus js/data/parts.js.
 * Rein deklarativ (keine Three.js-Abhängigkeit), nutzbar für Unit-Tests und den Builder.
 *
 * Konventionen je Slot siehe conventions.js:
 * - Arm (Waffe): Ursprung (0,0,0) am Montagegelenk hinten, Waffe ragt nach +Z
 * - Rumpf (Panzerung): Ursprung (0,0,0) im Torso-Zentrum, Front +Z
 * - Beine (Antrieb): Ursprung (0,0,0) am Hüftgelenk oben, Geometrie nach -Y, Front +Z
 * - Energie: Ursprung (0,0,0) im Kern-Zentrum
 * - Werkzeug: Ursprung (0,0,0) im optischen Zentrum
 */

const H = Math.PI / 2;
const Q = Math.PI / 4;

// Gemeinsame Bausteine
const ARM_MOUNT = { t: 'cyl', args: [0.16, 0.18, 0.22, 12], pos: [0, 0, 0.04], rot: [H, 0, 0], mat: 'dark' };
const ARM_RING = { t: 'torus', args: [0.18, 0.03, 8, 16], pos: [0, 0, 0.14], mat: 'accent' };
const HIP_MOUNT = { t: 'box', args: [0.56, 0.14, 0.42], pos: [0, -0.07, 0], mat: 'dark' };
const CORE_FRAME = [
    { t: 'box', args: [0.68, 0.1, 0.56], pos: [0, 0.42, 0], mat: 'dark' },
    { t: 'box', args: [0.68, 0.1, 0.56], pos: [0, -0.42, 0], mat: 'dark' },
];

export const PART_SPECS = Object.freeze({
    // ==================== WAFFEN (Arm) ====================

    // Rostiger Bohrer: Bohrfutter + langer konischer Bohrer + Spiralrippen
    wpn001: [
        ARM_MOUNT,
        { t: 'box', args: [0.34, 0.34, 0.32], pos: [0, 0, 0.24], mat: 'primary' },
        { t: 'cyl', args: [0.16, 0.2, 0.14, 12], pos: [0, 0, 0.45], rot: [H, 0, 0], mat: 'secondary' },
        { t: 'cone', args: [0.17, 0.72, 12], pos: [0, 0, 0.86], rot: [H, 0, 0], mat: 'blade' },
        { t: 'torus', args: [0.15, 0.028, 6, 14], pos: [0, 0, 0.58], rot: [0.22, 0, 0], mat: 'accent' },
        { t: 'torus', args: [0.12, 0.026, 6, 14], pos: [0, 0, 0.74], rot: [0.22, 0, 0], mat: 'accent' },
        { t: 'torus', args: [0.085, 0.022, 6, 14], pos: [0, 0, 0.90], rot: [0.22, 0, 0], mat: 'accent' },
        { t: 'torus', args: [0.05, 0.018, 6, 12], pos: [0, 0, 1.04], rot: [0.22, 0, 0], mat: 'accent' },
        { t: 'cyl', args: [0.04, 0.04, 0.26, 8], pos: [0, 0.24, 0.24], mat: 'dark' },
    ],

    // Schwere Stahlkugel: Ausleger + Kette + große Stachelkugel
    wpn002: [
        ARM_MOUNT,
        { t: 'box', args: [0.26, 0.24, 0.34], pos: [0, 0, 0.22], mat: 'secondary' },
        { t: 'torus', args: [0.065, 0.022, 6, 12], pos: [0, 0, 0.42], rot: [0, H, 0], mat: 'dark' },
        { t: 'torus', args: [0.065, 0.022, 6, 12], pos: [0, 0, 0.55], rot: [H, 0, 0], mat: 'dark' },
        { t: 'torus', args: [0.065, 0.022, 6, 12], pos: [0, 0, 0.68], rot: [0, H, 0], mat: 'dark' },
        { t: 'sphere', args: [0.29, 16, 12], pos: [0, 0, 0.96], mat: 'primary' },
        { t: 'radial', count: 6, radius: 0.29, axis: 'z', pos: [0, 0, 0.96], items: [
            { t: 'cone', args: [0.06, 0.16, 6], pos: [0, 0.07, 0], mat: 'blade' },
        ] },
        { t: 'radial', count: 4, radius: 0.29, axis: 'y', pos: [0, 0, 0.96], items: [
            { t: 'cone', args: [0.06, 0.16, 6], pos: [0, 0, 0.07], rot: [H, 0, 0], mat: 'blade' },
        ] },
    ],

    // Kreissäge: Motorgehäuse + Schutzhaube + großes silbernes Sägeblatt mit 14 Zähnen
    wpn003: [
        ARM_MOUNT,
        { t: 'box', args: [0.26, 0.26, 0.42], pos: [0, 0, 0.28], mat: 'primary' },
        { t: 'torus', args: [0.42, 0.055, 8, 18, Math.PI * 1.15], pos: [0, 0.02, 0.78], rot: [0, H, 0.2], mat: 'accent' },
        { t: 'cyl', args: [0.36, 0.36, 0.055, 24], pos: [0, 0, 0.78], rot: [0, 0, H], mat: 'blade' },
        { t: 'cyl', args: [0.13, 0.13, 0.12, 12], pos: [0, 0, 0.78], rot: [0, 0, H], mat: 'accent' },
        { t: 'radial', count: 14, radius: 0.36, axis: 'x', pos: [0, 0, 0.78], items: [
            { t: 'cone', args: [0.07, 0.14, 4], pos: [0, 0.05, 0], rot: [0.3, 0, 0], mat: 'blade' },
        ] },
    ],

    // Skorpionstachel: gegliederter gekrümmter Schwanz + giftiger Stachel
    wpn004: [
        ARM_MOUNT,
        { t: 'capsule', args: [0.12, 0.22, 6, 10], pos: [0, 0.06, 0.26], rot: [1.15, 0, 0], mat: 'primary' },
        { t: 'capsule', args: [0.105, 0.22, 6, 10], pos: [0, 0.26, 0.48], rot: [0.55, 0, 0], mat: 'secondary' },
        { t: 'capsule', args: [0.095, 0.22, 6, 10], pos: [0, 0.42, 0.70], rot: [1.45, 0, 0], mat: 'primary' },
        { t: 'sphere', args: [0.13, 12, 10], pos: [0, 0.36, 0.92], mat: 'accent' },
        { t: 'cone', args: [0.08, 0.34, 10], pos: [0, 0.20, 1.06], rot: [2.45, 0, 0], mat: 'glow' },
    ],

    // Laser-Pistole: schlanker Lauf + Kühlrippen + Griff + glühende Linse
    wpn005: [
        ARM_MOUNT,
        { t: 'box', args: [0.18, 0.22, 0.56], pos: [0, 0.04, 0.40], mat: 'primary' },
        { t: 'box', args: [0.14, 0.26, 0.16], pos: [0, -0.18, 0.24], rot: [-0.25, 0, 0], mat: 'dark' },
        { t: 'cyl', args: [0.065, 0.085, 0.46, 12], pos: [0, 0.07, 0.84], rot: [H, 0, 0], mat: 'secondary' },
        { t: 'linear', count: 4, start: [0, 0.07, 0.68], step: [0, 0, 0.09], items: [
            { t: 'torus', args: [0.095, 0.018, 6, 14], mat: 'accent' },
        ] },
        { t: 'sphere', args: [0.075, 12, 10], pos: [0, 0.07, 1.08], mat: 'glow' },
    ],

    // Nagelkanone: Pneumatik-Rahmen + Drucklufttank + schräges Magazin + schmaler Lauf
    wpn006: [
        ARM_MOUNT,
        { t: 'box', args: [0.22, 0.24, 0.52], pos: [0, 0.06, 0.36], mat: 'primary' },
        { t: 'cyl', args: [0.09, 0.09, 0.36, 12], pos: [0, 0.24, 0.34], rot: [H, 0, 0], mat: 'accent' },
        { t: 'box', args: [0.10, 0.36, 0.14], pos: [0, -0.20, 0.48], rot: [0.35, 0, 0], mat: 'secondary' },
        { t: 'cyl', args: [0.05, 0.05, 0.52, 10], pos: [0, 0.06, 0.84], rot: [H, 0, 0], mat: 'dark' },
        { t: 'cone', args: [0.04, 0.14, 8], pos: [0, 0.06, 1.14], rot: [H, 0, 0], mat: 'blade' },
    ],

    // Hydraulik-Presse: Doppel-Zylinder + Chromstangen + massive Pressplatte
    wpn007: [
        ARM_MOUNT,
        { t: 'box', args: [0.46, 0.34, 0.28], pos: [0, 0, 0.24], mat: 'primary' },
        { t: 'mirrorX', offset: [0.15, 0, 0.54], items: [
            { t: 'cyl', args: [0.07, 0.07, 0.34, 10], rot: [H, 0, 0], mat: 'secondary' },
            { t: 'cyl', args: [0.042, 0.042, 0.34, 10], pos: [0, 0, 0.24], rot: [H, 0, 0], mat: 'blade' },
        ] },
        { t: 'box', args: [0.54, 0.44, 0.14], pos: [0, 0, 0.96], mat: 'accent' },
        { t: 'box', args: [0.46, 0.36, 0.06], pos: [0, 0, 1.04], mat: 'hazard' },
    ],

    // Flammenwerfer: Doppeltanks unten + Düsenrohr + Zündring + Flammen-Spitze
    wpn008: [
        ARM_MOUNT,
        { t: 'box', args: [0.24, 0.20, 0.48], pos: [0, 0.08, 0.38], mat: 'primary' },
        { t: 'mirrorX', offset: [0.11, -0.14, 0.40], items: [
            { t: 'capsule', args: [0.085, 0.28, 6, 10], rot: [H, 0, 0], mat: 'hazard' },
        ] },
        { t: 'cyl', args: [0.07, 0.09, 0.54, 12], pos: [0, 0.08, 0.84], rot: [H, 0, 0], mat: 'dark' },
        { t: 'torus', args: [0.11, 0.024, 8, 16], pos: [0, 0.08, 1.06], mat: 'accent' },
        { t: 'cone', args: [0.065, 0.18, 10], pos: [0, 0.08, 1.16], rot: [H, 0, 0], mat: 'glow' },
    ],

    // Kettenklinge: Kettensägenschwert + umlaufende Sägezähne + Handschutz
    wpn009: [
        ARM_MOUNT,
        { t: 'box', args: [0.28, 0.30, 0.30], pos: [0, 0, 0.22], mat: 'primary' },
        { t: 'box', args: [0.34, 0.36, 0.06], pos: [0, 0, 0.38], mat: 'accent' },
        { t: 'box', args: [0.07, 0.22, 0.78], pos: [0, 0, 0.78], mat: 'secondary' },
        { t: 'cyl', args: [0.104, 0.104, 0.058, 14], pos: [0, 0, 1.16], rot: [0, 0, H], mat: 'secondary' },
        { t: 'linear', count: 7, start: [0, 0.14, 0.46], step: [0, 0, 0.11], items: [
            { t: 'cone', args: [0.036, 0.09, 4], mat: 'blade' },
        ] },
        { t: 'linear', count: 7, start: [0, -0.14, 0.46], step: [0, 0, 0.11], items: [
            { t: 'cone', args: [0.036, 0.09, 4], rot: [Math.PI, 0, 0], mat: 'blade' },
        ] },
    ],

    // Plasma-Werfer: wuchtige Kanone + 3 leuchtende Magnetspulen + breite Mündung
    wpn010: [
        ARM_MOUNT,
        ARM_RING,
        { t: 'box', args: [0.32, 0.32, 0.42], pos: [0, 0, 0.34], mat: 'primary' },
        { t: 'cyl', args: [0.12, 0.12, 0.56, 14], pos: [0, 0, 0.80], rot: [H, 0, 0], mat: 'glow' },
        { t: 'linear', count: 3, start: [0, 0, 0.62], step: [0, 0, 0.16], items: [
            { t: 'torus', args: [0.18, 0.038, 8, 16], mat: 'secondary' },
        ] },
        { t: 'cyl', args: [0.19, 0.15, 0.12, 16], pos: [0, 0, 1.10], rot: [H, 0, 0], mat: 'accent' },
    ],

    // Splittergranate: gerippter Ananas-Granatkörper + Zünderkopf + Sicherungslöffel + Splintring
    wpn011: [
        ARM_MOUNT,
        { t: 'box', args: [0.16, 0.14, 0.18], pos: [0, -0.01, 0.22], mat: 'dark' },
        { t: 'group', pos: [0, -0.04, 0.54], items: [
            // Ovoid-Grundkörper
            { t: 'sphere', args: [0.27, 16, 12], scale: [0.92, 1.18, 0.92], mat: 'primary' },
            // Splitter-Segmente in drei Ringen (Ananas-Muster)
            { t: 'radial', count: 8, radius: 0.23, axis: 'y', pos: [0, 0.13, 0], items: [
                { t: 'box', args: [0.095, 0.095, 0.06], mat: 'secondary' },
            ] },
            { t: 'radial', count: 8, radius: 0.255, axis: 'y', pos: [0, 0, 0], startAngle: Math.PI / 8, items: [
                { t: 'box', args: [0.105, 0.105, 0.065], mat: 'secondary' },
            ] },
            { t: 'radial', count: 8, radius: 0.23, axis: 'y', pos: [0, -0.13, 0], items: [
                { t: 'box', args: [0.095, 0.095, 0.06], mat: 'secondary' },
            ] },
            // Dunkle Rillenringe + Leuchtband
            { t: 'torus', args: [0.25, 0.016, 8, 18], pos: [0, 0.065, 0], rot: [H, 0, 0], mat: 'dark' },
            { t: 'torus', args: [0.25, 0.016, 8, 18], pos: [0, -0.065, 0], rot: [H, 0, 0], mat: 'dark' },
            { t: 'torus', args: [0.185, 0.02, 8, 18], pos: [0, 0.22, 0], rot: [H, 0, 0], mat: 'glow' },
            // Bodenkappe + Zünderhals + Zünderkopf
            { t: 'cyl', args: [0.13, 0.09, 0.07, 12], pos: [0, -0.32, 0], mat: 'dark' },
            { t: 'cyl', args: [0.095, 0.12, 0.12, 12], pos: [0, 0.34, 0], mat: 'dark' },
            { t: 'box', args: [0.16, 0.095, 0.13], pos: [0, 0.43, 0], mat: 'accent' },
            // Sicherungslöffel (Bügel über Zünder und rechts am Körper herunter)
            { t: 'box', args: [0.17, 0.032, 0.07], pos: [0.08, 0.46, 0], rot: [0, 0, -0.22], mat: 'blade' },
            { t: 'box', args: [0.036, 0.36, 0.07], pos: [0.24, 0.24, 0], rot: [0, 0, 0.36], mat: 'blade' },
            // Sicherungssplint + gelber Zugring links
            { t: 'cyl', args: [0.014, 0.014, 0.14, 8], pos: [-0.10, 0.42, 0], rot: [0, 0, H], mat: 'hazard' },
            { t: 'torus', args: [0.095, 0.018, 8, 18], pos: [-0.21, 0.41, 0], rot: [0.18, 0.22, 0], mat: 'hazard' },
        ] },
    ],

    // Schock-Hammer: langer Schaft + massiver Doppelkopf + leuchtende Schockspulen
    wpn012: [
        ARM_MOUNT,
        { t: 'cyl', args: [0.065, 0.075, 0.86, 10], pos: [0, 0, 0.52], rot: [H, 0, 0], mat: 'dark' },
        { t: 'box', args: [0.28, 0.62, 0.30], pos: [0, 0, 0.96], mat: 'primary' },
        { t: 'box', args: [0.32, 0.12, 0.34], pos: [0, 0.32, 0.96], mat: 'accent' },
        { t: 'box', args: [0.32, 0.12, 0.34], pos: [0, -0.32, 0.96], mat: 'accent' },
        { t: 'torus', args: [0.17, 0.028, 8, 14], pos: [0, 0.22, 0.96], rot: [H, 0, 0], mat: 'glow' },
        { t: 'torus', args: [0.17, 0.028, 8, 14], pos: [0, -0.22, 0.96], rot: [H, 0, 0], mat: 'glow' },
    ],

    // Ionen-Disruptor: gegabelter Doppelzinken-Emitter + zentrale Energiekugel
    wpn013: [
        ARM_MOUNT,
        ARM_RING,
        { t: 'box', args: [0.30, 0.26, 0.36], pos: [0, 0, 0.32], mat: 'primary' },
        { t: 'mirrorX', offset: [0.16, 0, 0.78], items: [
            { t: 'box', args: [0.07, 0.14, 0.64], mat: 'secondary' },
            { t: 'cone', args: [0.06, 0.18, 6], pos: [0, 0, 0.40], rot: [H, 0, 0], mat: 'accent' },
        ] },
        { t: 'sphere', args: [0.14, 14, 12], pos: [0, 0, 0.88], mat: 'glow' },
        { t: 'torus', args: [0.22, 0.022, 8, 18], pos: [0, 0, 0.56], mat: 'glow' },
    ],

    // Vibro-Klinge: schlanke futuristische Klinge + leuchtende Schneide + Energiekern im Heft
    wpn014: [
        ARM_MOUNT,
        { t: 'cyl', args: [0.09, 0.11, 0.24, 10], pos: [0, 0, 0.22], rot: [H, 0, 0], mat: 'dark' },
        { t: 'box', args: [0.28, 0.14, 0.08], pos: [0, 0, 0.36], mat: 'accent' },
        { t: 'extrude', depth: 0.04, bevel: 0.01,
          pts: [[0, -0.07], [0.84, -0.05], [0.98, 0.04], [0.82, 0.10], [0, 0.08]],
          pos: [0, 0, 0.36], rot: [0, -H, 0], mat: 'blade' },
        { t: 'box', args: [0.018, 0.032, 0.86], pos: [0, 0.092, 0.80], mat: 'glow' },
        { t: 'sphere', args: [0.07, 10, 8], pos: [0, 0, 0.36], mat: 'glow' },
    ],

    // Railgun: ikonische lange parallele Doppelschienen + 5 Beschleunigerspulen + Energiekanal
    wpn015: [
        ARM_MOUNT,
        { t: 'box', args: [0.36, 0.32, 0.36], pos: [0, 0, 0.28], mat: 'primary' },
        { t: 'mirrorX', offset: [0.13, 0, 0.82], items: [
            { t: 'box', args: [0.075, 0.18, 0.88], mat: 'secondary' },
        ] },
        { t: 'box', args: [0.07, 0.07, 0.84], pos: [0, 0, 0.82], mat: 'glow' },
        { t: 'linear', count: 5, start: [0, 0, 0.50], step: [0, 0, 0.16], items: [
            { t: 'box', args: [0.36, 0.24, 0.045], mat: 'accent' },
        ] },
    ],

    // Klinge des Kriegsherrn: massives Breitschwert + gehörnte Parierstange + glühender Juwel
    wpn016: [
        ARM_MOUNT,
        { t: 'cyl', args: [0.09, 0.11, 0.22, 10], pos: [0, 0, 0.20], rot: [H, 0, 0], mat: 'dark' },
        { t: 'box', args: [0.16, 0.50, 0.10], pos: [0, 0, 0.34], mat: 'accent' },
        { t: 'cone', args: [0.07, 0.20, 6], pos: [0, 0.32, 0.38], rot: [0.35, 0, 0], mat: 'accent' },
        { t: 'cone', args: [0.07, 0.20, 6], pos: [0, -0.32, 0.38], rot: [Math.PI - 0.35, 0, 0], mat: 'accent' },
        { t: 'extrude', depth: 0.06, bevel: 0.015,
          pts: [[0, -0.15], [0.68, -0.18], [0.94, 0], [0.68, 0.18], [0, 0.15]],
          pos: [0, 0, 0.36], rot: [0, -H, 0], mat: 'blade' },
        { t: 'box', args: [0.08, 0.05, 0.64], pos: [0, 0, 0.72], mat: 'glow' },
        { t: 'octa', args: [0.095], pos: [0, 0, 0.35], mat: 'glow' },
    ],

    // Partikel-Kanone: schwerer Dreifach-Lauf + leuchtende Partikelkammer + Stabilisatorflossen
    wpn017: [
        ARM_MOUNT,
        ARM_RING,
        { t: 'cyl', args: [0.22, 0.24, 0.38, 12], pos: [0, 0, 0.36], rot: [H, 0, 0], mat: 'primary' },
        { t: 'sphere', args: [0.18, 14, 12], pos: [0, 0, 0.62], mat: 'glow' },
        { t: 'radial', count: 3, radius: 0.11, axis: 'z', pos: [0, 0, 0.90], items: [
            { t: 'cyl', args: [0.048, 0.052, 0.62, 10], rot: [H, 0, 0], mat: 'secondary' },
        ] },
        { t: 'radial', count: 3, radius: 0.20, axis: 'z', pos: [0, 0, 0.64], items: [
            { t: 'box', args: [0.05, 0.16, 0.36], mat: 'accent' },
        ] },
        { t: 'torus', args: [0.17, 0.03, 8, 16], pos: [0, 0, 1.12], mat: 'glow' },
    ],

    // Vampirzähne (Set): Kiefer-Montage + gebogene übergroße Reißzähne + blutrote Spitzen
    wpn018: [
        ARM_MOUNT,
        { t: 'box', args: [0.46, 0.22, 0.28], pos: [0, 0.06, 0.26], mat: 'primary' },
        { t: 'mirrorX', offset: [0.16, 0.02, 0.66], items: [
            { t: 'cone', args: [0.085, 0.62, 10], rot: [H + 0.14, 0, 0], mat: 'blade' },
            { t: 'cone', args: [0.052, 0.22, 10], pos: [0, -0.04, 0.26], rot: [H + 0.14, 0, 0], mat: 'glow' },
        ] },
        { t: 'mirrorX', offset: [0.055, 0.06, 0.50], items: [
            { t: 'cone', args: [0.045, 0.28, 8], rot: [H, 0, 0], mat: 'blade' },
        ] },
        { t: 'box', args: [0.40, 0.08, 0.18], pos: [0, 0.18, 0.32], mat: 'accent' },
    ],

    // ==================== PANZERUNG (Rumpf) ====================

    // Schrottplatten: asymmetrische aufgenietete Bleche & Streben
    // Basis-Rumpf: nacktes Trägergestell ohne Panzerplatten
    arm000: [
        { t: 'box', args: [0.16, 0.86, 0.16], pos: [0, 0, 0], mat: 'dark' },
        { t: 'mirrorX', offset: [0.30, 0, 0], items: [
            { t: 'box', args: [0.08, 0.80, 0.08], mat: 'secondary' },
        ] },
        { t: 'box', args: [0.68, 0.08, 0.10], pos: [0, 0.38, 0], mat: 'primary' },
        { t: 'box', args: [0.68, 0.08, 0.10], pos: [0, 0.02, 0], mat: 'primary' },
        { t: 'box', args: [0.68, 0.08, 0.10], pos: [0, -0.38, 0], mat: 'primary' },
        { t: 'cyl', args: [0.07, 0.07, 0.20, 8], pos: [0, 0.16, 0.14], rot: [H, 0, 0], mat: 'accent' },
    ],

    arm001: [
        { t: 'box', args: [0.76, 0.86, 0.56], pos: [0, 0, 0], mat: 'dark' },
        { t: 'box', args: [0.46, 0.44, 0.10], pos: [-0.18, 0.16, 0.31], rot: [0, 0, 0.14], mat: 'primary' },
        { t: 'box', args: [0.42, 0.46, 0.10], pos: [0.20, -0.14, 0.32], rot: [0, 0, -0.12], mat: 'secondary' },
        { t: 'box', args: [0.56, 0.16, 0.10], pos: [0.04, -0.26, 0.36], rot: [0, 0, 0.08], mat: 'accent' },
        { t: 'box', args: [0.24, 0.22, 0.50], pos: [-0.46, 0.32, 0], rot: [0, 0, 0.25], mat: 'secondary' },
        { t: 'box', args: [0.26, 0.18, 0.46], pos: [0.45, 0.28, 0.04], rot: [0, 0, -0.18], mat: 'primary' },
    ],

    // Verstärkte Verkleidung: sauberes Industrie-Chassis + Überrollbügel + Frontstoßfänger
    arm002: [
        { t: 'box', args: [0.82, 0.90, 0.62], pos: [0, 0, 0], mat: 'primary' },
        { t: 'box', args: [0.90, 0.22, 0.16], pos: [0, -0.32, 0.32], mat: 'secondary' },
        { t: 'box', args: [0.64, 0.34, 0.12], pos: [0, 0.14, 0.33], mat: 'secondary' },
        { t: 'mirrorX', offset: [0.46, 0.32, 0], items: [
            { t: 'box', args: [0.16, 0.30, 0.66], mat: 'accent' },
        ] },
        { t: 'cyl', args: [0.04, 0.04, 0.78, 8], pos: [0, 0.50, 0.18], rot: [0, 0, H], mat: 'dark' },
    ],

    // Bleiplatten: extrem dicke, klobige Panzerblöcke mit Eckbolzen
    arm003: [
        { t: 'box', args: [0.92, 0.96, 0.74], pos: [0, 0, 0], mat: 'secondary' },
        { t: 'box', args: [0.84, 0.40, 0.16], pos: [0, 0.22, 0.38], mat: 'primary' },
        { t: 'box', args: [0.84, 0.38, 0.16], pos: [0, -0.22, 0.38], mat: 'primary' },
        { t: 'mirrorX', offset: [0.32, 0.32, 0.47], items: [
            { t: 'cyl', args: [0.055, 0.055, 0.06, 6], rot: [H, 0, 0], mat: 'dark' },
        ] },
        { t: 'mirrorX', offset: [0.32, -0.32, 0.47], items: [
            { t: 'cyl', args: [0.055, 0.055, 0.06, 6], rot: [H, 0, 0], mat: 'dark' },
        ] },
    ],

    // Stahlpanzer: klassische abgeschrägte Mech-Brustplatte + Schulterpanzer
    arm004: [
        { t: 'box', args: [0.78, 0.88, 0.58], pos: [0, 0, 0], mat: 'secondary' },
        { t: 'extrude', depth: 0.76, bevel: 0.03,
          pts: [[-0.36, -0.36], [0.36, -0.36], [0.46, 0.10], [0.24, 0.42], [-0.24, 0.42], [-0.46, 0.10]],
          pos: [0, 0.02, 0.04], mat: 'primary' },
        { t: 'box', args: [0.16, 0.64, 0.12], pos: [0, 0.04, 0.42], mat: 'accent' },
        { t: 'mirrorX', offset: [0.50, 0.34, 0], items: [
            { t: 'box', args: [0.26, 0.24, 0.62], rot: [0, 0, -0.32], mat: 'primary' },
        ] },
    ],

    // Keramik-Panzer: überlappende geschichtete Kachel-Platten
    arm005: [
        { t: 'box', args: [0.74, 0.86, 0.56], pos: [0, 0, -0.02], mat: 'dark' },
        { t: 'linear', count: 3, start: [0, -0.28, 0.30], step: [0, 0.28, 0.02], items: [
            { t: 'box', args: [0.80, 0.24, 0.12], rot: [-0.20, 0, 0], mat: 'blade' },
        ] },
        { t: 'mirrorX', offset: [0.46, 0.26, 0.04], items: [
            { t: 'box', args: [0.20, 0.44, 0.54], rot: [0, 0, -0.22], mat: 'primary' },
        ] },
        { t: 'box', args: [0.24, 0.16, 0.14], pos: [0, 0.44, 0.16], mat: 'accent' },
    ],

    // Titan-Gehäuse: glattes abgerundetes Luftfahrt-Gehäuse + Lüftungsschlitze + Kamm
    arm006: [
        { t: 'capsule', args: [0.42, 0.34, 8, 16], pos: [0, 0, 0], scale: [1.1, 1, 0.85], mat: 'primary' },
        { t: 'box', args: [0.16, 0.72, 0.28], pos: [0, 0.16, 0.28], mat: 'accent' },
        { t: 'mirrorX', offset: [0.34, 0.18, 0.26], items: [
            { t: 'box', args: [0.18, 0.24, 0.12], rot: [0, 0.35, 0], mat: 'dark' },
        ] },
        { t: 'torus', args: [0.34, 0.055, 8, 18], pos: [0, 0.46, 0], rot: [H, 0, 0], mat: 'secondary' },
    ],

    // Komposit-Panzer: facettierte Stealth-Geometrie + Rippenkragen
    arm007: [
        { t: 'octa', args: [0.58, 0], pos: [0, 0.02, 0], scale: [0.95, 1.05, 0.75], mat: 'primary' },
        { t: 'box', args: [0.68, 0.34, 0.44], pos: [0, 0.24, 0.14], rot: [0.24, 0, 0], mat: 'secondary' },
        { t: 'mirrorX', offset: [0.44, 0.32, 0.04], items: [
            { t: 'cone', args: [0.20, 0.42, 4], rot: [0, 0, -0.8], mat: 'accent' },
        ] },
        { t: 'box', args: [0.32, 0.10, 0.12], pos: [0, 0.08, 0.42], mat: 'glow' },
    ],

    // Spinnenfaser-Gewebe: gekreuztes Bio-Tech-Rippengeflecht + leuchtende Knoten
    arm008: [
        { t: 'capsule', args: [0.36, 0.38, 8, 12], pos: [0, 0, 0], scale: [1.05, 1, 0.8], mat: 'dark' },
        { t: 'box', args: [0.84, 0.06, 0.060], pos: [0, 0, 0.32], rot: [0, 0, 0], mat: 'primary' },
        { t: 'box', args: [0.84, 0.06, 0.048], pos: [0, 0, 0.32], rot: [0, 0, H], mat: 'primary' },
        { t: 'box', args: [0.84, 0.06, 0.036], pos: [0, 0, 0.32], rot: [0, 0, Q], mat: 'primary' },
        { t: 'box', args: [0.84, 0.06, 0.024], pos: [0, 0, 0.32], rot: [0, 0, -Q], mat: 'primary' },
        { t: 'torus', args: [0.38, 0.045, 8, 18], pos: [0, 0, 0.28], mat: 'secondary' },
        { t: 'torus', args: [0.22, 0.035, 8, 16], pos: [0, 0, 0.32], mat: 'accent' },
        { t: 'sphere', args: [0.10, 12, 10], pos: [0, 0, 0.34], mat: 'glow' },
    ],

    // Reaktive Panzerung: markante schräg gestellte ERA-Ziegel auf der Front
    arm009: [
        { t: 'box', args: [0.82, 0.90, 0.56], pos: [0, 0, -0.02], mat: 'secondary' },
        { t: 'linear', count: 3, start: [-0.26, 0.24, 0.34], step: [0.26, 0, 0], items: [
            { t: 'box', args: [0.22, 0.22, 0.12], rot: [-0.30, 0, 0], mat: 'primary' },
        ] },
        { t: 'linear', count: 3, start: [-0.26, -0.02, 0.36], step: [0.26, 0, 0], items: [
            { t: 'box', args: [0.22, 0.22, 0.12], rot: [-0.30, 0, 0], mat: 'accent' },
        ] },
        { t: 'linear', count: 3, start: [-0.26, -0.28, 0.34], step: [0.26, 0, 0], items: [
            { t: 'box', args: [0.22, 0.22, 0.12], rot: [-0.30, 0, 0], mat: 'primary' },
        ] },
        { t: 'mirrorX', offset: [0.48, 0.30, 0], items: [
            { t: 'box', args: [0.18, 0.34, 0.54], rot: [0, 0, -0.25], mat: 'accent' },
        ] },
    ],

    // Energieschild-Generator: Rahmen + zentraler Schild-Emitter + 4 Pylone + Energieschild-Ring
    arm010: [
        { t: 'box', args: [0.76, 0.84, 0.52], pos: [0, 0, -0.04], mat: 'primary' },
        { t: 'sphere', args: [0.20, 14, 12], pos: [0, 0, 0.28], mat: 'glow' },
        { t: 'radial', count: 4, radius: 0.34, axis: 'z', startAngle: Q, pos: [0, 0, 0.24], items: [
            { t: 'cone', args: [0.075, 0.24, 6], rot: [0, 0, Math.PI], mat: 'accent' },
        ] },
        { t: 'torus', args: [0.46, 0.032, 8, 24], pos: [0, 0, 0.34], mat: 'glow' },
        { t: 'sphere', args: [0.48, 16, 12], pos: [0, 0, 0.10], scale: [1.05, 1.12, 0.72], mat: 'glass' },
    ],

    // Dornenpanzer: schwere Brustplatte voller spitzer Dornen
    arm011: [
        { t: 'box', args: [0.82, 0.90, 0.60], pos: [0, 0, 0], mat: 'primary' },
        { t: 'mirrorX', offset: [0.24, 0.22, 0.38], items: [
            { t: 'cone', args: [0.075, 0.30, 8], rot: [H, 0, 0], mat: 'blade' },
        ] },
        { t: 'mirrorX', offset: [0.24, -0.16, 0.38], items: [
            { t: 'cone', args: [0.075, 0.30, 8], rot: [H, 0, 0], mat: 'blade' },
        ] },
        { t: 'cone', args: [0.09, 0.34, 8], pos: [0, 0.04, 0.42], rot: [H, 0, 0], mat: 'accent' },
        { t: 'mirrorX', offset: [0.48, 0.42, 0], items: [
            { t: 'cone', args: [0.09, 0.34, 8], rot: [0, 0, -0.55], mat: 'blade' },
            { t: 'cone', args: [0.07, 0.28, 8], pos: [0.06, -0.20, 0], rot: [0, 0, -1.2], mat: 'blade' },
        ] },
    ],

    // Aegis-Prototyp: ikonischer Wappenschild auf der Brust + goldene Flügelschultern
    arm012: [
        { t: 'box', args: [0.76, 0.86, 0.54], pos: [0, 0, -0.04], mat: 'secondary' },
        { t: 'extrude', depth: 0.14, bevel: 0.025,
          pts: [[0, -0.48], [0.38, -0.12], [0.42, 0.36], [0, 0.48], [-0.42, 0.36], [-0.38, -0.12]],
          pos: [0, 0, 0.32], mat: 'primary' },
        { t: 'extrude', depth: 0.08, bevel: 0.015,
          pts: [[0, -0.32], [0.22, -0.06], [0.24, 0.22], [0, 0.30], [-0.24, 0.22], [-0.22, -0.06]],
          pos: [0, 0, 0.40], mat: 'accent' },
        { t: 'octa', args: [0.11], pos: [0, 0.04, 0.46], mat: 'glow' },
        { t: 'mirrorX', offset: [0.50, 0.34, 0.02], items: [
            { t: 'box', args: [0.26, 0.18, 0.56], rot: [0, 0, 0.35], mat: 'accent' },
        ] },
    ],

    // Unzerstörbarer Kern: massiver Festungskäfig um einen gleißenden unzerstörbaren Kern
    arm013: [
        { t: 'dodeca', args: [0.28, 0], pos: [0, 0, 0], mat: 'glow' },
        { t: 'torus', args: [0.44, 0.075, 8, 18], pos: [0, 0, 0], mat: 'primary' },
        { t: 'torus', args: [0.44, 0.075, 8, 18], pos: [0, 0, 0], rot: [0, H, 0], mat: 'accent' },
        { t: 'box', args: [0.88, 0.16, 0.64], pos: [0, 0.46, 0], mat: 'secondary' },
        { t: 'box', args: [0.88, 0.16, 0.64], pos: [0, -0.46, 0], mat: 'secondary' },
        { t: 'mirrorX', offset: [0.46, 0, 0], items: [
            { t: 'box', args: [0.16, 0.96, 0.60], mat: 'primary' },
        ] },
    ],

    // Vampirumhang (Set): hoher Stehkragen + gespreizter Umhang mit rotem Innenfutter + Brosche
    arm014: [
        { t: 'box', args: [0.64, 0.80, 0.44], pos: [0, -0.02, 0.06], mat: 'primary' },
        { t: 'box', args: [0.44, 0.56, 0.08], pos: [0, 0.02, 0.30], mat: 'blade' },
        { t: 'extrude', depth: 0.08, bevel: 0.015,
          pts: [[-0.64, -0.52], [-0.22, -0.34], [0, -0.50], [0.22, -0.34], [0.64, -0.52], [0.52, 0.44], [0, 0.58], [-0.52, 0.44]],
          pos: [0, 0.02, -0.22], mat: 'secondary' },
        { t: 'extrude', depth: 0.04, bevel: 0.01,
          pts: [[-0.54, -0.44], [0, -0.40], [0.54, -0.44], [0.44, 0.38], [-0.44, 0.38]],
          pos: [0, 0.02, -0.15], mat: 'accent' },
        { t: 'mirrorX', offset: [0.36, 0.50, -0.02], items: [
            { t: 'extrude', depth: 0.06, bevel: 0.01,
              pts: [[0, -0.16], [0.26, 0.28], [-0.04, 0.12]],
              rot: [0, -0.45, 0], mat: 'accent' },
        ] },
        { t: 'octa', args: [0.13], pos: [0, 0.24, 0.36], mat: 'glow' },
    ],

    // ==================== ANTRIEB (Beine) ====================

    // Rostige Servos: sichtbare Metallstreben + zylindrische Servomotoren + flache Füße
    leg001: [
        HIP_MOUNT,
        { t: 'mirrorX', offset: [0.26, -0.12, 0], items: [
            { t: 'cyl', args: [0.10, 0.10, 0.16, 10], rot: [0, 0, H], mat: 'accent' },
            { t: 'cyl', args: [0.055, 0.055, 0.42, 8], pos: [0, -0.22, 0], mat: 'secondary' },
            { t: 'cyl', args: [0.085, 0.085, 0.14, 10], pos: [0, -0.44, 0.04], rot: [0, 0, H], mat: 'accent' },
            { t: 'cyl', args: [0.05, 0.05, 0.38, 8], pos: [0, -0.64, 0], mat: 'primary' },
            { t: 'box', args: [0.20, 0.10, 0.34], pos: [0, -0.86, 0.06], mat: 'dark' },
        ] },
    ],

    // Einfache Räder: Achsgestell + 4 Räder mit Radkappen
    leg002: [
        HIP_MOUNT,
        { t: 'box', args: [0.56, 0.22, 0.72], pos: [0, -0.34, 0], mat: 'primary' },
        { t: 'cyl', args: [0.05, 0.05, 0.96, 10], pos: [0, -0.52, 0.24], rot: [0, 0, H], mat: 'dark' },
        { t: 'cyl', args: [0.05, 0.05, 0.96, 10], pos: [0, -0.52, -0.24], rot: [0, 0, H], mat: 'dark' },
        { t: 'mirrorX', offset: [0.46, -0.52, 0], items: [
            { t: 'cyl', args: [0.24, 0.24, 0.14, 16], pos: [0, 0, 0.24], rot: [0, 0, H], mat: 'dark' },
            { t: 'cyl', args: [0.11, 0.11, 0.16, 12], pos: [0, 0, 0.24], rot: [0, 0, H], mat: 'accent' },
            { t: 'cyl', args: [0.24, 0.24, 0.14, 16], pos: [0, 0, -0.24], rot: [0, 0, H], mat: 'dark' },
            { t: 'cyl', args: [0.11, 0.11, 0.16, 12], pos: [0, 0, -0.24], rot: [0, 0, H], mat: 'accent' },
        ] },
    ],

    // Gelände-Ketten: doppelte robuste Offroad-Ketten mit Laufrollen
    leg003: [
        HIP_MOUNT,
        { t: 'box', args: [0.58, 0.28, 0.56], pos: [0, -0.30, 0], mat: 'primary' },
        { t: 'mirrorX', offset: [0.38, -0.56, 0], items: [
            { t: 'tread', args: [0.84, 0.34, 0.22], mat: 'dark' },
            { t: 'cyl', args: [0.11, 0.11, 0.24, 12], pos: [0, 0, 0.24], rot: [0, 0, H], mat: 'accent' },
            { t: 'cyl', args: [0.11, 0.11, 0.24, 12], pos: [0, 0, -0.24], rot: [0, 0, H], mat: 'accent' },
            { t: 'cyl', args: [0.09, 0.09, 0.24, 10], pos: [0, 0, 0], rot: [0, 0, H], mat: 'secondary' },
        ] },
    ],

    // Hydraulik-Beine: wuchtige Beine mit blanken Hydraulikkolben + breite Füße
    leg004: [
        HIP_MOUNT,
        { t: 'mirrorX', offset: [0.28, 0, 0], items: [
            { t: 'box', args: [0.24, 0.38, 0.26], pos: [0, -0.30, 0], mat: 'primary' },
            { t: 'cyl', args: [0.045, 0.045, 0.42, 10], pos: [0.06, -0.46, 0.16], mat: 'blade' },
            { t: 'box', args: [0.22, 0.36, 0.24], pos: [0, -0.66, -0.02], mat: 'secondary' },
            { t: 'box', args: [0.28, 0.14, 0.42], pos: [0, -0.88, 0.08], mat: 'accent' },
        ] },
    ],

    // Sprungfedern: Beckenplatte + zwei große Spiralfedern + Sprungpads
    leg005: [
        HIP_MOUNT,
        { t: 'mirrorX', offset: [0.26, 0, 0], items: [
            { t: 'cyl', args: [0.15, 0.15, 0.08, 12], pos: [0, -0.16, 0], mat: 'primary' },
            { t: 'spring', args: [0.13, 0.64, 5, 0.032], pos: [0, -0.50, 0], mat: 'blade' },
            { t: 'cyl', args: [0.17, 0.19, 0.10, 14], pos: [0, -0.86, 0], mat: 'accent' },
        ] },
    ],

    // Spinnenbeine: zentraler Knoten + 6 radial gespreizte spitze Spinnenbeine
    leg006: [
        { t: 'cyl', args: [0.32, 0.26, 0.24, 12], pos: [0, -0.12, 0], mat: 'primary' },
        { t: 'radial', count: 6, radius: 0.24, axis: 'y', pos: [0, -0.14, 0], items: [
            { t: 'cyl', args: [0.07, 0.06, 0.44, 8], pos: [0, 0.06, 0.16], rot: [1.1, 0, 0], mat: 'secondary' },
            { t: 'sphere', args: [0.085, 8, 8], pos: [0, 0.15, 0.34], mat: 'accent' },
            { t: 'cone', args: [0.07, 0.88, 8], pos: [0, -0.26, 0.48], rot: [2.85, 0, 0], mat: 'blade' },
        ] },
    ],

    // Magnet-Schweber: Schwebe-Rock + leuchtende Magnetspulen + schwebender Ring darunter
    leg007: [
        HIP_MOUNT,
        { t: 'cyl', args: [0.34, 0.54, 0.34, 16], pos: [0, -0.32, 0], mat: 'primary' },
        { t: 'torus', args: [0.46, 0.06, 10, 22], pos: [0, -0.52, 0], rot: [H, 0, 0], mat: 'accent' },
        { t: 'torus', args: [0.34, 0.04, 10, 22], pos: [0, -0.76, 0], rot: [H, 0, 0], mat: 'glow' },
        { t: 'cyl', args: [0.22, 0.30, 0.16, 16], pos: [0, -0.60, 0], mat: 'glass' },
    ],

    // Kettenantrieb: schwere lange Panzerketten + gepanzerte Schutzbleche + markante Laufrollen
    leg008: [
        HIP_MOUNT,
        { t: 'box', args: [0.76, 0.24, 0.80], pos: [0, -0.25, 0], mat: 'primary' },
        { t: 'mirrorX', offset: [0.40, -0.58, 0], items: [
            { t: 'tread', args: [1.02, 0.38, 0.26], mat: 'secondary' },
            { t: 'box', args: [0.30, 0.10, 1.06], pos: [0, 0.22, 0], mat: 'primary' },
            { t: 'cyl', args: [0.15, 0.15, 0.30, 12], pos: [0, 0, 0.34], rot: [0, 0, H], mat: 'accent' },
            { t: 'cyl', args: [0.15, 0.15, 0.30, 12], pos: [0, 0, -0.34], rot: [0, 0, H], mat: 'accent' },
            { t: 'cyl', args: [0.12, 0.12, 0.30, 10], pos: [0, -0.02, 0], rot: [0, 0, H], mat: 'blade' },
        ] },
    ],

    // Ionen-Triebwerke: zwei schräge Düsen-Pods + Lufteinlässe + leuchtende Ionen-Abgaskegel
    leg009: [
        HIP_MOUNT,
        { t: 'box', args: [0.54, 0.20, 0.38], pos: [0, -0.20, 0], mat: 'secondary' },
        { t: 'mirrorX', offset: [0.36, -0.44, 0], items: [
            { t: 'cyl', args: [0.18, 0.22, 0.44, 14], rot: [0.18, 0, -0.18], mat: 'primary' },
            { t: 'torus', args: [0.21, 0.035, 8, 16], pos: [0.04, -0.20, -0.04], rot: [H + 0.18, 0, -0.18], mat: 'accent' },
            { t: 'cone', args: [0.16, 0.38, 12], pos: [0.07, -0.40, -0.08], rot: [Math.PI + 0.18, 0, -0.18], mat: 'glow' },
        ] },
    ],

    // Kybernetische Klauen: Raubtier-Beine (reverse-joint) mit 3 scharfen Klauen
    leg010: [
        HIP_MOUNT,
        { t: 'mirrorX', offset: [0.28, 0, 0], items: [
            { t: 'box', args: [0.18, 0.34, 0.20], pos: [0, -0.24, 0.08], rot: [-0.45, 0, 0], mat: 'primary' },
            { t: 'box', args: [0.14, 0.38, 0.16], pos: [0, -0.56, -0.04], rot: [0.50, 0, 0], mat: 'secondary' },
            { t: 'sphere', args: [0.10, 10, 8], pos: [0, -0.78, 0.08], mat: 'accent' },
            { t: 'cone', args: [0.045, 0.28, 6], pos: [0, -0.84, 0.24], rot: [H + 0.2, 0, 0], mat: 'blade' },
            { t: 'cone', args: [0.04, 0.24, 6], pos: [0.09, -0.84, 0.20], rot: [H + 0.2, 0, -0.35], mat: 'blade' },
            { t: 'cone', args: [0.04, 0.24, 6], pos: [-0.09, -0.84, 0.20], rot: [H + 0.2, 0, 0.35], mat: 'blade' },
        ] },
    ],

    // Reparatur-Drohnen: zentrale Basis + 2 schwebende Mini-Drohnen mit Rotoren & Strahl
    leg011: [
        HIP_MOUNT,
        { t: 'cyl', args: [0.22, 0.16, 0.24, 12], pos: [0, -0.22, 0], mat: 'primary' },
        { t: 'mirrorX', offset: [0.44, -0.56, 0.06], items: [
            { t: 'sphere', args: [0.15, 12, 10], mat: 'primary' },
            { t: 'torus', args: [0.22, 0.025, 8, 16], rot: [H, 0, 0], mat: 'accent' },
            { t: 'cyl', args: [0.14, 0.14, 0.02, 12], pos: [0, 0.18, 0], mat: 'blade' },
            { t: 'cone', args: [0.10, 0.26, 10], pos: [0, -0.24, 0], mat: 'glow' },
        ] },
    ],

    // Phasen-Teleporter: schwebender Portalring + 3 Phasen-Prismen + schwebender Kern
    leg012: [
        HIP_MOUNT,
        { t: 'torus', args: [0.42, 0.055, 10, 22], pos: [0, -0.46, 0], rot: [H, 0, 0], mat: 'primary' },
        { t: 'radial', count: 3, radius: 0.42, axis: 'y', pos: [0, -0.46, 0], items: [
            { t: 'octa', args: [0.12], mat: 'accent' },
        ] },
        { t: 'octa', args: [0.20], pos: [0, -0.52, 0], mat: 'glow' },
        { t: 'torus', args: [0.28, 0.03, 8, 20], pos: [0, -0.78, 0], rot: [H, 0, 0], mat: 'glow' },
    ],

    // Chrono-Antrieb: verschachtelte geneigte Gyroskop-Ringe + leuchtende Sanduhr im Zentrum
    leg013: [
        HIP_MOUNT,
        { t: 'torus', args: [0.44, 0.045, 10, 24], pos: [0, -0.52, 0], rot: [0.5, 0.3, 0], mat: 'accent' },
        { t: 'torus', args: [0.35, 0.04, 10, 24], pos: [0, -0.52, 0], rot: [-0.7, 0.8, 0.4], mat: 'primary' },
        { t: 'cone', args: [0.14, 0.24, 10], pos: [0, -0.40, 0], rot: [Math.PI, 0, 0], mat: 'glow' },
        { t: 'cone', args: [0.14, 0.24, 10], pos: [0, -0.64, 0], mat: 'glow' },
    ],

    // Fledermausflügel (Set): markante gerippte Fledermausflügel mit silbernen Knochenstreben
    leg014: [
        HIP_MOUNT,
        { t: 'box', args: [0.34, 0.34, 0.28], pos: [0, -0.26, 0], mat: 'primary' },
        { t: 'mirrorX', offset: [0.16, -0.32, 0], items: [
            { t: 'extrude', depth: 0.05, bevel: 0.01,
              pts: [[0, 0.18], [0.62, 0.42], [0.78, -0.06], [0.50, -0.38], [0.30, -0.20], [0.12, -0.44], [0, -0.18]],
              rot: [0, -0.25, 0], mat: 'primary' },
            { t: 'cyl', args: [0.032, 0.024, 0.72, 6], pos: [0.32, 0.26, 0.06], rot: [0, -0.25, -1.2], mat: 'blade' },
            { t: 'cyl', args: [0.024, 0.018, 0.62, 6], pos: [0.40, 0.04, 0.06], rot: [0, -0.25, -1.65], mat: 'accent' },
            { t: 'cyl', args: [0.022, 0.016, 0.50, 6], pos: [0.28, -0.14, 0.06], rot: [0, -0.25, -2.15], mat: 'accent' },
        ] },
        { t: 'octa', args: [0.12], pos: [0, -0.26, 0.18], mat: 'glow' },
    ],

    // ==================== ENERGIE (Energiekerne) ====================

    // Kleine Batterie: klassischer Batterieblock + Plus/Minus-Pole + Ladestand
    pwr001: [
        { t: 'box', args: [0.68, 0.78, 0.48], pos: [0, -0.04, 0], mat: 'primary' },
        { t: 'box', args: [0.72, 0.12, 0.52], pos: [0, 0.34, 0], mat: 'dark' },
        { t: 'cyl', args: [0.075, 0.075, 0.16, 10], pos: [-0.18, 0.46, 0], mat: 'accent' },
        { t: 'cyl', args: [0.075, 0.075, 0.16, 10], pos: [0.18, 0.46, 0], mat: 'blade' },
        { t: 'box', args: [0.42, 0.10, 0.06], pos: [0, 0.08, 0.25], mat: 'glow' },
        { t: 'box', args: [0.42, 0.10, 0.06], pos: [0, -0.10, 0.25], mat: 'glow' },
    ],

    // Solar-Kollektor: schräges Solar-Panel mit Zellgitter + Stützfuß
    pwr002: [
        { t: 'cyl', args: [0.14, 0.18, 0.30, 10], pos: [0, -0.32, 0], mat: 'dark' },
        { t: 'group', pos: [0, 0.06, 0], rot: [0.42, 0, 0], items: [
            { t: 'box', args: [0.92, 0.66, 0.07], mat: 'secondary' },
            { t: 'linear', count: 3, start: [-0.28, 0, 0.04], step: [0.28, 0, 0], items: [
                { t: 'box', args: [0.23, 0.54, 0.024], mat: 'accent' },
            ] },
            { t: 'box', args: [0.88, 0.04, 0.06], pos: [0, 0, 0.04], mat: 'dark' },
        ] },
    ],

    // Chemischer Generator: zwei Glastanks mit Flüssigkeit + Rohrbrücke + Ventil
    pwr003: [
        ...CORE_FRAME,
        { t: 'mirrorX', offset: [0.19, 0, 0], items: [
            { t: 'cyl', args: [0.15, 0.15, 0.72, 14], mat: 'glass' },
            { t: 'cyl', args: [0.10, 0.10, 0.58, 12], mat: 'glow' },
        ] },
        { t: 'cyl', args: [0.045, 0.045, 0.42, 8], pos: [0, 0.18, 0.18], rot: [0, 0, H], mat: 'accent' },
        { t: 'torus', args: [0.08, 0.02, 6, 12], pos: [0, 0.18, 0.24], mat: 'hazard' },
    ],

    // Fusionskern: leuchtender Plasmakern in 3-Ring-Magnetkäfig
    pwr004: [
        { t: 'sphere', args: [0.24, 16, 12], mat: 'glow' },
        { t: 'torus', args: [0.40, 0.045, 10, 22], mat: 'primary' },
        { t: 'torus', args: [0.40, 0.045, 10, 22], rot: [H, 0, 0], mat: 'secondary' },
        { t: 'torus', args: [0.40, 0.045, 10, 22], rot: [0, H, 0], mat: 'accent' },
    ],

    // Geothermie-Konverter: gerippter Wärmetauscher-Zylinder + glühende Heizrohre + Kamin
    pwr005: [
        { t: 'cyl', args: [0.28, 0.32, 0.80, 14], mat: 'primary' },
        { t: 'linear', count: 4, start: [0, -0.26, 0], step: [0, 0.18, 0], items: [
            { t: 'cyl', args: [0.36, 0.36, 0.045, 14], mat: 'secondary' },
        ] },
        { t: 'radial', count: 4, radius: 0.34, axis: 'y', items: [
            { t: 'cyl', args: [0.04, 0.04, 0.68, 8], mat: 'glow' },
        ] },
        { t: 'cyl', args: [0.16, 0.24, 0.18, 12], pos: [0, 0.48, 0], mat: 'accent' },
    ],

    // Instabiler Reaktor: aufgebrochener Käfig + schräge Warnringe + zackiger Kern
    pwr006: [
        { t: 'octa', args: [0.26, 0], mat: 'glow' },
        { t: 'torus', args: [0.40, 0.04, 8, 18], rot: [0.6, 0.4, 0], mat: 'hazard' },
        { t: 'torus', args: [0.40, 0.04, 8, 18], rot: [-0.6, 0.2, 0.5], mat: 'accent' },
        { t: 'radial', count: 4, radius: 0.36, axis: 'y', items: [
            { t: 'box', args: [0.09, 0.72, 0.09], rot: [0.15, 0, 0.15], mat: 'primary' },
        ] },
    ],

    // Thorium-Reaktor: sechseckiges Gehäuse + 6 leuchtende Brennstäbe
    pwr007: [
        { t: 'cyl', args: [0.40, 0.40, 0.12, 6], pos: [0, 0.38, 0], mat: 'primary' },
        { t: 'cyl', args: [0.40, 0.40, 0.12, 6], pos: [0, -0.38, 0], mat: 'primary' },
        { t: 'cyl', args: [0.16, 0.16, 0.74, 6], mat: 'dark' },
        { t: 'radial', count: 6, radius: 0.28, axis: 'y', items: [
            { t: 'cyl', args: [0.055, 0.055, 0.70, 10], mat: 'glow' },
        ] },
    ],

    // Kaltfusions-Reaktor: kristalliner Kryo-Zylinder + Kühlflossen + Eiskern
    pwr008: [
        { t: 'cyl', args: [0.22, 0.22, 0.84, 8], mat: 'glass' },
        { t: 'octa', args: [0.20, 0], scale: [0.9, 1.8, 0.9], mat: 'glow' },
        { t: 'radial', count: 6, radius: 0.28, axis: 'y', items: [
            { t: 'box', args: [0.04, 0.74, 0.16], mat: 'blade' },
        ] },
        { t: 'cyl', args: [0.30, 0.26, 0.10, 8], pos: [0, 0.44, 0], mat: 'accent' },
        { t: 'cyl', args: [0.26, 0.30, 0.10, 8], pos: [0, -0.44, 0], mat: 'accent' },
    ],

    // Overdrive-Kondensator: zwei hohe Hochspannungs-Türme + leuchtender Lichtbogen oben
    pwr009: [
        { t: 'box', args: [0.80, 0.14, 0.46], pos: [0, -0.40, 0], mat: 'dark' },
        { t: 'mirrorX', offset: [0.24, 0, 0], items: [
            { t: 'cyl', args: [0.14, 0.16, 0.74, 12], mat: 'primary' },
            { t: 'torus', args: [0.18, 0.028, 8, 14], pos: [0, 0.16, 0], rot: [H, 0, 0], mat: 'accent' },
            { t: 'torus', args: [0.18, 0.028, 8, 14], pos: [0, -0.10, 0], rot: [H, 0, 0], mat: 'accent' },
            { t: 'sphere', args: [0.12, 12, 10], pos: [0, 0.42, 0], mat: 'blade' },
        ] },
        { t: 'cyl', args: [0.045, 0.045, 0.44, 8], pos: [0, 0.42, 0], rot: [0, 0, H], mat: 'glow' },
    ],

    // Nullpunkt-Modul: schwebender Oktaeder-Kristall zwischen zwei Emitter-Pyramiden
    pwr010: [
        { t: 'cone', args: [0.34, 0.24, 4], pos: [0, 0.36, 0], rot: [Math.PI, Q, 0], mat: 'primary' },
        { t: 'cone', args: [0.34, 0.24, 4], pos: [0, -0.36, 0], rot: [0, Q, 0], mat: 'primary' },
        { t: 'octa', args: [0.22, 0], mat: 'glow' },
        { t: 'torus', args: [0.34, 0.025, 8, 20], rot: [H, 0, 0], mat: 'accent' },
    ],

    // Singularitäts-Reaktor: tiefschwarzes Schwarzes Loch + geneigte Akkretionsscheibe
    pwr011: [
        { t: 'sphere', args: [0.22, 16, 12], mat: 'black' },
        { t: 'torus', args: [0.38, 0.055, 10, 24], rot: [1.15, 0.2, 0], mat: 'glow' },
        { t: 'torus', args: [0.46, 0.03, 8, 24], rot: [0.2, 0.6, 0], mat: 'accent' },
        { t: 'torus', args: [0.46, 0.03, 8, 24], rot: [-0.2, -0.6, H], mat: 'primary' },
    ],

    // Dyson-Fragment: Miniatursonne + segmentierte Dyson-Schalenplatten + Orbitalringe
    pwr012: [
        { t: 'sphere', args: [0.22, 16, 12], mat: 'glow' },
        { t: 'radial', count: 6, radius: 0.36, axis: 'y', items: [
            { t: 'box', args: [0.22, 0.30, 0.06], mat: 'accent' },
        ] },
        { t: 'torus', args: [0.44, 0.032, 8, 24], rot: [H, 0, 0], mat: 'primary' },
        { t: 'torus', args: [0.42, 0.028, 8, 24], rot: [0.5, 0.5, 0], mat: 'blade' },
    ],

    // Stählerner Blutspender (Set): gotischer Blut-Tank + Stahlrippen + Schläuche
    pwr013: [
        ...CORE_FRAME,
        { t: 'cyl', args: [0.24, 0.24, 0.72, 14], mat: 'glass' },
        { t: 'cyl', args: [0.18, 0.18, 0.64, 12], mat: 'glow' },
        { t: 'radial', count: 4, radius: 0.275, axis: 'y', items: [
            { t: 'box', args: [0.06, 0.78, 0.06], mat: 'primary' },
        ] },
        { t: 'torus', args: [0.27, 0.028, 8, 16], pos: [0, 0.12, 0], rot: [H, 0, 0], mat: 'accent' },
        { t: 'torus', args: [0.27, 0.028, 8, 16], pos: [0, -0.12, 0], rot: [H, 0, 0], mat: 'accent' },
    ],

    // ==================== WERKZEUGE ====================

    // Plasmaschneider: Hand-Brenner mit Griff, Schutzbügel, Düse, Schlauch & Plasmastichflamme
    tool001: [
        { t: 'box', args: [0.24, 0.26, 0.56], pos: [0, 0.06, -0.04], mat: 'primary' },
        { t: 'box', args: [0.16, 0.36, 0.16], pos: [0, -0.20, -0.20], rot: [-0.28, 0, 0], mat: 'secondary' },
        { t: 'box', args: [0.18, 0.05, 0.28], pos: [0, -0.16, -0.02], mat: 'accent' },
        { t: 'cyl', args: [0.11, 0.14, 0.26, 12], pos: [0, 0.06, 0.36], rot: [H, 0, 0], mat: 'blade' },
        { t: 'torus', args: [0.14, 0.028, 8, 16], pos: [0, 0.06, 0.44], mat: 'accent' },
        { t: 'cone', args: [0.085, 0.38, 10], pos: [0, 0.06, 0.66], rot: [H, 0, 0], mat: 'glow' },
        { t: 'cyl', args: [0.05, 0.05, 0.26, 8], pos: [0, -0.36, -0.26], rot: [0.6, 0, 0], mat: 'hazard' },
    ],

    // Nano-Reparaturset: Schraubenschlüssel + schwebender Nano-Kern + Reparaturkreuz
    tool002: [
        { t: 'box', args: [0.76, 0.44, 0.42], pos: [0, -0.14, 0], mat: 'primary' },
        { t: 'box', args: [0.78, 0.10, 0.44], pos: [0, 0.10, 0], mat: 'secondary' },
        { t: 'torus', args: [0.18, 0.035, 8, 16, Math.PI], pos: [0, 0.16, 0], mat: 'accent' },
        // Leuchtendes Reparatur-Kreuz auf der Vorderseite
        { t: 'box', args: [0.24, 0.08, 0.06], pos: [0, -0.14, 0.23], mat: 'glow' },
        { t: 'box', args: [0.08, 0.24, 0.072], pos: [0, -0.14, 0.23], mat: 'glow' },
        // Schwebender Nano-Würfel über der Box
        { t: 'octa', args: [0.14], pos: [0, 0.38, 0], mat: 'glow' },
    ],
});
