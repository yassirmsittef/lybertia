// D29 : les outils en ligne de commande parlent la langue du système (PAYS_LANGUE, sinon LC_ALL, LC_MESSAGES, LANG ; rien de
// dit, « C » ou « POSIX » : le français, leur langue d'origine). Leur aide (usage) et leurs messages ; en module, les
// erreurs restent en français et portent leur anglais dans « en ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { langueCli } from '../src/messages.js';
import { langueSysteme, verifier } from '../outils/verifier-version.mjs';
import { afficherMessage } from '../outils/createur.mjs';
import { refonder } from '../outils/refonder.mjs';

const chemin = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
// L'environnement de la machine, sans rien qui dise une langue, plus ce que le test donne.
function env(langue = {}) {
  const e = { ...process.env };
  for (const k of ['PAYS_LANGUE', 'LC_ALL', 'LC_MESSAGES', 'LANG']) delete e[k];
  return { ...e, ...langue };
}
// Un outil lancé sans argument : il affiche son aide (sortie standard, et éventuellement code 1).
const aide = (f, langue) => {
  const r = spawnSync(process.execPath, [chemin(f)], { encoding: 'utf8', env: env(langue) });
  return `${r.stdout}${r.stderr}`;
};
const OUTILS = [
  { f: 'outils/verifier-porte.mjs', fr: /^Usage : node outils\/verifier-porte\.mjs <porte>/, en: /^Usage: node outils\/verifier-porte\.mjs <door>/ },
  { f: 'outils/refonder.mjs', fr: /^Usage : node outils\/refonder\.mjs --dossier <dossier neuf>[\s\S]*Rien n’est lancé en ligne\./, en: /^Usage: node outils\/refonder\.mjs --dossier <new folder>[\s\S]*Nothing is launched online\./ },
  { f: 'outils/verifier-version.mjs', fr: /^Usage : node verifier-lybertia\.mjs [\s\S]*source indépendante/, en: /^Usage: node verifier-lybertia\.mjs [\s\S]*independent source/ },
  { f: 'outils/copie-publique.mjs', fr: /^Usage : [\s\S]*Rien n’est poussé nulle part\./, en: /^Usage: [\s\S]*Nothing is pushed anywhere\./ },
  { f: 'src/client.js', fr: /^Usage : node src\/client\.js cles <fichier>/, en: /^Usage: node src\/client\.js cles <file>/ },
  // P30 : comparer le guichet et le Monde d'une porte à une version signée.
  { f: 'outils/verifier-guichet.mjs', fr: /^Usage : node outils\/verifier-guichet\.mjs <adresse de la porte> [\s\S]*source indépendante/, en: /^Usage: node outils\/verifier-guichet\.mjs <door address> [\s\S]*independent source/ },
];

test('langueCli : PAYS_LANGUE, puis LC_ALL, LC_MESSAGES, LANG ; rien de dit, « C » ou « POSIX » : le français', () => {
  const cas = [
    [{}, 'fr'],
    [{ PAYS_LANGUE: 'en' }, 'en'], [{ PAYS_LANGUE: 'FR' }, 'fr'], [{ PAYS_LANGUE: ' en ' }, 'en'],
    [{ PAYS_LANGUE: 'de' }, 'fr'], [{ PAYS_LANGUE: 'de', LANG: 'en_US.UTF-8' }, 'en'],
    [{ LANG: 'en_US.UTF-8' }, 'en'], [{ LANG: 'fr_CH.UTF-8' }, 'fr'], [{ LANG: 'fr' }, 'fr'], [{ LANG: 'de_CH.UTF-8' }, 'en'],
    [{ LANG: 'C' }, 'fr'], [{ LANG: 'C.UTF-8' }, 'fr'], [{ LANG: 'POSIX' }, 'fr'], [{ LANG: '' }, 'fr'],
    [{ PAYS_LANGUE: 'fr', LANG: 'en_US.UTF-8' }, 'fr'], [{ PAYS_LANGUE: 'en', LANG: 'fr_FR.UTF-8' }, 'en'],
    [{ LC_ALL: 'fr_FR.UTF-8', LANG: 'en_US.UTF-8' }, 'fr'], [{ LC_ALL: 'en_GB.UTF-8', LC_MESSAGES: 'fr_FR.UTF-8' }, 'en'],
    [{ LC_MESSAGES: 'fr_BE.UTF-8', LANG: 'en_US.UTF-8' }, 'fr'],
  ];
  for (const [e, attendu] of cas) {
    assert.equal(langueCli(e), attendu, JSON.stringify(e));
    // Le vérificateur autonome (un fichier seul, sans import du dépôt) a sa propre copie de la règle : la même.
    assert.equal(langueSysteme(e), attendu, `verifier-version : ${JSON.stringify(e)}`);
  }
});

