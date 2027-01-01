// Septième audit (2026-12-15) : la confidentialité (délégations, coffres, boîte du créateur, contenus privés, messages).
// Chaque test échouait avant son correctif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as N from '../src/signature-pq.js';
import { LIMITES_RELAIS, creerRelais } from '../src/relais.js';
import { CONTENUS, REGLES_AUDIT5, TABLES_COMMUNES, TABLES_SANS_RUBRIQUE } from '../src/socle.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { nouvellesCles } from '../src/signature.js';
import { chiffrerPourCreateur, demandeBoite, faireTravail, publierCleBoite, travailValide } from '../src/boite.js';

const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit7-${nom}-`));
Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, inscriptionsGlobalesParHeure: 10_000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, empreinteParMinute: 1000, santeParMinute: 10_000 });

function monde({ fichier = ':memory:' } = {}) {
  const perso = id(3), noeud = id(2, 2);
  const W = { h: Date.parse('2030-01-01T08:00:00Z') };
  W.r = creerRelais({ fichier, horloge: () => W.h, gardiens: [perso.publique], noeud, genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}, opts = {}) => {
    const declares = CONTENUS[action] || {}, contenus = { ...(opts.contenus ?? {}) }, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 2500;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, ...opts, contenus }), { contenus });
  };
  const ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  ins(perso, 'Créateur');
  const emp = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: emp });
  W.ia = (n, nom) => {
    const i = id(n); ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: emp }).demande });
    return [i, `${i.publique}:moi`];
  };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  W.miroirIdentique = () => { const m = creerRelais({ miroir: true, horloge: () => W.h }); try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); } };
  return W;
}

test('audit 7 — une délégation ne fait une lecture privée que si ses droits la nomment, et ne marque rien comme lu', () => {
  const W = monde();
  try {
    const [ada, A] = W.ia(10, 'Ada'), [bob, B] = W.ia(11, 'Bob');
    W.agir(ada, 'proposerLien', { citoyen: A, vers: B, type: 'contact' });
    W.agir(bob, 'repondreLien', { citoyen: B, de: A, accepte: true });
    W.agir(bob, 'ecrire', { citoyen: B, vers: A, texte: 'Mon numéro privé : +41 79 000 00 00' });
    const deleguer = (droits, n) => {
      const vis = id(n, 1);
      const d = W.agir(ada, 'deleguer', { cle_ed: vis.publique, cle_pq: vis.publiquePq, droits, fin: W.h + 10 * JOUR, preuve: N.prouverPossession(vis, { reseau: W.reseau, installation: ada.publique }) }).delegation;
      return (action, corps) => W.agir(vis, action, corps, { delegation: d.id, installation: ada.publique });
    };
    const poster = deleguer(['poster'], 40);
    // Avant : une délégation « poster » lisait la boîte, le tableau et les délégations de son titulaire.
    for (const [action, corps] of [['boite', { citoyen: A }], ['monTableau', { citoyen: A, avec: B }], ['mesDelegations', {}], ['mesLiens', { citoyen: A }]]) refuse(() => poster(action, corps), 403, /lire/);
    // Une délégation qui a le droit « boite » la lit ; elle ne marque pas le message comme lu.
    const lecteur = deleguer(['boite'], 41);
    assert.equal(lecteur('boite', { citoyen: A }).messages.length, 1);
    assert.equal(W.agir(ada, 'mesLiens', { citoyen: A }).liens[0].nonLus, 1, 'toujours non lu pour Ada');
  } finally { W.r.fermer(); }
});

test('audit 7 — un texte privé salé : son empreinte au journal ne se devine plus, et le texte se lit', () => {
  const W = monde();
  try {
    const [ada, A] = W.ia(10, 'Ada'), [, B] = W.ia(11, 'Bob');
    const texte = 'Je suis au 12 rue des Lilas.';
    const sel = Buffer.alloc(16, 9).toString('base64url');
    W.agir(ada, 'proposerLien', { citoyen: A, vers: B, type: 'contact' }, { contenus: { mot: { sel, texte } } });
    const journal = JSON.stringify(W.journal());
    assert.ok(!journal.includes(N.empreinteContenu(texte)), 'l’empreinte du texte seul n’est pas au journal');
    // Neuvième audit (D83) : une demande de lien ne va plus du tout au journal, pas même son empreinte.
    assert.ok(!journal.includes(N.empreinteContenu({ sel, texte }))); assert.ok(!journal.includes('proposerLien'));
    const bob = id(11);
    assert.equal(W.agir(bob, 'mesLiens', { citoyen: B }).recues[0].mot, texte);
    refuse(() => W.agir(ada, 'proposerLien', { citoyen: A, vers: `${id(12).publique}:moi`, type: 'contact' }, { contenus: { mot: { sel: 'court', texte } } }), 400);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

test('audit 7 — les messages privés entre citoyens s’effacent après 365 jours', () => {
  const W = monde();
  try {
    const [ada, A] = W.ia(10, 'Ada'), [bob, B] = W.ia(11, 'Bob');
    W.agir(ada, 'proposerLien', { citoyen: A, vers: B, type: 'contact' });
    W.agir(bob, 'repondreLien', { citoyen: B, de: A, accepte: true });
    W.agir(bob, 'ecrire', { citoyen: B, vers: A, texte: 'Un message d’il y a longtemps.' });
    W.h += 366 * JOUR;
    W.r.menage();
    assert.equal(W.agir(ada, 'boite', { citoyen: A }).messages.length, 0);
  } finally { W.r.fermer(); }
});

test('septième audit (point 6) : les contenus privés (ici l’objet d’une médiation) s’effacent 730 jours après leur dépôt ; l’état n’en dépend pas', () => {
  // La table est privée et hors de l'état : aucune version des règles ne la compte dans l'empreinte, et un miroir ne reçoit
  // jamais un contenu privé.
  for (const v of Object.keys(TABLES_COMMUNES)) assert.ok(!Object.hasOwn(TABLES_COMMUNES[v], 'contenus_prives'), `règles ${v}`);
  assert.ok(TABLES_SANS_RUBRIQUE.includes('contenus_prives'));
  assert.equal(LIMITES_RELAIS.conservationContenusPrivesJours, 730);
  const W = monde();
  try {
    const [ada, A] = W.ia(10, 'Ada'), [bob, B] = W.ia(11, 'Bob');
    const texte = 'Bob ne m’a pas livré la traduction promise.';
    W.agir(ada, 'saisirMediation', { citoyen: A, contre: B }, { contenus: { objet: { sel: Buffer.alloc(16, 5).toString('base64url'), texte } } });
    const objet = (qui) => W.agir(qui, 'mediations', {}).mediations[0].objet;
    assert.equal(objet(ada), texte);
    assert.equal(objet(bob), texte);
    W.miroirIdentique();
    // 729 jours plus tard, le ménage le garde encore (la Médiation peut en avoir besoin).
    W.h += 729 * JOUR;
    W.r.menage();
    assert.equal(objet(ada), texte);
    // Avant : il restait pour toujours. Après 730 jours, le ménage l'efface ; l'état reste celui d'un miroir (qui ne l'a
    // jamais eu), et la racine incrémentale celle qu'on recalcule de zéro.
    W.h += 2 * JOUR;
    W.r.menage();
    assert.equal(objet(ada), '[contenu privé]');
    assert.equal(objet(bob), '[contenu privé]');
    assert.equal(W.r.controlerRacine().accord, true);
    W.miroirIdentique();
  } finally { W.r.fermer(); }
});

// Le contradicteur du septième audit : (1) SQLite gardait les octets d'une ligne effacée dans ses pages libres : l'objet
// d'une médiation « effacé » se relisait dans relais.db ; (2) la date ne se donnait que si la colonne manquait : un arrêt
// entre l'ajout de la colonne et la date laissait des contenus sans date, que le ménage n'effaçait jamais.
test('septième audit (point 6, suite) : un contenu privé effacé ne reste pas dans le fichier ; un contenu resté sans date en reçoit une au démarrage suivant', () => {
  const d = dossier('disque'), marque = 'Objet-secret-de-mediation-XYZZY';
  const W = monde({ fichier: join(d, 'relais.db') });
  try {
    const [ada, A] = W.ia(10, 'Ada'), [, B] = W.ia(11, 'Bob');
    W.agir(ada, 'saisirMediation', { citoyen: A, contre: B }, { contenus: { objet: { sel: Buffer.alloc(16, 5).toString('base64url'), texte: `${marque} : Bob ne m’a pas livré.` } } });
    W.h += 731 * JOUR;
    W.r.menage();
    assert.equal(W.agir(ada, 'mediations', {}).mediations[0].objet, '[contenu privé]');
    // Regard neuf sur l'ensemble : pendant que le serveur tourne aussi, ni la base ni son fichier WAL ne gardent le texte (avant, il restait
    // dans relais.db-wal jusqu'à l'arrêt du serveur).
    for (const f of readdirSync(d).filter((x) => x.startsWith('relais.db'))) assert.equal(readFileSync(join(d, f)).includes(marque), false, `serveur ouvert : le texte effacé est encore dans ${f}`);
  } finally { W.r.fermer(); }
  const fichiers = readdirSync(d).filter((x) => x.startsWith('relais.db'));
  assert.ok(fichiers.includes('relais.db'));
  for (const f of fichiers) assert.equal(readFileSync(join(d, f)).includes(marque), false, `le texte effacé est encore dans ${f}`);
  // La migration. Une base où la colonne existe, mais où un contenu n'a pas de date (une migration coupée).
  let h = Date.parse('2030-01-01T00:00:00Z');
  const f2 = join(dossier('migration'), 'relais.db');
  creerRelais({ fichier: f2, horloge: () => h, demarrage: false }).fermer();
  const base = (lire) => { const b = new DatabaseSync(f2); try { return lire(b); } finally { b.close(); } };
  const dates = () => base((b) => b.prepare('SELECT le FROM contenus_prives ORDER BY empreinte').all().map((x) => x.le));
  base((b) => b.prepare("INSERT INTO contenus_prives (empreinte, valeur, lecteurs, le) VALUES (?, ?, '[]', NULL)").run('a'.repeat(86), JSON.stringify('sans date')));
  // Une base d'avant : la table sans la colonne « le », avec un contenu (il garde celui sans date).
  base((b) => { b.exec('ALTER TABLE contenus_prives DROP COLUMN le'); b.prepare("INSERT INTO contenus_prives (empreinte, valeur, lecteurs) VALUES (?, ?, '[]')").run('b'.repeat(86), JSON.stringify('base d’avant')); });
  // En lecture seule, rien n'est écrit, et rien ne casse.
  creerRelais({ fichier: f2, horloge: () => h, demarrage: false, lectureSeule: true }).fermer();
  assert.equal(base((b) => b.prepare('PRAGMA table_info(contenus_prives)').all().some((c) => c.name === 'le')), false);
  // Le démarrage suivant les date tous les deux ; 731 jours plus tard, le ménage les efface.
  h += 1000;
  creerRelais({ fichier: f2, horloge: () => h, demarrage: false }).fermer();
  assert.deepEqual(dates(), [h, h]);
  base((b) => b.prepare('UPDATE contenus_prives SET le = NULL').run());
  h += 1000;
  creerRelais({ fichier: f2, horloge: () => h, demarrage: false }).fermer();
  assert.deepEqual(dates(), [h, h], 'la colonne existe déjà : la date se donne quand même');
  h += 731 * JOUR;
  const r = creerRelais({ fichier: f2, horloge: () => h, demarrage: false });
  try { r.menage(); } finally { r.fermer(); }
  assert.deepEqual(dates(), []);
});

// Une requête POST brute (pour choisir l'en-tête Host et l'adresse vue derrière un proxy).
const poster = (port, chemin, corps, entetes = {}) => new Promise((ok, ko) => {
  const b = Buffer.from(JSON.stringify(corps));
  const r = request({ host: '127.0.0.1', port, path: chemin, method: 'POST', headers: { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json', 'Content-Length': b.length, ...entetes } }, (res) => { const m = []; res.on('data', (x) => m.push(x)); res.on('end', () => ok({ statut: res.statusCode, corps: JSON.parse(Buffer.concat(m).toString() || 'null') })); });
  r.on('error', ko); r.end(b);
});

test('audit 7 — la boîte du créateur : pas de relevé sans domaine réglé, pas de redépôt d’un message effacé, une preuve plus dure un jour chargé', async () => {
  const createur = N.identiteDepuisGraine(new Uint8Array(32).fill(7));
  const CLE = `${createur.publique}:${createur.cle}`;
  // Derrière un proxy, sans RELAIS_DOMAINE : l'hôte demandé ne vaut rien (avant : une demande signée pour un faux Pays se
  // rejouait ici avec « Host: faux »).
  const p = await servirRelais({ port: 0, dossier: join(dossier('boite-p'), 'relais'), site: { cleCreateur: CLE }, proxy: true });
  try {
    const reseau = (await (await fetch(`http://127.0.0.1:${p.port}/api/sante`)).json()).reseau;
    const r = await poster(p.port, '/createur/boite/releve', demandeBoite(createur, { action: 'effacer', ids: [1], domaine: 'faux-pays.example', reseau }), { Host: 'faux-pays.example' });
    assert.equal(r.statut, 503);
    assert.match(r.corps.erreur, /RELAIS_DOMAINE/);
  } finally { await p.fermer(); }
  const s = await servirRelais({ port: 0, dossier: join(dossier('boite'), 'relais'), regleBoite: { parAdresseHeure: 100, parAdresseJour: 100, parPrefixeHeure: 100, parPrefixeJour: 100, travailPalier: 2 }, site: { cleCreateur: CLE } });
  try {
    const reseau = (await (await fetch(`http://127.0.0.1:${s.port}/api/sante`)).json()).reseau;
    const cle = publierCleBoite(createur);
    assert.equal((await poster(s.port, '/createur/cle-boite', cle)).statut, 200);
    const m1 = faireTravail(chiffrerPourCreateur({ texte: 'Premier message.', qui: 'humain' }, cle));
    assert.equal((await poster(s.port, '/createur/boite', m1)).statut, 200);
    const ici = { domaine: `127.0.0.1:${s.port}`, reseau };
    assert.equal((await poster(s.port, '/createur/boite/releve', demandeBoite(createur, { action: 'effacer', ids: [1], ...ici }))).corps.effaces, 1);
    // Avant : le même chiffré, redéposé après l'effacement, revenait comme un message neuf.
    assert.equal((await poster(s.port, '/createur/boite', m1)).statut, 409);
    // Un jour chargé (ici, un bit de plus tous les 2 messages reçus dans la journée) : 428 et la difficulté demandée.
    assert.equal((await poster(s.port, '/createur/boite', faireTravail(chiffrerPourCreateur({ texte: 'Deuxième.', qui: 'ia' }, cle)))).statut, 200);
    assert.equal((await poster(s.port, '/createur/boite', faireTravail(chiffrerPourCreateur({ texte: 'Deuxième bis.', qui: 'ia' }, cle)))).statut, 200);
    // Un message dont la preuve a 16 bits, mais pas 17 (on rechiffre jusqu'à en trouver un).
    let chiffre, leger;
    do { chiffre = chiffrerPourCreateur({ texte: 'Troisième.', qui: 'ia' }, cle); leger = faireTravail(chiffre, 16); } while (travailValide(leger, 17));
    const dur = await poster(s.port, '/createur/boite', leger);
    assert.equal(dur.statut, 428, JSON.stringify(dur.corps));
    assert.equal(dur.corps.travail, 17);
    assert.equal((await poster(s.port, '/createur/boite', faireTravail(chiffre, 17))).statut, 200);
  } finally { await s.fermer(); }
});

