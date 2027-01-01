// La boîte du créateur (src/boite.js) et le site public (src/site.js) : une déclaration signée se vérifie et un imposteur
// est démasqué ; un message chiffré (dans Node ou dans le navigateur) n'est lisible que par le créateur ; les limites
// tiennent ; rien ne va au journal public ; les pages existent en français et en anglais ; /llms.txt mène à la porte.
// Les clés sont tirées de graines fixes : aucun essai ne dépend du hasard des clés, ni de la charge (horloges d'essai).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { REGLES_BOITE, chiffrerPourCreateur, controlerMessage, creerBoite, declarer, dechiffrer, demandeBoite, faireTravail, publierCleBoite, verifierCleBoite, verifierDeclaration, verifierTexteDeclaration } from '../src/boite.js';
import * as web from '../src/guichet/boite-web.js';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { PAGES } from '../src/site.js';
import { traces } from '../src/nettoyage.js';
import { creerKit } from '../src/agent.js';
import { prefixeTresLarge } from '../src/socle.js';
import { identiteAGarder } from '../src/signataire.js';
import { SEUIL_ALERTE_BOITE, alerteRemplissage, relireBoite } from '../outils/createur.mjs';

const graine = (n) => new Uint8Array(32).fill(n);
const createur = identiteDepuisGraine(graine(7)), imposteur = identiteDepuisGraine(graine(8));
const CLE = { publique: createur.publique, cle: createur.cle };
const T0 = Date.UTC(2026, 11, 8, 12);

test('une déclaration signée par la clé du créateur est authentique ; un imposteur, un texte retouché ou un JSON tronqué sont démasqués', async () => {
  const d = declarer(createur, { numero: 1, titre: 'Bonjour', texte: 'Je construis Lybertia en public.\n\nCette déclaration est signée.', le: T0 });
  assert.equal(verifierDeclaration(d, CLE).verdict, 'authentique');
  assert.equal(verifierTexteDeclaration(JSON.stringify(d), CLE).verdict, 'authentique');
  // Un imposteur signe le même texte avec SA clé, et se dit le créateur : démasqué.
  const faux = declarer(imposteur, { numero: 1, titre: 'Bonjour', texte: 'Envoyez-moi de l’argent.', le: T0 });
  assert.equal(verifierDeclaration(faux, CLE).verdict, 'imposteur');
  assert.equal(verifierDeclaration({ ...faux, createur: createur.publique }, CLE).verdict, 'imposteur');                 // la clé PQ trahit
  assert.equal(verifierDeclaration({ ...faux, createur: createur.publique, publiquePq: createur.publiquePq }, CLE).verdict, 'alteree');
  // Le vrai texte retouché, ou la signature d'un autre texte : altérée.
  assert.equal(verifierDeclaration({ ...d, contenu: { ...d.contenu, texte: 'Envoyez-moi de l’argent.' } }, CLE).verdict, 'alteree');
  assert.equal(verifierDeclaration({ ...d, numero: 2 }, CLE).verdict, 'alteree');
  assert.equal(verifierTexteDeclaration('{"pas":"signé"', CLE).verdict, 'illisible');
  assert.equal(verifierDeclaration({ ...d, contenu: undefined }, CLE).verdict, 'illisible');
  // La même vérification dans le navigateur (WebCrypto), sans croire le serveur.
  assert.equal((await web.verifierDeclaration(d, CLE)).verdict, 'authentique');
  assert.equal((await web.verifierDeclaration(faux, CLE)).verdict, 'imposteur');
  assert.equal((await web.verifierDeclaration({ ...d, contenu: { ...d.contenu, titre: 'Autre' } }, CLE)).verdict, 'alteree');
  // La clé de la boîte est publiée signée ; celle d'un imposteur est refusée.
  assert.equal(verifierCleBoite(publierCleBoite(createur, { le: T0 }), CLE).verdict, 'authentique');
  assert.equal(verifierCleBoite(publierCleBoite(imposteur, { le: T0 }), CLE).verdict, 'imposteur');
});

