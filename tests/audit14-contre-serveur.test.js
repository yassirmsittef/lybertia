// Contre-audit du huitième audit (25 décembre 2026) : le serveur. Un vote échu pendant un arrêt ne se ferme pas avant que l'arrêt soit dit (2) ; des
// envois faux ne vident pas le budget commun de la marche (3) ; à une porte, des clés inventées ne ferment pas la source (4) ; une source qui répète de
// vieux actes ne retient pas le miroir (5) ; un corps qui n'arrive jamais ne garde pas une place (6).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as N from '../src/signature-pq.js';
import { LIMITES_MARCHE } from '../src/marche.js';
import { creerRelais } from '../src/relais.js';
import { LIMITES_RESEAU, confirmerHeure, servirRelais } from '../src/serveur.js';
import { geneseEssai } from './audit7-rejeu-banc.js';
import { dossier, paysAvecPieces, porte, refait } from './audit14-cles-banc.js';
import { HEURE, JOUR, PLAFONDS_LARGES, pays } from './audit14-monnaie-banc.js';

const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const jusqua = async (f, ms = 10_000) => { const fin = performance.now() + ms; while (performance.now() < fin) { if (await f()) return true; await attendre(50); } return false; };
const avecLimites = async (l, f) => { const avant = { ...LIMITES_RESEAU }; Object.assign(LIMITES_RESEAU, l); try { return await f(); } finally { for (const k of Object.keys(LIMITES_RESEAU)) delete LIMITES_RESEAU[k]; Object.assign(LIMITES_RESEAU, avant); } };

