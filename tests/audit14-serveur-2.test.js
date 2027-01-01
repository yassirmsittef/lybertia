// Huitième audit (24 décembre 2026) : le serveur, suite. Des lecteurs très lents (SERVEUR2-4) à la source et à une porte, des connexions muettes
// (SERVEUR2-9), le calcul des lectures (SERVEUR2-3), beaucoup de monde derrière une même adresse (SERVEUR2-1), et un certificat relu pendant son renouvellement.
// Chaque limite se prouve deux fois : elle arrête l'abus, et ne gêne pas un visiteur ordinaire.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { LIMITES_RELAIS } from '../src/relais.js';
import { LIMITES_RESEAU, serveurDefis, servirRelais } from '../src/serveur.js';
import { CONTENUS } from '../src/socle.js';
import { geneseEssai, id } from './audit7-rejeu-banc.js';

Object.assign(LIMITES_RELAIS, { ecrituresParMinute: 10_000 });
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const jusqua = async (f, ms = 8000) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (await f()) return true; await attendre(50); } return false; };
const avecLimites = async (l, f) => { const avant = { ...LIMITES_RESEAU }; Object.assign(LIMITES_RESEAU, l); try { return await f(); } finally { for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); } };
const LARGES = { inscriptionsParHeure: 1000, ecrituresParMinute: 10_000, lecturesParMinute: 10_000, calculMsParMinute: 600_000, santeParMinute: 10_000 };
const G = id(3);
// Un vrai serveur, dans un dossier à lui ; un proxy donne l'adresse de chacun (X-Forwarded-For), sauf avis contraire.
const avecServeur = async (options, f) => {
  const d = mkdtempSync(join(tmpdir(), 'audit14-srv2-')); let s;
  try { s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardeHorloge: false, proxy: true, gardiens: [G.publique], genese: geneseEssai(G), ...options }); return await f(s, d); } finally { await s?.fermer(); rmSync(d, { recursive: true, force: true }); }
};
const lire = async (s, chemin, ip = '198.51.100.7', entetes = {}) => { const r = await fetch(`http://127.0.0.1:${s.port}${chemin}`, { headers: { 'X-Forwarded-For': ip, ...entetes } }); return { statut: r.status, entetes: r.headers, octets: Buffer.from(await r.arrayBuffer()) }; };
const signer = (s, i, action, corps = {}) => {
  const contenus = {}, c = { ...corps };
  for (const nom of Object.keys(CONTENUS[action] || {})) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
  const enveloppe = N.envelopperV2(i, s.relais.reseau(), action, c, { maintenant: Date.now(), contenus });
  return Object.keys(contenus).length ? { enveloppe, contenus } : enveloppe;
};
const poster = async (s, corps, ip = '198.51.100.7') => { const r = await fetch(`http://127.0.0.1:${s.port}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(corps) }); return { statut: r.status, ...(await r.json()) }; };
const agir = (s, i, action, corps, ip) => poster(s, signer(s, i, action, corps), ip);
const inscrire = (s, i, pseudo, ip) => agir(s, i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } }, ip);
// Un visiteur sur une connexion à lui, qui lit (lit : true) ou n'y lit jamais rien.
const visiteur = (port, chemin, { ip = '203.0.113.1', lit = false } = {}) => {
  const v = { ip, s: net.connect(port, '127.0.0.1'), octets: 0, texte: '', coupe: false };
  v.s.on('error', () => {}); v.s.on('close', () => { v.coupe = true; });
  if (lit) v.s.on('data', (d) => { v.octets += d.length; if (v.texte.length < 2000) v.texte += d.toString('latin1'); }); else v.s.pause();
  v.s.write(`GET ${chemin} HTTP/1.1\r\nHost: x\r\nX-Forwarded-For: ${ip}\r\n\r\n`);
  return v;
};
// Ce que le serveur retient pour ses réponses en cours.
// Qui ne lit rien ne voit pas sa connexion se fermer : c'est ici qu'on sait qui est coupé (par son adresse).
const retenues = (s) => { const l = new Set(), coupes = new Set(); s.serveur.on('request', (req, res) => { l.add(res); res.on('close', () => { l.delete(res); if (!res.writableFinished) coupes.add(req.headers['x-forwarded-for']); }); }); return { l, coupe: (v) => coupes.has(v.ip), total: () => [...l].reduce((n, r) => n + r.writableLength, 0), pire: () => Math.max(0, ...[...l].map((r) => r.writableLength)) }; };

test('SERVEUR2-4 : seize spectateurs très lents : la mémoire reste bornée, et personne d’honnête n’est coupé', () => avecLimites({ ...LARGES, fluxRetardTotal: 2_000_000 }, () => avecServeur({}, async (s) => {
  const envois = [], abonner = s.relais.marche.abonner, r = retenues(s), tous = [];
  s.relais.marche.abonner = (dire, o) => { envois.push(dire); return abonner(dire, o); };
  try {
    for (let k = 0; k < 16; k += 1) tous.push(visiteur(s.port, '/pays/presence', { ip: `203.0.${k >> 2}.${k + 1}` }));
    const honnetes = [visiteur(s.port, '/pays/presence', { ip: '198.51.100.9', lit: true }), visiteur(s.port, '/pays/presence', { ip: '203.0.1.200', lit: true })];   // le second est du même réseau que des lents
    tous.push(...honnetes);
    assert.ok(await jusqua(() => envois.length === 18));
    // Sous Linux, le noyau garde pour chaque connexion plusieurs Mo que le serveur ne voit pas (essai sur Debian 13) : on envoie donc jusqu'à la première coupure.
    for (let k = 0; k < 14 || (k < 160 && !tous.slice(0, 16).some(r.coupe)); k += 1) { for (const dire of envois) dire({ genre: 'essai', texte: 'x'.repeat(100_000) }); await attendre(60); }
    await attendre(1300);
    assert.ok(r.total() <= 2_000_000 + 18 * 32_768, `${r.total()} octets retenus`);
    assert.ok(tous.slice(0, 16).some(r.coupe), 'les plus en retard sont coupés');
    for (const v of honnetes) { assert.equal(v.coupe, false); assert.ok(v.octets >= 1_400_000, `${v.octets}`); }
  } finally { for (const v of tous) v.s.destroy(); s.relais.marche.abonner = abonner; }
})));

test('SERVEUR2-4 : les grosses réponses que personne ne lit comptent aussi ; un gros fichier part au rythme de qui le lit', () => avecLimites({ ...LARGES, fluxRetardTotal: 12_000_000 }, () => avecServeur({}, async (s) => {
  const r = retenues(s), vraie = s.relais.lireJournal, tous = [];
  try {
    // Un gros fichier fixe, demandé par des connexions qui n'en lisent rien : le serveur n'en garde qu'un morceau pour chacune.
    const gros = '/pays/matieres/gravier-nr.webp', entier = await lire(s, gros);
    assert.equal(entier.statut, 200); assert.ok(entier.octets.length > 200_000); assert.equal(Number(entier.entetes.get('content-length')), entier.octets.length);
    for (let k = 0; k < 6; k += 1) tous.push(visiteur(s.port, `${gros}`, { ip: `203.0.113.${k + 1}` }), visiteur(s.port, '/pays/modeles/x.bin', { ip: `203.0.113.${k + 1}` }));
    await attendre(300);
    assert.ok(r.pire() <= 2 * 65_536 + 2000, `${r.pire()} octets gardés pour un seul`);
    // Des pages du journal faites pour un seul (4 Mo chacune), jamais lues : au-delà du plafond commun, on coupe chez qui en retient le plus.
    s.relais.lireJournal = () => [{ id: 1, texte: 'é'.repeat(2_000_000) }];
    for (let k = 0; k < 10; k += 1) tous.push(visiteur(s.port, '/pays/journal?depuis=1', { ip: `192.0.2.${k + 1}` }));
    assert.ok(await jusqua(() => tous.slice(12).filter(r.coupe).length >= 5), `${tous.slice(12).filter(r.coupe).length} coupées`);
    const seul = await lire(s, '/pays/journal?depuis=1');   // un miroir qui lit, pendant ce temps
    assert.equal(seul.statut, 200); assert.equal(JSON.parse(seul.octets).actes[0].texte.length, 2_000_000);
  } finally { for (const v of tous) v.s.destroy(); s.relais.lireJournal = vraie; }
})));

test('SERVEUR2-4 : à une porte, un visiteur qui ne lit plus est coupé, et la source aussi est lâchée', async () => {
  let envoyes = 0, ouverts = 0;
  const minuteurs = new Set(), source = http.createServer((req, res) => {
    if (!req.url.startsWith('/pays/presence')) { res.writeHead(404); return res.end('{}'); }
    ouverts += 1; res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write('data: {"genre":"bonjour","serie":1,"heure":1,"presents":[]}\n\n');
    const m = setInterval(() => { envoyes += 200_000; res.write(`data: {"genre":"mouvements","mouvements":[],"x":"${'x'.repeat(200_000)}"}\n\n`); }, 20); minuteurs.add(m);
    res.on('close', () => { ouverts -= 1; clearInterval(m); minuteurs.delete(m); }); return undefined;
  });
  await new Promise((ok) => source.listen(0, '127.0.0.1', ok));
  const tous = [];
  try {
    await avecLimites({ ...LARGES, octetsPar10Minutes: 1e12, fluxRetardTotal: 3_000_000 }, () => avecServeur({ porteVers: `http://127.0.0.1:${source.address().port}`, genese: null }, async (s) => {
      const r = retenues(s); let pire = 0;
      tous.push(visiteur(s.port, '/pays/presence?signature=x', { ip: '203.0.113.1' }));
      assert.ok(await jusqua(() => { pire = Math.max(pire, r.total()); return r.coupe(tous[0]) || envoyes > 12_000_000; }));
      assert.ok(r.coupe(tous[0]), `le visiteur muet est coupé (${pire} octets retenus)`); assert.ok(pire < 1_700_000, `${pire}`);
      assert.ok(await jusqua(() => ouverts === 0), 'le flux de la source est fermé avec le sien');
      // Les anonymes partagent un flux : quatre muets de deux réseaux, et une honnête.
      const elle = visiteur(s.port, '/pays/presence', { ip: '198.51.100.9', lit: true }); tous.push(elle);
      for (let k = 0; k < 4; k += 1) tous.push(visiteur(s.port, '/pays/presence', { ip: `203.0.${k}.7` }));
      assert.ok(await jusqua(() => tous.slice(2).every(r.coupe))); assert.equal(elle.coupe, false); assert.ok(elle.octets > 1_000_000);
    }));
  } finally { for (const v of tous) v.s.destroy(); for (const m of minuteurs) clearInterval(m); source.closeAllConnections(); source.close(); }
});

