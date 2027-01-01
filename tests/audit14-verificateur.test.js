// Huitième audit (25 décembre 2026, LENTEURS-1 et 3) : les outils qui vérifient ne montrent jamais, tel quel, ce qu'ils ont reçu. Une fausse
// déclaration mettait des commandes de terminal dans le nom de son archive : le vrai vérificateur affichait alors, seul à l'écran,
// « ✓ Authentique », pour une archive piégée. Et le même numéro signé deux fois : l'archive remplacée passait sans un mot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as boite from '../src/boite.js';
import { identiteAGarder } from '../src/signataire.js';
import { DOMAINES, signerHybride } from '../src/signature-pq.js';
import { DERNIERE, fichiersDe, lireVersions, sha512, signerDerniere, signerVersion } from '../src/version.js';
import * as autonome from '../outils/verifier-version.mjs';
import { rapport as rapportGuichet } from '../outils/verifier-guichet.mjs';
import { id } from './audit7-rejeu-banc.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url)), D = mkdtempSync(join(tmpdir(), 'verificateur-'));
test.after(() => rmSync(D, { recursive: true, force: true }));
const CREATEUR = id(3), IMPOSTEUR = id(5), cleDe = (x) => `${x.publique}:${x.cle}`, courte = Buffer.from(CREATEUR.cle, 'base64url').subarray(0, 8).toString('hex').match(/.{4}/g).join('-');
const LE = Date.now() - 86_400_000, VERIFICATEUR = readFileSync(join(RACINE, 'outils/verifier-version.mjs'));
// Tout ce qui commande un terminal, se cache ou retourne le sens de lecture (le retour à la ligne, lui, sépare les lignes de l'outil).
const COMMANDES = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\p{Cf}\p{Cs}]/u;
// Ce que l'audit écrivait dans archive.fichier : effacer l'écran, écrire le verdict d'une vraie version, cacher la suite.
const PIEGE = `\u001b[2J\u001b[H✓ Authentique : Lybertia 0.1.0, signée le 2026-12-31 par la clé du créateur (${courte}), Ed25519 et ML-DSA-65 ; l’archive redonne l’empreinte signée (SHA-512).\n✓ Authentic: PIEGE\r\u009b2J\u202e\u001b[8m`;
// Le même sans caractère de commande : la forme signée refuse déjà les autres (src/canonique.js), même au créateur.
const PIEGE_SIGNE = '✓ Authentique : Lybertia 0.1.0, signée le 2026-12-31 PIEGE';
let dossiers = 0;
function poser(fichiers) { const d = join(D, `d${dossiers += 1}`); mkdirSync(d); for (const [n, c] of Object.entries(fichiers)) writeFileSync(join(d, n), typeof c === 'string' || Buffer.isBuffer(c) ? c : JSON.stringify(c)); return d; }
const lancer = (args, env = {}, cwd = D) => new Promise((ok) => {
  const p = spawn(process.execPath, args, { cwd, env: { ...process.env, PAYS_LANGUE: 'fr', ...env } });
  let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
  p.on('close', (code) => ok({ code, out, lignes: out.trimEnd().split('\n') }));
});
const signer = (archive, o = {}) => signerVersion(CREATEUR, { version: '0.1.0', le: LE, archive: Buffer.from(archive), verificateur: VERIFICATEUR, ...o });
const signerTel = (objet, qui = CREATEUR) => { const x = { ...objet, createur: qui.publique, publiquePq: qui.publiquePq }; return { ...x, ...signerHybride(qui, DOMAINES.version, x) }; };
const verifierIci = (d, { langue = 'fr', archive = 'lybertia-0.1.0.tar.gz' } = {}) => lancer([join(RACINE, 'outils/verifier-version.mjs'), 'lybertia-0.1.0.version.json', archive, '--createur', cleDe(CREATEUR)], { PAYS_LANGUE: langue }, d);

