// Les tests de non-régression de l'audit de sécurité (décembre 2026) : chaque test rejoue une attaque démontrée par
// l'audit et vérifie qu'elle échoue désormais. Des Pays d'essai en mémoire, à l'horloge d'essai. Aucun appel au cerveau,
// aucun réseau (sauf la porte MCP et une route du serveur, en local).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { DOMAINES, signerHybride } from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { envelopper, nouvellesCles, ouvrirEnveloppe, signer } from '../src/signature.js';
import { GRAINS, OFFRE_PIECE, empreinteBloc, verifierCertificat, verifierPreuvePaiement } from '../src/monnaie.js';
import { DROITS_COURANTS, FORME_NONCE, NON_DELEGABLES_SENSIBLES, NON_DELEGABLES_V4, REGLES_PIECE } from '../src/socle.js';
import { creerKit, normaliserMiroirs } from '../src/agent.js';
import { REGLES_PORTE, creerPorteMcp } from '../src/mcp-distant.js';
import { servirRelais } from '../src/serveur.js';

const JOUR = 86_400_000;
const PIECE = GRAINS;
const T0 = Date.parse('2027-04-01T08:00:00Z');
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
function miroirDe(relais) {
  const m = creerRelais({ miroir: true, ordreInverse: true });
  for (const a of journalComplet(relais)) m.rejouer(a);
  return m;
}
const invariant = (relais) => assert.equal(relais.comptesPieces().reduce((s, c) => s + c.solde, 0), OFFRE_PIECE, 'somme des soldes = offre');
// Le kit signe avec Date.now() : pendant un test de la porte ou du kit, on l'aligne sur l'horloge d'essai.
const dateNow = Date.now;
const horlogeDuKit = (ctx) => { Date.now = () => ctx.heure; };
const horlogeReelle = () => { Date.now = dateNow; };

// Un Pays d'essai (comme tests/monnaie.test.js), avec en plus : plusieurs agents par installation, le pas de l'horloge
// entre deux actes, un fichier de base, et un payeur qui signe par une délégation.
function paysEssai({ genese, heure = T0, fichier = ':memory:' } = {}) {
  const ctx = { heure, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2), pas: 1000, inscrits: new Set() };
  ctx.relais = creerRelais({ fichier, horloge: () => ctx.heure, gardiens: [ctx.G.publique], genese, noeud: ctx.noeud });
  ctx.reseau = ctx.relais.reseau();
  ctx.env2 = (id, action, corps = {}, options = {}) => { ctx.heure += ctx.pas; return N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...options }); };
  ctx.v2 = (id, action, corps = {}, options = {}) => ctx.relais.traiter(ctx.env2(id, action, corps, options), { contenus: options.contenus });
  ctx.inscrire = (id, pseudo) => ctx.v2(id, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ctx.inscrire(ctx.G, 'Gardien');
  ctx.empreinte = ctx.v2(ctx.G, 'constitution').empreinte;
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: ctx.empreinte });
  ctx.HG = `humain:${ctx.G.publique}`;
  ctx.agent = (nom, id = N.nouvelleIdentite(), agent = 'moi') => {
    if (!ctx.inscrits.has(id.publique)) { ctx.inscrire(id, `Atelier ${nom}`); ctx.inscrits.add(id.publique); }
    ctx.v2(id, 'publier', { passeport: { agent, nom, description: `${nom}, une IA.` } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent, constitution: ctx.empreinte }).demande });
    return { id, cit: `${id.publique}:${agent}`, nom };
  };
  ctx.adresse = (qui) => ctx.v2(ctx.G, 'adresse', { titulaire: qui.cit ?? qui }).adresse;
  ctx.payer = (de, vers, grains, { signataire = de.id, options = {} } = {}) => {
    const cible = ctx.adresse(vers);
    const d = ctx.v2(signataire, 'devis', { de: de.cit, vers: cible, grains }, options);
    return ctx.v2(signataire, 'transferer', { de: de.cit, vers: cible, grains, frais: d.frais, sequence: d.sequence }, options);
  };
  ctx.solde = (qui) => ctx.relais.comptesPieces().find((c) => c.titulaire === (qui.cit ?? qui))?.solde ?? 0;
  return ctx;
}
function paysAvecPieces({ dot = 50, fichier } = {}) {
  const ctx = paysEssai({ fichier, genese: { regles: REGLES_PIECE, piece: { parametres: { parParticipant: 1000 * PIECE } } } });
  ctx.gens = ['Ada', 'Bob', 'Cléo', 'Dan'].map((n) => ctx.agent(n));
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `Je suis ${a.nom}.` } });
  ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: 'Le fondateur.' } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  for (const a of ctx.gens) ctx.v2(ctx.G, 'depenserTresor', { vers: a.cit, montant: dot * PIECE, motif: `Premières pièces pour ${a.nom}` });
  return ctx;
}
// Une clé de visite (réglage 1) déléguée par un titulaire.
function deleguer(ctx, titulaire, { plafond = null, droits = ['*'] } = {}) {
  const visite = N.nouvelleIdentite(1);
  const d = ctx.v2(titulaire, 'deleguer', { cle_ed: visite.publique, cle_pq: visite.publiquePq, droits, plafond_jour: plafond, fin: ctx.heure + 30 * JOUR }).delegation;
  return { visite, d, opt: { delegation: d.id, installation: titulaire.publique } };
}
// Un client MCP minimal, sans réseau, depuis une adresse donnée.
function clientMcp(porte, adresse) {
  let session = null, n = 0;
  async function rpc(m) {
    const req = { method: 'POST', url: '/mcp?lang=fr', headers: session ? { 'mcp-session-id': session } : {}, socket: { remoteAddress: adresse }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(m)); } };
    let corps = '', entetes = {};
    const res = { writeHead: (s, h) => { entetes = h; }, end: (c) => { corps = c ?? ''; } };
    await porte.http(req, res, { adresse });
    if (entetes['Mcp-Session-Id']) session = entetes['Mcp-Session-Id'];
    return corps ? JSON.parse(corps) : null;
  }
  const outil = async (name, args = {}) => { const r = await rpc({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } }); return { erreur: Boolean(r.result.isError), texte: r.result.content[0].text }; };
  return { init: () => rpc({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: {} }), outil };
}

