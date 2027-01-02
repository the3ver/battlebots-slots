/**
 * Changelog data for Battlebots-Slots ("Was gibt's Neues")
 */
export const CHANGELOG_HISTORY = [
    {
        version: '1.8.0',
        title: "Fünf unverwechselbare Arenen",
        date: 'Januar 2027',
        badge: 'NEU',
        highlights: [
            {
                icon: '🏟️',
                title: "Eigene Kulisse für jede Arena",
                description: "Jede der fünf Arenen hat jetzt ihr eigenes Farbschema und eine passende 3D-Kulisse: Schrottplatz-Grube mit Kran und staubigem Rostlicht, Funken-Schmiede mit Glut und Funken, Hochspannungs-Kuppel mit Tesla-Spulen und Blitzen, Blutmond-Zitadelle mit rotem Mond und Türmen sowie das Apex-Kolosseum mit Stadionrängen und Flutlicht."
            },
            {
                icon: '🎨',
                title: "Passende Farben in Leiter und Kampf",
                description: "Auch die Karten in der Arenen-Leiter sowie Rahmen, Kopfzeile und Hintergrund im Kampf passen sich der jeweiligen Arena an. Im Online-Kampf bleibt das neutrale Design erhalten."
            },
            {
                icon: '👁️',
                title: "Klare Lesbarkeit & sanfte Effekte",
                description: "Dein Bot bleibt grün, der Gegner rot und Treffer-Effekte stehen immer im Vordergrund. Bei aktivierter Option für reduzierte Bewegung bleiben Hintergrund-Effekte ruhig."
            }
        ]
    },
    {
        version: '1.7.1',
        title: "Leichterer Einstieg",
        date: 'Januar 2027',
        badge: 'NEU',
        highlights: [
            {
                icon: '🔩',
                title: "Basis-Rumpf fest eingebaut",
                description: "Ohne gekauften Rumpf kämpft dein Bot jetzt mit dem Basis-Rumpf: nur 60 HP, und ist er zerstört, ist der Kampf verloren. Bisher konnte ein Bot ohne Rumpf so gar nicht verlieren. Ein kaputter Rumpf sperrt den Kampf nicht mehr, der Basis-Rumpf springt ein."
            },
            {
                icon: '🤖',
                title: "Schrott-Bots in Arena 1",
                description: "Die normalen Gegner der ersten Arena sind jetzt so ungeübt wie du: Sie zielen nicht, weichen nicht aus und starten leicht angeschlagen mit Teilen, die zu deinem Bot passen. Bis zum ersten Boss brauchst du 5 statt 3 Siege."
            },
            {
                icon: '📶',
                title: "Online nur mit gleichem Stand",
                description: "Online verbinden sich nur Spieler mit derselben Regelversion. Lade die Seite neu, falls die Verbindung abgelehnt wird."
            }
        ]
    },
    {
        version: '1.7.0',
        title: "Online-Kampf gegen Freunde",
        date: 'Januar 2027',
        badge: 'NEU',
        highlights: [
            {
                icon: '⚔️',
                title: "Bot gegen Bot",
                description: "Vorschau unter der Spieladresse mit ?online=1: Raum erstellen, Code weitergeben, beide drücken „Bereit“ und ihr kämpft in der Arena mit euren eigenen Bots. Danach Revanche oder Verlassen."
            },
            {
                icon: '🛡️',
                title: "Kein Risiko",
                description: "Beide Bots treten voll repariert an. Es gibt keinen bleibenden Schaden, keine Credits und keinen Fortschritt, dein Spielstand bleibt wie er ist."
            },
            {
                icon: '📶',
                title: "Verbindung weg?",
                description: "Kommt der Gegner innerhalb von 15 Sekunden zurück, geht der Kampf an derselben Stelle weiter. Liegt ein Handy gesperrt oder die App im Hintergrund, pausiert der Kampf für beide, höchstens eine Minute am Stück. Sonst endet er ohne Wertung."
            },
            {
                icon: '🔄',
                title: "Nur mit gleichem Stand",
                description: "Online verbinden sich nur noch Spieler mit 1.7.0 oder neuer untereinander. Lade die Seite neu, falls die Verbindung abgelehnt wird."
            }
        ]
    },
    {
        version: '1.6.0',
        title: "Faire Preise & Blick auf den Gegner",
        date: 'Januar 2027',
        badge: 'NEU',
        highlights: [
            {
                icon: '⏱️',
                title: "Wann schießt der Gegner?",
                description: "In der Arena steht jetzt an jeder Waffe des Gegners, ob sie noch lädt (mit Restzeit), bereit ist oder ihr die Energie fehlt."
            },
            {
                icon: '💰',
                title: "Preise passen zur Stärke",
                description: "Teurer: Vibro-Klinge (800), Vampirzähne (800), Klinge des Kriegsherrn (700), Phasen-Teleporter (800), Singularitäts-Reaktor (750), Vampirumhang (450). Billiger: Dyson-Fragment (250), Skorpionstachel (18), Rostiger Bohrer (10), Schrottplatten (8)."
            },
            {
                icon: '⚛️',
                title: "Stärkere Partikel-Kanone",
                description: "Sie trifft jetzt mit 65 statt 50 Schaden. Gegen Boss 4 bist du damit nicht mehr chancenlos."
            },
            {
                icon: '🧾',
                title: "Deine alten Teile",
                description: "Beim Verkaufen und Reparieren zählt der niedrigere Preis: der, den du bezahlt hast, oder der heutige. Für die Bot-Stärke und den Gegner zählt der heutige. Ihre Kampfwerte sind überall die heutigen, HP und Schäden bleiben."
            },
            {
                icon: '📡',
                title: "Online nur mit gleichem Stand",
                description: "Online verbinden sich nur noch Spieler mit 1.6.0 oder neuer untereinander, damit beide denselben Bot mit denselben Werten sehen. Lade die Seite neu, falls die Verbindung abgelehnt wird."
            },
            {
                icon: '🔋',
                title: "Energie des Gegners lesbar",
                description: "Am Telefon schneidet ein langer Gegnername die Energiezahl nicht mehr ab."
            }
        ]
    },
    {
        version: '1.5.0',
        title: "Die Arena hat Ton",
        date: 'Januar 2027',
        badge: 'NEU',
        highlights: [
            {
                icon: '🔊',
                title: "Kämpfe zum Hören",
                description: "Jede Waffenart klingt anders. Du hörst Treffer, Fehlschläge, zerstörte Teile, den Countdown, Sieg, Niederlage und Unentschieden, und auch deinen Einkauf."
            },
            {
                icon: '🔇',
                title: "Jederzeit abschaltbar",
                description: "Der Lautsprecher-Knopf oben schaltet den Ton aus, auch mitten im Kampf. Das Spiel merkt sich deine Wahl."
            }
        ]
    },
    {
        version: '1.4.3',
        title: "Leichter antippen in der Arena",
        date: 'Dezember 2026',
        badge: 'NEU',
        highlights: [
            {
                icon: '🎯',
                title: "Gegnerteile treffen",
                description: "Ein Fingertipp knapp neben einem Teil des Gegners wählt es jetzt als Ziel. Vorher musstest du die schmalen Teile genau treffen."
            },
            {
                icon: '📐',
                title: "Ruhiger Arena-Start",
                description: "Die Arena springt am Telefon nach dem Countdown nicht mehr nach oben."
            }
        ]
    },
    {
        version: '1.4.2',
        title: "Klarer Text bei der Notfall-Hilfe",
        date: 'Dezember 2026',
        badge: 'FIX',
        highlights: [
            {
                icon: '🛠️',
                title: "Notfall-Hilfe nennt den richtigen Grund",
                description: "Ist nur das aktuelle Marktangebot zu teuer, sagt der Hinweis das jetzt so, statt zu behaupten, dein Geld reiche für gar keine Waffe."
            }
        ]
    },
    {
        version: '1.4.0',
        title: "Arenen-Leiter & fünf Bosse",
        date: 'Dezember 2026',
        badge: 'UPDATE',
        highlights: [
            {
                icon: '🏟️',
                title: "Fünf Arenen mit klarem Ziel",
                description: "Kämpfe dich von der Schrottplatz-Grube bis ins Apex-Kolosseum hoch. Vor jedem Gefecht siehst du die Arenen-Leiter, deinen Fortschritt, empfohlene gegen eigene Bot-Stärke und deinen nächsten Boss."
            },
            {
                icon: '💀',
                title: "Fünf einzigartige Bosse & Belohnungen",
                description: "Nach 3 Siegen in einer Arena forderst du ihren Boss heraus — jeder mit fester Ausrüstung, eigener Taktik und sichtbarer Schwäche (z. B. schwerer Rumpf, Klingen-Tempo, Reaktor-Abhängigkeit, Vampir-Wiederbelebung). Der erste Sieg schaltet die nächste Arena frei und schenkt Bonus-Credits plus ein Bauteil."
            },
            {
                icon: '🛒',
                title: "Frische Ware im Schwarzmarkt",
                description: "Nach jedem Kampf bietet der Schwarzmarkt neue Teile an, auch nach Niederlage oder Notausstieg."
            },
            {
                icon: '🛠️',
                title: "Keine Sackgasse & Abschlussbild",
                description: "Niederlagen nehmen keinen Fortschritt. Der Schwarzmarkt führt immer eine Waffe, die du bezahlen kannst, solange dein Geld für die billigste reicht. Kommst du trotzdem an keine Waffe, leiht dir die kostenlose Notfall-Hilfe eine unverkäufliche. Nach dem fünften Boss wartet ein Abschlussbild — danach kannst du frei weiterspielen."
            }
        ]
    },
    {
        version: '1.3.10',
        title: "3D-Vorschau erholt sich",
        date: 'Dezember 2026',
        badge: 'FIX',
        highlights: [
            {
                icon: '🔧',
                title: "3D-Vorschau kommt zurück",
                description: "Konnte dein Browser die 3D-Ansicht einmal nicht starten, blieben die Teile bisher bis zum Neuladen flache Symbole. Jetzt versucht es das Spiel beim nächsten Wechsel zwischen Markt und Werkstatt erneut."
            }
        ]
    },
    {
        version: '1.3.9',
        title: "Automatisches Speichern & Eigene Dialoge",
        date: 'Dezember 2026',
        badge: 'UPDATE',
        highlights: [
            {
                icon: '💾',
                title: "Automatisches Speichern",
                description: "Jeder Kauf, Verkauf, Umbau, jede Reparatur und jedes Kampfende werden jetzt automatisch gesichert. Beim Start lädt dein Spielstand direkt ohne Rückfrage — für einen Neustart gibt es den Knopf „Neues Spiel“ in der Kopfzeile."
            },
            {
                icon: '💬',
                title: "Eigene Dialoge & Einblendungen",
                description: "Alle Rückfragen und Hinweise erscheinen jetzt im Design des Spiels statt als Browser-Fenster — mit großen Touch-Flächen, Tastatursteuerung (Tab, Enter, Escape) und automatisch verschwindenden Einblendungen."
            },
            {
                icon: '🛡️',
                title: "Sicherer Umgang mit Fehlern",
                description: "Ein beschädigter Spielstand wird erst nach deiner Bestätigung gelöscht. Ist der Browser-Speicher voll oder gesperrt, meldet das Spiel das einmal verständlich und lässt dich weiterspielen."
            }
        ]
    },
    {
        version: '1.3.8',
        title: "Taktische Kampfentscheidungen",
        date: 'Dezember 2026',
        badge: 'UPDATE',
        highlights: [
            {
                icon: '🎯',
                title: "Gezielt angreifen & Rumpf-K.o.",
                description: "Tippe ein gegnerisches Teil in der 3D-Szene oder HP-Liste an, um es gezielt anzugreifen (nochmal tippen hebt das Ziel auf). Ein zerstörter Rumpf beendet den Kampf jetzt zusätzlich zur Entwaffnung."
            },
            {
                icon: '⚔️',
                title: "Waffenstärken & schlauere Gegner",
                description: "Jede Waffenart verursacht gegen bestimmte Teile mehr Schaden (in Markt, Werkstatt und Arena sichtbar). Gegner wählen jetzt selbst Ziele und weichen drohenden Angriffen per Dash aus."
            },
            {
                icon: '🛡️',
                title: "Längere Kämpfe",
                description: "Alle Bauteile halten jetzt deutlich länger aus, damit Taktik und Zielwahl voll zur Geltung kommen. Hinweis: Teile aus alten Spielständen behalten ihre alten HP — für die neue Balance wird ein neues Spiel empfohlen."
            }
        ]
    },
    {
        version: '1.3.7',
        title: "Ruhigere 3D-Vorschau",
        date: 'Dezember 2026',
        badge: 'FIX',
        highlights: [
            {
                icon: '✨',
                title: "Stabile 3D-Karten auf Handys",
                description: "Alle sichtbaren 3D-Bauteile in Markt und Werkstatt werden jetzt gebündelt in einem Durchgang gezeichnet, überlappende Flächen wurden bereinigt und der Hologramm-Effekt beruhigt. Die 3D-Vorschau sollte damit auch auf mobilen Geräten nicht mehr flackern."
            }
        ]
    },
    {
        version: '1.3.6',
        title: "3D-Kampfarena & Steuerung",
        date: 'Dezember 2026',
        badge: 'UPDATE',
        highlights: [
            {
                icon: '🤖',
                title: "Beide Bots in 3D auf der Arena",
                description: "Eigener Bot und Gegner stehen sich aus ihren ausgerüsteten Teilen zusammengesetzt gegenüber. Angriffe, Treffer, Ausweichen, Dash, zerstörte Teile und K.o. sind direkt in der Szene sichtbar (ohne WebGL greift eine 2D-Ansicht)."
            },
            {
                icon: '🎮',
                title: "Neue Kampfsteuerung",
                description: "Große Knöpfe für Waffen und Dash zeigen Abklingzeit, Energiekosten und Sperrgrund (lädt, zu wenig Energie, zerstört). Aufgeben verlangt jetzt einen zweiten Tipp ohne Dialog, während der Kampf weiterläuft."
            }
        ]
    },
    {
        version: '1.3.5',
        title: "3D-Bauteile in Markt & Werkstatt",
        date: 'Dezember 2026',
        badge: 'UPDATE',
        highlights: [
            {
                icon: '🧊',
                title: "Drehende 3D-Modelle",
                description: "Alle Bauteile drehen sich als 3D-Modelle: im Markt und Kaufdialog als Hologramm, nach dem Kauf im Inventar und in den Bot-Slots fest."
            }
        ]
    },
    {
        version: '1.3.4',
        title: "Neuer Kampf-Unterbau",
        date: 'Dezember 2026',
        badge: 'ENGINE',
        highlights: [
            {
                icon: '⚙️',
                title: "Gleiche Regeln, neuer Unterbau",
                description: "Der Kampf läuft jetzt als reine, deterministische Simulation ohne Browser-Abhängigkeiten — bereit für Balancing und Online-Kämpfe."
            },
            {
                icon: '⏸️',
                title: "Faire Pausen & Gleichstand",
                description: "Bei verdecktem Browser-Tab pausiert der Kampf statt unbegrenzt vorzulaufen, und werden beide Bots im selben Tick zerstört, endet der Kampf als Unentschieden."
            }
        ]
    },
    {
        version: '1.3.3',
        title: "Saubere Arena & Teile-Effekte",
        date: 'Dezember 2026',
        badge: 'FIX',
        highlights: [
            {
                icon: '🛡️',
                title: "Exakt 5 Slot-Karten je Bot",
                description: "Interne Kampf-Flags und Set-Boni erscheinen in der Arena nicht mehr als falsche Slot-Karten."
            },
            {
                icon: '⚡',
                title: "Alle Teile-Effekte im Kampf aktiv",
                description: "Energieraub, Chrono-Antrieb, Overdrive-Startenergie, Energie-Regeneration aller intakten Teile, fairer Gegner-Startversatz und korrektes Energie-Limit bei zerstörtem Kern."
            }
        ]
    },
    {
        version: '1.3.2',
        title: "Aufgeräumte Werkstatt",
        date: 'Dezember 2026',
        badge: 'FIX',
        highlights: [
            {
                icon: '🔧',
                title: "Slots überdecken sich nicht mehr",
                description: "Alle fünf Slots deines Roboters bleiben sichtbar und bedienbar, auch mit beschädigten Set-Teilen."
            }
        ]
    },
    {
        version: '1.3.1',
        title: "Wartungs- & Tooling-Update",
        date: 'September 2026',
        badge: 'UPDATE',
        highlights: [
            {
                icon: '⚡',
                title: "Test-Framework & Runner Aktualisierung",
                description: "Aktualisierung von Vitest auf v5.0.0 und Playwright auf v1.63.0 für optimierte und stabilere Testabläufe."
            }
        ]
    },
    {
        version: '1.3.0',
        title: "Interaktiver 'Was gibt's Neues' Screen & Archiv",
        date: 'Februar 2026',
        badge: 'UPDATE',
        highlights: [
            {
                icon: '📋',
                title: "Versions-News & Changelog",
                description: "Automatische Information über neue Updates beim Start und direkter Abruf über den Versions-Chip im Header."
            },
            {
                icon: '📜',
                title: "Patchnotes-Archiv",
                description: "Einklappbare Historie aller vergangenen Spielversionen und Neuerungen im 'Was gibt's Neues'-Modal."
            }
        ]
    },
    {
        version: '1.2.0',
        title: 'Set-Boni System & Kampf-Evolution',
        date: 'Februar 2026',
        highlights: [
            {
                icon: '🩸',
                title: 'Vollständige Set-Boni ("Waffen des Blutsaugers")',
                description: 'Rüste mehrere Set-Teile aus für mächtige passive Stufen: +10% Lebensraub (Durst), +20% Angriffsgeschwindigkeit bei geschwächten Gegnern (Jagd) und 30% Rumpf-Wiederbelebung bei fatalem Schaden (Unsterblichkeit).'
            },
            {
                icon: '⚔️',
                title: 'Arena Live-Badges & Farbige Popups',
                description: 'Aktive Set-Boni werden jetzt direkt im Arena-Gefecht mit animierten Badges angezeigt. Schadens-, Heilungs- (+X 🩸) und Wiederbelebungs-Popups besitzen neue dynamische Cyberpunk-Animationen.'
            }
        ]
    },

    {
        version: '1.1.0',
        title: 'Arena-Countdown, Dash & Werkstatt-Quick-Actions',
        date: 'Februar 2026',
        highlights: [
            {
                icon: '⚡',
                title: 'Schnellaktionen in der Werkstatt',
                description: '"Alles ausrüsten" rüstet automatisch die besten Module aus dem Inventar aus; "Alles ablegen" räumt alle Slots mit einem Klick frei.'
            },
            {
                icon: '💨',
                title: 'Aktiver Ausweich-Dash',
                description: 'Mit installierten Beinen kann per Knopfdruck ein 1.2s unverwundbares Ausweichmanöver im Gefecht ausgeführt werden.'
            },
            {
                icon: '⏱️',
                title: 'Arena-Einzählphase & Faires Matchmaking',
                description: '3-Sekunden Einzähl-Overlay mit Cyberpunk-Animation und faires dynamisches Budget-Matchmaking.'
            }
        ]
    },
    {
        version: '1.0.0',
        title: 'Initialer Release: Modularer Tactical Mech Battler',
        date: 'Januar 2026',
        highlights: [
            {
                icon: '🤖',
                title: '5-Slot Mech-Silhouette',
                description: 'Rumpf, Linker Arm, Rechter Arm, Beine und Energie-Kern mit individuellem Teilschaden und Haltbarkeit.'
            },
            {
                icon: '🛒',
                title: 'Ausrüstungsmarkt & Schwarzmarkt',
                description: 'Wechselndes Angebot mit Seltenheitsstufen von Gewöhnlich bis Legendär.'
            }
        ]
    }
];
