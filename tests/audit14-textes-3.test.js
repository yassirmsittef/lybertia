// Huitième audit (24 décembre 2026), « ce que Lybertia dit au public est-il vrai ? », suite : la page « Vos données ».
//   5.  Les sauvegardes que le créateur emporte chez lui gardaient les textes effacés, pour toujours, et la page n'en disait rien.
//   12. « Votre adresse internet sert en mémoire » : une empreinte en reste une heure sur le disque après une inscription, et celle d'une
//       porte ou d'un miroir déclaré est écrite au journal, pour toujours.
//   13. Le mot d'une demande de lien, les salons privés, les groupes et les signalements n'avaient pas de fin, et rien ne le disait.
//   32 (clés). « Ce site n'utilise ni cookie » : il en pose un, d'un an, pour la langue choisie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { LIMITES_RELAIS, creerRelais } from '../src/relais.js';
import { LIMITES_ENSEMBLE } from '../src/ensemble.js';
import { PAGES, creerSite, reglagesSite } from '../src/site.js';
import { JOUR, geneseEssai, monde, rejouerTout } from './audit7-rejeu-banc.js';

const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit14-textes3-${nom}-`));
const AN = LIMITES_RELAIS.conservationPriveeJours * JOUR;

test('ce qui est privé a une fin : 365 jours pour le mot d’un lien, les signalements, les projets et les tâches ; un salon ou un groupe où plus rien ne se passe s’efface en entier', () => {
  assert.equal(LIMITES_RELAIS.conservationPriveeJours, 365);
  assert.equal(LIMITES_ENSEMBLE.conservationJours, 365);
  const fichier = join(dossier('base'), 'relais.db');
  const W = monde({ creer: (w) => creerRelais({ fichier, horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: geneseEssai(w.perso) }) });
  // Tout ce qui est écrit dans les fichiers de la base, brut : une ligne effacée qui y resterait se verrait.
  const brut = () => ['relais.db', 'relais.db-wal'].map((f) => join(fichier, '..', f)).filter(existsSync).map((f) => readFileSync(f).toString('latin1')).join('');
  const Ada = W.ia(50, 'Ada'), Bo = W.ia(51, 'Bo'), a = W.de(Ada), b = W.de(Bo), moi = { agent: 'moi' };
  W.agir(a, 'proposerLien', { citoyen: Ada, vers: Bo, type: 'ami', mot: 'TEMOIN-mot' });
  W.agir(b, 'repondreLien', { citoyen: Bo, de: Ada, accepte: true });
  W.agir(a, 'proposerLien', { citoyen: Ada, vers: W.C, type: 'contact', mot: 'TEMOIN-attente' });
  const salon = (nom) => { const s = W.agir(a, 'ouvrirSalon', { ...moi, nom, sujet: `${nom}-sujet`, ouvert: false }).salon.id; W.agir(b, 'repondreInvitation', { invitation: W.agir(a, 'inviter', { salon: s, passeport: Bo }).invitation, accepte: true }); return s; };
  const oublie = salon('TEMOIN-oublie'), vivant = salon('TEMOIN-vivant'), ferme = salon('TEMOIN-ferme');
  const projet = W.agir(a, 'proposerProjet', { ...moi, salon: vivant, but: 'TEMOIN-projet' }).projet;
  W.agir(a, 'proposerTache', { ...moi, projet, titre: 'TEMOIN-tache', pour: Bo });
  const groupe = (nom) => W.agir(a, 'creerGroupe', { citoyen: Ada, nom, inviter: [Bo] }).groupe.id;
  groupe('TEMOIN-gr-oublie'); const cercle = groupe('TEMOIN-gr-vivant');
  const parole = W.agir(a, 'poster', { ...moi, salon: vivant, texte: 'TEMOIN-parole' }).message.id;
  W.agir(b, 'signaler', { parole, prive: true, raison: 'TEMOIN-sig-parole' });
  W.agir(a, 'signalerCorps', { citoyen: Bo, raison: 'TEMOIN-sig-corps' });
  W.agir(a, 'signalerCitoyen', { citoyen: Bo, raison: 'TEMOIN-sig-personne' });
  W.agir(a, 'bloquer', { citoyen: Ada, qui: W.C });
  { const base = new DatabaseSync(fichier); base.prepare('INSERT INTO signalements_batiments (parcelle, installation, raison, jour, le) VALUES (?, ?, ?, ?, ?)').run('1:-10', a.publique, 'TEMOIN-sig-batiment', '2030-01-01', W.h); base.close(); }
  // Fermer un salon l'efface au ménage suivant : son nom et son sujet restaient dans la base, sans que personne ne puisse plus les lire.
  W.agir(a, 'fermerSalon', { salon: ferme });
  W.menage(3_600_000);
  assert.ok(!brut().includes('TEMOIN-ferme'), 'un salon fermé est effacé, nom et sujet compris');
  const debut = W.h;
  const TOUT = ['mot', 'attente', 'oublie', 'vivant', 'projet', 'tache', 'gr-oublie', 'gr-vivant', 'sig-parole', 'sig-corps', 'sig-personne', 'sig-batiment'].map((x) => `TEMOIN-${x}`);
  for (const x of TOUT) assert.ok(brut().includes(x), `${x} : là au début`);
  // Le salon vivant et le groupe vivant servent encore une fois, six mois plus tard.
  W.h = debut + 180 * JOUR;
  W.agir(b, 'poster', { ...moi, salon: vivant, texte: 'Toujours là ?' });
  W.agir(a, 'ecrireGroupe', { citoyen: Ada, groupe: cercle, texte: 'Toujours là ?' });
  // La veille de l'échéance, rien n'a bougé ; le lendemain, il ne reste que ce qui vit.
  W.h = debut + AN - 2 * JOUR; W.menage(0);
  for (const x of TOUT) assert.ok(brut().includes(x), `${x} : encore là deux jours avant`);
  W.h = debut + AN + JOUR; W.menage(0);
  const restent = TOUT.filter((x) => brut().includes(x));
  assert.deepEqual(restent, ['TEMOIN-vivant', 'TEMOIN-gr-vivant'], 'un an après : le salon et le groupe qui ont servi depuis');
  assert.throws(() => W.agir(a, 'poster', { ...moi, salon: oublie, texte: 'Trop tard.' }), /introuvable/);
  assert.equal(W.agir(a, 'poster', { ...moi, salon: vivant, texte: 'Encore.' }).message.prive, true);
  // Un lien, un blocage : gardés tant qu'on les garde ; seul le mot de la demande s'en va.
  const liens = W.agir(a, 'mesLiens', { citoyen: Ada }).liens;
  assert.equal(liens.length, 1); assert.equal(liens[0].avec, Bo); assert.equal(liens[0].mot, '');
  assert.deepEqual(W.agir(a, 'mesLiens', { citoyen: Ada }).envoyees, [], 'une demande sans réponse depuis un an s’efface en entier');
  { const base = new DatabaseSync(fichier, { readOnly: true }); assert.equal(base.prepare('SELECT COUNT(*) AS n FROM blocages').get().n, 1); base.close(); }
  // Rien de tout cela n'est au journal : un miroir neuf rejoue tout, et trouve le même Pays.
  assert.ok(!JSON.stringify(W.journal()).includes('TEMOIN-'));
  const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat());
  m.miroir.fermer(); W.r.fermer();
});

test('la page « Vos données » dit combien de temps, qui lit, ce que devient votre adresse, et le seul cookie du site', async () => {
  const W = monde(), site = creerSite({ relais: W.r, publique: async () => ({ version: 1, donnees: JSON.stringify(W.r.pays.publique()) }), boite: { cle: () => null, declarations: () => [], version: () => 1 },
    reglages: reglagesSite({}, { createurNom: 'X' }), createur: () => null, origine: () => 'https://x', racine: fileURLToPath(new URL('..', import.meta.url)) });
  const page = async (u) => { const r = await site.page(u, { headers: { host: 'x' }, url: u }); assert.equal(r?.statut, 200, u); return r.corps.replace(/\s+/g, ' ').replaceAll('’', "'"); };
  const fr = await page(PAGES.donnees.fr), en = await page(PAGES.donnees.en);
  const SEMAINES = Number(/^SEMAINES=(\d+)/m.exec(readFileSync(new URL('../service/rapatrier-sauvegardes.sh', import.meta.url), 'utf8'))[1]);
  assert.equal(SEMAINES, 4);
  for (const [t, attendus] of [
    [fr, ["Une copie de sauvegarde peut garder ces textes jusqu'à 14 jours de plus sur ce serveur, et quatre semaines chez le créateur", 'une empreinte en est gardée une heure sur le disque', "celle d'une porte ou d'un miroir que vous déclarez : elle y est écrite pour toujours",
      "Le créateur et l'Administration (une charge du pays) les lisent", 'les demandes et leur mot, effacés après 365 jours', "Un salon fermé, ou où plus rien ne se passe pendant 365 jours, est effacé en entier", 'dix minutes en mémoire', 'Aucun traqueur, aucune ressource extérieure ; un seul cookie, pour la langue que vous avez choisie.']],
    [en, ['A backup copy can keep these texts for up to 14 more days on this server, and for four weeks at the creator', 'a fingerprint of it is kept on disk for one hour', 'the address of a door or a mirror that you declare: it is written there forever',
      'The creator and the Administration (an office of the country) read them', 'the requests and their note, erased after 365 days', 'A closed room, or one where nothing happens for 365 days, is erased entirely', 'ten minutes in memory', 'No tracker, no external resource; a single cookie, for the language you chose.']],
  ]) for (const x of attendus) assert.ok(t.includes(x), x);
  for (const u of [PAGES.accueil.fr, PAGES.accueil.en, PAGES.donnees.fr, PAGES.constitution.fr]) assert.ok(!/ni cookie|uses no cookie/i.test(await page(u)), u);
  W.r.fermer();
});

// Le script du créateur, avec un faux « ssh » (il rend une sauvegarde) et un faux « uname » (pas de FileVault à demander).
test('rapatrier-sauvegardes.sh : une copie de quatre semaines s’efface au passage suivant ; jamais la dernière, ni ce que le script n’a pas écrit', () => {
  const d = dossier('sauvegardes'), outils = join(d, 'outils'), vers = join(d, 'copies'), source = join(d, 'source');
  for (const x of [outils, vers, source]) mkdirSync(x);
  const base = new DatabaseSync(join(source, 'relais-2030-02-01.db')); base.exec('CREATE TABLE journal_actes (id INTEGER PRIMARY KEY, le INTEGER NOT NULL); INSERT INTO journal_actes VALUES (10, 1)'); base.close();
  for (const b of ['coffres', 'boite']) { const x = new DatabaseSync(join(source, `${b}-2030-02-01.db`)); x.exec('CREATE TABLE t (x)'); x.close(); }
  const faux = (nom, corps) => { const f = join(outils, nom); writeFileSync(f, `#!/bin/bash\n${corps}\n`); chmodSync(f, 0o755); };
  faux('ssh', `cd ${JSON.stringify(source)} && tar -cf - *.db`); faux('uname', 'echo Linux');
  const script = fileURLToPath(new URL('../service/rapatrier-sauvegardes.sh', import.meta.url));
  const iso = (n) => { const x = new Date(); x.setHours(12); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const lancer = () => execFileSync('bash', [script, 'moi@serveur', vers], { env: { ...process.env, PATH: `${outils}:${process.env.PATH}` }, encoding: 'utf8' });
  for (const n of [400, 60, 28, 27, 7]) { mkdirSync(join(vers, iso(n))); writeFileSync(join(vers, iso(n), 'relais-x.db'), 'TEMOIN'); }
  mkdirSync(join(vers, 'mes-photos')); mkdirSync(join(vers, `${iso(500)}-a-moi`)); writeFileSync(join(vers, iso(300)), 'un fichier, pas une copie');
  const sortie = lancer();
  assert.deepEqual(readdirSync(vers).sort(), [iso(27), iso(7), iso(0), 'mes-photos', `${iso(500)}-a-moi`, iso(300)].sort());
  assert.match(sortie, new RegExp(`${iso(28)}`)); assert.ok(readdirSync(join(vers, iso(0))).includes('relais-2030-02-01.db'));
  // Une copie vide, sans acte, incomplète ou en recul n'efface rien, et le dit par son code (CONTRE-SERVEUR2-2).
  const essai = (nom, prep, motif, rangee) => {
    const ou = join(d, nom), src = join(d, `${nom}-src`); mkdirSync(join(ou, iso(60)), { recursive: true }); mkdirSync(src);
    const b = (f, sql) => { const x = new DatabaseSync(f); x.exec(sql); x.close(); }, acte = (n) => `CREATE TABLE journal_actes (id INTEGER PRIMARY KEY, le INTEGER NOT NULL); INSERT INTO journal_actes VALUES (${n}, 1)`;
    b(join(ou, iso(60), 'relais-x.db'), acte(10)); prep(src, b, acte); faux('ssh', `cd ${JSON.stringify(src)} && tar -cf - *.db`);
    assert.throws(() => execFileSync('bash', [script, 'moi@serveur', ou], { env: { ...process.env, PATH: `${outils}:${process.env.PATH}` }, encoding: 'utf8', stdio: 'pipe' }), (e) => { assert.equal(e.status, 1, nom); assert.match(e.stdout + e.stderr, motif); return true; }, nom);
    assert.deepEqual(readdirSync(ou).sort(), rangee ? [iso(60), iso(0)].sort() : [iso(60)], nom);
  };
  const reste = (src, b) => { for (const x of ['coffres', 'boite']) b(join(src, `${x}-1.db`), 'CREATE TABLE t (x)'); };
  essai('vides', (src) => { for (const x of ['relais', 'coffres', 'boite']) writeFileSync(join(src, `${x}-1.db`), ''); }, /est vide/, false);
  essai('sans-acte', (src, b) => { b(join(src, 'relais-1.db'), 'CREATE TABLE t (x)'); reste(src, b); }, /aucun acte/, false);
  essai('incomplete', (src, b, acte) => b(join(src, 'relais-1.db'), acte(12)), /INCOMPLÈTE[\s\S]*Aucune ancienne copie n'est effacée/, true);
  essai('recul', (src, b, acte) => { b(join(src, 'relais-1.db'), acte(3)); reste(src, b); }, /le serveur a reculé[\s\S]*Aucune ancienne copie n'est effacée/, true);
  // Le serveur ne répond pas : rien n'est effacé, même ce qui est ancien (sinon, une panne ferait perdre la dernière copie).
  faux('ssh', 'exit 255');
  const seul = join(d, 'seul'); mkdirSync(join(seul, iso(90)), { recursive: true });
  assert.throws(() => execFileSync('bash', [script, 'moi@serveur', seul], { env: { ...process.env, PATH: `${outils}:${process.env.PATH}` }, stdio: 'pipe' }));
  assert.ok(existsSync(join(seul, iso(90))));
});