test('2 : après un arrêt de trois heures, « clore » envoyé dès la reprise ne ferme pas un vote échu pendant l’arrêt', async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit14-clore-')), but = Date.now() - 3 * HEURE;
  const W = pays({ attendre: 35, riches: [], noms: ['Ada', 'Bea', 'Cid', 'Dan'], creer: (w) => {
    w.h = but - 43 * JOUR;
    return creerRelais({ fichier: join(d, 'relais.db'), horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: geneseEssai(w.perso, { reseauEssai: { plafonds: PLAFONDS_LARGES } }) });
  } });
  const { Ada, Bea } = W.IA; let s;
  try {
    assert.ok(W.h < but - 7 * JOUR + HEURE, 'le pays est né assez tôt');
    W.h = but - 7 * JOUR + HEURE; W.r.menage();
    const vote = W.proposer('libre', 'Un vote utile', {}, Ada);
    while (W.h + 12 * HEURE < but - HEURE) { W.h += 12 * HEURE; W.r.menage(); }
    W.h = but; W.r.menage();
    const { cloture, etat } = W.proposition(vote);
    assert.ok(etat === 'ouverte' && cloture > but && cloture < Date.now(), 'il finit pendant l’arrêt');
    const { version, reglage, graine, publique, publiquePq, cle } = W.noeud;
    W.r.fermer();
    writeFileSync(join(d, 'noeud.json'), JSON.stringify({ version, reglage, graine, publique, publiquePq, cle }));
    s = await servirRelais({ port: 0, dossier: d, renommer: true, gardiens: [W.perso.publique] });
    const envoyer = async (i, action, corps) => { const r = await fetch(`http://127.0.0.1:${s.port}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(N.envelopperV2(i, W.reseau, action, corps, { maintenant: Date.now() })) }); return { statut: r.status, ...(await r.json()) }; };
    assert.equal(s.relais.alarmeHorloge()?.genre, 'avance', 'le Pays attend que son opérateur confirme l’heure');
    confirmerHeure({ dossier: d });
    const vus = [];
    // Le premier acte accepté ou refusé par le Pays lui-même : l'arrêt est alors déjà dit.
    assert.ok(await jusqua(async () => { const r = await envoyer(W.de(Bea), 'clore', { proposition: vote }); vus.push(r); return !s.relais.alarmeHorloge(); }, 15_000));
    vus.push(await envoyer(W.de(Bea), 'clore', { proposition: vote }));
    assert.ok(vus.every((r) => r.statut !== 200), JSON.stringify(vus.filter((r) => r.statut === 200)));
    const actes = s.relais.lireJournal(s.relais.dernierActe().id - 20, 100), dit = actes.find((a) => a.genre === 'menage' && a.contenu?.arret);
    assert.ok(dit, 'l’arrêt est dit');
    assert.ok(!actes.some((a) => a.contenu?.action === 'clore'));
    const p = (await envoyer(W.de(Ada), 'propositions', {})).propositions.find((x) => x.id === vote);
    assert.equal(p.etat, 'ouverte'); assert.ok(p.cloture - cloture > 2.9 * HEURE);
    assert.equal((await envoyer(W.de(Bea), 'voter', { citoyen: Bea, proposition: vote, choix: 'pour' })).statut, 200);
    // Et tant que l'arrêt n'est pas dit (le ménage échoue), rien ne s'écrit ; les lectures, si.
    const vrai = s.relais.arretADire; s.relais.arretADire = () => true;
    try {
      const r = await envoyer(W.de(Ada), 'voter', { citoyen: Ada, proposition: vote, choix: 'pour' });
      assert.equal(r.statut, 503); assert.match(r.erreur, /se réveille après un arrêt/);
      assert.equal((await envoyer(W.de(Ada), 'propositions', {})).statut, 200);
      // Un entretien en panne pour de bon (trois échecs de suite) ne ferme pas le Pays : on écrit de nouveau ; « clore », lui, attend.
      const panne = s.relais.panneEntretien; s.relais.panneEntretien = () => ({ depuis: 1, essais: 2 });
      try {
        assert.equal((await envoyer(W.de(Ada), 'voter', { citoyen: Ada, proposition: vote, choix: 'pour' })).statut, 503, 'deux échecs : on attend encore');
        s.relais.panneEntretien = () => ({ depuis: 1, essais: 3 });
        assert.equal((await envoyer(W.de(Ada), 'voter', { citoyen: Ada, proposition: vote, choix: 'pour' })).statut, 200);
        assert.equal((await envoyer(W.de(Ada), 'clore', { proposition: vote })).statut, 503);
      } finally { s.relais.panneEntretien = panne; }
    } finally { s.relais.arretADire = vrai; }
  } finally { await s?.fermer(); rmSync(d, { recursive: true, force: true }); }
});

test('3 : cent adresses d’un même réseau, sans aucune clé, n’empêchent personne de marcher ni de faire un geste', () => {
  const W = pays({ noms: ['Ada', 'Bea'], riches: [], attendre: 0 }), { Ada } = W.IA, i = W.de(Ada), m = W.r.marche; W.h += 60_000;
  const S = 'A'.repeat(86), K = 'A'.repeat(43), tente = (f) => { try { f(); return 'accepté'; } catch (e) { return `${e.statut} ${e.message}`; } };
  const pasFaux = (k) => ({ reseau: W.reseau, installation: K, citoyen: `x:${k}`, seq: 1, chemin: [[1, 1]], allure: 'marche', depuis: [0, 0], le: W.h, signature: S });
  const gesteFaux = (k) => ({ reseau: W.reseau, installation: K, citoyen: `x:${k}`, geste: { genre: 'place' }, le: W.h, signature: S });
  let seq = W.h;
  const pas = () => { const p = m.position(Ada).position.map(Math.round), o = { reseau: W.reseau, installation: i.publique, citoyen: Ada, seq: (seq += 1), chemin: [[p[0] + 20, p[1]]], allure: 'marche', depuis: p, le: W.h }; return tente(() => m.bouger({ ...o, signature: N.signerEd25519(i, N.DOMAINES.mouvement, o) }, { ip: '198.51.100.9' })); };
  const geste = () => { const o = { reseau: W.reseau, installation: i.publique, citoyen: Ada, geste: { genre: 'place', pose: 'debout', angle: seq % 360, ou: m.position(Ada).position.map(Math.round) }, le: W.h }; return tente(() => m.geste({ ...o, signature: N.signerEd25519(i, N.DOMAINES.geste, o) }, { ip: '198.51.100.9' })); };
  assert.equal(pas(), 'accepté'); W.h += 5000; assert.equal(geste(), 'accepté');
  const siens = [], refus = new Set();
  for (let sec = 0; sec < 12; sec += 1) {
    for (let t = 0; t < 1000; t += 50) { W.h += 50; for (let a = 0; a < 110; a += 1) for (const [f, x] of [[m.bouger, pasFaux], [m.geste, gesteFaux]]) refus.add(tente(() => f(x(a), { ip: `203.0.113.${a}` })).slice(0, 60)); }
    if (sec % 3 === 1) siens.push(pas()); if (sec % 3 === 2) siens.push(geste());
  }
  assert.deepEqual([...new Set(siens)], ['accepté'], JSON.stringify(siens));
  assert.ok([...refus].some((x) => /^429 Trop de mouvements depuis votre r/.test(x)) && [...refus].some((x) => /^429 Trop de gestes depuis votre/.test(x)), [...refus].join(' | '));
  // Un vrai citoyen qui signe mille gestes ne vide pas non plus le budget des autres : dix par seconde.
  const beaucoup = []; W.h += 5000;
  for (let k = 0; k < 40; k += 1) { const b = W.de(W.IA.Bea), o = { reseau: W.reseau, installation: b.publique, citoyen: W.IA.Bea, geste: { genre: 'objet', cle: `1,1,0:lampe`, etat: k % 10 }, le: W.h + k }; beaucoup.push(tente(() => m.geste({ ...o, signature: N.signerEd25519(b, N.DOMAINES.geste, o) }, { ip: `192.0.2.${k}` }))); }
  assert.ok(beaucoup.slice(LIMITES_MARCHE.gestesParSecondeCitoyen).every((x) => /^429 Trop vite/.test(x)), beaucoup.join(' | '));
  W.r.fermer();
});

test('4 et 5 : à une porte, des clés inventées ne font qu’un rattrapage par seconde ; une source qui répète de vieux actes ne retient pas le miroir', async () => {
  const P = await paysAvecPieces(['Ada', 'Bao']); let lectures = 0, ment = null;
  const entre = await porte(P.base, (q, rep) => { if (!q.url.startsWith('/pays/journal')) return; lectures += 1; if (ment) refait(rep, (j) => { j.actes = ment; }); });
  const m = await servirRelais({ port: 0, dossier: join(dossier('porte'), 'pays'), porteVers: entre.adresse, gardeHorloge: false, proxy: true });
  try {
    await m.suivre();
    const base = `http://127.0.0.1:${m.port}`, poster = async (corps, ip) => { const r = await fetch(`${base}/api`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify(corps) }); return { statut: r.status, ...(await r.json()) }; };
    const inconnue = (k) => { const g = Buffer.alloc(32); g.writeUInt32BE(k + 77, 0); const contenus = { bio: 'Personne.' }; return { enveloppe: N.envelopperV2(N.identiteDepuisGraine(g, 0), P.reseau, 'modifierProfil', { citoyen: 'x:moi' }, { contenus, maintenant: Date.now() }), contenus }; };
    const E = Array.from({ length: 24 }, (_, k) => inconnue(k)), t0 = performance.now(); lectures = 0;
    for (let tour = 0; tour < 3; tour += 1) { const l = await Promise.all(E.map((e, k) => poster(e, `203.0.113.${k + 1}`))); assert.ok(l.every((r) => r.statut >= 400 && r.statut < 500), JSON.stringify(l[0])); }
    // Un rattrapage lit une page (deux si la source a écrit entre-temps).
    const permis = 2 * (Math.ceil((performance.now() - t0) / 1000) + 1);
    assert.ok(lectures <= permis, `${lectures} lectures pour ${E.length * 3} envois, ${permis} permises`);
    // Née ailleurs à l'instant, une personne passe par la porte dès son premier geste.
    await P.naitre('Neuve');
    const n = await P.main('Neuve'), contenus = { bio: 'Je viens de naître.' };
    assert.equal((await poster({ enveloppe: N.envelopperV2(n.id, P.reseau, 'modifierProfil', { citoyen: n.cit }, { contenus, maintenant: Date.now() }), contenus }, '198.51.100.4')).statut, 200);
    // La source répète ses premiers actes, quoi qu'on demande.
    assert.equal((await m.suivre()).accord, true);
    ment = P.s.relais.lireJournal(0, 5); lectures = 0;
    const e = await Promise.race([m.suivre(), attendre(5000).then(() => null)]);
    assert.ok(e, 'le tour de suivi finit'); assert.ok(lectures <= 3, String(lectures));
    assert.equal(e.accord, false); assert.match(e.erreur, /journal refusé : La source ne rend que des actes d’avant/);
    // Elle redit la vérité : tout reprend. Puis elle glisse un acte changé parmi ceux d'avant.
    ment = null; assert.equal((await m.suivre()).accord, true);
    ment = P.s.relais.lireJournal(0, 5).map((a, k) => (k === 3 ? { ...a, empreinte: 'f'.repeat(64) } : a));
    const f = await m.suivre(); assert.equal(f.accord, false); assert.match(f.erreur, /À l’acte n° 4, la source raconte une autre histoire/);
  } finally { await m.fermer(); await entre.fermer(); await P.s.fermer(); }
});

test('6 : un corps qui n’arrive jamais ne garde pas une place ; un envoi arrivé en entier et un flux ouvert, si', () => avecLimites({ connexions: 20, connexionsParAdresse: 1000, connexionsParPrefixe: 1000, lecturesParMinute: 10_000, calculMsParMinute: 600_000 }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'audit14-corps-')), s = await servirRelais({ port: 0, dossier: join(d, 'pays'), gardeHorloge: false });
  const ouvrir = (texte) => { const k = net.connect(s.port, '127.0.0.1'), v = { k, coupe: false, texte: '', plein: false }; k.on('error', (e) => { v.plein = e.code === 'ENOBUFS'; }); k.on('close', () => { v.coupe = true; }); k.on('data', (x) => { v.texte += x.toString('latin1'); }); k.write(texte); return v; };
  // La machine d'essai qui manque de mémoire pour ses connexions (ENOBUFS) n'est pas un refus du Pays : on attend un peu, et l'on redemande.
  const page = async () => { for (let k = 0; ; k += 1) { const x = await new Promise((ok) => { http.get({ host: '127.0.0.1', port: s.port, path: '/pays', agent: false, timeout: 20_000 }, (r) => { r.resume(); r.on('end', () => ok(r.statusCode)); r.on('close', () => ok('coupée')); }).on('timeout', function () { this.destroy(); ok('muet'); }).on('error', (e) => ok(e.code)); }); if (x !== 'ENOBUFS' || k > 40) return x; await attendre(250); } };
  const flux = ouvrir('GET /pays/presence HTTP/1.1\r\nHost: x\r\n\r\n'), tous = [flux]; let fini = false;
  // Un envoi complet dont la réponse tarde : le serveur a tout reçu, et travaille encore.
  let repondre; const lent = s.relais.traiter; s.serveur.prependListener('request', (q, r) => { if (q.url === '/lent') repondre = r; });
  try {
    assert.ok(await jusqua(() => flux.texte.includes('200 OK')));
    const complet = ouvrir('POST /lent HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}'); tous.push(complet);
    assert.ok(await jusqua(() => repondre));
    const tenir = () => { if (fini) return; const v = ouvrir('POST /api HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{'); tous.push(v); v.k.on('close', () => setTimeout(tenir, v.plein ? 500 : 5)); };
    for (let k = 0; k < 40; k += 1) tenir();
    await attendre(300);
    const vus = []; for (let k = 0; k < 25; k += 1) { vus.push(await page()); await attendre(15); }
    assert.deepEqual([...new Set(vus)], [200], JSON.stringify(vus));
    assert.ok(tous.length > 60, String(tous.length)); assert.equal(flux.coupe, false, 'le flux ouvert reste ouvert');
  } finally { fini = true; for (const v of tous) v.k.destroy(); assert.equal(s.relais.traiter, lent); await s.fermer(); rmSync(d, { recursive: true, force: true }); }
}));
