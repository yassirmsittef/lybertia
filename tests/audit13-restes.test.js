// Les derniers restes avant la naissance (D99). Chaque essai a été vu ÉCHOUER sans sa correction.
//   · La lecture de la pièce (« Ce que vaut la pièce », /pays/piece) parcourt tous les comptes : le Worker de lecture la fait, plus le
//     fil principal (src/worker-lecture.js, src/lecteur.js, src/site.js, src/serveur.js).
//   · Ce qu'effacent coffres.db, limites.db, signes.db et recherche.db l'est aussi du fichier (secure_delete), comme dans relais.db.
//   · Le fichier WAL qu'un effacement attend se vide dès qu'une lecture du Worker en cours a fini, et non plus au ménage suivant.
//   · Les causes des libérations de séquestre d'une annonce et d'une commande se lisent en anglais.
//   · Avant de changer de Node : outils/verifier-unicode.mjs dit si ce Node lit les noms comme le Pays.
//   · MIROIRS.md dit combien de tables ajoutent les règles 13.
// Le regard neuf sur ces restes (deux contradicteurs, puis leur reprise) : la lecture de la pièce au plus une fois par délai, dans le budget
// de l'adresse ; un relais en lecture seule qui relit les gardiens et les règles ; la part du centième le plus riche, un vrai plafond ; le
// WAL vidé chaque seconde par le serveur, et à la réouverture après un arrêt brutal ; limites.db, base ouverte ; les causes de tout src/, et
// la liste à traduire ; l'outil Unicode, la plage de Node et un lien symbolique.
// Clés tirées de graines fixes ; les bases vivent dans un dossier temporaire ; les serveurs écoutent sur 127.0.0.1, sur un port libre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { creerLecteur } from '../src/lecteur.js';
import { creerSite, reglagesSite, PAGES } from '../src/site.js';
import { CONTENUS, REGLES_AUDIT5, REGLES_PIECE, TABLES_COMMUNES, cleAdresse } from '../src/socle.js';
import { limitesDurables, servirRelais } from '../src/serveur.js';
import { creerPorteMcp } from '../src/mcp-distant.js';
import { ouvrirSignes } from '../src/temoin.js';
import { construireIndex } from '../src/recherche.js';
import { traduire } from '../src/messages.js';
import { MESSAGES_EN } from '../src/messages.en.js';
import { messagesUtiles } from '../outils/traductions.mjs';
import { EMPREINTE_NOMS } from '../src/unicode-fige.js';
import { PLAGE_NODE, dansLaPlage, principal, rapportUnicode, verifierUnicode } from '../outils/verifier-unicode.mjs';

