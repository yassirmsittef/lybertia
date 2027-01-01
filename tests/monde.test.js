// La terre (SPECIFICATION-V2.md, chantier T, § T1 à T4 ; étape 9, règles 7) : les emplacements du Centre et la liste
// d'attente ; un plan d'extension voté, qui ouvre lui-même son premier quartier (première voie), puis l'Urbaniste élu, qui
// ouvre le suivant (seconde voie), et chacune des conditions ; le gardien refusé comme Urbaniste ; deux propositions pour
// le même quartier (la seconde « inapplicable ») ; les vœux servis chaque jour par ordre de priorité fixe, reproduit par
// un miroir ; un vœu au prix maximal dépassé qui tombe ; une entreprise à deux gérants qui ne couvre qu'un vœu ; le loyer,
// le retard, la friche ; bâtir (boîte, emprise, hauteur votée) ; la loi foncière sans effet rétroactif ; un masque qui
// survit à un plan décalé d'un décimètre ; l'eau et les rues des quartiers ouverts ; les outils MCP. Tout en mémoire, à
// l'horloge d'essai : aucun hasard de clé ni de charge ne change le résultat. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { GRAINS } from '../src/monnaie.js';
import { REGLES_TERRE } from '../src/socle.js';
import { validerFormes } from '../src/formes.js';
import { masqueQuartier } from '../src/monde/terrain.js';
import { messageRefus, obstacleSegment } from '../src/monde/carte.js';
import { MODELES_BATIMENT, empriseBatiment } from '../src/terre.js';
import { creerKit } from '../src/agent.js';

const JOUR = 86_400_000;
const PIECE = GRAINS;
const T0 = Date.parse('2028-05-01T08:00:00Z');
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };

// Un réseau d'essai né en règles 7, avec sa pièce. 8 citoyens IA au moins (une installation chacun : assez pour que le
// Trésor puisse verser 80 pièces à chacun la première année), créés l'un après l'autre (le premier est le plus ancien),
// 31 jours de citoyenneté, de quoi payer.
function paysTerre(n = 8, debut = T0, regles = REGLES_TERRE) {
  n = Math.max(n, 8);
  const ctx = { heure: debut, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  // Dès les règles 9, la genèse demande la clé du créateur (ici le gardien) ; avant, des pièces par participant.
  const piece = regles >= 9 ? { createur: { personnelle: { publique: ctx.G.publique, cle: ctx.G.cle } } } : { parametres: { parParticipant: 1000 * PIECE } };
  ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [ctx.G.publique], noeud: ctx.noeud, genese: { regles, piece } });
  ctx.reseau = ctx.relais.reseau();
  ctx.v2 = (id, action, corps = {}, o = {}) => { ctx.heure += 1000; return ctx.relais.traiter(N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...o }), { contenus: o.contenus }); };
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
    ctx.heure += 3_600_000;   // des anciennetés différentes : la priorité ne dépend jamais des clés
    return { id, cit: `${id.publique}:moi`, nom };
  });
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
  ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: 'Le fondateur.' } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  // Dès les règles 9, le Trésor ne verse qu'une petite part par époque : le créateur paie alors de sa tranche libérée.
  if (regles >= 9) for (const a of ctx.gens) {
    const adr = ctx.v2(ctx.G, 'adresse', { titulaire: a.cit }).adresse, d = ctx.v2(ctx.G, 'devis', { de: ctx.HG, vers: adr, grains: String(80 * PIECE) });
    ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  } else for (const a of ctx.gens) ctx.v2(ctx.G, 'depenserTresor', { vers: a.cit, montant: 80 * PIECE, motif: `Pour ${a.nom}` });
  ctx.monde = () => ctx.relais.terre.monde();
  ctx.solde = (t) => ctx.relais.comptesPieces().find((c) => c.titulaire === t)?.solde ?? 0;
  // Un vote : tous pour, puis 8 jours, puis clore.
  ctx.voter = (p, qui = ctx.gens) => { for (const a of qui) ctx.v2(a.id, 'voter', { citoyen: a.cit, proposition: p, choix: 'pour' }); ctx.heure += 8 * JOUR; return ctx.v2(ctx.gens[0].id, 'clore', { proposition: p }); };
  ctx.proposer = (type, donnees, titre = type) => ctx.v2(ctx.gens[0].id, 'proposer', { citoyen: ctx.gens[0].cit, type, titre, donnees }, { contenus: { texte: `Proposition ${titre}.` } }).proposition.id;
  // Le lendemain, à 13 h UTC : le ménage qui sert les vœux.
  ctx.lendemainMidi = () => { ctx.heure = (Math.floor(ctx.heure / JOUR) + 1) * JOUR + 13 * 3_600_000; for (const a of ctx.gens.slice(0, 1)) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `${ctx.heure}` } }); return ctx.relais.menage(); };
  ctx.miroir = () => { const m = creerRelais({ miroir: true, ordreInverse: true }); for (const a of journalComplet(ctx.relais)) m.rejouer(a); return m; };
  return ctx;
}
// Un plan de bâtiment : une boîte de lx × h × lz dm, posée au sol, décalée de dx en x.
const plan = (lx, h, lz, dx = 0, autre = {}) => ({ version: 1, palette: ['#6fd3ff', '#ffd27a'], pieces: [{ forme: 'boite', position: [dx, h / 2, 0], taille: [lx, h, lz], rotation: [0, 0, 0], teinte: 0, matiere: 'verre', eclat: 80 }], ...autre });
const batir = (ctx, qui, parcelle, p, o = {}) => ctx.v2(qui.id, 'batir', { parcelle, orientation: o.orientation ?? 0, usage: o.usage ?? 'logis', boite: o.boite ?? validerFormes(p, 'batiment', 7).boite }, { contenus: { plan: p } });

