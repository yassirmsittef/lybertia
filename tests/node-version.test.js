// 2026-12-18 : le jour où Lybertia est passé de Node 24.18 à 24.24 (mises à jour de sécurité), plus aucune identité ne se
// créait : une graine Ed25519 était donnée sous le format « raw-seed », que Node n'accepte plus que pour ML-DSA et ML-KEM.
// Ce test fige les clés tirées d'une graine connue (aucune version de Node ne doit les changer), interdit ce mélange dans le
// code, et vérifie que le dépôt, la version signée et l'installation du serveur demandent la même version.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { identiteDepuisGraine } from '../src/signature-pq.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url)), lire = (f) => readFileSync(join(RACINE, f), 'utf8');
test('les clés tirées d’une graine connue ne changent avec aucune version de Node', () => {
  const i = identiteDepuisGraine(Buffer.alloc(32, 7), 0);
  assert.equal(createHash('sha256').update(`${i.publique}.${i.publiquePq}.${i.cle}`).digest('hex'), 'bd19ed1ec206fa5f085f0f69b39c14c543132d37237e1a591d258779f542ac8a');
});
test('jamais « raw-seed » pour une clé Ed25519 ou X25519', () => {
  const fautes = [];
  for (const d of ['src', 'residente', 'outils']) for (const f of readdirSync(join(RACINE, d), { recursive: true })) if (/\.m?js$/.test(f) && /raw-seed'[^;\n]{0,60}(ed|x)25519/.test(lire(join(d, f)))) fautes.push(join(d, f));
  assert.deepEqual(fautes, []);
});
test('la même version minimale partout : package.json, version signée, serveur', () => {
  const min = /^>=(24\.\d+\.\d+) <25$/.exec(JSON.parse(lire('package.json')).engines.node)?.[1];
  assert.ok(min); assert.ok(lire('src/version.js').includes(`node = '>=${min} <25'`)); assert.match(lire('service/installer-serveur.sh'), new RegExp(`^NODE_VERSION=${min.replaceAll('.', '\\.')}\\b`, 'm'));
});
