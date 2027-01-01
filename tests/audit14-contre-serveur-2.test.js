// Seconde contre-vérification du serveur (CONTRE-SERVEUR2-4 à 10). Chaque essai rejoue la preuve de celui qui a trouvé le défaut.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { LIMITES_RESEAU, servirRelais } from '../src/serveur.js';
import { clientPays } from '../src/client.js';
import { comparerPortes } from '../src/porte.js';
import { identiteAGarder } from '../src/signataire.js';
import { rapport } from '../outils/verifier-porte.mjs';
import { avancer, dossier, identite, pays, porte, rate, refait } from './audit14-cles-banc.js';

const HEURE = 3_600_000, RACINE = fileURLToPath(new URL('..', import.meta.url)), attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('4 : la clé de la machine perdue, trois heures d’arrêt : le créateur en déclare une neuve, et le Pays reprend', async () => {
  const P = await pays(); await P.naitre('Ada'); await P.s.fermer(); avancer(3 * HEURE);
  const d = join(dossier('sans-cle'), 'pays'); cpSync(P.chezLui, d, { recursive: true }); rmSync(join(d, 'noeud.json'), { force: true });
  const s = await servirRelais({ port: 0, dossier: d, gardiens: [identite(7).publique], gardeHorloge: false }), base = `http://127.0.0.1:${s.port}`;
  try {
    const g = await clientPays({ relais: base, cles: identiteAGarder(identite(7)) }), neuve = JSON.parse(readFileSync(join(d, 'noeud.json'), 'utf8'));
    assert.equal(s.relais.tientLaSource(), false); assert.ok(s.relais.arretADire());
    assert.match((await rate(() => g.appeler('clore', { proposition: 1 })))?.message ?? 'PASSÉ', /se réveille après un arrêt/, 'aucun vote ne se ferme avant que l’arrêt soit dit');
    await g.appeler('cleSource', { publique: neuve.publique, publiquePq: neuve.publiquePq });
    assert.equal(s.relais.tientLaSource(), true); s.relais.menage({ direct: true });
    const m = s.relais.lireJournal(0).findLast((a) => a.genre === 'menage'); assert.equal(m.contenu?.arret, true, 'le ménage dit l’arrêt, une fois la clé là');
    await g.appeler('inscrire', { pseudo: 'De retour' });
  } finally { await s.fermer(); }
});

test('7 : un miroir dont la base est occupée ne se dit pas « en désaccord » avec la source ; il le dit d’un vrai refus', async () => {
  const P = await pays(), chez = join(dossier('miroir'), 'm'), m = await servirRelais({ port: 0, dossier: chez, miroir: P.base, gardeHorloge: false });
  try {
    assert.equal((await m.suivre()).accord, true); await P.g.appeler('inscrire', { pseudo: 'Un autre nom' });
    const db = new DatabaseSync(join(chez, 'relais.db')); db.exec('BEGIN IMMEDIATE'); let e;
    try { e = await m.suivre(); } finally { db.exec('ROLLBACK'); db.close(); }
    assert.equal(e.accord, true); assert.match(e.erreur, /^ce nœud n’arrive pas à écrire/); assert.deepEqual(((x) => [x.accord, x.erreur])(await m.suivre()), [true, null]);
    // Le disque plein au milieu d'un acte : SQLite annule tout de lui-même ; l'annulation du point d'arrêt cachait la vraie raison.
    await P.g.appeler('inscrire', { pseudo: 'Encore un nom' }); const exec = DatabaseSync.prototype.exec; let pleins = 0;
    DatabaseSync.prototype.exec = function (q) { if (!pleins && /^RELEASE sp/.test(q)) { pleins += 1; exec.call(this, 'ROLLBACK'); throw Object.assign(new Error('database or disk is full'), { code: 'ERR_SQLITE_ERROR', errcode: 13 }); } return exec.call(this, q); };
    try { e = await m.suivre(); } finally { DatabaseSync.prototype.exec = exec; }
    assert.equal(pleins, 1); assert.equal(e.accord, true); assert.match(e.erreur, /^ce nœud n’arrive pas à écrire/); assert.deepEqual(((x) => [x.accord, x.erreur])(await m.suivre()), [true, null]);
  } finally { await m.fermer(); await P.s.fermer(); }
});

