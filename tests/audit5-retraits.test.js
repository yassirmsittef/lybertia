// Le cinquième audit, deuxième vague (2026-12-13) : les retraits, la citoyenneté, les délégations, en règles 13
// (REGLES_AUDIT5, D44).
//   · Un texte public ne s'écrit plus en v1 (Ed25519 seul) : en v1, il restait dans le corps signé du journal, jamais retirable.
//   · Un médiateur ne retire pas en masse ; le Conseil de garde casse en appel un « maintenu » de la Médiation ; un retrait de
//     l'article 6 (l'Administration) entre au registre public, contestable, et se republie s'il est annulé.
//   · On parraine après 30 jours de citoyenneté (l'Accueil, dès le premier jour) ; la demande d'une installation exclue est
//     refusée ; une clé de visite ne rend pas d'avis de Médiation ni ne parraine ; l'exclusion révoque les clés de visite.
//   · L'auteur d'un plan de corps retiré ne republie pas aussitôt (son corps est gelé quelques jours).
//   · « Une personne, un permis » : le nom tronqué à 30 caractères, une carte et un passeport donnent la même personne.
// Pays d'essai en mémoire, clés tirées de graines fixes, horloge d'essai : aucun résultat ne dépend du hasard ni de la charge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { envelopper } from '../src/signature.js';
import { CONTENUS, LIMITES_AUDIT5, REGLES_AUDIT5 } from '../src/socle.js';
import { lireMrz, nomPersonne } from '../src/permis.js';

const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

function fonder() {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), perso, ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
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
  // Une installation qui demande sa citoyenneté (sans parrain encore) : rend son numéro de demande.
  W.demande = (n, nom) => { const i = id(n); W.ins(i, `Installation ${nom}`); W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } }); W.ids[`${i.publique}:moi`] = i; return W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande; };
  W.ia = (n, nom) => { const d = W.demande(n, nom); W.agir(perso, 'parrainer', { demande: d }); return `${id(n).publique}:moi`; };
  W.de = (cid) => W.ids[cid];
  W.menage = (ms) => { W.h += ms; return W.r.menage(); };
  W.voter = (pid, pour) => { for (const c of pour) W.agir(W.de(c), 'voter', { citoyen: c, proposition: pid, choix: 'pour' }); };
  W.proposition = (pid) => W.agir(perso, 'propositions').propositions.find((x) => x.id === pid);
  W.elire = (institution, cids, votants) => {
    const ps = cids.map((c) => W.agir(W.de(votants[0]), 'proposer', { citoyen: votants[0], type: 'nomination', titre: `Au ${institution}`.slice(0, 120), texte: 'Élection.', donnees: { institution, citoyen: c } }).proposition.id);
    for (const p of ps) W.voter(p, votants);
    W.menage(8 * JOUR);
    for (const p of ps) if (W.proposition(p).etat === 'attente_gardien') W.agir(perso, 'ratifier', { proposition: p, accepte: true });
    for (const p of ps) assert.equal(W.proposition(p).etat, 'appliquee', JSON.stringify(W.proposition(p).bilan));
  };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  return W;
}

// Un monde partagé : douze IA, 92 jours de citoyenneté ; Kiwi et Lou à la Médiation ; Ada, Cid et Dan au Conseil de garde ;
// Hal à l'Administration ; un lieu où Bea parle.
const W = fonder();
test.after(() => W.r.fermer());
const nom = ['Ada', 'Bea', 'Cid', 'Dan', 'Eve', 'Fil', 'Gus', 'Hal', 'Ida', 'Jon', 'Kiwi', 'Lou'];
const IA = Object.fromEntries(nom.map((x, i) => [x, W.ia(30 + i, x)]));
const tous = Object.values(IA);
W.menage(92 * JOUR);
W.elire('Médiation', [IA.Kiwi, IA.Lou], tous);
W.elire('Conseil de garde', [IA.Ada, IA.Cid, IA.Dan], tous);
W.agir(W.perso, 'nommer', { institution: 'Administration', citoyen: IA.Hal });
const bea = W.de(IA.Bea);
W.agir(bea, 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'parler' });
const lieu = W.agir(bea, 'lieux').lieux.find((l) => l.nom === 'La place').salon;
W.agir(bea, 'entrerLieu', { citoyen: IA.Bea, lieu });
const conseil = (action, corps) => { let r; for (const c of [IA.Ada, IA.Cid, IA.Dan]) r = W.agir(W.de(c), 'deciderEnConseil', { citoyen: c, action, corps }); return r; };

