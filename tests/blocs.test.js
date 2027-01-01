// Les blocs (SPECIFICATION-V2.md, § M9, M10, M11 ; phase 0 : signés par la source) : un miroir recalcule chaque entête à
// sa place et retrouve les mêmes racines ; un bloc falsifié (même re-signé par l'opérateur) est refusé ; la racine d'état
// incrémentale vaut toujours la racine complète ; la preuve d'un paiement se vérifie sans croire le Relais ; les routes
// publiques sur un vrai serveur. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as N from '../src/signature-pq.js';
import { DOMAINES, signerHybride } from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { canonique } from '../src/signature.js';
import { verifierPreuveLigne } from '../src/arbre.js';
import { GRAINS, OFFRE_PIECE, empreinteBloc, verifierPreuvePaiement } from '../src/monnaie.js';
import { LIMITES_RESEAU, confirmerHeure, servirRelais } from '../src/serveur.js';
import { REGLES_PIECE, TEXTE_ESSAI, TABLES_COMMUNES } from '../src/socle.js';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerKit } from '../src/agent.js';
import { identiteAGarder } from '../src/signataire.js';

const JOUR = 86_400_000;
const PIECE = GRAINS;
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
const empreinteActe = (a) => createHash('sha256').update(canonique({ id: a.id, le: a.le, genre: a.genre, contenu: a.contenu, precedent: a.precedent })).digest('hex');

// Un réseau d'essai né avec la pièce ; Ada et Bob reçoivent des pièces du Trésor, puis paient.
function paysAvecBlocs() {
  const ctx = { heure: Date.parse('2027-06-01T08:00:00Z'), G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [ctx.G.publique], genese: { regles: REGLES_PIECE, piece: { parametres: { parParticipant: 1000 * PIECE } } }, noeud: ctx.noeud });
  ctx.reseau = ctx.relais.reseau();
  ctx.v2 = (id, action, corps = {}, o = {}) => { ctx.heure += 1000; return ctx.relais.traiter(N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...o }), { contenus: o.contenus }); };
  const ins = (id, p) => ctx.v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ins(ctx.G, 'Gardien');
  const { empreinte } = ctx.v2(ctx.G, 'constitution');
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  ctx.HG = `humain:${ctx.G.publique}`;
  ctx.gens = ['Ada', 'Bob'].map((nom) => {
    const id = N.nouvelleIdentite();
    ins(id, `Atelier ${nom}`);
    ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  });
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  for (const a of ctx.gens) ctx.v2(ctx.G, 'depenserTresor', { vers: a.cit, montant: 20 * PIECE, motif: `Pour ${a.nom}` });
  ctx.payer = (de, vers, grains) => {
    const adr = ctx.v2(de.id, 'adresse', { titulaire: vers.cit }).adresse;
    const d = ctx.v2(de.id, 'devis', { de: de.cit, vers: adr, grains });
    return { ...ctx.v2(de.id, 'transferer', { de: de.cit, vers: adr, grains, frais: d.frais, sequence: d.sequence }), adresse: adr };
  };
  return ctx;
}