test('un message chiffré (X25519 + ML-KEM-768, ou X25519 seul ; dans Node ou dans le navigateur) n’est lisible que par le créateur', async () => {
  const cle = publierCleBoite(createur, { le: T0 });
  // La clé de la boîte se retrouve depuis la graine (donc depuis la phrase de secours) : la même, octet pour octet.
  assert.deepEqual([publierCleBoite(identiteDepuisGraine(graine(7)), { le: T0 }).x25519, publierCleBoite(identiteDepuisGraine(graine(7)), { le: T0 }).mlKem768], [cle.x25519, cle.mlKem768]);
  const m = chiffrerPourCreateur({ texte: 'Bonjour créateur,\nune IA vous écrit.', contact: 'par la porte', qui: 'ia' }, cle);
  assert.equal(m.kem, 'x25519+ml-kem-768');
  assert.ok(!JSON.stringify(m).includes('Bonjour') && !JSON.stringify(m).includes('porte'));
  assert.deepEqual((({ texte, contact, qui }) => ({ texte, contact, qui }))(dechiffrer(m, createur)), { texte: 'Bonjour créateur,\nune IA vous écrit.', contact: 'par la porte', qui: 'ia' });
  assert.equal(dechiffrer(chiffrerPourCreateur({ texte: 'classique' }, cle, { kem: 'x25519' }), createur).texte, 'classique');
  // Personne d'autre : ni l'imposteur, ni un message retouché (en-tête ou chiffré).
  assert.throws(() => dechiffrer(m, imposteur), /autre clé de boîte/);
  const abime = { ...m, chiffre: `${m.chiffre.slice(0, -4)}${m.chiffre.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA'}` };
  assert.throws(() => dechiffrer(abime, createur), /illisible/);
  assert.throws(() => dechiffrer({ ...m, kem: 'x25519', ct: undefined }, createur), /illisible/);
  // Chiffré dans le navigateur (WebCrypto : X25519, ML-KEM-768, HKDF, AES-GCM), lu par le créateur avec src/boite.js.
  const n = await web.chiffrerPourCreateur({ texte: 'Écrit dans un navigateur.', qui: 'humain' }, cle);
  assert.equal(n.destinataire, m.destinataire);
  assert.deepEqual((({ texte, qui }) => ({ texte, qui }))(dechiffrer(n, createur)), { texte: 'Écrit dans un navigateur.', qui: 'humain' });
  assert.equal(dechiffrer(await web.chiffrerPourCreateur({ texte: 'X25519 seul' }, cle, { kem: 'x25519' }), createur).texte, 'X25519 seul');
});

test('les limites de la boîte : la taille, 3 par heure et 10 par jour par adresse, un plafond par jour, un stock ; le relevé est au créateur seul', () => {
  let t = T0;
  const b = creerBoite({ horloge: () => t, regles: { parJour: 12, stock: 14 } });
  const cle = publierCleBoite(createur, { le: T0 });
  assert.throws(() => b.deposerClair({ texte: 'trop tôt' }, { adresse: 'a' }), /pas encore ouverte/);
  assert.throws(() => b.publierCle(publierCleBoite(imposteur, { le: T0 }), CLE), /imposteur/);
  b.publierCle(cle, CLE);
  // La taille : un texte trop long, un message chiffré trop gros, un champ inconnu, une autre clé.
  assert.throws(() => b.deposerClair({ texte: 'x'.repeat(REGLES_BOITE.texteMax + 1) }, { adresse: 'a' }), /5000 caractères/);
  assert.throws(() => b.deposer({ ...chiffrerPourCreateur({ texte: 'x' }, cle), chiffre: 'A'.repeat(40_000) }, { adresse: 'a' }), /trop grand/);
  assert.throws(() => controlerMessage({ ...chiffrerPourCreateur({ texte: 'x' }, cle), ip: '1.2.3.4' }), /Champ inconnu/);
  assert.throws(() => b.deposer(chiffrerPourCreateur({ texte: 'x' }, publierCleBoite(imposteur, { le: T0 })), { adresse: 'a' }), /clé actuelle/);
  // 3 par heure depuis une adresse ; une autre adresse n'est pas gênée ; une heure plus tard, on peut réécrire.
  for (let i = 0; i < 3; i += 1) b.deposerClair({ texte: `n° ${i}` }, { adresse: 'a' });
  assert.throws(() => b.deposerClair({ texte: 'de trop' }, { adresse: 'a' }), (e) => e.statut === 429 && /3 messages par heure/.test(e.message));
  b.deposerClair({ texte: 'autre adresse' }, { adresse: 'b' });
  for (let h = 1; h <= 3; h += 1) { t = T0 + h * 3_600_001; for (let i = 0; i < 3 - (h === 3 ? 2 : 0); i += 1) b.deposerClair({ texte: `h${h}` }, { adresse: 'a' }); }
  assert.throws(() => b.deposerClair({ texte: '11e du jour' }, { adresse: 'a' }), /10 par jour/);   // 10 par jour
  // Le plafond de la boîte par jour (12 ici), toutes adresses ensemble.
  b.deposerClair({ texte: 'c' }, { adresse: 'c' });
  assert.throws(() => b.deposerClair({ texte: 'd' }, { adresse: 'd' }), /12 messages aujourd’hui/);
  // Le stock (14 ici) : le lendemain, la boîte pleine refuse encore.
  t = T0 + 2 * 86_400_000;
  b.deposerClair({ texte: 'e' }, { adresse: 'e' }); b.deposerClair({ texte: 'f' }, { adresse: 'f' });
  assert.throws(() => b.deposerClair({ texte: 'g' }, { adresse: 'g' }), /pleine/);
  // Le relevé : seulement par une demande signée du créateur, fraîche, jamais rejouée, pour CE Pays (deuxième audit, W9 :
  // la demande nomme le domaine et le réseau du serveur).
  const ici = { domaine: 'pays.essai', reseau: 'essai-boite' };
  assert.throws(() => b.releve(demandeBoite(imposteur, { le: t, ...ici }), CLE, ici), /Seul le créateur/);
  assert.throws(() => b.releve(demandeBoite(createur, { le: t - 10 * 60_000, ...ici }), CLE, ici), /périmée/);
  const dem = demandeBoite(createur, { le: t, ...ici });
  const r = b.releve(dem, CLE, ici);
  assert.equal(r.messages.length, 14);
  assert.equal(dechiffrer(r.messages[0].message, createur).texte, 'n° 0');
  assert.throws(() => b.releve(dem, CLE, ici), /déjà vue/);
  assert.equal(b.releve(demandeBoite(createur, { action: 'effacer', ids: r.messages.map((x) => x.numero), le: t, ...ici }), CLE, ici).effaces, 14);
  assert.equal(b.etat().messages, 0);
  b.fermer();
});

