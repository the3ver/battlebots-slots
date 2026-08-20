# Entwicklungs-Richtlinien (`.agents/rules/battlebots-guidelines.md`)

- **Eigenständigkeit**: Alle Pfade in `index.html` müssen relativ (`./css/style.css`, `./js/battlebots.js`) bleiben.
- **Teiledefinition (`ALL_PARTS`)**:
  - Jedes Item muss `id`, `name`, `type`, `slot`, `cost`, `rarity` besitzen.
  - Waffen müssen `stats.damage`, `stats.cooldown`, `stats.hp` definieren.
  - Optionale `stats.energyCost` oder `special`-Effekte müssen im Kampf-Loop (`handleAttack`, `gameLoop`) unterstützt werden.
- **Speicherstand**:
  - Änderungen am Schema von `player` abwärtskompatibel gestalten oder Versionierung in `SAVE_GAME_KEY` anpassen.
