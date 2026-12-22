// Alle Inhalte und Balancing-Werte von „Letztes Licht“.

// Bei jeder Veröffentlichung hochzählen, wird im Startmenü angezeigt.
export const VERSION = { number: 1, date: '22.12.2026' };

export const MAP_WIDTH = 9;
export const MAP_HEIGHT = 13;
export const WAVES_PER_ISLAND = 5;
export const START_GOLD = 130;
export const START_LIVES = 15;
export const MAX_LEVEL = 3;
export const SELL_SHARE = 0.75;
export const VEIN_DAMAGE = 1.3; // Turm auf einer Kristallader
export const HILL_RANGE = 1.25; // Turm auf einem Hügel

export const ISLANDS = [
  { id: 'wald', name: 'Mondwald' },
  { id: 'eis', name: 'Frostzacken' },
  { id: 'glut', name: 'Glutberge' },
];

// damage je Stufe, cooldown in Sekunden, range in Feldern, upgrade: Preis der Stufen 2 und 3
export const TOWERS = [
  { id: 'funke', name: 'Funkenturm', text: 'Schnelle Funken auf ein Ziel.', cost: 50, upgrade: [45, 95], range: 2.6, damage: [11, 20, 36], cooldown: 0.55, start: true },
  { id: 'flamme', name: 'Feuerschale', text: 'Verbrennt alles in der Nähe, auch durch Panzer.', cost: 70, upgrade: [65, 130], range: 1.6, damage: [16, 29, 52], start: true },
  { id: 'frost', name: 'Frostkristall', text: 'Bremst alle Schatten in Reichweite.', cost: 60, upgrade: [50, 100], range: 1.9, damage: [3, 6, 11], slow: [0.3, 0.4, 0.5] },
  { id: 'linse', name: 'Sonnenlinse', text: 'Weiter Strahl, der am selben Ziel immer heißer wird.', cost: 110, upgrade: [100, 200], range: 4, damage: [15, 28, 50], heat: 3 },
  { id: 'donner', name: 'Donnerspule', text: 'Blitze springen von Schatten zu Schatten.', cost: 100, upgrade: [90, 180], range: 2.4, damage: [24, 43, 76], cooldown: 1.1, jumps: 3 },
  { id: 'moerser', name: 'Mondmörser', text: 'Schwere Geschosse mit großer Wirkung, auch durch Panzer.', cost: 120, upgrade: [110, 220], range: 4.4, damage: [40, 74, 130], cooldown: 2.2, splash: 1.1 },
];

// value: Anteil am Wellenbudget, armor: Anteil des Schadens, der abprallt, harm: Leben am Leuchtfeuer
export const ENEMIES = [
  { id: 'schatten', name: 'Schatten', plural: 'Schatten', hp: 42, speed: 0.95, gold: 5, value: 1, from: 0, harm: 1 },
  { id: 'huscher', name: 'Huscher', plural: 'Huscher', hp: 27, speed: 1.75, gold: 5, value: 1, from: 1, harm: 1 },
  { id: 'schwarm', name: 'Flatterling', plural: 'Flatterlinge', hp: 14, speed: 1.3, gold: 2, value: 0.4, from: 2, harm: 1 },
  { id: 'brocken', name: 'Brocken', plural: 'Brocken', hp: 150, speed: 0.6, gold: 13, value: 3, from: 3, harm: 2, armor: 0.45 },
  { id: 'geist', name: 'Nebelgeist', plural: 'Nebelgeister', hp: 85, speed: 0.95, gold: 9, value: 2, from: 5, harm: 1, unslowed: true },
  { id: 'boss', name: 'Nachtmahr', plural: 'Nachtmahre', hp: 1150, speed: 0.42, gold: 80, value: 0, from: 99, harm: 8, armor: 0.2, boss: true },
];

export const RARITIES = { bauplan: 'Bauplan', haeufig: 'Gewöhnlich', selten: 'Selten', episch: 'Episch' };
export const RARITY_WEIGHT = { bauplan: 9, haeufig: 10, selten: 5, episch: 2 };