test('8 : une porte coupée pendant le rejeu n’est pas « menteuse » ; une porte figée dans le passé n’est pas « d’accord »', async () => {
  const P = await pays(); await P.naitre('Ada');
  const comparer = async (changer) => { const p = await porte(P.base, changer); try { return (await comparerPortes({ source: P.base, portes: [p.adresse], rejouer: true, attente429Ms: 50 })); } finally { await p.fermer(); } };
  try {
    let r = await comparer((q, rep) => { if (/depuis=0&limite=[2-9]/.test(q.url)) { rep.statut = 502; rep.corps = Buffer.from('{}'); } });
    assert.equal(r.portes[0].verdict, 'en retard'); assert.match(r.portes[0].raisons.join(), /journal illisible.*502/); assert.match(rapport(r).at(-1), /rien n’est prouvé/);
    r = await comparer((q, rep) => { if (/depuis=0&limite=[2-9]/.test(q.url)) refait(rep, (j) => { j.actes[2].contenu = { faux: 1 }; }); }); assert.equal(r.portes[0].verdict, 'menteuse', 'un journal retouché reste un mensonge');
    // Elle montre pour toujours le pays d'aujourd'hui.
    const fige = await (await fetch(`${P.base}/pays/empreinte`)).json(), jusquA = fige.acte ?? fige.dernier; await P.g.appeler('inscrire', { pseudo: 'La suite' });
    const passe = (q, rep) => { if (q.url === '/pays/empreinte') { rep.statut = 200; rep.corps = Buffer.from(JSON.stringify(fige)); } if (q.url.startsWith('/pays/journal')) refait(rep, (j) => { j.actes = j.actes.filter((a) => a.id <= jusquA); }); };
    r = await comparer(passe); assert.equal(r.portes[0].verdict, 'd’accord', 'un acte de retard, il y a un instant'); assert.match(rapport(r)[1], /1 de retard/);
    avancer(11 * 60_000); r = await comparer(passe); assert.equal(r.portes[0].verdict, 'en retard'); assert.match(r.portes[0].raisons.join(), /1 acte\(s\) de retard.*dix minutes/);
    assert.equal((await comparer()).portes[0].verdict, 'd’accord');
  } finally { await P.s.fermer(); }
});