const RACINE = new URL('..', import.meta.url).pathname;
const lire = (f) => readFileSync(join(RACINE, f), 'utf8');
const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit13-restes-${nom}-`));
// Vrai si l'un des fichiers d'un dossier (la base, son WAL, son journal) porte ce texte.
const dansLesFichiers = (d, debut, texte) => readdirSync(d).filter((f) => f.startsWith(debut)).filter((f) => readFileSync(join(d, f)).includes(texte));

// Un pays d'essai en règles 13, avec sa pièce. fichier : une base sur disque ; horloge : celle de l'essai (sinon l'heure vraie).
function pays({ fichier = ':memory:', horloge = null } = {}) {
  const perso = id(3), noeud = id(2, 2), W = { h: horloge ?? Date.now(), perso, ids: {} };
  W.r = creerRelais({ fichier, ...(horloge ? { horloge: () => W.h } : {}), gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h = horloge ? W.h + 2500 : Math.max(W.h + 1, Date.now());
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus }), { contenus });
  };
  const ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  ins(perso, 'Créateur');
  W.empreinte = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: W.empreinte });
  W.C = `humain:${perso.publique}`;
  W.ia = (n, nom) => { const i = id(n); ins(i, `Installation ${nom}`); W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: W.empreinte }).demande }); const cid = `${i.publique}:moi`; W.ids[cid] = i; return cid; };
  W.de = (cid) => W.ids[cid];
  return W;
}

// ——— La lecture de la pièce, dans le Worker de lecture ———
test('D99 — la lecture de la pièce se fait dans le Worker de lecture : la même qu’en place, au plus une fois par délai, jamais sur le fil principal', async () => {
  const d = dossier('piece'), fichier = join(d, 'relais.db');
  const W = pays({ fichier });
  let t = 0;   // l'heure du délai du lecteur (3 s, comme le cache public)
  const l = creerLecteur({ relais: W.r, fichier, cachePublicMs: 3000, horloge: () => t });
  try {
    W.ia(10, 'Ada');
    const enPlace = W.r.piece.bind(W.r);
    let appels = 0;
    W.r.piece = () => { appels += 1; return enPlace(); };
    const r = await l.piece();
    assert.equal(appels, 0, 'le fil principal n’a pas lu la pièce : le Worker l’a fait');
    assert.deepEqual(r.piece, JSON.parse(JSON.stringify(enPlace())), 'la même lecture');
    assert.equal(r.version, W.r.versionsRubriques().tout);
    // Regard neuf sur ces restes : gardée tout le délai, même quand l'état change (avant, chaque acte la faisait refaire : sur un grand pays
    // très actif, le Worker enchaînait ces calculs) ; le délai passé, elle se refait.
    assert.equal(await l.piece(), r);
    W.ia(11, 'Babel');
    t += 2999;
    assert.equal(await l.piece(), r, 'un acte : la même lecture, tant que le délai court');
    t += 1;
    const r2 = await l.piece();
    assert.notEqual(r2, r); assert.ok(r2.version > r.version);
    assert.deepEqual(r2.piece, JSON.parse(JSON.stringify(enPlace())));
    // Deux demandes en même temps : un seul calcul, le même résultat. Chacune reçoit le temps de ce calcul (le serveur le compte dans le
    // budget de son adresse) ; une lecture déjà faite ne coûte rien.
    W.ia(12, 'Cyan');
    t += 3000;
    const temps = [], compter = { calcul: (ms) => temps.push(ms) };
    const [x, y] = await Promise.all([l.piece(compter), l.piece(compter)]);
    assert.equal(x, y);
    assert.equal(temps.length, 2);
    assert.ok(temps.every((ms) => ms > 0 && ms === x.ms), String(temps));
    await l.piece(compter);
    assert.equal(temps.length, 2);
    // Le site : la page de la pièce lit la lecture qu'on lui donne (le serveur : celle du Worker), avant le rendu.
    const site = creerSite({ relais: W.r, publique: async () => ({ version: 1, donnees: JSON.stringify(W.r.pays.publique()) }), boite: { cle: () => null, declarations: () => [], version: () => 1 },
      reglages: reglagesSite({}, { createurNom: 'X' }), createur: () => null, origine: () => 'https://x', racine: RACINE, piece: async () => (await l.piece()).piece });
    const p = await site.page(PAGES.valeur.fr, { headers: { host: 'x' }, url: '/' });
    assert.equal(p.statut, 200);
    assert.match(p.corps, /Les familles de parrainage, sur ce serveur/);
    assert.equal(appels, 0);
  } finally { await l.fermer(); W.r.fermer(); rmSync(d, { recursive: true, force: true }); }
});

test('D99 — le serveur sert /pays/piece et la page de la pièce sans lire la pièce sur son fil principal', async () => {
  const createur = id(3), d = dossier('serveur');
  const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardiens: [createur.publique], genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: createur.publique, cle: createur.cle } } } }, gardeHorloge: false });
  try {
    const enPlace = s.relais.piece.bind(s.relais);
    let appels = 0;
    s.relais.piece = () => { appels += 1; return enPlace(); };
    const base = `http://127.0.0.1:${s.port}`;
    const r = await fetch(`${base}/pays/piece`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.deepEqual(j, JSON.parse(JSON.stringify(enPlace())));
    assert.ok('concentration' in j.piece && j.piece.plafonds, 'la lecture des règles 13');
    const page = await fetch(`${base}${PAGES.valeur.en}`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Sponsorship families, on this server/);
    assert.equal(appels, 0, 'ni /pays/piece, ni la page : le Worker de lecture a lu la pièce');
    // Regard neuf sur ces restes : le temps du calcul compte dans le budget de l'adresse, comme toute lecture publique (tests/audit7.test.js).
    assert.match(lire('src/serveur.js'), /chemin === '\/pays\/piece'\) return repondre\(res, 200, \(await lecteur\.piece\(\{ calcul: \(ms\) => chargerCalcul\(ip, ms\) \}\)\)\.piece \?\?/);
  } finally { await s.fermer(); rmSync(d, { recursive: true, force: true }); }
});

// Regard neuf sur ces restes : le relais du Worker de lecture (en lecture seule) relit, à chaque travail, ce qu'il gardait de l'état. Les
// règles : tests/audit13-lignees.test.js, avec un vrai vote. Les gardiens : ici, une renonciation posée dans la base par une autre connexion.
test('regard neuf sur ces restes : un relais en lecture seule relit les gardiens et les règles quand on le lui demande (relire)', () => {
  const d = dossier('relire'), fichier = join(d, 'relais.db');
  const W = pays({ fichier, horloge: Date.parse('2031-03-01T08:00:00Z') });
  const lecture = creerRelais({ fichier, miroir: true, demarrage: false, lectureSeule: true });
  try {
    assert.equal(lecture.pays.rubrique('etat').fondateurPresent, true);
    const db = new DatabaseSync(fichier);
    try { db.prepare('INSERT INTO renonciations (cle, le) VALUES (?, ?)').run(W.perso.publique, W.h); } finally { db.close(); }
    assert.equal(lecture.pays.rubrique('etat').fondateurPresent, true, 'sans relire : les gardiens de son démarrage');
    lecture.relire();
    assert.equal(lecture.pays.rubrique('etat').fondateurPresent, false, 'relus : le fondateur a renoncé');
    assert.equal(lecture.pays.rubrique('etat').versionRegles, REGLES_AUDIT5);
  } finally { lecture.fermer(); W.r.fermer(); rmSync(d, { recursive: true, force: true }); }
});