// Des connexions d'une seule adresse (127.0.0.1) qui n'envoient jamais un octet, rouvertes dès qu'on les coupe, le temps de « faire ».
const muettes = async (port, combien, faire) => {
  const v = { ouvertes: 0, max: 0, total: 0 }, l = new Set(); let fini = false;
  const ouvrir = () => { if (fini) return; const k = net.connect(port, '127.0.0.1', () => { v.ouvertes += 1; v.total += 1; v.max = Math.max(v.max, v.ouvertes); k.vue = true; }); l.add(k); let plein = false; k.on('error', (e) => { plein = e.code === 'ENOBUFS'; }); k.on('close', () => { l.delete(k); if (k.vue) v.ouvertes -= 1; setTimeout(ouvrir, plein ? 500 : 5); }); };
  for (let k = 0; k < combien; k += 1) ouvrir();
  try { await attendre(300); await faire(v); } finally { fini = true; for (const k of l) k.destroy(); }
  return v;
};
// La machine d'essai qui manque de mémoire pour ses connexions (ENOBUFS) n'est pas un refus du Pays : on attend un peu, et l'on redemande.
const page = async (port, path, hote = '::1') => { for (let k = 0; ; k += 1) { const x = await new Promise((ok) => { http.get({ host: hote, port, path, agent: false, timeout: 20_000, headers: { Host: 'x' } }, (r) => { r.resume(); r.on('end', () => ok(r.statusCode)); r.on('close', () => ok('coupée')); }).on('timeout', function () { this.destroy(); ok('muet'); }).on('error', (e) => ok(e.code)); }); if (x !== 'ENOBUFS' || k > 40) return x; await attendre(250); } };