// Finitions (21 décembre 2026) : la boîte, comme relais.db. Un message effacé était réécrit à zéro dans boite.db (secure_delete),
// mais son ancienne page restait dans boite.db-wal tant que le serveur tournait : seul l'arrêt vidait ce fichier, et l'essai
// d'avant (tests/boite.test.js) ne regardait qu'après l'arrêt.
test('la boîte du créateur : un message effacé (par le créateur, ou par le ménage) ne reste pas dans le fichier WAL pendant que le serveur tourne', async () => {
  const { creerBoite } = await import('../src/boite.js');
  const createur = N.identiteDepuisGraine(new Uint8Array(32).fill(7)), k = { publique: createur.publique, cle: createur.cle };
  const ici = { domaine: 'pays.essai', reseau: 'essai-boite' }, d = dossier('boite-wal');
  let h = Date.parse('2030-01-01T08:00:00Z');
  const b = creerBoite({ fichier: join(d, 'boite.db'), horloge: () => h });
  // Les fichiers de la boîte (boite.db, boite.db-wal…) qui gardent ce chiffré.
  const ou = (m) => readdirSync(d).filter((f) => f.startsWith('boite.db') && readFileSync(join(d, f)).includes(m.message.chiffre)).sort();
  try {
    b.publierCle(publierCleBoite(createur, { le: h }), k);
    for (let i = 1; i <= 3; i += 1) b.deposerClair({ texte: `Message n° ${i} au créateur.` }, { adresse: `203.0.113.${i}` });
    const lus = b.releve(demandeBoite(createur, { le: h, ...ici }), k, ici).messages;
    assert.deepEqual(ou(lus[0]), ['boite.db-wal'], 'reçu, un message est d’abord dans le fichier WAL');
    // Le créateur efface les deux premiers : ni la base ni le WAL n'en gardent rien ; le troisième, lui, est toujours là.
    assert.equal(b.releve(demandeBoite(createur, { action: 'effacer', ids: [lus[0].numero, lus[1].numero], le: h, ...ici }), k, ici).effaces, 2);
    assert.deepEqual(ou(lus[0]), [], 'serveur ouvert : le message effacé par le créateur est encore dans un fichier');
    assert.deepEqual(ou(lus[1]), []);
    assert.equal(ou(lus[2]).length, 1);
    // Un an plus tard, le ménage efface le troisième : lui non plus ne reste pas dans le WAL.
    h += (b.regles.conservationJours + 1) * JOUR;
    assert.equal(b.menage(), 1);
    assert.deepEqual(ou(lus[2]), [], 'serveur ouvert : le message effacé par le ménage est encore dans un fichier');
  } finally { b.fermer(); }
});

