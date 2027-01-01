// LA PASSERELLE DE SORTIE UNIQUE DES RÉSIDENTES (D43, residente/passerelle.js). AUCUN accès réel à internet, AUCUN délai
// réel : un « envoyer » d'essai (un faux chemin protégé) ou un faux serveur sur 127.0.0.1, une horloge injectée, et un
// « dormir » qui AVANCE l'horloge au lieu d'attendre. On vérifie, une obligation par test : le canari (tout passe), le
// seau à jetons (l'espacement), le coupe-circuit, Retry-After (secondes et date), le cache, le budget réseau du cycle, un
// comportement offensif refusé avec un motif factuel, robots.txt respecté, et — statiquement — qu'AUCUN fetch ne fuit hors
// de la passerelle dans residente/ (sauf le moteur local et le Relais).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerPasserelle, analyserRobots } from '../residente/passerelle.js';
import { creerInternet, domaineDe } from '../residente/internet.js';
import { creerTrace, signataireDe } from '../residente/trace.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { formesSecretes, contientSecret } from '../residente/coffre.js';
import { BUDGET_RESEAU, DOCTRINE_RESEAU, JOURNAL_RESEAU, NIVEAUX, PASSERELLE, resserrerPasserelle } from '../residente/socle.js';

// ——— Une horloge et un « dormir » injectés : aucun temps réel ne passe ———
function fausseHorloge(depart = Date.parse('2026-12-10T10:00:00Z')) {
  let maintenant = depart;
  return { horloge: () => maintenant, dormir: async (ms) => { maintenant += Math.max(0, Math.round(ms)); }, avancer: (ms) => { maintenant += ms; }, lire: () => maintenant };
}
// Une trace d'essai minimale : la passerelle n'y écrit que ses propres refus.
const fausseTrace = () => { const e = []; return { entrees: e, ecrire: (x) => { e.push(x); return x; } }; };

// ═══════════════════════════ Les six obligations, avec un « envoyer » d'essai ═══════════════════════════

