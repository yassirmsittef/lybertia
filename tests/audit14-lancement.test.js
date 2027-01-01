// Huitième audit (25 décembre 2026) : ce que l'audit du lancement a prouvé. Un miroir dit quand la source a perdu des actes ou raconte une
// autre histoire ; une source sans sa clé le montre ; une version ne se signe pas avec un fichier oublié ni un faux numéro ; la page
// d'attente n'annonce « ouvert » que si le pays répond.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { clientPays, creerCles } from '../src/client.js';
import { servirRelais } from '../src/serveur.js';
import { controlerAvant } from '../outils/publier-version.mjs';
import { LANGUES_ATTENTE, OUVERTURE, scriptAttente } from '../outils/page-attente.mjs';
import { geneseEssai, id } from './audit7-rejeu-banc.js';
import { SANS_GIT } from './git-banc.js';

test('la source repart d’une vieille copie : le miroir dit « en désaccord », et une source sans sa clé le montre', async () => {
  const D = mkdtempSync(join(tmpdir(), 'lancement-')), ouverts = new Set(), dits = [], avertir = console.warn;
  console.warn = (...x) => dits.push(x.join(' '));
  const lancer = async (options) => { const s = await servirRelais({ gardeHorloge: false, ...(options.miroir ? {} : { gardiens: [id(3).publique], genese: geneseEssai(id(3)) }), ...options }); ouverts.add(s);
    // Les connexions gardées vers le serveur d'avant, au même port, tombent à leur premier usage : on les use ici.
    for (let i = 0; i < 4; i += 1) await fetch(`http://127.0.0.1:${s.port}/api/sante`).then((r) => r.text()).catch(() => {});
    return s; };
  const arreter = async (s) => { ouverts.delete(s); await s.fermer(); };
  try {
    let source = await lancer({ port: 0, dossier: join(D, 'pays') });
    const port = source.port, base = `http://127.0.0.1:${port}`;
    let n = 0;
    const naitre = async () => { const f = join(D, `c${n += 1}.json`); creerCles(f); await (await clientPays({ relais: base, cles: f })).appeler('inscrire', { pseudo: `Habitant ${n}` }); };
    await naitre();
    await arreter(source); cpSync(join(D, 'pays'), join(D, 'vieille'), { recursive: true });
    source = await lancer({ port, dossier: join(D, 'pays') });
    for (let i = 0; i < 4; i += 1) await naitre();
    const miroir = await lancer({ port: 0, dossier: join(D, 'miroir'), miroir: base });
    assert.deepEqual([(await miroir.suivre()).accord, dits.filter((x) => /DÉSACCORD/.test(x)).length], [true, 0]);
    const ici = miroir.relais.dernierActe().id;

    // La vieille copie : quatre actes ont disparu. Le premier tour ne juge pas (une réponse peut être en retard) ; le second le dit.
    await arreter(source); source = await lancer({ port, dossier: join(D, 'vieille') });
    await miroir.suivre();
    let e = await miroir.suivre();
    assert.equal(e.accord, false); assert.match(e.erreur, /la source a perdu des actes/);
    assert.equal(dits.filter((x) => /EN DÉSACCORD avec la source/.test(x)).length, 1, 'le journal du service le dit, une fois');
    // Une autre histoire commence, plus courte que la nôtre, puis plus longue : toujours en désaccord, et notre histoire est gardée.
    await naitre();
    await miroir.suivre(); e = await miroir.suivre();
    assert.equal(e.accord, false); assert.match(e.erreur, /raconte une autre histoire/);
    while (source.relais.dernierActe().id <= ici) await naitre();
    e = await miroir.suivre();
    assert.equal(e.accord, false); assert.match(e.erreur, /journal refusé/);
    assert.equal(miroir.relais.dernierActe().id, ici);
    // Le vrai pays revient : le miroir s'accorde de nouveau.
    await arreter(source); source = await lancer({ port, dossier: join(D, 'pays') });
    await naitre(); e = await miroir.suivre();
    assert.deepEqual([e.accord, e.erreur], [true, null]);

    // LANCEMENT-8 : la même base, avec une autre clé de machine.
    const sante = async () => (await fetch(`${base}/api/sante`)).json();
    let s = await sante();
    assert.deepEqual([s.cleSource, s.entretien.etat], ['ok', 'ok']);
    await arreter(source); rmSync(join(D, 'pays', 'noeud.json'));
    source = await lancer({ port, dossier: join(D, 'pays') });
    s = await sante();
    assert.deepEqual([s.cleSource, s.entretien.etat], ['absente', 'arrêté']); assert.match(s.entretien.message, /clé/);
  } finally { console.warn = avertir; for (const s of ouverts) await s.fermer(); rmSync(D, { recursive: true, force: true }); }
});