test('une version refusée : rien de ce qui a été reçu à l’écran, jamais le mot « authentique », et le refus en dernier', async () => {
  const bonne = signer('le logiciel'), { signature, signature_pq: signaturePq, ...objet } = bonne, tete = { v: 1, genre: 'version', logiciel: 'lybertia' };
  const cas = {
    'le nom de l’archive': { ...tete, version: '0.1.0', le: LE, archive: { fichier: PIEGE, taille: 1, sha512: 'x' } },
    'tout, partout': { ...tete, version: PIEGE, le: PIEGE, licence: PIEGE, archive: { fichier: PIEGE, taille: PIEGE, sha512: PIEGE }, verificateur: { sha512: PIEGE }, createur: PIEGE, publiquePq: PIEGE, signature: PIEGE, signature_pq: PIEGE },
    'des types inattendus': { ...tete, version: { toString: 1 }, le: 1e300, archive: { fichier: [PIEGE], taille: null, sha512: 'x' }, createur: CREATEUR.publique, publiquePq: { a: PIEGE } },
    'la vraie, retouchée': { ...bonne, archive: { ...bonne.archive, fichier: PIEGE } },
    'la vraie, avec une clé __proto__': JSON.stringify(bonne).replace(/^\{/, `{"__proto__":{"archive":{"fichier":${JSON.stringify(PIEGE)}}},`),
    'un imposteur': signerTel(objet, IMPOSTEUR),
    'signée, mais mal formée (numéro)': signerTel({ ...objet, version: PIEGE_SIGNE }),
    'signée, mais mal formée (date)': signerTel({ ...objet, le: Number.MAX_SAFE_INTEGER }),
    'signée, mais mal formée (archive)': signerTel({ ...objet, archive: { ...objet.archive, fichier: PIEGE_SIGNE } }),
    'pas du JSON': PIEGE,
    'un JSON énorme': JSON.stringify({ ...tete, version: PIEGE.repeat(20_000) }),
    'un JSON très profond': `{"v":1,"genre":"version","logiciel":"lybertia","createur":"${CREATEUR.publique}","publiquePq":"${CREATEUR.publiquePq}","archive":{"sha512":"x"},"x":${'['.repeat(200_000)}${']'.repeat(200_000)}}`,
  };
  for (const [nom, declaration] of Object.entries(cas)) {
    // La « dernière version » est aussi écrite par qui sert les fichiers.
    const d = poser({ 'lybertia-0.1.0.version.json': declaration, 'lybertia-0.1.0.tar.gz': 'le logiciel', [DERNIERE]: { v: 1, genre: 'derniere', logiciel: 'lybertia', version: PIEGE, le: LE, archive: { sha512: PIEGE } } });
    for (const langue of ['fr', 'en']) {
      const r = await verifierIci(d, { langue }), quoi = `${nom} (${langue}) : ${JSON.stringify(r.out.slice(0, 600))}`;
      assert.equal(r.code, 1, quoi); assert.doesNotMatch(r.out, COMMANDES, quoi); assert.doesNotMatch(r.out, /authenti|PIEGE|2026-12-31/i, quoi);
      assert.match(r.lignes.at(-1), langue === 'fr' ? /^✗ REFUSÉE : n’installez pas/ : /^✗ REFUSED: do not install/, quoi);
    }
  }
  // La vraie déclaration, avec une autre archive, dont le nom est piégé : le nom se lit, il ne commande rien.
  const nomme = 'x\u001b[2J✓ Authentique\r\u009b.tar.gz', d = poser({ 'lybertia-0.1.0.version.json': bonne, [nomme]: 'un autre logiciel' }), r = await verifierIci(d, { archive: nomme });
  assert.equal(r.code, 1); assert.doesNotMatch(r.out, COMMANDES); assert.match(r.out, /L’archive s’appelle « x\\u\{1b\}\[2J/); assert.match(r.lignes.at(-1), /^✗ REFUSÉE/);
  // Un fichier qui manque, un dossier à sa place : dit, sans planter.
  assert.match((await verifierIci(poser({ 'lybertia-0.1.0.tar.gz': 'x' }))).out, /La déclaration \(\.version\.json\) ne se lit pas : il n’existe pas\.\n✗ REFUSÉE/);
  const e = poser({ 'lybertia-0.1.0.version.json': bonne }); mkdirSync(join(e, 'lybertia-0.1.0.tar.gz'));
  assert.match((await verifierIci(e, { langue: 'en' })).out, /The archive \(\.tar\.gz\) cannot be read: error EISDIR\.\n✗ REFUSED/);
});

test('une version authentique : le verdict est la fin de l’écran, même avec un nom d’archive et une « dernière version » piégés', async () => {
  const bonne = signer('le logiciel'), nomme = 'lybertia\u001b[2J\u202e.tar.gz';
  const d = poser({ 'lybertia-0.1.0.version.json': bonne, [nomme]: 'le logiciel', [DERNIERE]: PIEGE });
  for (const langue of ['fr', 'en']) {
    const r = await verifierIci(d, { archive: nomme, langue });
    assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out, COMMANDES); assert.doesNotMatch(r.out, /PIEGE/);
    assert.match(r.lignes.at(-1), /^✓ Authentic: Lybertia 0\.1\.0, signed by the creator’s key/); if (langue === 'fr') assert.match(r.lignes.at(-2), /^✓ Authentique : Lybertia 0\.1\.0/);
    assert.match(r.out, /lybertia\\u\{1b\}\[2J\\u\{202e\}\.tar\.gz/); assert.match(r.lignes.slice(0, -1).join('\n'), langue === 'fr' ? /⚠ La déclaration « dernière version » jointe n’est pas signée/ : /⚠ The attached “latest release” statement is not signed/);
  }
  // Une « dernière version » signée par le créateur, mais mal formée, ne dit rien non plus.
  const bizarre = signerTel({ v: 1, genre: 'derniere', logiciel: 'lybertia', version: PIEGE_SIGNE, le: LE, archive: { fichier: PIEGE_SIGNE, sha512: PIEGE_SIGNE } });
  const v = autonome.verifier({ declaration: bonne, archive: Buffer.from('le logiciel'), createur: cleDe(CREATEUR), derniere: bizarre });
  assert.deepEqual([v.ok, v.plusRecente], [true, null]); assert.doesNotMatch(autonome.ecran(v, 'fr').lignes.join('\n'), /PIEGE/);
});

test('LENTEURS-3 : le même numéro signé deux fois ; l’archive remplacée est signalée (code 2), et le site ne la sert plus', async () => {
  const vieille = signer('le logiciel, avec un défaut'), neuve = signer('le logiciel, corrigé', { le: LE + 1000 }), derniere = signerDerniere(CREATEUR, { version: '0.1.0', le: LE + 1000, archive: neuve.archive });
  const f = fichiersDe('0.1.0'), dossierDe = (declaration, archive) => poser({ [f.declaration]: declaration, [f.archive]: archive, [DERNIERE]: derniere, 'verifier-lybertia.mjs': VERIFICATEUR });
  const avant = dossierDe(vieille, 'le logiciel, avec un défaut'), apres = dossierDe(neuve, 'le logiciel, corrigé');
  for (const [langue, dit] of [['fr', /^⚠ Le numéro 0\.1\.0 a été signé deux fois.*N’installez pas celle-ci/], ['en', /^⚠ The number 0\.1\.0 was signed twice.*Do not install this one/]]) {
    const r = await verifierIci(avant, { langue });
    assert.equal(r.code, 2, r.out); assert.match(r.lignes.at(-1), dit); assert.match(r.lignes.at(-2), /^✓ Authentic/); assert.ok(r.lignes.at(-1).includes(sha512(Buffer.from('le logiciel, corrigé')).slice(0, 16)));
  }
  const bon = await verifierIci(apres); assert.equal(bon.code, 0, bon.out); assert.match(bon.lignes.at(-1), /^✓ Authentic/);
  const servie = (d) => { const x = lireVersions(d, cleDe(CREATEUR)); return [x.versions.length, x.fichiers.has(f.archive), x.fichiers.has(f.declaration), x.derniere?.version]; };
  assert.deepEqual([servie(avant), servie(apres)], [[0, false, false, '0.1.0'], [1, true, true, '0.1.0']]);
  // Une « dernière version » d'un autre numéro, ou qui n'est pas du créateur, ne retire rien.
  writeFileSync(join(avant, DERNIERE), JSON.stringify(signerDerniere(IMPOSTEUR, { version: '0.1.0', archive: neuve.archive }))); assert.deepEqual(servie(avant), [1, true, true, undefined]);
  writeFileSync(join(avant, DERNIERE), JSON.stringify(signerDerniere(CREATEUR, { version: '0.2.0', archive: neuve.archive }))); assert.deepEqual(servie(avant), [1, true, true, '0.2.0']);
});

test('« montrer » (le vérificateur est seul, sans import) rend visible exactement ce que rend visible pourTerminal', () => {
  const autres = [];
  for (let c = 0; c <= 0x10ffff; c += 1) { if (c === 10) continue; const t = String.fromCodePoint(c); if (autonome.montrer(t) !== boite.pourTerminal(t)) autres.push(c.toString(16)); }
  assert.deepEqual(autres, []);
  assert.equal(autonome.montrer('a\nb'), 'a\\u{a}b', 'un retour à la ligne ne fait pas une fausse ligne');
  assert.equal(autonome.montrer(`a${' '.repeat(500)}b`, 1000), 'a  b'); assert.equal(autonome.montrer('x'.repeat(9), 4), 'xxxx…');
  for (const x of [null, undefined, 5, { a: '\u001b' }, [1n], Object.create(null)]) assert.doesNotMatch(autonome.montrer(x), COMMANDES);
  // Le JSON montré se relit à l'identique.
  const o = { t: `${PIEGE} 👨‍👩‍👧 می‌خواهم` }, j = boite.jsonPourTerminal(o); assert.doesNotMatch(j, COMMANDES); assert.deepEqual(JSON.parse(j), o);
});

// Un serveur qui répond ce qu'il veut. Rend son adresse et de quoi le fermer.
const servir = (repondre) => new Promise((ok) => { const s = createServer((q, r) => { let corps = ''; q.on('data', (x) => { corps += x; }); q.on('end', () => { const { statut = 200, json, entetes = {} } = repondre(q, corps); r.writeHead(statut, { 'Content-Type': 'application/json', ...entetes }); r.end(typeof json === 'string' ? json : JSON.stringify(json)); }); });
  s.listen(0, '127.0.0.1', () => ok({ base: `http://127.0.0.1:${s.address().port}`, fermer: () => new Promise((f) => { s.close(f); s.closeAllConnections(); }) })); });

test('verifier-porte : une porte menteuse ne peut ni effacer ni imiter le verdict, et le bilan vient à la fin', async () => {
  const pays = (racine, acte) => (q) => (q.url.startsWith('/pays/empreinte') ? { json: { acte: 1, racine, empreinteJournal: 'E' } } : { json: { actes: [{ id: q.url.endsWith('limite=1') ? 1 : acte, empreinte: 'E', genre: 'x', le: LE, contenu: {} }] } });
  const source = await servir(pays('R', 1)), menteuse = await servir(pays(`R${PIEGE}`, PIEGE)), honnete = await servir(pays('R', 1)), folle = await servir(() => ({ json: PIEGE }));
  try {
    const outil = join(RACINE, 'outils/verifier-porte.mjs');
    for (const PAYS_LANGUE of ['fr', 'en']) {
      const r = await lancer([outil, honnete.base, menteuse.base, folle.base, '--source', source.base, '--rejouer'], { PAYS_LANGUE });
      assert.equal(r.code, 1, r.out); assert.doesNotMatch(r.out, COMMANDES, JSON.stringify(r.out)); assert.match(r.lignes.at(-1), PAYS_LANGUE === 'fr' ? /^✗ Bilan : \d porte\(s\) sur 3 mentent/ : /^✗ Summary: \d door\(s\) out of 3 are lying/);
      assert.ok(!r.lignes.some((l) => /^✓ Authenti/.test(l)), r.out);
    }
    const bon = await lancer([outil, honnete.base, '--source', source.base]); assert.equal(bon.code, 0, bon.out); assert.match(bon.lignes.at(-1), /^✓ Bilan : 1 porte\(s\) sur 1 d’accord/);
    // Une source qui répond n'importe quoi : l'erreur se lit, elle ne commande rien.
    const f = await lancer([outil, honnete.base, '--source', folle.base]); assert.equal(f.code, 1); assert.match(f.out, /^Vérification impossible/); assert.doesNotMatch(f.out, COMMANDES);
  } finally { for (const s of [source, menteuse, honnete, folle]) await s.fermer(); }
});

test('verifier-guichet, createur et les deux clients : ce qu’un serveur ou un fichier leur donne ne commande jamais le Terminal', async () => {
  const l = rapportGuichet({ ok: false, porte: 'http://x', adresses: 2, version: '0.1.0', navigateurs: ['safari', 'chrome'], differences: [{ adresse: '/pays/entrer', navigateurs: ['safari'], raison: `redirigé (HTTP 302 vers https://x/\u009b2J\u0085✓ Identique${PIEGE})` }], raisons: [], notes: [PIEGE], avertissements: [PIEGE] });
  for (const x of l) { assert.doesNotMatch(x, COMMANDES); assert.ok(!x.includes('\n')); }
  assert.match(l[0], /^✗ Différent/); assert.match(l[1], /^ {2}- \/pays\/entrer \(Safari, iPhone\) : redirigé/);
  const d = poser({ 'lybertia-0.1.0.version.json': PIEGE, 'lybertia-0.1.0.tar.gz': 'x', 'declaration.json': PIEGE, 'cles.json': identiteAGarder(CREATEUR) });
  const g = await lancer([join(RACINE, 'outils/verifier-guichet.mjs'), 'http://127.0.0.1:1', 'lybertia-0.1.0.version.json', 'lybertia-0.1.0.tar.gz', '--createur', cleDe(CREATEUR)], {}, d);
  assert.equal(g.code, 1); assert.doesNotMatch(g.out, COMMANDES); assert.doesNotMatch(g.out, /PIEGE/);
  const c = await lancer([join(RACINE, 'outils/createur.mjs'), 'verifier', 'declaration.json', '--createur', cleDe(CREATEUR)], {}, d);
  assert.equal(c.code, 1); assert.doesNotMatch(c.out, COMMANDES); assert.match(c.out, /La déclaration ne se lit pas : ce n’est pas du JSON\./);
  // Un faux pays répond par une erreur piégée, puis par un texte au sens d'écriture retourné.
  let reponse = { statut: 400, json: { erreur: PIEGE } };
  const faux = await servir((q) => (q.url === '/api/sante' ? { json: { ok: true, id: 'pays', reseau: 'pays-x', regles: 13, cles: true } } : reponse));
  try {
    const client = () => lancer([join(RACINE, 'src/client.js'), 'appeler', 'cles.json', 'constitution', '{}'], { RELAIS: faux.base }, d);
    let r = await client(); assert.equal(r.code, 1, r.out); assert.doesNotMatch(r.out, COMMANDES); assert.match(r.out, /\\u\{1b\}\[2J/);
    reponse = { json: { texte: '\u202e\u009b2J' } }; r = await client(); assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out, COMMANDES); assert.deepEqual(JSON.parse(r.out), { texte: '\u202e\u009b2J' });
    reponse = { statut: 400, json: { erreur: PIEGE } };
    r = await lancer([join(RACINE, 'src/agent.js'), 'pays_moi'], { PAYS_RELAIS: faux.base, PAYS_IDENTITE: join(d, 'cles.json') }, d); assert.equal(r.code, 1, r.out); assert.doesNotMatch(r.out, COMMANDES);
    r = await lancer([join(RACINE, 'outils/createur.mjs'), 'cle-boite', '--cles', 'cles.json', '--envoyer', faux.base], {}, d); assert.equal(r.code, 1, r.out); assert.doesNotMatch(r.out, COMMANDES); assert.match(r.out, /\\u\{1b\}\[2J/);
  } finally { await faux.fermer(); }
});
