// Huitième audit, contre-vérification des clés (CONTRE-CLES-1, 3 et 4) : deux onglets, une phrase à laquelle il manque un mot, et un
// paiement douteux recommencé le lendemain.
import test from 'node:test';
import assert from 'node:assert/strict';
import { avancer, inscrits, paysAvecPieces, porte, rate } from './audit14-cles-banc.js';
import { contientPhrase } from '../src/porte.js';
import { phraseV2 } from '../src/signature-pq.js';
import { TEXTE_AUTRE_ONGLET, creerTrousseau, magasinMemoire } from '../src/guichet/cles-web.js';

const sante = async () => ({ reseau: 'pays-essai-onglets', cles: true, regles: 13 });
const onglet = (magasin) => creerTrousseau({ magasin, envoyer: async () => { throw Object.assign(new Error('pas ici'), { statut: 403 }); }, sante, pq: true });

test('deux onglets : l’identité et la phrase du premier survivent à tout ce que fait le second', async () => {
  const magasin = magasinMemoire(), A = onglet(magasin), B = onglet(magasin);
  await A.charger(); await B.charger();
  const { phrase } = await A.nouvelle(), laSienne = A.identite().publique;
  const refuse = (f) => assert.rejects(f, (e) => e.message === TEXTE_AUTRE_ONGLET && e.statut === 409);
  await refuse(B.nouvelle()); await refuse(B.depuisPhrase(phraseV2(new Uint8Array(32).fill(9))));
  await B.oublier({ laMienne: true });   // ce que fait la page après ce refus
  assert.equal((await magasin.lire('identite')).publique, laSienne);
  const C = onglet(magasin); await C.charger();
  assert.equal((await C.phraseANoter()).phrase, phrase, 'l’onglet rouvert montre encore la phrase');
  // Revenir ici avec la même identité reste possible, et partir l’efface vraiment.
  await B.depuisPhrase(phrase); assert.equal(B.identite().publique, laSienne);
  await C.oublier(); assert.equal(await magasin.lire('identite'), undefined);
  // Un onglet resté ouvert, qui part après coup, n’emporte pas l’identité créée depuis.
  const { phrase: neuve } = await C.nouvelle(); await A.oublier();
  assert.equal((await magasin.lire('identite')).publique, C.identite().publique); assert.equal((await C.phraseANoter()).phrase, neuve);
  // Une identité d’un autre pays, que cette page n’a pas chargée : « Partir de cet appareil » l’efface bien.
  const D = onglet(magasin); await D.oublier(); assert.equal(magasin.brut.has('identite') || magasin.brut.has('phrase'), false);
});

test('une phrase où un mot manque, ou est mal copié, est arrêtée aussi ; un texte ordinaire passe', () => {
  const mots = phraseV2(new Uint8Array(32).fill(3)).split(' ');
  const sans = mots.filter((_, i) => i !== 6), faux = mots.map((m, i) => (i === 6 ? 'bidab' : m));
  for (const l of [mots, sans, faux]) assert.equal(contientPhrase({ texte: [`voici : ${l.join(', ')}.`] }), true, l.join(' '));
  assert.equal(contientPhrase({ texte: mots.slice(0, 16).join(' ') }), false);
  assert.equal(contientPhrase({ texte: 'Le bateau part demain, et nous parlerons du prix du pain avec tous ceux qui le veulent bien, au port, à midi.' }), false);
});

test('un paiement dont la réponse s’est perdue ne part pas une seconde fois le lendemain, même après un autre paiement', async () => {
  const P = await paysAvecPieces(['Ada', 'Bao']);
  let perd = true; const p = await porte(P.base, (q, rep) => { if (perd && q.action === 'transferer') rep.coupe = true; });
  try {
    const bao = (await P.main('Bao')).cit, n = inscrits(P, 'transferer'), payer = (montant, relais = P.base) => P.kit('Ada', relais).utiliser('pays_payer', { vers: bao, montant });
    assert.match((await rate(() => payer('4', p.adresse))).message, /en suspens/); perd = false;
    avancer(25 * 3_600_000); await payer('1');
    assert.match((await rate(() => payer('4')))?.message ?? 'PAYÉ DEUX FOIS', /DÉJÀ été inscrit/);
    assert.equal(inscrits(P, 'transferer') - n, 2);
    await payer('4'); assert.equal(inscrits(P, 'transferer') - n, 3, 'voulu une seconde fois : il part');
  } finally { await p.fermer(); await P.s.fermer(); }
});