// ——— La part du centième le plus riche (D56), un plafond ———
// Regard neuf sur ces restes : le centième était choisi installation par installation, chacune avec la caisse entière de ses entreprises,
// puis la caisse ne comptait qu'une fois dans le groupe. Deux simples associés d'une même caisse y prenaient deux places, et la part
// publiée « au plus » passait sous la vraie part des plus riches. Ici, 401 installations (le centième en compte 4), posées dans la base :
// la caisse X (5 U) a deux membres sans compte personnel, a et b ; c tient 4 U, d 3 U, le créateur U (sa part au séquestre) ; 396 autres,
// un dixième de U chacune.
test('D99 — la part du centième le plus riche (D56) est un plafond : deux associés d’une même caisse ne cachent pas les plus riches', () => {
  const d = dossier('centieme'), fichier = join(d, 'relais.db');
  const W = pays({ fichier, horloge: Date.parse('2031-03-01T08:00:00Z') });
  W.r.fermer();
  const db = new DatabaseSync(fichier);
  const U = BigInt(db.prepare("SELECT grains FROM sequestres WHERE payeur = ?").get(W.C).grains);   // la part du créateur, au séquestre
  const ajouter = (i, solde) => {
    db.prepare('INSERT INTO installations (cle, pseudo, exclue, le) VALUES (?, ?, 0, ?)').run(`synth${i}`, `S${i}`, W.h);
    db.prepare("INSERT INTO citoyens (id, installation, genre, nom, parrain, le) VALUES (?, ?, 'agent', ?, NULL, ?)").run(`synth${i}:moi`, `synth${i}`, `S${i}`, W.h);
    db.prepare('INSERT INTO lignees (installation, lignee) VALUES (?, ?)').run(`synth${i}`, `synth${i}`);
    db.prepare('INSERT INTO pieces_comptes (titulaire, adresse, solde, sequence) VALUES (?, NULL, ?, 0)').run(`synth${i}:moi`, String(solde));
  };
  try {
    ajouter(0, 0n); ajouter(1, 0n); ajouter(2, 4n * U); ajouter(3, 3n * U);
    for (let i = 4; i < 400; i += 1) ajouter(i, U / 10n);
    const e = Number(db.prepare("INSERT INTO entreprises (nom, objet, fondateur, le) VALUES ('X', 'Essai.', 'synth0:moi', ?)").run(W.h).lastInsertRowid);
    for (const c of ['synth0:moi', 'synth1:moi']) db.prepare("INSERT INTO associes (entreprise, citoyen, role, etat, le) VALUES (?, ?, 'associé', 'membre', ?)").run(e, c, W.h);
    db.prepare('INSERT INTO pieces_comptes (titulaire, adresse, solde, sequence) VALUES (?, NULL, ?, 0)').run(`entreprise:${e}`, String(5n * U));
  } finally { db.close(); }
  const r = creerRelais({ fichier, horloge: () => W.h, gardiens: [W.perso.publique], noeud: id(2, 2) });
  try {
    const k = r.piece().piece.concentration, tout = 5n * U + 4n * U + 3n * U + U + 396n * (U / 10n);
    assert.deepEqual([k.installations, k.plusRiches, k.auPlus], [401, 4, true]);
    // La vraie part des quatre plus riches, la caisse toute à a : a, c, d et le créateur (13 U). Le chiffre publié ne passe jamais dessous.
    assert.ok(BigInt(k.pourMille) * tout >= 13n * U * 1000n, `${k.pourMille} ‰`);
    // Ce qui est publié : les plafonds des quatre premières additionnés (a, b, c, d : 17 U), arrondis au-dessus. Avant : 12 U.
    assert.equal(k.pourMille, Number((17n * U * 1000n + tout - 1n) / tout));
  } finally { r.fermer(); rmSync(d, { recursive: true, force: true }); }
});

// ——— Le fichier WAL, avec un vrai Worker de lecture ouvert ———
test('D99 — le WAL se vide après un effacement, Worker de lecture ouvert ; une lecture en cours le retarde jusqu’à sa fin, pas jusqu’au ménage suivant', async () => {
  for (const bloquer of [false, true]) {
    const d = dossier('wal'), fichier = join(d, 'relais.db'), marque = `Objet-secret-WAL-${bloquer ? 'bloque' : 'libre'}-XYZZY`;
    const W = pays({ fichier, horloge: Date.parse('2031-03-01T08:00:00Z') });
    const l = creerLecteur({ relais: W.r, fichier });
    let lecture = null;
    try {
      const ada = W.ia(10, 'Ada'), bob = W.ia(11, 'Bob');
      await l.publique();   // le Worker est lancé, ses connexions ouvertes
      W.agir(W.de(ada), 'saisirMediation', { citoyen: ada, contre: bob, objet: { sel: Buffer.alloc(16, 5).toString('base64url'), texte: `${marque} : rien livré.` } });
      assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), ['relais.db-wal'], 'déposé : dans le WAL');
      // Une lecture en cours (comme celle du Worker qui calcule une page) : le point de contrôle ne peut pas vider le WAL.
      if (bloquer) { lecture = new DatabaseSync(fichier, { readOnly: true }); lecture.exec('BEGIN'); lecture.prepare('SELECT COUNT(*) AS n FROM journal_actes').get(); }
      W.h += 731 * JOUR;
      W.r.menage();
      assert.equal(W.agir(W.de(ada), 'mediations').mediations[0].objet, '[contenu privé]');
      if (!bloquer) { assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), [], 'Worker ouvert, sans lecture en cours : le WAL est vidé au ménage'); continue; }
      assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), ['relais.db-wal'], 'une lecture en cours : le texte reste dans le WAL');
      lecture.exec('COMMIT'); lecture.close(); lecture = null;
      // La lecture finie, le prochain travail du Worker qui finit revide le WAL (avant : il attendait le ménage suivant, une heure).
      await l.racine();
      assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), [], 'le texte effacé n’est plus dans relais.db-wal');
      assert.equal(W.r.viderWal(), false, 'plus rien à vider');
    } finally { lecture?.close(); await l.fermer(); W.r.fermer(); rmSync(d, { recursive: true, force: true }); }
  }
});

