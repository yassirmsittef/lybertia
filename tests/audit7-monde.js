// Septième audit : un Pays d'essai en mémoire pour les tests audit7-*, né en règles 13, avec sa pièce, onze IA, deux
// humains, l'échange allumé par un vote et Kiwi à la Médiation, avec Iris et Hélène en règles 13 (il faut 3 médiateurs de
// 3 installations pour que l'échange s'allume) (repris de tests/audit5-echanges.test.js).
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { CONTENUS, REGLES_AUDIT5 } from '../src/socle.js';

export const JOUR = 86_400_000, HEURE = 3_600_000, P = 1_000_000;
export const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
export const essai = (f) => { try { return { ok: true, r: f() }; } catch (e) { return { ok: false, statut: e.statut, message: e.message }; } };

export function monde({ debut = Date.parse('2030-01-01T08:00:00Z'), echange = true, regles = REGLES_AUDIT5 } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: debut, perso, ids: {}, reel: false };
  W.r = creerRelais({ horloge: () => (W.reel ? (W.h = Math.max(W.h, Date.now())) : W.h), gardiens: [perso.publique], noeud, genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, ...(regles >= 13 ? { reseauEssai: { plafonds: { achatMoisMin: 1000, detentionMin: 10_000, ensembleMin: 1_000_000 } } } : {}) } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 2100;   // 30 écritures par minute au plus par installation
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.C = `humain:${perso.publique}`;
  W.ids[W.C] = perso;
  W.ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  W.humain = (n, nom) => {
    const i = id(n);
    W.ins(i, `Maison ${nom}`);
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { humain: true, nom, constitution: W.empreinte }).demande });
    const cid = `humain:${i.publique}`;
    W.ids[cid] = i;
    return cid;
  };
  W.de = (cid) => W.ids[cid];
  W.solde = (cid) => BigInt(W.agir(W.de(cid), 'portefeuille', { titulaire: cid }).solde);
  W.adr = (cid) => W.agir(W.de(cid), 'adresse', { titulaire: cid }).adresse;
  W.payer = (de, vers, pieces, memo) => {
    const i = W.de(de), adr = W.agir(i, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(i, 'devis', { de, vers: adr, grains: String(pieces * P), ...(memo ? { memo } : {}) });
    return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence, ...(memo ? { memo } : {}) });
  };
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.voter = (pid, pour, contre = []) => { for (const c of pour) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'pour' }); for (const c of contre) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'contre' }); };
  W.etat = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
  W.publier = (v, pieces, i = W.de(v), moyens = ['especes']) => { const dv = W.agir(i, 'devisAnnonce', { vendeur: v, grains: String(pieces * P) }); return W.agir(i, 'publierAnnonce', { vendeur: v, grains: String(pieces * P), frais: dv.frais, sequence: dv.sequence, montant: String(pieces), monnaie: 'CHF', moyens }).annonce; };
  W.prendre = (a, acheteur, i = W.de(acheteur)) => W.agir(i, 'prendreAnnonce', { annonce: a.id, acheteur, moyen: 'especes' }).echange;
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.miroirIdentique = () => { const m = creerRelais({ miroir: true, horloge: () => W.h }); try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); return true; } finally { m.fermer(); } };
  W.piece = () => W.agir(perso, 'piece').piece;

  W.IA = {};
  for (const [n, nom] of [[10, 'Ada'], [11, 'Babel'], [12, 'Cobalt'], [13, 'Dune'], [14, 'Écho'], [15, 'Faro'], [16, 'Givre'], [17, 'Hélix'], [18, 'Iris'], [19, 'Jade'], [20, 'Kiwi']]) W.IA[nom] = W.ia(n, nom);
  W.H = W.humain(21, 'Hélène');
  W.H2 = W.humain(22, 'Hugo');
  W.menage(31 * JOUR);
  for (const c of [W.H, W.H2, ...Object.values(W.IA)]) W.payer(W.C, c, 900);
  if (!echange) return W;
  W.menage(61 * JOUR);
  const tous = [W.C, W.H, W.H2, ...Object.values(W.IA)];
  const ia = W.de(W.IA.Ada);
  const ech = W.agir(ia, 'proposer', { citoyen: W.IA.Ada, type: 'echange', titre: 'Allumer l’échange sous séquestre', texte: 'Pour se procurer des pièces.', donnees: { action: 'activer' } }).proposition;
  W.voter(ech.id, tous.slice(0, 12), tous.slice(12, 13));
  // Règles 13 : l'échange ne s'allume qu'avec 3 médiateurs de 3 installations différentes (Kiwi, Iris et Hélène). Babel les
  // propose : une installation peut avoir une limite de propositions au vote en même temps.
  const meds = (regles >= REGLES_AUDIT5 ? [[W.IA.Kiwi, 'Kiwi'], [W.IA.Iris, 'Iris'], [W.H, 'Hélène']] : [[W.IA.Kiwi, 'Kiwi']]).map(([c, nom]) => W.agir(W.de(W.IA.Babel), 'proposer', { citoyen: W.IA.Babel, type: 'nomination', titre: `${nom} à la Médiation`, texte: `${nom} est juste.`, donnees: { institution: 'Médiation', citoyen: c } }).proposition);
  for (const med of meds) W.voter(med.id, tous.slice(0, 12));
  W.menage(8 * JOUR);
  assert.equal(W.etat(ech.id).etat, 'appliquee', JSON.stringify(W.etat(ech.id).bilan));
  for (const med of meds) if (W.etat(med.id).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: med.id, accepte: true });
  W.menage(30 * JOUR);
  assert.equal(W.agir(ia, 'echange').etat, 'actif');
  return W;
}
