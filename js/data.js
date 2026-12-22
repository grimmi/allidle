// Alle Spielinhalte und Balancing-Werte. Neue Maschinen oder Upgrades hier eintragen.

// Bei jeder Veröffentlichung hochzählen, wird im Bereich Firma angezeigt.
export const VERSION = { number: 5, date: '22.12.2026' };

export const COST_GROWTH = 1.15; // jede weitere Maschine kostet 15 % mehr
export const PATENT_BASE = 1e9; // Gesamtumsatz für das erste Patent
export const PATENT_BONUS = 0.05; // +5 % Einnahmen je Patent

// cost: Preis der ersten Maschine, rate: Einnahmen pro Sekunde und Stück
export const MACHINES = [
  { id: 'werkbank', name: 'Werkbank', cost: 10, rate: 0.2, text: 'Schraubstock, Feile, ruhige Hand.' },
  { id: 'drehbank', name: 'Drehbank', cost: 120, rate: 1.5, text: 'Dreht Wellen, während du Kaffee holst.' },
  { id: 'stanze', name: 'Stanzpresse', cost: 1400, rate: 11, text: 'Ein Hub, ein Blech, sehr laut.' },
  { id: 'schweissroboter', name: 'Schweißroboter', cost: 16e3, rate: 75, text: 'Macht nie Pause und braucht keine Brille.' },
  { id: 'fliessband', name: 'Fließband', cost: 180e3, rate: 500, text: 'Bringt die Arbeit zu den Maschinen.' },
  { id: 'montagehalle', name: 'Montagehalle', cost: 2.1e6, rate: 3500, text: 'Hier wird aus Teilen ein Produkt.' },
  { id: 'chemiewerk', name: 'Chemiewerk', cost: 26e6, rate: 25e3, text: 'Kunststoffe, Lacke, interessante Gerüche.' },
  { id: 'chipfabrik', name: 'Chipfabrik', cost: 340e6, rate: 180e3, text: 'Staubfrei seit 412 Tagen.' },
  { id: 'gigafabrik', name: 'Gigafabrik', cost: 4.8e9, rate: 1.4e6, text: 'Vom anderen Ende der Halle sieht man die Erdkrümmung.' },
  { id: 'nanofabrik', name: 'Nanofabrik', cost: 72e9, rate: 11e6, text: 'Setzt Produkte Atom für Atom zusammen.' },
];

// Jede Maschine bekommt diese Upgrades. price ist ein Vielfaches ihres Grundpreises.
const MACHINE_TIERS = [
  { count: 10, price: 20, name: 'Geölte Lager' },
  { count: 25, price: 160, name: 'Zweite Schicht' },
  { count: 50, price: 5e3, name: 'Präzisionsführung' },
  { count: 100, price: 6e6, name: 'Nachtschicht' },
  { count: 150, price: 6e9, name: 'Volle Vernetzung' },
  { count: 200, price: 7e12, name: 'Selbstoptimierung' },
];

// Wirkungen:
//   machine + factor  Einnahmen einer Maschinenart multiplizieren
//   factor            alle Einnahmen multiplizieren
//   clickFactor       Grundwert der Handarbeit multiplizieren
//   clickShare        Handarbeit bringt zusätzlich diesen Anteil der Einnahmen pro Sekunde
// Freischaltung: count (Stückzahl der Maschine) oder earned (Umsatz seit Gründung der Firma)
export const UPGRADES = [
  { id: 'hand1', name: 'Gutes Werkzeug', cost: 50, earned: 25, clickFactor: 2 },
  { id: 'hand2', name: 'Ergonomischer Griff', cost: 600, earned: 300, clickFactor: 2 },
  { id: 'hand3', name: 'Pneumatikhammer', cost: 8e3, earned: 4e3, clickShare: 0.02 },
  { id: 'hand4', name: 'Meisterbrief', cost: 400e3, earned: 200e3, clickShare: 0.03 },
  { id: 'hand5', name: 'Exoskelett', cost: 60e6, earned: 30e6, clickShare: 0.05 },
  { id: 'alle1', name: 'Qualitätssiegel', cost: 50e3, earned: 25e3, factor: 1.2 },
  { id: 'alle2', name: 'Just-in-time-Lieferung', cost: 5e6, earned: 2.5e6, factor: 1.25 },
  { id: 'alle3', name: 'Eigener Gleisanschluss', cost: 500e6, earned: 250e6, factor: 1.3 },
  { id: 'alle4', name: 'Weltmarktführer', cost: 50e9, earned: 25e9, factor: 1.5 },
  ...MACHINES.flatMap((m) =>
    MACHINE_TIERS.map((t) => ({
      id: `${m.id}${t.count}`,
      name: t.name,
      cost: m.cost * t.price,
      machine: m.id,
      count: t.count,
      factor: 2,
    })),
  ),
];

