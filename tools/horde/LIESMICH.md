# Grafikdaten für Sperrzone erzeugen

Nur nötig, wenn sich Figuren, Requisiten oder Bildfolgen ändern sollen. Das Spiel selbst braucht keinen Bauschritt. Vorausgesetzt werden Python mit numpy, scipy und pillow sowie Node mit `sharp`, `meshoptimizer` und `three` 0.188.0.

```sh
T=tools/horde; A=horde/assets; N=/voller/pfad/node_modules
# Vorlagen: npm-Paket ara3d-data nach roh/ara3d-data entpacken, Poly Haven in roh/ph laden (Namen in kulisse.py und himmel.py)
(cd roh/ph && python -I ../../$T/laden.py t:asphalt_02:1k m:covered_car:1k h:the_sky_is_on_fire:2k …)
python $T/figuren.py roh/ara3d-data/package/assets fig && node $T/figuren-packen.mjs fig $A $N
python $T/wolke.py fx/explosion.png explosion && python $T/wolke.py fx/rauch.png rauch && python $T/feuer.py fx/flamme.png flamme
python $T/himmel.py roh/ph kul && python $T/kulisse.py roh/ph kul && node $T/kulisse-packen.mjs kul fx $A $N
```
