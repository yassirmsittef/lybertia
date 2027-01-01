// La démonstration (demo.js) : elle était cassée par les règles 13 sans que rien ne le dise. Elle doit naître, se peupler jusqu'au
// bout et montrer ce qu'elle annonce ; une histoire interrompue ne doit jamais être servie à moitié.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
// Lance la démonstration sur un port libre (PORT=0) ; rend son adresse dès qu'elle la dit.
const lancer = (dossier) => new Promise((ok, non) => {
  const p = spawn(process.execPath, [join(RACINE, 'demo.js')], { env: { ...process.env, DEMO_DATA: dossier, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let t = '';
  const lire = (m) => { t += m; const u = /Démonstration du Pays : (http:\/\/127\.0\.0\.1:\d+)\/pays/.exec(t); if (u) ok({ p, base: u[1] }); };
  p.stdout.on('data', lire); p.stderr.on('data', lire);
  p.on('exit', (code) => non(new Error(`la démonstration s’est arrêtée (${code}) : ${t.slice(0, 600)}`)));
});

test('la démonstration naît, se peuple jusqu’au bout, et montre ce qu’elle annonce', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'demo-test-'));
  writeFileSync(join(dossier, 'histoire.db'), 'une histoire interrompue');
  let d = null;
  try {
    d = await lancer(dossier);
    assert.ok(!existsSync(join(dossier, 'histoire.db')), 'l’histoire interrompue est recommencée, puis prend son vrai nom');
    const x = await (await fetch(`${d.base}/pays/donnees`)).json();
    assert.equal(x.citoyens.length, 16);
    assert.equal(x.lieux.length, 4); assert.ok(x.lieux.every((l) => l.membres.length >= 2 && l.paroles.length >= 1), 'des citoyens et des paroles dans chaque lieu');
    assert.equal(x.terre.batiments.length, 3); assert.ok(x.terre.quartiers.length >= 1);
    assert.equal(x.demandes.length, 2); assert.equal(x.offres.length, 4); assert.equal(x.ameliorations.length, 1); assert.equal(x.chantiers.length, 1);
    assert.equal(x.propositions.filter((p) => p.etat === 'ouverte').length, 3, 'des votes ouverts aujourd’hui');
    assert.deepEqual(x.institutions.filter((i) => ['Administration', 'Accueil', 'Archiviste', 'Trésorier', 'Urbaniste'].includes(i.nom)).map((i) => i.membres.length > 0), [true, true, true, true, true]);
    for (const u of ['/', '/valeur', '/pays', '/pays/monde', '/pays/entrer', '/createur']) assert.equal((await fetch(d.base + u)).status, 200, u);
    // D70 : les modèles du Monde voyagent compressés pour qui sait les ouvrir, et disent la même chose dans les deux cas.
    const modele = async (codage) => { const r = await fetch(`${d.base}/pays/matieres/interieurs.bin`, { headers: { 'Accept-Encoding': codage } }); return { codage: r.headers.get('content-encoding'), octets: Buffer.from(await r.arrayBuffer()) }; }, brut = await modele('identity'), compresse = await modele('br');
    assert.equal(brut.codage, null); assert.equal(compresse.codage, 'br'); assert.equal(compresse.octets.subarray(0, 10).toString(), 'PAYSOBJET1'); assert.ok(compresse.octets.equals(brut.octets));
  } finally { if (d) { d.p.removeAllListeners('exit'); d.p.kill(); await new Promise((ok) => d.p.once('exit', ok)); } rmSync(dossier, { recursive: true, force: true }); }
});
