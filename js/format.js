const UNITS = ['Mio.', 'Mrd.', 'Bio.', 'Brd.', 'Trio.', 'Trd.', 'Quad.', 'Qrd.', 'Quint.', 'Qtrd.'];

const fixed = (n, digits) =>
  n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Abrunden, damit nie mehr angezeigt wird, als wirklich da ist.
const floorTo = (n, digits) => Math.floor(n * 10 ** digits + 1e-6) / 10 ** digits;

export function formatNumber(n) {
  if (n < 1000) return Number.isInteger(n) ? fixed(n, 0) : fixed(floorTo(n, 2), 2);
  if (n < 1e6) return fixed(Math.floor(n), 0);
  const group = Math.floor(Math.log10(n) / 3 + 1e-12) - 2;
  if (group >= UNITS.length) return n.toExponential(2).replace('.', ',').replace('e+', ' × 10^');
  return `${fixed(floorTo(n / 10 ** (6 + group * 3), 2), 2)} ${UNITS[group]}`;
}

// Geschützte Leerzeichen, damit Betrag, Einheit und € nie getrennt umbrechen.
export const formatMoney = (n) => `${formatNumber(n)} €`.replaceAll(' ', '\u00a0');

export function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const min = Math.floor((seconds % 3600) / 60);
  if (h) return min ? `${h} Std. ${min} Min.` : `${h} Std.`;
  return min ? `${min} Min.` : `${Math.floor(seconds)} Sek.`;
}
