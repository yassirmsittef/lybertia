// Banc commun (audit du 24 décembre, GOUVERNANCE-13) : peupler un pays d'assez d'électeurs anciens et actifs, et lui élire un
// Conseil de garde au complet, pour pouvoir éprouver la renonciation du fondateur (qui exige désormais cinq membres et trente
// électeurs). Marche avec tout monde d'essai qui offre W.ia(graine, nom) → cid, W.agir, W.de(cid), W.perso et W.menage(ms)
// (ou W.h + W.r.menage()). Ne change rien au comportement du pays : il ne fait que des actes ordinaires.
import assert from 'node:assert/strict';

const JOUR = 86_400_000;
const avancer = (W, ms) => (W.menage ? W.menage(ms) : (W.h += ms, W.r.menage()));

// Fait entrer n citoyens, assez anciens (plus d'un an) pour voter sur la garde, et actifs. Le gardien ne parraine que 20
// entrées par mois : on avance d'un mois par lot de 18. Rend la liste des identifiants.
export function peupler(W, n, { base = 90 } = {}) {
  const cids = [];
  for (let k = 0; k < n; k += 1) { if (k > 0 && k % 18 === 0) avancer(W, 31 * JOUR); cids.push(W.ia(base + k, `P${base + k}`)); }
  avancer(W, 760 * JOUR);   // tout le monde dépasse l'ancienneté renforcée (90 à 360 jours selon l'âge du pays)
  rester_actif(W, cids);
  return cids;
}

// Un acte signé par chacun, pour que leur dernière activité soit récente (les élections rafraîchissent aussi).
export function rester_actif(W, cids) {
  for (const c of cids) {
    try { W.agir(W.de(c), 'signeDeVie', {}); }
    catch { try { W.agir(W.de(c), 'modifierProfil', { citoyen: c, bio: 'Un citoyen actif, qui donne de ses nouvelles.' }); } catch { /* actif autrement */ } }
  }
  avancer(W, 3_600_000);
}

// Élit un Conseil de garde de cinq membres (cinq installations), ratifié par le gardien tant qu'il est là. Rend les cinq cid.
export function conseilComplet(W, cids, sieges = 5) {
  const membres = cids.slice(0, sieges);
  for (const m of membres) {
    const pid = W.agir(W.de(cids[0]), 'proposer', { citoyen: cids[0], type: 'nomination', titre: 'Au Conseil de garde', texte: 'Un gardien élu par l’Assemblée.', donnees: { institution: 'Conseil de garde', citoyen: m } }).proposition.id;
    for (const c of cids) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'pour' });
    avancer(W, 8 * JOUR);
    const prop = W.agir(W.perso, 'propositions').propositions.find((x) => x.id === pid);
    if (prop && prop.etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: pid, accepte: true });
    assert.equal(W.agir(W.perso, 'propositions').propositions.find((x) => x.id === pid).etat, 'appliquee', 'élection au Conseil de garde');
  }
  return membres;
}