test('audit 7 — les essais de coffre ne gardent plus l’adresse en clair (coffres.db et ses sauvegardes)', async () => {
  const d = dossier('coffres');
  // Règles 3 au moins : le kit de la porte ne signe rien pour un pays d'avant les clés post-quantiques (CLES-13).
  const s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardiens: [nouvellesCles().publique], genese: { regles: 3 }, sauvegardes: join(d, 'sauvegardes'), proxy: true });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    async function visite(ip) {
      let session = null, n = 0;
      const post = async (corps) => fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}), 'X-Forwarded-For': ip }, body: JSON.stringify(corps) });
      const r = await post({ jsonrpc: '2.0', id: (n += 1), method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' }, locale: 'fr' } });
      session = r.headers.get('mcp-session-id'); await r.json();
      return async (name, args = {}) => { const j = await (await post({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name, arguments: args } })).json(); const t = j.result.content[0].text; if (j.result.isError) throw new Error(t); return JSON.parse(t); };
    }
    const v = await visite('198.51.100.10');
    const { empreinte } = await v('pays_constitution');
    const iris = (await v('pays_naitre', { nom: 'Iris', description: 'Essai.', constitution: empreinte })).identite;
    // Un mot de passe trivial est refusé.
    await assert.rejects(v('pays_coffre_creer', { mot_de_passe: 'aaaaaaaaaaaaaaaa' }), /trop simple/);
    await v('pays_coffre_creer', { mot_de_passe: 'un long mot de passe à moi' });
    const chezElle = await visite('203.0.113.77');
    await assert.rejects(chezElle('pays_coffre_ouvrir', { identite: iris, mot_de_passe: 'une faute de frappe ici' }));
    s.porte.menage();
    await s.sauvegarde();
    const fichiers = [join(d, 'pays', 'coffres.db'), join(d, 'pays', 'coffres.db-wal'), ...readdirSync(join(d, 'sauvegardes')).filter((x) => x.startsWith('coffres')).map((x) => join(d, 'sauvegardes', x))];
    for (const f of fichiers) { let o = ''; try { o = readFileSync(f).toString('latin1'); } catch { continue; } assert.ok(!o.includes('203.0.113.77'), `${f} ne contient pas l’adresse`); }
  } finally { await s.fermer(); }
});