// --- Großaufträge ---
// rush:  goal Werkstücke von Hand in der vorgegebenen Zeit, dann gibt es eine Prämie
// boost: nach dem Annehmen bringt alles für eine Weile ein Vielfaches

export const ORDER_FROM_REVENUE = 500; // vorher ist die Firma zu klein für Großkunden
export const ORDER_FIRST_GAP = 45; // Sekunden bis zum ersten Auftrag einer Firma
export const ORDER_GAP = [180, 360]; // Sekunden zwischen zwei Aufträgen
export const ORDER_OFFER_SECONDS = 45; // so lange steht ein Angebot
export const RUSH_SECONDS = 30;
export const RUSH_GOAL = [20, 40];
export const RUSH_REWARD_SECONDS = 180; // Prämie: Einnahmen dieser Zeit plus doppelte Handarbeit
export const BOOST_SECONDS = 60;
export const BOOST_FACTOR = 3;

export const ORDER_NAMES = {
  rush: ['Klappräder fürs Stadtfest', 'Ersatzteile für die Bergbahn', 'Notenständer fürs Orchester', 'Schrauben für die Raumstation', 'Laternen für den Weihnachtsmarkt'],
  boost: ['Exportwoche', 'Messeansturm', 'Hamsterkäufe', 'Lob im Fernsehen'],
};

// --- Erfolge ---
// stat ist ein Wert aus stats() in game.js. Erfolge bleiben beim Verkauf erhalten.

export const ACHIEVEMENT_BONUS = 0.01; // +1 % Einnahmen je Erfolg

export const ACHIEVEMENTS = [
  { id: 'klick100', name: 'Handarbeit', stat: 'clicks', goal: 100 },
  { id: 'klick1000', name: 'Hornhaut', stat: 'clicks', goal: 1000 },
  { id: 'klick10000', name: 'Akkordarbeit', stat: 'clicks', goal: 10_000 },
  { id: 'maschine1', name: 'Erste Anschaffung', stat: 'machines', goal: 1 },
  { id: 'maschine50', name: 'Volle Halle', stat: 'machines', goal: 50 },
  { id: 'maschine200', name: 'Anbau nötig', stat: 'machines', goal: 200 },
  { id: 'maschine500', name: 'Industriegebiet', stat: 'machines', goal: 500 },
  { id: 'arten5', name: 'Gemischter Betrieb', stat: 'kinds', goal: 5 },
  { id: 'arten10', name: 'Vollsortiment', stat: 'kinds', goal: 10 },
  { id: 'serie100', name: 'Serienfertigung', stat: 'largest', goal: 100 },
  { id: 'serie200', name: 'Monokultur', stat: 'largest', goal: 200 },
  { id: 'umsatz3', name: 'Erster Tausender', stat: 'revenue', goal: 1e3 },
  { id: 'umsatz6', name: 'Erste Million', stat: 'revenue', goal: 1e6 },
  { id: 'umsatz9', name: 'Milliardenkonzern', stat: 'revenue', goal: 1e9 },
  { id: 'umsatz12', name: 'Eigene Volkswirtschaft', stat: 'revenue', goal: 1e12 },
  { id: 'umsatz15', name: 'Zu groß zum Scheitern', stat: 'revenue', goal: 1e15 },
  { id: 'upgrade10', name: 'Tüfteln', stat: 'upgrades', goal: 10 },
  { id: 'upgrade30', name: 'Durchoptimiert', stat: 'upgrades', goal: 30 },
  { id: 'verkauf1', name: 'Neuanfang', stat: 'sales', goal: 1 },
  { id: 'verkauf5', name: 'Gründen in Serie', stat: 'sales', goal: 5 },
  { id: 'patent10', name: 'Erfindergeist', stat: 'patents', goal: 10 },
  { id: 'patent100', name: 'Patentamt auf Zuruf', stat: 'patents', goal: 100 },
  { id: 'ausrichtung3', name: 'Viele Wege', stat: 'focuses', goal: 3 },
  { id: 'auftrag1', name: 'Pünktlich geliefert', stat: 'orders', goal: 1 },
  { id: 'auftrag10', name: 'Stammlieferant', stat: 'orders', goal: 10 },
  { id: 'auftrag50', name: 'Hoflieferant', stat: 'orders', goal: 50 },
];

