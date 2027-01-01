// Le Relais chez nous, sans hébergeur ni proxy (src/serveur.js) : il sert lui-même le HTTPS, répond aux défis de
// certificat sur le port HTTP et y renvoie tout le reste vers HTTPS, recharge un certificat renouvelé, et se sauvegarde.
// Un certificat d'essai est fabriqué avec openssl ; sans openssl, le test est passé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { request as requeteHttps } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { servirRelais } from '../src/serveur.js';

const openssl = (() => { try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
function certificat(dossier, nom) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-days', '1', '-subj', `/CN=${nom}`,
    '-keyout', join(dossier, 'cle.pem'), '-out', join(dossier, 'cert.pem')], { stdio: 'ignore' });
}
// Une requête HTTPS qui accepte le certificat d'essai, et rend aussi le nom inscrit dans le certificat présenté.
const https = (port, chemin) => new Promise((ok, ko) => {
  const r = requeteHttps({ host: '127.0.0.1', port, path: chemin, rejectUnauthorized: false, agent: false, headers: { Connection: 'close' } }, (res) => {
    const nom = res.socket.getPeerCertificate()?.subject?.CN;   // à lire tout de suite : la connexion est rendue à la fin
    let corps = ''; res.on('data', (m) => { corps += m; });
    res.on('end', () => ok({ statut: res.statusCode, corps, entetes: res.headers, nom }));
  });
  r.on('error', ko); r.end();
});

test('HTTPS sans proxy, défis de certificat, renvoi vers HTTPS, certificat rechargé, sauvegardes', { skip: !openssl && 'openssl absent' }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'relais-tls-'));
  certificat(d, 'premier.essai');
  const acme = join(d, 'acme');
  mkdirSync(join(acme, '.well-known', 'acme-challenge'), { recursive: true });
  writeFileSync(join(acme, '.well-known', 'acme-challenge', 'JetonDEssai_0123456789'), 'JetonDEssai_0123456789.empreinte');
  // Deuxième audit (S8) : le port 80 ne renvoie que vers le domaine réglé (ici, 127.0.0.1).
  const s = await servirRelais({ port: 0, portHttp: 0, dossier: join(d, 'donnees'), cert: join(d, 'cert.pem'), cle: join(d, 'cle.pem'), acme, sauvegardes: join(d, 'sauvegardes'), domaine: '127.0.0.1' });
  try {
    assert.equal(s.tls, true);
    const sante = await https(s.port, '/api/sante');
    assert.equal(sante.statut, 200);
    assert.equal(sante.nom, 'premier.essai');
    assert.equal(sante.entetes['strict-transport-security'], 'max-age=31536000');

    const base = `http://127.0.0.1:${s.portHttp}`;
    const defi = await fetch(`${base}/.well-known/acme-challenge/JetonDEssai_0123456789`);
    assert.equal(await defi.text(), 'JetonDEssai_0123456789.empreinte');
    for (const piege of ['/.well-known/acme-challenge/..%2f..%2fcle.pem', '/.well-known/acme-challenge/court', '/.well-known/acme-challenge/../../cle.pem']) { const r = await fetch(`${base}${piege}`, { redirect: 'manual' }); assert.notEqual(r.status, 200, piege); assert.doesNotMatch(await r.text(), /PRIVATE KEY/, piege); }
    const renvoi = await fetch(`${base}/pays?x=1`, { redirect: 'manual' });
    assert.equal(renvoi.status, 301);
    assert.match(renvoi.headers.get('location'), /^https:\/\/127\.0\.0\.1:\d+\/pays$/);
    assert.equal((await fetch(`${base}/api`, { method: 'POST', redirect: 'manual' })).status, 301);   // rien ne se traite en clair

    // Un certificat renouvelé : le Relais le prend sans s'arrêter (surveillé chaque minute ; on force ici la relecture).
    certificat(d, 'renouvele.essai');
    s.serveur.setSecureContext({ cert: readFileSync(join(d, 'cert.pem')), key: readFileSync(join(d, 'cle.pem')) });
    assert.equal((await https(s.port, '/api/sante')).nom, 'renouvele.essai');

    // La sauvegarde du jour : un fichier SQLite complet, lisible seul ; une seule par jour. Deuxième audit (S7) : coffres.db
    // et boite.db aussi.
    const fichiers = readdirSync(join(d, 'sauvegardes')).filter((x) => x.startsWith('relais-'));
    assert.equal(fichiers.length, 1);
    assert.deepEqual(readdirSync(join(d, 'sauvegardes')).map((x) => x.split('-')[0]).sort(), ['boite', 'coffres', 'relais']);
    assert.match(fichiers[0], /^relais-\d{4}-\d{2}-\d{2}\.db$/);
    const copie = new DatabaseSync(join(d, 'sauvegardes', fichiers[0]));
    assert.equal(copie.prepare('SELECT COUNT(*) AS n FROM articles').get().n, 14);
    copie.close();
    await s.sauvegarde();
    assert.equal(readdirSync(join(d, 'sauvegardes')).length, 3);
    // Les 14 dernières seulement.
    for (let i = 1; i <= 20; i += 1) writeFileSync(join(d, 'sauvegardes', `relais-2020-01-${String(i).padStart(2, '0')}.db`), '');
    await s.sauvegarde();
    const restent = readdirSync(join(d, 'sauvegardes')).filter((x) => x.startsWith('relais-')).sort();
    assert.equal(restent.length, 14);
    assert.ok(existsSync(join(d, 'sauvegardes', fichiers[0])));
  } finally { await s.fermer(); }
});

test('premier démarrage sans certificat : le port HTTP répond aux défis, puis le Relais démarre dès que le certificat arrive', { skip: !openssl && 'openssl absent' }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'relais-tls-'));
  const acme = join(d, 'acme');
  mkdirSync(join(acme, '.well-known', 'acme-challenge'), { recursive: true });
  writeFileSync(join(acme, '.well-known', 'acme-challenge', 'PremierJeton_0123456789'), 'ok');
  // Un port libre, connu d'avance, pour le HTTP.
  const { createServer } = await import('node:net');
  const portHttp = await new Promise((ok) => { const t = createServer().listen(0, '127.0.0.1', () => { const p = t.address().port; t.close(() => ok(p)); }); });
  const depart = servirRelais({ port: 0, portHttp, dossier: join(d, 'donnees'), cert: join(d, 'cert.pem'), cle: join(d, 'cle.pem'), acme });
  let pret = false; depart.then(() => { pret = true; });
  let defi;
  for (let i = 0; i < 40 && !defi; i += 1) { try { defi = await fetch(`http://127.0.0.1:${portHttp}/.well-known/acme-challenge/PremierJeton_0123456789`); } catch { await new Promise((ok) => setTimeout(ok, 50)); } }
  assert.equal(await defi.text(), 'ok');
  assert.equal(pret, false);                      // pas de certificat : pas de Relais en clair
  certificat(d, 'premier.essai');                 // le client ACME vient de l'obtenir
  const s = await depart;
  try { assert.equal((await https(s.port, '/api/sante')).statut, 200); } finally { await s.fermer(); }
});