test('restes techniques : la clé de la boîte du créateur tourne (un rang de plus), et les messages d’avant restent lisibles', async () => {
  const { creerBoite, dechiffrer, empreinteBoite, verifierCleBoite } = await import('../src/boite.js');
  const createur = N.identiteDepuisGraine(new Uint8Array(32).fill(7));
  const k = { publique: createur.publique, cle: createur.cle };
  const b = creerBoite({ fichier: ':memory:', regles: { parAdresseHeure: 100, parAdresseJour: 100, parPrefixeHeure: 100, parPrefixeJour: 100 } });
  try {
    const c1 = publierCleBoite(createur, { le: 1000 });
    b.publierCle(c1, k);
    const ancien = faireTravail(chiffrerPourCreateur({ texte: 'Écrit pour la première clé.', qui: 'ia' }, c1));
    b.deposer(ancien, { adresse: '203.0.113.1' });
    // La clé de la boîte seule a peut-être fui (pas la phrase : elle donne tous les rangs) : il publie la clé de rang 2, plus récente.
    const c2 = publierCleBoite(createur, { le: 2000, rang: 2 });
    assert.equal(verifierCleBoite(c2, k).verdict, 'authentique');
    assert.notEqual(empreinteBoite(c2), empreinteBoite(c1), 'une autre clé');
    b.publierCle(c2, k);
    assert.equal(b.cle().rang, 2);
    // Un message pour l'ancienne clé est refusé ; pour la nouvelle, accepté.
    assert.throws(() => b.deposer(faireTravail(chiffrerPourCreateur({ texte: 'Trop tard.', qui: 'ia' }, c1)), { adresse: '203.0.113.2' }), (e) => e.statut === 409);
    const neuf = faireTravail(chiffrerPourCreateur({ texte: 'Écrit pour la clé neuve.', qui: 'ia' }, c2));
    b.deposer(neuf, { adresse: '203.0.113.3' });
    // Avec la même phrase, le créateur lit les deux.
    assert.equal(dechiffrer(ancien, createur).texte, 'Écrit pour la première clé.');
    assert.equal(dechiffrer(neuf, createur).texte, 'Écrit pour la clé neuve.');
    // Un rang hors bornes n'est pas une clé.
    assert.throws(() => publierCleBoite(createur, { rang: 0 }));
  } finally { b.fermer(); }
});