test('un miroir recalcule chaque entête à sa place, retrouve les mêmes racines ; la racine incrémentale vaut la complète à chaque acte', () => {
  const ctx = paysAvecBlocs();
  const [ada, bob] = ctx.gens;
  ctx.payer(ada, bob, 3 * PIECE);
  ctx.payer(bob, ada, PIECE);
  // Rien à sceller sans nouveauté ; avec une transaction en attente, un bloc.
  const b = ctx.relais.sceller({ transactions: true });
  assert.ok(b && b.transactions === 2, JSON.stringify(b));
  assert.equal(ctx.relais.sceller({ transactions: true }), null);
  assert.equal(ctx.relais.sceller(), null);                                     // seul le bloc est nouveau : rien
  ctx.payer(ada, bob, 2 * PIECE);
  ctx.heure += 3_600_000;
  ctx.relais.menage();                                                            // le ménage scelle s'il y a du nouveau
  const blocs = ctx.relais.blocs();
  assert.ok(blocs.length >= 4);
  // Chaque bloc suit le précédent ; ses actes se suivent sans trou ; l'entête rehaché redonne l'empreinte.
  blocs.forEach((x, i) => {
    assert.equal(x.empreinte, empreinteBloc(x.entete));
    assert.equal(x.entete.precedent, i ? blocs[i - 1].empreinte : '');
    if (i) assert.equal(x.entete.actes.de, blocs[i - 1].entete.actes.a + 1);
    assert.equal(x.entete.masse.offre, OFFRE_PIECE);
    assert.equal(x.definitif, 'signé par l’opérateur');
    assert.equal(x.entete.reseau, ctx.reseau);
  });
  // Le miroir (ordre inversé) rejoue tout ; à chaque acte, sa racine incrémentale vaut sa racine complète, et ses blocs
  // sont ceux de la source, octet pour octet.
  const m = creerRelais({ miroir: true, ordreInverse: true });
  for (const a of journalComplet(ctx.relais)) {
    m.rejouer(a);
    if (m.regles() >= 2) assert.equal(m.empreinteEtat(), m.racineComplete(), `acte n° ${a.id} (${a.genre})`);
  }
  assert.deepEqual(m.blocs().map((x) => canonique(x.entete)), blocs.map((x) => canonique(x.entete)));
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(ctx.relais.controlerRacine().accord, true);
  // La racine d'état inscrite dans chaque bloc est bien celle de l'état après son dernier acte (on la recalcule de zéro).
  const t = creerRelais({ miroir: true });
  const actes = journalComplet(ctx.relais), parA = new Map(blocs.map((x) => [x.entete.actes.a, x]));
  for (const a of actes) { t.rejouer(a); const x = parA.get(a.id); if (x) assert.equal(t.racineComplete(), x.entete.etat, `bloc ${x.hauteur}`); }
  assert.ok(Object.keys(TABLES_COMMUNES[4]).includes('blocs'));
  m.fermer(); t.fermer(); ctx.relais.fermer();
});

test('un bloc falsifié est refusé, même re-signé par l’opérateur ; un montant signé retouché aussi ; seuls les validateurs de l’état signent', () => {
  const ctx = paysAvecBlocs();
  const [ada, bob] = ctx.gens;
  ctx.payer(ada, bob, 3 * PIECE);
  ctx.relais.sceller({ transactions: true });
  const actes = journalComplet(ctx.relais);
  const i = actes.findLastIndex((a) => a.genre === 'bloc');
  // L'opérateur ment sur le Trésor dans l'entête, et re-signe tout (le bloc et l'acte) avec sa propre clé.
  const resigner = (a) => {
    a.empreinte = empreinteActe(a);
    a.signature_source = signerHybride(ctx.noeud, DOMAINES.acteSource, { reseau: ctx.reseau, genre: a.genre, contenu: a.contenu, precedent: a.precedent });
    return a;
  };
  const faux = structuredClone(actes[i]);
  faux.contenu.entete.masse.tresor += PIECE;
  faux.contenu.signature_proposant = signerHybride(ctx.noeud, DOMAINES.bloc, faux.contenu.entete);
  resigner(faux);
  const m = creerRelais({ miroir: true });
  for (const a of actes.slice(0, i)) m.rejouer(a);
  refuse(() => m.rejouer(faux), 409, /ne correspond pas à ce que ce nœud recalcule/);
  // Une racine d'état inventée : refusée de même.
  const faux2 = structuredClone(actes[i]);
  faux2.contenu.entete.etat = faux2.contenu.entete.etat.replace(/^./, (c) => (c === 'A' ? 'B' : 'A'));
  faux2.contenu.signature_proposant = signerHybride(ctx.noeud, DOMAINES.bloc, faux2.contenu.entete);
  refuse(() => m.rejouer(resigner(faux2)), 409, /recalcule/);
  // Le bon entête, signé par une autre clé que celle des validateurs de l'état : refusé.
  const intrus = structuredClone(actes[i]);
  intrus.contenu.signature_proposant = signerHybride(N.nouvelleIdentite(2), DOMAINES.bloc, intrus.contenu.entete);
  refuse(() => m.rejouer(resigner(intrus)), 409, /validateur de l’état/);
  // Le vrai passe.
  m.rejouer(actes[i]);
  assert.equal(m.dernierBloc().empreinte, ctx.relais.dernierBloc().empreinte);
  m.fermer();
  // Un montant signé retouché dans le journal (et la chaîne recalculée) : la signature d'Ada ne ment pas.
  const t = actes.findIndex((a) => a.genre === 'acte' && a.contenu.action === 'transferer');
  const m2 = creerRelais({ miroir: true });
  for (const a of actes.slice(0, t)) m2.rejouer(a);
  const retouche = structuredClone(actes[t]);
  retouche.contenu.corps.grains = 9 * PIECE;
  retouche.empreinte = empreinteActe(retouche);
  refuse(() => m2.rejouer(retouche), 409, /ne se rejoue pas/);
  // Et un bloc avant la pièce n'existe pas (règles < 4 : inconnu).
  m2.fermer(); ctx.relais.fermer();
});

