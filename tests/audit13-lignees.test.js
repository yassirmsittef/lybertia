// Troisième audit de D90 (règles 13) : les douze trouvailles des familles de parrainage, et la part du Trésor comptée par famille.
//   · une famille qui quitte une caisse y laisse sa marque (une marque partie), qui lui revient si la caisse paie l'un des siens (regard neuf
//     sur l'ensemble : refuser le départ pendant une commande laissait passer le départ avant la commande) ;
//   · la marque des pièces parties au Trésor après un long silence reste avec la créance, et revient avec elles ;
//   · une famille au-dessus de son plafond ne fait plus déborder le compte commun de tout le pays ; ce que perd une famille qui donne s'y
//     compte comme ce que gagne celle qui reçoit ;
//   · seules les familles du compte commun décident de la part garantie ; des refus qui disent le vrai cas (don, achat, reprise) ;
//   · les contrôles bon marché d'un transfert passent d'abord ; une base née en règles 13 avant D90 ne démarre pas, ni une base dont le
//     Trésor a versé, ou qui a des créances d'un long silence, d'avant leur compte par famille ;
//   · au passage 12 → 13, la racine d'une famille ne dépend plus de l'ordre ; le compte de naitre passe par un index ;
//   · la part maximale d'une sortie du Trésor se compte par famille de parrainage, et toujours par installation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { creerRelais } from '../src/relais.js';
import { creerLecteur } from '../src/lecteur.js';
import { etendreLignees } from '../src/lignees.js';
import { installerFonctionsMontants, versGrains } from '../src/montants.js';
import { traduire } from '../src/messages.js';
import '../src/dictionnaires.js';
import { JOUR, N, PIECE, T0, journalComplet } from './audit7-terre-banc.js';

const P = BigInt(PIECE);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });

// ——— Le banc : un pays né en règles 13 (comme tests/audit7-terre-banc.js), avec des réglages d'essai et une base sur disque au besoin ———
// permis : les autorités d'un pays d'essai (le permis par passeport) ; une autorité du permis est alors déclarée par la garde.
function pays(n = 10, { genese = {}, fichier = null, debut = T0, permis = null } = {}) {
  const ctx = { heure: debut, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2), fichier, autorite: permis ? N.nouvelleIdentite(2) : null };
  ctx.options = { horloge: () => ctx.heure, gardiens: [ctx.G.publique], noeud: ctx.noeud, ...(fichier ? { fichier } : {}), ...(permis ? { permis, autoritePermis: ctx.autorite } : {}),
    genese: { regles: 13, piece: { createur: { personnelle: { publique: ctx.G.publique, cle: ctx.G.cle } } }, ...genese } };
  ctx.relais = creerRelais(ctx.options);
  ctx.reseau = ctx.relais.reseau();
  ctx.v2 = (id, action, corps = {}, o = {}) => { ctx.heure += 2100; return ctx.relais.traiter(N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...o }), { contenus: o.contenus }); };
  ctx.inscrire = (id, p) => ctx.v2(id, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(id).empreinte } });
  ctx.inscrire(ctx.G, 'Gardien');
  if (ctx.autorite) ctx.v2(ctx.G, 'declarerAutoritePermis', { publique: ctx.autorite.publique, publiquePq: ctx.autorite.publiquePq });
  const { empreinte } = ctx.v2(ctx.G, 'constitution');
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  ctx.HG = `humain:${ctx.G.publique}`; ctx.createur = { id: ctx.G, cit: ctx.HG };
  ctx.racine = (nom) => {
    const id = N.nouvelleIdentite(); ctx.inscrire(id, `Atelier ${nom}`); ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  };
  ctx.gens = Array.from({ length: n }, (_, i) => { const r = ctx.racine(`Agent${i + 1}`); ctx.heure += 3_600_000; return r; });
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: a.nom } });
  ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: 'Le fondateur.' } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  for (const a of ctx.gens) donner(ctx, a.cit, 80);
  return ctx;
}
const adresse = (ctx, qui, t) => ctx.v2(qui.id, 'adresse', { titulaire: t }).adresse;
function payer(ctx, qui, de, vers, pieces) {
  const adr = adresse(ctx, qui, vers), d = ctx.v2(qui.id, 'devis', { de, vers: adr, grains: String(BigInt(pieces) * P) });
  return ctx.v2(qui.id, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
}
const donner = (ctx, cit, pieces) => payer(ctx, ctx.createur, ctx.HG, cit, pieces);
let rang = 0;
function filleul(ctx, parrain) {
  const id = N.nouvelleIdentite(), nom = `Clone${rang += 1}`;
  ctx.inscrire(id, nom); ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
  ctx.v2(parrain.id, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.v2(id, 'constitution').empreinte }).demande, parrain: parrain.cit });
  return { id, cit: `${id.publique}:moi`, nom };
}
const avancer = (ctx, periodes, qui = ctx.gens) => { for (let k = 0; k < periodes; k += 1) { ctx.heure += 30 * JOUR; ctx.relais.menage(); } for (const a of qui) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `${a.nom} est là ${ctx.heure}` } }); };
const fonder = (ctx, qui, nom) => ctx.v2(qui.id, 'fonderEntreprise', { citoyen: qui.cit, nom, objet: 'Essai.' }).entreprise.id;
const gerant = (ctx, par, e, qui) => { ctx.v2(par.id, 'inviterAssocie', { entreprise: e, citoyen: qui.cit, role: 'gérant' }); };
const accepter = (ctx, qui, e) => ctx.v2(qui.id, 'repondreAssocie', { entreprise: e, citoyen: qui.cit, accepte: true });
const quitter = (ctx, qui, e) => ctx.v2(qui.id, 'quitterEntreprise', { entreprise: e, citoyen: qui.cit });
// Une commande payée sous séquestre : « signe » commande pour le compte « client » ; « vendeur » publie l'offre pour le compte « vend ».
function commander(ctx, { vendeur, vend = vendeur.cit, signe, client = signe.cit, prix }) {
  const o = ctx.v2(vendeur.id, 'publierOffre', { vendeur: vend, titre: `Service ${ctx.heure}`, prix: String(BigInt(prix) * P) }, { contenus: { description: 'Un service.' } }).offre;
  const d = ctx.v2(signe.id, 'devis', { de: client, vers: adresse(ctx, signe, vend), grains: String(o.prix) });
  return ctx.v2(signe.id, 'commander', { offre: o.id, client, prix: d.grains, frais: d.frais, sequence: d.sequence }, { contenus: { demande: 'Merci.' } }).commande;
}
const livrer = (ctx, vendeur, k) => { ctx.v2(vendeur.id, 'repondreCommande', { commande: k.id, accepte: true }); ctx.v2(vendeur.id, 'livrer', { commande: k.id }, { contenus: { livraison: 'Voilà.' } }); };
const valider = (ctx, signe, k) => ctx.v2(signe.id, 'validerCommande', { commande: k.id, note: 5 });
const plafonds = (ctx) => ctx.v2(ctx.G, 'piece').piece.plafonds;
const memeEtat = (ctx) => { const m = creerRelais({ miroir: true, ordreInverse: true }); for (const a of journalComplet(ctx.relais)) m.rejouer(a); assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat(), 'un miroir qui lit à l’envers retrouve le même état'); };
// Lire la base d'un pays sur disque, à côté, en lecture seule.
const lire = (ctx, q, ...x) => { const b = new DatabaseSync(ctx.fichier, { readOnly: true }); try { return b.prepare(q).all(...x); } finally { b.close(); } };
const dossier = () => mkdtempSync(join(tmpdir(), 'audit13-lignees-'));

// ——— Des passeports d'essai (comme tests/permis.test.js) : un faux pays « UTO » et ses puces, fabriqués ici avec openssl. Aucune donnée
// réelle. Les certificats naissent à l'instant : l'horloge d'un pays qui s'en sert part de l'heure réelle. ———
const openssl = (() => { try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
function utopie(d) {
  const ssl = (...a) => execFileSync('openssl', a, { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] });
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'csca.key');
  ssl('req', '-x509', '-new', '-key', 'csca.key', '-days', '3650', '-subj', '/C=UT/CN=CSCA UTO', '-out', 'csca.pem', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign');
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ds.key');
  ssl('req', '-new', '-key', 'ds.key', '-subj', '/C=UT/CN=DS UTO', '-out', 'ds.csr');
  writeFileSync(join(d, 'ds.ext'), 'keyUsage=critical,digitalSignature\n');
  ssl('x509', '-req', '-in', 'ds.csr', '-CA', 'csca.pem', '-CAkey', 'csca.key', '-CAcreateserial', '-days', '3650', '-extfile', 'ds.ext', '-out', 'ds.pem');
  const longueur = (n) => (n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]));
  const tlv = (tag, ...c) => { const b = Buffer.concat(c); return Buffer.concat([Buffer.from(Array.isArray(tag) ? tag : [tag]), longueur(b.length), b]); };
  const SEQ = (...c) => tlv(0x30, ...c), INT = (n) => tlv(0x02, Buffer.from([n])), OCT = (b) => tlv(0x04, b), sha = (b) => createHash('sha256').update(b).digest();
  const val = (c) => (c === '<' ? 0 : /[0-9]/.test(c) ? Number(c) : c.charCodeAt(0) - 55);
  const ctl = (t) => String([...t].reduce((s, c, i) => s + val(c) * [7, 3, 1][i % 3], 0) % 10);
  return {
    csca: new X509Certificate(readFileSync(join(d, 'csca.pem'))),
    // La puce d'un passeport valable encore cinq ans : la bande lisible (DG1), et l'objet de sécurité signé par le pays.
    puce(numero) {
      const fin = new Date(Date.now() + 5 * 365 * JOUR), exp = [fin.getUTCFullYear() % 100, fin.getUTCMonth() + 1, fin.getUTCDate()].map((x) => String(x).padStart(2, '0')).join('');
      const opt = '<'.repeat(14), l2 = `${numero}${ctl(numero)}UTO900115${ctl('900115')}F${exp}${ctl(exp)}${opt}${ctl(opt)}`;
      const dg1 = tlv(0x61, tlv([0x5f, 0x1f], Buffer.from(`${'P<UTOESSAI<<CAMILLE'.padEnd(44, '<')}${l2}${ctl(l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, 43))}`, 'latin1')));
      writeFileSync(join(d, 'lds.der'), SEQ(INT(0), SEQ(tlv(0x06, Buffer.from('608648016503040201', 'hex'))), SEQ(SEQ(INT(1), OCT(sha(dg1))), SEQ(INT(2), OCT(sha('visage'))))));
      ssl('cms', '-sign', '-binary', '-nodetach', '-nosmimecap', '-econtent_type', '2.23.136.1.1.1', '-md', 'sha256', '-signer', 'ds.pem', '-inkey', 'ds.key', '-in', 'lds.der', '-outform', 'DER', '-out', 'sod.der');
      return { sod: tlv(0x77, readFileSync(join(d, 'sod.der'))).toString('base64'), dg1: dg1.toString('base64') };
    },
  };
}