test('5 et 9 : un envoi lent passe après les connexions muettes, et des fichiers lus au ralenti ne ferment pas le Pays', async () => {
  const avant = { ...LIMITES_RESEAU }, adresses = new Map(), emettre = net.Server.prototype.emit; let P = null; const tout = [];
  net.Server.prototype.emit = function (nom, s, ...r) { if (nom === 'connection' && adresses.has(s?.remotePort)) Object.defineProperty(s, 'remoteAddress', { value: adresses.get(s.remotePort), configurable: true }); return emettre.call(this, nom, s, ...r); };
  // L'adresse de chacun se décide avant qu'il arrive : par le port d'où il part.
  const port = () => new Promise((ok, ko) => { const x = net.createServer(); x.once('error', ko); x.listen(0, '127.0.0.1', () => { const n = x.address().port; x.close(() => ok(n)); }); });
  const ouvrir = async (ip, ecrit, lit = true) => {
    const localPort = await port(); adresses.set(localPort, ip); const s = net.connect({ port: P.s.port, host: '127.0.0.1', localPort }); tout.push(s); s.recu = ''; s.coupe = false; s.on('error', () => {}); s.on('close', () => { s.coupe = true; });
    await new Promise((ok) => { s.once('connect', ok); s.once('close', ok); }); if (ecrit && !s.coupe) s.write(ecrit); if (lit) s.on('data', (x) => { s.recu += x.toString('latin1', 0, 40); }); else s.pause(); return s;
  };
  try {
    P = await pays(); Object.assign(LIMITES_RESEAU, { connexions: 100, connexionsParAdresse: 10, connexionsParPrefixe: 30 }); await P.s.fermer(); P = await pays();
    const lent = await ouvrir('198.51.100.7', 'POST /api HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 3000\r\n\r\n{"a":"'), t = setInterval(() => { if (!lent.coupe) lent.write('x'.repeat(20)); }, 100);
    for (let i = 0; i < 40; i += 1) await ouvrir(`198.51.100.${50 + (i % 4)}`);
    await attendre(200); clearInterval(t); assert.equal(lent.coupe, false, 'l’envoi qui avance reste'); assert.ok(tout.filter((s) => s.coupe).length >= 10, 'des muettes ont cédé');
    for (const s of tout.splice(0)) s.destroy(); await attendre(300);
    const flux = await ouvrir('203.0.0.1', 'GET /pays/presence HTTP/1.1\r\nHost: x\r\n\r\n');
    // 92 places sur 100 prises par quatre réseaux, chacune sur un gros fichier que personne ne lit.
    for (let i = 0; i < 92; i += 1) await ouvrir(`203.0.${i % 4}.${1 + (i % 12)}`, 'GET /pays/matieres/habitants.bin HTTP/1.1\r\nHost: x\r\n\r\n', false);
    await attendre(2300); const visites = [];
    for (let i = 0; i < 12; i += 1) { const v = await ouvrir(`192.0.${i}.9`, 'GET /api/sante HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'); visites.push(v); }
    for (let i = 0; i < 60 && visites.some((v) => !v.coupe); i += 1) await attendre(50);
    assert.deepEqual(visites.map((v) => /^HTTP\/1.1 200/.test(v.recu)), visites.map(() => true)); assert.match(flux.recu, /200 OK/); assert.equal(flux.coupe, false, 'un flux ouvert ne cède pas');
    // Troisième passe : quatre-vingt-treize réseaux d'une place (aucun ne tient plus d'un soixante-quatrième des places), puis vingt de six, plus de lecteurs
    // que de places. Les visiteurs arrivent tous, puis disent leur requête un peu après : aucun ne perd sa place au suivant.
    for (const [reseaux, chacun] of [[93, 1], [20, 6]]) {
      for (const s of tout.splice(0)) s.destroy(); await attendre(300);
      for (let i = 0; i < reseaux * chacun; i += 1) await ouvrir(`10.${i % reseaux}.0.${1 + Math.floor(i / reseaux) % 12}`, 'GET /pays/matieres/habitants.bin HTTP/1.1\r\nHost: x\r\n\r\n', false);
      await attendre(2300); let v = [], debut;
      // Un visiteur a une seconde pour dire sa requête : sur une machine trop lente pour les faire tous arriver dans ce temps, on recommence.
      for (let essai = 0; essai < 8; essai += 1) {
        for (const x of v) x.destroy(); v = []; debut = performance.now();
        for (let i = 0; i < 20; i += 1) v.push(await ouvrir(`192.1.${i}.9`));
        await attendre(150); if (performance.now() - debut < 800) break;
      }
      for (const x of v) if (!x.coupe) x.write('GET /api/sante HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
      for (let i = 0; i < 60 && v.some((x) => !x.coupe); i += 1) await attendre(50);
      assert.equal(v.filter((x) => /^HTTP\/1.1 200/.test(x.recu)).length, 20, `${reseaux} réseaux de ${chacun}`);
    }
  } finally { net.Server.prototype.emit = emettre; for (const s of tout) s.destroy(); Object.assign(LIMITES_RESEAU, avant); await P?.s.fermer(); }
});

test('10 : une option mal tapée arrête createur.mjs et verifier-porte.mjs, avant de rien faire', () => {
  const cles = join(dossier('outil'), 'c.json'); writeFileSync(cles, JSON.stringify(identiteAGarder(identite(9))));
  const jouer = (outil, ...a) => { const r = spawnSync(process.execPath, [join(RACINE, 'outils', outil), ...a], { encoding: 'utf8', env: { ...process.env, PAYS_LANGUE: 'fr' } }); return { code: r.status, dit: r.stdout + r.stderr }; };
  for (const [a, dit] of [[['cle-boite', '--cles', cles, '--rangs', '2'], /Option inconnue : --rangs/], [['declarer', '--cles', cles, '--numero', '1', '--titre', 'T', '--texte', 'Bonjour', 'le', 'monde'], /Un mot en trop : « le »/]]) { const r = jouer('createur.mjs', ...a); assert.equal(r.code, 1); assert.match(r.dit, dit); assert.doesNotMatch(r.dit, /signature/); }
  assert.match(jouer('createur.mjs', 'cle-boite', '--cles', cles, '--rang', '2').dit, /x25519/);
  const r = jouer('verifier-porte.mjs', 'http://127.0.0.1:9', '--source', 'http://127.0.0.1:9', '--rejoue'); assert.equal(r.code, 1); assert.match(r.dit, /Option inconnue : --rejoue/);
});