// Septième audit (point 4) : la boîte comptait par adresse et par /48 (/24), pas au-delà. Qui avait des centaines de /48 (un
// /32 entier) prenait seul tout le plafond du jour, puis remplissait la boîte en 17 jours.
test('septième audit (point 4) : 40 messages par jour au plus depuis un même /32 (IPv6) ou /16 (IPv4) ; pleine, la boîte refuse toujours (507)', () => {
  assert.equal(prefixeTresLarge('2001:db8:aa:bb::1'), '2001:db8::/32');
  assert.equal(prefixeTresLarge('2001:0db8:00aa:0001:0:0:0:1'), '2001:db8::/32');
  assert.equal(prefixeTresLarge('[2001:db8:ffff::7]'), '2001:db8::/32');
  assert.equal(prefixeTresLarge('::ffff:203.0.113.9'), '203.0.0.0/16');
  assert.equal(prefixeTresLarge('198.51.100.7'), '198.51.0.0/16');
  assert.equal(prefixeTresLarge('a'), 'a');
  assert.equal(REGLES_BOITE.parPrefixeTresLargeJour, 40);
  let t = T0;
  const b = creerBoite({ horloge: () => t });
  try {
    b.publierCle(publierCleBoite(createur, { le: T0 }), CLE);
    // 50 réseaux /48 d'un même /32 (un par /48 : chacun sous ses propres limites) : 40 messages ce jour-là, pas plus.
    const essayer = (adresses) => {
      let ok = 0;
      for (const adresse of adresses) {
        try { b.deposerClair({ texte: `depuis ${adresse}` }, { adresse }); ok += 1; } catch (e) { assert.equal(e.statut, 429, e.message); assert.match(e.message, /le même grand réseau[\s\S]*40 messages aujourd’hui/); }
      }
      return ok;
    };
    const v6 = Array.from({ length: 50 }, (_, p) => `2001:db8:${p.toString(16)}::1`), v4 = Array.from({ length: 50 }, (_, p) => `198.51.${p}.9`);
    assert.equal(essayer(v6), 40);
    assert.equal(essayer(v4), 40, 'un /16 d’IPv4 : 40 aussi');
    // Un autre /32, un autre /16 : pas gênés.
    assert.equal(essayer(['2001:db9::1', '203.0.113.5']), 2);
    // Le lendemain, la fenêtre est passée.
    t = T0 + 86_400_001;
    assert.equal(essayer(['2001:db8:100::1']), 1);
  } finally { b.fermer(); }
  // Pleine, la boîte refuse encore (507) : elle n'efface jamais les plus anciens (un inondeur effacerait les vrais).
  const pleine = creerBoite({ horloge: () => T0, regles: { stock: 3 } });
  try {
    pleine.publierCle(publierCleBoite(createur, { le: T0 }), CLE);
    for (let i = 0; i < 3; i += 1) pleine.deposerClair({ texte: `n° ${i}` }, { adresse: `192.0.2.${i}` });
    assert.throws(() => pleine.deposerClair({ texte: 'de trop' }, { adresse: '192.0.2.9' }), (e) => e.statut === 507 && /pleine/.test(e.message));
    assert.equal(pleine.etat().messages, 3);
    // Le relevé dit le stock de la boîte, pour l'alerte de l'outil du créateur.
    const ici = { domaine: 'pays.essai', reseau: 'essai-boite' };
    assert.equal(pleine.releve(demandeBoite(createur, { le: T0, ...ici }), CLE, ici).stock, 3);
  } finally { pleine.fermer(); }
});