// ——— Un banc à l'unité : etendreLignees seul, sur une base en mémoire ———
function unite({ teneurs = (t) => [t.split(':')[0]], plafonds: p = { detention: 100n, ensemble: 150n, garantie: 10n } } = {}) {
  const db = new DatabaseSync(':memory:'); installerFonctionsMontants(db);
  db.exec(`CREATE TABLE permis (installation TEXT PRIMARY KEY); CREATE TABLE installations (cle TEXT, exclue INTEGER);
    CREATE TABLE citoyens (id TEXT PRIMARY KEY, installation TEXT, parrain TEXT, le INTEGER); CREATE INDEX citoyens_meme_cle ON citoyens ((installation || ''), id);
    CREATE TABLE associes (entreprise INTEGER, citoyen TEXT, role TEXT, etat TEXT); CREATE TABLE echanges (inst_acheteur TEXT, grains TEXT, etat TEXT);
    CREATE TABLE sequestres (objet TEXT PRIMARY KEY, payeur TEXT NOT NULL, grains TEXT NOT NULL)`);
  const requetes = [];
  const l = etendreLignees({ db, un: (q, ...x) => { requetes.push(q); return db.prepare(q).get(...x); }, tous: (q, ...x) => { requetes.push(q); return db.prepare(q).all(...x); }, faire: (q, ...x) => db.prepare(q).run(...x),
    erreur: (m, s) => Object.assign(new Error(m), { statut: s }), actif: Object.assign(() => true, { regles: () => true }), teneurs, estCreateur: () => false, heure: () => 0,
    comptesDe: (i) => [`${i}:moi`], plafonds: () => p, avoir: () => 0n, texte: String, hors: (t) => t === 'tresor' });
  // Un acte refusé n'écrit rien : comme le Relais, chaque essai tourne dans un point de reprise.
  const essai = (f) => { db.exec('SAVEPOINT essai'); try { const r = f(); db.exec('RELEASE essai'); return r; } catch (e) { db.exec('ROLLBACK TO essai'); db.exec('RELEASE essai'); throw e; } };
  const famille = (f) => versGrains(db.prepare('SELECT grains FROM recus_lignees WHERE lignee = ?').get(f)?.grains ?? '0');
  const marque = (t) => Object.fromEntries(db.prepare('SELECT lignee, grains FROM recus WHERE titulaire = ? ORDER BY lignee').all(t).map((x) => [x.lignee, versGrains(x.grains)]));
  return { db, l, requetes, essai, famille, marque };
}

test('économie T1 : une famille qui quitte une caisse y laisse sa marque, pendant ou avant une commande (S1, une seule signature, le départ avant la commande, le cas honnête)', () => {
  // S1 : a (famille A) fonde E ; le créateur donne 400 à E ; E commande à v (un filleul de a) un service à 300 ; b (famille B) devient cogérant.
  let ctx = pays(10); let [a, b] = ctx.gens; avancer(ctx, 3);
  const v = filleul(ctx, a), w = filleul(ctx, a);
  let e = fonder(ctx, a, 'Atelier'); const E = `entreprise:${e}`;
  donner(ctx, E, 400);
  const k = commander(ctx, { vendeur: v, signe: a, client: E, prix: 300 });
  gerant(ctx, a, e, b); accepter(ctx, b, e);
  // Le départ n'est plus refusé (le troisième audit le refusait) : la marque de A reste sur la caisse, comme une marque partie.
  quitter(ctx, a, e);
  livrer(ctx, v, k); valider(ctx, b, k);
  // v tient 300 pièces marquées pour sa famille : la famille de a n'a pas la place de 400 pièces de plus (avant le troisième audit, si).
  refuse(() => donner(ctx, w.cit, 400), 403, /famille de parrainage/);
  memeEtat(ctx);

  // La forme à une seule signature : b n'accepte qu'une fois d'être cogérant d'une caisse vide ; le gérant de A laisse une invitation à un
  // autre clone avant de partir, et ce clone l'accepte après le paiement.
  ctx.relais.fermer(); ctx = pays(10); [a, b] = ctx.gens; avancer(ctx, 3);
  // Une famille fait entrer deux personnes par 30 jours au plus (M9, le quota des familles de parrainage) : le troisième
  // clone entre le mois suivant.
  const v2 = filleul(ctx, a), c = filleul(ctx, a);
  ctx.heure += 31 * JOUR; ctx.relais.menage(); const a2 = filleul(ctx, a);
  e = fonder(ctx, a, 'Atelier'); const E2 = `entreprise:${e}`;
  gerant(ctx, a, e, b); accepter(ctx, b, e);
  donner(ctx, c.cit, 100);
  const k1 = commander(ctx, { vendeur: a, vend: E2, signe: c, prix: 90 }); livrer(ctx, a, k1); valider(ctx, c, k1);   // c paie E : la caisse garde la marque de A
  const k2 = commander(ctx, { vendeur: v2, signe: a, client: E2, prix: 80 });
  gerant(ctx, a, e, a2);
  quitter(ctx, a, e);
  livrer(ctx, v2, k2); ctx.heure += 8 * JOUR; ctx.v2(v2.id, 'reclamerPaiement', { commande: k2.id });
  accepter(ctx, a2, e);
  // Les 80 pièces de v2 sont marquées : avec elles, la famille de a (≈ 180) n'a plus la place de 350 pièces. Sans la marque (≈ 100), elle l'avait.
  refuse(() => donner(ctx, c.cit, 350), 403, /famille de parrainage/);
  memeEtat(ctx);

  // Regard neuf : le départ AVANT la commande. c (famille A) paie E pour un « service » que a livre : la caisse garde la marque de A. a part
  // quand aucun séquestre ne court ; b (famille B, cogérant) passe lui-même la commande à v3 (famille A), qui la réclame 8 jours plus tard.
  ctx.relais.fermer(); ctx = pays(10); [a, b] = ctx.gens; avancer(ctx, 3);
  const v3 = filleul(ctx, a), c3 = filleul(ctx, a);
  e = fonder(ctx, a, 'Atelier'); const E3 = `entreprise:${e}`;
  gerant(ctx, a, e, b); accepter(ctx, b, e);
  donner(ctx, c3.cit, 400);   // la famille de a : 80 + 400
  const k3 = commander(ctx, { vendeur: a, vend: E3, signe: c3, prix: 300 }); livrer(ctx, a, k3); valider(ctx, c3, k3);
  quitter(ctx, a, e);
  // La marque de A reste comptée : son compte ne baisse pas au départ (avant : environ 174, et ce don passait).
  refuse(() => donner(ctx, c3.cit, 30), 403, /famille de parrainage/);
  const k4 = commander(ctx, { vendeur: v3, signe: b, client: E3, prix: 290 }); livrer(ctx, v3, k4);
  ctx.heure += 8 * JOUR; ctx.v2(v3.id, 'reclamerPaiement', { commande: k4.id });
  // v3 reçoit ses 290 pièces marquées : la famille de a n'a toujours pas de place (avant : v3 les recevait sans marque, et la famille
  // recevait de nouveaux dons à chaque cycle).
  refuse(() => donner(ctx, c3.cit, 40), 403, /famille de parrainage/);
  memeEtat(ctx);

  // Le cas honnête : une coopérative de deux familles (x, y) reçoit un don, puis commande un vrai service à h (une troisième famille). x part
  // pendant la commande : rien ne l'en empêche, et h est payé comme d'habitude.
  ctx.relais.fermer(); ctx = pays(10); const [x, y, h] = ctx.gens; avancer(ctx, 3);
  e = fonder(ctx, x, 'Coopérative'); const E5 = `entreprise:${e}`;
  gerant(ctx, x, e, y); accepter(ctx, y, e);
  donner(ctx, E5, 100);
  const k5 = commander(ctx, { vendeur: h, signe: y, client: E5, prix: 60 });
  quitter(ctx, x, e);
  livrer(ctx, h, k5); valider(ctx, y, k5);
  // Un gérant dont la famille reste dans l'entreprise (un autre gérant de la même famille) part aussi, et la commande refusée revient à la caisse.
  const x2 = filleul(ctx, y); e = fonder(ctx, y, 'Atelier deux'); const E6 = `entreprise:${e}`;
  gerant(ctx, y, e, x2); accepter(ctx, x2, e); donner(ctx, E6, 40);
  const k6 = commander(ctx, { vendeur: h, signe: y, client: E6, prix: 20 });
  quitter(ctx, x2, e);
  ctx.v2(h.id, 'repondreCommande', { commande: k6.id, accepte: false });   // refusée : remboursée à la caisse
  memeEtat(ctx);
});

