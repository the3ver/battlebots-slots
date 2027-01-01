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
5. **Online-Kampf (`js/net/`, `js/ui/onlineBattle.js`)**:
   - Lockstep: Beide rechnen dieselbe Simulation, übertragen werden nur Eingaben je Tick (`lockstep.js`). Ablauf, Pause, Abbruch, Revanche in `onlineMatch.js`.
   - Arena-Bedienung teilt sich der Online-Kampf mit dem normalen Kampf (`js/ui/arenaCombat.js`).
   - Ändern sich Katalog oder Kampfregeln: `PROTOCOL_VERSION` erhöhen (`tests/protocolCatalog.test.js` wird sonst rot).
6. **Testing**:
   - Unit-Tests: `npm test` (Vitest).
   - E2E-Tests: `npm run test:e2e` (Playwright).
   - Test-Suite: `npm run test:all`.
   - `npm run test:e2e` startet je Lauf einen eigenen Server (`scripts/static-server.mjs`) aus dem eigenen Checkout auf freiem Port.

---

## Versionssprung

Genau diese Stellen ändern:
1. `js/config/version.js` (`CURRENT_VERSION`, einzige Quelle im Spielcode)
2. `package.json` und `package-lock.json` (`npm version <x.y.z> --no-git-tag-version`)
3. neuer oberster Eintrag in `js/data/changelog.js`

`index.html`, README und Tests tragen keine aktuelle Version. `tests/version.test.js` prüft beides.

---

## Nutzer-Weg

Eine Funktion so prüfen, wie ein Nutzer sie bedient (headless, kein Build nötig, statisches ES-Modul-Spiel):
1. `npm ci && npx playwright install chromium` (einmalig; lädt das Chromium zur Playwright-Version, sonst No-op). Meldet Chromium fehlende Bibliotheken (`libnspr4.so`), einmal `sudo npx playwright install-deps chromium`.
2. `npm run proof -- / --click '#confirm-whats-new-btn' --click '#nav-workshop' --name werkstatt`
   startet einen eigenen Server, öffnet das Spiel in Chromium, klickt die Selektoren der Reihe nach und speichert `proof/werkstatt.png` (Ganzseiten-Screenshot, `proof/` ist ignoriert). Die Konsole zeigt Klicks, Dialoge, JS-Fehler und den Pfad.
3. Selektoren: Navigation `#nav-market`, `#nav-workshop`, `#nav-arena`; beim ersten Besuch überdeckt das Changelog-Modal das Spiel (`#confirm-whats-new-btn` schließt es). Längere Abläufe (Kaufen, Ausrüsten, Kampf) zeigen `e2e/*.spec.js`; dort als Muster abschreiben und mit `page.screenshot({ path: 'proof/<name>.png' })` enden.
4. Screenshot ansehen (Read-Tool) und Pfad plus Bildbeschreibung in den PR-Abschnitt "Evidence".

---

## Veröffentlichung

GitHub Pages liefert vom Branch `live` aus. Ein Merge nach `main` ist nicht live.
Veröffentlicht wird per PR `main` -> `live`: immer One-Way-Door, Merge nur mit Franks Freigabe.