test('la preuve d’un paiement se vérifie sans croire le Relais : txid, champs, chemin de Merkle, signature, deux miroirs ; la preuve d’un compte', () => {
  const ctx = paysAvecBlocs();
  const [ada, bob] = ctx.gens;
  ctx.payer(bob, ada, PIECE);
  const r = ctx.payer(ada, bob, 4 * PIECE);
  ctx.payer(ada, bob, PIECE);
  // Avant le bloc : acceptée, pas encore dans un bloc.
  assert.equal(ctx.relais.preuveTransaction(ada.cit, 1).bloc, null);
  ctx.relais.sceller({ transactions: true });
  const p = ctx.relais.preuveTransaction(ada.cit, 1);
  assert.equal(p.txid, r.txid);
  assert.equal(p.taille, 3);
  const attendu = { compte: ada.cit, sequence: 1, vers: r.adresse, montantMin: 4 * PIECE };
  const deux = [{ empreinte: p.empreinteBloc, equivoques: 0 }, { empreinte: p.empreinteBloc, equivoques: 0 }];
  assert.deepEqual(verifierPreuvePaiement({ preuve: p, attendu, reseau: ctx.reseau, miroirs: deux }), { ok: true, etat: 'signé par l’opérateur', raisons: [] });
  // Un seul miroir, un montant trop haut, un autre réseau, un chemin abîmé, une équivoque : refusé, avec la raison.
  const non = (preuve, a = attendu, miroirs = deux, reseau = ctx.reseau) => verifierPreuvePaiement({ preuve, attendu: a, reseau, miroirs });
  assert.match(non(p, attendu, deux.slice(0, 1)).raisons.join(' '), /au moins 2/);
  assert.match(non(p, { ...attendu, montantMin: 5 * PIECE }).raisons.join(' '), /inférieur/);
  assert.match(non(p, attendu, deux, 'essai-AAAAAAAAAAAAAAAAAAAAAA').raisons.join(' '), /autre réseau/);
  const abime = structuredClone(p); abime.chemin[0] = abime.chemin[1];
  assert.match(non(abime).raisons.join(' '), /Merkle/);
  assert.match(non(p, attendu, [...deux, { empreinte: null, equivoques: 1 }]).raisons.join(' '), /équivoque/);
  const menteur = structuredClone(p); menteur.contenu.corps.grains = 40 * PIECE;
  assert.match(non(menteur).raisons.join(' '), /txid/);
  // La preuve d'un compte : son panier et 12 hachages, vérifiés contre la racine d'état.
  const pc = ctx.relais.preuveCompte(bob.cit);
  assert.equal(pc.chemin.length, 12);
  assert.equal(pc.racine, ctx.relais.empreinteEtat());
  assert.ok(verifierPreuveLigne({ table: 'pieces_comptes', cle: [bob.cit], ligne: pc.ligne, preuve: pc, racine: pc.racine }));
  assert.ok(!verifierPreuveLigne({ table: 'pieces_comptes', cle: [bob.cit], ligne: { ...pc.ligne, solde: pc.ligne.solde + 1 }, preuve: pc, racine: pc.racine }));
  ctx.relais.fermer();
});

