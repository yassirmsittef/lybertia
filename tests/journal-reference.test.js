// Le journal de référence v1 (SPECIFICATION-V2.md, § S10 et étape 2 du § 9) : un journal fabriqué AVANT le chantier S
// (tests/journaux/fabriquer-reference-v1.mjs, code du commit 41706e9), qui passe par toutes les familles d'actes. Le code
// d'aujourd'hui doit le rejouer et retrouver, acte par acte, exactement les mêmes empreintes d'état : une règle ancienne
// ne change jamais. Aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';

const REFERENCE = JSON.parse(readFileSync(new URL('./journaux/reference-v1.json', import.meta.url), 'utf8'));
const { actes, empreintes } = REFERENCE;

test('le journal de référence v1 couvre toutes les familles d’actes', () => {
  assert.equal(actes.length, empreintes.length);
  const genres = new Set(actes.map((a) => (a.genre === 'acte' ? a.contenu.action : `(${a.genre})`)));
  for (const g of ['(config)', '(menage)', '(permis)', 'ouvrirSalon', 'inviter', 'repondreInvitation', 'proposerProjet', 'proposerTache', 'deciderTache',
    'poster', 'parlerLieu', 'effacerParole', 'proposer', 'voter', 'clore', 'ratifier', 'deciderEnConseil', 'renoncerGardien', 'commander', 'rendreAvis',
    'avancerChantier', 'depenserTresor', 'retirer']) assert.ok(genres.has(g), g);
  // Les actes privés n'y sont pas.
  assert.ok(!genres.has('ecrire') && !genres.has('signaler'));
  assert.ok(!JSON.stringify(actes).includes('hors du journal'));
});

// Une limite des règles 1, écrite ici (regard neuf sur l'ensemble) : leur entretien (entretienV1, src/pays.js) clôt les votes échus
// dans l'ordre où la base les lit, sans tri. Un miroir qui lit en ordre inverse (ordreInverse) s'écarte donc de ce journal à partir
// d'un ménage (l'acte n° 168), puis à chaque acte. Ce journal se rejoue seulement en ordre normal, ici et sur fichier ; l'épreuve de
// l'ordre inverse ne vaut qu'à partir des règles 2. Aucun pays réel n'est en règles 1, et trier changerait ce journal.
test('rejoué aujourd’hui, il redonne la même empreinte d’état après chaque acte, et reste en règles 1', () => {
  const miroir = creerRelais({ miroir: true });
  try {
    actes.forEach((a, i) => {
      miroir.rejouer(a);
      assert.equal(miroir.empreinteEtat(), empreintes[i], `acte n° ${a.id} (${a.genre === 'acte' ? a.contenu.action : a.genre})`);
    });
    assert.equal(miroir.regles(), 1);
    assert.equal(miroir.empreinteEtat(1), empreintes.at(-1));
    assert.equal(miroir.empreinte().version, 1);
  } finally { miroir.fermer(); }
});

test('un miroir redémarré au milieu du journal garde ses gardiens, et rejoue les actes du gardien qui suivent', () => {
  const d = mkdtempSync(join(tmpdir(), 'reference-'));
  const fichier = join(d, 'miroir.db');
  // On s'arrête juste avant une ratification du gardien.
  const coupe = actes.findIndex((a) => a.genre === 'acte' && a.contenu.action === 'ratifier');
  assert.ok(coupe > 10);
  let miroir = creerRelais({ fichier, miroir: true });
  for (const a of actes.slice(0, coupe)) miroir.rejouer(a);
  miroir.fermer();
  // Relancé sans aucun gardien dans sa configuration : il les retrouve dans l'état (S3, gardiensEnVigueur).
  miroir = creerRelais({ fichier, miroir: true });
  try {
    actes.slice(coupe).forEach((a, i) => { miroir.rejouer(a); assert.equal(miroir.empreinteEtat(), empreintes[coupe + i], `acte n° ${a.id}`); });
  } finally { miroir.fermer(); }
});

test('règles 1 : après la renonciation, une source relancée avec une autre clé de gardien ne la fait pas gardien', () => {
  const d = mkdtempSync(join(tmpdir(), 'reference-'));
  const fichier = join(d, 'pays.db');
  const miroir = creerRelais({ fichier, miroir: true });
  for (const a of actes) miroir.rejouer(a);
  const config = actes.filter((a) => a.genre === 'config').at(-1).contenu;
  miroir.fermer();
  // Le journal ancien a accepté un gardien ajouté après la renonciation (règles 1) : il le reste. Mais la source d'aujourd'hui
  // n'en ajoute plus.
  const autre = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
  const heure = actes.at(-1).le + 3_600_000;
  const source = creerRelais({ fichier, horloge: () => heure, gardiens: [...config.gardiens, autre] });
  try {
    assert.equal(source.gardien(config.gardiens[1]), true);
    assert.equal(source.gardien(autre), false);
    const derniere = source.lireJournal(actes.length - 1).filter((a) => a.genre === 'config').at(-1)?.contenu;
    assert.ok(!derniere || !derniere.gardiens.includes(autre));
  } finally { source.fermer(); }
});
