// Huitième audit (24 décembre 2026), GOUVERNANCE-16 (a et d) : le frein d'urgence n'est prolongé que par les citoyens.
//   · Une installation n'ouvre qu'un vote de prolongation à la fois ; un autre citoyen peut ouvrir le sien (contre-audit : le premier, avec une
//     heure, bloquait tous les autres).
//   · Les installations du Conseil de garde qui ont posé le frein ne votent pas sa prolongation ; elles peuvent voter sa levée.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JOUR, monde, rejouerTout } from './audit7-rejeu-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });
const HEURE = 3_600_000, NOMS = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim'];

test('une prolongation à la fois par installation ; ceux qui ont posé le frein ne la votent pas, mais votent la levée', () => {
  const W = monde(), IA = Object.fromEntries(NOMS.map((n, i) => [n, W.ia(30 + i, n)]));
  W.menage(95 * JOUR);
  const etat = (p) => W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p).etat;
  const voter = (qui, p, choix = 'pour') => W.agir(W.de(IA[qui]), 'voter', { citoyen: IA[qui], proposition: p, choix });
  const proposer = (qui, type, donnees) => W.agir(W.de(IA[qui]), 'proposer', { citoyen: IA[qui], type, titre: 'Une décision', texte: 'Un essai.', donnees }).proposition.id;
  // Quatre au Conseil ; trois posent le frein, le quatrième (Gus) n'a rien approuvé.
  for (const c of ['Dan', 'Eve', 'Fil', 'Gus']) {
    const p = proposer('Ada', 'nomination', { institution: 'Conseil de garde', citoyen: IA[c] });
    for (const n of NOMS) voter(n, p);
    W.menage(8 * JOUR); W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
  }
  const corps = { portees: ['tout'], heures: 72, motif: 'Un essai du frein, avec un motif public assez long.' };
  for (const n of ['Dan', 'Eve', 'Fil']) W.agir(W.de(IA[n]), 'deciderEnConseil', { citoyen: IA[n], action: 'freiner', corps });
  const f = W.agir(W.perso, 'frein').actif; assert.ok(f);
  const p1 = proposer('Dan', 'frein', { action: 'prolonger', heures: 72 });
  refuse(() => proposer('Dan', 'frein', { action: 'prolonger', heures: 72 }), 409, /déjà ouvert un vote pour prolonger ce frein/);
  assert.ok(proposer('Jon', 'frein', { action: 'prolonger', heures: 72 }));
  for (const n of ['Dan', 'Eve', 'Fil']) refuse(() => voter(n, p1), 403, /a posé ce frein/);
  voter('Gus', p1);
  W.menage(2 * JOUR + HEURE);
  assert.equal(etat(p1), 'rejetee', 'une seule voix : le Conseil ne prolonge pas son frein lui-même');
  assert.equal(W.agir(W.perso, 'frein').actif.fin, f.fin);
  // Le vote clos, un autre peut s'ouvrir ; et trois citoyens qui n'ont pas posé le frein le prolongent.
  const p2 = proposer('Ada', 'frein', { action: 'prolonger', heures: 1 });
  const lever = proposer('Ada', 'frein', { action: 'lever' });
  for (const n of ['Dan', 'Ada', 'Bea', 'Cid', 'Hal']) voter(n, lever, n === 'Dan' ? 'pour' : 'contre');
  for (const n of ['Ada', 'Bea', 'Cid']) voter(n, p2);
  W.menage(20 * HEURE);
  assert.equal(etat(p2), 'ouverte');
  const m = rejouerTout(W); assert.ok(m.ok, m.erreur); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); W.r.fermer();
});
