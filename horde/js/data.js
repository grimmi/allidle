// Alle Inhalte und Balancing-Werte von „Sperrzone“.

// Bei jeder Veröffentlichung hochzählen, wird im Startmenü angezeigt.
export const VERSION = { number: 1, date: '22.12.2026' };

// Das Feld von der Seite: x ist der Abstand zur Festung, y die Tiefe der Straße von -HALF_DEPTH bis +HALF_DEPTH.
export const SPAWN_X = 12.5;
export const HALF_DEPTH = 2.5;
export const FLOORS = 5; // Stellungen der Festung, je eine Waffe
export const MAX_ALIVE = 240;

export const TOTAL_WAVES = 15;
export const WAVES_PER_ACT = 5;
export const ACTS = [
  { id: 'abend', name: 'Abenddämmerung' },
  { id: 'nacht', name: 'Gewitternacht' },
  { id: 'blut', name: 'Blutmond' },
];

export const START_MATERIAL = 110;
export const MAX_LEVEL = 3;
export const SELL_SHARE = 0.7;
export const REPAIR_SHARE = 0.4; // so viel der fehlenden Panzerung wird nach jeder Welle repariert

// damage je Stufe, cooldown in Sekunden, spread: Anteil der Schüsse, die danebengehen
export const WEAPONS = [
  { id: 'gewehr', name: 'Schützentrupp', text: 'Gezielte Schüsse auf die Vordersten.', cost: 60, upgrade: [60, 130], range: 8, damage: [9, 17, 31], cooldown: 0.34, start: true },
  { id: 'mg', name: 'MG-Nest', text: 'Dauerfeuer, das auch den Hintermann trifft.', cost: 90, upgrade: [85, 180], range: 7, damage: [5.5, 10, 18], cooldown: 0.1, spread: 0.25, pierce: 1, start: true },
  { id: 'flammen', name: 'Flammenwerfer', text: 'Verbrennt ganze Gruppen direkt vor der Festung, auch durch Rüstung.', cost: 85, upgrade: [80, 170], range: 3, damage: [17, 31, 56], cooldown: 0.2 },
  { id: 'moerser', name: 'Mörser', text: 'Schlägt weit draußen in dichte Gruppen ein.', cost: 110, upgrade: [100, 210], range: 12, near: 3, damage: [40, 74, 132], cooldown: 2.3, splash: 1.2 },
  { id: 'scharf', name: 'Scharfschütze', text: 'Schaltet die Stärksten zuerst aus, auch durch Rüstung.', cost: 100, upgrade: [95, 200], range: 12.5, damage: [95, 175, 315], cooldown: 1.5, pierce: 1 },
  { id: 'rakete', name: 'Raketenwerfer', text: 'Reißt große Löcher in die Horde.', cost: 140, upgrade: [130, 270], range: 10.5, near: 1.5, damage: [78, 144, 260], cooldown: 3, splash: 1.5 },
];

// Teile der Festung selbst. value[n]: Wirkung auf Stufe n, Stufe 0 ist der Anfang
export const BASE = [
  { id: 'mauer', name: 'Panzerung', text: 'Die Festung hält länger stand.', costs: [50, 95, 160, 250, 370], value: [100, 170, 270, 410, 600, 850], unit: 'Panzerung' },
  { id: 'draht', name: 'Stacheldraht', text: 'Bremst alle Zombies kurz vor der Festung.', costs: [55, 105, 180], value: [0, 0.3, 0.42, 0.54], unit: 'langsamer' },
  { id: 'minen', name: 'Minenfeld', text: 'Vor jeder Welle werden neue Minen gelegt.', costs: [65, 120, 200], value: [0, 5, 9, 14], unit: 'Minen je Welle' },
  { id: 'werkstatt', name: 'Werkstatt', text: 'Repariert auch mitten im Kampf.', costs: [60, 115, 190], value: [0, 1.2, 2.6, 5], unit: 'Panzerung je Sekunde' },
  { id: 'licht', name: 'Scheinwerfer', text: 'Wer die Zombies sieht, trifft besser.', costs: [60, 115, 200], value: [0, 0.12, 0.24, 0.38], unit: 'mehr Schaden' },
];
export const WIRE_WIDTH = 2;
export const MINE_DAMAGE = 85;
export const MINE_SPLASH = 1.1;

