# allidle

Spiele im Browser. Reines HTML, CSS und JavaScript, ohne Server und ohne Build-Schritt.

- **Fabrik** (`/`): von der Werkbank zur Nanofabrik.
- **Volle Kraft** (`/zug/`): einen Zug zusammenstellen und zufriedene Fahrgäste ans Ziel bringen.
- **Letztes Licht** (`/licht/`): Tower Defense als Roguelike in 3D, das letzte Leuchtfeuer gegen die Schatten verteidigen.
- **Sperrzone** (`/horde/`): Militär gegen Zombies in 3D, eine Festung ausbauen und fünfzehn Wellen aufhalten.

Jedes Spiel hat seinen eigenen Spielstand.

## Lokal starten

```sh
npm start        # http://localhost:8000, dazu /zug/, /licht/ und /horde/, braucht Python 3
npm test         # Tests der Spiellogik, braucht Node 22 oder neuer
npm run balance  # simuliert einen Spieler und zeigt, wann er was erreicht
npm run balance -- 3 10 60 manufaktur 10  # aktiv, mit Ausrichtung, ab 10 Patenten
npm run balance:zug  # dasselbe für das Zugspiel
npm run balance:licht -- 60 1  # ein Bot spielt je 60 Nächte der Stufe 1 ohne, mit halbem und mit vollem Schrein
npm run balance:horde -- 40 1  # dasselbe für Sperrzone, mit STAND=0, 1 oder 2 davor nur ein Ausbau des Hauptquartiers
npm run balance -- 2 12 15  # 2 Klicks/s, 12 Stunden, je Stunde 15 Minuten mit Großaufträgen
```

`index.html` direkt per Doppelklick zu öffnen funktioniert nicht, weil Browser JavaScript-Module nur über HTTP laden. Es gibt keine Abhängigkeiten zu installieren, Three.js liegt für beide 3D-Spiele fertig in `licht/vendor/`.

## Veröffentlichen mit GitHub Pages

Einmalig auf GitHub: **Settings → Pages → Build and deployment**, dort „Deploy from a branch“ und den Branch `main` mit Ordner `/ (root)` wählen. Danach ist jeder Push auf `main` nach ein bis zwei Minuten unter <https://grimmi.github.io/allidle/> online.

Vor jeder Veröffentlichung `VERSION` des geänderten Spiels hochzählen (`js/data.js`, `zug/js/data.js`, `licht/js/data.js` oder `horde/js/data.js`). Die Spiele zeigen sie unter „Firma“, „Mehr“ und im Startmenü an, so ist erkennbar, ob ein Gerät schon den neuen Stand hat.

## Auf dem Handy

Die Oberfläche ist zuerst für Handys gebaut, ab 960 px Breite stehen alle Bereiche nebeneinander. Über „Zum Startbildschirm hinzufügen“ im Browser startet das Spiel im Vollbild wie eine App. Auf dem iPhone hat diese App einen eigenen Spielstand, getrennt von Safari: am besten gleich zu Beginn hinzufügen oder den Stand per Export übertragen.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `js/data.js` | Maschinen, Verbesserungen, Großaufträge, Erfolge, Patent-Laden, Ausrichtungen und alle Balancing-Werte |
| `js/game.js` | Spiellogik ohne Oberfläche |
| `js/main.js` | Oberfläche, Speichern, Spielablauf |
| `js/format.js` | Zahlen- und Zeitformat |

Das Zugspiel ist unter `zug/js/` genauso aufgeteilt, dazu kommt `scene.js` mit der Pixelgrafik. Zahlenformat und Schrift teilen sich beide.

„Letztes Licht“ unter `licht/js/`:

| Datei | Inhalt |
| --- | --- |
| `data.js` | Türme, Schatten, Karten, Schrein und alle Balancing-Werte |
| `map.js` | erzeugt die Inseln, gleicher Startwert ergibt gleiche Insel |
| `game.js` | Spiellogik in festen Zeitschritten, ohne Oberfläche |
| `models.js`, `effects.js`, `scene.js` | 3D-Modelle, Leuchteffekte, Bild und Kamera |
| `main.js` | Bedienung, Speichern, Spielablauf |

Gespeichert wird zwischen den Wellen. Die Grafik schaltet auf schwachen Geräten von selbst herunter, in der Pause lässt sie sich fest einstellen.

„Sperrzone“ unter `horde/js/` ist genauso aufgeteilt, nur ohne `map.js`. Die Spiellogik kennt bloß den Abstand zur Festung und die Lage quer zur Straße. Wie das aussieht, entscheidet `scene.js`: hochkant eine Bastion, auf die die Horde von oben zuläuft, im Querformat ein Turm in Seitenansicht. Figuren, Requisiten und Oberflächen stammen aus freien Vorlagen (CC0, Nachweis in `horde/assets/LIESMICH.md`); `assets.js` lädt sie, `material.js` enthält die Oberflächen, `figures.js` die Bewegungen und `effects.js` Feuer, Rauch und Bildstimmung. Die Skripte zum Umrechnen liegen in `tools/horde/`.

Die Spielstände liegen im `localStorage` des Browsers. In Fabrik und Zugspiel lassen sie sich als Text exportieren und importieren. Die IDs in `data.js` stehen in Spielständen, also nachträglich nicht umbenennen.

Schriften: Barlow Semi Condensed, Grenze Gotisch und Saira Stencil One, alle SIL Open Font License (`fonts/LICENSE-*.txt`). 3D: Three.js, MIT (`licht/vendor/LICENSE-three.txt`, `horde/vendor/LICENSE-three.txt`).
