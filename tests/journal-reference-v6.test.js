// Le journal de référence en règles 6 (étapes 9 et 10) : un journal fabriqué AVANT les règles 7 et 8
// (tests/journaux/fabriquer-reference-v6.mjs, code du commit b6666ad) : la pièce, des transferts, des blocs, des corps libres
// (composé, porté, rétabli), un nœud déclaré et attesté, des points de contrôle révélés par la source, des ménages. Le code
// d'aujourd'hui doit le rejouer et retrouver, acte par acte, exactement les mêmes racines d'état, et les mêmes blocs : la
// terre et les améliorations financées n'ont rien changé aux règles 5 et 6.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerRelais } from '../src/relais.js';
import { REGLES_RESEAU } from '../src/socle.js';

const { actes, empreintes } = JSON.parse(readFileSync(new URL('./journaux/reference-v6.json', import.meta.url), 'utf8'));

test('rejoué aujourd’hui, le journal des règles 6 redonne la même racine après chaque acte, et les mêmes blocs', () => {
  assert.equal(actes.length, empreintes.length);
  const genres = new Set(actes.map((a) => (a.genre === 'acte' ? a.contenu.action : `(${a.genre})`)));
  for (const g of ['(genese)', '(menage)', '(bloc)', '(revelation)', 'transferer', 'composerCorps', 'retablirCorps', 'declarerNoeud', 'attesterNoeud', 'parlerLieu', 'fonderLieu']) assert.ok(genres.has(g), g);
  const miroir = creerRelais({ miroir: true, ordreInverse: true });
  try {
    actes.forEach((a, i) => {
      miroir.rejouer(a);
      assert.equal(miroir.empreinteEtat(), empreintes[i], `acte n° ${a.id} (${a.genre === 'acte' ? a.contenu.action : a.genre})`);
    });
    assert.equal(miroir.regles(), REGLES_RESEAU);
    assert.equal(miroir.blocs().length, actes.filter((a) => a.genre === 'bloc').length);
    assert.ok(miroir.blocs().some((b) => b.entete.point));
  } finally { miroir.fermer(); }
});