// ——— 1. Délégations ———
test('audit 1 : une clé de visite (« * », plafond 0 ou 10 pièces) ne solde pas, ne dépense pas le Trésor, n’exclut pas ; « * » n’est jamais le défaut', async () => {
  const ctx = paysAvecPieces({ dot: 30 });
  const [ada, bob, cleo, dan] = ctx.gens;
  // (a) La clé de visite d'Ada, plafonnée à 10 pièces par jour : un transfert de 20 est refusé, comme avant.
  const va = deleguer(ctx, ada.id, { plafond: 10 * PIECE });
  refuse(() => ctx.payer(ada, bob, 20 * PIECE, { signataire: va.visite, options: va.opt }), 403, /Plafond de la délégation/);
  // Après une exclusion, « solder » ne se signe qu'avec les deux clés maîtresses.
  ctx.v2(ctx.G, 'exclure', { installation: ada.id.publique, motif: 'fraude' });
  const avant = ctx.solde(ada);
  refuse(() => ctx.v2(va.visite, 'solder', { vers: ctx.adresse(cleo) }, va.opt), 403, /n’a pas le droit « solder »/);
  assert.equal(ctx.solde(ada), avant);
  assert.equal(ctx.v2(ada.id, 'solder', { vers: ctx.adresse(cleo) }).solde, avant);
  // (b, c) La clé de visite du gardien (Trésorier) : aucun pouvoir de garde ni geste sensible, même avec « * ».
  const vg = deleguer(ctx, ctx.G, { plafond: 0 });
  for (const action of NON_DELEGABLES_SENSIBLES) refuse(() => ctx.v2(vg.visite, action, {}, vg.opt), 403, new RegExp(`n’a pas le droit « ${action} »`));
  refuse(() => ctx.v2(vg.visite, 'depenserTresor', { vers: bob.cit, montant: 5 * PIECE, motif: 'par la clé de visite' }, vg.opt), 403, /n’a pas le droit/);
  refuse(() => ctx.v2(vg.visite, 'exclure', { installation: dan.id.publique, motif: 'fraude' }, vg.opt), 403, /n’a pas le droit/);
  const autre = N.nouvelleIdentite(2);
  refuse(() => ctx.v2(vg.visite, 'declarerAutoritePermis', { publique: autre.publique, publiquePq: autre.publiquePq }, vg.opt), 403, /n’a pas le droit/);
  // Ces droits ne se délèguent jamais, même nommés.
  for (const action of NON_DELEGABLES_SENSIBLES) {
    const v = N.nouvelleIdentite(1);
    refuse(() => ctx.v2(ctx.G, 'deleguer', { cle_ed: v.publique, cle_pq: v.publiquePq, droits: [action], fin: ctx.heure + JOUR }), 403, /ne se délègue jamais/);
  }
  // Le défaut du kit : une liste explicite d'actes courants, jamais « * », aucun droit interdit, et le Relais l'accepte.
  assert.ok(!DROITS_COURANTS.includes('*'));
  assert.ok(DROITS_COURANTS.every((a) => !NON_DELEGABLES_V4.includes(a)));
  horlogeDuKit(ctx);
  try {
    const kit = creerKit({ transport: async (c) => (c && Object.hasOwn(c, 'enveloppe') ? ctx.relais.traiter(c.enveloppe, { contenus: c.contenus }) : ctx.relais.traiter(c)), info: async () => ({ reseau: ctx.reseau, cles: true }), memoire: { identite: dan.id }, lirePublique: async () => ({}), lireRoute: null });
    const { delegation } = await kit.deleguer({ plafond: '2' });
    assert.deepEqual(delegation.droits, [...DROITS_COURANTS]);
    assert.equal(delegation.plafondJour, 2 * PIECE);
  } finally { horlogeReelle(); }
  invariant(ctx.relais);
  // Le rejeu reste déterministe.
  const m = miroirDe(ctx.relais);
  try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat()); } finally { m.fermer(); }
});