// Regard neuf sur ces restes : le serveur réessaie de vider le WAL chaque seconde (src/serveur.js), même quand aucun travail du Worker ne
// finit. Ici, la lecture qui bloque vient d'un autre processus (une copie à la main, un outil) : elle tient la base pendant le ménage de
// démarrage du serveur, qui efface un texte privé vieux de 800 jours. Aucun travail du Worker n'est demandé ensuite.
test('regard neuf sur ces restes : le serveur réessaie chaque seconde de vider le WAL qu’une lecture extérieure bloquait', async () => {
  const d = dossier('seconde'), fichier = join(d, 'relais.db'), marque = 'Objet-secret-SECONDE-ZXCVB';
  const W = pays({ fichier, horloge: Date.now() - 800 * JOUR });
  const ada = W.ia(10, 'Ada'), bob = W.ia(11, 'Bob');
  W.agir(W.de(ada), 'saisirMediation', { citoyen: ada, contre: bob, objet: { sel: Buffer.alloc(16, 5).toString('base64url'), texte: `${marque} : rien livré.` } });
  W.r.fermer();
  writeFileSync(join(d, 'noeud.json'), JSON.stringify({ graine: id(2, 2).graine, reglage: 2 }), { mode: 0o600 });   // la clé de source de ce pays
  let lecture = new DatabaseSync(fichier, { readOnly: true }), s = null;
  try {
    lecture.exec('BEGIN'); lecture.prepare('SELECT COUNT(*) AS n FROM journal_actes').get();
    s = await servirRelais({ port: 0, dossier: d, gardeHorloge: false });
    const n = s.relais.dernierActe().id;
    assert.ok(s.relais.lireJournal(Math.max(0, n - 10), 10).some((a) => a.genre === 'menage' && a.le > Date.now() - 60_000), 'le ménage de démarrage est passé');
    assert.ok(dansLesFichiers(d, 'relais.db', marque).length, 'la lecture tient la base : le texte effacé est encore dans un fichier');
    await new Promise((ok) => setTimeout(ok, 1200));
    assert.ok(dansLesFichiers(d, 'relais.db', marque).length, 'toujours, tant que la lecture dure');
    lecture.exec('COMMIT'); lecture.close(); lecture = null;
    for (let i = 0; i < 30 && dansLesFichiers(d, 'relais.db', marque).length; i += 1) await new Promise((ok) => setTimeout(ok, 100));
    assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), [], 'vidé à la seconde suivante, sans travail du Worker');
    assert.equal(s.relais.viderWal(), false);
  } finally { lecture?.close(); await s?.fermer(); rmSync(d, { recursive: true, force: true }); }
});