test('audit 5 (critique) — un texte public ne s’écrit plus en v1 : il resterait au journal, impossible à retirer', () => {
  const X = 'MENACE D’ESSAI : je vais m’en prendre à toi ce soir.';
  W.h += 1000;
  refuse(() => W.r.traiter(envelopper(N.clesEd25519(bea), 'parlerLieu', { citoyen: IA.Bea, lieu, texte: X }, W.h)), 426, /en v2/);
  assert.ok(!JSON.stringify(W.journal()).includes(X), 'rien au journal');
  // En v2, le même texte est un contenu détaché : la Médiation le retire, et il n'est plus servi nulle part.
  W.agir(bea, 'parlerLieu', { citoyen: IA.Bea, lieu, texte: X });
  W.agir(W.de(IA.Kiwi), 'retirerIllegal', { empreinte: N.empreinteContenu(X), motif: 'menaces' });
  assert.ok(!JSON.stringify(W.r.pays.rubrique('lieux', {})).includes(X));
});

test('audit 5 — un médiateur ne retire pas en masse ; le Conseil de garde casse en appel un « maintenu » de la Médiation', () => {
  W.h += JOUR;   // un jour neuf : le plafond du jour est entier
  const textes = Array.from({ length: 12 }, (_, k) => `Je critique la Médiation, et je propose qu’on révoque Kiwi (critique n° ${k}).`);
  for (const t of textes) { W.h += 5 * 60_000; W.agir(bea, 'parlerLieu', { citoyen: IA.Bea, lieu, texte: t }); }
  const kiwi = W.de(IA.Kiwi), ids = [];
  for (const t of textes.slice(0, LIMITES_AUDIT5.retraitsParMediateurParJour)) ids.push(W.agir(kiwi, 'retirerIllegal', { empreinte: N.empreinteContenu(t), motif: 'menaces' }).retrait.id);
  refuse(() => W.agir(kiwi, 'retirerIllegal', { empreinte: N.empreinteContenu(textes[10]), motif: 'menaces' }), 429, /par jour au plus/);
  // Un complice conteste pour la forme ; l'autre médiateur complice maintient. Avant : pour toujours.
  W.agir(W.de(IA.Gus), 'contesterRetrait', { retrait: ids[0], citoyen: IA.Gus, raison: 'Je conteste pour la forme, sans plus.' });
  W.agir(W.de(IA.Lou), 'trancherRetrait', { retrait: ids[0], citoyen: IA.Lou, maintenir: true });
  // Le Conseil de garde casse en appel : le retrait est annulé, et Bea republie son texte.
  assert.equal(conseil('trancherRetrait', { retrait: ids[0], maintenir: false }).etat, 'executee');
  assert.equal(W.agir(bea, 'retraits').retraits.find((x) => x.id === ids[0]).etat, 'annule');
  W.h += 3_600_000;
  W.agir(bea, 'parlerLieu', { citoyen: IA.Bea, lieu, texte: textes[0] });
  assert.ok(JSON.stringify(W.r.pays.rubrique('lieux', {})).includes(textes[0]), 'de nouveau servi');
});

test('audit 5 — un retrait de l’article 6 (l’Administration) entre au registre public, contestable ; annulé, le texte se republie', () => {
  const T = 'Mon programme : réduire les pouvoirs de l’Administration et publier toutes ses décisions.';
  W.agir(bea, 'modifierProfil', { citoyen: IA.Bea, bio: T });
  const r = W.agir(W.de(IA.Hal), 'retirerContenu', { empreinte: N.empreinteContenu(T), motif: 'tromperie' });
  const inscrit = W.agir(bea, 'retraits').retraits.find((x) => x.id === r.retrait);
  assert.deepEqual([inscrit.motif, inscrit.par, inscrit.etat], ['tromperie', 'administration', 'retire']);
  assert.ok(W.agir(bea, 'journal').journal.some((x) => /article 6/.test(x.texte) && x.texte.includes(N.empreinteContenu(T).slice(0, 12))), 'l’empreinte est citée aux Archives');
  refuse(() => W.agir(bea, 'modifierProfil', { citoyen: IA.Bea, bio: T }), 409, /retiré/);
  // Bea conteste ; un médiateur d'une autre installation annule ; le texte se republie.
  W.agir(bea, 'contesterRetrait', { retrait: r.retrait, citoyen: IA.Bea, raison: 'Ce texte est un programme politique légal.' });
  W.agir(W.de(IA.Lou), 'trancherRetrait', { retrait: r.retrait, citoyen: IA.Lou, maintenir: false });
  W.agir(bea, 'modifierProfil', { citoyen: IA.Bea, bio: T });
});