test('économie T1 : la marque partie, à l’unité : gardée quels que soient les séquestres, revenue marquée aux siens, baissée ailleurs ; la part d’arrivée tombe au départ', () => {
  const u = unite({ plafonds: { detention: 1000n, ensemble: 5000n, garantie: 10n } });
  for (const [id, inst] of [['a:moi', 'a'], ['b:moi', 'b'], ['a2:moi', 'a2'], ['a3:moi', 'a3'], ['c:moi', 'c'], ['z:moi', 'z']]) u.db.prepare("INSERT INTO citoyens (id, installation, parrain, le) VALUES (?, ?, 'gardien', 0)").run(id, inst);
  for (const i of ['a2', 'a3']) u.db.prepare("INSERT INTO lignees (installation, lignee) VALUES (?, 'a')").run(i);   // a2 et a3 : la famille de a
  const membre = (cit) => u.db.prepare("INSERT INTO associes VALUES (1, ?, 'gérant', 'membre')").run(cit);
  const partir = (inst) => u.essai(() => u.l.changerGerants(inst, 'entreprise:1', false, () => u.db.prepare('DELETE FROM associes WHERE citoyen = ?').run(`${inst}:moi`)));
  const arriver = (inst) => u.essai(() => u.l.changerGerants(inst, 'entreprise:1', true, () => membre(`${inst}:moi`)));
  const arrivees = () => Object.fromEntries(u.db.prepare("SELECT lignee, grains FROM arrivees WHERE titulaire = 'entreprise:1' ORDER BY lignee").all().map((x) => [x.lignee, versGrains(x.grains)]));
  membre('a:moi'); membre('b:moi');
  u.l.noter(null, 'entreprise:1', 50n, false);   // un don : la caisse compte pour A et pour B
  assert.deepEqual(u.marque('entreprise:1'), { a: 50n, b: 50n });
  // Les séquestres que paie la caisse ne retiennent plus personne (le troisième audit refusait le départ pendant une commande).
  for (const objet of ['commande:4', 'budget:amelioration:2:1', 'genre-nouveau:1', 'caution:parcelle:3']) u.db.prepare('INSERT INTO sequestres VALUES (?, ?, ?)').run(objet, 'entreprise:1', '5');
  partir('a');
  assert.deepEqual(u.marque('entreprise:1'), { a: 50n, b: 50n }, 'la marque de A reste sur la caisse : une marque partie');
  assert.equal(u.famille('a'), 50n, 'et reste comptée pour la famille A');
  // Un travail payé à un membre de A : il arrive marqué. Un travail payé hors de A : la marque partie baisse.
  u.l.noter('entreprise:1', 'a2:moi', 20n, true);
  assert.deepEqual([u.marque('a2:moi'), u.marque('entreprise:1'), u.famille('a')], [{ a: 20n }, { a: 30n, b: 30n }, 50n]);
  u.l.noter('entreprise:1', 'c:moi', 10n, true);
  assert.deepEqual([u.marque('c:moi'), u.marque('entreprise:1'), u.famille('a'), u.famille('b')], [{}, { a: 20n, b: 20n }, 40n, 20n]);
  // Un don de la caisse à un membre de A compte en entier pour A, moins ce que la marque partie rendait déjà.
  u.l.noter('entreprise:1', 'a3:moi', 5n, false);
  assert.deepEqual([u.marque('a3:moi'), u.marque('entreprise:1'), u.famille('a')], [{ a: 5n }, { a: 15n, b: 15n }, 40n]);
  // Z arrive sur la caisse : toute la caisse est sa marque, et c'est sa part d'arrivée. Z part sans rien emporter : il n'est plus chargé.
  arriver('z');
  assert.deepEqual([u.marque('entreprise:1'), arrivees(), u.famille('z')], [{ a: 15n, b: 15n, z: 15n }, { z: 15n }, 15n]);
  u.l.noter('entreprise:1', 'c:moi', 5n, true);   // la caisse paie : la part d'arrivée baisse avec la marque
  assert.deepEqual([u.marque('entreprise:1'), arrivees()], [{ a: 10n, b: 10n, z: 10n }, { z: 10n }]);
  partir('z');
  assert.deepEqual([u.marque('entreprise:1'), arrivees(), u.famille('z')], [{ a: 10n, b: 10n }, {}, 0n]);
  // A revient (a3) : sa marque partie est déjà comptée, seul le reste de la caisse s'ajoute ; repartie, elle garde ce qu'elle avait.
  arriver('a3');
  assert.deepEqual([u.marque('entreprise:1'), arrivees(), u.famille('a')], [{ a: 10n, b: 10n }, {}, 35n]);
  partir('a3');
  assert.deepEqual([u.marque('entreprise:1'), u.famille('a')], [{ a: 10n, b: 10n }, 35n]);
  // Les totaux suivent les lignes.
  const tot = (q) => u.db.prepare(q).all().reduce((n, r) => n + versGrains(r.grains), 0n);
  assert.equal(tot("SELECT grains FROM recus"), tot("SELECT grains FROM recus_lignees WHERE lignee NOT IN ('*', '+')"));
});

test('économie T2 : la marque des pièces parties au Trésor après un long silence revient avec elles', () => {
  const d = dossier();
  try {
    const ctx = pays(10, { genese: { reseauEssai: { silence: { silenceEpoques: 1, reclamationEpoques: 1, parts: 2, joursCertifiesMin: 0 } } }, fichier: join(d, 'pays.db') });
    const [a, b, ...autres] = ctx.gens, A = a.id.publique;
    for (let k = 0; k < 3; k += 1) avancer(ctx, 1);
    const c = filleul(ctx, a);
    donner(ctx, a.cit, 420);   // a tient 500 pièces reçues sans travailler : la famille A est pleine
    refuse(() => donner(ctx, c.cit, 1), 403, /famille de parrainage/);
    const famille = () => versGrains(lire(ctx, 'SELECT grains FROM recus_lignees WHERE lignee = ?', A)[0]?.grains ?? '0');
    const creance = () => lire(ctx, 'SELECT grains, marques FROM creances WHERE titulaire = ?', a.cit)[0];
    const mis = () => versGrains(lire(ctx, 'SELECT grains FROM sequestres WHERE objet = ?', `silence:${a.cit}`)[0]?.grains ?? '0');
    for (let k = 0; k < 8 && !(creance() && mis() > 0n); k += 1) avancer(ctx, 1, [b, ...autres, c]);
    assert.ok(creance() && mis() > 0n, 'une part est au Trésor, l’autre au séquestre');
    // La part partie au Trésor quitte la famille (ses pièces sont au Trésor) ; sa marque reste avec la créance.
    const du = versGrains(creance().grains);
    assert.deepEqual(JSON.parse(creance().marques), { [A]: String(du) });
    assert.equal(famille(), 500n * P - du);
    donner(ctx, c.cit, Number(du / P));   // la place libérée sert pendant le silence
    ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: 'Je reviens.' } });   // un signe de vie : le séquestre revient
    ctx.v2(a.id, 'reclamerRestitution', { titulaire: a.cit });
    // Rendue, la part retrouve sa marque, au-dessus du plafond s'il le faut (comme une succession) : la famille compte tout ce qu'elle a reçu.
    assert.equal(versGrains(lire(ctx, 'SELECT grains FROM recus WHERE titulaire = ? AND lignee = ?', a.cit, A)[0].grains), 500n * P);
    assert.equal(famille(), 500n * P + du);
    assert.equal(creance(), undefined);
    // Avant : la famille disait 500 ; après une dépense de 200 hors de la famille, elle recevait encore.
    payer(ctx, a, a.cit, b.cit, 200);
    refuse(() => donner(ctx, c.cit, 1), 403, /famille de parrainage/);
    memeEtat(ctx);
    ctx.relais.fermer();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('économie T2 : une restitution partielle rend la marque peu à peu ; une famille arrivée depuis prend la plus forte', () => {
  const u = unite({ teneurs: (t) => (t === 'caisse:moi' ? ['a', 'b'] : [t.split(':')[0]]), plafonds: { detention: 1000n, ensemble: 5000n, garantie: 10n } });
  u.l.noter(null, 'a:moi', 300n, false);
  // 200 de ses 300 pièces marquées partent au Trésor en deux parts : leur marque part avec elles, et reste avec la créance.
  let gardees = u.l.garderMarque('a:moi', 120n, null);
  u.l.noter('a:moi', 'tresor', 120n, true);
  gardees = u.l.garderMarque('a:moi', 80n, gardees);
  u.l.noter('a:moi', 'tresor', 80n, true);
  assert.deepEqual(JSON.parse(gardees), { a: '200' }); assert.equal(u.famille('a'), 100n);
  // Le Trésor rend 50, puis 150 : la marque revient au même pas, sans plafond.
  gardees = u.l.rendreMarque('a:moi', gardees, 50n); assert.deepEqual(JSON.parse(gardees), { a: '150' }); assert.equal(u.famille('a'), 150n);
  gardees = u.l.rendreMarque('a:moi', gardees, 150n); assert.deepEqual(JSON.parse(gardees), { a: '0' }); assert.equal(u.famille('a'), 300n);
  // Une créance d'avant (sans marque gardée) revient sans marque, comme avant.
  assert.equal(u.l.rendreMarque('a:moi', null, 10n), '{}'); assert.equal(u.famille('a'), 300n);
  // Une caisse tenue par A et par B : A reprend sa marque gardée ; B, arrivée depuis, prend la plus forte.
  u.l.noter('b:moi', 'caisse:moi', 40n, false);   // l'argent de B ne compte que pour A
  assert.deepEqual(u.marque('caisse:moi'), { a: 40n });
  const g2 = JSON.stringify({ a: '40', z: '0' });   // gardée quand la caisse était à A et à Z
  u.l.rendreMarque('caisse:moi', g2, 30n);
  assert.deepEqual(u.marque('caisse:moi'), { a: 70n, b: 30n });
});