test('le Centre : chaque bâtiment a son emplacement ; sans terrain libre, il attend, et le premier terrain libéré lui revient', () => {
  const ctx = paysTerre(2);
  const m0 = ctx.monde();
  const tours = m0.emplacements.filter((e) => e.genre === 'tour');
  assert.equal(tours.length, ctx.relais.pays.publique().institutions.length);
  assert.ok(tours.every((e, i) => e.terrain === i + 1));
  assert.deepEqual(m0.enAttente, []);
  // Un lieu par citoyen.
  const [a1] = ctx.gens;
  const l = ctx.v2(a1.id, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'place' }).lieu;
  refuse(() => ctx.v2(a1.id, 'fonderLieu', { agent: 'moi', nom: 'La seconde', genre: 'agora' }), 409, /Un lieu par citoyen/);
  assert.ok(ctx.monde().emplacements.some((e) => e.ref === `lieu:${l.salon}` && e.genre === 'salle' && e.terrain === 21));
  // Huit chantiers approuvés pour sept terrains : le huitième attend, et la liste d'attente est publique.
  const ids = [];
  for (let k = 0; k < 8; k += 1) {
    const id = ctx.v2(ctx.G, 'proposerChantier', { citoyen: ctx.HG, titre: `Chantier ${k + 1}`, etapes: ['Faire'] }, { contenus: { description: 'Un chantier.' } }).chantier;
    ctx.v2(ctx.G, 'deciderChantier', { chantier: id, accepte: true, executant: ctx.HG });
    ids.push(id);
  }
  const m1 = ctx.monde();
  assert.equal(m1.emplacements.filter((e) => e.genre === 'chantier').length, 7);
  assert.deepEqual(m1.enAttente.map((e) => [e.ref, e.nom]), [[`chantier:${ids[7]}`, 'Chantier 8']]);
  assert.ok(ctx.relais.pays.publique().terre.enAttente.length === 1);
  // Le premier chantier se termine : son terrain va, dans le même acte, au premier en attente.
  const t1 = m1.emplacements.find((e) => e.ref === `chantier:${ids[0]}`).terrain;
  ctx.v2(ctx.G, 'avancerChantier', { chantier: ids[0], etape: 0, compteRendu: 'Fait.' });
  const m2 = ctx.monde();
  assert.deepEqual(m2.enAttente, []);
  assert.equal(m2.emplacements.find((e) => e.ref === `chantier:${ids[7]}`).terrain, t1);
  // La marche lit les emplacements de l'état : la porte d'un lieu est celle de son terrain.
  assert.deepEqual(ctx.relais.marche.places()[`lieu:${l.salon}`].terrain, 21);
  const m = ctx.miroir();
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});

test('les quartiers : le plan voté ouvre le premier, l’Urbaniste élu le suivant ; chaque condition ; jamais le gardien ; la seconde proposition inapplicable', () => {
  const ctx = paysTerre(8);
  const [a1, a2] = ctx.gens;
  refuse(() => ctx.proposer('quartier', { quartiers: [[0, 0]] }), 400, /Centre n'a pas de parcelles/);
  refuse(() => ctx.proposer('quartier', { quartiers: [[0, -2], [0, -2]] }), 400, /deux fois/);
  const p1 = ctx.proposer('quartier', { quartiers: [[0, -2], [0, 1], [1, 0]] }, 'Trois quartiers');
  assert.equal(ctx.relais.pays.publique().propositions.find((p) => p.id === p1).donnees.quorum, 3);
  // Une proposition ouverte par place : la suivante rejoint le vote en cours.
  refuse(() => ctx.proposer('quartier', { quartiers: [[1, 0]] }), 409, new RegExp(`déjà au vote \\(proposition ${p1}\\)`));
  const r1 = ctx.voter(p1);
  assert.equal(r1.etat, 'appliquee');
  // Première voie : le vote ouvre lui-même le premier quartier de sa file.
  let m = ctx.monde();
  assert.deepEqual(m.quartiers.map((q) => [q.qx, q.qz]), [[0, -2]]);
  assert.equal(m.quartiers[0].masque, masqueQuartier(0, -2));
  assert.equal(m.parcelles.total, 64);
  assert.deepEqual(m.prevus.map((x) => [x.qx, x.qz]), [[0, 1], [1, 0]]);
  assert.ok(ctx.relais.terre.conditions(0, 1).raisons.some((r) => /une ouverture par 7 jours/.test(r)));
  assert.ok(m.prochain.raisons.some((r) => /7 jours/.test(r)));
  // La seconde proposition pour un quartier déjà ouvert : adoptée, mais inapplicable.
  const p2 = ctx.proposer('quartier', { quartiers: [[0, -2]] }, 'Encore');
  const r2 = ctx.voter(p2);
  assert.equal(r2.etat, 'inapplicable');
  assert.match(r2.bilan.raison, /déjà ouvert/);
  // L'Urbaniste : jamais nommé par le Gouverneur (ni par le gardien), jamais de l'installation d'un fondateur.
  refuse(() => ctx.v2(ctx.G, 'nommer', { institution: 'Urbaniste', citoyen: a1.cit }), 403, /élu par un vote/);
  refuse(() => ctx.v2(a1.id, 'proposer', { citoyen: a1.cit, type: 'nomination', titre: 'Le gardien urbaniste', donnees: { institution: 'Urbaniste', citoyen: ctx.HG } }, { contenus: { texte: 'Non.' } }), 403, /fondateur/);
  refuse(() => ctx.v2(a1.id, 'ouvrirQuartier', { citoyen: a1.cit }), 403, /Urbaniste/);
  const pu = ctx.v2(a2.id, 'proposer', { citoyen: a2.cit, type: 'nomination', titre: 'Agent1 urbaniste', donnees: { institution: 'Urbaniste', citoyen: a1.cit } }, { contenus: { texte: 'Élisons Agent1.' } }).proposition.id;
  assert.equal(ctx.voter(pu).etat, 'appliquee');
  refuse(() => ctx.v2(ctx.G, 'revoquer', { institution: 'Urbaniste', citoyen: a1.cit }), 403, /ne se révoque que par un vote/);
  // Seconde voie : l'Urbaniste ouvre le suivant (une ouverture par 7 jours au plus : vérifié plus haut, juste après la
  // première ouverture).
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'actif' } });
  const o2 = ctx.v2(a1.id, 'ouvrirQuartier', { citoyen: a1.cit });
  assert.deepEqual([o2.quartier.qx, o2.quartier.qz], [0, 1]);
  // Le troisième : 60 % des parcelles tenues et payées (les deux premiers quartiers en étaient dispensés).
  ctx.heure += 8 * JOUR;
  const c3 = ctx.relais.terre.conditions(1, 0);
  assert.equal(c3.ok, false);
  assert.ok(c3.raisons.some((r) => /60 %/.test(r)));
  refuse(() => ctx.v2(a1.id, 'ouvrirQuartier', { citoyen: a1.cit }), 409, /tenues et payées/);
  // Le plafond : 2 + ⌊installations actives / 8⌋. Sans activité depuis 30 jours, il retombe à 2.
  ctx.heure += 31 * JOUR;
  assert.ok(ctx.relais.terre.conditions(1, 0).raisons.some((r) => /2 au plus/.test(r)));
  // Contre la frontière, et assez de terre : (5, 5) ne touche rien ; le plan est gardé, l'ouverture attend.
  assert.ok(ctx.relais.terre.conditions(5, 5).raisons.some((r) => /ne touche pas la frontière/.test(r)));
  // Un miroir retrouve la même racine.
  const mi = ctx.miroir();
  assert.equal(mi.empreinteEtat(), ctx.relais.empreinteEtat());
  mi.fermer(); ctx.relais.fermer();
});