// --- Patent-Laden: dauerhafte Verbesserungen ---
// costs[n]: Patente für Stufe n+1, values[n]: Wirkung auf Stufe n (0 = nicht gekauft).
// Ausgegebene Patente zählen weiter für PATENT_BONUS.
// Ohne costs ist die Stufenzahl offen: Preis = cost * growth ^ Stufe, Wirkung = factor ^ Stufe.

export const PATENT_UPGRADES = [
  { id: 'startkapital', name: 'Startkapital', costs: [1, 5, 25, 120], values: [0, 5e3, 500e3, 50e6, 5e9] },
  { id: 'nachtschicht', name: 'Nachtwache', costs: [2, 10, 30], values: [12, 24, 48, 96] }, // Stunden offline
  { id: 'handwerk', name: 'Goldene Hände', costs: [2, 8, 30], values: [0, 0.02, 0.05, 0.1] }, // wie clickShare
  { id: 'vertrieb', name: 'Vertriebsbüro', costs: [3, 12, 40], values: [1, 0.8, 0.65, 0.5] }, // Wartezeit auf Aufträge
  { id: 'rabatt', name: 'Mengenrabatt', costs: [4, 10, 25, 60, 150], values: [1, 0.95, 0.9, 0.85, 0.8, 0.75] },
  { id: 'einkauf', name: 'Einkaufsabteilung', costs: [15, 50], values: [0, 1, 2] }, // 1 Maschinen, 2 auch Verbesserungen
  { id: 'forschung', name: 'Forschung', cost: 10, growth: 2, factor: 1.25 },
];

export const AUTO_BUY_SHARE = 0.1; // die Einkaufsabteilung gibt je Kauf höchstens diesen Anteil des Geldes aus

// --- Ausrichtung: ab der zweiten Firma wählbar, gilt bis zum Verkauf ---
// click, orderGap, orderReward, upgradeCost: Vielfache der normalen Werte
// perPiece: Zuschlag je Stück derselben Maschinenart
// machines: Vielfaches der Einnahmen (rate) und Preise (cost) je Maschine, all gilt für die übrigen

export const FOCUSES = [
  {
    id: 'manufaktur',
    name: 'Manufaktur',
    plus: 'Handarbeit bringt das Dreifache. Großaufträge kommen doppelt so oft, Eilaufträge zahlen doppelt.',
    minus: 'Alle Maschinen bringen 25 % weniger.',
    hint: 'Gut, wenn du viel dabei bist.',
    click: 3,
    orderGap: 0.5,
    orderReward: 2,
    machines: { all: { rate: 0.75 } },
  },
  {
    id: 'masse',
    name: 'Massenfertigung',
    plus: 'Jede Maschine bringt 3 % mehr je Stück derselben Art.',
    minus: 'Verbesserungen kosten das Vierfache.',
    hint: 'Gut, wenn du das Spiel nebenher laufen lässt.',
    perPiece: 0.03,
    upgradeCost: 4,
  },
  {
    id: 'hightech',
    name: 'Hightech',
    plus: 'Chemiewerk, Chip-, Giga- und Nanofabrik kosten 30 % weniger und bringen 20 % mehr.',
    minus: 'Alle anderen Maschinen bringen nur die Hälfte.',
    hint: 'Zäher Anfang, starkes Ende. Gut für lange Runden.',
    machines: {
      all: { rate: 0.5 },
      chemiewerk: { rate: 1.2, cost: 0.7 },
      chipfabrik: { rate: 1.2, cost: 0.7 },
      gigafabrik: { rate: 1.2, cost: 0.7 },
      nanofabrik: { rate: 1.2, cost: 0.7 },
    },
  },
];