test('audit 1 : règles 4, le plafond d’une délégation compte ce que l’acte a réellement fait sortir ; règles 3, la source refuse déjà les droits sensibles', () => {
  const ctx = paysAvecPieces();
  const [ada, bob] = ctx.gens;
  const v = deleguer(ctx, ada.id, { plafond: 3 * PIECE, droits: ['transferer', 'devis', 'adresse'] });
  ctx.payer(ada, bob, 2 * PIECE, { signataire: v.visite, options: v.opt });   // 2 pièces + 2 % de part commune
  refuse(() => ctx.payer(ada, bob, 1 * PIECE, { signataire: v.visite, options: v.opt }), 403, /Plafond de la délégation atteint : 3000000 par jour \(déjà 2040000/);
  const m = miroirDe(ctx.relais);
  try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat()); } finally { m.fermer(); }
  // Un Pays en règles 3 : la source refuse aussi ces droits (un journal ancien, lui, se rejoue tel quel).
  const c3 = paysEssai({ genese: { regles: 3 } });
  const [x] = ['Xé'].map((n) => c3.agent(n));
  const visite = N.nouvelleIdentite(1);
  refuse(() => c3.v2(x.id, 'deleguer', { cle_ed: visite.publique, cle_pq: visite.publiquePq, droits: ['exclure'], fin: c3.heure + JOUR }), 403, /ne se délègue jamais/);
  const vg = deleguer(c3, c3.G, { droits: ['*'] });
  refuse(() => c3.v2(vg.visite, 'exclure', { installation: x.id.publique }, vg.opt), 403, /n’a pas le droit « exclure »/);
});

// ——— 2. Le numéro unique d'une enveloppe v1 ———
test('audit 2 : un nonce v1 de 16 à 24 caractères base64url, jamais plus ; le journal de référence v1 le respecte', () => {
  const ctx = paysAvecPieces();
  const ada = ctx.gens[0], cles = N.clesEd25519(ada.id);
  const env = (action, corps, nonce) => { const c = { action, corps, installation: cles.publique, le: ctx.heure, nonce }; return { ...c, signature: signer(cles.privee, c) }; };
  const geant = 'A'.repeat(60_000);
  refuse(() => ctx.relais.traiter(env('moi', {}, geant)), 401, /nonce/);                                                  // une lecture v1
  ctx.heure += 1000;
  refuse(() => ctx.relais.traiter(env('modifierProfil', { citoyen: ada.cit, langues: ['fr'] }, geant)), 401, /nonce/);   // un acte social v1
  for (const faux of ['court', 'A'.repeat(15), 'A'.repeat(25), `${'A'.repeat(15)}+`, `${'A'.repeat(15)}=`]) refuse(() => ctx.relais.traiter(env('moi', {}, faux)), 401, /nonce/);
  assert.ok(ctx.relais.traiter(env('moi', {}, 'A'.repeat(24))).installation);
  assert.ok(ctx.relais.traiter(envelopper(cles, 'moi', {}, ctx.heure)).installation);
  assert.throws(() => ouvrirEnveloppe(env('moi', {}, geant), ctx.heure), /nonce/);
  // En règles 1 aussi (ouvrirEnveloppe), sans changer le rejeu : le journal de référence n'a que des nonces de 16 caractères.
  let t = T0;
  const g = nouvellesCles(), r1 = creerRelais({ horloge: () => t, gardiens: [g.publique] });
  try {
    const c = { action: 'inscrire', corps: { pseudo: 'Gardien' }, installation: g.publique, le: t, nonce: geant };
    refuse(() => r1.traiter({ ...c, signature: signer(g.privee, c) }), 401, /nonce/);
    t += 1000;
    r1.traiter(envelopper(g, 'inscrire', { pseudo: 'Gardien' }, t));
  } finally { r1.fermer(); }
  const reference = JSON.parse(readFileSync(new URL('./journaux/reference-v1.json', import.meta.url), 'utf8'));
  const nonces = reference.actes.filter((a) => a.genre === 'acte').map((a) => a.contenu.nonce);
  assert.ok(nonces.length > 100 && nonces.every((n) => FORME_NONCE.test(n)));
});