// Spezialangriffe: das Einzige, was der Spieler im Kampf selbst auslöst. aim: braucht einen Zielpunkt
export const SPECIALS = [
  { id: 'luftschlag', name: 'Luftschlag', text: 'Fünf Bomben auf die gewählte Stelle.', cooldown: 40, aim: true, start: true, damage: 120, splash: 1.5, bombs: 5, delay: 1.3 },
  { id: 'napalm', name: 'Napalm', text: 'Setzt einen Streifen der Straße sieben Sekunden in Brand.', cooldown: 50, aim: true, damage: 42, width: 1.9, seconds: 7, delay: 1.1 },
  { id: 'heli', name: 'Hubschrauber', text: 'Ein Kampfhubschrauber feuert acht Sekunden in die Horde.', cooldown: 60, damage: 26, seconds: 8, cooldownShot: 0.09 },
];

// value: Anteil am Wellenbudget, size: Körperradius, reach: greift aus der Ferne an, harm: Schaden an der Festung je Schlag
export const ZOMBIES = [
  { id: 'schlurfer', name: 'Schlurfer', plural: 'Schlurfer', hp: 30, speed: 0.62, loot: 1, value: 1, from: 0, size: 0.17, harm: 1.2 },
  { id: 'laeufer', name: 'Läufer', plural: 'Läufer', hp: 21, speed: 1.35, loot: 1, value: 1.1, from: 1, size: 0.16, harm: 1 },
  { id: 'kriecher', name: 'Kriecher', plural: 'Kriecher', hp: 14, speed: 0.85, loot: 0.6, value: 0.55, from: 3, size: 0.17, harm: 0.7 },
  { id: 'speier', name: 'Speier', plural: 'Speier', hp: 48, speed: 0.55, loot: 2.5, value: 2.6, from: 5, size: 0.18, harm: 2.4, reach: 4.2 },
  { id: 'panzer', name: 'Panzerzombie', plural: 'Panzerzombies', hp: 95, speed: 0.5, loot: 3.5, value: 3.6, from: 6, size: 0.2, harm: 2.2, armor: 0.5 },
  { id: 'brocken', name: 'Fleischberg', plural: 'Fleischberge', hp: 340, speed: 0.4, loot: 9, value: 9, from: 8, size: 0.36, harm: 6 },
  { id: 'boss', name: 'Koloss', plural: 'Kolosse', hp: 1150, speed: 0.3, loot: 70, value: 0, from: 99, size: 0.62, harm: 16, armor: 0.15, boss: true },
];

// Leben der Zombies in Welle n (ab 0): 1 + a·n + b·n², Größe der Welle: c + d·n + e·n²
export const HEALTH_GROWTH = [0.22, 0.068];
export const WAVE_SIZE = [20, 11, 1.6];
export const LOOT_DROP = 0.13; // je Welle geben Zombies weniger her, sonst bezahlt sich die größere Horde selbst

export const RARITIES = { waffe: 'Neue Waffe', spezial: 'Spezialangriff', haeufig: 'Gewöhnlich', selten: 'Selten', episch: 'Legendär' };
export const RARITY_WEIGHT = { waffe: 9, spezial: 5, haeufig: 10, selten: 5, episch: 2 };