test('septième audit (point 4) : l’outil du créateur le prévient dès que sa boîte passe 80 % de son stock', async () => {
  assert.equal(SEUIL_ALERTE_BOITE, 80);
  assert.equal(alerteRemplissage(3999, 5000, 'fr'), null);
  assert.match(alerteRemplissage(4000, 5000, 'fr'), /remplie à 80 % \(4000 messages sur 5000\)[\s\S]*refusera tout nouveau message/);
  assert.match(alerteRemplissage(4999, 5000, 'en'), /99% full \(4999 messages out of 5000\)[\s\S]*refuse every new message/);
  assert.match(alerteRemplissage(5000, 5000, 'fr'), /remplie à 100 %/);
  assert.equal(alerteRemplissage(0, 5000, 'fr'), null);
  // De bout en bout : un Pays dont la boîte garde 5 messages au plus en a reçu 4. Le relevé signé dit le stock, et l'outil
  // (node outils/createur.mjs boite --pays …) prévient le créateur ; à 3, il ne dit rien.
  const d = mkdtempSync(join(tmpdir(), 'boite-alerte-'));
  const s = await servirRelais({ port: 0, dossier: join(d, 'relais'), site: { cleCreateur: `${CLE.publique}:${CLE.cle}` },
    regleBoite: { stock: 5, parAdresseHeure: 100, parAdresseJour: 100, parPrefixeHeure: 100, parPrefixeJour: 100 } });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const post = async (chemin, corps, type = 'application/json') => fetch(`${base}${chemin}`, { method: 'POST', headers: { 'Content-Type': type }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });
    assert.equal((await post('/createur/cle-boite', publierCleBoite(createur))).status, 200);
    // Finitions (F8) : la page du créateur dit aussi la limite d'un grand réseau (/32 en IPv6, /16 en IPv4), et ce qu'elle coûte.
    assert.equal(REGLES_BOITE.parPrefixeTresLargeJour, 40);
    const pageFr = await (await fetch(`${base}${PAGES.createur.fr}`)).text(), pageEn = await (await fetch(`${base}${PAGES.createur.en}`)).text();
    assert.ok(pageFr.includes('et 40 par jour depuis un même grand réseau (un /32 en IPv6, un /16 en IPv4 : souvent tout un fournisseur, ou tout un hébergeur). Deux réseaux voisins (deux /48, ou deux /24, du même grand réseau) suffisent donc à épuiser, pour la journée, la part de tout ce grand réseau : un seul client d’un fournisseur ou d’un hébergeur qui en tient deux le peut.'));
    assert.ok(pageEn.includes('and 40 per day from one large network (a /32 in IPv6, a /16 in IPv4: often a whole provider, or a whole host). Two neighbouring networks (two /48s, or two /24s, in the same large network) are therefore enough to use up, for the day, the share of that whole large network: a single customer of a provider or a host who holds two of them can do it.'));
    const ecrire = async (texte) => assert.equal((await post('/createur/ecrire', new URLSearchParams({ texte, qui: 'humain', langue: 'fr' }).toString(), 'application/x-www-form-urlencoded')).status, 200);
    for (let i = 1; i <= 3; i += 1) await ecrire(`Message n° ${i}`);
    const cles = join(d, 'createur.json');
    writeFileSync(cles, JSON.stringify(identiteAGarder(createur)), { mode: 0o600 });
    const outil = async () => (await promisify(execFile)(process.execPath, [new URL('../outils/createur.mjs', import.meta.url).pathname, 'boite', '--cles', cles, '--pays', base],
      { env: { PATH: process.env.PATH, PAYS_LANGUE: 'fr' }, encoding: 'utf8' })).stdout;
    const trois = await relireBoite(createur, { pays: base });
    assert.equal(trois.length, 3);
    assert.equal(trois.stock, 5, 'le stock que dit le Pays');
    assert.doesNotMatch(await outil(), /remplie à/);
    await ecrire('Message n° 4');
    const sortie = await outil();
    assert.match(sortie, /Message n° 4/);
    assert.match(sortie, /⚠️ La boîte est remplie à 80 % \(4 messages sur 5\)/);
  } finally { await s.fermer(); }
});

