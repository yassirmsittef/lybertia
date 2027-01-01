// Le journal de référence en règles 4 (étapes 7 et 8) : un journal fabriqué AVANT les règles 5 et 6
// (tests/journaux/fabriquer-reference-v4.mjs, code du commit 533ff9b) : la pièce, des transferts signés deux fois, quatre
// blocs scellés, des ménages, des contenus détachés. Le code d'aujourd'hui doit le rejouer et retrouver, acte par acte,
// exactement les mêmes racines d'état, et les mêmes blocs : les corps libres et le réseau n'ont rien changé aux règles 4.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerRelais } from '../src/relais.js';
import { REGLES_PIECE } from '../src/socle.js';

const { actes, empreintes } = JSON.parse(readFileSync(new URL('./journaux/reference-v4.json', import.meta.url), 'utf8'));

test('rejoué aujourd’hui, le journal des règles 4 redonne la même racine après chaque acte, et les mêmes blocs', () => {
  assert.equal(actes.length, empreintes.length);
  const genres = new Set(actes.map((a) => (a.genre === 'acte' ? a.contenu.action : `(${a.genre})`)));
  for (const g of ['(genese)', '(menage)', '(bloc)', 'transferer', 'depenserTresor', 'parlerLieu', 'modifierCorps', 'modifierProfil']) assert.ok(genres.has(g), g);
  const miroir = creerRelais({ miroir: true, ordreInverse: true });
  try {
    actes.forEach((a, i) => {
      miroir.rejouer(a);
      assert.equal(miroir.empreinteEtat(), empreintes[i], `acte n° ${a.id} (${a.genre === 'acte' ? a.contenu.action : a.genre})`);
    });
    assert.equal(miroir.regles(), REGLES_PIECE);
    assert.equal(miroir.blocs().length, actes.filter((a) => a.genre === 'bloc').length);
    assert.ok(miroir.blocs().every((b) => b.definitif === 'signé par l’opérateur' && !b.entete.point));
  } finally { miroir.fermer(); }
});
