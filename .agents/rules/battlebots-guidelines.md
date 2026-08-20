# Entwicklungs-Richtlinien (`.agents/rules/battlebots-guidelines.md`)

- **Modulare ES-Module**: Alle Module liegen unter `js/` und nutzen native `import` / `export` Statements. `index.html` bindet `js/main.js` mit `type="module"` ein.
- **Relative Pfade**: Alle Pfade in `index.html` und Modulen müssen relativ (`./css/style.css`, `./js/...`) bleiben (GitHub Pages Kompatibilität).
- **Teiledefinition (`ALL_PARTS` in `js/data/parts.js`)**:
  - Jedes Item muss `id`, `name`, `type`, `slot`, `cost`, `rarity` besitzen.
  - Waffen müssen `stats.damage`, `stats.cooldown`, `stats.hp` definieren.
  - Beine definieren `stats.speed` (Cooldown-Reduktion) und `stats.dodge` (Ausweichchance).
  - Optionale `stats.energyCost` oder `special`-Effekte müssen in `battleEngine.js` unterstützt werden.
- **Testing**:
  - Logikänderungen müssen mit Unit-Tests (`tests/`) und ggf. E2E-Tests (`e2e/`) abgedeckt werden.
  - Vor jedem Commit muss `npm run test:all` grün durchlaufen.
- **Speicherstand**:
  - Änderungen am Schema von `player` abwärtskompatibel gestalten oder Versionierung in `SAVE_GAME_KEY` anpassen.
