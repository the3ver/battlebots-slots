/**
 * Candidate value changes, played through by `npm run balance:report -- --vorschlaege`.
 * Nothing here changes the game: the values only exist in the measuring threads.
 */
export const PROPOSALS = Object.freeze([
    {
        id: 'A',
        title: 'Markt-Gewicht episch 5 → 8 (rarity.js)',
        overrides: { marketWeight: { episch: 8 } },
        risk: 'Epische Teile liegen öfter im Angebot, der Markt fühlt sich weniger knapp an. Ändert keinen Kampf.',
    },
    {
        id: 'A2',
        title: 'Alternative zu A: Markt-Gewicht legendär 1 → 2',
        overrides: { marketWeight: { 'legendär': 2 } },
        risk: 'Doppelt so viele legendäre Angebote, der Seltenheitswert sinkt.',
    },
    {
        id: 'B',
        title: 'Boss 3: Kettenklinge Schaden 30 → 49',
        overrides: { parts: { wpn009: { damage: 49 } } },
        risk: 'Nicht umsetzbar ohne Ausgleich: Die Kettenklinge ist auch Waffe von Boss 2 und Teil des Ziels "Boss 3 unpassend".',
    },
    {
        id: 'B2',
        title: 'Alternative zu B: Plasma-Werfer HP 60 → 38 und Kettenklinge Schaden 30 → 36',
        overrides: { parts: { wpn010: { hp: 38 }, wpn009: { damage: 36 } } },
        risk: 'Gleiches Problem wie B in kleinerem Maß. Dazu eine Kante: Bei Plasma-HP 34 fällt die passende Waffe gegen Boss 3 auf 3 %.',
    },
    {
        id: 'C2',
        title: 'Boss 4: Kreissäge Schaden 10 → 16',
        overrides: { parts: { wpn003: { damage: 16 } } },
        risk: 'Nicht umsetzbar ohne Ausgleich: Die Kreissäge ist Waffe von Boss 2 und Boss 4. Dazu eine Stufe zwischen 15 und 16.',
    },
    {
        id: 'K',
        title: 'Gegner-KI ohne Blick auf die Abklingzeiten (Dash nach Zeit statt nach Angriff)',
        overrides: { ai: 'blind' },
        risk: 'Braucht eine Code-Änderung in battleSim.js; die KI dasht dann ins Leere.',
    },
]);