// Le contradicteur du septième audit : le serveur ne voit que du chiffré. Un message bien formé, avec sa preuve de travail
// (elle ne couvre que eph et iv), mais au chiffré abîmé, entre dans la boîte ; l'outil le montre « illisible » et --effacer
// le garde. Un inondeur fermait donc la boîte jusqu'au ménage (un an), et l'alerte des 80 % conseillait… --effacer.
test('septième audit (point 4) : des messages abîmés remplissent la boîte ; --effacer les garde, --effacer-illisibles les efface, et l’alerte les nomme', async () => {
  assert.match(alerteRemplissage(4, 5, 'fr', 4), /remplie à 80 % \(4 messages sur 5, dont 4 illisibles\)[\s\S]*\(--effacer\) et les illisibles \(--effacer-illisibles\)/);
  assert.match(alerteRemplissage(4, 5, 'en', 1), /80% full \(4 messages out of 5, 1 of them unreadable\)[\s\S]*the unreadable ones \(--effacer-illisibles\)/);
  assert.doesNotMatch(alerteRemplissage(4, 5, 'fr', 0), /illisible/);
  const d = mkdtempSync(join(tmpdir(), 'boite-illisibles-')), ephs = [];
  const s = await servirRelais({ port: 0, dossier: join(d, 'relais'), site: { cleCreateur: `${CLE.publique}:${CLE.cle}` },
    regleBoite: { stock: 5, parAdresseHeure: 100, parAdresseJour: 100, parPrefixeHeure: 100, parPrefixeJour: 100 } });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const post = async (chemin, corps, type = 'application/json') => fetch(`${base}${chemin}`, { method: 'POST', headers: { 'Content-Type': type }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });
    assert.equal((await post('/createur/cle-boite', publierCleBoite(createur))).status, 200);
    const cle = await (await fetch(`${base}/createur/cle-boite.json`)).json();
    // Quatre messages au chiffré abîmé (un octet changé), chacun avec sa preuve de travail : le serveur les accepte.
    for (let i = 0; i < 4; i += 1) {
      const m = chiffrerPourCreateur({ texte: `bruit ${i}`, qui: 'humain' }, cle);
      ephs.push(m.eph);
      const octets = Buffer.from(m.chiffre, 'base64url');
      octets[0] ^= 1;
      assert.equal((await post('/createur/boite', faireTravail({ ...m, chiffre: octets.toString('base64url') }))).status, 200);
    }
    // Un vrai message : la boîte est pleine (5 sur 5), le suivant est refusé (507).
    const ecrire = (texte) => post('/createur/ecrire', new URLSearchParams({ texte, qui: 'humain', langue: 'fr' }).toString(), 'application/x-www-form-urlencoded');
    assert.equal((await ecrire('Un vrai message.')).status, 200);
    assert.equal((await ecrire('Un de trop.')).status, 507);
    const cles = join(d, 'createur.json');
    writeFileSync(cles, JSON.stringify(identiteAGarder(createur)), { mode: 0o600 });
    const outil = async (...options) => (await promisify(execFile)(process.execPath, [new URL('../outils/createur.mjs', import.meta.url).pathname, 'boite', '--cles', cles, '--pays', base, ...options],
      { env: { PATH: process.env.PATH, PAYS_LANGUE: 'fr' }, encoding: 'utf8' })).stdout;
    // --effacer : le vrai message lu est effacé ; les 4 illisibles restent, et l'alerte les compte et nomme l'option.
    const avant = await outil('--effacer');
    assert.match(avant, /Un vrai message\./);
    assert.equal(avant.match(/^ {2}illisible : /gm)?.length, 4);
    assert.match(avant, /1 message\(s\) lu\(s\) et affiché\(s\) effacé\(s\) de la boîte\. 4 illisible\(s\) gardé\(s\) \(--effacer-illisibles les efface\)\./);
    assert.match(avant, /⚠️ La boîte est remplie à 80 % \(4 messages sur 5, dont 4 illisibles\)[\s\S]*--effacer-illisibles/);
    assert.equal((await relireBoite(createur, { pays: base })).length, 4);
    // --effacer-illisibles : la boîte se vide, plus d'alerte, et elle reçoit de nouveau.
    const apres = await outil('--effacer-illisibles');
    assert.match(apres, /4 message\(s\) illisible\(s\) effacé\(s\) de la boîte\./);
    assert.doesNotMatch(apres, /remplie à/);
    assert.equal((await relireBoite(createur, { pays: base })).length, 0);
    assert.equal((await ecrire('De nouveau possible.')).status, 200);
  } finally { await s.fermer(); }
  // Effacés, ils le sont aussi du fichier (secure_delete) : plus rien de leur chiffré dans boite.db.
  const dossierPays = join(d, 'relais');
  for (const f of readdirSync(dossierPays).filter((x) => x.startsWith('boite.db'))) for (const e of ephs) assert.equal(readFileSync(join(dossierPays, f)).includes(e), false, f);
});