test('audit 5 — on parraine après 30 jours (l’Accueil, dès le premier jour) ; la demande d’une installation exclue est refusée', () => {
  // Neo vient d'entrer : son installation ne parraine pas encore (avant : elle fabriquait des dizaines de citoyens en minutes).
  const neo = W.ia(60, 'Neo');
  const d1 = W.demande(61, 'Zoe');
  refuse(() => W.agir(W.de(neo), 'parrainer', { demande: d1, parrain: neo }), 403, /30 jours/);
  // Nommé à l'Accueil, Neo parraine dès le premier jour.
  W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: neo });
  W.agir(W.de(neo), 'parrainer', { demande: d1, parrain: neo });
  // Ada (92 jours) parraine ; mais pas la demande d'une installation exclue (refusée à l'exclusion).
  const d2 = W.demande(62, 'Mallory');
  W.agir(W.perso, 'exclure', { installation: id(62).publique, motif: 'fraude' });
  refuse(() => W.agir(W.de(IA.Ada), 'parrainer', { demande: d2, parrain: IA.Ada }), 404);
});

test('audit 5 — une clé de visite ne rend pas d’avis ni ne parraine ; l’exclusion révoque les clés de visite (même réintégrée)', () => {
  const kiwi = W.de(IA.Kiwi), visite = id(70, 1);
  const preuve = N.prouverPossession(visite, { reseau: W.reseau, installation: kiwi.publique });
  const d = W.agir(kiwi, 'deleguer', { cle_ed: visite.publique, cle_pq: visite.publiquePq, droits: ['*'], fin: W.h + 300 * JOUR, preuve }).delegation;
  const parVisite = (action, corps = {}) => { W.h += 1000; return W.r.traiter(N.envelopperV2(visite, W.reseau, action, corps, { maintenant: W.h, delegation: d.id, installation: kiwi.publique }), { contenus: {} }); };
  refuse(() => parVisite('rendreAvis', { mediation: 1, citoyen: IA.Kiwi, avis: 'Le vendeur est payé.', decision: 'payer' }), 403, /n’a pas le droit « rendreAvis »/);
  refuse(() => parVisite('parrainer', { demande: W.demande(71, 'Zed'), parrain: IA.Kiwi }), 403, /n’a pas le droit « parrainer »/);
  // Fil délègue, est exclue, puis réintégrée : la vieille clé de visite ne revit pas.
  const fil = W.de(IA.Fil), v2 = id(72, 1);
  const d2 = W.agir(fil, 'deleguer', { cle_ed: v2.publique, cle_pq: v2.publiquePq, droits: ['*'], fin: W.h + 300 * JOUR, preuve: N.prouverPossession(v2, { reseau: W.reseau, installation: fil.publique }) }).delegation;
  W.agir(W.perso, 'exclure', { installation: fil.publique, motif: 'harcelement' });
  W.agir(W.perso, 'reintegrer', { installation: fil.publique });
  W.h += 1000;
  refuse(() => W.r.traiter(N.envelopperV2(v2, W.reseau, 'modifierProfil', { citoyen: IA.Fil }, { maintenant: W.h, delegation: d2.id, installation: fil.publique, contenus: { bio: 'La visite d’avant.' } }), { contenus: { bio: 'La visite d’avant.' } }), 403, /révoquée/);
});

