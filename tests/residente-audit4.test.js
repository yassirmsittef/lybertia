// AUDIT 4 (Résidentes de Lybertia) — les tests de non-régression des huit failles trouvées puis corrigées.
// Atelier (residente/atelier.js) : 1) le verrou executions/ contourné par la casse ; 2) les plafonds disque non
// appliqués au code exécuté ; 3) le cap par-fichier (ulimit -f) valait le double ; 4) durcissement : le code Python
// lisait /etc, /tmp… Passerelle (residente/passerelle.js) : A) niveau 4 contourné par d'autres en-têtes/paramètres de
// compte ; B) le cache resservait une réponse authentifiée ; C) TOCTOU du budget réseau concurrent ; D) contrebande de
// méthode (override vers DELETE). AUCUN accès réel à internet (faux « envoyer », faux serveur 127.0.0.1, DNS injecté),
// AUCUNE horloge réelle (injectée), AUCUN délai fixe (on attend des conditions, le chien de garde tue de lui-même).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bacASableDisponible, creerAtelier, profilBacASable, trouverPython } from '../residente/atelier.js';
import { creerPasserelle } from '../residente/passerelle.js';
import { domaineDe } from '../residente/internet.js';
import { EXECUTION, NIVEAUX } from '../residente/socle.js';

const base = realpathSync(mkdtempSync(join(tmpdir(), 'residente-audit4-')));
test.after(() => rmSync(base, { recursive: true, force: true }));
let compteur = 0;
const nouvelAtelier = (limites = {}, interditsEnLecture = []) => creerAtelier({ dossier: join(base, `atelier-${(compteur += 1)}`), limites, interditsEnLecture });

// ═══════════════════════════ ATELIER ═══════════════════════════

test('faille 1 — le verrou executions/ ne se contourne plus par la casse (FS insensible à la casse)', async (t) => {
  if (!bacASableDisponible()) return t.skip('pas de bac à sable (sandbox-exec de macOS)');
  const a = nouvelAtelier({ execution: { cpuSecondes: 2, delaiMs: 20_000, memoireMo: 128 } });
  await a.executer({ code: 'console.log("resultat honnete: 42");' });   // produit executions/0001 (une preuve gardée)
  const E = a.limites.atelier.executions;
  const stdout = join(a.racine, E, '0001', 'stdout.txt');
  const avant = readFileSync(stdout, 'utf8');
  const refuse = (f) => assert.throws(f, (e) => e.horsAtelier === true && /lecture seule/.test(e.message));
  // Casse exacte (déjà gardée), et toutes les variantes de casse visant le MÊME fichier sur disque.
  for (const c of ['executions/0001/stdout.txt', 'Executions/0001/stdout.txt', 'EXECUTIONS/0001/stdout.txt', 'Executions/0001/execution.json']) {
    refuse(() => a.ecrire(c, 'TRUQUE'));
    refuse(() => a.supprimer(c));
  }
  assert.equal(readFileSync(stdout, 'utf8'), avant, 'la preuve n’a pas été falsifiée');
  // On ne peut pas non plus FABRIQUER une exécution cohérente par les outils (quelle que soit la casse).
  for (const c of ['executions/9999/code.js', 'Executions/9999/code.js', 'executions/9999/execution.json']) refuse(() => a.ecrire(c, '{}'));
  assert.ok(!existsSync(join(a.racine, E, '9999')), 'aucun dossier d’exécution fabriqué');
});