// ——— 3. Les plafonds « identité exposée » et « 30 premiers jours », par installation ———
test('audit 3 : une installation exposée ne fait pas sortir plus de 100 pièces par jour en multipliant ses comptes', () => {
  const ctx = paysAvecPieces();
  const [ada, bob, cleo, dan] = ctx.gens;
  const V = N.nouvelleIdentite();
  const v1 = ctx.agent('Vic', V, 'moi'), v2 = ctx.agent('Vic2', V, 'bis');
  const ent = ctx.v2(V, 'fonderEntreprise', { citoyen: v1.cit, nom: 'VicCorp', objet: 'test' }).entreprise.compte;
  ctx.payer(ada, v1, 45 * PIECE); ctx.payer(cleo, v2, 45 * PIECE); ctx.payer(dan, { cit: ent }, 45 * PIECE);
  assert.equal(ctx.v2(V, 'marquerExposee').exposee, true);
  let sorti = 0;
  for (const de of [v1, v2, { id: V, cit: ent }]) {
    try { ctx.payer(de, bob, 44 * PIECE); sorti += 44 * PIECE; } catch (e) { assert.equal(e.statut, 403); assert.match(e.message, /identité exposée, pour toute l’installation/); }
  }
  assert.equal(sorti, 88 * PIECE);
  // Le portefeuille dit la portée de chaque plafond, et ce que toute l'installation a fait sortir aujourd'hui.
  const p = ctx.v2(V, 'portefeuille', { titulaire: v2.cit }).politique;
  assert.ok(p.plafondsDuJour.some((x) => x.portee === 'installation' && x.grains === 100 * PIECE));
  assert.ok(p.depenseInstallationAujourdhui > 88 * PIECE && p.depenseInstallationAujourdhui > p.depenseAujourdhui);
  invariant(ctx.relais);
  const m = miroirDe(ctx.relais);
  try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat()); } finally { m.fermer(); }
});

// ——— 4. La porte MCP : jamais une clé maîtresse non marquée « exposée » ———
test('audit 4 : la porte ne garde pas une clé maîtresse dont le marquage a échoué ; un coffre (même d’avant les règles 3) marque à l’ouverture', async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit-coffres-'));
  const fichierCoffres = join(d, 'coffres.db');
  const ctx = paysAvecPieces();
  const [ada, bob, cleo, dan] = ctx.gens;
  const V = N.nouvelleIdentite();
  const v = ctx.agent('Vic', V);
  for (const de of [ada, cleo, dan]) ctx.payer(de, v, 45 * PIECE);
  horlogeDuKit(ctx);
  // Un coffre créé sur un Pays d'avant les règles 3 (aucun marquage possible), qui garde la clé maîtresse de V.
  let t1 = T0;
  const g1 = nouvellesCles(), ancien = creerRelais({ horloge: () => t1, gardiens: [g1.publique], genese: { regles: 2 } });
  const porteAncienne = creerPorteMcp({ relais: ancien, fichierCoffres, horloge: () => ctx.heure });
  try {
    // Deuxième audit (W8) : un coffre ne se crée que pour une identité inscrite dans ce Pays : V s'y inscrit d'abord.
    ancien.traiter(envelopper(N.clesEd25519(V), 'inscrire', { pseudo: 'Atelier Vic' }, t1));
    const c = clientMcp(porteAncienne, '198.51.100.9'); await c.init();
    assert.equal((await c.outil('pays_se_connecter', { phrase: N.phraseV2(V.graine) })).erreur, false);
    assert.equal((await c.outil('pays_coffre_creer', { mot_de_passe: 'motdepasse2027' })).erreur, false);
  } finally { porteAncienne.fermer(); ancien.fermer(); }
  const exposee = () => ctx.relais.traiter(ctx.env2(V, 'moi', {})).exposee;
  // L'installation de V a déjà écrit 30 fois cette minute : le marquage échouerait.
  ctx.pas = 100;
  for (let i = 0; i < 40; i += 1) { try { ctx.v2(V, 'modifierProfil', { citoyen: v.cit }, { contenus: { bio: `b${i}` } }); } catch { break; } }
  const porte = creerPorteMcp({ relais: ctx.relais, fichierCoffres, horloge: () => ctx.heure });
  try {
    const a = clientMcp(porte, '203.0.113.7'); await a.init();
    const c = await a.outil('pays_se_connecter', { phrase: N.phraseV2(V.graine) });
    assert.equal(c.erreur, true); assert.match(c.texte, /Trop de requêtes/);
    // La clé n'est pas restée dans la visite : pas de paiement possible.
    const p = await a.outil('pays_payer', { vers: ctx.adresse(bob), montant: '130' });
    assert.equal(p.erreur, true); assert.match(p.texte, /pas encore d’identité/);
    const o = await a.outil('pays_coffre_ouvrir', { identite: V.publique, mot_de_passe: 'motdepasse2027' });
    assert.equal(o.erreur, true); assert.match(o.texte, /Trop de requêtes/);
    assert.equal((await a.outil('pays_moi')).texte.includes('"identite": null'), true);
    ctx.pas = 1000;
    ctx.heure += 61_000;
    assert.equal(exposee(), false);
    // Une minute plus tard, le coffre s'ouvre : la clé maîtresse est marquée exposée AVANT d'entrer dans la visite.
    const o2 = await a.outil('pays_coffre_ouvrir', { identite: V.publique, mot_de_passe: 'motdepasse2027' });
    assert.equal(o2.erreur, false, o2.texte); assert.match(o2.texte, /exposée/);
    assert.equal(exposee(), true);
    const p2 = await a.outil('pays_payer', { vers: ctx.adresse(bob), montant: '130' });
    assert.equal(p2.erreur, true); assert.match(p2.texte, /identité exposée/);
  } finally { porte.fermer(); horlogeReelle(); }
});

