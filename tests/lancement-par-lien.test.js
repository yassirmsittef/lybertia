// Revérification du 23 décembre 2026 : l'installateur pose le code derrière un lien (/usr/local/lybertia → /usr/local/lybertia-<version>).
// Un programme lancé par ce lien comparait son adresse à celle du vrai dossier, ne se reconnaissait pas, et finissait sans rien faire
// ni rien dire, avec le code 0. Chacun doit agir de la même façon par le lien et par son vrai chemin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const programmes = ['src', 'outils', 'outils/matieres', 'residente', 'service'].flatMap((d) => readdirSync(join(RACINE, d)).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`))
  .filter((f) => /if \(process\.argv\[1\]/.test(readFileSync(join(RACINE, f), 'utf8')));

test('chaque programme compare les vrais chemins, des deux côtés', () => {
  assert.ok(programmes.length >= 20, `programmes trouvés : ${programmes.length}`);
  for (const f of programmes) {
    const s = readFileSync(join(RACINE, f), 'utf8');
    assert.match(s, /realpathSync\(resolve\(process\.argv\[1\]\)\) === realpathSync\(fileURLToPath\(import\.meta\.url\)\)/, f);
    assert.match(s, /if \(process\.argv\[1\] && lance\(\)\)/, f);
  }
});

// Sans argument (ou avec « noeud », « --aide »), ces programmes disent leur mode d'emploi, ou ce qui leur manque, puis s'arrêtent.
const SANS_EFFET = { 'src/serveur.js': ['noeud'], 'src/agent.js': [], 'src/client.js': [], 'residente/vie.js': [], 'outils/captures.mjs': [], 'outils/copie-publique.mjs': [],
  'outils/createur.mjs': [], 'outils/page-attente.mjs': [], 'outils/publier-version.mjs': [], 'outils/refonder.mjs': [], 'outils/site-documentation.mjs': [],
  'outils/traductions.mjs': [], 'outils/verifier-guichet.mjs': [], 'outils/verifier-porte.mjs': [], 'outils/verifier-unicode.mjs': ['--aide'], 'outils/vente.mjs': [], 'outils/verifier-version.mjs': [] };

const lancer = (chemin, args, dossier) => new Promise((ok) => {
  const env = { PATH: process.env.PATH, HOME: dossier, LANG: 'fr_FR.UTF-8', PAYS_LANGUE: 'fr' };
  const p = spawn(process.execPath, [chemin, ...args], { cwd: dossier, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let dit = '';
  p.stdout.on('data', (d) => { dit += d; }); p.stderr.on('data', (d) => { dit += d; });
  const minuteur = setTimeout(() => p.kill('SIGKILL'), 60_000);
  p.on('close', (code) => { clearTimeout(minuteur); ok({ code, dit: dit.trim() }); });
});

test('par le lien, chaque programme dit la même chose que par son vrai chemin, et jamais rien', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'lybertia-lien-')), lien = join(dossier, 'lybertia');
  symlinkSync(RACINE, lien);
  try {
    const file = Object.entries(SANS_EFFET), faits = [];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let x = file.shift(); x; x = file.shift()) {
        const [f, args] = x;
        // Deux de ces outils restent chez le créateur : une version téléchargée ne les a pas.
        if (['outils/page-attente.mjs', 'outils/site-documentation.mjs'].includes(f) && !existsSync(join(RACINE, f))) { faits.push(f); continue; }
        const vrai = await lancer(join(RACINE, f), args, dossier), par = await lancer(join(lien, f), args, dossier);
        assert.notEqual(par.dit, '', `${f} : muet par le lien`);
        assert.deepEqual({ code: par.code, dit: par.dit.replaceAll(lien, RACINE) }, { code: vrai.code, dit: vrai.dit }, f);
        faits.push(f);
      }
    }));
    assert.equal(faits.length, Object.keys(SANS_EFFET).length);
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});
