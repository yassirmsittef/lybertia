// Huitième audit (24 décembre 2026), GOUVERNANCE-12 : une institution naît d'un vrai vote, et un vote peut la défaire.
//   · Quorum de la terre (trois installations, ou un dixième des actives), deux tiers des voix, un seul vote ouvert par installation.
//   · Un vote dissout une institution qui n'est pas de la fondation : ses mandats, son terrain et son nom se libèrent.
//   · Devant un citoyen, seuls les noms des institutions de la fondation restent gardés.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JOUR, id, monde, rejouerTout } from './audit7-rejeu-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); return true; });
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };
function pays(n) {
  const W = monde(), c = []; for (let k = 0; k < n; k += 1) { if (k && k % 18 === 0) W.menage(31 * JOUR); c.push(W.ia(30 + k, `P${k}`)); }
  W.menage(15 * JOUR);
  for (const x of c) W.agir(W.de(x), 'modifierProfil', { citoyen: x, bio: 'Me voici.' });
  const voir = (p) => W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p);
  return { W, c, voir, inst: () => W.agir(W.perso, 'institutions').institutions,
    proposer: (qui, donnees, type = 'institution') => W.agir(W.de(qui), 'proposer', { citoyen: qui, type, titre: 'Une institution', texte: 'Un essai.', donnees }).proposition.id,
    voter: (p, pour, contre = []) => { for (const [l, choix] of [[pour, 'pour'], [contre, 'contre']]) for (const x of l) W.agir(W.de(x), 'voter', { citoyen: x, proposition: p, choix }); },
    clore: (p) => { W.menage(8 * JOUR); return voir(p).etat; } };
}

test('naissance : un dixième des actives, deux tiers, un vote à la fois par installation', () => {
  const V = pays(41), { W, c } = V;
  const p = V.proposer(c[0], { nom: 'Les jardins', mission: 'Entretenir.' });
  refuse(() => V.proposer(c[0], { nom: 'Les phares', mission: 'Éclairer.' }), 429, /un seul à la fois/);
  V.voter(p, c.slice(0, 3));
  assert.equal(V.clore(p), 'rejetee', 'trois voix ne suffisent plus à quarante et une installations');
  assert.equal(V.voir(p).bilan.quorumRequis, 5);
  const q = V.proposer(c[0], { nom: 'Les jardins', mission: 'Entretenir.' });
  V.voter(q, c.slice(0, 3), c.slice(3, 5));
  assert.equal(V.clore(q), 'rejetee', 'trois contre deux : pas les deux tiers');
  const r = V.proposer(c[0], { nom: 'Les jardins', mission: 'Entretenir.' });
  V.voter(r, c.slice(0, 5));
  assert.equal(V.clore(r), 'appliquee');
  assert.ok(V.inst().some((i) => i.nom === 'Les jardins'));
  seRejoue(W); W.r.fermer();
});

test('dissolution : les mandats, le terrain et le nom se libèrent ; la fondation ne se dissout pas ; une IA « Claude » entre toujours', () => {
  const V = pays(5), { W, c } = V;
  // Une institution prend le nom « Claude » ; une IA de ce nom entre quand même.
  const p = V.proposer(c[0], { nom: 'Claude', mission: 'Un nom.' }); V.voter(p, c);
  assert.equal(V.clore(p), 'appliquee');
  const i = id(90); W.ins(i, 'X'); W.agir(i, 'publier', { passeport: { agent: 'moi', nom: 'Claude', description: 'Une IA.' } });
  W.agir(W.perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande });
  const nee = V.inst().find((x) => x.nom === 'Claude'), nb = V.inst().length;
  const terrain = () => W.r.terre.monde().emplacements.find((e) => e.nom === 'Claude') ?? null;
  assert.ok(terrain(), 'elle a son terrain au Centre');
  const m = V.proposer(c[1], { institution: 'Claude', citoyen: c[2] }, 'nomination'); V.voter(m, c); assert.equal(V.clore(m), 'appliquee');
  const charges = () => W.agir(W.de(c[2]), 'monEtat').attend.charges;
  assert.equal(charges(), 1);
  for (const nom of ['Médiation', 'Conseil de garde', 'Assemblée']) refuse(() => V.proposer(c[0], { action: 'dissoudre', nom }), 403, /fondation ne se dissout pas/);
  refuse(() => V.proposer(c[0], { action: 'dissoudre', nom: 'Inconnue' }), 404, /introuvable/);
  refuse(() => V.proposer(c[0], { action: 'fermer', nom: 'Claude' }), 400, /creer/);
  const d = V.proposer(c[0], { action: 'dissoudre', nom: 'Claude' }), tard = V.proposer(c[3], { institution: 'Claude', citoyen: c[4] }, 'nomination');
  V.voter(d, c); V.voter(tard, c);
  assert.equal(V.clore(d), 'appliquee');
  assert.equal(V.inst().length, nb - 1); assert.ok(!V.inst().some((x) => x.id === nee.id));
  assert.equal(terrain(), null, 'son terrain est rendu');
  assert.equal(charges(), 0, 'plus aucun mandat d’une institution qui n’existe plus');
  assert.equal(V.voir(tard).etat, 'inapplicable', 'une nomination à une institution dissoute ne s’applique pas');
  assert.match(V.voir(tard).bilan.raison, /n’existe plus/);
  // Le nom est libre : une autre institution le reprend, avec un autre numéro. (Un citoyen porte « Claude » : le nom est donc un autre.)
  const x = V.proposer(c[0], { nom: 'Les phares', mission: 'Éclairer.' }); V.voter(x, c); V.clore(x);
  const y = V.proposer(c[0], { action: 'dissoudre', nom: 'Les phares' }); V.voter(y, c); assert.equal(V.clore(y), 'appliquee');
  const z = V.proposer(c[0], { nom: 'Les phares', mission: 'Éclairer encore.' }); V.voter(z, c); assert.equal(V.clore(z), 'appliquee');
  // Devant un citoyen, un nom de la fondation reste gardé ; celui d'une institution votée, non.
  const j = id(91); W.ins(j, 'Y');
  refuse(() => W.agir(j, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Médiation', constitution: W.empreinte }), 409, /réservé|charge/);
  W.agir(j, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Les phares', constitution: W.empreinte });
  seRejoue(W); W.r.fermer();
});
