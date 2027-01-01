// La copie publique pour GitHub (outils/copie-publique.mjs) : sur un petit dépôt d'essai, elle exclut les dossiers privés,
// nettoie les traces, fait un seul commit sous l'adresse choisie, et sa vérification échoue tant qu'une trace reste (un
// fichier qu'on ne peut pas nettoyer, une trace ajoutée après), puis réussit une fois la trace retirée.
// ⚠️ Les traces sont fabriquées par morceaux : ce fichier, copié lui aussi dans la copie publique, n'en contient aucune.
import test from 'node:test';
import { SANS_GIT } from './git-banc.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXCLUS_FICHIERS, copierPublique, verifierCopie, privesDe } from '../outils/copie-publique.mjs';
import { nettoyerTexte, traces } from '../src/nettoyage.js';

const PROJET = ['G', 'éant'].join(''), PERSO = ['', 'Users', 'quelquun', 'projets'].join('/'), JUR = ['juridique', ''].join('/');
const PRIVE = ['auteur.prive', 'exemple.invalid'].join('@');
const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'Privé', GIT_AUTHOR_EMAIL: PRIVE, GIT_COMMITTER_NAME: 'Privé', GIT_COMMITTER_EMAIL: PRIVE } });
function depotEssai() {
  const d = mkdtempSync(join(tmpdir(), 'depot-prive-'));
  const ecrire = (f, t) => { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); };
  ecrire('README.md', `# Essai\n\nConstruit d'abord dans le dépôt de ${PROJET}, sans lien avec ${PROJET}.\n\n| Fichier | Rôle |\n|---|---|\n| \`src/a.js\` | le code |\n| \`${JUR}DOSSIER.md\` | privé |\n\nVoir [le dossier](${JUR}) et \`${PERSO}/essai\`. Écrire à ${PRIVE}.\n`);
  ecrire('src/a.js', `// ${PERSO}/src/a.js\nexport const a = 1;\n`);
  ecrire(`${JUR}DOSSIER.md`, 'la stratégie, privée\n');
  ecrire('data-demo/relais.txt', 'des données\n');
  ecrire('.claude/launch.json', '{}\n');
  ecrire('package.json', '{ "name": "essai", "private": true }\n');
  git(d, 'init', '-q', '-b', 'main');
  git(d, 'add', '-A');
  git(d, 'commit', '-q', '-m', 'un historique privé');
  ecrire('nouveau.md', `Un fichier pas encore commité, chez ${userInfo().username}.\n`);   // non suivi : jamais copié (audit 3, P8)
  return d;
}

test('la copie publique : dossiers privés exclus, traces retirées et listées, un seul commit sous l’adresse publique, licence AGPL', { skip: SANS_GIT }, () => {
  const src = depotEssai(), vers = join(mkdtempSync(join(tmpdir(), 'copie-')), 'publique');
  assert.ok(privesDe(src).courriels.includes(PRIVE));
  const r = copierPublique({ source: src, vers, auteur: 'Nom Public', courriel: 'public@exemple.invalid' });
  assert.ok(r.verification.ok, JSON.stringify(r.verification.problemes));
  assert.deepEqual(r.exclus.sort(), ['.claude/launch.json', `${JUR}DOSSIER.md`, 'data-demo/relais.txt'].sort());
  for (const x of ['juridique', 'data-demo', '.claude']) assert.ok(!existsSync(join(vers, x)), x);
  const lisez = readFileSync(join(vers, 'README.md'), 'utf8');
  for (const t of traces()) assert.ok(!t.motif.test(lisez), t.nom);
  assert.ok(!lisez.includes(PRIVE) && lisez.includes('un autre projet du créateur') && lisez.includes('~/projets/essai'));
  assert.ok(!existsSync(join(vers, 'nouveau.md')));   // audit 3 (P8) : un fichier que git ne suit pas ne part jamais
  assert.ok(r.retraits['README.md'].projet >= 2 && r.retraits['README.md'].chemins === 1 && r.retraits['README.md'].juridique >= 2 && r.retraits['README.md'].courriel === 1);
  // Un seul commit, sous l'adresse choisie, et la licence dans la copie seulement.
  assert.equal(execFileSync('git', ['-C', vers, 'rev-list', '--count', 'HEAD'], { encoding: 'utf8' }).trim(), '1');
  assert.equal(execFileSync('git', ['-C', vers, 'log', '--format=%an <%ae>'], { encoding: 'utf8' }).trim(), 'Nom Public <public@exemple.invalid>');
  assert.equal(JSON.parse(readFileSync(join(vers, 'package.json'), 'utf8')).license, 'AGPL-3.0-only');
  assert.ok(existsSync(join(vers, 'LICENCE-A-PLACER.md')) && !existsSync(join(src, 'LICENCE-A-PLACER.md')));
  // L'adresse des commits privés est refusée comme adresse publique.
  assert.throws(() => copierPublique({ source: src, vers: join(vers, '..', 'autre'), courriel: PRIVE }), /commits privés/);
});

