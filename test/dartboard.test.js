import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dartAt, boardMarkup, RADII, VIEWBOX } from '../js/dartboard.js';
import { dartShort, dartValue } from '../js/game.js';

const C = VIEWBOX / 2;
// Punkt bei Radius r und Winkel a (Grad, 0 = oben, im Uhrzeigersinn)
const at = (r, a) => {
  const rad = (a * Math.PI) / 180;
  return { x: C + r * Math.sin(rad), y: C - r * Math.cos(rad) };
};
const label = (r, a) => dartShort(dartAt(at(r, a).x, at(r, a).y));

test('Mitte: Doppel-Bull (50)', () => {
  assert.equal(label(0, 0), 'DB');
  assert.equal(dartValue(dartAt(C, C)), 50);
});

test('Äußerer Bull: 25', () => {
  assert.equal(label((RADII.bull + RADII.bullOuter) / 2, 90), 'Bull');
});

test('Oben liegt die 20, rechts daneben die 1, im Uhrzeigersinn', () => {
  const mid = (RADII.tripleOut + RADII.doubleIn) / 2; // einfacher Bereich außen
  assert.equal(label(mid, 0), 'S20');
  assert.equal(label(mid, 18), 'S1');
  assert.equal(label(mid, 36), 'S18');
  assert.equal(label(mid, 90), 'S6');
  assert.equal(label(mid, 270), 'S11');
});

test('Triple- und Double-Ring', () => {
  const tripleR = (RADII.tripleIn + RADII.tripleOut) / 2;
  const doubleR = (RADII.doubleIn + RADII.outer) / 2;
  assert.equal(label(tripleR, 0), 'T20');
  assert.equal(label(doubleR, 0), 'D20');
  assert.equal(label(tripleR, 18), 'T1');
  assert.equal(label(doubleR, 18), 'D1');
});

test('Außerhalb der Scheibe: Fehlwurf', () => {
  assert.equal(label(RADII.outer + 5, 0), '–');
  assert.equal(dartValue(dartAt(0, 0)), 0, 'Ecke der Zeichenfläche ist kein Treffer');
});

test('Jedes Feld ist über alle Winkel vertreten (20 Felder, je Ring)', () => {
  const seen = new Set();
  for (let a = 0; a < 360; a += 1) seen.add(label((RADII.tripleIn + RADII.tripleOut) / 2, a));
  assert.equal(seen.size, 20);
});

test('boardMarkup liefert SVG-Markup mit allen Feldern', () => {
  const svg = boardMarkup();
  assert.ok(svg.includes('data-n="20"'));
  assert.ok(svg.includes('data-m="3"'));
  assert.ok(svg.includes('>20<'));
});