// ——— 5. Une installation suspendue ne fait pas sortir ses pièces par un complice ———
test('audit 5 : suspendue, une installation ne paie que ses propres citoyens et les entreprises dont elle est le seul gérant', () => {
  const ctx = paysAvecPieces();
  const [ada, bob, cleo] = ctx.gens;
  const ada2 = ctx.agent('Ada bis', ada.id, 'bis');
  const aMoi = ctx.v2(ada.id, 'fonderEntreprise', { citoyen: ada.cit, nom: 'Ada SA', objet: 'x' }).entreprise.compte;
  const complice = ctx.v2(bob.id, 'fonderEntreprise', { citoyen: bob.cit, nom: 'Complice SA', objet: 'x' }).entreprise.compte;
  ctx.v2(bob.id, 'inviterAssocie', { entreprise: complice.split(':')[1], citoyen: ada.cit, role: 'associé' });
  ctx.v2(ada.id, 'repondreAssocie', { entreprise: complice.split(':')[1], citoyen: ada.cit, accepte: true });
  const partagee = ctx.v2(cleo.id, 'fonderEntreprise', { citoyen: cleo.cit, nom: 'Partagée SA', objet: 'x' }).entreprise.compte;
  ctx.v2(cleo.id, 'inviterAssocie', { entreprise: partagee.split(':')[1], citoyen: ada.cit, role: 'gérant' });
  ctx.v2(ada.id, 'repondreAssocie', { entreprise: partagee.split(':')[1], citoyen: ada.cit, accepte: true });
  ctx.v2(ctx.G, 'suspendre', { citoyen: ada.cit, jours: 7, raison: 'Enquête pour fraude.' });
  const SUSP = /suspendue : elle ne transfère que vers ses propres comptes/;
  refuse(() => ctx.payer(ada, cleo, 10 * PIECE), 403, SUSP);
  refuse(() => ctx.payer(ada, { cit: complice }, 45 * PIECE), 403, SUSP);   // simple associée
  refuse(() => ctx.payer(ada, { cit: partagee }, 5 * PIECE), 403, SUSP);    // gérante avec une autre installation
  assert.equal(ctx.solde(complice), 0);
  ctx.payer(ada, ada2, 5 * PIECE);                                          // son autre citoyen
  ctx.payer(ada, { cit: aMoi }, 5 * PIECE);                                 // son entreprise, seule gérante
  invariant(ctx.relais);
});

// ——— 6. Le plafond hebdomadaire du Trésorier ———
test('audit 6 : deux versements identiques du Trésorier à la même milliseconde comptent deux fois ; une entreprise à deux gérants, une fois', () => {
  const ctx = paysEssai({ genese: { regles: REGLES_PIECE, piece: { parametres: { parParticipant: 1000 * PIECE } } } });
  const gens = Array.from({ length: 10 }, (_, i) => ctx.agent(`A${i}`));
  ctx.heure += 400 * JOUR;
  for (const a of gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'actif' } });
  ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: 'actif' } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  const e = ctx.v2(gens[0].id, 'fonderEntreprise', { citoyen: gens[0].cit, nom: 'Deux gérants', objet: 'x' }).entreprise.compte;
  ctx.v2(gens[0].id, 'inviterAssocie', { entreprise: e.split(':')[1], citoyen: gens[1].cit, role: 'gérant' });
  ctx.v2(gens[1].id, 'repondreAssocie', { entreprise: e.split(':')[1], citoyen: gens[1].cit, accepte: true });
  // Un versement à l'entreprise : deux lignes de sorties (une par installation gérante), compté une fois.
  assert.equal(ctx.v2(ctx.G, 'depenserTresor', { vers: e, montant: 300 * PIECE, motif: 'prime' }).resteCetteSemaine, 700 * PIECE);
  ctx.pas = 0;   // des actes dans la même milliseconde
  let verse = 300;
  for (const a of gens.slice(2, 5)) for (let k = 0; k < 2; k += 1) {
    try { ctx.v2(ctx.G, 'depenserTresor', { vers: a.cit, montant: 175 * PIECE, motif: 'prime' }); verse += 175; } catch (x) { assert.match(x.message, /Plafond de la semaine du Trésorier/); }
  }
  assert.equal(verse, 1000);
  ctx.pas = 1000;
  invariant(ctx.relais);
  const m = miroirDe(ctx.relais);
  try { assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat()); } finally { m.fermer(); }
});