test('la vérification échoue si une trace reste (un fichier binaire qu’on ne nettoie pas, une trace ajoutée), et réussit après nettoyage', { skip: SANS_GIT }, () => {
  const src = depotEssai();
  // Un fichier binaire porte un chemin du dossier personnel : on ne le réécrit pas, la copie est refusée.
  // (Audit 3, P8 : seule la copie de ce que git SUIT part ; le fichier est donc ajouté à git.)
  writeFileSync(join(src, 'image.bin'), Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from(`${PERSO}/photo`)]));
  git(src, 'add', 'image.bin');
  const vers1 = join(mkdtempSync(join(tmpdir(), 'copie-')), 'publique');
  assert.throws(() => copierPublique({ source: src, vers: vers1, courriel: 'public@exemple.invalid' }), (e) => /a échoué/.test(e.message) && e.resultat.verification.problemes.some((p) => p.fichier === 'image.bin'));
  // Retirée du dépôt, la copie réussit.
  git(src, 'rm', '-q', '-f', 'image.bin');
  const vers2 = join(mkdtempSync(join(tmpdir(), 'copie-')), 'publique');
  const prives = privesDe(src);
  assert.ok(copierPublique({ source: src, vers: vers2, courriel: 'public@exemple.invalid' }).verification.ok);
  // Une trace ajoutée après coup (le nom d'un autre projet, l'e-mail privé) : la vérification échoue, la nomme sans la
  // recopier ; le texte nettoyé, elle réussit.
  const f = join(vers2, 'ajout.md');
  writeFileSync(f, `Voir ${PROJET} et ${PRIVE}.\n`);
  const v = verifierCopie(vers2, { prives });
  assert.equal(v.ok, false);
  assert.ok(v.problemes.some((p) => p.fichier === 'ajout.md' && /autre projet/.test(p.trace)) && v.problemes.some((p) => p.fichier === 'ajout.md' && /e-mail/.test(p.trace)));
  assert.ok(!JSON.stringify(v).includes(PRIVE));
  writeFileSync(f, nettoyerTexte(readFileSync(f, 'utf8'), { extra: [{ cle: 'courriel', motif: new RegExp(PRIVE.replace('.', '\\.'), 'g'), par: 'courriel-retire@exemple.invalid' }] }).texte);
  assert.ok(verifierCopie(vers2, { prives }).ok);
});