// Regard neuf sur ces restes : un arrêt brutal (une coupure, un kill) pendant qu'un vidage du WAL attendait la fin d'une lecture. Avant,
// le Relais redémarré ne savait plus qu'il y avait à vider : le texte effacé restait dans relais.db-wal jusqu'au prochain effacement.
// La première vie tourne dans un processus à part, arrêté par process.exit (ni fermeture, ni vidage).
test('regard neuf sur ces restes : après un arrêt brutal, le texte effacé ne reste pas dans le WAL ; le Relais rouvert le vide', () => {
  const d = dossier('arret'), fichier = join(d, 'relais.db'), marque = 'Objet-secret-ARRET-BRUTAL-QWERTZ';
  const url = (f) => JSON.stringify(pathToFileURL(join(RACINE, f)).href);
  const premiereVie = `const N = await import(${url('src/signature-pq.js')}); const { creerRelais } = await import(${url('src/relais.js')});
const { CONTENUS, REGLES_AUDIT5 } = await import(${url('src/socle.js')}); const { DatabaseSync } = await import('node:sqlite');
const id = (n, r = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), r), perso = id(3), fichier = ${JSON.stringify(fichier)};
let h = Date.parse('2031-03-01T08:00:00Z');
const r = creerRelais({ fichier, horloge: () => h, gardiens: [perso.publique], noeud: id(2, 2), genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
const reseau = r.reseau();
const agir = (i, action, corps = {}) => { const contenus = {}, c = { ...corps }; for (const k of Object.keys(CONTENUS[action] || {})) if (Object.hasOwn(c, k)) { contenus[k] = c[k]; delete c[k]; } h += 2500; return r.traiter(N.envelopperV2(i, reseau, action, c, { maintenant: h, contenus }), { contenus }); };
const ins = (i, p) => agir(i, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
ins(perso, 'Créateur'); const emp = agir(perso, 'constitution').empreinte; agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: emp });
const ia = (n, nom) => { const i = id(n); ins(i, 'Installation ' + nom); agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); agir(perso, 'parrainer', { demande: agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: emp }).demande }); return [i, i.publique + ':moi']; };
const [ada, adaCit] = ia(10, 'Ada'), [, bobCit] = ia(11, 'Bob');
agir(ada, 'saisirMediation', { citoyen: adaCit, contre: bobCit, objet: { sel: Buffer.alloc(16, 5).toString('base64url'), texte: ${JSON.stringify(marque)} + ' : rien livré.' } });
const lecture = new DatabaseSync(fichier, { readOnly: true }); lecture.exec('BEGIN'); lecture.prepare('SELECT COUNT(*) AS n FROM journal_actes').get();
h += 731 * 86_400_000; r.menage();
process.exit(0);`;
  const vie = spawnSync(process.execPath, ['--input-type=module', '-e', premiereVie], { encoding: 'utf8' });
  assert.equal(vie.status, 0, vie.stderr);
  assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), ['relais.db-wal'], 'après l’arrêt : le texte effacé est encore dans le WAL');
  const relais = creerRelais({ fichier, horloge: () => Date.parse('2033-03-03T08:00:00Z'), gardiens: [id(3).publique], noeud: id(2, 2), demarrage: false });
  try {
    assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), [], 'rouvert : le WAL est vidé');
    assert.equal(relais.viderWal(), false, 'plus rien à vider');
  } finally { relais.fermer(); rmSync(d, { recursive: true, force: true }); }
});

// ——— secure_delete sur les autres bases ———
function clientMcp(porte, adresse) {
  let session = null, n = 0;
  async function rpc(m) {
    const req = { method: 'POST', url: '/mcp?lang=fr', headers: session ? { 'mcp-session-id': session } : {}, socket: { remoteAddress: adresse }, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(m)); } };
    let corps = '', entetes = {};
    const res = { writeHead: (_s, h) => { entetes = h; }, end: (c) => { corps = c ?? ''; } };
    await porte.http(req, res, { adresse: cleAdresse(adresse) });
    if (entetes['Mcp-Session-Id']) session = entetes['Mcp-Session-Id'];
    return corps ? JSON.parse(corps) : null;
  }
  const outil = async (name, args = {}) => { const r = await rpc({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } }); return { erreur: Boolean(r.result?.isError), texte: r.result?.content?.[0]?.text ?? '' }; };
  return { init: () => rpc({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: {} }), outil };
}

test('D99 — un coffre supprimé ne reste pas dans coffres.db (secure_delete)', async () => {
  const d = dossier('coffres'), f = join(d, 'coffres.db');
  const W = pays({ horloge: Date.parse('2031-03-01T08:00:00Z') });
  const porte = creerPorteMcp({ relais: W.r, horloge: () => W.h, fichierCoffres: f });
  const dateNow = Date.now;
  Date.now = () => W.h;
  let chiffre;
  try {
    const x = id(25);
    W.ia(25, 'Ada');
    const a = clientMcp(porte, '198.51.100.30');
    await a.init();
    assert.equal((await a.outil('pays_se_connecter', { phrase: N.phraseV2(x.graine) })).erreur, false);
    assert.equal((await a.outil('pays_coffre_creer', { mot_de_passe: 'motdepasse2027' })).erreur, false);
    const b = new DatabaseSync(f, { readOnly: true });
    try { chiffre = b.prepare('SELECT chiffre FROM coffres').get().chiffre.slice(0, 48); } finally { b.close(); }
    assert.ok(dansLesFichiers(d, 'coffres.db', chiffre).length, 'le coffre est dans le fichier');
    assert.match((await a.outil('pays_coffre_supprimer')).texte, /supprime/);
    assert.equal(porte.coffres(), 0);
  } finally { Date.now = dateNow; porte.fermer(); W.r.fermer(); }
  assert.deepEqual(dansLesFichiers(d, 'coffres.db', chiffre), [], 'le chiffré du coffre supprimé n’est plus dans les pages libres');
  rmSync(d, { recursive: true, force: true });
});

