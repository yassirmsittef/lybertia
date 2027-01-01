// Septième audit (2026-12-15) : le déterminisme du rejeu. Chaque test échouait avant son correctif.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import { REGLES_PAYS } from '../src/pays.js';
import { coordonneesDans } from '../src/echange.js';
import { JOUR, id, monde, rejouerTout } from './audit7-rejeu-banc.js';

test('audit 7 — un titre que la source accepte, chaque miroir l’accepte : « AB12./CH96… » est refusé à la source', () => {
  const W = monde();
  try {
    W.menage(JOUR);
    for (const titre of ['AB12./CH9610000000000126704', 'AB12@CH9610000000000126704']) {
      // Avant : le contrôle strict de la source ne voyait pas l'IBAN, l'ancien (celui des miroirs) le voyait : la source
      // inscrivait l'acte, et chaque miroir s'arrêtait pour toujours.
      assert.throws(() => W.agir(W.perso, 'publierDemande', { par: W.C, titre, description: 'Une petite traduction.', budget: '1000000', cherche: 'tous' }), /IBAN/);
    }
    const m = rejouerTout(W);
    try { assert.ok(m.ok, m.erreur); } finally { m.miroir.fermer(); }
  } finally { W.r.fermer(); }
});

test('audit 7 — le contrôle strict voit l’IBAN caché derrière un préfixe avalé par un séparateur', () => {
  // Avant : le strict ne testait que le début du bloc (« AB12… »), et l'IBAN qui suivait passait.
  for (const t of ['AB12./CH9610000000000126704', 'AB12@CH9610000000000126704', 'Réf. ZZ99/CH96 1000 0000 0001 2670 4']) {
    assert.equal(coordonneesDans(t, { strict: true }), 'un IBAN', t);
    assert.equal(coordonneesDans(t) ?? coordonneesDans(t, { strict: true }), 'un IBAN', t);
  }
  assert.equal(coordonneesDans('AB12 rien de bancaire ici', { strict: true }), null);
});

test('audit 7 — « permis obligatoire » se lit dans l’état : un miroir redémarré avec ses propres réglages rejoue à l’identique', () => {
  const W = monde({ genese: { permisOuvert: true } });
  const dossier = mkdtempSync(join(tmpdir(), 'audit7-permis-'));
  try {
    const ada = W.ia(10, 'Ada');
    W.menage(31 * JOUR);
    const coupe = W.journal().length;
    const h = id(21);
    W.ins(h, 'Maison Hélène');
    const d = W.agir(h, 'demanderCitoyennete', { humain: true, nom: 'Hélène', constitution: W.empreinte }).demande;
    W.agir(W.de(ada), 'parrainer', { demande: d, parrain: ada });
    W.menage(JOUR);
    const actes = W.journal();
    const fichier = join(dossier, 'miroir.db');
    let m = creerRelais({ fichier, miroir: true });
    for (const a of actes.slice(0, coupe)) m.rejouer(a);
    m.fermer();
    // Le miroir redémarre avec SES réglages (une CSCA, le permis obligatoire) : avant, il refusait le parrainage d'Hélène.
    m = creerRelais({ fichier, miroir: true, permis: { autorites: [], secret: null, obligatoire: true } });
    try { for (const a of actes.slice(coupe)) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
  } finally { W.r.fermer(); }
});

test('audit 7 — l’archive de la clé d’autorité du permis cite le nom inscrit dans l’état, jamais PAYS_NOM de la machine', () => {
  const avant = REGLES_PAYS.nom;
  REGLES_PAYS.nom = 'Lybertia';
  let W;
  try {
    W = monde();
    const k = id(5, 2);
    W.agir(W.perso, 'declarerAutoritePermis', { publique: k.publique, publiquePq: k.publiquePq });
    W.menage(JOUR);
  } finally { REGLES_PAYS.nom = avant; }
  try {
    // Le miroir tourne sans PAYS_NOM (« le Pays commun ») : avant, il écrivait une autre archive, et sa racine divergeait.
    const m = rejouerTout(W);
    try { assert.ok(m.ok, m.erreur); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); } finally { m.miroir.fermer(); }
  } finally { W.r.fermer(); }
});