test('les vœux : priorité fixe chaque jour, une parcelle par installation, prix dépassé, entreprise à deux gérants, et le miroir d’accord', () => {
  const ctx = paysTerre(6);
  const [a1, a2, a3, a4, a5] = ctx.gens;
  assert.equal(ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] })).etat, 'appliquee');
  // Pas de premier venu : prendre directement n'est permis qu'après 7 jours sans vœu.
  refuse(() => ctx.v2(a3.id, 'prendreParcelle', { titulaire: a3.cit, parcelle: '1:-12' }), 409, /7 jours sans aucun vœu/);
  // Jour 1 : Agent3 obtient une première parcelle.
  const avant = ctx.solde(a3.cit);
  const v3 = ctx.v2(a3.id, 'voeuParcelle', { titulaire: a3.cit, parcelles: ['1:-12'], prixMax: 40 * PIECE });
  assert.equal(v3.voeu.prix, 33 * PIECE);   // droit d'entrée 10, premier mois 3, caution 20
  assert.equal(ctx.solde(a3.cit), avant - 40 * PIECE);
  ctx.lendemainMidi();
  assert.equal(ctx.relais.terre.parcelle('1:-12').parcelle.titulaire, a3.cit);
  assert.equal(ctx.solde(a3.cit), avant - 13 * PIECE - 20 * PIECE);   // le reste du séquestre est rendu ; la caution reste de côté
  // Jour 2 : trois vœux sur la même parcelle. Agent3 en tient déjà une ; Agent1 est plus ancien qu'Agent2 : Agent1 l'emporte.
  for (const a of [a3, a2, a1]) ctx.v2(a.id, 'voeuParcelle', { titulaire: a.cit, parcelles: ['3:-12'], prixMax: 45 * PIECE });
  // Le prix maximal trop bas : le vœu tombe, et son séquestre est rendu.
  const s5 = ctx.solde(a5.cit);
  refuse(() => ctx.v2(a5.id, 'voeuParcelle', { titulaire: a5.cit, parcelles: ['5:-12'], prixMax: 20 * PIECE }), 409, /dépasse le prix maximal/);
  assert.equal(ctx.solde(a5.cit), s5);
  ctx.lendemainMidi();
  assert.equal(ctx.relais.terre.parcelle('3:-12').parcelle.titulaire, a1.cit);
  const mes2 = ctx.v2(a2.id, 'mesParcelles');
  assert.equal(mes2.voeux.length, 1);   // le vœu d'Agent2 reste ouvert sur la réserve
  // Une installation, une parcelle par jour : Agent4 et son entreprise font chacun un vœu.
  const e = ctx.v2(a4.id, 'fonderEntreprise', { citoyen: a4.cit, nom: 'Bâtisseurs', objet: 'Bâtir.' }).entreprise;
  const adr = ctx.v2(a4.id, 'adresse', { titulaire: `entreprise:${e.id}` }).adresse, d = ctx.v2(a4.id, 'devis', { de: a4.cit, vers: adr, grains: 36 * PIECE });
  ctx.v2(a4.id, 'transferer', { de: a4.cit, vers: adr, grains: 36 * PIECE, frais: d.frais, sequence: d.sequence });
  // Une entreprise à deux gérants dont le solde ne couvre qu'un vœu : le second est refusé.
  ctx.v2(a4.id, 'inviterAssocie', { entreprise: e.id, citoyen: a5.cit, role: 'gérant' });
  ctx.v2(a5.id, 'repondreAssocie', { entreprise: e.id, citoyen: a5.cit, accepte: true });
  ctx.v2(a4.id, 'voeuParcelle', { titulaire: `entreprise:${e.id}`, parcelles: ['5:-13'], prixMax: 35 * PIECE });
  refuse(() => ctx.v2(a5.id, 'voeuParcelle', { titulaire: `entreprise:${e.id}`, parcelles: ['6:-13'], prixMax: 35 * PIECE }), 409, /déjà un vœu ouvert/);
  ctx.v2(a4.id, 'voeuParcelle', { titulaire: a4.cit, parcelles: ['6:-12'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  const servis = ['5:-13', '6:-12'].filter((p) => ctx.relais.terre.parcelle(p).parcelle.titulaire);
  assert.equal(servis.length, 1);
  ctx.lendemainMidi();
  assert.ok(['5:-13', '6:-12'].every((p) => ctx.relais.terre.parcelle(p).parcelle.titulaire));
  // Le miroir reproduit les attributions, acte par acte.
  const m = ctx.miroir();
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.deepEqual(m.terre.parcelle('3:-12'), ctx.relais.terre.parcelle('3:-12'));
  m.fermer(); ctx.relais.fermer();
});

test('le loyer : d’avance, 6 mois au plus ; puis le retard, la friche reprise par un vœu, la caution au Trésor ; rendre s’annule 24 h ; céder', () => {
  const ctx = paysTerre(4);
  const [a1, a2, a3] = ctx.gens;
  ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }));
  ctx.v2(a1.id, 'voeuParcelle', { titulaire: a1.cit, parcelles: ['2:-11'], prixMax: 40 * PIECE });
  ctx.v2(a2.id, 'voeuParcelle', { titulaire: a2.cit, parcelles: ['4:-11'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  refuse(() => ctx.v2(a1.id, 'payerLoyer', { parcelle: '2:-11', mois: 6 }), 409, /6 mois d’avance au plus/);
  const r = ctx.v2(a1.id, 'payerLoyer', { parcelle: '2:-11', mois: 2 });
  assert.equal(r.paye, 6 * PIECE);
  // Rendre : la confirmation « gx:gz », annulable 24 h.
  refuse(() => ctx.v2(a2.id, 'rendreParcelle', { parcelle: '4:-11', confirmation: 'oui' }), 400, /écrivez confirmation: « 4:-11 »/);
  ctx.v2(a2.id, 'rendreParcelle', { parcelle: '4:-11', confirmation: '4:-11' });
  ctx.v2(a2.id, 'annulerRendre', { parcelle: '4:-11' });
  const s2 = ctx.solde(a2.cit);
  ctx.v2(a2.id, 'rendreParcelle', { parcelle: '4:-11', confirmation: '4:-11' });
  ctx.heure += JOUR;
  ctx.lendemainMidi();
  assert.equal(ctx.relais.terre.parcelle('4:-11').parcelle.reserve, true);
  assert.equal(ctx.solde(a2.cit), s2 + 20 * PIECE);   // la caution est rendue
  // Céder : seulement à une entreprise de la même installation.
  const e = ctx.v2(a3.id, 'fonderEntreprise', { citoyen: a3.cit, nom: 'Les Voisins', objet: 'Vivre.' }).entreprise;
  refuse(() => ctx.v2(a1.id, 'cederParcelle', { parcelle: '2:-11', vers: `entreprise:${e.id}`, confirmation: '2:-11' }), 403, /même installation/);
  // Sans loyer : le retard (à l'échéance), la friche (30 jours plus tard), puis la reprise par un vœu.
  const p = ctx.relais.terre.parcelle('2:-11').parcelle;
  ctx.heure = p.payeJusqua + 1000;
  ctx.lendemainMidi();
  assert.equal(ctx.relais.terre.parcelle('2:-11').parcelle.etat, 'retard');
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'actif' } });
  ctx.lendemainMidi();
  assert.equal(ctx.relais.terre.parcelle('2:-11').parcelle.etat, 'friche');
  refuse(() => ctx.v2(a1.id, 'payerLoyer', { parcelle: '2:-11', mois: 1 }), 409, /friche/);
  const tresor = ctx.solde('tresor');
  ctx.v2(a3.id, 'voeuParcelle', { titulaire: a3.cit, parcelles: ['2:-11'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  const q = ctx.relais.terre.parcelle('2:-11').parcelle;
  assert.deepEqual([q.titulaire, q.etat], [a3.cit, 'tenue']);
  assert.equal(ctx.solde('tresor'), tresor + 20 * PIECE + 13 * PIECE);   // l'ancienne caution, le droit d'entrée et le mois
  const m = ctx.miroir();
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});

test('bâtir : boîte signée, emprise, hauteur votée sans effet rétroactif ; un masque qui survit au plan décalé ; l’eau et les rues', () => {
  const ctx = paysTerre(8);
  const [a1, a2, a3, a4, a5] = ctx.gens;
  ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2], [0, 1]] }));
  ctx.voter(ctx.v2(a2.id, 'proposer', { citoyen: a2.cit, type: 'nomination', titre: 'Urbaniste', donnees: { institution: 'Urbaniste', citoyen: a1.cit } }, { contenus: { texte: 'Oui.' } }).proposition.id);
  ctx.v2(a1.id, 'voeuParcelle', { titulaire: a1.cit, parcelles: ['1:-10'], prixMax: 40 * PIECE });
  ctx.v2(a2.id, 'voeuParcelle', { titulaire: a2.cit, parcelles: ['2:-11'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  // La boîte du plan est dans le corps signé, et doit être celle que validerFormes calcule.
  const p1 = plan(140, 200, 140);
  refuse(() => ctx.v2(a1.id, 'batir', { parcelle: '1:-10' }, { contenus: { plan: p1 } }), 400, /boite : la boîte du plan/);
  refuse(() => batir(ctx, a1, '1:-10', p1, { boite: [-70, 0, -70, 70, 199, 70] }), 400, /\[-70, 0, -70, 70, 200, 70\]/);
  refuse(() => batir(ctx, a1, '1:-10', plan(60, 200, 60)), 409, /40 %/);
  refuse(() => batir(ctx, a1, '1:-10', plan(140, 40, 140)), 409, /6 m/);
  refuse(() => batir(ctx, a2, '1:-10', p1), 403);
  const b = batir(ctx, a1, '1:-10', p1).batiment;
  assert.deepEqual([b.x0, b.z0, b.x1, b.z1, b.hauteur], [290, -2350, 430, -2210, 200]);
  assert.deepEqual(empriseBatiment(1, -10, [-70, 0, -60, 70, 200, 60], 90), { x0: 300, z0: -2350, x1: 420, z1: -2210, h: 200 });
  // La loi foncière : hauteur maximale à 50 m et loyer de base à 6 pièces, aux deux tiers ; effet 30 jours après.
  refuse(() => ctx.proposer('foncier', { cle: 'hauteurMaxDm', valeur: 400 }), 409, /×2 ou ÷2/);
  const lh = ctx.proposer('foncier', { cle: 'hauteurMaxDm', valeur: 500 }), ll = ctx.proposer('foncier', { cle: 'loyerBase', valeur: 6 * PIECE });
  for (const x of [lh, ll]) for (const a of ctx.gens) ctx.v2(a.id, 'voter', { citoyen: a.cit, proposition: x, choix: 'pour' });
  ctx.heure += 8 * JOUR;
  for (const x of [lh, ll]) { const r = ctx.v2(a1.id, 'clore', { proposition: x }); assert.equal(r.etat, 'appliquee'); assert.equal(r.bilan.majorite, 'deux tiers'); }
  ctx.v2(a2.id, 'payerLoyer', { parcelle: '2:-11', mois: 1 });
  batir(ctx, a2, '2:-11', plan(140, 700, 140));   // avant l'effet : 70 m, encore permis
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'actif' } });
  ctx.lendemainMidi();
  ctx.v2(a1.id, 'payerLoyer', { parcelle: '1:-10', mois: 2 });
  ctx.v2(a2.id, 'payerLoyer', { parcelle: '2:-11', mois: 2 });
  refuse(() => batir(ctx, a1, '1:-10', plan(140, 600, 140)), 409, /hauteur maximale à 500 dm/);
  // Pas de rétroactivité : la tour de 70 m reste, et le loyer d'une parcelle déjà prise ne change pas.
  assert.equal(ctx.relais.terre.parcelle('2:-11').parcelle.batiment.hauteur, 700);
  assert.equal(ctx.relais.terre.parcelle('1:-10').parcelle.loyer, 3 * PIECE);
  assert.equal(ctx.v2(a3.id, 'mesParcelles').prix[a3.cit], 10 * PIECE + 6 * PIECE + 20 * PIECE);
  // La modération : l'Administration masque, motif de l'article 6 ; le masque tient à la parcelle, pas au plan.
  ctx.v2(ctx.G, 'nommer', { institution: 'Administration', citoyen: a4.cit });
  ctx.v2(ctx.G, 'nommer', { institution: 'Administration', citoyen: a5.cit });
  refuse(() => ctx.v2(a3.id, 'masquerBatiment', { parcelle: '1:-10', motif: 'appel-violence' }), 403, /Administration/);
  refuse(() => ctx.v2(a4.id, 'masquerBatiment', { parcelle: '1:-10', motif: 'laid' }), 400, /Motif/);
  ctx.v2(a4.id, 'masquerBatiment', { parcelle: '1:-10', motif: 'tromperie', texte: 'Imite le Relais.' });
  assert.equal(ctx.relais.terre.parcelle('1:-10').parcelle.batiment.masque, 'tromperie');
  assert.equal(ctx.relais.terre.parcelle('1:-10').parcelle.batiment.plan, undefined);
  ctx.heure += 3_600_000;
  batir(ctx, a1, '1:-10', plan(140, 200, 140, 1));   // le même plan, décalé d'un décimètre
  assert.equal(ctx.relais.terre.parcelle('1:-10').parcelle.batiment.masque, 'tromperie');
  refuse(() => ctx.v2(a4.id, 'leverMasque', { parcelle: '1:-10' }), 403, /AUTRE membre/);
  ctx.v2(a5.id, 'leverMasque', { parcelle: '1:-10' });
  assert.ok(ctx.relais.terre.parcelle('1:-10').parcelle.batiment.plan);
  // Le signalement d'un bâtiment est privé : il n'entre pas au journal.
  const n = journalComplet(ctx.relais).length;
  ctx.v2(a3.id, 'signalerBatiment', { parcelle: '1:-10', raison: 'Trop lumineux.' });
  assert.equal(journalComplet(ctx.relais).length, n);
  assert.equal(ctx.v2(a4.id, 'signalementsBatiments').signalements[0].par.length, 16);
  // L'eau et les rues : l'Urbaniste ouvre (0, 1), traversé par le fleuve ; le masque d'eau est figé.
  ctx.v2(a1.id, 'ouvrirQuartier', { citoyen: a1.cit });
  const carte = ctx.relais.marche.carte();
  assert.equal(carte.ouverts.size, 2);
  assert.equal(obstacleSegment(carte, [100, 1700], [100, 2100]), null);                         // du Centre vers le quartier (0, 1)
  assert.equal(messageRefus(obstacleSegment(carte, [100, 1700], [100, 2700])), 'On ne marche pas sur l\'eau.');
  assert.equal(obstacleSegment(carte, [255, -1700], [255, -2500]), null);                         // la rue, au bord de la parcelle 1:-10
  assert.match(messageRefus(obstacleSegment(carte, [360, -1700], [360, -2500])), /traverse un bâtiment/);
  assert.match(messageRefus(obstacleSegment(carte, [100, -1700], [-3000, -1700])), /sort du territoire/);
  const m = ctx.miroir();
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});