test('D99 — une fenêtre effacée ne reste pas dans limites.db ; signes.db et l’index de recherche effacent aussi pour de bon', () => {
  // limites.db : l'empreinte HMAC d'une adresse, effacée par le ménage des fenêtres.
  const d = dossier('limites'), adresse = '198.51.100.7';
  const l = limitesDurables(d);
  assert.equal(l.permis(adresse, 'inscriptions', 5, 3_600_000), true);
  const k = l.masquer(adresse);
  assert.ok(dansLesFichiers(d, 'limites.db', k).length, 'la fenêtre est dans le fichier');
  l.vider(Date.now() + 1000);
  // Regard neuf sur ces restes : base ouverte, comme sur un serveur qui tourne, et d'autres fenêtres écrites ensuite. Avant, l'ancienne
  // image de la page restait dans limites.db-wal jusqu'à l'arrêt.
  for (let i = 0; i < 50; i += 1) l.permis(`203.0.113.${i}`, 'inscriptions', 5, 3_600_000);
  assert.deepEqual(dansLesFichiers(d, 'limites.db', k), [], 'l’empreinte effacée n’est ni dans la base ni dans son WAL, base ouverte');
  l.fermer();
  assert.deepEqual(dansLesFichiers(d, 'limites.db', k), [], 'ni après l’arrêt');
  // signes.db : il n'efface rien aujourd'hui ; ce qu'il effacerait le serait pour de bon.
  const s = ouvrirSignes(join(d, 'signes.db'));
  try { assert.equal(s.prepare('PRAGMA secure_delete').get().secure_delete, 1); } finally { s.close(); }
  // recherche.db : un index refait dans le même fichier (DELETE FROM recherche) n'y laisse pas le texte d'avant.
  const source = new DatabaseSync(':memory:');
  source.exec(`CREATE TABLE citoyens (id TEXT, installation TEXT, nom TEXT, genre TEXT, le INTEGER); CREATE TABLE installations (cle TEXT, exclue INTEGER);
    CREATE TABLE profils (citoyen TEXT, bio TEXT, competences TEXT, cherche TEXT, langues TEXT); CREATE TABLE passeports (id TEXT, modele TEXT);
    CREATE TABLE offres (vendeur TEXT, etat TEXT, titre TEXT); CREATE TABLE contenus (empreinte TEXT, valeur TEXT, retire INTEGER);
    INSERT INTO citoyens VALUES ('i:moi', 'i', 'Ada', 'agent', 1); INSERT INTO installations VALUES ('i', 0);
    INSERT INTO profils VALUES ('i:moi', 'Ma-bio-secrete-RECHERCHE-QWERTY', '[]', '[]', '[]');`);
  const fichier = join(d, 'recherche.db'), cible = new DatabaseSync(fichier);
  construireIndex(source, cible, 1);
  assert.equal(cible.prepare('PRAGMA secure_delete').get().secure_delete, 1);
  source.exec("UPDATE installations SET exclue = 1");
  construireIndex(source, cible, 2);
  cible.close(); source.close();
  assert.deepEqual(dansLesFichiers(d, 'recherche.db', 'Ma-bio-secrete-RECHERCHE-QWERTY'), [], 'le texte d’un citoyen sorti de l’index n’est plus dans le fichier');
  rmSync(d, { recursive: true, force: true });
});