// 2026-12-18 : le vrai dépôt, pas un dépôt d'essai. Un faux secret écrit d'un seul tenant dans un test avait bloqué la
// fabrication de toute version signée, sans qu'aucun test ne le dise avant le jour du lancement.
const ICI = fileURLToPath(new URL('..', import.meta.url));
test('ce dépôt-ci donne une copie publique propre, avec de quoi installer le serveur', { skip: !existsSync(join(ICI, '.git')) && 'pas un dépôt git (une version téléchargée)' }, () => {
  const vers = join(mkdtempSync(join(tmpdir(), 'copie-vraie-')), 'publique');
  const r = copierPublique({ source: ICI, vers, auteur: 'Nom Public', courriel: 'public@exemple.invalid', exclure: ['publication'] });
  assert.ok(r.verification.ok, JSON.stringify(r.verification.problemes));
  for (const f of ['src/serveur.js', 'service/installer-serveur.sh', 'service/pays-relais.service', 'outils/verifier-version.mjs', 'LANCEMENT.md', 'LAUNCH.md']) assert.ok(existsSync(join(vers, f)), f);
  for (const f of ['juridique', 'publication', 'protocole-identite', 'documentation-projets', 'relectures']) assert.ok(!existsSync(join(vers, f)), f);
  assert.ok(existsSync(join(vers, 'src/nettoyage.js')) && !r.retraits['src/nettoyage.js']);
  // Audit du 24 décembre (TEXTES-6, 21) : ces outils disent les autres projets du créateur, ou ce qui doit se taire. Ils ne partent plus.
  for (const f of EXCLUS_FICHIERS) assert.ok(!existsSync(join(vers, f)), f);
});

test('les textes de la documentation des quatre projets et les notes de relecture ne partent jamais dans la copie publique', { skip: SANS_GIT }, () => {
  const src = depotEssai();
  const ecrire = (f, t) => { mkdirSync(join(src, f, '..'), { recursive: true }); writeFileSync(join(src, f), t); };
  ecrire('documentation-projets/accueil.md', `# Quatre projets\n\n${PROJET}, et les autres.\n`);
  ecrire('relectures/notes.md', 'des notes de relecture\n');
  git(src, 'add', '-A'); git(src, 'commit', '-q', '-m', 'la documentation');
  const vers = join(mkdtempSync(join(tmpdir(), 'copie-')), 'publique');
  const r = copierPublique({ source: src, vers, courriel: 'public@exemple.invalid' });
  assert.ok(r.verification.ok, JSON.stringify(r.verification.problemes));
  for (const f of ['documentation-projets/accueil.md', 'relectures/notes.md']) { assert.ok(r.exclus.includes(f), f); assert.ok(!existsSync(join(vers, f)), f); }
  // Glissé après coup dans la copie, le dossier est signalé par la vérification.
  mkdirSync(join(vers, 'documentation-projets')); writeFileSync(join(vers, 'documentation-projets', 'accueil.md'), 'x\n');
  assert.ok(verifierCopie(vers, { prives: privesDe(src) }).problemes.some((p) => p.fichier === 'documentation-projets' && /jamais être publié/.test(p.trace)));
});