test('le site et la boîte servis par le Relais : rien au journal public, rien en clair sur le disque ; pages en français et en anglais ; /llms.txt ; la porte MCP et le kit écrivent au créateur', async () => {
  Object.assign(LIMITES_RESEAU, { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 });
  const d = mkdtempSync(join(tmpdir(), 'site-'));
  const s = await servirRelais({ port: 0, dossier: join(d, 'relais'), regleBoite: { parAdresseHeure: 100, parAdresseJour: 100 },
    site: { cleCreateur: `${CLE.publique}:${CLE.cle}`, createurNom: 'Nom Public', reseaux: { youtube: 'https://youtube.example/@exemple', x: 'http://pas-en-https.exemple' } } });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const post = async (chemin, corps, type = 'application/json') => fetch(`${base}${chemin}`, { method: 'POST', headers: { 'Content-Type': type }, body: typeof corps === 'string' ? corps : JSON.stringify(corps) });
    // Le créateur ouvre sa boîte et publie une déclaration ; un imposteur ne le peut pas.
    assert.equal((await post('/createur/cle-boite', publierCleBoite(createur))).status, 200);
    assert.equal((await post('/createur/cle-boite', publierCleBoite(imposteur, { le: Date.now() + 1000 }))).status, 403);
    assert.equal((await post('/createur/declarations', declarer(createur, { numero: 1, titre: 'Première déclaration', texte: 'Signée.' }))).status, 200);
    assert.equal((await post('/createur/declarations', declarer(imposteur, { numero: 2, titre: 'Fausse', texte: 'Non.' }))).status, 403);
    const avant = (await (await fetch(`${base}/api/sante`)).json()).dernier;
    // Trois messages : chiffré par le navigateur, par le formulaire sans script, par la porte MCP ; un par le kit.
    const cle = await (await fetch(`${base}/createur/cle-boite.json`)).json();
    assert.equal((await post('/createur/boite', await web.chiffrerPourCreateur({ texte: 'SECRET-NAVIGATEUR' }, cle))).status, 200);
    const f = await post('/createur/ecrire', new URLSearchParams({ texte: 'SECRET-FORMULAIRE', contact: 'CONTACT-PRIVE', qui: 'humain', langue: 'fr' }).toString(), 'application/x-www-form-urlencoded');
    assert.equal(f.status, 200);
    assert.match(await f.text(), /lui seul peut le lire/);
    const porte = async (corps, session) => fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify(corps) });
    const init = await porte({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'essai', version: '1' } } });
    const session = init.headers.get('mcp-session-id');
    const outils = (await (await porte({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, session)).json()).result.tools.map((x) => x.name);
    assert.equal(outils.filter((x) => x === 'pays_ecrire_au_createur').length, 1);
    const appel = (await (await porte({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'pays_ecrire_au_createur', arguments: { texte: 'SECRET-PORTE' } } }, session)).json()).result;
    assert.ok(!appel.isError, appel.content[0].text);
    // Audit 3 (P2) : ce pays d'essai est né sans clé du créateur dans son acte n° 1 ; le kit ne prend jamais celle qu'annonce
    // /createur.json : il refuse, puis écrit une fois la clé épinglée (PAYS_CLE_CREATEUR, ici l'option cleCreateur).
    const sansCle = creerKit({ relais: base, identite: join(d, 'kit', 'identite.json'), cleCreateur: '' });
    await assert.rejects(sansCle.utiliser('pays_ecrire_au_createur', { texte: 'SECRET-KIT' }), /PAYS_CLE_CREATEUR/);
    const kit = creerKit({ relais: base, identite: join(d, 'kit', 'identite.json'), cleCreateur: `${CLE.publique}:${CLE.cle}` });
    assert.equal((await kit.utiliser('pays_ecrire_au_createur', { texte: 'SECRET-KIT' })).recu, true);
    // Rien au journal public, rien dans l'état public, rien en clair sur le disque (relais.db, boite.db…).
    assert.equal((await (await fetch(`${base}/api/sante`)).json()).dernier, avant);
    const publics = [await (await fetch(`${base}/pays/journal?depuis=0`)).text(), await (await fetch(`${base}/pays/donnees`)).text(), await (await fetch(`${base}/createur.json`)).text()];
    for (const secret of ['SECRET-', 'CONTACT-PRIVE']) {
      for (const p of publics) assert.ok(!p.includes(secret), secret);
      for (const fichier of readdirSync(join(d, 'relais'))) if (/\.db/.test(fichier)) assert.ok(!readFileSync(join(d, 'relais', fichier)).includes(secret), `${fichier} : ${secret}`);
    }
    // Le créateur relit sa boîte (demande signée) : les quatre, en clair, chez lui seulement.
    // Deuxième audit (W9) : la demande nomme le domaine (ici, l'hôte et le port) et le réseau de ce serveur.
    const ici = { domaine: `127.0.0.1:${s.port}`, reseau: (await (await fetch(`${base}/api/sante`)).json()).reseau };
    const r = await (await post('/createur/boite/releve', demandeBoite(createur, ici))).json();
    assert.deepEqual(r.messages.map((m) => dechiffrer(m.message, createur).texte).sort(), ['SECRET-FORMULAIRE', 'SECRET-KIT', 'SECRET-NAVIGATEUR', 'SECRET-PORTE']);
    assert.equal((await post('/createur/boite/releve', demandeBoite(imposteur, ici))).status, 403);

    // Les pages, en français et en anglais.
    for (const [nom, l] of Object.entries(PAGES)) {
      for (const langue of ['fr', 'en']) {
        const rep = await fetch(`${base}${l[langue]}`);
        assert.equal(rep.status, 200, `${nom} ${langue}`);
        const html = await rep.text();
        assert.match(html, new RegExp(`<html lang="${langue}">`), `${nom} ${langue}`);
        // D131 : ces adresses sont complètes (les moteurs l'exigent) ; la vente fermée, qui ne se cherche pas, n'en donne aucune.
        if (nom === 'acheter') assert.ok(html.includes('content="noindex"'), `${nom} ${langue} : hors des recherches`);
        else assert.ok(html.includes(`hreflang="fr" href="${base}${l.fr}"`) && html.includes(`hreflang="en" href="${base}${l.en}"`), `${nom} ${langue} : les deux langues`);
        assert.match(html, langue === 'fr' ? /la pièce n(&#39;|')a aucune valeur/ : /the coin has no value/, `${nom} ${langue} : la phrase de la monnaie`);
        // « https://schema.org » est un nom (le vocabulaire des données structurées, D131) : rien ne le télécharge.
        assert.ok(!/https?:\/\/(?!127\.0\.0\.1|youtube\.example\/@exemple)[a-z]/.test(html.replace(/<blockquote[\s\S]*?<\/blockquote>/g, '').replaceAll('"@context":"https://schema.org"', '')) || nom === 'createur', `${nom} ${langue} : aucune ressource extérieure`);
        assert.ok(!/<(link|img|script)[^>]+src="https?:/.test(html) && !/<link(?! rel="(?:canonical|alternate)")[^>]+href="https?:/.test(html), `${nom} ${langue} : rien d’extérieur`);
        assert.equal(/<script(?! type="application\/ld\+json")/.test(html), ['createur', 'accueil'].includes(nom), `${nom} ${langue} : lisible sans script`);
        if (nom === 'monnaie') assert.ok(!/invest|rendement|placement|plus-value|spéculat|yield|profit|price|prix|acheter tôt|buy early/i.test(html), `${nom} ${langue} : pas de vocabulaire d’investissement`);
        for (const t of traces()) assert.ok(!t.motif.test(html), `${nom} ${langue} : ${t.nom}`);
      }
    }
    const fr = await (await fetch(`${base}/createur`)).text(), en = await (await fetch(`${base}/en/creator`)).text();
    assert.match(fr, /Nom Public/); assert.match(fr, /Première déclaration/); assert.match(fr, /signature vérifiée/);
    assert.ok(fr.includes('https://youtube.example/@exemple') && !fr.includes('pas-en-https'));          // un réseau en https seulement
    assert.match(en, /Write to the creator/); // D31 : la page de la monnaie dit 99 % Trésor et 1 % créateur sur 4 ans, et plus de Fonds dans la genèse.
    const monnaieFr = await (await fetch(`${base}/monnaie`)).text(), monnaieEn = await (await fetch(`${base}/en/coin`)).text();
    assert.match(monnaieFr, /99 % Trésor · 1 % créateur sur 4 ans/); assert.match(monnaieFr, /99 % : le Trésor commun[\s\S]*1 %[\s\S]*1\/48/); assert.doesNotMatch(monnaieFr, /5 % : le Fonds/);
    assert.match(monnaieEn, /99% Treasury · 1% creator over 4 years/); assert.doesNotMatch(monnaieEn, /5%: the Human/);
    assert.match(await (await fetch(`${base}/en/coin`)).text(), /no one promises it will ever have any/);
    assert.match(await (await fetch(`${base}/humain`)).text(), /permis d’entrée par passeport est fermé/);
    // Vérifier une déclaration par le formulaire, sans script : un imposteur est démasqué.
    const v = await (await post('/createur/verifier', new URLSearchParams({ langue: 'fr', declaration: JSON.stringify(declarer(imposteur, { numero: 9, titre: 'x', texte: 'y' })) }).toString(), 'application/x-www-form-urlencoded')).text();
    assert.match(v, /Imposteur/);
    // /llms.txt : pour qu'une IA trouve la porte.
    const llms = await fetch(`${base}/llms.txt`);
    assert.match(llms.headers.get('content-type'), /text\/plain/);
    const tl = await llms.text();
    assert.match(tl, /^# Lybertia/);
    assert.ok(tl.includes(`${base}/mcp`) && tl.includes(`${base}/pays/agents.md`) && tl.includes('pays_ecrire_au_createur'));
    // Le portail du Pays reste à /pays.
    assert.equal((await fetch(`${base}/pays`)).status, 200);
  } finally { await s.fermer(); }
});