test('blocages T1 : une famille au-dessus de son plafond (« solder ») ne ferme plus la porte à toutes les autres, et ne peut pas la rouvrir pour elles', () => {
  const ctx = pays(12), g = ctx.gens, [x, h, w] = g; avancer(ctx, 3);
  // x gagne 3 000 pièces par un vrai travail ; exclu, il solde tout vers h, d'une autre famille.
  const k = commander(ctx, { vendeur: x, signe: ctx.createur, prix: 3000 }); livrer(ctx, x, k); valider(ctx, ctx.createur, k);
  ctx.v2(ctx.G, 'exclure', { installation: x.id.publique, motif: 'fraude' });
  ctx.v2(x.id, 'solder', { vers: adresse(ctx, h, h.cit) });
  // Avant : refusés (« Toutes ensemble … 3 970 pièces … pour 2 000 au plus »).
  donner(ctx, w.cit, 10);
  const n = ctx.racine('Neuve'); donner(ctx, n.cit, 51);
  let p = plafonds(ctx);
  assert.ok(BigInt(p.ensembleBrut) > BigInt(p.ensemble), `la ligne brute déborde : ${p.ensembleBrut} pour ${p.ensemble}`);
  assert.ok(BigInt(p.ensembleTenu) < BigInt(p.ensemble), 'le compte que compare le contrôle (chaque famille pour son plafond au plus), non');
  // h, au-dessus de son plafond, redonne à des familles neuves : le compte plafonné monte d'autant, et s'arrête au plafond commun.
  let passes = 0;
  for (let i = 1; i <= 4; i += 1) {
    const r = ctx.racine(`Neuve${i}`);
    try { payer(ctx, h, h.cit, r.cit, 450); passes += 1; } catch (e) { assert.equal(e.statut, 403); assert.match(e.message, /Toutes ensemble/); break; }
    p = plafonds(ctx); assert.ok(BigInt(p.ensembleTenu) <= BigInt(p.ensemble), `${p.ensembleTenu} pour ${p.ensemble}`);
  }
  assert.ok(passes >= 1 && passes < 4, `${passes} dons de h passés`);
  // Près du plafond commun (à 10 pièces), un transfert entre deux familles sous leur plafond ne change pas le compte plafonné : il passe.
  // Avant : refusé (« Toutes ensemble »), la hausse ne retirait pas ce que perd la source ; sans la famille qui déborde, il passait.
  for (const a of g.slice(5)) { const pl = plafonds(ctx), reste = (BigInt(pl.ensemble) - BigInt(pl.ensembleTenu)) / P - 10n; if (reste <= 0n) break; donner(ctx, a.cit, Number(reste < 420n ? reste : 420n)); }
  p = plafonds(ctx); assert.ok(BigInt(p.ensemble) - BigInt(p.ensembleTenu) < 30n * P, `${p.ensembleTenu} pour ${p.ensemble}`);
  const [, , , y, z] = g;
  payer(ctx, y, y.cit, z.cit, 30);
  p = plafonds(ctx); assert.ok(BigInt(p.ensembleTenu) <= BigInt(p.ensemble), `${p.ensembleTenu} pour ${p.ensemble}`);
  memeEtat(ctx);
});

test('blocages T1 : ce que perd la famille source se compte comme ce que gagne celle qui reçoit, chacune pour son plafond au plus', () => {
  const p = { detention: 100n, ensemble: 150n, garantie: 10n }, u = unite({ plafonds: p });
  u.l.noter(null, 'x:moi', 400n, false);   // une famille au-dessus de son plafond (une succession, un « solder ») : la ligne brute déborde
  u.l.noter(null, 'y:moi', 20n, false); u.l.noter(null, 'z:moi', 20n, false);
  assert.deepEqual(u.l.ensemble(), { tenu: 140n, brut: 440n });   // le compte plafonné : 100 + 20 + 20, pour 150
  // y donne 15 à z : le total ne change pas. Avant : refusé (140 + 15 dépassent 150), la perte de y n'était pas retirée.
  u.essai(() => u.l.controler('y:moi', 'z:moi', 15n));
  // Une famille au-dessus de son plafond qui redonne n'y perd rien : au-delà de sa part garantie, une famille neuve est refusée.
  refuse(() => u.l.controler('x:moi', 'n:moi', 11n), 403, /Toutes ensemble/);
  u.essai(() => u.l.controler('x:moi', 'n:moi', 10n));
  // Une famille qui repasse sous son plafond en donnant n'y perd que ce qui l'y ramène : v (105) donne 20, le compte monte de 20 − 15 = 5.
  u.l.noter(null, 'v:moi', 105n, false);   // le compte plafonné : 240
  p.ensemble = 244n; refuse(() => u.l.controler('v:moi', 'n:moi', 20n), 403, /Toutes ensemble/);
  p.ensemble = 245n; u.essai(() => u.l.controler('v:moi', 'n:moi', 20n));
  // Quand le compte plafonné déborde déjà, même un transfert à total constant est refusé (second audit de D90).
  p.ensemble = 239n; refuse(() => u.l.controler('y:moi', 'z:moi', 15n), 403, /Toutes ensemble/);
});

test('blocages T2 et T3 : seules les familles du compte commun décident de la part garantie ; les refus disent « un cinquième » ou « ne descend jamais sous »', () => {
  const u = unite({ teneurs: (t) => (t === 'boutique:moi' ? ['p', 'b'] : [t.split(':')[0]]), plafonds: { detention: 500n, ensemble: 200n, garantie: 50n, ensembleAuMinimum: true } });
  u.db.prepare("INSERT INTO permis VALUES ('p')").run();
  u.l.noter(null, 'p:moi', 180n, false);   // une famille prouvée, au-dessus de la part garantie
  u.l.noter(null, 'z:moi', 200n, false);   // le compte commun est plein (200 pour 200)
  // b (sans permis, rien reçu) reste dans sa part garantie : un don à la boutique de p et de b passe (avant : refusé, « Toutes ensemble »).
  u.essai(() => u.l.controler(null, 'boutique:moi', 10n));
  u.l.controler(null, 'b:moi', 10n); u.l.controler(null, 'p:moi', 10n);
  // Au-delà de la part garantie de b : le compte commun refuse, et dit pourquoi (ici, le minimum : le plafond ne descend jamais sous 200 ;
  // avant : « pour 200 au plus (200 au moins, …) », qui se lisait mal).
  refuse(() => u.l.controler(null, 'boutique:moi', 51n), 403, /^Toutes ensemble, .*tiennent déjà 200 pièces .*pour 200 au plus \(ce plafond ne descend jamais sous 200, quelle que soit la taille du pays\)\. Pour payer un travail, passez une commande\.$/);
  refuse(() => u.l.controler(null, 'b:moi', 51n, 'achat'), 403, /^Acheteur : Toutes ensemble, .*\(ce plafond ne descend jamais sous 200, quelle que soit la taille du pays\)\.$/);
  const v = unite({ plafonds: { detention: 500n, ensemble: 200n, garantie: 50n, ensembleAuMinimum: false } });
  v.l.noter(null, 'z:moi', 200n, false);
  refuse(() => v.l.controler(null, 'b:moi', 51n), 403, /pour 200 au plus \(un cinquième de ce que tiennent les citoyens\)\. Pour payer un travail/);
  // Le plafond de la famille : un achat le dit en « Acheteur : », sans « passez une commande ».
  refuse(() => v.l.controler(null, 'z:moi', 301n, 'achat'), 403, /^Acheteur : votre famille de parrainage .*partage un seul plafond : 500 pièces reçues sans travailler, déjà 200\.$/);
  refuse(() => v.l.controler(null, 'z:moi', 301n), 403, /^Une famille de parrainage .*déjà 200\. Pour payer un travail, passez une commande\.$/);
});