// weapon: nur mit dieser Waffe im Angebot. damage, rate, range, splash, cost, loot: Faktoren.
// Der Rest sind Sonderwirkungen, die game.js über den Namen abfragt. max: so oft kann man die Karte nehmen.
export const CARDS = [
  ...WEAPONS.filter((w) => !w.start).map((w) => ({ id: `plan-${w.id}`, name: w.name, rarity: 'waffe', text: `Neue Waffe. ${w.text}`, unlocks: w.id, max: 1 })),
  ...SPECIALS.filter((s) => !s.start).map((s) => ({ id: `spezial-${s.id}`, name: s.name, rarity: 'spezial', text: `Neuer Angriff auf Knopfdruck. ${s.text}`, special: s.id, max: 1 })),
  { id: 'magazin', name: 'Doppelmagazin', rarity: 'haeufig', weapon: 'gewehr', text: 'Schützen feuern 30 % schneller.', rate: 1.3, max: 2 },
  { id: 'zieluebung', name: 'Zielübung', rarity: 'selten', weapon: 'gewehr', text: 'Jeder fünfte Schuss der Schützen macht vierfachen Schaden.', crit: 0.2, max: 2 },
  { id: 'wolfram', name: 'Wolframkern', rarity: 'selten', weapon: 'mg', text: 'MG-Kugeln durchschlagen einen Zombie mehr.', pierce: 1, max: 2 },
  { id: 'kuehlung', name: 'Wasserkühlung', rarity: 'haeufig', weapon: 'mg', text: 'MG-Nester feuern 25 % schneller.', rate: 1.25, max: 2 },
  { id: 'brandgel', name: 'Brandgel', rarity: 'selten', weapon: 'flammen', text: 'Getroffene brennen drei Sekunden weiter.', afterburn: 3, max: 1 },
  { id: 'druck', name: 'Hochdruck', rarity: 'haeufig', weapon: 'flammen', text: 'Flammenwerfer reichen 25 % weiter.', range: 1.25, max: 2 },
  { id: 'streu', name: 'Streumunition', rarity: 'haeufig', weapon: 'moerser', text: 'Mörsergranaten wirken in 30 % größerem Umkreis.', splash: 1.3, max: 2 },
  { id: 'rohr', name: 'Zweites Rohr', rarity: 'episch', weapon: 'moerser', text: 'Mörser feuern zwei Granaten zugleich.', targets: 1, max: 1 },
  { id: 'durchschuss', name: 'Durchschuss', rarity: 'haeufig', weapon: 'scharf', text: 'Scharfschützen treffen drei Zombies mehr in der Schusslinie.', pierce: 3, max: 2 },
  { id: 'kopfschuss', name: 'Kopfschuss', rarity: 'episch', weapon: 'scharf', text: 'Scharfschützen machen doppelten Schaden, gegen Kolosse dreifachen.', damage: 2, bossDamage: 0.5, max: 1 },
  { id: 'salve', name: 'Salve', rarity: 'episch', weapon: 'rakete', text: 'Raketenwerfer feuern zwei Raketen zugleich.', targets: 1, max: 1 },
  { id: 'nachladen', name: 'Ladeautomat', rarity: 'haeufig', weapon: 'rakete', text: 'Raketenwerfer feuern 30 % schneller.', rate: 1.3, max: 2 },
  { id: 'munition', name: 'Scharfe Munition', rarity: 'haeufig', text: 'Alle Waffen machen 15 % mehr Schaden.', damage: 1.15, max: 5 },
  { id: 'drill', name: 'Drill', rarity: 'haeufig', text: 'Alle Waffen feuern 12 % schneller.', rate: 1.12, max: 5 },
  { id: 'fernglas', name: 'Ferngläser', rarity: 'selten', text: 'Alle Waffen reichen 12 % weiter.', range: 1.12, max: 2 },
  { id: 'beton', name: 'Stahlbeton', rarity: 'haeufig', text: 'Die Festung hält 25 % mehr aus und wird um 40 repariert.', wall: 1.25, heal: 40, max: 3 },
  { id: 'stacheln', name: 'Stachelpanzer', rarity: 'selten', text: 'Wer die Festung angreift, verletzt sich selbst.', thorns: 14, max: 2 },
  { id: 'pluendern', name: 'Plünderer', rarity: 'haeufig', text: 'Zombies bringen 20 % mehr Material.', loot: 1.2, max: 3 },
  { id: 'pioniere', name: 'Pioniere', rarity: 'haeufig', text: 'Bauen und Ausbauen kostet 12 % weniger.', cost: 0.88, max: 3 },
  { id: 'funk', name: 'Direkter Funk', rarity: 'haeufig', text: 'Spezialangriffe sind 25 % früher wieder bereit.', specialCooldown: 0.75, max: 2 },
  { id: 'bomben', name: 'Schwere Bomben', rarity: 'selten', text: 'Spezialangriffe machen 70 % mehr Schaden.', specialDamage: 1.7, max: 2 },
  { id: 'kette', name: 'Kettenreaktion', rarity: 'episch', text: 'Jeder zehnte Zombie explodiert und reißt andere mit.', explode: 0.1, max: 2 },
  { id: 'gefecht', name: 'Letztes Gefecht', rarity: 'episch', text: 'Ist die Panzerung unter 35 %, machen alle Waffen 60 % mehr Schaden.', lastStand: 0.6, max: 1 },
];

// Hauptquartier: dauerhafte Verbesserungen für Orden. costs[n]: Orden für Stufe n+1
export const HEADQUARTERS = [
  { id: 'material', name: 'Volles Lager', text: '+25 Material zu Beginn', costs: [15, 30, 60, 100], step: 25 },
  { id: 'mauer', name: 'Bessere Fundamente', text: '+15 % Panzerung', costs: [15, 35, 70, 120], step: 0.15 },
  { id: 'wurf', name: 'Zweite Lieferung', text: 'Einmal je Einsatz neue Karten ziehen', costs: [20, 45, 80], step: 1 },
  { id: 'waffe', name: 'Schwere Waffen', text: 'Mit einer zufälligen neuen Waffe beginnen', costs: [40], step: 1 },
  { id: 'schaden', name: 'Ausbildung', text: '+6 % Schaden aller Waffen', costs: [25, 50, 90, 140, 200], step: 0.06 },
  { id: 'karte', name: 'Mehr Auswahl', text: 'Vier statt drei Karten zur Wahl', costs: [150], step: 1 },
];

export const THREAT_HEALTH = 0.18; // je Gefahrenstufe halten Zombies so viel mehr aus
export const THREAT_MEDALS = 0.3; // und bringen so viel mehr Orden