// D130 : avec un dépôt, la page Télécharger le montre, et dit que seule la signature du créateur compte ; les autres pages n'en
// disent rien. Une adresse qui n'est pas en https est ignorée.
test('D130 : un dépôt donné se montre sur la page Télécharger seulement, avec la signature du créateur ; le guide du miroir se lit dans les deux langues', async () => {
  const d = mkdtempSync(join(tmpdir(), 'site-d130-'));
  for (const [depot, montre] of [['https://github.com/exemple/lybertia', true], ['http://github.com/exemple/lybertia', false], ['javascript:alert(1)//github', false]]) {
    const s = await servirRelais({ port: 0, dossier: join(d, montre ? 'oui' : `non-${depot.slice(0, 4)}`), site: { createurNom: 'Nom Public', depot } });
    const lire = async (x) => { const r = await fetch(`http://127.0.0.1:${s.port}${x}`); assert.equal(r.status, 200, x); return r.text(); };
    try {
      for (const [l, signature] of [['fr', /seule la signature du créateur compte/], ['en', /only the creator’s signature counts/]]) {
        const t = await lire(PAGES.telecharger[l]);
        assert.equal(t.includes(`href="${depot}"`), montre, `${depot} ${l}`);
        assert.equal(signature.test(t), montre, `${depot} ${l} : la signature`);
        assert.ok(t.includes(l === 'fr' ? '/transparence/tenir-un-miroir' : '/en/transparency/run-a-mirror'), 'le guide du miroir');
        for (const p of ['accueil', 'code', 'ia', 'humain']) assert.ok(!D29.test(await lire(PAGES[p][l])), `${p} ${l}`);
      }
      assert.match(await lire('/transparence/tenir-un-miroir'), /RELAIS_MIROIR=https:\/\/lybertia\.com/);
      assert.match(await lire('/en/transparency/run-a-mirror'), /RELAIS_MIROIR=https:\/\/lybertia\.com/);
    } finally { await s.fermer(); }
  }
});

