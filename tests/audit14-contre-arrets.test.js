// Contre-audit du huitième audit (25 décembre 2026) : les arrêts de la source. Chaque trou de plus de deux heures compte, et non le plus long seulement ;
// les demandes de service et les liaisons de clé attendent aussi ; un miroir refuse un arrêt inventé, et dit un arrêt que la source a tu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonique } from '../src/canonique.js';
import { clesPieges } from '../src/pieges.js';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { G, HEURE, JOUR, id, pays, seRejoue } from './audit14-monnaie-banc.js';

const neuf = (o = {}) => { const W = pays({ noms: ['Ada', 'Bea', 'Cid'], riches: ['Ada'], ...o }); W.h += HEURE; W.r.menage(); return W; };

test('deux arrêts avant un même ménage : le vote recule des deux ; une demande de service aussi', () => {
  const W = neuf(), { Ada, Bea } = W.IA;
  const vote = W.proposer('libre', 'Un vote', {}, Ada), fin = W.proposition(vote).cloture;
  const d = W.agir(W.de(Ada), 'publierDemande', { par: Ada, titre: 'Traduire', description: 'Une page.', cherche: 'tous', budget: G(5) }).demande;
  W.h += 4 * JOUR; W.agir(W.de(Bea), 'voter', { citoyen: Bea, proposition: vote, choix: 'pour' });
  W.h += HEURE; W.agir(W.de(W.IA.Cid), 'voter', { citoyen: W.IA.Cid, proposition: vote, choix: 'pour' });   // une heure n'est pas un arrêt
  W.h += 6 * JOUR; W.r.menage({ direct: true });
  const recule = (W.proposition(vote).cloture - fin) / JOUR;
  assert.ok(Math.abs(recule - 10) < 0.01, `${recule} jours`);
  assert.deepEqual(W.archives().map((x) => /s’est arrêté (\d+) heures/.exec(x)?.[1]).filter(Boolean).sort(), ['144', '96']);
  const lue = () => W.r.pays.rubrique('demandes', {}).demandes.find((x) => x.id === d.id);
  assert.ok(Math.abs(lue().expire - d.expire - 10 * JOUR) < HEURE);
  // Une heure avant sa fin, trois heures d'arrêt : elle est encore là.
  W.h = lue().expire - HEURE; W.r.menage();
  W.h += 3 * HEURE; W.r.menage({ direct: true });
  assert.equal(lue()?.etat, 'ouverte');
  seRejoue(W); W.r.fermer();
});

test('en régime d’exception, une nouvelle clé attend trente jours de pays ouvert : l’arrêt laisse au titulaire le temps de contester', () => {
  const piege = id(15), W = neuf({ attendre: 0, genese: { reseauEssai: { pieges: { ...clesPieges(), 'ml-dsa-65': piege.publiquePq } } } }), ada = W.de(W.IA.Ada), bea = W.de(W.IA.Bea);
  const lire = (i, o = {}) => W.r.traiter(N.envelopperV2(i, W.reseau, 'moi', {}, { maintenant: (W.h += 2500), secours: true, ...o })).cle;
  const signature = N.signerHybride(piege, N.DOMAINES.cassure, { reseau: W.reseau, algorithme: 'ml-dsa-65', par: bea.publique }).signature_pq, contenus = { preuve: { signature } };
  assert.equal(W.r.traiter(N.envelopperV2(bea, W.reseau, 'preuveCassure', { algorithme: 'ml-dsa-65' }, { maintenant: (W.h += 2500), contenus }), { contenus }).regimeException, true);
  const avant = lire(ada), K = N.avecClePq(ada, new Uint8Array(32).fill(0x44));
  assert.equal(W.r.traiter(N.envelopperV2(K, W.reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: K.publiquePq, rang: avant.rang + 1, precedente: avant.empreinte }, { maintenant: (W.h += 2500), precedente: ada, secours: true })).differee, true);
  W.h += HEURE; W.r.menage();
  W.h += 20 * JOUR; W.r.menage({ direct: true });   // la source était arrêtée
  W.menage(12 * JOUR);
  assert.equal(lire(ada).rang, avant.rang, 'douze jours de pays ouvert seulement');
  W.menage(19 * JOUR);
  assert.equal(lire(K).empreinte, K.cle);
  W.r.fermer();
});

test('un miroir refuse un arrêt que le journal ne montre pas ; un arrêt tu, il le voit et le dit', () => {
  const W = neuf({ riches: [], attendre: 0 }), actes = W.journal(), d = actes.at(-1), dm = actes.filter((x) => x.genre === 'menage').at(-1);
  // La source ment avec sa vraie clé : l'acte est bien signé.
  const essayer = (trou, contenu) => {
    const m = creerRelais({ miroir: true }); for (const a of actes) m.rejouer(a);
    assert.equal(m.arretTu(), null);
    const a = { id: d.id + 1, le: dm.le + trou, genre: 'menage', contenu, precedent: d.empreinte };
    a.empreinte = createHash('sha256').update(canonique(a)).digest('hex');
    a.signature_source = N.signerHybride(W.noeud, N.DOMAINES.acteSource, { reseau: W.reseau, genre: a.genre, contenu: a.contenu, precedent: a.precedent });
    try { m.rejouer(a); return m.arretTu(); } catch (e) { return e.message; } finally { m.fermer(); }
  };
  const invente = 'Ce ménage dit un arrêt que le journal ne montre pas.';
  assert.equal(essayer(HEURE, { arret: true }), invente);
  assert.equal(essayer(2 * HEURE, { arret: true }), invente);
  assert.equal(essayer(5 * HEURE, { arret: false }), invente);
  assert.equal(essayer(5 * HEURE, { arret: true, heures: 5 }), invente);
  assert.equal(essayer(2 * HEURE + 1, { arret: true }), null);
  assert.equal(essayer(HEURE, null), null);
  assert.deepEqual(essayer(5 * HEURE, null), { acte: d.id + 1, heures: 5 });
  W.r.fermer();
});