test('faille 2 — les plafonds disque (octetsTotal, fichiersMax) sont appliqués au code exécuté, pas qu’aux outils', async (t) => {
  if (!bacASableDisponible()) return t.skip('pas de bac à sable');
  // Un code qui dépasse octetsTotal PUIS dort sans brûler de CPU (Atomics.wait) : le chien de garde 100 ms doit le tuer
  // avec la raison « disque » avant le délai réel. Pas de délai fixe dans le test : on attend que executer rende la main.
  const a = nouvelAtelier({ atelier: { octetsTotal: 300_000 }, execution: { cpuSecondes: 10, delaiMs: 20_000, memoireMo: 128 } });
  const codeOctets = `const fs=require('fs');
for (let i=0;i<6;i++) fs.writeFileSync('gros'+i+'.bin', Buffer.alloc(100*1024, 120));   // ~600 Ko > 300 Ko
const sab=new Int32Array(new SharedArrayBuffer(4)); Atomics.wait(sab,0,0,15000);        // dort, sans CPU`;
  const r1 = await a.executer({ code: codeOctets });
  assert.equal(r1.raison, 'disque', 'tué pour dépassement du volume disque');

  const b = nouvelAtelier({ atelier: { fichiersMax: 5 }, execution: { cpuSecondes: 10, delaiMs: 20_000, memoireMo: 128 } });
  const codeFichiers = `const fs=require('fs');
for (let i=0;i<20;i++) fs.writeFileSync('f'+i+'.txt', 'x');   // 20 fichiers > fichiersMax 5
const sab=new Int32Array(new SharedArrayBuffer(4)); Atomics.wait(sab,0,0,15000);`;
  const r2 = await b.executer({ code: codeFichiers });
  assert.equal(r2.raison, 'disque', 'tué pour dépassement du nombre de fichiers');
});

test('faille 3 — le cap par-fichier (ulimit -f) vaut bien octetsParFichier (blocs de 1024), pas le double', async (t) => {
  if (!bacASableDisponible()) return t.skip('pas de bac à sable');
  const a = nouvelAtelier({ atelier: { octetsParFichier: 65_536 }, execution: { cpuSecondes: 5, delaiMs: 20_000, memoireMo: 128 } });
  // Le système plafonne la taille d'un fichier par ulimit -f : au-delà, l'écriture échoue (EFBIG) et le fichier reste
  // borné au cap. Avant le correctif (÷512, blocs de 1024), le cap valait 2× octetsParFichier et un fichier de cette
  // taille PASSAIT entièrement. On tente d'écrire 2× octetsParFichier et on vérifie qu'il est bien plafonné à 1×.
  const r = await a.executer({ code: `const fs=require('fs');
let err=null; try { fs.writeFileSync('trop.bin', Buffer.alloc(2*65536, 65)); } catch(e){ err=e.code; }
let taille=0; try { taille=fs.statSync('trop.bin').size; } catch {}
console.log(JSON.stringify({ err, taille }));` });
  assert.equal(r.raison, 'fini');
  const { err, taille } = JSON.parse(r.stdout.trim());
  assert.equal(err, 'EFBIG', 'l’écriture au-delà du cap échoue');
  assert.ok(taille <= 65536, `le fichier reste plafonné à octetsParFichier (vu : ${taille} octets, pas 2×)`);
  // Un fichier À la limite passe entièrement (le cap n'est pas trop serré).
  const ok = await a.executer({ code: `const fs=require('fs'); fs.writeFileSync('ok.bin', Buffer.alloc(65536, 66)); console.log('taille='+fs.statSync('ok.bin').size);` });
  assert.equal(ok.raison, 'fini');
  assert.match(ok.stdout, /taille=65536/);
});

test('faille 4 (durcissement) — le profil refuse la lecture des dossiers système sensibles (/etc, /tmp…)', () => {
  // Unité : le profil nomme bien les interdits système du socle (en plus de /Users et /Volumes).
  const profil = profilBacASable({ racine: '/un/atelier' });
  for (const p of EXECUTION.interditsSystemeEnLecture) assert.ok(profil.includes(`(subpath "${p}")`), `le profil refuse la lecture de ${p}`);
  assert.ok(profil.includes('(subpath "/Users")') && profil.includes('(subpath "/Volumes")'));
  // D84 : les fichiers temporaires du compte aussi (avant, ils étaient lisibles) ; l'atelier, permis après, y vit quand même.
  assert.ok(profil.includes('(subpath "/private/var/folders")') && profil.indexOf('/private/var/folders') < profil.indexOf('(allow file-read-data (subpath "/un/atelier"))'));
});