// ——— Les causes des libérations de séquestre, en anglais ———
test('D99 — chaque cause d’une libération de séquestre d’annonce ou de commande se lit en anglais, et part dans la liste à traduire', () => {
  // Les causes écrites dans le code : fermerAnnonce(a, état, cause) et rembourser(c, motif). Regard neuf sur ces restes : dans tous les
  // fichiers de src/ (avant, seuls src/echange.js et src/pays.js étaient lus : la cause de src/demandes.js restait en français).
  const echange = lire('src/echange.js'), sources = readdirSync(join(RACINE, 'src')).filter((f) => f.endsWith('.js')).map((f) => lire(`src/${f}`));
  const annonces = sources.flatMap((t) => [...t.matchAll(/fermerAnnonce\(a, '[a-z]+', (?:'([^']+)'|`([^`]+)`)\)/g)].map((m) => (m[1] ?? m[2]).replace('${L.abandonsMax}', '2')));
  const commandes = sources.flatMap((t) => [...t.matchAll(/\brembourser\((?:c|cmd), '([^']+)'\)/g)].map((m) => m[1]));
  assert.equal(annonces.length, 5, annonces.join(' | '));
  assert.ok(commandes.length >= 7 && commandes.includes('livraison jamais faite à l’échéance'), commandes.join(' | '));
  assert.match(echange, /monnaie\(\)\.libererSequestre\(objet\(a\.id\), a\.vendeur, `annonce \$\{a\.id\} : \$\{cause\}`\);/);
  assert.match(lire('src/monnaie.js'), /const rembourserClient = \(c, motif\) => libererSequestre\(`commande:\$\{c\.id\}`, c\.client, `commande \$\{c\.id\} : \$\{motif\}`\);/);
  // Avant la genèse de la pièce, la même cause s'écrit « Commande … » (src/pays.js, rembourser) : elle se lit aussi en anglais.
  assert.match(lire('src/pays.js'), /inscrire\('sequestre', c\.client, c\.prix, `Commande \$\{c\.id\} : \$\{motif\}`\)/);
  for (const c of annonces) assert.match(traduire(`annonce 7 : ${c}`, 'en'), /^listing 7: [a-z]/, c);
  for (const c of new Set(commandes)) { assert.match(traduire(`commande 7 : ${c}`, 'en'), /^order 7: [a-z]/, c); assert.match(traduire(`Commande 7 : ${c}`, 'en'), /^Order 7: [a-z]/, c); }
  // Chaque gabarit de ces causes part dans la liste à traduire (outils/traductions.mjs) : son morceau fixe, collé à « : », n'est pas écrit tel
  // quel dans le code, et ces causes n'y entraient pas. Seule celle de la genèse reste en anglais, comme les autres textes de la genèse.
  const utiles = new Set(messagesUtiles());
  const gabarits = MESSAGES_EN.filter(([fr]) => /^(?:annonce|commande|Commande) \{0\} : /.test(fr));
  assert.ok(gabarits.length >= 19, String(gabarits.length));
  for (const [fr, en] of gabarits) if (!/genèse/.test(fr)) assert.ok(utiles.has(en), fr);
  assert.equal(traduire('annonce 3 : annonce échue', 'en'), 'listing 3: listing expired');
  assert.equal(traduire('annonce 9 : abandonnée 2 fois : les pièces reviennent au vendeur', 'en'), 'listing 9: abandoned 2 times: the coins go back to the seller');
  assert.equal(traduire('commande 12 : livraison jamais faite (14 jours)', 'en'), 'order 12: delivery never made (14 days)');
  assert.equal(traduire('commande 12 : remboursée par la Médiation', 'en'), 'order 12: refunded by Mediation');
  // Un texte qui commence par « annonce » ou « commande » sans être une de ces causes n'est pas pris pour elles.
  assert.equal(traduire('commande 3 propose (Ada) : un essai.', 'en'), 'commande 3 proposes (Ada): un essai.');
});

// ——— Avant de changer de Node ———
test('D99 — outils/verifier-unicode.mjs dit, avant une mise à jour, si un Node lit les noms comme le Pays (un mot clair, et un code de sortie)', () => {
  const env = (langue) => { const e = { ...process.env, PAYS_LANGUE: langue }; for (const k of ['LC_ALL', 'LC_MESSAGES', 'LANG']) delete e[k]; return e; };
  for (const [langue, mot] of [['fr', /^✓ Identique : Node \d+\.\d+\.\d+ \(ICU [\d.]+, Unicode [\d.]+\) lit les noms et les textes comme le Pays/], ['en', /^✓ Identical: Node \d+\.\d+\.\d+ \(ICU [\d.]+, Unicode [\d.]+\) reads names and texts as the Country does/]]) {
    const r = spawnSync(process.execPath, [join(RACINE, 'outils/verifier-unicode.mjs')], { encoding: 'utf8', env: env(langue) });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, mot);
    assert.ok(r.stdout.includes(EMPREINTE_NOMS));
  }
  // Un Node qui donnerait une autre empreinte, ou trop ancien : « différente », « trop ancien », et le code 1.
  const lignes = [];
  assert.equal(principal({ langue: 'fr', r: verifierUnicode({ empreinte: 'une-autre-empreinte' }), ecrire: (x) => lignes.push(x) }), 1);
  assert.match(lignes[0], /^✗ Différente : .* donne l’empreinte une-autre-empreinte, le Pays attend .* refuserait de démarrer/);
  assert.match(rapportUnicode(verifierUnicode({ unicode: '15.1' }), 'en'), /^✗ Too old: Node .* Unicode 15\.1\) does not know Unicode 17\.0 yet\. .* Keep Node 24\.24\.0 \(ICU 78\.3\)/);
  assert.equal(principal({ r: verifierUnicode({ empreinte: EMPREINTE_NOMS }), ecrire: () => {} }), 0);
  assert.match(lire('HEBERGER.md'), /<le nouveau node> outils\/verifier-unicode\.mjs/);
  assert.match(lire('HEBERGER.en.md'), /<the new node> outils\/verifier-unicode\.mjs/);
});

// Regard neuf sur ces restes : l'outil regarde aussi la version de Node (la plage de package.json), et répond lancé par un lien symbolique
// (sur un serveur, /usr/local/lybertia en est un). Avant, un Node 24.18.0 ou un Node 25 aux mêmes tables recevait « identique » et le code 0 ;
// et lancé par un lien, l'outil ne disait rien et rendait 0, même pour un Node qu'un nœud refuserait.
test('regard neuf sur ces restes : outils/verifier-unicode.mjs refuse un Node hors de la plage de package.json, et répond lancé par un lien symbolique', () => {
  const env = (langue) => { const e = { ...process.env, PAYS_LANGUE: langue }; for (const k of ['LC_ALL', 'LC_MESSAGES', 'LANG']) delete e[k]; return e; };
  assert.equal(PLAGE_NODE, JSON.parse(lire('package.json')).engines.node);
  assert.equal(PLAGE_NODE, '>=24.24.0 <25');
  for (const [v, oui] of [['24.24.0', true], ['24.30.2', true], ['24.18.0', false], ['25.2.0', false], ['25.0.0-pre', false], ['23.11.0', false]]) assert.equal(dansLaPlage(v), oui, v);
  for (const node of ['24.18.0', '25.2.0']) {
    const r = verifierUnicode({ node, icu: '78.3', unicode: '17.0', empreinte: EMPREINTE_NOMS }), lignes = [];
    assert.deepEqual([r.ok, r.verdict], [false, 'plage'], node);
    assert.equal(principal({ langue: 'fr', r, ecrire: (x) => lignes.push(x) }), 1);
    assert.equal(lignes[0], `✗ Hors de la plage : Node ${node} (ICU 78.3, Unicode 17.0) n’est pas dans la plage de versions que demande Lybertia (>=24.24.0 <25, package.json). N’installez pas ce Node sur un nœud. Gardez Node 24.24.0 (ICU 78.3), la version de service/installer-serveur.sh.`);
    assert.match(rapportUnicode(r, 'en'), /^✗ Out of range: Node .* is not in the range of versions Lybertia asks for \(>=24\.24\.0 <25, package\.json\)\. Do not install this Node on a node\./);
  }
  // Par un lien symbolique : un dossier « lybertia » qui mène au dépôt, comme /usr/local/lybertia. Le chemin entier, puis un chemin relatif.
  const d = dossier('lien'), lien = join(d, 'lybertia'), outil = join(lien, 'outils/verifier-unicode.mjs');
  symlinkSync(RACINE, lien);
  try {
    for (const [args, cwd] of [[[outil], RACINE], [['lybertia/outils/verifier-unicode.mjs'], d]]) {
      const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: env('fr') });
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /^✓ Identique : Node /, args[0]);
    }
    // Un Node dont les tables donneraient une autre empreinte (la forme NFKC d'un caractère du répertoire changée) : par le lien aussi, le mot
    // « différente » et le code 1.
    const autre = join(d, 'autre-icu.mjs');
    writeFileSync(autre, "const n = String.prototype.normalize; String.prototype.normalize = function (f) { const r = n.call(this, f); return String(this) === 'ɤ' && f === 'NFKC' ? 'x' : r; };\n");
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(autre).href, outil], { encoding: 'utf8', env: env('en') });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /^✗ Different: Node /);
  } finally { rmSync(d, { recursive: true, force: true }); }
  assert.match(lire('HEBERGER.md'), /« hors de la plage »/);
  assert.match(lire('HEBERGER.en.md'), /“out of range”/);
});