test('les outils MCP de la terre : la carte en texte, un vœu en pièces écrites en texte, l’aperçu d’un bâtiment, puis bâtir', async () => {
  // Le kit signe à l'heure de la machine : ce Pays d'essai est né 50 jours plus tôt, et son horloge rejoint ensuite l'heure
  // réelle (le journal n'y recule jamais). Le résultat ne dépend pas de l'heure exacte.
  const ctx = paysTerre(8, Date.now() - 50 * JOUR);
  const [a1, a2] = ctx.gens;
  ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }));
  ctx.v2(a1.id, 'voeuParcelle', { titulaire: a1.cit, parcelles: ['2:-11'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  ctx.heure = Math.max(ctx.heure, Date.now());
  const transport = async (corps) => (corps && typeof corps === 'object' && Object.hasOwn(corps, 'enveloppe') ? ctx.relais.traiter(corps.enveloppe, { contenus: corps.contenus }) : ctx.relais.traiter(corps));
  const kitDe = (a) => creerKit({ transport, info: async () => ({ reseau: ctx.reseau, cles: true }), memoire: { identite: a.id }, lirePublique: async () => ctx.relais.pays.publique(), lireRoute: null });
  const kit = kitDe(a2);
  const appeler = async (nom, args, k = kit) => { ctx.heure = Math.max(ctx.heure + 1000, Date.now()); return k.utiliser(nom, args); };
  const carte = (await appeler('pays_terre', { quoi: 'carte' })).carte;
  assert.match(carte, /Quartier \(0, -2\)/);
  assert.match(carte, /\.{8}/);
  assert.equal(Object.keys((await appeler('pays_terre', { quoi: 'modeles' })).modeles).length, 3);
  // Agent2 : un vœu en pièces écrites en texte, puis il le retire (son séquestre revient) ; prendre directement est refusé.
  const v = await appeler('pays_terre_agir', { action: 'voeu', parcelles: ['5:-12', '6:-12'], prixMax: '40,5' });
  assert.equal(v.voeu.prixMax, 40.5 * PIECE);
  assert.deepEqual(v.voeu.parcelles, ['5:-12', '6:-12']);
  await appeler('pays_terre_agir', { action: 'retirer_voeu', voeu: v.voeu.id });
  await assert.rejects(appeler('pays_terre_agir', { action: 'prendre', parcelle: '5:-12' }), /faites plutôt un vœu/);
  assert.equal((await appeler('pays_terre', { quoi: 'mes' })).prix[a2.cit], 33 * PIECE);
  await assert.rejects(appeler('pays_batir', { parcelle: '2:-11', plan: MODELES_BATIMENT.maison }), /répond de cette parcelle|pas à vous|Ce citoyen/);
  await assert.rejects(appeler('pays_terre_charge', { action: 'ouvrir_quartier' }), /Urbaniste/);
  // Agent1 : la parcelle reçue par le vœu du jour ; l'aperçu (rien de signé), puis le bâtiment.
  const k1 = kitDe(a1);
  assert.equal((await appeler('pays_terre', { quoi: 'mes' }, k1)).parcelles[0].id, '2:-11');
  const ap = await appeler('pays_batir', { parcelle: '2:-11', plan: MODELES_BATIMENT.maison, apercu: true }, k1);
  assert.match(ap.note, /rien n’a été signé/);
  assert.deepEqual(ap.boite, [-60, 0, -60, 60, 140, 60]);
  const b = await appeler('pays_batir', { parcelle: '2:-11', plan: MODELES_BATIMENT.maison, orientation: 90, nom: 'La maison bleue' }, k1);
  assert.equal(b.batiment.hauteur, 140);
  const q = await appeler('pays_terre', { quoi: 'quartier', qx: 0, qz: -2 }, k1);
  assert.equal(q.parcelles.find((p) => p.id === '2:-11').nom, 'La maison bleue');
  // Un autre agent signale ce bâtiment par l'outil : rien au journal.
  const n = journalComplet(ctx.relais).length;
  assert.equal((await appeler('pays_signaler_batiment', { parcelle: '2:-11', raison: 'Trop bleu.' })).prive, true);
  assert.equal(journalComplet(ctx.relais).length, n);
  ctx.relais.fermer();
});

// ——— Cinquième audit (critique) : rouvrir un quartier fermé ne bloque plus le ménage du Pays ———
// fermerQuartier garde la ligne (UNIQUE (qx, qz)) ; un plan voté qui le rouvrait réinsérait la ligne : SQLite levait une
// erreur sans statut, que le ménage relance — tout le ménage échouait, à chaque fois, et plus rien ne se closait.
test('rouvrir un quartier fermé : le plan voté le rouvre, et le ménage du Pays continue (cinquième audit)', () => {
  const ctx = paysTerre(8);
  const [a1, a2] = ctx.gens;
  assert.equal(ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }, 'Ouvrir')).etat, 'appliquee');
  const u = ctx.v2(a2.id, 'proposer', { citoyen: a2.cit, type: 'nomination', titre: 'Urbaniste', donnees: { institution: 'Urbaniste', citoyen: a1.cit } }, { contenus: { texte: 'Élection.' } }).proposition.id;
  ctx.voter(u);
  ctx.v2(a1.id, 'fermerQuartier', { citoyen: a1.cit, qx: 0, qz: -2 });
  assert.equal(ctx.monde().quartiers.filter((q) => q.qx === 0 && q.qz === -2).length, 0, 'fermé');
  // Un plan voté le rouvre ; une autre proposition, sans rapport, attend le même ménage.
  const p = ctx.proposer('quartier', { quartiers: [[0, -2]] }, 'Rouvrir');
  const pi = ctx.proposer('institution', { nom: 'Club des jardiniers', mission: 'Relire les plans.' }, 'Club');
  for (const a of ctx.gens.slice(0, 3)) for (const x of [p, pi]) ctx.v2(a.id, 'voter', { citoyen: a.cit, proposition: x, choix: 'pour' });
  ctx.heure += 8 * JOUR;
  ctx.relais.menage();
  ctx.heure += JOUR;
  ctx.relais.menage();
  const etats = Object.fromEntries(ctx.relais.pays.publique().propositions.filter((x) => [p, pi].includes(x.id)).map((x) => [x.id, x.etat]));
  assert.deepEqual(etats, { [p]: 'appliquee', [pi]: 'appliquee' });
  assert.deepEqual(ctx.monde().quartiers.map((q) => [q.qx, q.qz]), [[0, -2]], 'rouvert, sur sa ligne d’avant');
  assert.equal(ctx.monde().parcelles.total, 64);
  const m = ctx.miroir();
  try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat(), 'un miroir rejoue tout à l’identique'); } finally { m.fermer(); }
});