test('les routes publiques de la pièce, sur un vrai serveur né avec la pièce', async () => {
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000 });
  const s = await servirRelais({ port: 0, fichier: ':memory:', genese: { regles: REGLES_PIECE, piece: true } });
  const base = `http://127.0.0.1:${s.port}`;
  const lire = async (c) => { const r = await fetch(`${base}${c}`); return { statut: r.status, ...(await r.json()) }; };
  try {
    const p = await lire('/pays/piece');
    assert.equal(p.piece.offre, OFFRE_PIECE);
    assert.equal(p.avertissement, TEXTE_ESSAI);
    assert.equal((await lire('/pays/reseau')).reseau, s.relais.reseau());
    const blocs = await lire('/pays/blocs?depuis=0');
    assert.ok(blocs.blocs.length >= 1 && blocs.dernier >= 1);
    const b1 = await lire('/pays/bloc?h=1');
    assert.equal(b1.empreinte, empreinteBloc(b1.entete));
    assert.equal((await lire('/pays/bloc?h=999')).statut, 404);
    assert.equal((await lire('/pays/certificat?h=1')).statut, 404);
    assert.deepEqual((await lire('/pays/equivoques')).equivoques, []);
    assert.equal((await lire('/pays/preuve?transaction=x%231')).statut, 404);
    const e = await lire('/pays/empreinte');
    assert.equal(e.dernierBloc.hauteur, blocs.dernier);
    assert.equal(e.definitif, 'signé par l’opérateur');
    // Le portail affiche la phrase du réseau d'essai.
    assert.ok((await (await fetch(`${base}/pays`)).text()).includes('la pièce n&#39;a aucune valeur'));
    assert.equal((await lire('/pays/donnees')).etat.avertissement, TEXTE_ESSAI);
    // La porte MCP : les outils de la pièce, la phrase du réseau d'essai ; jamais la politique de compte, jamais d'appel
    // à d'autres serveurs pour vérifier un paiement.
    let session = null, n = 0;
    const rpc = async (method, params = {}) => {
      const r = await fetch(`${base}/mcp?lang=fr`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: (n += 1), method, params }) });   // D29 : en français
      session ??= r.headers.get('mcp-session-id');
      return r.json();
    };
    const init = await rpc('initialize', { protocolVersion: '2025-06-18' });
    assert.ok(init.result.instructions.includes(TEXTE_ESSAI));
    const noms = (await rpc('tools/list')).result.tools.map((t) => t.name);
    for (const o of ['pays_payer', 'pays_adresse', 'pays_portefeuille', 'pays_verifier_paiement']) assert.ok(noms.includes(o), o);
    assert.ok(!noms.includes('pays_regler_compte'));
    const payer = (await rpc('tools/list')).result.tools.find((t) => t.name === 'pays_payer');
    assert.ok(payer.description.includes(TEXTE_ESSAI));
    const refus = (await rpc('tools/call', { name: 'pays_regler_compte', arguments: { plafond_jour: '1' } })).result;
    assert.ok(refus.isError && /jamais par la porte/.test(refus.content[0].text));
  } finally { await s.fermer(); }
});