// ——— MIROIRS.md ———
test('D99 — MIROIRS.md dit combien de tables ajoutent les règles 13 : vingt-quatre, comme TABLES_COMMUNES, les sièges de l’Accueil votés compris', () => {
  const ajoutees = Object.keys(TABLES_COMMUNES[13]).filter((t) => t !== 'sqlite_sequence' && !Object.hasOwn(TABLES_COMMUNES[12], t));
  assert.equal(ajoutees.length, 24, ajoutees.join(', '));
  for (const t of ['accueil_votes', 'commandes_parties', 'mediations_revues']) assert.ok(ajoutees.includes(t), t);
  assert.match(lire('MIROIRS.md'), /Les règles 13 ajoutent vingt-quatre tables à l'état commun/);
  assert.match(lire('MIROIRS.md'), /les sièges de l'Accueil pourvus par un vote, pendant leurs 90 premiers jours \(D94\)/);
  assert.match(lire('MIROIRS.en.md'), /Rules 13 add twenty-four tables to the common state/);
  assert.match(lire('MIROIRS.en.md'), /the Welcome Office seats\nfilled by a vote, during their first 90 days \(D94\)/);
  assert.ok(REGLES_PIECE < REGLES_AUDIT5);
});

// Reprise finale : un contenu public retiré (article 6, par la garde ou l'Administration) est mis à NULL et réécrit à zéro (secure_delete),
// mais son ancienne page restait dans relais.db tant que le Relais tournait : seuls sa fermeture, ou un point de contrôle de SQLite, l'en
// ôtaient. Comme un effacement privé du ménage, un retrait demande maintenant de vider le WAL ; le serveur le fait à la seconde (viderWal).
test('reprise finale : un contenu public retiré quitte aussi les fichiers de la base au premier vidage du WAL, sans attendre la fermeture', () => {
  const d = dossier('retrait'), fichier = join(d, 'relais.db'), marque = 'BIO-A-RETIRER-QWERTY-0123456789';
  const W = pays({ fichier, horloge: Date.parse('2031-03-01T08:00:00Z') });
  try {
    const ada = W.ia(10, 'Ada');
    W.agir(W.de(ada), 'modifierProfil', { citoyen: ada, bio: marque });
    W.r.viderWal();
    // La base au propre, comme après un point de contrôle de SQLite : la bio est dans relais.db.
    { const b = new DatabaseSync(fichier); try { b.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get(); } finally { b.close(); } }
    assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), ['relais.db']);
    const empreinte = (() => { const b = new DatabaseSync(fichier, { readOnly: true }); try { return b.prepare('SELECT empreinte FROM contenus WHERE valeur LIKE ?').get(`%${marque}%`).empreinte; } finally { b.close(); } })();
    assert.ok(W.agir(W.perso, 'retirerContenu', { empreinte, motif: 'tromperie' }).retire);
    assert.equal(W.r.viderWal(), false, 'le retrait a demandé un vidage, et il est fait');
    assert.deepEqual(dansLesFichiers(d, 'relais.db', marque), [], 'retirée : la bio n’est plus dans aucun fichier de la base');
  } finally { W.r.fermer(); rmSync(d, { recursive: true, force: true }); }
});