test('SERVEUR2-9 : des connexions muettes ne ferment la porte à personne ; un flux ouvert ne cède jamais sa place', async (t) => avecLimites({ ...LARGES, connexions: 20, connexionsParAdresse: 1000, connexionsParPrefixe: 1000 }, async () => {
  let s; const d = mkdtempSync(join(tmpdir(), 'audit14-srv2-'));
  try { s = await servirRelais({ port: 0, hote: '::', dossier: join(d, 'pays'), gardeHorloge: false }); } catch { return t.skip('pas d’IPv6 ici'); }
  const flux = [visiteur(s.port, '/pays/presence', { lit: true }), visiteur(s.port, '/pays/presence', { lit: true })];   // de la même adresse que les muettes
  try {
    assert.ok(await jusqua(() => flux.every((v) => v.octets > 0)));
    const m = await muettes(s.port, 60, async () => { const r = []; for (let k = 0; k < 25; k += 1) { r.push(await page(s.port, '/pays')); await attendre(20); } assert.deepEqual([...new Set(r)], [200], JSON.stringify(r)); });
    assert.ok(m.total > 60 && s.connexions.ouvertes('127.0.0.1') + s.connexions.ouvertes('::1') <= 20, `${m.total}`);
    assert.ok(flux.every((v) => !v.coupe), 'les flux ouverts restent ouverts');
  } finally { for (const v of flux) v.s.destroy(); await s.fermer(); rmSync(d, { recursive: true, force: true }); }
}));