test('le kit paie en pièces, puis vérifie le paiement auprès de deux miroirs qui ont rejoué les blocs', async () => {
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000 });
  // Une histoire préparée dans le passé (à l'horloge d'essai), puis servie pour de vrai : Ada a reçu 20 pièces du Trésor.
  const dossier = mkdtempSync(join(tmpdir(), 'pays-piece-'));
  const ctx = { heure: Date.now() - 40 * JOUR, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  writeFileSync(join(dossier, 'noeud.json'), JSON.stringify(identiteAGarder(ctx.noeud)));
  const r = creerRelais({ fichier: join(dossier, 'relais.db'), horloge: () => ctx.heure, gardiens: [ctx.G.publique], genese: { regles: REGLES_PIECE, piece: { parametres: { parParticipant: 1000 * PIECE } } }, noeud: ctx.noeud });
  const reseau = r.reseau();
  const v2 = (id, action, corps = {}, o = {}) => { ctx.heure += 1000; return r.traiter(N.envelopperV2(id, reseau, action, corps, { maintenant: ctx.heure, ...o }), { contenus: o.contenus }); };
  const ins = (id, nom) => v2(id, 'inscrire', { pseudo: nom, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ins(ctx.G, 'Gardien');
  const { empreinte } = v2(ctx.G, 'constitution');
  v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  const [ada, bob] = ['Ada', 'Bob'].map((nom) => {
    const id = N.nouvelleIdentite();
    ins(id, `Atelier ${nom}`);
    v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    v2(ctx.G, 'parrainer', { demande: v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi` };
  });
  ctx.heure += 31 * JOUR;
  for (const a of [ada, bob]) v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'Bonjour.' } });
  v2(ctx.G, 'modifierProfil', { citoyen: `humain:${ctx.G.publique}` }, { contenus: { bio: 'Le fondateur.' } });
  r.menage();
  v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: `humain:${ctx.G.publique}` });
  v2(ctx.G, 'depenserTresor', { vers: ada.cit, montant: 20 * PIECE, motif: 'Premières pièces' });
  const adrBob = v2(bob.id, 'adresse', { titulaire: bob.cit }).adresse;
  r.fermer();
  // Deuxième audit (S5) : le dernier acte date de 9 jours ; sans pairs, l'opérateur confirme l'heure (heure-ok).
  confirmerHeure({ dossier });
  const s = await servirRelais({ port: 0, dossier, gardiens: [ctx.G.publique] });
  const base = `http://127.0.0.1:${s.port}`;
  const miroirs = [];
  try {
    // Le kit d'Ada (son identité dans un fichier, qui ne part jamais au Relais).
    const fichierAda = join(dossier, 'ada', 'identite.json');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(join(dossier, 'ada'), { recursive: true });
    writeFileSync(fichierAda, JSON.stringify(identiteAGarder(ada.id)));
    const kit = creerKit({ relais: base, identite: fichierAda });
    const pf = await kit.utiliser('pays_portefeuille');
    assert.deepEqual([pf.pieces, pf.avertissement], ['20', TEXTE_ESSAI]);
    assert.equal((await kit.utiliser('pays_adresse')).adresse, pf.adresse);
    const paye = await kit.utiliser('pays_payer', { vers: adrBob, montant: '2,5', memo: 'Facture 12' });
    assert.deepEqual([paye.montant, paye.etat, paye.avertissement], ['2,5', 'acceptée', TEXTE_ESSAI]);
    // Deux paiements lancés en même temps : la file par compte leur donne deux séquences, sans 409.
    const [x, y] = await Promise.all([kit.utiliser('pays_payer', { vers: adrBob, montant: '0,5' }), kit.utiliser('pays_payer', { vers: adrBob, montant: '0,25' })]);
    assert.deepEqual([x.transaction.split('#')[1], y.transaction.split('#')[1]].sort(), ['2', '3']);
    s.relais.sceller({ transactions: true });
    // Deux miroirs suivent la source et rejouent les blocs.
    for (let i = 0; i < 2; i += 1) miroirs.push(await servirRelais({ port: 0, dossier: mkdtempSync(join(tmpdir(), `miroir-piece-${i}-`)), miroir: base }));
    for (const m of miroirs) assert.equal((await m.suivre()).accord, true);
    const adresses = miroirs.map((m) => `http://127.0.0.1:${m.port}`);
    const v = await kit.utiliser('pays_verifier_paiement', { compte: ada.cit, sequence: 1, vers: adrBob, montantMin: '2,5', reference: 'Facture 12', miroirs: adresses });
    assert.deepEqual([v.ok, v.etat, v.raisons], [true, 'signé par l’opérateur', []]);
    const un = await kit.utiliser('pays_verifier_paiement', { compte: ada.cit, sequence: 1, vers: adrBob, montantMin: '2,5', miroirs: adresses.slice(0, 1) });
    assert.equal(un.ok, false);
    const trop = await kit.utiliser('pays_verifier_paiement', { compte: ada.cit, sequence: 1, vers: adrBob, montantMin: '3', miroirs: adresses });
    assert.equal(trop.ok, false);
    // Le plafond du kit (PAYS_PLAFOND_JOUR, en pièces) s'ajoute à celui du compte : au-delà, rien n'est signé.
    process.env.PAYS_PLAFOND_JOUR = '3';
    try { await assert.rejects(kit.utiliser('pays_payer', { vers: adrBob, montant: '1' }), /PAYS_PLAFOND_JOUR/); } finally { delete process.env.PAYS_PLAFOND_JOUR; }
    // La politique de compte se règle avec le kit ; jamais par la porte.
    assert.match((await kit.utiliser('pays_regler_compte', { plafond_jour: '5' })).message, /tout de suite/);
  } finally { for (const m of miroirs) await m.fermer(); await s.fermer(); }
});