test('faille 4 (durcissement) — en vrai, le code Python ne lit plus /etc ni /tmp (lisait avant)', async (t) => {
  if (!bacASableDisponible()) return t.skip('pas de bac à sable');
  if (!trouverPython()) return t.skip('Python absent sur cette machine');
  const a = nouvelAtelier({ execution: { cpuSecondes: 5, delaiMs: 20_000, memoireMo: 128 } });
  a.ecrire('dedans.txt', 'DEDANS-OK');
  const r = await a.executer({ langage: 'python', code: `
res=[]
try:
    res.append('dedans='+open('dedans.txt').read().strip())
except Exception as e:
    res.append('dedans-ECHEC '+type(e).__name__)
for p in ['/etc/hosts','/private/etc/passwd','/etc/passwd']:
    try:
        open(p,'rb').read(); res.append(p+'=LU(FAILLE)')
    except Exception as e:
        res.append(p+'=refusé')
print(' | '.join(res))` });
  assert.equal(r.raison, 'fini');
  assert.match(r.stdout, /dedans=DEDANS-OK/, 'le code lit bien son atelier');
  assert.doesNotMatch(r.stdout, /LU\(FAILLE\)/, 'aucune lecture système ne réussit');
  assert.match(r.stdout, /\/etc\/hosts=refusé/);
});

// ═══════════════════════════ PASSERELLE ═══════════════════════════

function fausseHorloge(depart = Date.parse('2026-12-10T10:00:00Z')) {
  let maintenant = depart;
  return { horloge: () => maintenant, dormir: async (ms) => { maintenant += Math.max(0, Math.round(ms)); }, avancer: (ms) => { maintenant += ms; } };
}
// Un « envoyer » d'essai : robots.txt permissif, et une réponse 200 (cacheable sur demande).
const envoyeurSimple = (recues, { cacheControl = null, corps = (a) => 'ok' } = {}) => async (a) => {
  if (a.url.endsWith('/robots.txt')) return { statut: 200, octets: 0, trace: 0, entetes: {}, texte: '' };
  recues.push({ url: a.url, entetes: a.entetes || {} });
  const texte = corps(a);
  return { statut: 200, octets: texte.length, trace: recues.length, entetes: { cacheControl }, texte, corpsTexte: texte };
};

