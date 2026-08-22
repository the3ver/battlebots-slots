# Ideen & Roadmap für Battlebots mit Slots (`battlebots-slots`)

Dieses Dokument sammelt Spielmechanik-Konzepte, Erweiterungen und die geplante Entwicklungs-Roadmap für **Battlebots mit Slots**.

---

## 🛠️ Geplante Kern-Features

### 1. "Generationen" von Waffen (Upgrade & Crafting-System)
Mit den richtigen Teilen und Credits können Waffen in der Werkstatt veredelt werden:
- **Upgrade-Prinzip**:
  - Zutaten werden beim Veredeln dauerhaft verbraucht.
  - *Beispiel*: Um den **Rostigen Bohrer** auf **Level 2** zu bringen, benötigt man:
    1. Den *Rostigen Bohrer* selbst
    2. Einen *Plasmaschneider* (Werkzeug)
    3. 500 Credits
  - *Ergebnis*: **Rostiger Bohrer \***
  - *Neue Werte*: `damage: 15`, `cooldown: 1500ms`, `hp: 40` (vorher `damage: 8`, `cooldown: 2000ms`, `hp: 30`).
- **Anpassbare Spezialisierung**:
  - Zu einem späteren Zeitpunkt kann der Spieler bei Upgrades selbst entscheiden, welcher Wert primär skaliert wird (z. B. Angriffsgeschwindigkeit vs. Roher Schaden vs. Haltbarkeit).

### 2. Bio-Generatoren & Energie-Innovationen
- **BIO-Energie**:
  - Teile und Organo-Module, die sich im Kampf durch biologische Aktivität selbst regenerieren oder passiv Extra-Energie erzeugen.
- **Modulare Ausrüstung mit Sub-Slots**:
  - Rumpf- und Waffenkomponenten mit internen Mini-Slots, in die zusätzliche Mikrokristalle / Energiezellen eingesetzt werden können.

### 3. Set-Boni Vertiefung (✅ Umgesetzt)
- Vollständige Implementierung der Fähigkeiten für Sets wie **"Waffen des Blutsaugers"**:
  - [x] **(2) Durst**: +10% Lebensraub auf alle Angriffe (heilt Rumpf, stapelt mit Waffen-Lebensraub)
  - [x] **(3) Jagd**: +20% Angriffsgeschwindigkeit bei geschwächten Gegnern (< 50% HP)
  - [x] **(4) Unsterblichkeit**: Einmalige sofortige Rumpf-Wiederbelebung auf 30% HP bei tödlichem Rumpfschaden


---

## 🗺️ Meilensteine & Entwicklungs-Roadmap

- [x] **Meilenstein 1: Extraktion & GitHub Pages Readiness**
  - Eigenständiges Projektverzeichnis mit direkt lauffähigem `index.html`.
  - Bereinigung und Entflechtung von HTML, CSS (`style.css`) und JavaScript (`battlebots.js`).
- [ ] **Meilenstein 2: Modularisierung des JavaScript-Codes**
  - Aufteilung in ES-Module (`items.js`, `combat.js`, `storage.js`, `ui.js`).
- [ ] **Meilenstein 3: Werkstatt-Crafting & Waffen-Generationen**
  - Implementierung des Upgrade-Tabs in der Werkstatt.
  - Rezept-Parser und visuelle Upgrade-Vorschau.
- [ ] **Meilenstein 4: Audio & Soundeffekte**
  - Integration von Tone.js für Treffer-, Klingen-, Laser- und Zerstörungs-Sounds.
- [ ] **Meilenstein 5: Kampagnen-Modus & Bosse**
  - Fortschreitende Arenen (Schrottplatz, Neon-City, Cyber-Kolosseum) mit einzigartigen Boss-Bots.