test('une version ne se signe ni avec un numéro que package.json ne dit pas, ni en oubliant un fichier', { skip: SANS_GIT }, () => {
  const D = mkdtempSync(join(tmpdir(), 'version-'));
  try {
    writeFileSync(join(D, 'package.json'), '{"version":"0.1.0"}'); mkdirSync(join(D, 'publication')); writeFileSync(join(D, 'publication', 'posts.md'), 'x'); writeFileSync(join(D, '.gitignore'), 'data/\n');
    const git = (...a) => execFileSync('git', ['-C', D, '-c', 'core.fsmonitor=false', '-c', 'user.name=x', '-c', 'user.email=x@example.org', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe' });
    git('init', '-q'); git('add', 'package.json', '.gitignore'); git('commit', '-qm', 'x');
    mkdirSync(join(D, 'data')); writeFileSync(join(D, 'data', 'x'), 'x');
    controlerAvant({ source: D }); controlerAvant({ source: D, version: '0.1.0' });
    assert.throws(() => controlerAvant({ source: D, version: '0.1.1' }), /package\.json dit 0\.1\.0, et vous signez 0\.1\.1/);
    mkdirSync(join(D, 'src')); writeFileSync(join(D, 'src', 'neuf.js'), '');
    assert.throws(() => controlerAvant({ source: D }), /Git ne suit pas encore 1 fichier\(s\).*src\/neuf\.js/);
    // LENTEURS-7 (tests/audit14-verificateur-2.test.js) : suivi ne suffit pas, il faut l'avoir enregistré.
    git('add', 'src/neuf.js'); assert.throws(() => controlerAvant({ source: D }), /pas encore enregistré 1 changement\(s\).*src\/neuf\.js/);
    git('commit', '-qm', 'y'); controlerAvant({ source: D });
  } finally { rmSync(D, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test('la page d’attente n’annonce l’ouverture que si le pays répond à cette adresse', async () => {
  let maintenant = OUVERTURE - 2000, battre = null, reponse = async () => { throw new Error('rien'); }, demandes = 0, serveur = null;
  const elements = new Map(), element = (i) => { if (!elements.has(i)) elements.set(i, { textContent: '', hidden: i === 'entrer', value: '', style: { setProperty() {} }, addEventListener() {} }); return elements.get(i); };
  class Horloge extends Date { static now() { return maintenant; } }
  const contexte = { document: { addEventListener() {}, getElementById: element, querySelector: (q) => element(q), querySelectorAll: () => [], documentElement: {} }, navigator: { languages: ['fr'] }, Date: Horloge, Math: Object.assign(Object.create(Math), { random: () => 0.5, min: Math.min, max: Math.max, floor: Math.floor }),
    setInterval: (f, ms) => { if (ms === 250) battre = f; }, fetch: async (u, o) => { if (u === 'attente.js') return { headers: new Headers(serveur ? { date: new Date(serveur).toUTCString() } : {}) }; demandes += 1; assert.equal(u, '/api/sante'); assert.equal(o.cache, 'no-store'); return reponse(); } };
  vm.runInNewContext(scriptAttente(), { ...contexte });
  const titre = () => element('h1 [data-mot]').textContent, tour = async () => { battre(); await new Promise((f) => setImmediate(f)); battre(); };
  await tour(); assert.deepEqual([titre(), element('entrer').hidden, demandes], [LANGUES_ATTENTE.fr.titre, true, 0]);
  // Minuit : le pays ne répond pas encore, ou l'hébergeur de la page répond à sa place.
  maintenant = OUVERTURE + 3000; await tour();
  assert.deepEqual([titre(), element('entrer').hidden, demandes], [LANGUES_ATTENTE.fr.instant, true, 1]);
  await tour(); assert.equal(demandes, 1, 'il ne frappe pas sans arrêt');
  reponse = async () => ({ ok: true, json: async () => ({ id: 'autre' }) }); maintenant += 21_000; await tour();
  assert.equal(element('entrer').hidden, true);
  reponse = async () => ({ ok: true, json: async () => ({ ok: true, id: 'pays' }) }); maintenant += 21_000; await tour();
  assert.deepEqual([titre(), element('entrer').hidden, demandes], [LANGUES_ATTENTE.fr.ouvert, false, 3]);
  // Une montre en avance de dix minutes n'ouvre rien avant l'heure : la page suit l'heure du serveur.
  elements.clear(); demandes = 0; serveur = OUVERTURE - 300_000; maintenant = serveur + 600_000;
  vm.runInNewContext(scriptAttente(), { ...contexte }); await new Promise((f) => setImmediate(f)); await tour();
  assert.deepEqual([titre(), element('entrer').hidden], [LANGUES_ATTENTE.fr.titre, true]); assert.ok(demandes <= 1, 'une question au plus, avant de connaître l’heure');
});
