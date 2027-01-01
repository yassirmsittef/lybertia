// Le journal de référence en règles 9 (la pièce durable, première partie) : fabriqué une fois par
// tests/journaux/fabriquer-reference-v9.mjs, avec le code qui a construit ces règles. Toute version suivante doit le
// rejouer et retrouver, acte par acte, exactement les mêmes racines d'état et les mêmes blocs : la genèse 94/5/1 et le Fonds
// (d'avant D31 : un réseau neuf n'en a plus, mais ce réseau d'essai, né avec, se rejoue toujours à l'identique),
// les libérations du séquestre « fondateur », la clé de secours, une cassure prouvée et le régime d'exception.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerRelais } from '../src/relais.js';
import { REGLES_DURABLE } from '../src/socle.js';

const { actes, empreintes } = JSON.parse(readFileSync(new URL('./journaux/reference-v9.json', import.meta.url), 'utf8'));

test('rejoué deux fois, le journal des règles 9 redonne la même racine après chaque acte, et les mêmes blocs', () => {
  assert.equal(actes.length, empreintes.length);
  const genres = new Set(actes.map((a) => (a.genre === 'acte' ? a.contenu.action : `(${a.genre})`)));
  for (const g of ['(genese)', '(menage)', '(bloc)', 'inscrire', 'depenserTresor', 'depenserFonds', 'transferer', 'preuveCassure', 'voter', 'lierCle', 'contesterLiaison', 'parlerLieu']) assert.ok(genres.has(g), g);
  assert.equal(actes[0].contenu.regles, REGLES_DURABLE);
  assert.ok(actes.some((a) => a.genre === 'acte' && a.contenu.secours), 'une enveloppe porte la clé de secours');
  for (const ordreInverse of [false, true]) {
    const miroir = creerRelais({ miroir: true, ordreInverse });
    try {
      actes.forEach((a, i) => {
        miroir.rejouer(a);
        assert.equal(miroir.empreinteEtat(), empreintes[i], `acte n° ${a.id} (${a.genre === 'acte' ? a.contenu.action : a.genre})`);
      });
      assert.equal(miroir.regles(), REGLES_DURABLE);
      assert.equal(miroir.blocs().length, actes.filter((a) => a.genre === 'bloc').length);
      const p = miroir.piece().piece;
      assert.equal(BigInt(p.tresor) + BigInt(p.fonds) + BigInt(p.sequestre) + BigInt(p.circulation), 10n ** 15n);
    } finally { miroir.fermer(); }
  }
});
