// Alle Inhalte und Balancing-Werte des Zugspiels.

// Bei jeder Veröffentlichung hochzählen, wird unter "Mehr" angezeigt.
export const VERSION = { number: 1, date: '22.12.2026' };

export const MINUTES_PER_SECOND = 2; // Spielminuten je echter Sekunde
export const STOP_SECONDS = 3; // Halt am Bahnhof
export const MAX_OFFLINE_SECONDS = 12 * 3600;

// Volle Kraft: Antippen baut Druck auf (0 bis 1), der von selbst nachlässt.
export const PRESSURE_PER_TAP = 0.1;
export const PRESSURE_LOSS = 0.04; // pro Sekunde
export const PRESSURE_BOOST = 0.5; // bei vollem Druck 50 % schneller

// speed: km/h, pull: so viele Wagen zieht sie mit vollem Tempo, danach wird es schnell zäh. push: Text auf dem Knopf
export const LOCOS = [
  { id: 'adler', name: 'Dampflok „Adler“', cost: 0, speed: 35, pull: 2, push: 'Kohle nachlegen' },
  { id: 'schnelldampf', name: 'Schnellzug-Dampflok', cost: 5e3, speed: 90, pull: 5, push: 'Kohle nachlegen' },
  { id: 'diesel', name: 'Diesellok', cost: 70e3, speed: 140, pull: 7, push: 'Gas geben' },
  { id: 'elektro', name: 'Elektrolok', cost: 900e3, speed: 200, pull: 10, push: 'Volle Kraft' },
  { id: 'hochgeschwindigkeit', name: 'Hochgeschwindig\u00adkeitszug', cost: 12e6, speed: 300, pull: 12, push: 'Volle Kraft' },
  { id: 'magnet', name: 'Magnetbahn', cost: 130e6, speed: 500, pull: 16, push: 'Volle Kraft' },
];

// seats: Plätze, fare: Vielfaches des Fahrpreises, share: Anteil der Nachfrage auf diese Klasse
// minKm: erst ab dieser Streckenlänge gefragt
export const COACHES = [
  { id: 'zweite', name: '2. Klasse', cost: 120, growth: 1.7, seats: 60, fare: 1, share: 1, text: '60 Plätze' },
  { id: 'erste', name: '1. Klasse', cost: 2e3, growth: 1.9, seats: 30, fare: 3, share: 0.2, text: '30 Plätze, dreifacher Fahrpreis, nur für Zufriedene' },
  { id: 'speise', name: 'Speisewagen', cost: 1500, growth: 2.2, seats: 0, comfort: 15, sales: 0.12, text: 'Mehr Komfort und 12 % mehr Umsatz, einer je 4 Sitzwagen' },
  { id: 'schlaf', name: 'Schlafwagen', cost: 250e3, growth: 1.8, seats: 24, fare: 5, share: 0.2, minKm: 1000, text: '24 Betten, fünffacher Fahrpreis, nur ab 1.000 km' },
];
export const COACHES_PER_DINER = 4;
export const MAX_COACHES = 16; // so lang sind die Bahnsteige

// comfort, speed und demand wirken je Stufe
export const UPGRADES = [
  { id: 'sitze', name: 'Polstersitze', tab: 'comfort', cost: 80, growth: 1.6, comfort: 2 },
  { id: 'reinigung', name: 'Reinigung', tab: 'comfort', cost: 300, growth: 1.6, comfort: 3 },
  { id: 'klima', name: 'Klimaanlage', tab: 'comfort', cost: 5e3, growth: 1.65, comfort: 8 },
  { id: 'wlan', name: 'WLAN', tab: 'comfort', cost: 40e3, growth: 1.7, comfort: 15 },
  { id: 'programm', name: 'Filme und Musik', tab: 'comfort', cost: 400e3, growth: 1.7, comfort: 28 },
  { id: 'fahrwerk', name: 'Besseres Fahrwerk', tab: 'train', cost: 600, growth: 2, max: 10, speed: 0.04 },
  { id: 'werbung', name: 'Werbung', tab: 'routes', cost: 400, growth: 1.8, demand: 0.08 },
];

// limit: Höchstgeschwindigkeit der Gleise, demand: Fahrgäste je Fahrt bei bester Laune
// wantSpeed und wantComfort: was die Leute hier erwarten
// happy: so viele zufriedene Fahrgäste braucht man insgesamt für die Genehmigung
export const ROUTES = [
  { id: 'fuerth', from: 'Nürnberg', to: 'Fürth', km: 7, limit: 60, fare: 2, demand: 70, wantSpeed: 35, wantComfort: 12, cost: 0, happy: 0 },
  { id: 'dresden', from: 'Leipzig', to: 'Dresden', km: 120, limit: 120, fare: 26, demand: 200, wantSpeed: 80, wantComfort: 40, cost: 6e3, happy: 4e3 },
  { id: 'frankfurt', from: 'Köln', to: 'Frankfurt', km: 180, limit: 160, fare: 48, demand: 330, wantSpeed: 120, wantComfort: 90, cost: 60e3, happy: 14e3 },
  { id: 'hamburg', from: 'Berlin', to: 'Hamburg', km: 290, limit: 200, fare: 90, demand: 480, wantSpeed: 160, wantComfort: 170, cost: 600e3, happy: 40e3 },
  { id: 'muenchen', from: 'Berlin', to: 'München', km: 620, limit: 280, fare: 230, demand: 620, wantSpeed: 230, wantComfort: 280, cost: 5e6, happy: 100e3 },
  { id: 'paris', from: 'Berlin', to: 'Paris', km: 1050, limit: 300, fare: 650, demand: 720, wantSpeed: 270, wantComfort: 420, cost: 35e6, happy: 200e3 },
  { id: 'istanbul', from: 'Wien', to: 'Istanbul', km: 1650, limit: 330, fare: 1500, demand: 800, wantSpeed: 300, wantComfort: 600, cost: 200e6, happy: 350e3 },
  { id: 'lissabon', from: 'Istanbul', to: 'Lissabon', km: 4400, limit: 550, fare: 5500, demand: 1000, wantSpeed: 450, wantComfort: 820, cost: 800e6, happy: 550e3 },
];
