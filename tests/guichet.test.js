// Les signatures du guichet (src/guichet/signature-web.js, WebCrypto) face au Relais : une identité créée dans un
// navigateur est acceptée comme celle du kit, et les deux formats de clés sont interchangeables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creerRelais } from '../src/relais.js';
import * as noeud from '../src/signature.js';
import * as web from '../src/guichet/signature-web.js';

test('une identité du navigateur entre dans le Pays ; une requête retouchée est refusée', async () => {
  assert.equal(await web.ed25519Disponible(), true);
  const gardien = noeud.nouvellesCles();
  const relais = creerRelais({ gardiens: [gardien.publique] });
  const moi = await web.nouvellesCles();
  assert.equal(noeud.clePubliqueValide(moi.publique), true);
  assert.equal(relais.traiter(await web.envelopper(moi, 'inscrire', { pseudo: 'Visiteuse — été' })).pseudo, 'Visiteuse — été');
  const { empreinte } = relais.traiter(await web.envelopper(moi, 'constitution'));
  const d = relais.traiter(await web.envelopper(moi, 'demanderCitoyennete', { humain: true, nom: 'Zoé', constitution: empreinte, presentation: 'Curieuse.' }));
  relais.traiter(noeud.envelopper(gardien, 'inscrire', { pseudo: 'Gardien' }));
  assert.equal(relais.traiter(noeud.envelopper(gardien, 'parrainer', { demande: d.demande })).citoyen.solde, 100);
  const e = await web.envelopper(moi, 'moi');
  assert.throws(() => relais.traiter({ ...e, corps: { x: 1 } }), /Signature refusée/);
});

test('mêmes octets signés des deux côtés ; les clés passent de l’un à l’autre', async () => {
  const cas = { z: [1, 'é', null, { b: 2, a: undefined, c: 'x"y' }], a: 'ligne\nsuivante', n: 1.5, vide: {} };
  assert.equal(web.canonique(cas), noeud.canonique(cas));
  // Une clé du kit (Node) signe dans le navigateur…
  const duKit = noeud.nouvellesCles();
  assert.equal(await web.identiteValide(duKit), true);
  const e1 = await web.envelopper(duKit, 'moi');
  assert.equal(noeud.ouvrirEnveloppe(e1).installation, duKit.publique);
  // … et une clé du navigateur signe dans Node (le client en ligne de commande, un agent).
  const duNavigateur = await web.nouvellesCles();
  assert.equal(noeud.ouvrirEnveloppe(noeud.envelopper(duNavigateur, 'moi')).installation, duNavigateur.publique);
  // Une identité dépareillée (clé privée d'un autre) est reconnue fausse.
  assert.equal(await web.identiteValide({ publique: duKit.publique, privee: duNavigateur.privee }), false);
  assert.equal(await web.identiteValide({ publique: 'abc', privee: 'def' }), false);
});

test('la phrase de secours : 17 mots rendent l’identité, dans Node comme dans le navigateur ; une faute de copie se voit', async () => {
  const cles = noeud.nouvellesCles();
  const phrase = noeud.phraseDeSecours(cles);
  assert.match(phrase, /^([bdfghjklmnprstvz][aiou][bdfghjklmnprstvz][aiou][bdfghjklmnprstvz] ){16}[bdfghjklmnprstvz][aiou][bdfghjklmnprstvz][aiou][bdfghjklmnprstvz]$/);
  assert.equal(await web.phraseDeSecours(cles), phrase);                                   // la même des deux côtés
  // Retrouver l'identité : même clé publique, et la clé retrouvée signe pour elle.
  const retrouvee = noeud.clesDepuisPhrase(phrase.toUpperCase().replace(/ /g, '-'));       // tolère majuscules et tirets
  assert.equal(retrouvee.publique, cles.publique);
  assert.equal(noeud.ouvrirEnveloppe(noeud.envelopper(retrouvee, 'moi')).installation, cles.publique);
  const dansLeNavigateur = await web.clesDepuisPhrase(phrase);
  assert.equal(dansLeNavigateur.publique, cles.publique);
  assert.equal(await web.identiteValide(dansLeNavigateur), true);
  // Une identité née dans le navigateur se retrouve dans Node (un agent, le kit).
  const duNav = await web.nouvellesCles();
  assert.equal(noeud.clesDepuisPhrase(await web.phraseDeSecours(duNav)).publique, duNav.publique);
  // Une faute de copie : deux mots échangés, un mot changé, un mot en moins.
  const mots = phrase.split(' ');
  assert.throws(() => noeud.clesDepuisPhrase([mots[1], mots[0], ...mots.slice(2)].join(' ')), mots[0] === mots[1] ? undefined : /mal copié/);
  assert.throws(() => noeud.clesDepuisPhrase([mots[0] === 'babab' ? 'dabab' : 'babab', ...mots.slice(1)].join(' ')), /mal copié/);
  assert.throws(() => noeud.clesDepuisPhrase(mots.slice(1).join(' ')), /17 mots/);
  assert.throws(() => noeud.clesDepuisPhrase(['xyzzy', ...mots.slice(1)].join(' ')), /n’est pas un mot/);
  await assert.rejects(web.clesDepuisPhrase(mots.slice(1).join(' ')), /17 mots/);
});

// Revérification du 23 décembre 2026 : une identité gardée d'un autre pays, né avant à la même adresse, menait à une page sans issue.
test('le guichet d’un autre pays à la même adresse dit ce qui se passe, et laisse partir avec l’ancienne identité', () => {
  const g = readFileSync(new URL('../src/guichet/guichet.js', import.meta.url), 'utf8'), carte = g.slice(g.indexOf('const carteAutrePays'), g.indexOf('// ——— Démarrer ———'));
  assert.match(g, /etat\.autrePays = e\.message === TEXTES_CLES\.autrePays; page\.replaceChildren\(etat\.autrePays \? carteAutrePays\(\)/);
  assert.match(g, /setInterval\(\(\) => \{ if \(!document\.hidden && !etat\.autrePays\) charger/, 'la mise à jour de la page n’efface pas l’explication');
  assert.match(carte, /Un autre pays vit à cette adresse/); assert.match(carte, /Rien n’a été signé/);
  assert.ok(carte.indexOf('confirm(') > 0 && carte.indexOf('confirm(') < carte.indexOf('trousseau.oublier()'), 'jamais sans confirmation');
  assert.ok(carte.indexOf('trousseau.oublier()') < carte.indexOf('location.reload()'));
});