test('canari : 20 ressources publiques traversent la passerelle, toutes servies, sans blocage', async () => {
  const h = fausseHorloge();
  const appels = [];
  const envoyer = async (a) => { appels.push(a.url); return { statut: 200, octets: 100, trace: appels.length, entetes: {}, texte: a.url.endsWith('/robots.txt') ? '' : 'ok' }; };
  const p = creerPasserelle({ envoyer, domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  const servies = [];
  for (let i = 1; i <= 20; i += 1) servies.push(await p.traverser({ methode: 'GET', url: `http://site${i}.exemple/page` }));
  assert.ok(servies.every((r) => r.statut === 200), 'toutes servies');
  const journal = p.journal().filter((e) => e.genre === 'requete');
  assert.equal(journal.length, 20);
  assert.equal(p.journal().filter((e) => e.genre === 'refus').length, 0, 'aucun refus');
});

test('seau à jetons : deux appels au même domaine sont espacés d’au moins l’intervalle réglé', async () => {
  const h = fausseHorloge();
  const envoyer = async (a) => ({ statut: 200, octets: 10, trace: 1, entetes: {}, texte: a.url.endsWith('/robots.txt') ? '' : 'ok' });
  const p = creerPasserelle({ envoyer, domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  await p.traverser({ methode: 'GET', url: 'http://un.exemple/a' });
  await p.traverser({ methode: 'GET', url: 'http://un.exemple/b' });
  const [e1, e2] = p.journal().filter((e) => e.genre === 'requete');
  assert.ok(e2.le - e1.le >= NIVEAUX.n1.debitParDomaineMs, `espacés d’au moins ${NIVEAUX.n1.debitParDomaineMs} ms`);
});

test('coupe-circuit : 3 statuts d’échec serveur → pause (refus factuel), puis demi-ouvert, puis refermé au premier succès', async () => {
  const h = fausseHorloge();
  const tr = fausseTrace();
  let enPanne = true;
  const envoyer = async (a) => (a.url.endsWith('/robots.txt') ? { statut: 200, octets: 0, trace: 0, entetes: {}, texte: '' } : { statut: enPanne ? 500 : 200, octets: 10, trace: 1, entetes: {} });
  const p = creerPasserelle({ envoyer, domaineDe, trace: tr, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  const r1 = await p.traverser({ methode: 'GET', url: 'http://panne.exemple/x' });  // 3 tentatives 500 → coupe-circuit ouvert
  assert.equal(r1.statut, 500);
  assert.equal(p.etatCircuit('panne.exemple'), 'ouvert');
  await assert.rejects(p.traverser({ methode: 'GET', url: 'http://panne.exemple/y' }), (e) => e.refusReseau && e.code === 'coupe-circuit');
  assert.ok(tr.entrees.some((x) => x.raison === 'coupe-circuit'), 'le refus est relié à la trace signée');
  h.avancer(PASSERELLE.coupeCircuitPauseMs);        // la pause s’écoule → demi-ouvert
  assert.equal(p.etatCircuit('panne.exemple'), 'demi');
  enPanne = false;
  const r2 = await p.traverser({ methode: 'GET', url: 'http://panne.exemple/z' });
  assert.equal(r2.statut, 200);
  assert.equal(p.etatCircuit('panne.exemple'), 'ferme', 'refermé au premier succès');
});

test('Retry-After respecté strictement : en secondes et en date HTTP (sans compter pour le coupe-circuit)', async () => {
  for (const [statut, entete, attendu] of [[429, '2', 2000], [503, null, null]]) {
    const h = fausseHorloge();
    const retryApres = entete ?? new Date(h.lire() + 3000).toUTCString();
    let premier = true;
    const envoyer = async (a) => {
      if (a.url.endsWith('/robots.txt')) return { statut: 200, octets: 0, trace: 0, entetes: {}, texte: '' };
      if (premier) { premier = false; return { statut, octets: 0, trace: 1, entetes: { retryAfter: retryApres } }; }
      return { statut: 200, octets: 10, trace: 2, entetes: {} };
    };
    const p = creerPasserelle({ envoyer, domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
    const avant = h.lire();
    const r = await p.traverser({ methode: 'GET', url: 'http://lent.exemple/a' });
    assert.equal(r.statut, 200);
    const attente = h.lire() - avant;
    if (attendu != null) assert.equal(attente, attendu, 'Retry-After en secondes respecté strictement');
    else assert.ok(attente >= 2500 && attente <= 3500, `Retry-After en date respecté (~3 s), vu ${attente} ms`);
    assert.equal(p.etatCircuit('lent.exemple'), 'ferme', '429/503 ne comptent pas pour le coupe-circuit');
  }
});

test('cache 24 h : deux GET identiques → une seule requête réseau, la seconde servie du cache (sauf no-store)', async () => {
  const h = fausseHorloge();
  const reels = [];
  const envoyer = async (a) => {
    if (a.url.endsWith('/robots.txt')) return { statut: 200, octets: 0, trace: 0, entetes: {}, texte: '' };
    reels.push(a.url);
    // Depuis l'audit 4 (faille B), le cache par défaut n'accepte qu'une 200 EXPLICITEMENT cacheable
    // (PASSERELLE.cacheExigeCacheControl) : la page cacheable annonce donc « public, max-age » ; /direct reste no-store.
    return { statut: 200, octets: 10, trace: reels.length, entetes: { cacheControl: a.url.includes('/direct') ? 'no-store' : 'public, max-age=3600' } };
  };
  const p = creerPasserelle({ envoyer, domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  const a = await p.traverser({ methode: 'GET', url: 'http://cache.exemple/page?b=2&a=1' });
  const b = await p.traverser({ methode: 'GET', url: 'http://cache.exemple/page?a=1&b=2' });   // même URL normalisée
  assert.equal(reels.filter((u) => u.includes('/page')).length, 1, 'une seule requête réseau');
  assert.equal(a.cache, undefined);
  assert.equal(b.cache, true);
  assert.ok(p.journal().some((e) => e.genre === 'cache'));
  // no-store : jamais mis en cache.
  await p.traverser({ methode: 'GET', url: 'http://cache.exemple/direct' });
  await p.traverser({ methode: 'GET', url: 'http://cache.exemple/direct' });
  assert.equal(reels.filter((u) => u.includes('/direct')).length, 2, 'no-store n’est pas caché');
});

test('budget réseau du cycle épuisé → refus factuel, sans toucher au budget de jetons ; le cycle suivant repart', async () => {
  const h = fausseHorloge();
  const tr = fausseTrace();
  let jetons = 1000;   // un « budget de jetons » tiers : la passerelle n’y touche jamais
  const envoyer = async (a) => (a.url.endsWith('/robots.txt') ? { statut: 200, octets: 0, trace: 0, entetes: {}, texte: '' } : { statut: 200, octets: 10, trace: 1, entetes: {} });
  const p = creerPasserelle({ envoyer, domaineDe, trace: tr, reglage: { budgetReseau: { requetesParCycle: 2 } }, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  await p.traverser({ methode: 'GET', url: 'http://a.exemple/1' }, { cycle: 1 });
  await p.traverser({ methode: 'GET', url: 'http://b.exemple/1' }, { cycle: 1 });
  await assert.rejects(p.traverser({ methode: 'GET', url: 'http://c.exemple/1' }, { cycle: 1 }), (e) => e.refusReseau && e.code === 'budget-reseau');
  assert.equal(p.budget().requetes, 2);
  assert.equal(jetons, 1000, 'le budget de jetons n’a pas bougé');
  assert.ok(tr.entrees.some((x) => x.raison === 'budget-reseau'));
  // Le cycle suivant : le budget réseau repart à zéro.
  const r = await p.traverser({ methode: 'GET', url: 'http://c.exemple/1' }, { cycle: 2 });
  assert.equal(r.statut, 200);
});

test('concurrence : jamais plus de « concurrenceMax » requêtes sortantes en vol à la fois', async () => {
  const h = fausseHorloge();
  let enVol = 0, maxEnVol = 0;
  let libere; const barriere = new Promise((ok) => { libere = ok; });
  const envoyer = async (a) => {
    if (a.url.endsWith('/robots.txt')) return { statut: 200, octets: 0, trace: 0, entetes: {}, texte: '' };
    enVol += 1; maxEnVol = Math.max(maxEnVol, enVol);
    await barriere;
    enVol -= 1;
    return { statut: 200, octets: 10, trace: 1, entetes: {} };
  };
  const p = creerPasserelle({ envoyer, domaineDe, horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0 });
  const tout = Promise.all(Array.from({ length: 8 }, (_, i) => p.traverser({ methode: 'GET', url: `http://d${i}.exemple/x` })));
  await new Promise((ok) => setImmediate(ok));
  await new Promise((ok) => setImmediate(ok));
  assert.equal(maxEnVol, PASSERELLE.concurrenceMax, `au plus ${PASSERELLE.concurrenceMax} en vol`);
  libere();
  const r = await tout;
  assert.ok(r.every((x) => x.statut === 200));
});

// ═══════════════════════════ L’analyseur robots.txt (unité) ═══════════════════════════

test('robots.txt : notre robot respecte Disallow, le plus long préfixe l’emporte, Allow gagne à égalité', () => {
  const txt = 'User-agent: *\nDisallow: /prive\nAllow: /prive/public\n\nUser-agent: AutreBot\nDisallow: /';
  const r = analyserRobots(txt, 'LybertiaResident');
  assert.equal(r.permis('/'), true);
  assert.equal(r.permis('/prive/secret'), false);
  assert.equal(r.permis('/prive/public/a'), true, 'le plus long préfixe (Allow) l’emporte');
  // Un groupe propre à notre robot l’emporte sur « * ».
  const cible = analyserRobots('User-agent: *\nDisallow: /\n\nUser-agent: LybertiaResident\nDisallow: /secret', 'LybertiaResident');
  assert.equal(cible.permis('/ouvert'), true);
  assert.equal(cible.permis('/secret/x'), false);
  // Pas de robots lisible = tout permis.
  assert.equal(analyserRobots('', 'LybertiaResident').permis('/quoi'), true);
});

// ═══════════════════════════ Pleine pile : internet.js fait TOUT passer par la passerelle ═══════════════════════════

const d = mkdtempSync(join(tmpdir(), 'residente-passerelle-'));
test.after(() => rmSync(d, { recursive: true, force: true }));
const identite = identiteDepuisGraine(new Uint8Array(32).fill(5), 0);
const cleMemoire = Buffer.alloc(32, 3);
const formes = formesSecretes({ identite, cleMemoire });
const signataire = signataireDe(identite);

const recues = [];
const serveur = createServer((req, res) => {
  const bouts = [];
  req.on('data', (b) => bouts.push(b));
  req.on('end', () => {
    recues.push({ methode: req.method, chemin: req.url });
    const chemin = req.url.split('?')[0];
    if (chemin === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('User-agent: *\nDisallow: /prive\n'); }
    if (chemin === '/interdit') { res.writeHead(403, { 'content-type': 'text/plain' }); return res.end('non'); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<html><head><title>Public</title></head><body><p>Une page publique.</p></body></html>');
  });
});
await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
test.after(() => new Promise((ok) => { serveur.close(ok); serveur.closeAllConnections(); }));
const PORT = serveur.address().port;
const DNS = { 'public.exemple': ['93.184.215.14'] };
const resoudre = async (h) => { const a = DNS[h]; if (!a) throw Object.assign(new Error('introuvable'), { code: 'ENOTFOUND' }); return a.map((address) => ({ address })); };
const joindre = () => ({ host: '127.0.0.1', port: PORT });
const locales = new Set(['127.0.0.1', '::1']);

let n = 0;
function pleinePile({ reglage = {} } = {}) {
  const h = fausseHorloge();
  const fichier = join(d, `trace-${(n += 1)}.jsonl`);
  const trace = creerTrace({ fichier, signataire, cleMemoire, formes, contientSecret, horloge: h.horloge });
  const net = creerInternet({
    qui: { nom: 'Aube', citoyenne: 'c-5', publique: identite.publique }, signataire, trace, reglage,
    origineRelais: 'http://lybertia.exemple:4401', contientSecret: (t) => contientSecret(t, formes),
    horloge: h.horloge, dormir: h.dormir, aleatoire: () => 0, resoudre, joindre, locales,
  });
  return { net, trace, h };
}

test('pleine pile : une lecture passe par la passerelle (chemin protégé + journal relié à la trace signée)', async () => {
  const { net, trace } = pleinePile();
  const r = await net.traverser({ methode: 'GET', url: 'http://public.exemple/page' });
  assert.equal(r.statut, 200);
  assert.equal(r.titre, 'Public');
  // La trace signée porte le robots.txt (lu par la passerelle) puis la page ; le journal de la passerelle relie à la trace.
  assert.deepEqual(trace.entrees().map((e) => e.url), ['http://public.exemple/robots.txt', 'http://public.exemple/page']);
  const evt = net.passerelle.journal().find((e) => e.genre === 'requete');
  assert.equal(evt.trace, r.trace, 'le journal d’événements renvoie au numéro d’entrée de la trace signée');
});

test('robots.txt est respecté par la passerelle : un chemin interdit est refusé par un fait (robots.txt)', async () => {
  const { net } = pleinePile();
  await net.traverser({ methode: 'GET', url: 'http://public.exemple/ouvert' });    // amorce le cache de robots.txt
  await assert.rejects(net.traverser({ methode: 'GET', url: 'http://public.exemple/prive/secret' }), (e) => e.refusReseau && e.code === 'robots');
});

test('un comportement offensif (essais de mots de passe) est refusé avec un motif factuel ; un 403 est un fait, pas une panne', async () => {
  const { net } = pleinePile();
  for (let i = 0; i < 3; i += 1) await net.traverser({ methode: 'POST', url: 'http://public.exemple/login', corps: `user=aube&password=essai${i}` });
  await assert.rejects(net.traverser({ methode: 'POST', url: 'http://public.exemple/compte', corps: 'user=aube&password=x' }), (e) => e.refusInternet && e.code === 'mots-de-passe');
  // Un 403 observable : la passerelle le rend tel quel (un fait), sans le retenter et sans ouvrir le coupe-circuit.
  const r = await net.traverser({ methode: 'GET', url: 'http://public.exemple/interdit' });
  assert.equal(r.statut, 403);
  assert.equal(net.passerelle.etatCircuit('public.exemple'), 'ferme');
});

test('niveau 4 : un compte authentifié et un envoi destructif sont refusés par défaut (interdit sans instruction)', async () => {
  const { net } = pleinePile();
  await assert.rejects(net.traverser({ methode: 'GET', url: 'http://public.exemple/x', entetes: { authorization: 'Bearer zzz' } }), (e) => e.refusReseau && e.code === 'niveau4-compte');
  await assert.rejects(net.traverser({ methode: 'DELETE', url: 'http://public.exemple/x' }), (e) => e.refusReseau && e.code === 'niveau4-destructif');
});

// ═══════════════════════════ Garde-fou anti-fuite, et le socle bien formé ═══════════════════════════

test('anti-fuite : aucun fetch( dans residente/ hors de la passerelle, sauf le moteur local et le Relais ; internet.js n’en a aucun', () => {
  const dir = new URL('../residente/', import.meta.url);
  const autorises = new Set(['passerelle.js', 'moteurs.js', 'vie.js', 'demo.js']);   // passerelle ; moteur local ; Relais
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    const aFetch = /\bfetch\s*\(/.test(src);
    if (f === 'internet.js') assert.equal(aFetch, false, 'internet.js ne fait aucun fetch : tout le réseau passe par la passerelle (node:http)');
    if (aFetch) assert.ok(autorises.has(f), `${f} contient fetch( : seuls la passerelle, le moteur local et le Relais y sont autorisés`);
  }
});

test('le socle des niveaux et de la passerelle est bien formé ; la doctrine est en tête ; le niveau 3 est écarté (D43)', () => {
  const entier = (v, nom) => assert.ok(Number.isInteger(v) && v >= 0, `${nom} : entier positif`);
  entier(NIVEAUX.n1.debitParDomaineMs, 'n1.debitParDomaineMs');
  entier(NIVEAUX.n2.debitParDomaineMs, 'n2.debitParDomaineMs');
  entier(NIVEAUX.n2.requetesDomaineSeuil, 'n2.requetesDomaineSeuil');
  assert.ok(NIVEAUX.n2.debitParDomaineMs >= NIVEAUX.n1.debitParDomaineMs, 'le niveau 2 est plus prudent (plus lent) que le niveau 1');
  assert.equal(NIVEAUX.n3.present, false, 'le niveau 3 (attaques de tiers) est volontairement absent');
  assert.ok(Array.isArray(NIVEAUX.n4.entetesDeCompte) && NIVEAUX.n4.methodesDestructrices.includes('DELETE'));
  for (const k of ['concurrenceMax', 'coupeCircuitEchecs', 'coupeCircuitPauseMs', 'backoffBaseMs', 'backoffMaxMs', 'essaisMax', 'retryApresMaxMs', 'cacheTtlMs']) entier(PASSERELLE[k], `PASSERELLE.${k}`);
  for (const k of ['requetesParCycle', 'octetsParCycle']) entier(BUDGET_RESEAU[k], `BUDGET_RESEAU.${k}`);
  assert.match(JOURNAL_RESEAU.fichier, /\.jsonl$/);
  // La doctrine, en tête du socle, en français et en anglais ; ses cinq lignes portent les idées clés.
  for (const l of ['fr', 'en']) assert.equal(DOCTRINE_RESEAU[l].length, 5, l);
  assert.match(DOCTRINE_RESEAU.fr.join(' '), /défaut/);
  assert.match(DOCTRINE_RESEAU.fr.join(' '), /fait observable/);
  assert.match(DOCTRINE_RESEAU.fr.join(' '), /passerelle/);
  assert.match(DOCTRINE_RESEAU.fr.join(' '), /coupe-circuit se referme/);
  assert.match(DOCTRINE_RESEAU.en.join(' '), /circuit breaker closes/);
  const source = readFileSync(new URL('../residente/socle.js', import.meta.url), 'utf8');
  assert.match(source, /niveau 3[^]*?(ÉCARTÉ|absent)/i);
  assert.match(source, /D43/);
  // Un réglage ne peut que resserrer la passerelle, jamais la desserrer.
  assert.equal(resserrerPasserelle(PASSERELLE, { concurrenceMax: 1 }).concurrenceMax, 1);
  assert.throws(() => resserrerPasserelle(PASSERELLE, { concurrenceMax: PASSERELLE.concurrenceMax + 1 }), /desserrerait/);
  assert.throws(() => resserrerPasserelle(PASSERELLE, { robotsActif: 0 }), /n’est pas un nombre/);
});