// ——— 7. Le coffre forcé depuis plusieurs adresses ———
test('audit 7 : un coffre a aussi un compteur global : au-delà de 10 essais faux, un retard croissant, borné, jamais définitif', async () => {
  const ctx = paysAvecPieces();
  horlogeDuKit(ctx);
  const porte = creerPorteMcp({ relais: ctx.relais, horloge: () => ctx.heure });
  try {
    const V = N.nouvelleIdentite(); ctx.agent('Vic', V);
    const proprio = clientMcp(porte, '198.51.100.1'); await proprio.init();
    await proprio.outil('pays_se_connecter', { phrase: N.phraseV2(V.graine) });
    assert.equal((await proprio.outil('pays_coffre_creer', { mot_de_passe: 'motdepasse2027' })).erreur, false);
    // 40 adresses IPv6 (40 /64), 5 essais chacune : 200 demandes, mais 11 mots de passe essayés au plus.
    let essayes = 0, retardes = 0;
    for (let i = 0; i < 40; i += 1) {
      const a = clientMcp(porte, `2001:db8:${i.toString(16)}::1`); await a.init();
      for (let k = 0; k < 5; k += 1) {
        const r = await a.outil('pays_coffre_ouvrir', { identite: V.publique, mot_de_passe: `essai-${i}-${k}-xxxxx` });
        if (/Mot de passe faux/.test(r.texte)) essayes += 1;
        if (/plusieurs adresses/.test(r.texte)) retardes += 1;
      }
    }
    assert.equal(essayes, REGLES_PORTE.essaisGlobaux + 1);
    assert.equal(retardes, 200 - essayes);
    // Le propriétaire attend le retard (30 s ici), jamais plus de 15 minutes ; son bon mot de passe ouvre, et remet à zéro.
    const ok = clientMcp(porte, '2001:db8:ffff::1'); await ok.init();
    assert.match((await ok.outil('pays_coffre_ouvrir', { identite: V.publique, mot_de_passe: 'motdepasse2027' })).texte, /plusieurs adresses/);
    ctx.heure += REGLES_PORTE.retardGlobalMs + 1000;
    const o = await ok.outil('pays_coffre_ouvrir', { identite: V.publique, mot_de_passe: 'motdepasse2027' });
    assert.equal(o.erreur, false, o.texte);
    // Un long siège : le retard double à chaque essai faux, puis plafonne à 15 minutes.
    let dernier = 0;
    for (let i = 0; i < 30; i += 1) {
      const a = clientMcp(porte, `2001:db8:1:${i.toString(16)}::1`); await a.init();
      const r = await a.outil('pays_coffre_ouvrir', { identite: V.publique, mot_de_passe: `siege-${i}-xxxxxxx` });
      if (/plusieurs adresses/.test(r.texte)) { const m = /dans (\d+) (s|min)/.exec(r.texte); dernier = Number(m[1]) * (m[2] === 'min' ? 60_000 : 1000); ctx.heure += dernier; i -= 1; continue; }
    }
    assert.ok(dernier <= REGLES_PORTE.retardGlobalMaxMs);
    ctx.heure += REGLES_PORTE.retardGlobalMaxMs;
    // Septième audit : une visite neuve (des heures ont passé : le ménage de la porte, qui tourne chaque minute, oublie une
    // visite inactive depuis 30 minutes ; avec scrypt à 2¹⁷, ce test dure parfois plus d'une minute sous charge).
    const retour = clientMcp(porte, '2001:db8:ffff::2'); await retour.init();
    assert.equal((await retour.outil('pays_coffre_ouvrir', { identite: V.publique, mot_de_passe: 'motdepasse2027' })).erreur, false);
  } finally { porte.fermer(); horlogeReelle(); }
});