// D86 (21 décembre 2026) : la copie publique refuse aussi une parole rapportée du créateur sous ses formes courantes
// (PAROLE_PLUS, que seule la documentation cherchait, tant qu'État et limites en portait une), et une citation glissée
// dans une ligne du registre (comme dans les anciennes D8 et D9). Les exemples sont inventés, de la même forme : aucune
// parole du créateur n'est recopiée ici (D86 vaut aussi pour le code). Ils sont écrits par morceaux : ce fichier part aussi
// dans la copie publique, que le même contrôle relit.
test('D86 : la copie publique refuse aussi les formes courantes d’une parole rapportée, et une citation dans une ligne du registre', { skip: SANS_GIT }, () => {
  const c = 'créateur', k = 'creator', dit = 'dit', mot = 'polir', fin = ` | Décision du ${c}. |`, finEn = ` | Decision of the ${k}. |`;
  const noms = traces().map((x) => x.nom);
  for (const n of ['une parole rapportée du créateur (une forme courante)', 'une parole rapportée du créateur (une ligne du registre)']) assert.ok(noms.includes(n), n);
  // La forme stricte reste la première « parole » (d'autres essais la prennent ainsi), dans les deux modes.
  for (const mode of ['masquer', 'nommer']) assert.equal(traces([], { projets: mode }).find((x) => /parole/.test(x.nom)).nom, 'une parole rapportée du créateur', mode);
  const ligne = traces().find((x) => /ligne du registre/.test(x.nom)).motif;
  // Des lignes de la forme des anciennes D8 et D9, en français et en anglais (avec la colonne de la date, comme les lignes
  // récentes) : des paroles rapportées. L'origine peut avoir une suite (une remarque, un paragraphe, un deux-points), ou être
  // une demande : la dernière colonne nomme le créateur.
  for (const l of [
    `| D8 | Le nom sera choisi plus tard ; d'abord l'outil, « tant qu'il reste des choses à ${mot} »${fin}`,
    `| D9 | Les jetons sont remplacés par une monnaie « bien plus simple que les autres », post-quantique${fin}`,
    `| D8 | The name will be chosen later; the tool first, « tant qu'il reste des choses à ${mot} » ("while things remain to be polished")${finEn}`,
    `| D9 | Tokens are replaced by a currency « bien plus simple que les autres » ("much simpler than the others"), post-quantum${finEn}`,
    `| D99 | Une idée « il faut que tout soit simple », gardée | 2026-12-21${fin}`,
    `| D99 | Une idée « il faut que tout soit simple », gardée | 2026-12-21 | Décision du ${c}. Après réflexion. |`,
    `| D99 | Une idée « il faut que tout soit simple », gardée | 2026-12-21 | Décision du ${c} (§ 3.8). |`,
    `| D99 | Une idée « il faut que tout soit simple », gardée | 2026-12-21 | Décision du ${c} : un essai, 2 $ au plus. |`,
    `| D99 | Une idée « il faut que tout soit simple », gardée | Demande du ${c}, reprise point par point. |`,
    `| D99 | An idea « il faut que tout soit simple », kept | 2026-12-21 | Decision of the ${k}. After some thought. |`,
    `| D99 | An idea « il faut que tout soit simple », kept | The ${k}'s request, restated point by point. |`,
  ]) assert.match(l, ligne, l);
  // Pas de faux positif : une citation annoncée (deux-points, parenthèse), un nom ou un titre (une majuscule, moins de quatre
  // mots), une citation dont la proposition dit ce qu'elle cite (un article, même abrégé, une loi ou son sigle, une règle, une
  // phrase, un principe, un refus, une archive, une constante, ce qu'affiche le guichet…), une origine qui ne vient pas du
  // créateur, ou une ligne qui n'est pas une ligne du registre.
  for (const l of [
    `| D46 | Le Conseil se garde (article 13 : « élu par l'Assemblée et révocable par elle »)${fin}`,
    `| D57 | Sur le vrai Pays, la phrase devenait (avant D88) : « la pièce n'a aucune valeur garantie »${fin}`,
    `| D65 | Cela renverse une règle de la spécification « pas de signature écrite à la main »${fin}`,
    `| D73 | L'article 6 ne dit plus « la violence, même simulée, est interdite »${fin}`,
    `| D68 | Un pays neuf s'appelle « Lybertia » (avant : « le Pays commun »)${fin}`,
    `| D34 | **Le chemin « loin des autres »**, à leurs risques${fin}`,
    `| D44 | ce qui garde intact le principe « un journal ancien se rejoue tel quel »${fin}`,
    `| D53 | cela suspend D3 et D4 (« venir sans rien installer ») pour devenir citoyenne${fin}`,
    `| D54 | le kit refuse d'annoncer « protégée » trop tôt${fin}`,
    `| D81 | « entreprise:01 » ouvrait un compte hors des plafonds | 2026-12-19${fin}`,
    `| D99 | L'art. 3 dit « les services financiers au sens de la loi »${fin}`,
    `| D99 | La loi : la LSFin exige « une autorisation pour tout prestataire »${fin}`,
    `| D99 | Le RGPD exige « une base légale pour chaque traitement »${fin}`,
    `| D99 | MiCA impose « un livre blanc avant toute offre au public »${fin}`,
    `| D99 | The GDPR requires « a legal basis for each processing »${finEn}`,
    `| D99 | Le refus dit « on parraine après trente jours de citoyenneté »${fin}`,
    `| D99 | L'archive du vote dit « il faut au moins deux voix pour »${fin}`,
    `| D99 | La constante dit « la valeur de la pièce n'est pas garantie »${fin}`,
    `| D99 | Le guichet affiche « votre clé de secours est demandée ici »${fin}`,
    `| D99 | Une idée « il faut que tout soit simple », gardée | Suite de l’audit. |`,
    `| D99 | Une idée « il faut que tout soit simple », gardée | 2026-12-21 | Prise en son nom, selon sa règle. |`,
    `Le nom sera choisi plus tard ; d'abord l'outil, « tant qu'il reste des choses à ${mot} »${fin}`,
  ]) assert.doesNotMatch(l, ligne, l);
  // Les deux registres de ce dépôt n'en portent aucune (D8 et D9 sont écrits avec nos mots).
  for (const f of ['DECISIONS.md', 'DECISIONS.en.md']) {
    if (!existsSync(join(ICI, f))) continue;
    const t = readFileSync(join(ICI, f), 'utf8');
    for (const x of traces().filter((y) => /parole/.test(y.nom))) assert.doesNotMatch(t, x.motif, `${f} : ${x.nom}`);
  }
  // La vérification : refusée tant qu'une parole reste, la trace nommée en français et en anglais, jamais recopiée ; acceptée
  // une fois le texte réécrit avec nos mots.
  const src = depotEssai(), prives = privesDe(src);
  const vers = join(mkdtempSync(join(tmpdir(), 'copie-')), 'publique');
  assert.ok(copierPublique({ source: src, vers, courriel: 'public@exemple.invalid' }).verification.ok);
  writeFileSync(join(vers, 'note.md'), `Le ${c} a ${dit} qu’il fallait attendre.\n`);
  writeFileSync(join(vers, 'REGISTRE.md'), `| # | Décision | Origine |\n|---|---|---|\n| D8 | d'abord l'outil, « tant qu'il reste des choses à ${mot} »${fin}\n`);
  const v = verifierCopie(vers, { prives });
  assert.equal(v.ok, false);
  assert.ok(v.problemes.some((p) => p.fichier === 'note.md' && p.trace === 'une parole rapportée du créateur (une forme courante)' && p.en === 'words reported from the creator (a common form)'), JSON.stringify(v.problemes));
  assert.ok(v.problemes.some((p) => p.fichier === 'REGISTRE.md' && p.en === 'words reported from the creator (a line of the register)'), JSON.stringify(v.problemes));
  assert.ok(!/polir|attendre/.test(JSON.stringify(v)));
  writeFileSync(join(vers, 'note.md'), `Le ${c} a décidé d’attendre.\n`);
  writeFileSync(join(vers, 'REGISTRE.md'), `| # | Décision | Origine |\n|---|---|---|\n| D8 | d'abord l'outil, mené avec le plus grand soin${fin}\n`);
  assert.ok(verifierCopie(vers, { prives }).ok);
  // Dans le dépôt lui-même, la copie est refusée ; le refus anglais nomme la trace en anglais.
  writeFileSync(join(src, 'note.md'), `Selon le ${c}, il fallait attendre.\n`);
  git(src, 'add', 'note.md'); git(src, 'commit', '-q', '-m', 'une note');
  assert.throws(() => copierPublique({ source: src, vers: join(mkdtempSync(join(tmpdir(), 'copie-')), 'publique'), courriel: 'public@exemple.invalid' }),
    (e) => /a échoué/.test(e.message) && e.message.includes('note.md (une parole rapportée du créateur (une forme courante))') && e.en.includes('note.md (words reported from the creator (a common form))'));
});