test('l’aide des outils : en anglais avec PAYS_LANGUE=en, en français avec PAYS_LANGUE=fr', () => {
  for (const o of OUTILS) {
    assert.match(aide(o.f, { PAYS_LANGUE: 'en' }), o.en, o.f);
    assert.match(aide(o.f, { PAYS_LANGUE: 'fr' }), o.fr, o.f);
  }
});

test('l’aide suit LANG : en_US → anglais, fr_CH → français ; PAYS_LANGUE l’emporte ; rien de dit → français', () => {
  for (const o of OUTILS.slice(0, 3)) {
    assert.match(aide(o.f, { LANG: 'en_US.UTF-8' }), o.en, o.f);
    assert.match(aide(o.f, { LANG: 'fr_CH.UTF-8' }), o.fr, o.f);
    assert.match(aide(o.f, { LANG: 'en_US.UTF-8', PAYS_LANGUE: 'fr' }), o.fr, o.f);
    assert.match(aide(o.f, { LANG: 'fr_CH.UTF-8', PAYS_LANGUE: 'en' }), o.en, o.f);
    assert.match(aide(o.f, { LC_ALL: 'en_GB.UTF-8', LANG: 'fr_CH.UTF-8' }), o.en, o.f);
    assert.match(aide(o.f, {}), o.fr, o.f);
    assert.match(aide(o.f, { LANG: 'C' }), o.fr, o.f);
  }
});

test('les messages d’un outil suivent la langue (une erreur de refonder.mjs, de createur.mjs)', () => {
  const lancer = (args, langue) => { const r = spawnSync(process.execPath, args, { encoding: 'utf8', env: env(langue) }); return { status: r.status, out: `${r.stdout}${r.stderr}` }; };
  const cle = ['--dossier', '/nulle-part/lybertia-essai', '--nom', 'Essai', '--personnelle', 'pas-une-cle'];
  const en = lancer([chemin('outils/refonder.mjs'), ...cle], { LANG: 'en_US.UTF-8' }), fr = lancer([chemin('outils/refonder.mjs'), ...cle], { LANG: 'fr_CH.UTF-8' });
  assert.equal(en.status, 1); assert.equal(fr.status, 1);
  assert.match(en.out, /The creator’s personal key: “identifier:fingerprint”/);
  assert.match(fr.out, /La clé personnelle du créateur : « identifiant:empreinte »/);
  const absent = ['empreinte', '--cles', '/nulle-part/cles-absentes.json'];
  assert.match(lancer([chemin('outils/createur.mjs'), ...absent], { PAYS_LANGUE: 'en' }).out, /cles-absentes\.json: file not found\./);
  assert.match(lancer([chemin('outils/createur.mjs'), ...absent], { PAYS_LANGUE: 'fr' }).out, /cles-absentes\.json : fichier introuvable\./);
});

test('en module, rien ne dépend de la machine : les textes restent français, l’anglais est à côté', async () => {
  // Une erreur : son message en français, son anglais dans « en ».
  await assert.rejects(refonder({ nom: 'x', createur: {} }), (e) => e.message === 'Il faut un dossier (--dossier).' && e.en === 'A folder is needed (--dossier).');
  // Le vérificateur autonome : français par défaut, anglais sur demande.
  assert.match(verifier({ declaration: null, createur: 'x' }).raisons[0], /^La clé du créateur/);
  assert.match(verifier({ declaration: null, createur: 'x', langue: 'en' }).raisons[0], /^The creator’s key/);
  // Un message de la boîte : l'en-tête suit la langue, le texte écrit par quelqu'un n'est jamais traduit.
  const m = { numero: 3, recu: Date.UTC(2026, 11, 1), clair: { qui: 'ia', texte: 'Bonjour' } };
  assert.match(afficherMessage(m), /Message n° 3, reçu le 2026-12-01[\s\S]*de : une IA[\s\S]*Bonjour/);
  assert.match(afficherMessage(m, 'en'), /Message no\. 3, received on 2026-12-01[\s\S]*from: an AI[\s\S]*Bonjour/);
});