// tower: nur mit diesem Bauplan im Angebot. damage, rate, range, cost: Faktoren. Der Rest sind
// Sonderwirkungen, die game.js über den Namen abfragt. max: so oft kann man die Karte nehmen.
export const CARDS = [
  ...TOWERS.filter((t) => !t.start).map((t) => ({ id: `plan-${t.id}`, name: t.name, rarity: 'bauplan', text: `Neuer Turm. ${t.text}`, blueprint: t.id, max: 1 })),
  { id: 'doppelfunke', name: 'Doppelfunke', rarity: 'selten', tower: 'funke', text: 'Funkentürme treffen zwei Ziele zugleich.', targets: 1, max: 2 },
  { id: 'ueberladung', name: 'Überladung', rarity: 'haeufig', tower: 'funke', text: 'Jeder fünfte Funke macht vierfachen Schaden.', overload: 4, max: 1 },
  { id: 'nachgluehen', name: 'Nachglühen', rarity: 'selten', tower: 'flamme', text: 'Wer eine Feuerschale verlässt, brennt drei Sekunden weiter.', afterburn: 3, max: 1 },
  { id: 'weiteglut', name: 'Weite Glut', rarity: 'haeufig', tower: 'flamme', text: 'Feuerschalen reichen 25 % weiter.', range: 1.25, max: 2 },
  { id: 'splitterfrost', name: 'Splitterfrost', rarity: 'selten', tower: 'frost', text: 'Gebremste Schatten erleiden 25 % mehr Schaden.', brittle: 0.25, max: 2 },
  { id: 'tieferwinter', name: 'Tiefer Winter', rarity: 'haeufig', tower: 'frost', text: 'Frostkristalle bremsen um weitere 12 %.', slow: 0.12, max: 2 },
  { id: 'brennpunkt', name: 'Brennpunkt', rarity: 'haeufig', tower: 'linse', text: 'Sonnenlinsen werden 50 % heißer.', heat: 1.5, max: 2 },
  { id: 'prisma', name: 'Prisma', rarity: 'episch', tower: 'linse', text: 'Sonnenlinsen brennen auf zwei Ziele zugleich.', targets: 1, max: 1 },
  { id: 'kettenblitz', name: 'Kettenblitz', rarity: 'haeufig', tower: 'donner', text: 'Blitze springen zwei Ziele weiter.', jumps: 2, max: 2 },
  { id: 'schockstarre', name: 'Schockstarre', rarity: 'episch', tower: 'donner', text: 'Blitze lähmen Getroffene kurz.', stun: 0.3, max: 1 },
  { id: 'vollmond', name: 'Vollmond', rarity: 'selten', tower: 'moerser', text: 'Mörsergeschosse wirken in 35 % größerem Umkreis.', splash: 1.35, max: 2 },
  { id: 'schnelllader', name: 'Schnelllader', rarity: 'haeufig', tower: 'moerser', text: 'Mondmörser feuern 30 % schneller.', rate: 1.3, max: 2 },
  { id: 'scharfekanten', name: 'Geschliffenes Licht', rarity: 'haeufig', text: 'Alle Türme machen 15 % mehr Schaden.', damage: 1.15, max: 5 },
  { id: 'eile', name: 'Unruhige Flammen', rarity: 'haeufig', text: 'Alle Türme wirken 12 % schneller.', rate: 1.12, max: 5 },
  { id: 'weitblick', name: 'Weitblick', rarity: 'selten', text: 'Alle Türme reichen 10 % weiter.', range: 1.1, max: 3 },
  { id: 'baumeister', name: 'Sparsame Steinmetze', rarity: 'haeufig', text: 'Bauen und Ausbauen kostet 12 % weniger.', cost: 0.88, max: 3 },
  { id: 'goldader', name: 'Goldader', rarity: 'haeufig', text: 'Besiegte Schatten bringen 20 % mehr Gold.', gold: 1.2, max: 3 },
  { id: 'zinsen', name: 'Schatzkammer', rarity: 'selten', text: 'Nach jeder Welle 10 % Zinsen auf dein Gold, höchstens 50.', interest: 0.1, max: 2 },
  { id: 'warmesherz', name: 'Warmes Herz', rarity: 'haeufig', text: 'Das Leuchtfeuer bekommt sofort 5 Leben dazu.', heal: 5, max: 9 },
  { id: 'aufbaeumen', name: 'Letztes Aufbäumen', rarity: 'episch', text: 'Mit 5 oder weniger Leben machen alle Türme 60 % mehr Schaden.', lastStand: 0.6, max: 1 },
  { id: 'zuendfunke', name: 'Zündfunke', rarity: 'episch', text: 'Jeder vierte besiegte Schatten explodiert und reißt andere mit.', explode: 0.25, max: 2 },
  { id: 'jaeger', name: 'Mahrjäger', rarity: 'selten', text: 'Alle Türme machen 35 % mehr Schaden gegen Nachtmahre.', bossDamage: 0.35, max: 2 },
];

// Glut-Schrein: dauerhafte Hilfen zwischen den Nächten. costs[n]: Glut für Stufe n+1
export const SHRINE = [
  { id: 'gold', name: 'Volle Truhe', text: '+25 Gold zu Beginn', costs: [15, 30, 60, 100], step: 25 },
  { id: 'leben', name: 'Dicke Mauern', text: '+3 Leben', costs: [15, 35, 70], step: 3 },
  { id: 'wurf', name: 'Zweite Meinung', text: 'Einmal je Nacht neue Karten ziehen', costs: [20, 45, 80], step: 1 },
  { id: 'plan', name: 'Altes Wissen', text: 'Mit einem zufälligen Bauplan beginnen', costs: [40], step: 1 },
  { id: 'schaden', name: 'Helles Feuer', text: '+6 % Schaden aller Türme', costs: [25, 50, 90, 140, 200], step: 0.06 },
  { id: 'karte', name: 'Vierte Karte', text: 'Vier statt drei Karten zur Wahl', costs: [150], step: 1 },
];

// Leben der Schatten in Welle n (ab 0): 1 + a·n + b·n²
export const HEALTH_GROWTH = [0.25, 0.15];
export const NIGHT_HEALTH = 0.18; // je weiterer Nacht halten Schatten so viel mehr aus
export const NIGHT_EMBER = 0.3; // und bringen so viel mehr Glut