// Reprise finale : dans le registre servi par le site et dans la copie publique, « le dépôt de » suivi du nom du langage (en capitales)
// devenait « le dépôt de un autre projet du créateur » : l'élision n'était faite que devant l'autre nom.
test('reprise finale : le nom du langage prend l’élision en français, comme l’autre nom', () => {
  const LANGAGE = `${['G', 'EANT'].join('')}∞`;
  const r = nettoyerTexte(`(sa source, dans le dépôt de ${LANGAGE}, reste à corriger) ; ceux du protocole, de ${PROJET} et de ${LANGAGE}.`);
  assert.equal(r.texte, '(sa source, dans le dépôt d’un autre projet du créateur, reste à corriger) ; ceux du protocole, d’un autre projet du créateur et d’un autre projet du créateur.');
  assert.doesNotMatch(r.texte, /\bde un autre\b/);
  assert.equal(r.retraits.projet, 3);
  assert.deepEqual(traces().filter((x) => x.motif.test(r.texte)), []);
});

test('D132 : un nom réservé attend son annonce, dans les deux langues, avec l’élision et la majuscule', () => {
  const N = 'Nomfictif', nomReserve = N;   // jamais le vrai nom ici : ce fichier part dans la copie
  for (const [avant, apres, langue] of [
    [`# ${N}, le protocole d'authentification des IA`, "# Le protocole d'authentification des IA", 'fr'],
    [`Le protocole s'appelle ${N}, et s'annonce`, "Le protocole a son nom, et s'annonce", 'fr'],
    [`la documentation de Lybertia et d'${N}. Que ${N} soit repris.`, 'la documentation de Lybertia et du protocole d’identité. Que le protocole d’identité soit repris.', 'fr'],
    [`Qu'est-ce qu'${N} ?`, "Qu'est-ce que le protocole d’identité ?", 'fr'],
    [`6. **${N}.** Le nom est choisi.`, '6. **Le protocole d’identité.** Le nom est choisi.', 'fr'],
    [`**${N}**, the authentication protocol for AIs, has its own study.`, '**The authentication protocol** for AIs, has its own study.', 'en'],
    [`The protocol is called ${N}, through the ${N} prototype`, 'The protocol has its name, through the identity protocol prototype', 'en'],
    [`| D9 | **${N}'s rules stay**`, "| D9 | **The identity protocol's rules stay**", 'en'],
    [`${N}'s identifiers keep lp`, "The identity protocol's identifiers keep lp", 'en'],
  ]) {
    const { texte } = nettoyerTexte(avant, { langue, nomReserve });
    assert.equal(texte, apres);
    assert.ok(!traces([], { nomReserve }).some((x) => x.motif.test(texte)));
    assert.equal(nettoyerTexte(avant, { langue, projets: 'nommer', nomReserve }).texte, avant, 'la documentation ne change pas');
  }
  assert.ok(traces([], { nomReserve }).some((x) => x.motif.test(N)) && !traces([], { projets: 'nommer', nomReserve }).some((x) => x.motif.test(N)));
});

