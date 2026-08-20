# Battlebots mit Slots - Agent Guide (`.agents/AGENTS.md`)

Willkommen im Repository von **Battlebots mit Slots** (`battlebots-slots`)!

---

## 📂 Projektstruktur

```
battlebots-slots/
├── index.html                 # Haupteinstiegspunkt (GitHub Pages kompatibel)
├── css/
│   └── style.css              # Stylesheets, Theme, Animationen & Silhouette
├── js/
│   ├── config/                # Konstanten, Rarity-Config & SVG-Icons
│   ├── data/                  # Item-Datenbank (ALL_PARTS) & Set-Boni
│   ├── services/              # Pure Services (battleEngine, market, workshop, storage)
│   ├── state/                 # Zentraler GameState
│   ├── ui/                    # Renderer (Market, Workshop, Arena, Toasts)
│   └── main.js                # App Orchestrierung & Event Listeners
├── tests/                     # 50+ Vitest Unit-Tests
├── e2e/                       # 10+ Playwright End-to-End Browser-Tests
├── docs/
│   └── ideas-and-roadmap.md   # Upgrade-System, Bio-Generatoren, Roadmap
├── .agents/                   # Agenten-Konfiguration & Richtlinien
│   ├── AGENTS.md
│   └── rules/
│       └── battlebots-guidelines.md
├── .gitignore
├── package.json
└── README.md
```

---

## 🎮 Architektur-Überblick

1. **State Management (`js/state/gameState.js`)**:
   - `player` Objekt mit `credits`, `inventory`, `tools` und `robot` Slots (`L-Arm`, `R-Arm`, `Rumpf`, `Beine`, `Energie`).
   - Persistenz über `localStorage` (`roboArenaSave_v1` via `js/services/storage.js`).
2. **Markt (`js/services/market.js`, `js/ui/renderMarket.js`)**:
   - Dynamische Generierung aus `ALL_PARTS` unter Berücksichtigung von Seltenheits-Gewichtungen (`marketWeight`).
   - Kompakte Filterchips nach Kategorien.
3. **Werkstatt (`js/services/workshop.js`, `js/ui/renderWorkshop.js`)**:
   - Visuelle SVG-Silhouette mit 5 überlagerten Slots (Höhe 440px, voller Platz für Reparatur-/Ablegen-Buttons).
   - Schnellaktionen: `equipAll(player)` und `unequipAll(player)`.
   - Reparaturkosten-Berechnung mit Rabatten durch Werkzeuge (`repair_discount`).
4. **Arena-Kampf (`js/services/battleEngine.js`, `js/ui/renderArena.js`)**:
   - 3-Sekunden Einzähl-Overlay mit Cyberpunk-Pulse-Animation beim Betreten der Arena.
   - Faires Gegner-Matchmaking (`generateOpponent`) mit Slot-Spiegelung, Seltenheitsdeckelung und Budgetabgleich (85–115%).
   - T.K.O.-System: Sofortiger Sieg/Niederlage bei Entwaffnung (0 Waffen-HP).
   - Notausstieg / Aufgeben (`endBattle('surrender')`) zur Rettung intakter Teile.
   - Aktiver Ausweich-Dash (`performDash`) für 1.2s Evasionsfenster und passive Speed-/Dodge-Werte bei Beinteilen.
   - Kampfsperre für Navigation (`navigateTo`, `updateNavState`).
5. **Testing**:
   - Unit-Tests: `npm test` (Vitest).
   - E2E-Tests: `npm run test:e2e` (Playwright).
   - Test-Suite: `npm run test:all`.