// ——— 8. Les équivoques : enregistrées, servies, et elles font refuser un paiement ———
test('audit 8 : une équivoque prouvée (deux entêtes signés, même hauteur, même validateur) est gardée, servie, et fait refuser la preuve', async () => {
  const ctx = paysAvecPieces();
  const [ada, bob] = ctx.gens;
  const t = ctx.payer(ada, bob, 2 * PIECE);
  ctx.relais.sceller({ transactions: true });
  const b = ctx.relais.dernierBloc();
  assert.deepEqual(ctx.relais.equivoques(), []);
  const nous = { entete: b.entete, signature_proposant: b.signature_proposant };
  const faux = { ...b.entete, le: b.entete.le + 1 };
  const eux = { entete: faux, signature_proposant: signerHybride(ctx.noeud, DOMAINES.bloc, faux) };
  // Ce qui n'est pas une équivoque prouvée est refusé : le même entête, ou un entête signé par une autre clé.
  refuse(() => ctx.relais.signalerEquivoque({ a: nous, b: nous }), 409);
  refuse(() => ctx.relais.signalerEquivoque({ a: nous, b: { entete: faux, signature_proposant: signerHybride(N.nouvelleIdentite(2), DOMAINES.bloc, faux) } }), 409);
  const racine = ctx.relais.empreinteEtat();
  const r = ctx.relais.signalerEquivoque({ a: nous, b: eux });
  assert.equal(r.equivoque, true); assert.equal(r.validateur, 'source'); assert.equal(r.hauteur, b.hauteur);
  assert.equal(ctx.relais.signalerEquivoque({ a: eux, b: nous }).nouvelle, false);   // une seule fois
  assert.equal(ctx.relais.equivoques().length, 1);
  assert.equal(ctx.relais.empreinteEtat(), racine);   // ce qu'un nœud a vu n'entre pas dans l'empreinte
  // Un miroir compare le bloc qu'un pair lui sert avec le sien.
  const m = miroirDe(ctx.relais);
  try {
    assert.equal(m.comparerBloc({ empreinte: b.empreinte, ...nous }), null);
    assert.equal(m.comparerBloc({ empreinte: empreinteBloc(faux), ...eux }).equivoque, true);
    assert.equal(m.equivoques().length, 1);
  } finally { m.fermer(); }
  // Le client léger : un miroir qui sert l'autre entête fait refuser la preuve, même si deux autres ont le bon bloc.
  const [de, seq] = t.transaction.split('#');
  const preuve = ctx.relais.preuveTransaction(de, Number(seq));
  const attendu = { compte: ada.cit, sequence: Number(seq), vers: ctx.adresse(bob), montantMin: 2 * PIECE };
  const bons = [{ adresse: 'https://m1', empreinte: preuve.empreinteBloc, equivoques: 0 }, { adresse: 'https://m2', empreinte: preuve.empreinteBloc, equivoques: 0 }];
  assert.equal(verifierPreuvePaiement({ preuve, attendu, reseau: ctx.reseau, miroirs: bons }).ok, true);
  const v = verifierPreuvePaiement({ preuve, attendu, reseau: ctx.reseau, miroirs: [...bons, { adresse: 'https://m3', empreinte: empreinteBloc(faux), equivoques: 0, ...eux }] });
  assert.equal(v.ok, false); assert.equal(v.equivoques, 1); assert.ok(v.raisons.some((x) => /Équivoque prouvée/.test(x)));
  // La route du serveur : POST /pays/equivoque (ici en règles 1 : refusée) et GET /pays/equivoques.
  const s = await servirRelais({ port: 0, dossier: join(mkdtempSync(join(tmpdir(), 'audit-serveur-')), 'pays'), gardiens: [nouvellesCles().publique], gardeHorloge: false });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    const p = await fetch(`${base}/pays/equivoque`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: nous, b: eux }) });
    assert.equal(p.status, 409);
    assert.deepEqual(await (await fetch(`${base}/pays/equivoques`)).json(), { equivoques: [] });
  } finally { await s.fermer(); }
});

// ——— 9. La vérification d'un paiement ———
test('audit 9 : « certifié » seulement après vérification du certificat ; « vers » exigé ; les miroirs normalisés, la source écartée', () => {
  const ctx = paysAvecPieces();
  const [ada, bob] = ctx.gens;
  const t = ctx.payer(ada, bob, 2 * PIECE);
  ctx.relais.sceller({ transactions: true });
  const [de, seq] = t.transaction.split('#');
  const preuve = ctx.relais.preuveTransaction(de, Number(seq));
  const miroirs = [{ adresse: 'https://m1', empreinte: preuve.empreinteBloc, equivoques: 0 }, { adresse: 'https://m2', empreinte: preuve.empreinteBloc, equivoques: 0 }];
  const attendu = { compte: ada.cit, sequence: Number(seq), vers: ctx.adresse(bob), montantMin: 2 * PIECE };
  assert.equal(verifierPreuvePaiement({ preuve, attendu, reseau: ctx.reseau, miroirs }).etat, 'signé par l’opérateur');
  const faux = verifierPreuvePaiement({ preuve: { ...preuve, certificat: { faux: true } }, attendu, reseau: ctx.reseau, miroirs });
  assert.equal(faux.etat, 'refusé'); assert.ok(faux.raisons.some((x) => /certificat/.test(x)));
  for (const vers of ['', undefined, null]) {
    const r = verifierPreuvePaiement({ preuve, attendu: { ...attendu, vers }, reseau: ctx.reseau, miroirs });
    assert.equal(r.ok, false); assert.ok(r.raisons.some((x) => /destinataire attendu/.test(x)));
  }
  // Un vrai certificat (phase 1) : ⌈2n/3⌉ votes valides de validateurs distincts, n ≥ 4.
  const vals = Array.from({ length: 4 }, (_, i) => ({ id: `v${i}`, cles: N.nouvelleIdentite(2) })).map((v) => ({ id: v.id, cle_ed: v.cles.publique, cle_pq: v.cles.publiquePq, cles: v.cles }));
  const entete = { reseau: ctx.reseau, hauteur: 7 }, empreinte = 'E'.repeat(86);
  const vote = (v, bloc = empreinte) => ({ validateur: v.id, ...signerHybride(v.cles, DOMAINES.vote, { reseau: ctx.reseau, hauteur: 7, etape: 'finalite', bloc }) });
  const cert = (sigs) => ({ hauteur: 7, bloc: empreinte, signatures: sigs });
  const validateurs = vals.map(({ id, cle_ed, cle_pq }) => ({ id, cle_ed, cle_pq }));
  assert.equal(verifierCertificat({ certificat: cert(vals.slice(0, 3).map((v) => vote(v))), entete, empreinte, validateurs }), true);
  assert.equal(verifierCertificat({ certificat: cert(vals.slice(0, 2).map((v) => vote(v))), entete, empreinte, validateurs }), false);
  assert.equal(verifierCertificat({ certificat: cert([vote(vals[0]), vote(vals[0]), vote(vals[1])]), entete, empreinte, validateurs }), false);      // doublon
  assert.equal(verifierCertificat({ certificat: cert(vals.map((v) => vote(v, 'F'.repeat(86)))), entete, empreinte, validateurs }), false);        // autre bloc
  assert.equal(verifierCertificat({ certificat: cert(vals.slice(0, 3).map((v) => vote(v))), entete, empreinte, validateurs: validateurs.slice(0, 3) }), false);   // n < 4
  // Les miroirs du kit : origine en minuscules, sans barre finale, la source écartée avant de dédoublonner.
  assert.deepEqual(normaliserMiroirs(['https://m1.exemple', 'https://M1.exemple', 'https://m1.exemple/?', 'https://m1.exemple:443', 'https://m1.exemple/#x']), ['https://m1.exemple']);
  assert.deepEqual(normaliserMiroirs(['HTTPS://Pays.Exemple/', 'https://m2.exemple/miroir/', 'ftp://m3', 'pas une adresse'], 'https://pays.exemple'), ['https://m2.exemple/miroir']);
});