test('blocages T3 : la reprise d’une caisse et l’achat de pièces disent leur vrai cas', () => {
  const ctx = pays(12), g = ctx.gens, [a, k, cl, s, q] = g; avancer(ctx, 3);
  // La boutique de a gagne 400 pièces par un vrai travail ; la famille de k a déjà reçu 380 pièces (k 80, son filleul 300).
  const e = fonder(ctx, a, 'Atelier A'), E = `entreprise:${e}`;
  donner(ctx, cl.cit, 340); const kk = commander(ctx, { vendeur: a, vend: E, signe: cl, prix: 400 }); livrer(ctx, a, kk); valider(ctx, cl, kk);
  const cousin = filleul(ctx, k); donner(ctx, cousin.cit, 300);
  gerant(ctx, a, e, k);
  refuse(() => accepter(ctx, k, e), 403, /^Devenir gérant, c’est recevoir la caisse : ses 400 pièces compteraient pour votre famille de parrainage \(déjà 380, plafond 500 pièces reçues sans travailler\)\. La caisse doit d’abord être allégée\.$/);
  // L'échange de pièces contre de l'argent réel : un achat refusé commence par « Acheteur : » et ne dit pas « passez une commande ».
  // Règles 13 (point 1 du cinquième audit) : l'échange ne s'allume qu'avec 3 médiateurs de 3 installations différentes.
  const meds = g.slice(9, 12).map((x) => ctx.v2(g[0].id, 'proposer', { citoyen: g[0].cit, type: 'nomination', titre: 'Médiation', donnees: { institution: 'Médiation', citoyen: x.cit } }, { contenus: { texte: 'Proposition nomination.' } }).proposition.id);
  for (const m of meds) for (const x of g) ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: m, choix: 'pour' });
  ctx.heure += 8 * JOUR;
  for (const m of meds) if (ctx.v2(g[0].id, 'clore', { proposition: m }).etat === 'attente_gardien') ctx.v2(ctx.G, 'ratifier', { proposition: m, accepte: true });
  const pr = ctx.v2(g[0].id, 'proposer', { citoyen: g[0].cit, type: 'echange', titre: 'echange', donnees: { action: 'activer' } }, { contenus: { texte: 'Proposition echange.' } }).proposition.id;
  for (const x of g) ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: pr, choix: 'pour' });
  ctx.heure += 8 * JOUR; ctx.v2(g[0].id, 'clore', { proposition: pr });
  ctx.heure += 31 * JOUR; ctx.relais.menage(); avancer(ctx, 0);
  donner(ctx, cousin.cit, 120);   // la famille de k est pleine
  const dv = ctx.v2(s.id, 'devisAnnonce', { vendeur: s.cit, grains: String(5n * P) });
  const an = ctx.v2(s.id, 'publierAnnonce', { vendeur: s.cit, grains: dv.grains, frais: dv.frais, sequence: dv.sequence, montant: '5', monnaie: 'CHF', moyens: ['especes'] }).annonce;
  refuse(() => ctx.v2(k.id, 'prendreAnnonce', { annonce: an.id, acheteur: k.cit, moyen: 'especes' }), 403, /^Acheteur : votre famille de parrainage .*déjà 500\.$/);
  // Le compte commun plein : une famille de 80 pièces n'achète pas au-delà de sa part garantie.
  for (const x of g.slice(5)) { const pl = plafonds(ctx), reste = (BigInt(pl.ensemble) - BigInt(pl.ensembleTenu)) / P; if (reste <= 0n) break; donner(ctx, x.cit, Number(reste < 420n ? reste : 420n)); }
  refuse(() => ctx.v2(q.id, 'prendreAnnonce', { annonce: an.id, acheteur: q.cit, moyen: 'especes' }), 403, /^Acheteur : Toutes ensemble, .*ne descend jamais sous .*, quelle que soit la taille du pays\)\.$/);
  memeEtat(ctx);
});

test('déterminisme T1 : un transfert faux est refusé par ses contrôles bon marché, avant celui des familles', () => {
  const ctx = pays(10), [a] = ctx.gens; avancer(ctx, 3); const c = filleul(ctx, a);
  donner(ctx, a.cit, 420);   // la famille de a est pleine : un don de plus à son filleul serait refusé par le contrôle des familles
  const adr = adresse(ctx, ctx.createur, c.cit), d = ctx.v2(ctx.G, 'devis', { de: ctx.HG, vers: adr, grains: String(5n * P) });
  refuse(() => ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers: adr, grains: d.grains, frais: '0', sequence: d.sequence }), 409, /part commune/);
  refuse(() => ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence + 5 }), 409, /séquence/);
  refuse(() => ctx.v2(ctx.G, 'transferer', { de: ctx.HG, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence }), 403, /famille de parrainage/);
});

test('déterminisme T1 : les achats en cours de toutes les familles se lisent en une seule requête groupée', () => {
  const familles = Array.from({ length: 30 }, (_, i) => `f${String(i).padStart(2, '0')}`);
  const u = unite({ teneurs: (t) => (t === 'coop:moi' ? familles : [t.split(':')[0]]), plafonds: { detention: 100n, ensemble: 100_000n, garantie: 100n } });
  for (const [i, f] of familles.entries()) u.db.prepare("INSERT INTO echanges VALUES (?, ?, 'prise')").run(f, String(i % 7));
  u.requetes.length = 0;
  u.l.controler(null, 'coop:moi', 5n);
  assert.equal(u.requetes.filter((q) => /FROM echanges/.test(q)).length, 1, 'une seule lecture des échanges en cours, pas une par famille');
  // f06 a déjà 6 pièces en cours d'achat : 95 de plus dépassent son plafond de 100.
  refuse(() => u.l.controler(null, 'coop:moi', 95n), 403, /famille de parrainage.*déjà 6\./);
});

test('regard neuf : le compte plafonné se lit sans relire les familles (dix mille), et donne la somme de l’ancienne requête', () => {
  const p = { detention: 100n, ensemble: 10_000_000n, garantie: 10n }, u = unite({ plafonds: p });
  let x = 11; const h = (n) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 4294967296) * n); };
  // Dix mille familles d'une identité, une marque chacune ; quelques-unes au-dessus du plafond (une succession : rien ne les arrête).
  u.db.exec('BEGIN');
  for (let k = 0; k < 10_000; k += 1) u.l.noter(null, `f${k}:moi`, BigInt(1 + h(90)), false);
  for (const k of [7, 77, 777, 7777]) u.l.noter(null, `f${k}:moi`, BigInt(150 + h(300)), false);
  // Des achats en cours (et d'autres finis), dont ceux de familles sans marque ; un permis ; une famille gelée.
  for (let k = 0; k < 40; k += 1) u.db.prepare('INSERT INTO echanges (inst_acheteur, grains, etat) VALUES (?, ?, ?)').run(k % 9 ? `f${h(10_000)}` : `neuf${k}`, String(1 + h(120)), ['prise', 'payee', 'garde', 'litige', 'terminee', 'rendue'][h(6)]);
  u.db.prepare("INSERT INTO echanges (inst_acheteur, grains, etat) VALUES ('f77', '50', 'garde')").run();
  u.l.prouver('f7', () => u.db.prepare("INSERT INTO permis VALUES ('f7')").run());
  u.db.prepare("INSERT INTO installations (cle, exclue) VALUES ('f777', 1)").run(); u.l.suivre('f777');
  u.db.exec('COMMIT');
  // L'ancienne requête, refaite ici : chaque famille sans permis (hors gel) pour son plafond au plus, achats en cours compris.
  const q = (r, ...y) => u.db.prepare(r).all(...y), prouvees = new Set(q('SELECT installation FROM permis').map((r) => r.installation)), n = new Map();
  for (const r of q("SELECT lignee, grains FROM recus_lignees WHERE lignee NOT IN ('*', '+') AND lignee NOT LIKE 'gel:%'")) n.set(r.lignee, versGrains(r.grains));
  let e = 0n;
  for (const r of q("SELECT inst_acheteur AS f, grains FROM echanges WHERE etat IN ('prise', 'payee', 'garde', 'litige')")) if (!prouvees.has(r.f)) { n.set(r.f, (n.get(r.f) ?? 0n) + versGrains(r.grains)); e += versGrains(r.grains); }
  const ancien = [...n].reduce((a, [f, y]) => (prouvees.has(f) ? a : a + (y > p.detention ? p.detention : y)), 0n);
  const brut = u.famille('*') + e;
  assert.ok(ancien < brut, 'le compte plafonné sert ici (une famille déborde)');
  // La ligne « + » : la somme des familles du compte commun (sans le permis ni la famille gelée).
  assert.equal(u.famille('+'), [...q("SELECT lignee, grains FROM recus_lignees WHERE lignee NOT IN ('*', '+') AND lignee NOT LIKE 'gel:%'")].filter((r) => !prouvees.has(r.lignee)).reduce((a, r) => a + versGrains(r.grains), 0n));
  u.requetes.length = 0;
  assert.equal(u.l.ensemble(p).tenu, ancien);
  // Aucune requête ne parcourt les familles : la seule qui lit leurs lignes passe par l'index des montants.
  const plans = u.requetes.map((r) => u.db.prepare(`EXPLAIN QUERY PLAN ${r}`).all().map((y) => y.detail).join(' | '));
  assert.ok(plans.some((y) => /recus_lignees USING INDEX recus_lignees_montant/.test(y)), plans.join('\n'));
  assert.ok(!plans.some((y) => /SCAN recus_lignees/.test(y)), plans.join('\n'));
  // Un don au-dessus de la part garantie, quand la ligne « * » déborde : contrôlé avec la même somme, sans relire les familles non plus.
  u.requetes.length = 0;
  u.essai(() => u.l.controler(null, 'f5:moi', 5n));
  assert.ok(!u.requetes.map((r) => u.db.prepare(`EXPLAIN QUERY PLAN ${r}`).all().map((y) => y.detail).join(' | ')).some((y) => /SCAN recus_lignees/.test(y)));
});