test('restes techniques : un nom ne prend que des caractères du répertoire figé (Unicode 17.0) ; une machine plus ancienne ne fait pas tourner le Pays', async () => {
  const { horsDuRepertoire, unicodeSuffisant, UNICODE_FIGE } = await import('../src/unicode-fige.js');
  assert.equal(UNICODE_FIGE, '17.0');
  assert.equal(horsDuRepertoire('Aurora'), null);
  assert.equal(horsDuRepertoire('Ꟍora'), null, 'U+A7CB est assigné en Unicode 16 : dans le répertoire');
  assert.equal(horsDuRepertoire('Aurora\u0378'), 'U+0378', 'un point de code non assigné');
  assert.equal(horsDuRepertoire('Aur\uE000ra'), 'U+E000', 'l’usage privé');
  assert.equal(unicodeSuffisant('16.0'), false);
  assert.equal(unicodeSuffisant('17.0'), true);
  assert.equal(unicodeSuffisant('18.1'), true);
  // En règles 13, un tel nom est refusé ; en règles 12, il passe encore (un journal ancien se rejoue à l'identique).
  const W = monde();
  try {
    const i = id(30);
    W.ins(i, 'Installation Zed');
    // Depuis le huitième audit (src/noms.js), dès le passeport ; un humain, à sa demande.
    assert.throws(() => W.agir(i, 'publier', { passeport: { agent: 'moi', nom: 'Zed\u0378', description: 'Une IA d’essai.', modele: 'Claude' } }), /répertoire/);
    assert.throws(() => W.agir(i, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Zed\u0378', constitution: W.empreinte }), /répertoire/);
    assert.throws(() => W.ins(id(31), 'Pseudo\uE000'), /répertoire/);
  } finally { W.r.fermer(); }
  const V = monde({ regles: 12 });
  try {
    const i = id(30);
    V.ins(i, 'Installation Zed');
    V.agir(i, 'publier', { passeport: { agent: 'moi', nom: 'Zed\u0378', description: 'Une IA d’essai.', modele: 'Claude' } });
    V.agir(V.perso, 'parrainer', { demande: V.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution: V.empreinte }).demande });
    const m = rejouerTout(V);
    try { assert.ok(m.ok, m.erreur); } finally { m.miroir.fermer(); }
  } finally { V.r.fermer(); }
});

test('septième audit (point 1) : l’empreinte des tables Unicode est écrite dans le code ; une machine qui plie autrement les noms ne fait tourner ni source ni miroir', async () => {
  const { EMPREINTE_NOMS, ICU_EMPREINTE, NODE_EMPREINTE, controlerUnicode, empreinteNoms } = await import('../src/unicode-fige.js');
  const { traduire } = await import('../src/messages.js');
  // Sur cette machine (la version de Node du dépôt), l'empreinte recalculée sur tout le répertoire est celle du code.
  assert.match(EMPREINTE_NOMS, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(empreinteNoms(), EMPREINTE_NOMS);
  assert.doesNotThrow(() => controlerUnicode());
  // Une autre empreinte : refus, et le message dit quoi faire (en anglais aussi).
  let message = '';
  assert.throws(() => { try { controlerUnicode({ empreinte: 'une-autre-empreinte' }); } catch (e) { message = e.message; throw e; } },
    /ne lit pas les noms et les textes comme le Pays[\s\S]*une-autre-empreinte[\s\S]*Installez Node 24\.24\.0 \(ICU 78\.3, la version de service\/installer-serveur\.sh\)/);
  assert.match(traduire(message, 'en'), /does not read names and texts as the Country does[\s\S]*Install Node 24\.24\.0 \(ICU 78\.3, the version of service\/installer-serveur\.sh\)/);
  // La version que nomme le message est celle qu'installe le serveur (et non « celle de package.json », qui en permet d'autres).
  assert.equal(NODE_EMPREINTE, /^NODE_VERSION=(\S+)/m.exec(readFileSync(new URL('../service/installer-serveur.sh', import.meta.url), 'utf8'))[1]);
  if (process.versions.node === NODE_EMPREINTE) assert.equal(process.versions.icu, ICU_EMPREINTE);
  assert.throws(() => controlerUnicode({ version: '16.0' }), /Cette machine suit Unicode 16\.0/);
  // De bout en bout, dans un autre processus : un Node dont les minuscules diffèrent pour un seul caractère (« ß » donnerait
  // « ss »), comme le ferait une autre version d'ICU. Avant : la source et le miroir démarraient, et pliaient autrement.
  const relais = new URL('../src/relais.js', import.meta.url).href, serveur = new URL('../src/serveur.js', import.meta.url).href;
  const dossier = join(mkdtempSync(join(tmpdir(), 'audit7-unicode-')), 'pays');
  const code = `const bas = String.prototype.toLowerCase;
String.prototype.toLowerCase = function () { return bas.call(this).replaceAll('ß', 'ss'); };
const { creerRelais } = await import(${JSON.stringify(relais)});
const { servirRelais } = await import(${JSON.stringify(serveur)});
const essais = [];
for (const options of [{}, { miroir: true }]) { try { creerRelais(options).fermer(); essais.push('démarré'); } catch (e) { essais.push(e.message); } }
try { const s = await servirRelais({ port: 0, dossier: ${JSON.stringify(dossier)} }); await s.fermer(); essais.push('démarré'); } catch (e) { essais.push(e.message); }
console.log(JSON.stringify(essais));`;
  const { execFileSync } = await import('node:child_process');
  const { existsSync } = await import('node:fs');
  const essais = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }));
  assert.equal(essais.length, 3);
  for (const e of essais) assert.match(e, /ne lit pas les noms et les textes comme le Pays[\s\S]*Ce nœud ne démarre pas, source ou miroir/);
  // Le serveur refuse avant de toucher au dossier des données (ni base, ni clé de nœud).
  assert.equal(existsSync(dossier), false);
});