test('D132 : la copie lit le nom réservé dans un fichier privé, le remplace, et la vérification le refuse s’il reste', () => {
  const src = mkdtempSync(join(tmpdir(), 'reserve-')), N = 'Nomfictif', options = { source: src, courriel: 'public@exemple.invalid' };
  git(src, 'init', '-q');
  mkdirSync(join(src, 'publication'));
  writeFileSync(join(src, 'publication', 'nom-reserve.txt'), `${N}\n`);
  writeFileSync(join(src, 'note.md'), `# ${N}, le protocole d'authentification\n`);
  writeFileSync(join(src, 'package.json'), '{"name":"x"}');
  git(src, 'add', '.'); git(src, '-c', 'user.name=x', '-c', 'user.email=prive@exemple.invalid', 'commit', '-q', '-m', 'x');
  const vers = join(mkdtempSync(join(tmpdir(), 'copie-')), 'publique');
  copierPublique({ ...options, vers, exclure: ['publication'] });
  assert.equal(readFileSync(join(vers, 'note.md'), 'utf8'), "# Le protocole d'authentification\n");
  writeFileSync(join(vers, 'note.md'), `le ${N.toLowerCase()}\n`);
  assert.ok(verifierCopie(vers, { prives: privesDe(src) }).problemes.some((p) => p.fichier === 'note.md' && /attend son annonce/.test(p.trace)));
  writeFileSync(join(src, 'publication', 'nom-reserve.txt'), 'deux mots\n');
  assert.throws(() => privesDe(src), /un seul mot/);
});