test('SERVEUR2-9 : à son plafond, une adresse perd sa plus ancienne connexion muette, jamais la nouvelle visite ; le défi du certificat entre toujours (port 80)', async (t) => {
  await avecLimites({ ...LARGES, connexionsParAdresse: 8 }, async () => {
    const da = mkdtempSync(join(tmpdir(), 'audit14-srv2-')), s = await servirRelais({ port: 0, dossier: join(da, 'pays'), gardeHorloge: false });
    try { await muettes(s.port, 30, async () => { const r = []; for (let k = 0; k < 15; k += 1) r.push(await page(s.port, '/pays', '127.0.0.1')); assert.deepEqual([...new Set(r)], [200], JSON.stringify(r)); assert.ok(s.connexions.ouvertes('127.0.0.1') <= 8); }); } finally { await s.fermer(); rmSync(da, { recursive: true, force: true }); }
  });
  const d = mkdtempSync(join(tmpdir(), 'audit14-acme-')), jeton = 'k'.repeat(43);
  mkdirSync(join(d, '.well-known', 'acme-challenge'), { recursive: true }); writeFileSync(join(d, '.well-known', 'acme-challenge', jeton), `${jeton}.empreinte`);
  await avecLimites({ defisConnexions: 20, defisParAdresse: 1000, defisParPrefixe: 1000 }, async () => {
    const srv = serveurDefis(d, () => 443, 'pays.exemple');
    try { await new Promise((ok, ko) => { srv.once('error', ko); srv.listen(0, '::', ok); }); } catch { return t.skip('pas d’IPv6 ici'); }
    try { await muettes(srv.address().port, 60, async () => { const r = []; for (let k = 0; k < 20; k += 1) r.push(await page(srv.address().port, `/.well-known/acme-challenge/${jeton}`)); assert.deepEqual([...new Set(r)], [200], JSON.stringify(r)); }); } finally { srv.close(); srv.closeAllConnections(); }
    return undefined;
  });
  rmSync(d, { recursive: true, force: true });
});

