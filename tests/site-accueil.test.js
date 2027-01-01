// L'accueil du site (D68) : la même heure que le Monde, la bonne photo, et rien qui manque.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { JOURNEE_MS, enClair, heureDuPays, vuesDe } from '../src/heures.js';
import { BANDES, STYLE_ACCUEIL, STYLE_SITE } from '../src/habillage.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url)), lire = (f) => readFileSync(join(RACINE, f), 'utf8');

test('l’accueil et le Monde lisent la même heure', () => {
  const p = lire('src/monde/paysage.js');
  assert.match(p, /export const JOURNEE_MS = 4 \* 3_600_000;/); assert.equal(JOURNEE_MS, 4 * 3_600_000);
  // Le calcul du Monde, extrait de son module (qui ne se charge que dans un navigateur), comparé à celui du site.
  const corps = /export function heureDuMonde\(ms\) \{([\s\S]*?)\n\}/.exec(p)[1], duMonde = new Function('ms', 'JOURNEE_MS', corps);
  for (let ms = -JOURNEE_MS; ms < JOURNEE_MS * 2; ms += 61_003) assert.ok(Math.abs(duMonde(ms, JOURNEE_MS) - heureDuPays(ms)) < 1e-9, String(ms));
  assert.equal(enClair(5.5), '05:30'); assert.equal(enClair(23.999), '23:59');
});

test('à chaque heure, deux photos qui existent, et une part qui ne saute jamais', () => {
  let avant = null;
  for (let h = 0; h < 24; h += 0.01) {
    const v = vuesDe(h); assert.ok(v.part >= 0 && v.part <= 1);
    for (const n of [v.a, v.b]) for (const f of [n, `${n}-haut`]) assert.ok(existsSync(join(RACINE, 'src/images', `${f}.webp`)), f);
    const poids = { [v.a]: 1 - v.part }; poids[v.b] = (poids[v.b] ?? 0) + v.part;
    if (avant) for (const n of new Set([...Object.keys(avant), ...Object.keys(poids)])) assert.ok(Math.abs((avant[n] ?? 0) - (poids[n] ?? 0)) < 0.05, `${n} à ${h.toFixed(2)}`);
    avant = poids;
  }
  assert.equal(vuesDe(2).a, 'nuit'); assert.equal(vuesDe(13).a, 'midi'); assert.equal(vuesDe(25).a, 'nuit');
});

test('tout ce que l’habillage demande est servi par la porte, et rien d’autre', () => {
  const demandes = [...`${STYLE_SITE}${STYLE_ACCUEIL}${lire('src/site.js')}${lire('src/portail.js')}${lire('src/guichet/guichet.html')}${lire('src/monde/monde.html')}${lire('src/monde/atelier.html')}`.matchAll(/url\((\/(?:images|polices)\/[a-z-]+\.\w+)\)/g)].map((m) => m[1]);
  assert.ok(demandes.length > 8); for (const f of demandes) assert.ok(existsSync(join(RACINE, 'src', f)), f);
  for (const n of Object.values(BANDES)) assert.ok(existsSync(join(RACINE, 'src/images', `${n}.webp`)), n);
  assert.doesNotMatch(`${STYLE_SITE}${STYLE_ACCUEIL}`, /https?:/);
  assert.ok(readdirSync(join(RACINE, 'src/polices')).some((f) => f.startsWith('OFL')), 'la licence de la police accompagne la police');
  assert.ok(readdirSync(join(RACINE, 'src/images')).filter((f) => f.endsWith('.webp')).every((f) => readFileSync(join(RACINE, 'src/images', f)).length < 260_000), 'une photo reste légère');
});