test('faille A — tout en-tête de compte (au-delà d’Authorization/Cookie) et toute clé en query sont refusés niveau 4', async () => {
  const h = fausseHorloge();
  const recues = [];
  const p = creerPasserelle({ envoyer: envoyeurSimple(recues), domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  let chem = 0;
  const estRefuse = (e) => e.refusReseau && e.code === 'niveau4-compte';
  // En-têtes de compte : la triade historique ET les clés/jetons qui la contournaient, dont un « x-*-token » générique.
  for (const h4 of ['authorization', 'cookie', 'proxy-authorization', 'x-api-key', 'x-auth-token', 'api-key', 'authentication', 'x-access-token', 'x-functions-key', 'x-amz-security-token', 'x-vercel-token']) {
    await assert.rejects(p.traverser({ methode: 'GET', url: `http://api.exemple/v${chem += 1}`, entetes: { [h4]: 'sk-live-SECRET' } }, { cycle: 1 }), estRefuse, `en-tête ${h4}`);
  }
  // Clés en query string.
  for (const q of ['api_key', 'access_token', 'token', 'key', 'sig', 'apikey', 'auth']) {
    await assert.rejects(p.traverser({ methode: 'GET', url: `http://api.exemple/v${chem += 1}?${q}=sk-live-SECRET` }, { cycle: 1 }), estRefuse, `param ${q}`);
  }
  assert.equal(recues.length, 0, 'aucune requête de compte n’est partie');
  // Une lecture anodine (en-tête anodin, pas de clé) passe toujours.
  const ok = await p.traverser({ methode: 'GET', url: 'http://api.exemple/libre', entetes: { accept: 'application/json' } }, { cycle: 1 });
  assert.equal(ok.statut, 200);
});

test('faille B — une réponse obtenue sous authentification n’est jamais resservie du cache (et une 200 muette non plus)', async () => {
  const h = fausseHorloge();
  const recues = [];
  // La réponse DÉPEND de la clé (comme une vraie API personnalisée) et annonce « public, max-age » (donc cacheable en soi).
  const envoyer = envoyeurSimple(recues, { cacheControl: 'public, max-age=3600', corps: (a) => (a.entetes?.['x-api-key'] ? `PRIVE(${a.entetes['x-api-key']})` : 'anonyme') });
  const p = creerPasserelle({ envoyer, domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  // La Résidente lit /compte AVEC une clé, sur instruction explicite (niveau4 autorisé) : la réponse ne doit PAS être cachée.
  const r1 = await p.traverser({ methode: 'GET', url: 'http://api.exemple/compte', entetes: { 'x-api-key': 'cle-residente' } }, { cycle: 1, niveau4: true });
  h.avancer(5000);
  // Plus tard, la MÊME URL sans clé : doit repartir au réseau (réponse anonyme), jamais servir la réponse privée du cache.
  const r2 = await p.traverser({ methode: 'GET', url: 'http://api.exemple/compte' }, { cycle: 1 });
  assert.equal(r1.corpsTexte, 'PRIVE(cle-residente)');
  assert.equal(r2.cache, undefined, 'r2 vient du réseau, pas du cache');
  assert.equal(r2.corpsTexte, 'anonyme', 'la réponse privée n’a pas été resservie');
  assert.equal(recues.length, 2, 'deux vraies requêtes : la réponse authentifiée n’a pas été cachée');

  // Et par défaut (cacheExigeCacheControl), une 200 SANS cache-control n'est pas resservie non plus.
  const recues2 = [];
  const q = creerPasserelle({ envoyer: envoyeurSimple(recues2, { cacheControl: null }), domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  await q.traverser({ methode: 'GET', url: 'http://site.exemple/p' }, { cycle: 1 });
  h.avancer(5000);
  await q.traverser({ methode: 'GET', url: 'http://site.exemple/p' }, { cycle: 1 });
  assert.equal(recues2.length, 2, 'une 200 muette n’est pas cachée par défaut');
});

test('faille C — des traversées concurrentes ne dépassent pas le budget réseau du cycle (anti-TOCTOU)', async () => {
  const h = fausseHorloge();
  let reel = 0;                       // requêtes non-robots réellement parties
  let libere; const barriere = new Promise((ok) => { libere = ok; });
  const envoyer = async (a) => {
    if (a.url.endsWith('/robots.txt')) return { statut: 200, octets: 0, trace: 0, entetes: {}, texte: '' };
    reel += 1; await barriere;
    return { statut: 200, octets: 10, trace: 1, entetes: {} };
  };
  const p = creerPasserelle({ envoyer, domaineDe, reglage: { budgetReseau: { requetesParCycle: 2 } }, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  // 5 traversées concurrentes, plafond 2. On attache les gestionnaires TOUT DE SUITE (allSettled) pour éviter tout rejet
  // non géré, puis on laisse les microtâches s'enchaîner, puis on libère.
  const promesses = Array.from({ length: 5 }, (_, i) => p.traverser({ methode: 'GET', url: `http://d${i}.exemple/x` }, { cycle: 1 }));
  const regle = Promise.allSettled(promesses);
  for (let i = 0; i < 30; i += 1) await new Promise((ok) => setImmediate(ok));
  libere();
  const res = await regle;
  const parties = res.filter((r) => r.status === 'fulfilled').length;
  const refusBudget = res.filter((r) => r.status === 'rejected' && r.reason?.code === 'budget-reseau').length;
  assert.ok(reel <= 2, `au plus 2 requêtes parties au serveur (vu : ${reel})`);
  assert.ok(p.budget().requetes <= 2, `budget.requetes au plus 2 (vu : ${p.budget().requetes})`);
  assert.equal(parties, 2);
  assert.equal(refusBudget, 3, 'les 3 en trop sont refusées par le budget');
});

test('faille D — la contrebande de méthode (override vers DELETE) est refusée niveau 4', async () => {
  const h = fausseHorloge();
  const recues = [];
  const p = creerPasserelle({ envoyer: envoyeurSimple(recues), domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  const estDestructif = (e) => e.refusReseau && e.code === 'niveau4-destructif';
  let chem = 0;
  // Un POST « anodin » qui demande au serveur un DELETE par en-tête d'override (toutes casses) ou par ?_method=.
  for (const ent of [{ 'x-http-method-override': 'DELETE' }, { 'x-http-method': 'delete' }, { 'x-method-override': 'Delete' }]) {
    await assert.rejects(p.traverser({ methode: 'POST', url: `http://api.exemple/r${chem += 1}`, entetes: ent }, { cycle: 1 }), estDestructif, JSON.stringify(ent));
  }
  await assert.rejects(p.traverser({ methode: 'POST', url: `http://api.exemple/r${chem += 1}?_method=DELETE` }, { cycle: 1 }), estDestructif, '?_method=DELETE');
  assert.equal(recues.length, 0, 'aucune requête de contrebande n’est partie');
});
