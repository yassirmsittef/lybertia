// Septième audit : le banc des tests du rejeu (un Pays d'essai en mémoire, né en règles 13 avec sa pièce, et un miroir
// qui rejoue tout le journal).
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { detacher, REGLES_AUDIT5 } from '../src/socle.js';

export const JOUR = 86_400_000;
export const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);

// creer(W) : un autre relais que celui de ce banc (celui d'un vrai serveur) ; son horloge doit suivre W.h.
export const geneseEssai = (perso, { regles = REGLES_AUDIT5, ...plus } = {}) => ({ regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, ...plus });
export function monde({ regles = REGLES_AUDIT5, options = {}, genese = {}, creer = null } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2030-01-01T08:00:00Z'), perso, noeud, ids: {} };
  W.r = creer ? creer(W) : creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: geneseEssai(perso, { regles, ...genese }), ...options });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}) => {
    const { corps: c, contenus } = detacher(action, corps);   // comme le kit : chaque texte public voyage détaché
    W.h += 2500;   // 24 écritures par minute au plus : sous la limite de 30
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
  W.de = (cid) => W.ids[cid];
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  return W;
}

// Rejoue tout le journal de W dans un miroir neuf ; rend { ok, n, erreur, miroir } (le miroir reste ouvert).
export function rejouerTout(W, options = {}) {
  const m = creerRelais({ miroir: true, ...options });
  const actes = W.journal();
  let n = 0;
  try {
    for (const a of actes) { m.rejouer(a); n += 1; }
    return { ok: true, n, total: actes.length, miroir: m };
  } catch (e) {
    return { ok: false, n, total: actes.length, erreur: e.message, acte: actes[n] && { id: actes[n].id, genre: actes[n].genre, action: actes[n].contenu?.action }, miroir: m };
  }
}