// Une rubrique qui coûte « ms » de calcul à chaque fois ; faits : ce qui a été calculé, dans l'ordre.
const couteuse = (s, ms) => { const vraie = s.relais.pays.rubrique, faits = []; s.relais.pays.rubrique = (nom, q) => { if (nom === 'profil') { faits.push(q.id); const fin = performance.now() + ms; while (performance.now() < fin) { /* du calcul */ } return { profil: q.id }; } return vraie(nom, q); }; return faits; };
const profil = (s, x, ip) => lire(s, `/pays/profil/${x}`, ip);
const mcp = (s, ip) => { let session = null, n = 0; const post = async (method, params) => { const r = await fetch(`http://127.0.0.1:${s.port}/mcp?lang=fr`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Forwarded-For': ip, ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: (n += 1), method, params }) }); session ??= r.headers.get('mcp-session-id'); return (await r.json()).result; };
  return { entrer: () => post('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } }), appeler: async (name, args = {}) => (await post('tools/call', { name, arguments: args })).content[0].text }; };

test('SERVEUR2-3 : le calcul des lectures a un plafond par réseau et pour tout le Pays ; une réponse prête, un acte signé et un réseau calme passent toujours', () => avecLimites({ ...LARGES, calculMsParMinute: 800, calculReseauMsParMinute: 1800, calculLecturesMsParMinute: 100_000 }, () => avecServeur({ sansSecret: true }, async (s) => {
  const faits = couteuse(s, 500);   // de quoi laisser de la marge à une machine chargée
  // Un paramètre inconnu ne fait rien recalculer.
  await profil(s, 'pret', '198.51.100.1'); await profil(s, 'pret?x=1', '198.51.100.1'); await profil(s, 'pret?x=2&y=3', '198.51.100.2'); assert.equal(faits.length, 1);
  // Par réseau : chaque adresse reste dans ses droits, et le réseau est arrêté.
  const statuts = []; for (let k = 0; k < 6; k += 1) statuts.push((await profil(s, `r${k}`, `203.0.113.${k + 1}`)).statut);
  assert.deepEqual(statuts, [200, 200, 200, 200, 429, 429]);
  assert.match(JSON.parse((await profil(s, 'r9', '203.0.113.9')).octets).erreur, /depuis votre réseau/);
  assert.equal((await profil(s, 'pret', '203.0.113.9')).statut, 200, 'déjà prête');
  assert.equal((await lire(s, '/pays', '203.0.113.9')).statut, 200);
  assert.equal((await inscrire(s, id(40), 'Reine', '203.0.113.9')).statut, 200, 'un acte signé');
  assert.equal((await profil(s, 'ailleurs', '192.0.2.1')).statut, 200);
  // La porte MCP compte comme le reste.
  const ia = mcp(s, '192.0.2.40'); await ia.entrer(); const dits = []; for (let k = 0; k < 4; k += 1) dits.push(await ia.appeler('pays_lire', { rubrique: 'profil', id: `ia${k}` }));
  assert.match(dits[0], /ia0/); assert.match(dits[1], /ia1/); assert.match(dits[2], /Trop de calcul/); assert.match(dits[3], /Trop de calcul/);
}).then(() => avecServeur({}, async (s) => {
  couteuse(s, 60); await profil(s, 'pret', '198.51.100.1');
  // Pour tout le Pays : passé la moitié, les réseaux qui ont déjà beaucoup demandé attendent ; les calmes entrent, jusqu'aux trois quarts.
  Object.assign(LIMITES_RESEAU, { calculMsParMinute: 200, calculReseauMsParMinute: 100_000, calculLecturesMsParMinute: 2000, calculReseauCalmeMs: 200 });
  const jusquAu503 = async (ip) => { for (let k = 0; k < 80; k += 1) { const r = await profil(s, `n${ip(k)}`, ip(k)); if (r.statut !== 200) return r; } return null; };
  const arret = await jusquAu503((k) => `203.0.113.${k + 100}`);
  assert.equal(arret?.statut, 503); assert.match(JSON.parse(arret.octets).erreur, /trop de demandes à calculer/);
  assert.equal((await profil(s, 'p4', '198.18.8.1')).statut, 200, 'un réseau calme');
  assert.equal((await jusquAu503((k) => `198.18.${20 + k}.1`))?.statut, 503, 'au-delà des trois quarts, plus aucun calcul');
  assert.equal((await profil(s, 'pret', '203.0.113.99')).statut, 200); assert.equal((await lire(s, '/pays', '198.18.90.1')).statut, 200);
  const adele = id(41); assert.equal((await inscrire(s, adele, 'Adele', '203.0.113.99')).statut, 200); assert.equal((await agir(s, adele, 'reglerSignature', { strictSocial: true }, '203.0.113.99')).statut, 200);
}))));

test('SERVEUR2-3 : chacun son tour : vingt adresses qui demandent sans arrêt n’arrêtent ni une page prête, ni un voisin', () => avecLimites({ ...LARGES }, () => avecServeur({}, async (s) => {
  const faits = couteuse(s, 25), charge = [];
  await profil(s, 'pret', '192.0.2.1'); await Promise.all(Array.from({ length: 8 }, () => profil(s, 'pret', '192.0.2.1')));   // les connexions sont ouvertes
  for (let k = 0; k < 60; k += 1) charge.push(profil(s, `a${k}`, `203.0.113.${(k % 20) + 1}`));
  await jusqua(() => faits.length >= 4);
  let debut = performance.now(); const avant = faits.length;
  assert.equal((await profil(s, 'pret', '192.0.2.1')).statut, 200); const prete = performance.now() - debut;
  assert.equal((await profil(s, 'honnete', '192.0.2.1')).statut, 200); const rang = faits.indexOf('honnete') - avant;
  assert.ok(faits.length < 45, `${faits.length} : la charge dure encore`); assert.ok(prete < 400, `${Math.round(prete)} ms`); assert.ok(rang <= 14, `servi au rang ${rang}`);
  await Promise.all(charge);
})));

test('SERVEUR2-1 : trente personnes derrière une même adresse voient le Monde, le suivent, s’inscrivent, et un acte signé passe toujours', { timeout: 300_000 }, () => avecLimites({}, () => avecServeur({}, async (s) => {
  const ip = '203.0.113.77', E = { 'Accept-Encoding': 'gzip, br' }, racine = new URL('../src/monde/matieres/', import.meta.url);
  const vus = new Set(['/pays/monde']); const aLire = ['/pays/monde'];
  while (aLire.length) { const t = (await lire(s, aLire.shift(), '198.51.100.200')).octets.toString('utf8'); for (const m of t.matchAll(/(?:src="|from ?'|import ?\(?'|from ?"|import ?\(?")(\/pays\/[^"']+\.js)["']/g)) if (!vus.has(m[1])) { vus.add(m[1]); aLire.push(m[1]); } }
  const liste = [...vus, '/pays/donnees', '/api/sante', ...readdirSync(racine).filter((f) => f.endsWith('.webp')).map((f) => `/pays/matieres/${f}`), ...['objets', 'vehicules', 'habitants'].map((x) => `/pays/matieres/${x}.bin`)];
  assert.ok(liste.length > 50, `${liste.length}`);
  const statuts = {}, tous = []; let octets = 0;
  try {
    for (let v = 0; v < 30; v += 1) {
      for (let k = 0; k < liste.length; k += 6) for (const r of await Promise.all(liste.slice(k, k + 6).map((u) => lire(s, u, ip, E)))) { statuts[r.statut] = (statuts[r.statut] ?? 0) + 1; octets += r.octets.length; }
      tous.push(visiteur(s.port, '/pays/presence', { ip, lit: true }));
    }
    assert.deepEqual(statuts, { 200: 30 * liste.length }); assert.ok(octets > 300e6, `${octets}`);
    await attendre(300); assert.equal(tous.filter((v) => /bonjour/.test(v.texte)).length, 30, 'les trente suivent le flux');
    // Chacun s'inscrit, regarde son tableau, et l'accueil du pays.
    const gens = Array.from({ length: 30 }, (_, k) => id(100 + k));
    for (const [k, g] of gens.entries()) { const r = await inscrire(s, g, `Voisin${k}`, ip); assert.equal(r.statut, 200, JSON.stringify(r)); }
    for (let t = 0; t < 4; t += 1) for (const g of gens) { const r = await agir(s, g, 'monTableau', {}, ip); assert.equal(r.statut, 200, JSON.stringify(r).slice(0, 200)); }
    for (const c of ['/', '/pays', '/pays/entrer', '/pays/etat']) assert.equal((await lire(s, c, ip)).statut, 200, c);
    // Quelqu'un vide le budget de l'adresse : les pages attendent, l'acte signé passe.
    Object.assign(LIMITES_RESEAU, { octetsPar10Minutes: 1, octetsPretsPar10Minutes: 1, calculMsParMinute: 1e-9 });
    assert.equal((await lire(s, '/pays/etat', ip)).statut, 429); assert.equal((await lire(s, '/pays/monde', ip)).statut, 429);
    const acte = await agir(s, gens[0], 'reglerSignature', { strictSocial: true }, ip); assert.equal(acte.statut, 200, JSON.stringify(acte));
  } finally { for (const v of tous) v.s.destroy(); }
})));

test('SERVEUR2-1 : qui rouvre sans cesse des flux ne chasse pas les autres : la place se prend chez le réseau qui en tient le plus', () => avecServeur({}, async (s) => {
  const M = s.relais.marche, fins = []; let coupes = 0, honnetes = 0;
  const abonner = (ip, f) => fins.push(M.abonner(() => {}, { ip, couper: f }));
  try {
    for (let k = 0; k < 20; k += 1) abonner(`198.18.${k}.1`, () => { honnetes += 1; });
    for (let k = 0; k < 3000; k += 1) { try { abonner(`203.0.${k % 7}.${(k % 40) + 1}`, () => { coupes += 1; }); } catch { /* son plafond */ } }
    assert.ok(coupes > 50, `${coupes}`); assert.equal(honnetes, 0);
  } finally { for (const f of fins) f(); }
}));

test('Soupçon 2 : le flux du Monde revient tout seul après un refus (429, 401) ou une coupure, de moins en moins vite, avec une présentation neuve', async () => {
  const { tenirFlux } = await import('../src/monde/flux.js'), faits = [], attentes = [], dits = []; let suite = null;
  class Flux extends EventTarget { constructor(n) { super(); this.n = n; this.ferme = false; faits.push(this); } close() { this.ferme = true; } dire(nom) { this.dispatchEvent(new Event(nom)); } }
  const p = tenirFlux(async () => new Flux(faits.length), { dire: (x) => dits.push(x), minuter: (f, ms) => { attentes.push(ms); suite = f; }, hasard: () => 0.5 });
  await p.lancer(); assert.equal(faits.length, 1);
  for (let k = 0; k < 7; k += 1) { const f = faits.at(-1); f.dire(k % 2 ? 'refus' : 'error'); f.dire('error'); assert.ok(f.ferme); await suite(); }   // une seconde erreur du même flux ne compte pas
  assert.deepEqual(attentes, [5000, 10_000, 20_000, 40_000, 80_000, 120_000, 120_000]); assert.equal(faits.length, 8); assert.deepEqual(dits, [true]);
  faits.at(-1).dire('message'); assert.deepEqual(dits, [true, false]); faits.at(-1).dire('error'); assert.equal(attentes.at(-1), 5000);
  const monde = readFileSync(new URL('../src/monde/monde.js', import.meta.url), 'utf8');
  assert.match(monde, /tenirFlux\(ouvrirFlux,/); assert.match(monde, /await presence\.lancer\(\)/);
});

const openssl = (() => { try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('Soupçon 3 : un certificat lu entre ses deux fichiers est relu ensuite ; l’ancien reste en place', { skip: !openssl && 'openssl absent' }, () => avecLimites({ ...LARGES, certificatMs: 100 }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit14-cert-')), faire = (nom) => { execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '30', '-subj', `/CN=${nom}`, '-keyout', join(d, `${nom}.cle`), '-out', join(d, `${nom}.cert`)], { stdio: 'ignore' }); };
  const poser = (nom, quoi) => writeFileSync(join(d, `${quoi}.pem`), readFileSync(join(d, `${nom}.${quoi}`)));
  const nomServi = (port) => new Promise((ok, ko) => { const c = tls.connect({ port, host: '127.0.0.1', rejectUnauthorized: false }, () => { const n = c.getPeerCertificate().subject.CN; c.destroy(); ok(n); }); c.on('error', ko); });
  let s;
  try {
    faire('premier.essai'); faire('second.essai'); poser('premier.essai', 'cert'); poser('premier.essai', 'cle');
    s = await servirRelais({ port: 0, portHttp: 0, dossier: join(d, 'pays'), cert: join(d, 'cert.pem'), cle: join(d, 'cle.pem'), domaine: 'essai.test', gardeHorloge: false });
    assert.equal(await nomServi(s.port), 'premier.essai');
    poser('second.essai', 'cert'); await attendre(500); assert.equal(await nomServi(s.port), 'premier.essai', 'la clé manque encore');
    poser('second.essai', 'cle'); assert.ok(await jusqua(async () => (await nomServi(s.port)) === 'second.essai', 5000));
  } finally { await s?.fermer(); rmSync(d, { recursive: true, force: true }); }
}));