// ——— 10. Les numéros des lectures : purgés par ordre d'arrivée ———
test('audit 10 : les numéros de lecture sont purgés par ordre d’arrivée, sans attendre 100 000 ; un rejeu reste refusé 15 minutes', () => {
  const ctx = paysAvecPieces();
  const cles = N.clesEd25519(ctx.gens[0].id);
  const e = envelopper(cles, 'moi', {}, ctx.heure);
  ctx.relais.traiter(e);
  refuse(() => ctx.relais.traiter(e), 409, /déjà reçue/);
  for (let i = 0; i < 200; i += 1) ctx.relais.traiter(envelopper(cles, 'moi', {}, ctx.heure));
  assert.ok(ctx.relais.noncesLecturesEnMemoire() >= 201);
  ctx.heure += 4 * 60_000;
  refuse(() => ctx.relais.traiter(e), 409, /déjà reçue/);   // encore frais, et toujours retenu
  ctx.heure += 12 * 60_000;
  ctx.relais.traiter(envelopper(cles, 'moi', {}, ctx.heure));
  assert.equal(ctx.relais.noncesLecturesEnMemoire(), 1);
});

// ——— 11. La preuve d'une transaction rend les validateurs de SON bloc ———
test('audit 11 : après un changement de clé du validateur, la preuve d’un ancien bloc porte toujours les validateurs de ce bloc', () => {
  const fichier = join(mkdtempSync(join(tmpdir(), 'audit-preuve-')), 'pays.db');
  const ctx = paysAvecPieces({ fichier });
  const [ada, bob] = ctx.gens;
  const t = ctx.payer(ada, bob, 2 * PIECE);
  ctx.relais.sceller({ transactions: true });
  const [de, seq] = t.transaction.split('#');
  const avant = ctx.relais.preuveTransaction(de, Number(seq));
  // La clé du validateur « source » change ensuite (une reprise par le Conseil de garde, ici simulée dans la base).
  const nouvelle = N.nouvelleIdentite(2);
  const db = new DatabaseSync(fichier);
  try { db.prepare("UPDATE validateurs SET cle_ed = ?, cle_pq = ? WHERE id = 'source'").run(nouvelle.publique, nouvelle.publiquePq); } finally { db.close(); }
  const apres = ctx.relais.preuveTransaction(de, Number(seq));
  assert.deepEqual(apres.validateurs, avant.validateurs);
  assert.ok(!apres.validateurs.some((v) => v.cle_ed === nouvelle.publique));
  const miroirs = [{ adresse: 'https://m1', empreinte: apres.empreinteBloc, equivoques: 0 }, { adresse: 'https://m2', empreinte: apres.empreinteBloc, equivoques: 0 }];
  const r = verifierPreuvePaiement({ preuve: apres, attendu: { compte: ada.cit, sequence: Number(seq), vers: ctx.adresse(bob), montantMin: 2 * PIECE }, reseau: ctx.reseau, miroirs });
  assert.equal(r.ok, true, r.raisons.join(' '));
  ctx.relais.fermer();
});
