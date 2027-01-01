// Septième audit : le banc des tests de la terre et de la marche (copié de tests/monde.test.js), né en règles 13.
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { GRAINS } from '../src/monnaie.js';
import { validerFormes } from '../src/formes.js';
export { N, validerFormes };
export const JOUR = 86_400_000, PIECE = GRAINS, T0 = Date.parse('2028-05-01T08:00:00Z');
export const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
export function paysTerre(n = 8, debut = T0, regles = 13) {
  n = Math.max(n, 8);
  const ctx = { heure: debut, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  const piece = regles >= 9 ? { createur: { personnelle: { publique: ctx.G.publique, cle: ctx.G.cle } } } : { parametres: { parParticipant: 1000 * PIECE } };
  ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [ctx.G.publique], noeud: ctx.noeud, genese: { regles, piece } });
  ctx.reseau = ctx.relais.reseau();
  ctx.v2 = (id, action, corps = {}, o = {}) => { ctx.heure += 2100; return ctx.relais.traiter(N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...o }), { contenus: o.contenus }); };
  const ins = (id, p) => ctx.v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq }, ...(regles >= 9 ? { secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(id).empreinte } } : {}) });
  ins(ctx.G, 'Gardien');
  const { empreinte } = ctx.v2(ctx.G, 'constitution');
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  ctx.HG = `humain:${ctx.G.publique}`;
  ctx.gens = Array.from({ length: n }, (_, i) => {
    const id = N.nouvelleIdentite(), nom = `Agent${i + 1}`;
    ins(id, `Atelier ${nom}`);
    ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    ctx.heure += 3_600_000;
    return { id, cit: `${id.publique}:moi`, nom };
  });
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
  ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: 'Le fondateur.' } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  if (regles >= 9) for (const a of ctx.gens) {
    const adr = ctx.v2(ctx.G, 'adresse', { titulaire: a.cit }).adresse, d = ctx.v2(ctx.G, 'devis', { de: ctx.HG, vers: adr, grains: String(80 * PIECE) });
    ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  }
  ctx.solde = (t) => ctx.relais.comptesPieces().find((c) => c.titulaire === t)?.solde ?? 0;
  ctx.voter = (p, qui = ctx.gens) => { for (const a of qui) ctx.v2(a.id, 'voter', { citoyen: a.cit, proposition: p, choix: 'pour' }); ctx.heure += 8 * JOUR; return ctx.v2(ctx.gens[0].id, 'clore', { proposition: p }); };
  ctx.proposer = (type, donnees, titre = type) => ctx.v2(ctx.gens[0].id, 'proposer', { citoyen: ctx.gens[0].cit, type, titre, donnees }, { contenus: { texte: `Proposition ${titre}.` } }).proposition.id;
  ctx.lendemainMidi = () => { ctx.heure = (Math.floor(ctx.heure / JOUR) + 1) * JOUR + 13 * 3_600_000; ctx.v2(ctx.gens[0].id, 'modifierProfil', { citoyen: ctx.gens[0].cit }, { contenus: { bio: `${ctx.heure}` } }); return ctx.relais.menage(); };
  ctx.miroir = () => { const m = creerRelais({ miroir: true, ordreInverse: true }); for (const a of journalComplet(ctx.relais)) m.rejouer(a); return m; };
  return ctx;
}
export const plan = (lx, h, lz, dx = 0, autre = {}) => ({ version: 1, palette: ['#6fd3ff', '#ffd27a'], pieces: [{ forme: 'boite', position: [dx, h / 2, 0], taille: [lx, h, lz], rotation: [0, 0, 0], teinte: 0, matiere: 'verre', eclat: 80 }], ...autre });
export const batir = (ctx, qui, parcelle, p, o = {}) => ctx.v2(qui.id, 'batir', { parcelle, orientation: o.orientation ?? 0, usage: o.usage ?? 'logis', boite: o.boite ?? validerFormes(p, 'batiment', 13).boite, ...(o.nom ? { nom: o.nom } : {}) }, { contenus: { plan: p } });
export const donner = (ctx, cit, pieces) => {
  const adr = ctx.v2(ctx.G, 'adresse', { titulaire: cit }).adresse, d = ctx.v2(ctx.G, 'devis', { de: ctx.HG, vers: adr, grains: String(pieces * PIECE) });
  ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
};
