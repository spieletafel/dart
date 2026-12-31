// Darts-Scheibe als SVG: Zeichnung und Umrechnung von Klickpunkten in Pfeile.
// Keine Abhängigkeit zum DOM beim Laden, damit die Geometrie testbar ist.

import { BOARD_ORDER, dart, MISS } from './game.js';

export const VIEWBOX = 400;
const C = VIEWBOX / 2;

// Radien in SVG-Einheiten. Bewusst NICHT maßstabsgetreu: Doppel-, Triple- und Bull-Felder
// sind für die Touch-Bedienung deutlich breiter als auf einer echten Scheibe. Die einfachen
// Felder werden dafür schmaler. Die Reihenfolge der Felder bleibt gleich.
export const RADII = Object.freeze({
  bull: 14,       // Doppel-Bull (50), innen, Durchmesser 28
  bullOuter: 28,  // Einfach-Bull (25), Durchmesser 56
  tripleIn: 73,   // Ende des inneren Single-Feldes, Beginn des Triple-Rings (schmales inneres Single)
  tripleOut: 109, // Ende des Triple-Rings (Breite 36)
  doubleIn: 142,  // Ende des äußeren Single-Feldes, Beginn des Double-Rings (Breite 26)
  outer: 168,     // Außenkante der Scheibe
  label: 182,     // Position der Zahlen außerhalb des Rings
});

const COLORS = Object.freeze({
  rim: '#0b0b0d',
  black: '#1d1d22',
  cream: '#eee4c8',
  red: '#c8322b',
  green: '#1f7a4a',
  wire: '#8f8f96',
  text: '#f4f1e8',
});

function polar(r, deg) {
  const rad = (deg * Math.PI) / 180;
  return [C + r * Math.sin(rad), C - r * Math.cos(rad)];
}

function f(x) {
  return Number(x.toFixed(2));
}

/** Kreisring-Ausschnitt zwischen zwei Radien und zwei Winkeln (Grad, 0 = oben, im Uhrzeigersinn). */
function sectorPath(r1, r2, a1, a2) {
  const [x1, y1] = polar(r2, a1);
  const [x2, y2] = polar(r2, a2);
  const [x3, y3] = polar(r1, a2);
  const [x4, y4] = polar(r1, a1);
  const large = a2 - a1 > 180 ? 1 : 0;
  return `M${f(x1)} ${f(y1)} A${r2} ${r2} 0 ${large} 1 ${f(x2)} ${f(y2)} L${f(x3)} ${f(y3)} A${r1} ${r1} 0 ${large} 0 ${f(x4)} ${f(y4)} Z`;
}

/** SVG-Markup der Scheibe, ohne Pfeile. */
export function boardMarkup() {
  const parts = [];
  parts.push(`<circle cx="${C}" cy="${C}" r="${RADII.outer + 6}" fill="${COLORS.rim}"/>`);

  BOARD_ORDER.forEach((num, i) => {
    const a1 = i * 18 - 9;
    const a2 = a1 + 18;
    const even = i % 2 === 0;
    const single = even ? COLORS.black : COLORS.cream;
    const multi = even ? COLORS.red : COLORS.green;
    parts.push(`<path d="${sectorPath(RADII.bullOuter, RADII.tripleIn, a1, a2)}" fill="${single}" data-n="${num}" data-m="1"/>`);
    parts.push(`<path d="${sectorPath(RADII.tripleIn, RADII.tripleOut, a1, a2)}" fill="${multi}" data-n="${num}" data-m="3"/>`);
    parts.push(`<path d="${sectorPath(RADII.tripleOut, RADII.doubleIn, a1, a2)}" fill="${single}" data-n="${num}" data-m="1"/>`);
    parts.push(`<path d="${sectorPath(RADII.doubleIn, RADII.outer, a1, a2)}" fill="${multi}" data-n="${num}" data-m="2"/>`);
  });

  // Drahtlinien zwischen den Feldern
  for (let i = 0; i < 20; i++) {
    const a = i * 18 - 9;
    const [x1, y1] = polar(RADII.bullOuter, a);
    const [x2, y2] = polar(RADII.outer, a);
    parts.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${COLORS.wire}" stroke-width="0.6"/>`);
  }
  for (const r of [RADII.tripleIn, RADII.tripleOut, RADII.doubleIn, RADII.outer, RADII.bullOuter]) {
    parts.push(`<circle cx="${C}" cy="${C}" r="${r}" fill="none" stroke="${COLORS.wire}" stroke-width="0.6"/>`);
  }

  // Bull
  parts.push(`<circle cx="${C}" cy="${C}" r="${RADII.bullOuter}" fill="${COLORS.green}" data-n="25" data-m="1"/>`);
  parts.push(`<circle cx="${C}" cy="${C}" r="${RADII.bull}" fill="${COLORS.red}" data-n="25" data-m="2"/>`);

  // Zahlen
  BOARD_ORDER.forEach((num, i) => {
    const [x, y] = polar(RADII.label, i * 18);
    // Dunkle Plakette hinter jeder Zahl, damit sie auf hellem und dunklem Grund lesbar bleibt
    parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="11" fill="${COLORS.rim}"/>`);
    parts.push(
      `<text x="${f(x)}" y="${f(y)}" fill="${COLORS.text}" font-size="13" font-weight="700" text-anchor="middle" dominant-baseline="central" font-family="system-ui, sans-serif">${num}</text>`,
    );
  });

  return parts.join('');
}

/** Pfeilmarkierungen (Position in SVG-Einheiten, optional). */
export function markersMarkup(darts) {
  return darts
    .filter((d) => typeof d.x === 'number' && typeof d.y === 'number')
    .map(
      (d, i) =>
        `<g class="dart-marker" transform="translate(${f(d.x)} ${f(d.y)})"><circle r="6" fill="#fff" stroke="#000" stroke-width="1.5"/><text y="1" font-size="8" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#000">${i + 1}</text></g>`,
    )
    .join('');
}

/**
 * Welcher Pfeil liegt an dieser Stelle? Koordinaten im SVG-Raum (0 bis 400).
 * Gibt auch die Position zurück, damit die Markierung an der richtigen Stelle erscheint.
 */
export function dartAt(x, y) {
  const dx = x - C;
  const dy = y - C;
  const r = Math.hypot(dx, dy);
  if (r > RADII.outer) return { ...MISS, x, y };
  if (r <= RADII.bull) return { ...dart(25, 2), x, y };
  if (r <= RADII.bullOuter) return { ...dart(25, 1), x, y };
  let angle = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 oben, im Uhrzeigersinn
  if (angle < 0) angle += 360;
  const idx = Math.floor((((angle + 9) % 360) + 360) % 360 / 18);
  const n = BOARD_ORDER[idx];
  let m = 1;
  if (r >= RADII.doubleIn) m = 2;
  else if (r >= RADII.tripleIn && r <= RADII.tripleOut) m = 3;
  return { ...dart(n, m), x, y };
}

/** Umrechnung eines Klicks (Client-Koordinaten) auf den SVG-Raum. */
export function svgPoint(svg, clientX, clientY) {
  const rect = svg.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * VIEWBOX,
    y: ((clientY - rect.top) / rect.height) * VIEWBOX,
  };
}