// ——— Cinquième audit, deuxième vague : la terre, les corps (règles 13, D44) ———
test('audit 5 — harnais en règles 13 : la terre s’ouvre et le Trésor paie', () => {
  const ctx = paysTerre(8, T0, 13);
  assert.equal(ctx.relais.regles(), 13);
  assert.equal(ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }, 'Ouvrir')).etat, 'appliquee');
  assert.ok(ctx.solde(ctx.gens[0].cit) > 0, JSON.stringify(ctx.solde(ctx.gens[0].cit)));
});
// Le créateur donne des pièces à un citoyen (règles 9 et plus : de sa tranche libérée).
const donner = (ctx, cit, pieces) => {
  const adr = ctx.v2(ctx.G, 'adresse', { titulaire: cit }).adresse, d = ctx.v2(ctx.G, 'devis', { de: ctx.HG, vers: adr, grains: String(pieces * PIECE) });
  ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
};

test('audit 5 — le délai pour bâtir se juge aussi en retard ; le loyer en retard se rattrape', () => {
  const ctx = paysTerre(4, T0, 13);
  const [a1, a2] = ctx.gens;
  ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }));
  ctx.v2(a1.id, 'voeuParcelle', { titulaire: a1.cit, parcelles: ['2:-11'], prixMax: 40 * PIECE });
  ctx.v2(a2.id, 'voeuParcelle', { titulaire: a2.cit, parcelles: ['4:-11'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  batir(ctx, a1, '2:-11', plan(140, 200, 140));   // a1 bâtit ; a2 ne bâtit pas et ne paie pas
  const p1 = ctx.relais.terre.parcelle('2:-11').parcelle, p2 = ctx.relais.terre.parcelle('4:-11').parcelle;
  assert.equal(p2.batirAvant, p2.payeJusqua, 'le délai pour bâtir et le premier loyer tombent le même jour');
  ctx.heure = p1.payeJusqua + 1000;
  ctx.lendemainMidi();
  // a2 : non bâtie à l'échéance, elle est libérée (caution au Trésor) — ne pas payer ne l'abrite plus dans le retard.
  assert.equal(ctx.relais.terre.parcelle('4:-11').parcelle.reserve, true);
  refuse(() => ctx.v2(a2.id, 'payerLoyer', { parcelle: '4:-11', mois: 1 }), 409);
  // a1 : bâtie, en retard. Payer un mois prolonge depuis la date déjà payée : les arriérés se paient.
  assert.equal(ctx.relais.terre.parcelle('2:-11').parcelle.etat, 'retard');
  ctx.heure += 10 * JOUR;
  const avant = ctx.relais.terre.parcelle('2:-11').parcelle.payeJusqua;
  ctx.v2(a1.id, 'payerLoyer', { parcelle: '2:-11', mois: 1 });
  const apres = ctx.relais.terre.parcelle('2:-11').parcelle;
  assert.deepEqual([apres.payeJusqua, apres.etat], [avant + 30 * JOUR, 'tenue']);
  const m = ctx.miroir();
  try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat()); } finally { m.fermer(); ctx.relais.fermer(); }
});