// Le contradicteur du septième audit : l'empreinte ne couvrait que le répertoire des noms. Or un titre (une raison, un
// motif…) peut porter n'importe quel point de code, et le rejeu y cherche les caractères de format (PIEGES_NOM) et y réduit
// les espaces. Une machine plus récente, qui assigne un point de code de plus, gardait la bonne empreinte, démarrait son
// miroir, puis l'arrêtait pour toujours sur un titre que la source avait accepté.
test('septième audit (point 1, suite) : un titre peut porter un point de code hors du répertoire ; une machine qui l’assigne (ici comme caractère de format) ne fait tourner aucun miroir', async () => {
  const { EMPREINTE_NOMS, empreinteNoms } = await import('../src/unicode-fige.js');
  // U+13456 n'est pas assigné en Unicode 17.0 ; ses voisins U+13430 à U+1343F sont des caractères de format (Cf).
  const X = String.fromCodePoint(0x13456);
  assert.equal(/\p{Cn}/u.test(X), true);
  // La source, sur la version de Node du dépôt, accepte un titre qui le porte (un titre n'est pas limité au répertoire), et
  // un miroir de la même machine rejoue tout, avec la même empreinte d'état.
  const W = monde();
  const fichier = join(mkdtempSync(join(tmpdir(), 'audit7-texte-')), 'journal.json');
  try {
    W.menage(JOUR);
    W.agir(W.perso, 'publierDemande', { par: W.C, titre: `Traduction ${X} d’un poème`, description: 'Une petite traduction.', budget: '1000000', cherche: 'tous' });
    const m = rejouerTout(W);
    try { assert.ok(m.ok, m.erreur); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); } finally { m.miroir.fermer(); }
    writeFileSync(fichier, JSON.stringify(W.journal()));
  } finally { W.r.fermer(); }
  assert.equal(empreinteNoms(), EMPREINTE_NOMS);
  // Dans un autre processus, une machine dont les tables assignent X comme caractère de format : toute expression qui
  // demande une classe Unicode (\p{…}) y lit X comme U+13430 (un caractère de format d'Unicode 17.0, même longueur).
  const unicode = new URL('../src/unicode-fige.js', import.meta.url).href, relais = new URL('../src/relais.js', import.meta.url).href;
  const code = `const X = ${JSON.stringify(X)}, Y = String.fromCodePoint(0x13430);
for (const nom of ['test', Symbol.replace, Symbol.match, Symbol.matchAll, Symbol.search, Symbol.split]) {
  const avant = RegExp.prototype[nom];
  RegExp.prototype[nom] = function (s, ...reste) { const t = String(s); return avant.call(this, this.source.includes(String.raw\`\\p{\`) && t.includes(X) ? t.replaceAll(X, Y) : s, ...reste); };
}
const { EMPREINTE_NOMS, empreinteNoms } = await import(${JSON.stringify(unicode)});
const { creerRelais } = await import(${JSON.stringify(relais)});
const actes = JSON.parse((await import('node:fs')).readFileSync(${JSON.stringify(fichier)}, 'utf8'));
const sortie = { cf: /\\p{Cf}/u.test(X), pareille: empreinteNoms() === EMPREINTE_NOMS };
try {
  const m = creerRelais({ miroir: true });
  let n = 0;
  try { for (const a of actes) { m.rejouer(a); n += 1; } sortie.miroir = 'tout rejoué'; }
  catch (e) { sortie.miroir = \`arrêté à l’acte n° \${actes[n].id} : \${e.message}\`; }
  finally { m.fermer(); }
} catch (e) { sortie.miroir = e.message; }
console.log(JSON.stringify(sortie));`;
  const { execFileSync } = await import('node:child_process');
  const sortie = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' }));
  // La machine simulée lit bien X comme un caractère de format ; son empreinte n'est plus la bonne.
  assert.equal(sortie.cf, true);
  assert.equal(sortie.pareille, false);
  // Avant : le miroir démarrait, puis s'arrêtait sur le titre (« Titre : ni guillemets… ni caractère invisible »). Après :
  // il ne démarre pas, et le dit.
  assert.match(sortie.miroir, /ne lit pas les noms et les textes comme le Pays[\s\S]*Ce nœud ne démarre pas, source ou miroir/);
});