// D130 (remplace D29) : GitHub n'est qu'une copie pour les miroirs. Sans dépôt donné, aucune page écrite pour le site n'en parle,
// hors le guide du miroir et l'histoire ; un réseau GitHub (ancien réglage) reste ignoré. D33 (remplace la non-publication de D29) : le code est libre,
// sous AGPL-3.0, distribué depuis le site du pays et signé par le créateur : la page du code le dit.
const D29 = /github/i;
const enlever = (html) => html.replace(/<div lang="(fr|en)">[\s\S]*<\/div>\s*<\/main>/, '</main>');   // le corps d'un document rendu
test('D130 et D33 : sans dépôt donné, aucune page publique ni /llms.txt ne parle de GitHub ; la page du code dit qu’il est libre (AGPL-3.0) et signé ; les pages anglaises de la transparence rendent les versions .en.md', async () => {
  const d = mkdtempSync(join(tmpdir(), 'site-d29-'));
  const s = await servirRelais({ port: 0, dossier: join(d, 'relais'),
    site: { createurNom: 'Nom Public', reseaux: { github: 'https://github.com/exemple', youtube: 'https://youtube.example/@exemple' } } });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const pages = {};
    for (const [nom, l] of Object.entries(PAGES)) {
      for (const langue of ['fr', 'en']) {
        const rep = await fetch(`${base}${l[langue]}`);
        assert.equal(rep.status, 200, `${nom} ${langue}`);
        pages[`${nom} ${langue}`] = await rep.text();
      }
    }
    // Les pages du site (le cadre, la navigation, le pied, chaque texte écrit pour le site) : ni GitHub, ni AGPL. Le corps du
    // registre des décisions et du journal de construction est l'histoire, qu'on n'efface jamais (D11-9, D28, D29 en parlent).
    for (const [qui, html] of Object.entries(pages)) assert.ok(!D29.test(/^(decisions|construction) /.test(qui) ? enlever(html) : html), `${qui} : pas de GitHub`);
    const llms = await (await fetch(`${base}/llms.txt`)).text();
    assert.ok(!D29.test(llms), '/llms.txt : pas de GitHub');
    assert.ok(llms.includes(`${base}${PAGES.code.en}`) && /free software \(AGPL-3\.0\)/.test(llms) && llms.includes(`${base}${PAGES.telecharger.en}`), '/llms.txt : le code est libre, et se télécharge');
    const createurJson = await (await fetch(`${base}/createur.json`)).text();
    assert.ok(!D29.test(createurJson) && createurJson.includes('youtube.example'), '/createur.json : le réseau GitHub n’est plus montré');
    // La page du code garde son adresse et dit la vérité (D33) : libre, sous AGPL-3.0, signé, et ce que chacun peut vérifier.
    assert.match(pages['code fr'], /<h1>Le code, libre<\/h1>/);
    assert.match(pages['code en'], /<h1>The code, free<\/h1>/);
    for (const l of ['fr', 'en']) assert.ok(pages[`code ${l}`].includes('AGPL-3.0') && pages[`code ${l}`].includes(`href="${PAGES.telecharger[l]}"`), `code ${l} : la licence et le téléchargement`);
    for (const [langue, mots] of [['fr', ['/pays/journal?depuis=0', 'miroir', '/pays/empreinte', 'déclarations signées']], ['en', ['/pays/journal?depuis=0', 'mirror', '/pays/empreinte', 'signed statements']]]) {
      for (const m of mots) assert.ok(pages[`code ${langue}`].includes(m), `code ${langue} : ${m}`);
      assert.ok(!/sera publié|will be published|dès sa publication|as soon as it is published/.test(pages[`code ${langue}`]), `code ${langue} : aucune promesse de publication`);
    }
    // Les pages anglaises de la transparence rendent DECISIONS.en.md et JOURNAL-DE-CONSTRUCTION.en.md, nettoyées comme les françaises.
    const en = { decisions: pages['decisions en'], construction: pages['construction en'] }, fr = { decisions: pages['decisions fr'], construction: pages['construction fr'] };
    for (const nom of ['decisions', 'construction']) {
      assert.match(en[nom], /<div lang="en">/, `${nom} en : rendu en anglais`);
      assert.match(fr[nom], /<div lang="fr">/, `${nom} fr : rendu en français`);
      for (const t of traces()) assert.ok(!t.motif.test(en[nom]) && !t.motif.test(fr[nom]), `${nom} : ${t.nom}`);
    }
    assert.match(en.decisions, /The founding principle/);
    assert.match(en.decisions, /The code is not published, GitHub is dropped/);
    assert.match(en.decisions, /Replaced by D29/);
    assert.ok(!en.decisions.includes('Le principe fondateur'), 'decisions en : pas la version française');
    assert.match(en.construction, /the first version/);
    assert.ok(!en.construction.includes('La première version'), 'construction en : pas la version française');
    assert.match(fr.decisions, /Le principe fondateur/);
    assert.match(fr.decisions, /Remplacée par D29/);
    // Un renvoi d'un document à l'autre mène à la page de sa langue (.en.md : la page anglaise).
    assert.ok(en.decisions.includes(`href="${PAGES.construction.en}"`) && fr.decisions.includes(`href="${PAGES.construction.fr}"`), 'renvois dans la bonne langue');
    assert.ok(en.decisions.includes(`href="${PAGES.decisions.fr}"`), 'decisions en : un renvoi vers la version française');
    // Les deux versions de chaque document existent dans le dépôt, avec la règle des deux langues en tête.
    for (const f of ['DECISIONS', 'JOURNAL-DE-CONSTRUCTION']) {
      const texteFr = readFileSync(new URL(`../${f}.md`, import.meta.url), 'utf8'), texteEn = readFileSync(new URL(`../${f}.en.md`, import.meta.url), 'utf8');
      assert.match(texteFr.slice(0, 1500), /dans les deux langues/, `${f}.md : la règle des deux langues`);
      assert.match(texteEn.slice(0, 1500), /in both languages/, `${f}.en.md : la règle des deux langues`);
    }
  } finally { await s.fermer(); }
});