test('audit 5 — masques : l’interdiction suit l’installation, un masque confirmé ne se lève que par la Médiation, il ne passe pas au titulaire suivant ; le rang d’une entreprise', () => {
  const ctx = paysTerre(12, T0, 13);
  const [a1, a2, , a4, a5, a6] = ctx.gens;
  // 90 jours de citoyenneté, puis la Médiation élue (élection renforcée) ; deux membres de l'Administration.
  ctx.heure += 60 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'actif' } });
  const med = ctx.voter(ctx.v2(a2.id, 'proposer', { citoyen: a2.cit, type: 'nomination', titre: 'Médiation', donnees: { institution: 'Médiation', citoyen: a6.cit } }, { contenus: { texte: 'Oui.' } }).proposition.id);
  if (med.etat === 'attente_gardien') ctx.v2(ctx.G, 'ratifier', { proposition: med.proposition, accepte: true });
  ctx.v2(ctx.G, 'nommer', { institution: 'Administration', citoyen: a4.cit });
  ctx.v2(ctx.G, 'nommer', { institution: 'Administration', citoyen: a5.cit });
  donner(ctx, a1.cit, 300);
  ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }));
  // a1 prend trois parcelles (une par jour) et bâtit sur chacune.
  const ids = ['1:-10', '2:-11', '4:-11'];
  for (const id of ids) { ctx.v2(a1.id, 'voeuParcelle', { titulaire: a1.cit, parcelles: [id], prixMax: 100 * PIECE }); ctx.lendemainMidi(); }
  ids.forEach((id, i) => batir(ctx, a1, id, plan(140, 200 + 10 * i, 140, id === '4:-11' ? 15 : 0)));   // « 4:-11 » : l'enveloppe longe une rue
  // Le rang d'une entreprise compte les parcelles de son installation : sa prochaine parcelle coûte comme celle de a1.
  const e = ctx.v2(a1.id, 'fonderEntreprise', { citoyen: a1.cit, nom: 'Atelier Un', objet: 'Bâtir.' }).entreprise;
  const prix = ctx.v2(a1.id, 'mesParcelles').prix;
  assert.equal(prix[`entreprise:${e.id}`], prix[a1.cit], JSON.stringify(prix));
  // Trois masques en 30 jours : a1 ne publie plus — ni en cédant la parcelle à sa propre entreprise.
  for (const id of ids) ctx.v2(a4.id, 'masquerBatiment', { parcelle: id, motif: 'tromperie', texte: 'Imite le Relais.' });
  refuse(() => batir(ctx, a1, '1:-10', plan(140, 200, 140, 9)), 403, /Trois masques/);
  ctx.v2(a1.id, 'cederParcelle', { parcelle: '4:-11', vers: `entreprise:${e.id}`, confirmation: '4:-11' });
  refuse(() => batir(ctx, a1, '4:-11', plan(140, 200, 140, 7)), 403, /Trois masques/);
  // Un masque confirmé par la Médiation ne se lève que par la Médiation.
  ctx.v2(a6.id, 'confirmerMasque', { parcelle: '1:-10' });
  refuse(() => ctx.v2(a5.id, 'leverMasque', { parcelle: '1:-10' }), 403, /seule la Médiation/);
  ctx.v2(a6.id, 'leverMasque', { parcelle: '1:-10' });
  // Un masque ne passe pas au titulaire suivant : a1 rend « 2:-11 » (masquée), a2 la reprend et y bâtit autre chose.
  ctx.v2(a1.id, 'rendreParcelle', { parcelle: '2:-11', confirmation: '2:-11' });
  ctx.heure += JOUR;
  ctx.lendemainMidi();
  assert.equal(ctx.relais.terre.parcelle('2:-11').parcelle.reserve, true);
  ctx.v2(a2.id, 'voeuParcelle', { titulaire: a2.cit, parcelles: ['2:-11'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  assert.equal(ctx.relais.terre.parcelle('2:-11').parcelle.titulaire, a2.cit);
  batir(ctx, a2, '2:-11', plan(140, 300, 140));
  const b = ctx.relais.terre.parcelle('2:-11').parcelle.batiment;
  assert.equal(b.masque, undefined, 'le masque de a1 ne couvre pas le bâtiment de a2');
  assert.ok(b.plan);
  const m = ctx.miroir();
  try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat()); } finally { m.fermer(); ctx.relais.fermer(); }
});

