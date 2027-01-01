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
        id: 'C',
        title: 'Boss 4: Partikel-Kanone Schaden 50 → 65',
        overrides: { parts: { wpn017: { damage: 65 } } },
        risk: 'Stärkt ein legendäres Teil um 30 %. Enges Fenster: ab 68 ist Boss 5 mit falscher Waffe zu leicht.',
    },
    {
        id: 'C2',
        title: 'Alternative zu C: Kreissäge Schaden 10 → 16',
        overrides: { parts: { wpn003: { damage: 16 } } },
        risk: 'Nicht umsetzbar ohne Ausgleich: Die Kreissäge ist Waffe von Boss 2 und Boss 4. Dazu eine Stufe zwischen 15 und 16.',
    },
    {
        id: 'AC',
        title: 'Paket A + C',
        overrides: { marketWeight: { episch: 8 }, parts: { wpn017: { damage: 65 } } },
        risk: 'Summe der Risiken von A und C. Boss 3 bleibt offen.',
    },
    {
        id: 'P1',
        title: 'Preise der schwachen Teile senken: Dyson 800 → 250, Skorpionstachel 35 → 18, Bohrer 20 → 10, Schrottplatten 25 → 8',
        overrides: { parts: { pwr012: { cost: 250 }, wpn004: { cost: 18 }, wpn001: { cost: 10 }, arm001: { cost: 8 } } },
        risk: 'Bohrer und Schrottplatten bleiben auch billiger unter 43 %. Billigere Startteile ändern den Einstieg.',
    },
    {
        id: 'P2',
        title: 'Preise der starken Teile heben: Vibro-Klinge 350 → 800, Vampirzähne 200 → 800, Kriegsherr 450 → 700, Teleporter 550 → 800, Singularität 500 → 750, Vampirumhang 100 → 450',
        overrides: {
            parts: {
                wpn014: { cost: 800 }, wpn018: { cost: 800 }, wpn016: { cost: 700 },
                leg012: { cost: 800 }, pwr011: { cost: 750 }, arm014: { cost: 450 },
            },
        },
        risk: 'Große Sprünge (bis Faktor 4,5). Preise wirken auch auf Gegnerstärke, Belohnung, Verkauf und Reparatur.',
    },
    {
        id: 'K',
        title: 'Gegner-KI ohne Blick auf die Abklingzeiten (Dash nach Zeit statt nach Angriff)',
        overrides: { ai: 'blind' },
        risk: 'Braucht eine Code-Änderung in battleSim.js; die KI dasht dann ins Leere.',
    },
]);
