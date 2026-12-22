# Herkunft der Grafikdaten

Alle Vorlagen stehen unter [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), dürfen also frei verändert und verbreitet werden. Umgerechnet werden sie mit den Skripten in `tools/horde/`, nicht von Hand ändern.

| Datei | Inhalt | Quelle |
| --- | --- | --- |
| `figuren.bin`, `figuren.webp`, `figuren-relief.webp` | Zehn Körper samt Kleidung, Haut und Skelett in zwei Feinheiten | [MakeHuman](http://www.makehumancommunity.org), aus dem npm-Paket `ara3d-data` 1.4.0 |
| `kulisse.bin`, `stoffe.webp`, `stoffe-relief.webp` | Requisiten, Fassadenteile und Oberflächen | [Poly Haven](https://polyhaven.com) |
| `himmel-*.webp`, `umgebung.bin` | Himmel und Umgebungslicht der drei Akte | [Poly Haven](https://polyhaven.com) |
| `explosion.webp`, `flamme.webp`, `rauch.webp` | Bildfolgen mit je 64 Bildern (Rot = Hitze, Grün = Deckung, Blau = Licht) | selbst simuliert (`wolke.py`, `feuer.py`) |

Die Bewegungen der Figuren sind selbst geschrieben (`horde/js/figures.js`).

**MakeHuman:** freigegeben von Data Collection AB, Joel Palmius und Jonas Hauquier. Kleidung und Frisuren aus Paketen der Gemeinschaft: Margaret Toigo, Elvaerwyn, culturalibre, RehmanPolanski, aethelraed, mindfront und wdg.

**Poly Haven, Oberflächen:** Asphalt 02, Concrete Floor Damaged 01, Rusty Metal 02, Green Metal Rust, Burned Ground 01 (Rob Tuytel), Concrete Wall 008 (Dario Barresi, Charlotte Baglioni), Damaged Plaster, Concrete Debris (Amal Kumar), Mixed Brick Wall (Dimitrios Savva), Corrugated Iron 02 (Jenelle van Heerden, Sergej Majboroda), Rough Linen (colormass, Rico Cilliers), Old Wood Floor (Guillaume Monsergent).

**Poly Haven, Modelle:** Covered Car, Old Tyre (MP), Street Lamp 02 (Josh Dean), Concrete Road Barrier 02 (Amal Kumar), Barrel_01 (Jorge Camacho), Old Military Crate (Jack Mavar), Bolt Action Rifle 7.62 (Mateusz Sadek), Trashbag (Benny Weimer), Portable Generator, Modular Urban Apartments Facade (James Ray Cock), Security Light (Maximilian Schuster), Ammo Box (DanKit).

**Poly Haven, Himmel:** The Sky Is On Fire (Greg Zaal, Rico Cilliers), Kloppenheim 07 (Greg Zaal, Jarod Guest), Belfast Sunset (Greg Zaal, Dimitrios Savva, Jarod Guest).