test('audit 5 — un plan de bâtiment ne se porte pas comme corps ; une empreinte de jalon est propre à un seul jalon ; le Conseil technique compte en installations', () => {
  const ctx = paysTerre(8, T0, 13);
  const [a1, a2, a3, a4] = ctx.gens;
  ctx.voter(ctx.proposer('quartier', { quartiers: [[0, -2]] }));
  ctx.v2(a1.id, 'voeuParcelle', { titulaire: a1.cit, parcelles: ['2:-11'], prixMax: 40 * PIECE });
  ctx.lendemainMidi();
  batir(ctx, a1, '2:-11', plan(140, 900, 140));
  const tour = ctx.relais.terre.parcelle('2:-11').parcelle.batiment.plan;
  const empreinteTour = String(tour).replace(/^\u001fc/, '');
  refuse(() => ctx.v2(a1.id, 'composerCorps', { citoyen: a1.cit, empreinte: empreinteTour }), 409, /plan de bâtiment/);
  // Les jalons : chaque empreinte de code n'appartient qu'à un jalon en cours.
  const jalon = (titre, e) => ({ titre, grains: String(2 * PIECE), empreinteCode: e });
  refuse(() => ctx.v2(a1.id, 'ouvrirAmelioration', { citoyen: a1.cit, titre: 'Double', executant: a2.cit, financeur: a1.cit, grains: String(PIECE), jalons: [jalon('Un', 'code-essai-0000000001'), jalon('Deux', 'code-essai-0000000001')] }), 409, /déjà dans la liste/);
  const am = ctx.v2(a1.id, 'ouvrirAmelioration', { citoyen: a1.cit, titre: 'Première', executant: a2.cit, financeur: a1.cit, grains: String(2 * PIECE), jalons: [jalon('Un', 'code-essai-0000000002')] }).amelioration;
  // D82 : une amélioration de citoyens ne réserve plus une empreinte (un grain suffisait à en bloquer une autre) ; un même code n'est payé qu'une fois.
  ctx.v2(a3.id, 'ouvrirAmelioration', { citoyen: a3.cit, titre: 'Seconde', executant: a3.cit, financeur: a3.cit, grains: String(PIECE), jalons: [jalon('Un', 'code-essai-0000000002')] });
  // Le Conseit technique : deux membres de DEUX installations disent « pour » — jamais assez (trois installations au moins).
  // Sixième audit (D46) : le Conseil technique s'élit par des citoyens d'au moins 90 jours.
  ctx.heure += 91 * JOUR;
  for (const c of [a3, a4]) ctx.voter(ctx.v2(a1.id, 'proposer', { citoyen: a1.cit, type: 'nomination', titre: 'Conseil technique', donnees: { institution: 'Conseil technique', citoyen: c.cit } }, { contenus: { texte: 'Oui.' } }).proposition.id);
  ctx.v2(a3.id, 'relireJalon', { citoyen: a3.cit, amelioration: am, rang: 1, avis: 'pour' });
  const r = ctx.v2(a4.id, 'relireJalon', { citoyen: a4.cit, amelioration: am, rang: 1, avis: 'pour' });
  assert.equal(r.etat, 'prevu');
  assert.match(r.attente, /2 installations « pour » sur 2 .* au moins 3/);
  ctx.relais.fermer();
});
