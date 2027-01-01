// Le banc des essais du réseau des témoins (cinquième, sixième et huitième audits) : un Pays d'essai en mémoire, né en règles 13, avec douze
// citoyens, des nœuds déclarés et prouvés, et des témoins qui tournent dans ce processus (src/temoin.js). Clés tirées de graines fixes,
// horloge d'essai.
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { CONTENUS, REGLES_AUDIT5 } from '../src/socle.js';
import { creerTemoin } from '../src/temoin.js';
import { LIMITES_NOEUDS, messageDeclarerNoeud, messageLecture } from '../src/reseau.js';

export const JOUR = 86_400_000, P = 1_000_000;
export const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);

export function fonder({ pointMinutes = 1440 } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, reseauEssai: { pointMinutes, adressesLocales: true, plafonds: { detentionMin: 10_000, ensembleMin: 1_000_000 } } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}, o = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus, ...o }), { contenus });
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
  W.de = (cid) => W.ids[cid];
  W.payer = (de, vers, pieces) => {
    const i = W.de(de), adr = W.agir(i, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(i, 'devis', { de, vers: adr, grains: String(pieces * P) });
    return W.agir(i, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  };
  W.proposition = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  return W;
}
// La déclaration d'un nœud, avec la preuve signée par la clé du nœud (ce que fait le kit avec --identite-noeud).
export const declaration = (W, op, identite, adresse) => ({ citoyen: op.cit, adresse, cle_ed: identite.publique, cle_pq: identite.publiquePq, version: '1.0', preuve: N.signerHybride(identite, N.DOMAINES.noeud, messageDeclarerNoeud({ reseau: W.reseau, installation: op.id.publique, adresse })) });

// Un monde de témoins : douze citoyens, des nœuds déclarés et prouvés, des témoins qui tournent chaque jour.
export async function mondeTemoins({ nOps = 6, doubles = [], pointMinutes = 1440 } = {}) {
  const W = fonder({ pointMinutes });
  const gens = Array.from({ length: 12 }, (_, i) => ({ cit: W.ia(50 + i, `Agent${i + 1}`) })).map((g) => ({ ...g, id: W.de(g.cit) }));
  W.h += 31 * JOUR; W.r.menage();
  const ops = gens.slice(0, nOps);
  for (const op of ops) W.payer(W.C, op.cit, 300);
  const noeuds = [];
  const suivre = (m) => { for (;;) { const p = W.r.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) return; for (const a of p) m.rejouer(a); } };
  const reseau = () => W.agir(gens[11].id, 'etatReseau');
  const declarer = (op, graine, port) => {
    const identite = id(graine, 2);
    const miroir = creerRelais({ miroir: true, horloge: () => W.h, garderPaniers: true });
    const n = { op, identite, miroir, temoin: creerTemoin({ relais: miroir, identite, envoyer: async (c) => W.r.traiter(c.enveloppe, { contenus: c.contenus }), horloge: () => W.h }) };
    n.id = W.agir(op.id, 'declarerNoeud', declaration(W, op, identite, `http://127.0.0.1:${port}`)).noeud.id;
    const { defi, adresse } = reseau().noeuds.find((x) => x.id === n.id);
    // D45 : chaque attestation porte la lecture de la fiche, signée par le nœud pour celui qui atteste.
    for (const t of [11, 10, 9, 8, 7].map((k) => gens[k]).filter((g) => g !== op).slice(0, 3)) {
      const lecture = N.signerHybride(identite, N.DOMAINES.noeud, messageLecture({ reseau: W.reseau, noeud: n.id, adresse, defi, pour: t.id.publique }));
      W.agir(t.id, 'attesterNoeud', { noeud: n.id, defi_lu: defi, fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1', lecture });
    }
    noeuds.push(n);
    return n;
  };
  ops.forEach((op, i) => declarer(op, 70 + i, 4601 + i));
  const M = { W, gens, noeuds, reseau, eng: null, rev: null };
  M.unJour = async (ms = JOUR) => {
    W.h += ms;
    W.agir(W.perso, 'modifierProfil', { citoyen: W.C, bio: `Jour ${W.h}` });
    W.r.menage();
    const E = M.eng ?? new Set(noeuds), R = M.rev ?? new Set(noeuds);
    for (const n of noeuds) { suivre(n.miroir); if (E.has(n)) await n.temoin.tour(); }
    W.h += LIMITES_NOEUDS.revelationMs + 1000;
    for (const n of noeuds) { suivre(n.miroir); if (R.has(n)) await n.temoin.tour(); }
    W.r.avancerTemoins();
    for (const n of noeuds) { suivre(n.miroir); if (R.has(n)) await n.temoin.tour(); }
    W.r.avancerTemoins();
  };
  W.h += 1000; await M.unJour();
  for (const i of doubles) declarer(ops[i], 90 + i, 4701 + i);
  for (let j = 0; j < 16; j += 1) await M.unJour();
  assert.ok(reseau().noeuds.every((n) => n.etat === 'actif'), JSON.stringify(reseau().noeuds.map((n) => n.etat)));
  M.candidater = (op, n, txt = 'Je rejoue tout, honnêtement.') => W.agir(op.id, 'candidaterValidateur', { citoyen: op.cit, noeud: n.id, engagement: txt }).candidature;
  M.v = (op) => op.id.publique;
  M.elire = async (cands, votants, bulletin = () => cands) => {
    const el = W.agir(gens[6].id, 'proposer', { citoyen: gens[6].cit, type: 'election', titre: 'Les témoins', texte: 'Élire le comité.', donnees: { sieges: 4 } }).proposition;
    votants.forEach((g, i) => W.agir(g.id, 'voterElection', { citoyen: g.cit, proposition: el.id, candidats: bulletin(i) }));
    for (let j = 0; j < 9; j += 1) await M.unJour();
    assert.equal(W.proposition(el.id).etat, 'appliquee');
  };
  M.fermer = () => { for (const n of noeuds) { n.temoin.fermer(); n.miroir.fermer(); } W.r.fermer(); };
  return M;
}