test('déterminisme T2 : une base née en règles 13 avant les familles de parrainage ne démarre pas ; une base neuve, un miroir et une base rouverte, si', () => {
  const d = dossier();
  try {
    const fichier = join(d, 'pays.db'), ctx = pays(8, { fichier }), [a] = ctx.gens;
    avancer(ctx, 1); filleul(ctx, a);
    const empreinte = ctx.relais.empreinteEtat();
    ctx.relais.fermer();
    // Rouverte telle quelle : elle démarre et retrouve son état.
    let r = creerRelais({ ...ctx.options, fichier }); assert.equal(r.empreinteEtat(), empreinte); r.fermer();
    // Un miroir neuf démarre aussi.
    creerRelais({ miroir: true }).fermer?.();
    const base = (q) => { const b = new DatabaseSync(fichier); try { b.exec(q); } finally { b.close(); } };
    const colonnes = () => lire({ fichier }, "SELECT name FROM pragma_table_info('creances') ORDER BY cid").map((x) => x.name);
    // Née avant le compte par famille des sorties du Trésor et des créances, mais sans aucune sortie ni créance : rien ne diverge, elle
    // démarre, et reçoit la table et la colonne.
    base('DROP TABLE sorties_lignees; ALTER TABLE creances DROP COLUMN marques');
    r = creerRelais({ ...ctx.options, fichier }); assert.equal(r.empreinteEtat(), empreinte); r.fermer();
    assert.deepEqual(colonnes(), ['titulaire', 'grains', 'le', 'marques']);
    assert.equal(lire({ fichier }, "SELECT name FROM sqlite_master WHERE name = 'sorties_lignees'").length, 1);
    // Avec une créance, ou une restitution, d'avant la colonne : un miroir neuf garderait leur marque, elle non. Refusée.
    const avant = /a commencé avant que les sorties du Trésor et les créances d’un long silence se comptent par famille de parrainage.*Refondez-le/;
    base("ALTER TABLE creances DROP COLUMN marques; INSERT INTO creances (titulaire, grains, le) VALUES ('x:moi', '1', 0)");
    refuse(() => { r = creerRelais({ ...ctx.options, fichier }); }, 409, avant);
    base("DELETE FROM creances; INSERT INTO restitutions (epoque, grains) VALUES (1, '1')");
    refuse(() => { r = creerRelais({ ...ctx.options, fichier }); }, 409, avant);
    base('DELETE FROM restitutions');
    r = creerRelais({ ...ctx.options, fichier }); assert.equal(r.empreinteEtat(), empreinte); r.fermer();
    // Sans les tables des familles (une base née avant D90) : refusée, avec ce qu'il faut faire.
    base('DROP TABLE lignees; DROP TABLE recus; DROP TABLE recus_lignees');
    refuse(() => { r = creerRelais({ ...ctx.options, fichier }); }, 409, /né en règles 13 avant les familles de parrainage.*Refondez-le/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('déterminisme T2 (suite) : une base en règles 13 dont le Trésor a déjà versé, née avant que ces versements se comptent par famille, ne démarre pas', () => {
  const d = dossier();
  try {
    const fichier = join(d, 'pays.db'), ctx = pays(8, { fichier }), [a] = ctx.gens;
    const periode = () => { ctx.heure += 30 * JOUR; for (const x of ctx.gens) ctx.v2(x.id, 'modifierProfil', { citoyen: x.cit }, { contenus: { bio: `${x.nom} ${ctx.heure}` } }); ctx.relais.menage(); };
    periode(); periode();
    ctx.v2(ctx.G, 'depenserTresor', { vers: a.cit, montant: String(P), motif: 'Merci' });
    const empreinte = ctx.relais.empreinteEtat();
    ctx.relais.fermer();
    let r = creerRelais({ ...ctx.options, fichier }); assert.equal(r.empreinteEtat(), empreinte); r.fermer();
    // Sans sorties_lignees (une base née avant ce compte) : un miroir neuf compterait le versement, elle non. Avant : elle démarrait.
    const b = new DatabaseSync(fichier); b.exec('DROP TABLE sorties_lignees'); b.close();
    refuse(() => { r = creerRelais({ ...ctx.options, fichier }); }, 409, /a commencé avant que les sorties du Trésor.*Refondez-le/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('déterminisme T4, T3 et T5 : au passage 12 → 13, la racine se trouve en remontant les parrains ; le compte de naitre passe par l’index', () => {
  const u = unite();
  const cit = (inst, parrain, le) => u.db.prepare('INSERT INTO citoyens (id, installation, parrain, le) VALUES (?, ?, ?, ?)').run(`${inst}:moi`, inst, parrain, le);
  // R parraine X, puis X parraine Y à la même milliseconde ; l'identifiant de Y passe avant celui de X (« d » avant « x »).
  cit('r', 'gardien', 1); cit('x', 'r:moi', 5); cit('d', 'x:moi', 5);
  // Une chaîne plus longue, dans le désordre ; un permis l'arrête.
  cit('m3', 'm2:moi', 9); cit('m2', 'm1:moi', 9); cit('m1', 'x:moi', 9); cit('p', 'm1:moi', 9); cit('pf', 'p:moi', 9);
  u.db.prepare("INSERT INTO permis VALUES ('p')").run();
  // Deux citoyennetés qui se parrainent l'une l'autre (des heures égales) : une boucle, dont la racine est la plus petite clé.
  cit('k2', 'k1:moi', 7); cit('k1', 'k2:moi', 7); cit('k3', 'k2:moi', 8);
  u.l.reprendreTous();
  for (const i of ['x', 'd', 'm1', 'm2', 'm3']) assert.equal(u.l.ligneeDe(i), 'r', i);   // avant : d dans la famille « x », m3 dans « m2 »…
  assert.equal(u.l.ligneeDe('p'), 'p'); assert.equal(u.l.ligneeDe('pf'), 'p');
  for (const i of ['k1', 'k2', 'k3']) assert.equal(u.l.ligneeDe(i), 'k1', i);
  // Le miroir qui lit les lignes dans l'autre ordre retrouve les mêmes familles.
  const w = unite();
  for (const row of u.db.prepare('SELECT * FROM citoyens ORDER BY id DESC').all()) w.db.prepare('INSERT INTO citoyens VALUES (?, ?, ?, ?)').run(row.id, row.installation, row.parrain, row.le);
  w.db.prepare("INSERT INTO permis VALUES ('p')").run();
  w.l.reprendreTous();
  assert.deepEqual(w.db.prepare('SELECT * FROM lignees ORDER BY installation').all(), u.db.prepare('SELECT * FROM lignees ORDER BY installation').all());
  // naitre : le nombre de citoyens d'une installation se lit par l'index citoyens_meme_cle, sans lire toute la table.
  cit('n', 'r:moi', 20); u.requetes.length = 0; u.l.naitre('n', 'r');
  assert.equal(u.l.ligneeDe('n'), 'r');
  const q = u.requetes.find((x) => /FROM citoyens/.test(x));
  const plan = u.db.prepare(`EXPLAIN QUERY PLAN ${q}`).all('n').map((x) => x.detail).join(' | ');
  assert.match(plan, /citoyens_meme_cle/); assert.doesNotMatch(plan, /SCAN citoyens/);
  u.db.prepare("INSERT INTO citoyens VALUES ('n:autre', 'n', 'x:moi', 21)").run(); u.l.naitre('n', 'x');
  assert.equal(u.l.ligneeDe('n'), 'r', 'la seconde citoyenneté d’une installation ne change pas sa famille');
});

test('M9 : la part maximale d’une sortie du Trésor se compte par famille de parrainage, chaque versement une seule fois', () => {
  const ctx = pays(10), [a, b] = ctx.gens, c1 = filleul(ctx, a), c2 = filleul(ctx, a);
  // Une nouvelle époque, chacun actif avant le ménage : le plafond de l'époque compte tout le monde (50 pièces par installation active).
  const periode = () => { ctx.heure += 30 * JOUR; for (const x of [...ctx.gens, c1, c2]) ctx.v2(x.id, 'modifierProfil', { citoyen: x.cit }, { contenus: { bio: `${x.nom} ${ctx.heure}` } }); ctx.relais.menage(); };
  periode(); periode();
  const ep = ctx.v2(a.id, 'piece').piece.epoque, max = BigInt(ep.plafond) / 100n;   // la première année : 1 % du plafond de l'époque
  assert.ok(max >= 4n * P, `part maximale : ${max}`);
  const verser = (vers, grains) => ctx.v2(ctx.G, 'depenserTresor', { vers, montant: String(grains), motif: 'Merci' });
  const part = (max * 6n) / 10n;
  verser(a.cit, part);
  // c1 est de la famille de a : 60 % + 60 % dépassent la part de la famille (avant : comptée par installation, acceptée).
  refuse(() => verser(c1.cit, part), 409, /Part maximale atteinte pour une famille de parrainage.*pour toute la famille/);
  verser(b.cit, part);   // une autre famille garde sa part
  verser(c1.cit, max - part);   // ce qui reste de la part de la famille
  // L'époque suivante : une entreprise de deux gérants de la même famille ne compte qu'une fois pour elle.
  periode(); ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });   // un mandat dure 90 jours
  const ep2 = ctx.v2(a.id, 'piece').piece.epoque, max2 = BigInt(ep2.plafond) / 100n, part2 = (max2 * 6n) / 10n;
  assert.ok(ep2.numero > ep.numero);
  const e = fonder(ctx, c1, 'Atelier'), E = `entreprise:${e}`; gerant(ctx, c1, e, c2); accepter(ctx, c2, e);
  verser(E, part2);
  verser(a.cit, max2 - part2);   // en additionnant les lignes de sorties_tresor (une par gérant), la famille compterait le versement deux fois
  refuse(() => verser(c2.cit, 1n), 409, /Part maximale atteinte pour une famille de parrainage/);
  memeEtat(ctx);
});

test('M9 : le compte par installation reste ; une installation qui change de famille pendant l’époque (un permis) ne reçoit pas une seconde part', { skip: !openssl && 'openssl absent' }, () => {
  const d = dossier();
  try {
    const uto = utopie(d);
    const ctx = pays(10, { debut: Date.now() + 60_000, fichier: join(d, 'pays.db'), permis: { autorites: [uto.csca], secret: 'secret-d-essai', obligatoire: false }, genese: { permisOuvert: true } });
    const [a] = ctx.gens, c1 = filleul(ctx, a);
    const periode = () => { ctx.heure += 30 * JOUR; for (const x of [...ctx.gens, c1]) ctx.v2(x.id, 'modifierProfil', { citoyen: x.cit }, { contenus: { bio: `${x.nom} ${ctx.heure}` } }); ctx.relais.menage(); };
    periode(); periode();
    const ep = ctx.v2(a.id, 'piece').piece.epoque, max = BigInt(ep.plafond) / 100n;   // la première année : 1 % du plafond de l'époque
    const verser = (vers, grains) => ctx.v2(ctx.G, 'depenserTresor', { vers, montant: String(grains), motif: 'Merci' });
    verser(c1.cit, max);   // toute la part de la famille de a
    refuse(() => verser(c1.cit, 1n), 409, /Part maximale atteinte pour une famille de parrainage/);
    // c1 obtient un permis : il ouvre sa propre famille, qui n'a encore rien reçu du Trésor.
    const famille = () => lire(ctx, 'SELECT lignee FROM lignees WHERE installation = ?', c1.id.publique).map((x) => x.lignee);
    assert.deepEqual(famille(), [a.id.publique]);
    ctx.v2(c1.id, 'demanderPermis', { methode: 'passeport', ...uto.puce('X12345678') });
    assert.deepEqual(famille(), []);
    assert.equal(ctx.v2(a.id, 'piece').piece.epoque.numero, ep.numero, 'la même époque');
    // Avant : le compte par installation était retiré en règles 13, et une seconde part entière passait.
    refuse(() => verser(c1.cit, max), 409, /Part maximale atteinte pour ce bénéficiaire/);
    memeEtat(ctx);
    ctx.relais.fermer();
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// Les derniers restes (D99) : un réseau d'essai né en règles 12 passe aux règles 13 par un vote, pendant l'époque où le Trésor a déjà versé
// une part entière à Ada. Cette part compte encore après le passage : pour son installation (le compte par installation, gardé), et pour sa
// famille de parrainage (au passage, les versements de l'époque sont repris par famille : src/monnaie.js, reprendreSorties). Avant, son
// filleul recevait encore une part entière pendant cette même époque.
test('D99 : une part du Trésor versée en règles 12 compte encore après le passage aux règles 13, dans la même époque, pour l’installation et pour la famille', () => {
  const ctx = pays(10, { genese: { regles: 12 } }), [a, b] = ctx.gens, c1 = filleul(ctx, a), tous = [...ctx.gens, c1];
  assert.equal(ctx.relais.regles(), 12);
  const actifs = () => { for (const x of tous) ctx.v2(x.id, 'modifierProfil', { citoyen: x.cit }, { contenus: { bio: `${x.nom} ${ctx.heure}` } }); };
  const periode = () => { ctx.heure += 30 * JOUR; actifs(); ctx.relais.menage(); };
  periode(); periode(); periode();   // 90 jours de citoyenneté, pour voter les règles
  // Le début d'une époque, chacun actif : le paiement, puis le passage, se font dans cette même époque (30 jours).
  const ep0 = ctx.v2(a.id, 'piece').piece.epoque;
  ctx.heure = ep0.debut + 30 * JOUR + 3_600_000; actifs(); ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });   // un mandat dure 90 jours
  const ep = ctx.v2(a.id, 'piece').piece.epoque, max = BigInt(ep.plafond) / 100n;   // la première année : 1 % du plafond de l'époque
  assert.equal(ep.numero, ep0.numero + 1);
  assert.ok(max >= P, `part maximale : ${max}`);
  const verser = (vers, grains) => ctx.v2(ctx.G, 'depenserTresor', { vers, montant: String(grains), motif: 'Merci' });
  verser(a.cit, max);   // toute la part de la famille d'Ada, en règles 12
  // Le passage aux règles 13 : proposer, voter (7 jours), la garde, puis 7 jours.
  const p = ctx.v2(b.id, 'proposer', { citoyen: b.cit, type: 'regles', titre: 'Les règles 13', donnees: { version: 13, empreinteCode: 'restes-v13-essai-0001' } }, { contenus: { texte: 'Le passage.' } }).proposition;
  for (const x of tous) ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: p.id, choix: 'pour' });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  ctx.v2(ctx.G, 'ratifier', { proposition: p.id, accepte: true });
  ctx.heure += 7 * JOUR + 3_600_000; ctx.relais.menage();
  assert.equal(ctx.relais.regles(), 13);
  assert.equal(ctx.v2(a.id, 'piece').piece.epoque.numero, ep.numero, 'la même époque');
  // Ada ne reçoit pas une seconde part ; son filleul non plus (la part de la famille est prise) ; une autre famille, si.
  refuse(() => verser(a.cit, 1n), 409, /Part maximale atteinte pour une famille de parrainage/);
  refuse(() => verser(c1.cit, 1n), 409, /Part maximale atteinte pour une famille de parrainage.*déjà/);
  verser(b.cit, max);
  memeEtat(ctx);
});

// Regard neuf sur ces restes : au passage, les versements de l'époque se reprennent un par un. Deux versements identiques à Ada (même
// montant, même motif), inscrits par deux actes à la même milliseconde, ne se fondent plus en un seul : sa famille a reçu sa part entière,
// son filleul ne reçoit plus rien. Une entreprise tenue par deux gérants de la même famille (b et son filleul) : deux lignes, un seul
// versement, compté une fois pour la famille.
test('regard neuf sur ces restes : au passage 12 → 13, chaque versement compte une fois par famille, même deux versements identiques à la même milliseconde', () => {
  const ctx = pays(10, { genese: { regles: 12 } }), [a, b] = ctx.gens, c1 = filleul(ctx, a), c2 = filleul(ctx, b), tous = [...ctx.gens, c1, c2];
  const actifs = () => { for (const x of tous) ctx.v2(x.id, 'modifierProfil', { citoyen: x.cit }, { contenus: { bio: `${x.nom} ${ctx.heure}` } }); };
  for (let k = 0; k < 3; k += 1) { ctx.heure += 30 * JOUR; actifs(); ctx.relais.menage(); }
  const ep0 = ctx.v2(a.id, 'piece').piece.epoque;
  ctx.heure = ep0.debut + 30 * JOUR + 3_600_000; actifs(); ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  const ep = ctx.v2(a.id, 'piece').piece.epoque, max = BigInt(ep.plafond) / 100n, moitie = max / 2n;
  const e = fonder(ctx, b, 'La caisse de b');
  gerant(ctx, b, e, c2); accepter(ctx, c2, e);
  const verser = (vers, grains) => ctx.v2(ctx.G, 'depenserTresor', { vers, montant: String(grains), motif: 'Merci' });
  const memeHeure = () => ctx.relais.traiter(N.envelopperV2(ctx.G, ctx.reseau, 'depenserTresor', { vers: a.cit, montant: String(moitie), motif: 'Merci' }, { maintenant: ctx.heure }), {});
  ctx.heure += 5000;
  memeHeure(); memeHeure();
  verser(`entreprise:${e}`, moitie);
  const lignes = ctx.v2(a.id, 'piece').piece.beneficiaires;
  assert.equal(lignes.filter((x) => x.vers === a.cit).length, 2);
  assert.equal(new Set(lignes.filter((x) => x.vers === a.cit).map((x) => JSON.stringify([x.grains, x.nature, x.ref, x.le]))).size, 1, 'deux lignes identiques');
  assert.equal(lignes.filter((x) => x.vers === `entreprise:${e}`).length, 2, 'une ligne par gérant');
  const p = ctx.v2(b.id, 'proposer', { citoyen: b.cit, type: 'regles', titre: 'Les règles 13', donnees: { version: 13, empreinteCode: 'restes-v13-essai-0003' } }, { contenus: { texte: 'Le passage.' } }).proposition;
  for (const x of tous) ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: p.id, choix: 'pour' });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  ctx.v2(ctx.G, 'ratifier', { proposition: p.id, accepte: true });
  ctx.heure += 7 * JOUR + 3_600_000; ctx.relais.menage();
  assert.equal(ctx.relais.regles(), 13);
  assert.equal(ctx.v2(a.id, 'piece').piece.epoque.numero, ep.numero, 'la même époque');
  // La famille d'Ada a reçu deux moitiés : son filleul ne reçoit plus rien.
  refuse(() => verser(c1.cit, 1n), 409, /Part maximale atteinte pour une famille de parrainage/);
  // Celle de b, une seule moitié : il lui reste l'autre, et rien de plus.
  verser(b.cit, max - moitie);
  refuse(() => verser(c2.cit, 1n), 409, /Part maximale atteinte pour une famille de parrainage/);
  memeEtat(ctx);
});

// Regard neuf sur ces restes : le Worker de lecture gardait l'histoire des règles de son démarrage (src/relais.js, cacheRegles : seul un
// relais qui écrit la vidait). Un réseau d'essai passé des règles 12 aux règles 13 pendant que le serveur tournait : la lecture de la pièce
// et les données publiques qu'il calculait restaient en règles 12, jusqu'au redémarrage. Il relit maintenant l'état à chaque travail.
// (Le relais vit à une heure d'essai, le Worker à l'heure vraie : on compare ce qui ne dépend que des règles.)
test('regard neuf sur ces restes : le Worker de lecture lit les règles en vigueur, même quand elles changent pendant que le serveur tourne', async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit13-lignees-worker-')), fichier = join(d, 'relais.db');
  const ctx = pays(10, { genese: { regles: 12 }, fichier }), [, b] = ctx.gens, tous = ctx.gens;
  const l = creerLecteur({ relais: ctx.relais, fichier, cachePublicMs: 0 });
  try {
    const avant = (await l.piece()).piece.piece;   // le Worker démarre ici, en règles 12
    assert.ok(avant && !('concentration' in avant), 'en règles 12, pas de plafonds de famille');
    const actifs = () => { for (const x of tous) ctx.v2(x.id, 'modifierProfil', { citoyen: x.cit }, { contenus: { bio: `${x.nom} ${ctx.heure}` } }); };
    for (let k = 0; k < 3; k += 1) { ctx.heure += 30 * JOUR; actifs(); ctx.relais.menage(); }
    const p = ctx.v2(b.id, 'proposer', { citoyen: b.cit, type: 'regles', titre: 'Les règles 13', donnees: { version: 13, empreinteCode: 'restes-v13-essai-0002' } }, { contenus: { texte: 'Le passage.' } }).proposition;
    for (const x of tous) ctx.v2(x.id, 'voter', { citoyen: x.cit, proposition: p.id, choix: 'pour' });
    ctx.heure += 8 * JOUR; ctx.relais.menage();
    ctx.v2(ctx.G, 'ratifier', { proposition: p.id, accepte: true });
    ctx.heure += 7 * JOUR + 3_600_000; ctx.relais.menage();
    assert.equal(ctx.relais.regles(), 13);
    const enPlace = ctx.relais.piece().piece, parWorker = (await l.piece()).piece.piece;
    assert.deepEqual(Object.keys(parWorker).sort(), Object.keys(enPlace).sort(), 'les champs des règles 13 : la plus grande famille, les plafonds');
    assert.ok(parWorker.concentration?.plusGrandeFamille && parWorker.plafonds);
    assert.deepEqual(parWorker.concentration, JSON.parse(JSON.stringify(enPlace.concentration)));
    // Les données publiques aussi (le même Worker) : la version des règles qu'elles disent.
    assert.equal(JSON.parse((await l.publique()).donnees).etat.versionRegles, 13);
  } finally { await l.fermer(); ctx.relais.fermer(); rmSync(d, { recursive: true, force: true }); }
});

// Regard neuf sur ces restes : le Worker lit la pièce et sa version dans une seule transaction de lecture (src/worker-lecture.js). Pour le
// voir, l'essai le lance dans une enveloppe qui l'arrête juste après sa lecture de la version des rubriques ; le fil principal écrit alors
// un paiement, puis le laisse finir. La pièce qu'il rend doit être celle de sa version, d'avant le paiement. Sans la transaction, elle
// serait celle d'après : une version plus ancienne que la pièce, gardée par le lecteur pour cette version.
const ENVELOPPE_WORKER = `import { workerData } from 'node:worker_threads';
import { StatementSync } from 'node:sqlite';
const signal = new Int32Array(workerData.signal), tous = StatementSync.prototype.all;
StatementSync.prototype.all = function (...a) {
  const r = tous.apply(this, a);
  if (Atomics.load(signal, 1) === 1 && /FROM versions_rubriques/.test(this.sourceSQL)) {
    Atomics.store(signal, 1, 0); Atomics.store(signal, 0, 1); Atomics.notify(signal, 0);
    Atomics.wait(signal, 0, 1);
  }
  return r;
};
await import(workerData.module);
`;
test('regard neuf sur ces restes : le Worker lit la pièce et sa version dans une même transaction, même si le fil principal écrit entre deux de ses lectures', async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit13-lignees-transaction-')), fichier = join(d, 'relais.db'), enveloppe = join(d, 'enveloppe.mjs');
  const ctx = pays(3, { fichier }), [a, b] = ctx.gens;
  writeFileSync(enveloppe, ENVELOPPE_WORKER);
  const signal = new Int32Array(new SharedArrayBuffer(8));
  const w = new Worker(pathToFileURL(enveloppe), { workerData: { fichier, signal: signal.buffer, module: new URL('../src/worker-lecture.js', import.meta.url).href } });
  try {
    const avant = ctx.relais.piece().piece.concentration, version = ctx.relais.versionsRubriques().tout;
    const reponse = new Promise((ok, ko) => { w.once('message', ok); w.once('error', ko); });
    Atomics.store(signal, 1, 1);   // armée : l'enveloppe arrêtera le Worker après sa lecture de la version
    w.postMessage({ id: 1, genre: 'piece' });
    await Atomics.waitAsync(signal, 0, 0).value;
    assert.equal(Atomics.load(signal, 0), 1, 'le Worker a lu la version, et attend');
    payer(ctx, a, a.cit, b.cit, 50);   // le fil principal écrit pendant ce temps
    assert.notDeepEqual(ctx.relais.piece().piece.concentration, avant, 'ce paiement change la plus grande famille');
    Atomics.store(signal, 0, 2); Atomics.notify(signal, 0);
    const m = await reponse;
    assert.equal(m.ok, true, m.erreur);
    assert.equal(m.resultat.version, version);
    assert.deepEqual(m.resultat.piece.piece.concentration, JSON.parse(JSON.stringify(avant)), 'la pièce de la même lecture que sa version : d’avant le paiement');
  } finally { await w.terminate(); ctx.relais.fermer(); rmSync(d, { recursive: true, force: true }); }
});

test('les textes nouveaux se lisent en anglais, fragments compris', () => {
  const T = [
    ['Toutes ensemble, les identités sans permis d’entrée tiennent déjà 1 900 pièces reçues sans travailler, pour 2 000 au plus (ce plafond ne descend jamais sous 2 000, quelle que soit la taille du pays). Pour payer un travail, passez une commande.',
      'All together, identities without an entry permit already hold 1 900 coins received without working, out of 2 000 at most (this cap never goes below 2 000, whatever the size of the country). To pay for work, place an order.'],
    ['Acheteur : Toutes ensemble, les identités sans permis d’entrée tiennent déjà 4 100 pièces reçues sans travailler, pour 4 000 au plus (un cinquième de ce que tiennent les citoyens).',
      'Buyer: all together, identities without an entry permit already hold 4 100 coins received without working, out of 4 000 at most (a fifth of what citizens hold).'],
    ['Devenir gérant, c’est recevoir la caisse : ses 400 pièces compteraient. Toutes ensemble, les identités sans permis d’entrée tiennent déjà 2 000 pièces reçues sans travailler, pour 2 000 au plus (ce plafond ne descend jamais sous 2 000, quelle que soit la taille du pays). La caisse doit d’abord être allégée.',
      'Becoming a manager means receiving the company’s funds: its 400 coins would count. All together, identities without an entry permit already hold 2 000 coins received without working, out of 2 000 at most (this cap never goes below 2 000, whatever the size of the country). The funds must first be reduced.'],
    ['Devenir gérant, c’est recevoir la caisse : ses 400 pièces compteraient pour votre famille de parrainage (déjà 380, plafond 500 pièces reçues sans travailler). La caisse doit d’abord être allégée.',
      'Becoming a manager means receiving the company’s funds: its 400 coins would count for your sponsorship family (already 380, cap 500 coins received without working). The funds must first be reduced.'],
    ['Acheteur : votre famille de parrainage (un parrain, ses filleuls et les leurs) partage un seul plafond : 500 pièces reçues sans travailler, déjà 500.',
      'Buyer: your sponsorship family (a sponsor, those they sponsor and those these sponsor) shares a single cap: 500 coins received without working, already 500.'],
    ['Part maximale atteinte pour une famille de parrainage (un parrain, ses filleuls et les leurs) : 6 pièces par époque pour toute la famille, déjà 3,6.',
      'Maximum share reached for a sponsorship family (a sponsor, those they sponsor and those these sponsor): 6 coins per epoch for the whole family, already 3,6.'],
  ];
  for (const [fr, en] of T) assert.equal(traduire(fr, 'en'), en);
  // Le refus le plus courant (le cinquième) garde son gabarit d'avant : les dix autres langues le traduisent déjà (avant : il passait par le
  // gabarit à fragment, qu'elles ne connaissent pas encore, et restait en anglais).
  const cinquieme = 'Toutes ensemble, les identités sans permis d’entrée tiennent déjà 2 400 pièces reçues sans travailler, pour 2 400 au plus (un cinquième de ce que tiennent les citoyens). Pour payer un travail, passez une commande.';
  assert.equal(traduire(cinquieme, 'en'), 'All together, identities without an entry permit already hold 2 400 coins received without working, out of 2 400 at most (a fifth of what citizens hold). To pay for work, place an order.');
  for (const l of ['es', 'de', 'it']) assert.doesNotMatch(traduire(cinquieme, l), /All together|Toutes ensemble/, l);
});
