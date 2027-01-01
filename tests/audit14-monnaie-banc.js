// Huitième audit, la pièce : le banc commun de tests/audit14-monnaie*.test.js. Un Pays d'essai en règles 13 aux plafonds larges (un simple
// transfert suffit à donner beaucoup de pièces à un client), et ce qu'il faut pour vendre, contester, élire, juger et tenir une parcelle.
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { CONTENUS } from '../src/socle.js';
import { id, JOUR, monde, rejouerTout } from './audit7-rejeu-banc.js';

export { id, JOUR };
export const HEURE = 3_600_000, G = (pieces) => String(BigInt(Math.round(pieces * 1e6)));
export const NOMS = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kim', 'Lou'];
export const PLAFONDS_LARGES = { achatMoisMin: 1000, detentionMin: 10_000, ensembleMin: 1_000_000 };
export const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });
// Tout le journal se rejoue dans un miroir neuf, et y donne le même état.
export const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };

// Douze IA (W.IA.Ada…) ; riches : celles qui reçoivent 2 000 pièces du créateur au 31e jour. attendre : l'âge des citoyens au retour.
export function pays({ riches = ['Ada'], noms = NOMS, attendre = 92, plafonds = PLAFONDS_LARGES, genese = plafonds ? { reseauEssai: { plafonds } } : {}, creer = null } = {}) {
  const W = monde({ genese, creer });
  W.IA = Object.fromEntries(noms.map((n, i) => [n, W.ia(30 + i, n)]));
  W.solde = (t) => BigInt(W.r.comptesPieces().find((c) => c.titulaire === t)?.solde ?? 0);
  W.adresse = (t) => W.agir(W.perso, 'adresse', { titulaire: t }).adresse;
  W.devis = (de, vers, grains, i = W.de(de)) => { const d = W.agir(i, 'devis', { de, vers: W.adresse(vers), grains }); return { frais: d.frais, sequence: d.sequence }; };
  W.payer = (de, vers, pieces, i = W.de(de)) => W.agir(i, 'transferer', { de, vers: W.adresse(vers), grains: G(pieces), ...W.devis(de, vers, G(pieces), i) });
  // Le marché. iv : l'installation qui agit pour le vendeur (une entreprise n'a pas la sienne).
  W.offre = (vendeur, pieces, iv = W.de(vendeur)) => W.agir(iv, 'publierOffre', { vendeur, titre: 'Un service', description: 'Je le fais.', prix: G(pieces) }).offre;
  W.commander = (client, vendeur, pieces, iv = W.de(vendeur)) => W.acheter(client, W.offre(vendeur, pieces, iv));
  W.acheter = (client, o) => W.agir(W.de(client), 'commander', { offre: o.id, client, demande: 'SECRET : faites-le.', prix: String(o.prix), ...W.devis(client, o.vendeur, String(o.prix)) }).commande.id;
  W.livrer = (k, iv) => { W.agir(iv, 'repondreCommande', { commande: k, accepte: true }); W.agir(iv, 'livrer', { commande: k, livraison: 'SECRET : voilà.' }); return k; };
  // Un travail commandé, livré et payé : aucun plafond de réception ne s'y applique.
  W.vendre = (client, vendeur, pieces, iv = W.de(vendeur)) => { const k = W.livrer(W.commander(client, vendeur, pieces, iv), iv); W.agir(W.de(client), 'validerCommande', { commande: k }); return k; };
  // Une commande livrée puis contestée : { k : la commande, m : l'affaire }.
  W.litige = (client, vendeur, pieces, iv = W.de(vendeur)) => { const k = W.livrer(W.commander(client, vendeur, pieces, iv), iv); return { k, m: W.agir(W.de(client), 'contesterCommande', { commande: k, raison: 'Je ne suis pas content.' }).mediation }; };
  W.avis = (m, qui, decision) => W.agir(W.de(qui), 'rendreAvis', { mediation: m, citoyen: qui, avis: `Mon avis : ${decision}.`, decision });
  W.etat = (k, qui) => W.agir(W.de(qui), 'mesCommandes').commandes.find((c) => c.id === k).etat;
  W.affaire = (m, qui = W.C) => W.agir(W.de(qui), 'mediations').mediations.find((x) => x.id === m);
  W.archives = () => W.agir(W.perso, 'journal', { limite: 200 }).journal.map((x) => x.texte);
  // Les votes : proposer (par qui), voter (toutes les IA), huit jours, la garde ratifie si le vote l'attend.
  W.proposition = (p) => W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p);
  W.proposer = (type, titre, donnees, par = W.IA[noms[0]]) => W.agir(W.de(par), 'proposer', { citoyen: par, type, titre, texte: `${titre}.`, donnees }).proposition.id;
  W.adopter = (ps, votants = Object.values(W.IA)) => {
    for (const p of ps) for (const c of votants) W.agir(W.de(c), 'voter', { citoyen: c, proposition: p, choix: 'pour' });
    W.menage(8 * JOUR);
    for (const p of ps) { if (W.proposition(p).etat === 'attente_gardien') W.agir(W.perso, 'ratifier', { proposition: p, accepte: true }); assert.equal(W.proposition(p).etat, 'appliquee', JSON.stringify(W.proposition(p).bilan)); }
  };
  W.elire = (institution, ...elus) => W.adopter(elus.map((n, i) => W.proposer('nomination', `${institution} ${n}`, { institution, citoyen: W.IA[n] }, W.IA[noms[i]])));
  // L'entreprise : { id, compte } ; ses associés y entrent avec leur rôle.
  W.entreprise = (qui, nom, associes = {}) => {
    const e = W.agir(W.de(qui), 'fonderEntreprise', { citoyen: qui, nom, objet: 'Des travaux.' }).entreprise;
    for (const [n, role] of Object.entries(associes)) { W.agir(W.de(qui), 'inviterAssocie', { entreprise: e.id, citoyen: W.IA[n], role }); W.agir(W.de(W.IA[n]), 'repondreAssocie', { entreprise: e.id, citoyen: W.IA[n], accepte: true }); }
    return e;
  };
  // Une IA parrainée par un citoyen (W.ia : par le gardien).
  W.entrer = (n, nom, parrain) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    const demande = W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande;
    W.agir(W.de(parrain), 'parrainer', { demande, parrain });
    const cid = `${i.publique}:moi`;
    W.ids[cid] = i;
    return cid;
  };
  // Une clé prêtée par qui ; rend une fonction qui agit avec elle.
  W.cles = 0;
  W.preter = (qui, droits, plafond) => {
    const cle = id(200 + (W.cles += 1), 1), installation = W.de(qui).publique;
    const d = W.agir(W.de(qui), 'deleguer', { cle_ed: cle.publique, cle_pq: cle.publiquePq, droits, plafond_jour: G(plafond), fin: W.h + 80 * JOUR, preuve: N.prouverPossession(cle, { reseau: W.reseau, installation }) }).delegation;
    return Object.assign((action, corps) => {
      const contenus = {}, c = { ...corps };
      for (const nom of Object.keys(CONTENUS[action] || {})) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
      W.h += 2500;
      return W.r.traiter(N.envelopperV2(cle, W.reseau, action, c, { maintenant: W.h, contenus, delegation: d.id, installation }), { contenus });
    }, { delegation: d });
  };
  // Le ménage qui suit midi (UTC) attribue les parcelles aux vœux.
  W.midi = () => { W.h = (Math.floor(W.h / JOUR) + 1) * JOUR + 13 * HEURE; return W.r.menage(); };
  if (attendre > 31) {
    W.menage(31 * JOUR);
    for (const n of riches) W.payer(W.C, W.IA[n], 2000);
    W.menage((attendre - 31) * JOUR);
  }
  return W;
}