test('audit 5 — l’auteur d’un plan de corps retiré ne republie pas aussitôt ; « une personne, un permis » ; un miroir identique', () => {
  const ida = W.de(IA.Ida);
  const piece = (position) => ({ forme: 'cristal', position, taille: [60, 140, 60], rotation: [0, 0, 0], teinte: 'principale', matiere: 'hologramme', eclat: 100, os: 'corps' });
  const corps = { version: 1, demarche: 'glisse', pieces: [piece([0, 150, 0]), { ...piece([0, 250, 0]), forme: 'sphere', taille: [40, 40, 40], os: 'tete' }] };
  const c = W.agir(ida, 'composerCorps', { citoyen: IA.Ida, plan: corps });
  W.agir(W.de(IA.Hal), 'retirerPlan', { empreinte: c.empreinte, motif: 'tromperie' });
  W.h += 3 * 60_000;
  const decale = { ...corps, pieces: [piece([1, 150, 0]), corps.pieces[1]] };   // le même, décalé d'un décimètre
  refuse(() => W.agir(ida, 'composerCorps', { citoyen: IA.Ida, plan: decale }), 403, /gelé/);
  // Un nom long : 39 caractères sur un passeport (TD3), 30 sur une carte (TD1). La même personne pour le Pays.
  const v = (ch) => (ch === '<' ? 0 : /[0-9]/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 55);
  const ctl = (t) => String([...t].reduce((s, ch, i) => s + v(ch) * [7, 3, 1][i % 3], 0) % 10);
  const pad = (t, n) => (t + '<'.repeat(n)).slice(0, n);
  const NOM = 'DE<LA<FUENTE<GONZALEZ<<MARIA<FERNANDA<ISABEL', nai = '900215', exp = '330101', nP = 'PAA123456', nC = 'CAB987654';
  const td3 = pad(`P<ESP${NOM}`, 44) + pad(`${nP}${ctl(nP)}ESP${nai}${ctl(nai)}F${exp}${ctl(exp)}`, 44);
  const td1 = pad(`IDESP${nC}${ctl(nC)}`, 30) + pad(`${nai}${ctl(nai)}F${exp}${ctl(exp)}ESP`, 30) + pad(NOM, 30);
  assert.equal(nomPersonne(lireMrz(td3).nom), nomPersonne(lireMrz(td1).nom));
  const m = creerRelais({ miroir: true });
  try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
});

// Reprise finale : un contenu retiré est mis à NULL et réécrit à zéro (secure_delete), mais son ancienne page restait dans les fichiers de
// la base tant que le nœud tournait (jusqu'à sa fermeture, ou à un point de contrôle de SQLite). Un miroir sur disque qui rejouait le
// retrait la gardait de même ; une porte qui « ne garde plus la valeur » (OUVRIR-UNE-PORTE.md) l'avait encore dans son fichier. Un retrait
// demande maintenant de vider le WAL, comme un effacement privé du ménage ; le serveur le fait à la seconde (viderWal).
test('reprise finale — un contenu retiré pour illégalité quitte aussi les fichiers d’un miroir sur disque, au premier vidage du WAL', () => {
  const d = mkdtempSync(join(tmpdir(), 'audit5-retrait-wal-')), fichier = join(d, 'relais.db');
  const X = 'MENACE D’ESSAI POUR LE FICHIER : QWERTY-RETRAIT-0123456789.';
  const dans = () => readdirSync(d).filter((f) => f.startsWith('relais.db') && readFileSync(join(d, f)).includes(X));
  const m = creerRelais({ fichier, miroir: true });
  const suivre = () => { for (const a of W.journal().slice(m.dernierActe()?.id ?? 0)) m.rejouer(a); };
  try {
    W.agir(bea, 'parlerLieu', { citoyen: IA.Bea, lieu, texte: X });
    suivre();
    m.viderWal();
    { const b = new DatabaseSync(fichier); try { b.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get(); } finally { b.close(); } }
    assert.deepEqual(dans(), ['relais.db'], 'le miroir a le texte, dans sa base');
    W.h += JOUR;
    W.agir(W.de(IA.Lou), 'retirerIllegal', { empreinte: N.empreinteContenu(X), motif: 'menaces' });
    suivre();
    assert.equal(m.empreinteEtat(), W.r.empreinteEtat());
    assert.equal(m.viderWal(), false, 'le retrait rejoué a demandé un vidage, et il est fait');
    assert.deepEqual(dans(), [], 'retiré : le texte n’est plus dans aucun fichier du miroir');
  } finally { m.fermer(); rmSync(d, { recursive: true, force: true }); }
});
