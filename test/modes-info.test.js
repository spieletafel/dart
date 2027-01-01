// Prüft, dass der Info-Knopf zu den Spielmodi in der Startansicht liegt und alle Modi erklärt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');

test('Info-Knopf zu den Spielmodi ist vorhanden', () => {
  assert.match(html, /<button type="button" class="info-btn" id="btn-modes-info"/);
});

test('Spielmodi-Dialog erklärt alle sechs Modi', () => {
  const dialog = html.slice(html.indexOf('<dialog id="modes-dialog"'), html.indexOf('</dialog>', html.indexOf('<dialog id="modes-dialog"')));
  for (const mode of ['X01', 'Around the Clock', 'Cricket', 'Count-Up', 'Killer', 'Shanghai']) {
    assert.ok(dialog.includes(`<dt>${mode}</dt>`), `fehlt: ${mode}`);
  }
});
