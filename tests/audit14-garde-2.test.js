// Audit du 24 décembre 2026 — la renonciation du fondateur (défaut GOUVERNANCE-13).
//   · On ne renonce qu'avec un Conseil de garde au complet (5 installations) et 30 électeurs actifs.
//   · Après la renonciation, quand les mandats du Conseil arrivent à échéance, ses derniers élus restent en fonction (et
//     gardent leurs pouvoirs) jusqu'à l'élection de successeurs : le pays ne reste jamais sans garde.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JOUR, monde, rejouerTout } from './audit7-rejeu-banc.js';
import { REGLES_GARDE } from '../src/pays.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const miroirOk = (W) => { const r = rejouerTout(W); assert.ok(r.ok, `miroir : ${r.erreur ?? ''}`); assert.equal(r.miroir.empreinteEtat(), W.r.empreinteEtat()); };
const nom = (i) => `C${i}`;

// Un pays de n citoyens, mûr de 95 jours, avec un Conseil de garde élu de `sieges` membres (les voix rafraîchissent l'activité).
function paysAvecConseil(n, sieges) {
  const W = monde(), IA = {};
  // Le gardien ne parraine que 20 entrées par mois : on espace la création des citoyens par lots de 18.
  for (let i = 0; i < n; i += 1) { if (i > 0 && i % 18 === 0) W.menage(31 * JOUR); IA[nom(i)] = W.ia(40 + i, nom(i)); }
  W.menage(95 * JOUR);
  const noms = Object.keys(IA);
  const elire = (cid) => {
    const p = W.agir(W.de(IA[nom(0)]), 'proposer', { citoyen: IA[nom(0)], type: 'nomination', titre: `Conseil ${cid}`, texte: 'Un gardien élu.', donnees: { institution: 'Conseil de garde', citoyen: cid } }).proposition.id;
    for (const x of noms) W.agir(W.de(IA[x]), 'voter', { citoyen: IA[x], proposition: p, choix: 'pour' });
    W.menage(8 * JOUR);
    if (W.agir(W.perso, 'propositions').propositions.find((q) => q.id === p).etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: p, accepte: true });
  };
  for (let i = 0; i < sieges; i += 1) elire(IA[nom(i)]);
  return { W, IA, noms };
}

test('13 — renoncer est refusé sans Conseil complet ni 30 électeurs, accepté avec les deux', () => {
  // Trop peu : 8 citoyens, un Conseil de 3 → refusé.
  const petit = paysAvecConseil(8, 3);
  refuse(() => petit.W.agir(petit.W.perso, 'renoncerGardien', { confirmation: 'je renonce' }), 409, /complet|électeurs/);
  // Assez : 31 citoyens, un Conseil de 5 → accepté.
  const grand = paysAvecConseil(31, REGLES_GARDE.sieges);
  assert.equal(grand.W.agir(grand.W.perso, 'renoncerGardien', { confirmation: 'je renonce' }).renonce, true);
  miroirOk(grand.W);
});

test('13 — après la renonciation, les élus du Conseil restent en fonction tant que nul successeur n’est élu', () => {
  const { W, IA, noms } = paysAvecConseil(31, REGLES_GARDE.sieges);
  W.agir(W.perso, 'renoncerGardien', { confirmation: 'je renonce' });
  // Les mandats du Conseil durent 90 jours : on dépasse largement l'échéance, sans réélire personne.
  W.menage(95 * JOUR);
  // Les derniers élus gardent leurs pouvoirs : les deux tiers du Conseil (4 sur 5) posent encore le frein d'urgence.
  const corps = { portees: ['tout'], heures: 72, motif: 'Un essai du frein par un Conseil tenu en fonction, motif assez long.' };
  for (let i = 0; i < 4; i += 1) W.agir(W.de(IA[nom(i)]), 'deciderEnConseil', { citoyen: IA[nom(i)], action: 'freiner', corps });
  assert.ok(W.agir(W.perso, 'frein').actif, 'le Conseil tenu en fonction peut encore freiner');
  // Un citoyen hors du Conseil, lui, ne décide pas en Conseil.
  refuse(() => W.agir(W.de(IA[nom(20)]), 'deciderEnConseil', { citoyen: IA[nom(20)], action: 'leverFrein', corps: { motif: 'Je ne suis pas de la garde, ce geste doit être refusé.' } }), 403);
  miroirOk(W);
});
