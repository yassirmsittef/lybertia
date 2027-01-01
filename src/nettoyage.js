// Ce qui reste privé (D28) : le créateur construit en public sous son vrai nom, mais ses autres projets, les chemins de sa
// machine (le dossier personnel du Mac, donc son nom d'utilisateur), l'e-mail de l'auteur des commits et le dossier
// juridique ne paraissent jamais dans ce qui est public. Ce module les retire d'un texte. Il sert :
//   · au site public (src/site.js), qui rend le registre des décisions et le journal de construction depuis les fichiers
//     du dépôt, en français et en anglais (les versions .en.md, D29) : les traces sont retirées au rendu ;
//   · à la copie publique (outils/copie-publique.mjs, d'où part aussi le dépôt public des miroirs, D130), qui nettoie chaque
//     document puis vérifie qu'il ne reste rien (traces() : les paroles rapportées du créateur, sous toutes les formes que
//     ce module connaît, comprises) ;
//   · à la documentation des quatre projets (outils/site-documentation.mjs).
// projets : ce que deviennent les autres projets du créateur dans le texte.
//   · « masquer » (par défaut : la copie publique du code, le site du Pays) : leur nom devient « un autre projet du créateur » ;
//   · « nommer » (la documentation, où chaque projet a son entrée) : leurs noms restent écrits, et les numéros de commit de
//     l'historique privé sont retirés.
//   Dans les deux modes, les noms de leurs dossiers sur la machine et les chemins sont retirés.
// nomReserve : un nom qui attend son annonce (D132). Il n'est écrit ni ici ni dans un essai : la copie publique le lit dans un fichier privé.
// langue : « fr » (par défaut) ou « en » : les mots mis à la place sont dans la langue du document.
// Ce qui ne doit jamais paraître dans la documentation est dans documentation-projets/, un dossier qui n'est pas publié (TEXTES-6).
// ⚠️ Les motifs sont construits par morceaux : ce fichier ne contient lui-même aucune des traces ni aucun des mots qu'il
// cherche, et la vérification de la copie publique ne le signale donc pas. Module pur : il tourne tel quel dans Node.
const echapper = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SEP = '/';
const NOM_P = ['G', 'éant'], NOM = NOM_P.join('');   // le nom d'un autre projet du créateur
const P = `${NOM_P[0]}[ée]${NOM_P[1].slice(1)}`;      // avec ou sans accent
const PU = `${NOM_P[0]}[EÉ]${NOM_P[1].slice(1).toUpperCase()}`;
const NOM_INFINI = `${NOM_P[0]}E${NOM_P[1].slice(1).toUpperCase()}∞`;   // le nom du langage, un autre projet
// Les dossiers de ces projets sur la machine : jamais publiés, dans aucun mode.
const DOSSIER_P = `${P.toLowerCase()}[- ]de[- ]l['’-]?ia`;
const DOSSIER_INFINI = `${P.toLowerCase()}[-_]infini`;
const DOSSIER_PERSO = ['', 'Users', ''].join(SEP);   // le début d'un chemin du dossier personnel, sur un Mac
const JURIDIQUE = ['juridique', ''].join(SEP);
// Le dossier de Lybertia sur la machine (la documentation le remplace par le nom du projet).
const DOSSIER_LYB = ['the', 'world', 'ofia'].join('');
// D'autres chemins de la machine, que la documentation ne publie jamais : un disque monté, un dossier temporaire précis.
// Les mentions générales (« /private/tmp », « /var/folders », sans rien derrière) restent permises.
const CHEMIN_MACHINE = new RegExp([
  `(?<![\\w./-])/(?:${['Vol', 'umes'].join('')}|mnt|media)/[^\\s/\`'"()<>]+`,
  `/private/(?:tmp|var)/[^\\s/\`'"()<>,;]+/[^\\s\`'"()<>,;]+`,
  `(?<![\\w./-])/tmp/[^\\s/\`'"()<>,;]+/`,
  `/var/${['fol', 'ders'].join('')}/[A-Za-z0-9_+-]{2}/`,
].join('|'));
// Une adresse e-mail : la documentation n'en publie aucune, sauf celles des exemples et de Lybertia.
const COURRIEL = new RegExp(`[\\w.+-]+${'@'}(?!(?:exemple\\.invalid|example\\.(?:com|org|net)|exemple\\.(?:com|org)|lybertia\\.com)(?![\\w-]|\\.[\\w-]))[\\w-]+(?:\\.[\\w-]+)+`);
const QUI = '(?:cr[ée]ateur|fondateur|creator|founder)';
// Les verbes d'une parole rapportée, sans « décidé » : une décision s'écrit comme une décision.
const DIRE = '(?:dit|[ée]crit|demand[ée]|expliqu[ée]|voulu|souhait[ée]|pr[ée]cis[ée]|r[ée]p[ée]t[ée]|confi[ée]|annonc[ée]|ajout[ée]|said|says|wrote|written|asked|explained|wanted|told|stated|insisted|added)';
const PAROLE = new RegExp([
  `(?:Demande|D[ée]cision|Request|Decision) (?:du|of the) ${QUI}[^.|\\n«“"]{0,40}:\\s*[«“"]`,
  `\\b(?:le|the) ${QUI}(?: l['’]a dit ainsi| a dit| a tranch[ée]| said| put it this way| decided)?\\s*:\\s*[«“"]`,
  `[»”"][^\\n]{0,300}?—\\s*(?:le|the) ${QUI}\\b`, `(?:ses|les) mots(?: du ${QUI})?\\s*:\\s*[«“"]`, `(?:his|the creator['’]s) words\\s*:\\s*[«“"]`,
  `Yassir[^.|\\n]{0,40}:\\s*[«“"]`,
].join('|'), 'i');
// D86 va plus loin : les formes courantes, sans citation ni deux-points (le sujet, puis un verbe de parole), la parole
// attribuée après la citation, et « selon le … ». La documentation les cherchait seule. Depuis le 21 décembre 2026 (État et
// limites corrigé), ce sont des traces dans les deux modes : la copie publique les cherche aussi, comme les essais qui
// relisent les pages du site et les dossiers avec traces().
const PAROLE_PLUS = new RegExp([
  `\\b(?:le|the)\\s+${QUI}\\s+(?:l['’]a\\s+|a\\s+|has\\s+|had\\s+)?${DIRE}(?!\\p{L})`,
  `[»”",]\\s*(?:a\\s+dit|dit|a\\s+[ée]crit|[ée]crit|a\\s+ajout[ée]|ajoute|said|says|wrote|writes|added)\\s+(?:le|the)\\s+${QUI}(?!\\p{L})`,
  `(?:selon|d['’]apr[èe]s)\\s+(?:le|the)\\s+${QUI}(?!\\p{L})|according to the ${QUI}(?!\\p{L})`,
].join('|'), 'iu');
// D86, dans le registre : une ligne de décision (« | D12 | … | Décision du créateur. | », avec ou sans la colonne de la date)
// qui porte, au milieu de la décision, une citation que rien n'annonce comme un texte cité. C'est une parole rapportée : le
// registre écrit ses décisions avec ses mots. La citation commence par une minuscule et a quatre mots au moins, et la
// proposition qui la précède (depuis le dernier « | », point, point-virgule, deux-points ou parenthèse) a des lettres.
// L'origine est celle d'une ligne qui vient du créateur : la dernière colonne le nomme, quelle que soit sa suite (une
// décision suivie d'une remarque, d'un renvoi à un paragraphe ou d'un deux-points, une demande, une doctrine qu'il a donnée).
// Ne comptent donc pas : une citation annoncée par deux-points ou une parenthèse (un article de loi, une phrase du code, une
// règle de la spécification), un nom ou un titre (une majuscule, ou moins de quatre mots : « Lybertia », « proche »), et une
// citation dont la proposition dit ce qu'elle cite (un article, la constitution, une loi ou son sigle, un texte, une phrase,
// un nom, un bouton, un écran, un refus, une archive…). Le point d'une abréviation (art., al., ch., let., cf.) ne ferme pas
// la proposition. Sans le drapeau i : avec lui, \p{Ll} prendrait aussi les majuscules.
const minMaj = (x) => x.replace(/^\p{L}/u, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
const CITE = ['articles?', 'art\\.', 'alinéas?', 'constitutions?', 'lois?', 'règles?', 'règlements?', 'principes?', 'spécifications?', 'codes?', 'textes?',
  'phrases?', 'formules?', 'messages?', 'mentions?', 'titres?', 'noms?', 'mots?', 'libellés?', 'boutons?', 'champs?', 'motifs?', 'actions?', 'écrans?', 'pages?',
  'rubriques?', 'sections?', 'appel(?:le|lent|ée?s?)', 'nommée?s?', 'affichée?s?', 'intitulée?s?', 'laws?', 'rules?', 'regulations?', 'principles?',
  'specifications?', 'texts?', 'sentences?', 'titles?', 'names?', 'words?', 'labels?', 'buttons?', 'fields?', 'reasons?', 'screens?', 'called', 'named',
  'labelled', 'displayed', 'entitled', 'reads',
  // Un texte du code (un refus, une archive, une constante…), et les sigles des lois.
  'refus', 'erreurs?', 'archives?', 'avertissements?', 'constantes?', 'affiche(?:nt)?', 'refusals?', 'errors?', 'warnings?', 'constants?', 'returns?',
  'shows?', 'displays?', 'LSFin', 'LEFin', 'LBA', 'n?LPD', 'RGPD', 'GDPR', 'MiCA']
  .map(minMaj).join('|');
const ABREGE = '(?:[Aa]rt|[Aa]l|[Cc]h|[Ll]et|[Cc]f|[Ee]x|[Ss]s|[Vv]ol|[Pp]p?)';
const HORS_PROPOSITION = `(?:[^|.;:!?(«»“”\\n]|(?<=(?<!\\p{L})${ABREGE})\\.)`;
const DEBUT_PROPOSITION = `(?<=[|;:!?(]|(?<!(?<!\\p{L})${ABREGE})\\.)`;
const PROPOSITION = `(?:(?!(?<!\\p{L})(?:${CITE})(?!\\p{L}))${HORS_PROPOSITION})*`;
const ORIGINE_CREATEUR = '[^|\\n]*(?<!\\p{L})(?:[Cc]r[ée]ateur|[Cc]reator)(?!\\p{L})[^|\\n]*';
const PAROLE_REGISTRE = new RegExp(`^\\|\\s*D\\d+\\s*\\|[^\\n]*?${DEBUT_PROPOSITION}(?=${HORS_PROPOSITION}*\\p{L})${PROPOSITION}[«“]\\s*\\p{Ll}[^«»“”|\\n]*?(?:\\s+[^\\s«»“”|\\n]+){3,}\\s*[»”][^\\n]*\\|${ORIGINE_CREATEUR}\\|[ \\t]*$`, 'mu');
export const REMPLACANT_PROJET = 'un autre projet du créateur';
export const REMPLACANT_PROJET_EN = 'another of the creator’s projects';
// Les mots mis à la place, dans chaque langue.
const MOTS = {
  fr: { slug: 'un-autre-projet', projet: REMPLACANT_PROJET, prive: 'dossier privé', dossier: 'juridique', code: '« juridique » (dossier privé)', mention: 'juridique (dossier privé)', commit: 'un commit privé', commitPrive: '(privé)', commitsPrives: '(privés)' },
  en: { slug: 'another-project', projet: REMPLACANT_PROJET_EN, prive: 'private', dossier: 'the legal folder', code: 'the legal folder (private)', mention: 'the legal folder (private)', commit: 'a private commit', commitPrive: '(private)', commitsPrives: '(private)' },
};
// Un numéro de commit : de 7 à 40 chiffres hexadécimaux, avec au moins un chiffre et une lettre.
const HEX = '(?=[0-9a-fA-F]{0,39}[0-9])(?=[0-9a-fA-F]{0,39}[a-fA-F])[0-9a-fA-F]{7,40}';

// Les motifs qui trahissent une trace. Utilisés pour VÉRIFIER (outils/copie-publique.mjs, outils/site-documentation.mjs) :
// une seule correspondance suffit à refuser. extra : [{ nom, motif }] (le nom d'utilisateur, les e-mails des commits
// privés), lus sur la machine. projets : « masquer » (le nom d'un autre projet est une trace) ou « nommer » (il ne l'est
// pas ; le nom de son dossier, si).
export function traces(extra = [], { projets = 'masquer', nomReserve = '' } = {}) {
  return [
    ...(projets === 'nommer' ? [] : [{ nom: `le nom d’un autre projet du créateur (${NOM.charAt(0)}…)`, en: `the name of another of the creator’s projects (${NOM.charAt(0)}…)`, motif: new RegExp(`\\b${P}\\b|${PU}|${P.toLowerCase()}[- ]de[- ]l`, 'u') }]),
    ...(projets === 'nommer' || !nomReserve ? [] : [{ nom: 'un nom qui attend son annonce', en: 'a name that waits for its announcement', motif: new RegExp(echapper(nomReserve), 'i') }]),
    { nom: 'le nom du dossier d’un autre projet du créateur', en: 'the folder name of another of the creator’s projects', motif: new RegExp(`${DOSSIER_P}|${DOSSIER_INFINI}`, 'iu') },
    // La documentation (« nommer ») : ni le dossier de Lybertia, ni un autre chemin de la machine, ni une adresse e-mail.
    ...(projets === 'nommer' ? [
      { nom: 'le nom du dossier de Lybertia sur la machine', en: 'the name of Lybertia’s folder on the machine', motif: new RegExp(DOSSIER_LYB, 'i') },
      { nom: 'un chemin d’un dossier de la machine', en: 'a path to a folder of the machine', motif: CHEMIN_MACHINE },
      { nom: 'une adresse e-mail', en: 'an e-mail address', motif: COURRIEL },
    ] : []),
    { nom: 'un chemin du dossier personnel de la machine', en: 'a path in the machine’s home folder', motif: new RegExp(echapper(DOSSIER_PERSO)) },
    { nom: 'un renvoi au dossier juridique (privé)', en: 'a reference to the legal folder (private)', motif: new RegExp(`\\b${echapper(JURIDIQUE)}`) },
    // D86 : les paroles du créateur ne sont jamais recopiées. Une citation qui lui est attribuée arrête la publication, dans les
    // deux modes : la forme stricte d'abord (des essais la prennent par son nom, la première « parole »), puis les formes
    // courantes, et une citation glissée dans une ligne du registre.
    { nom: 'une parole rapportée du créateur', en: 'words reported from the creator', motif: PAROLE },
    { nom: 'une parole rapportée du créateur (une forme courante)', en: 'words reported from the creator (a common form)', motif: PAROLE_PLUS },
    { nom: 'une parole rapportée du créateur (une ligne du registre)', en: 'words reported from the creator (a line of the register)', motif: PAROLE_REGISTRE },
    ...extra,
  ];
}

// Le nom réservé du protocole laisse la place à ce qu'il désigne, avec l'élision, l'article et la majuscule qu'il faut (D132).
function sansNomReserve(texte, nom, langue, compter) {
  const N = echapper(nom), en = langue === 'en';
  const debut = (avant) => /(?:^|\n)(?:#+ |[-*] |\d+\. |\| D\d+ \| )?(?:\*\*)?$/.test(avant) || /[.!?»”] (?:\*\*)?$/.test(avant);
  const ecrire = (motif, par) => { texte = texte.replace(motif, (...x) => { compter(); const avant = x.at(-1).slice(0, x.at(-2)), r = par(...x); return debut(avant) ? r.replace(/\p{L}/u, (c) => c.toUpperCase()) : r; }); };
  if (en) {
    ecrire(new RegExp(`is called ${N}\\b`, 'g'), () => 'has its name');
    ecrire(new RegExp(`(\\*\\*)?${N}(\\*\\*)?, the authentication protocol`, 'g'), (_m, a = '', b = '') => `${a}the authentication protocol${b}`);
    ecrire(new RegExp(`\\bthe ${N}\\b`, 'g'), () => 'the identity protocol');
  } else {
    ecrire(new RegExp(`s['’]appelle ${N}\\b`, 'g'), () => 'a son nom');
    ecrire(new RegExp(`(\\*\\*)?${N}(\\*\\*)?, le protocole d(['’])authentification`, 'g'), (_m, a = '', b = '', q) => `${a}le protocole d${q}authentification${b}`);
    ecrire(new RegExp(`\\bd['’]${N}\\b`, 'g'), () => 'du protocole d’identité');
    ecrire(new RegExp(`\\bqu['’]${N}\\b`, 'g'), () => 'que le protocole d’identité');
  }
  ecrire(new RegExp(N, 'gi'), () => (en ? 'the identity protocol' : 'le protocole d’identité'));
  return texte;
}

// Un tableau dont la première colonne s'appelle « Commit » la perd (les numéros de l'historique privé).
function sansColonneCommit(texte, compter) {
  const lignes = texte.split('\n');
  for (let i = 0; i + 1 < lignes.length; i += 1) {
    if (!/^\|\s*Commits?\s*\|/i.test(lignes[i]) || !/^\|\s*:?-{3,}/.test(lignes[i + 1])) continue;
    for (let k = i; k < lignes.length && /^\|/.test(lignes[k]); k += 1) {
      lignes[k] = lignes[k].replace(/^\|[^|]*\|/, '|');
      if (k > i + 1) compter();
    }
  }
  return lignes.join('\n');
}

// Retire les traces d'un texte. Rend { texte, retraits: { projet, chemins, juridique, … } } (le nombre de chaque retrait).
// extra : [{ nom, motif (global), par }] : des remplacements de plus (le nom d'utilisateur, un e-mail).
export function nettoyerTexte(texte, { extra = [], langue = 'fr', projets = 'masquer', nomReserve = '' } = {}) {
  const m = MOTS[langue] ?? MOTS.fr, nommer = projets === 'nommer';
  const retraits = {};
  let t = String(texte ?? '');
  const remplacer = (cle, motif, par) => { t = t.replace(motif, (...x) => { retraits[cle] = (retraits[cle] || 0) + 1; return typeof par === 'function' ? par(...x) : par; }); };
  // Dans un texte anglais, les citations du créateur restent en français (« … ») : elles sont nettoyées en français.
  if (langue === 'en') t = t.replace(/«[^«»]*»/g, (citation) => { const r = nettoyerTexte(citation, { langue: 'fr', projets, nomReserve }); for (const [k, n] of Object.entries(r.retraits)) retraits[k] = (retraits[k] || 0) + n; return r.texte; });
  // Les chemins d'abord (ils peuvent contenir le nom du projet ou le nom d'utilisateur) : le dossier personnel devient « ~ ».
  // La documentation : le dossier de Lybertia, avec ou sans le chemin qui y mène, devient le nom du projet.
  if (nommer) remplacer('dossiers', new RegExp(`(?:${echapper(DOSSIER_PERSO)}[^/\\s\`'"()<>\\]]+/|~/)?${DOSSIER_LYB}(?![\\w-])`, 'gi'), 'Lybertia');
  remplacer('chemins', new RegExp(`${echapper(DOSSIER_PERSO)}[^/\\s\`'"()<>\\]]+`, 'g'), '~');
  if (nommer) {
    // Les noms restent ; les dossiers deviennent le nom du projet.
    remplacer('dossiers', new RegExp(DOSSIER_P, 'giu'), NOM);
    remplacer('dossiers', new RegExp(DOSSIER_INFINI, 'giu'), NOM_INFINI);
    // Les numéros de commit de l'historique privé (D28) : la colonne « Commit » d'un tableau, un numéro seul entre accents
    // graves, un numéro cité après « commit », et les suivants d'une liste (« les commits a1b2c3d et e4f5a6b »).
    t = sansColonneCommit(t, () => { retraits.commits = (retraits.commits || 0) + 1; });
    remplacer('commits', new RegExp(`\`(?!ed\\d+\`)${HEX}\``, 'g'), m.commit);
    const numero = `\`?${HEX}\`?(?![0-9a-fA-F])`;
    remplacer('commits', new RegExp(`(?<![\\w-])(commits?|HEAD|main|branches?|branch)\\s*[(:]?\\s*${numero}(?:\\s*(?:,|;|\\bet\\b|\\band\\b|\\bpuis\\b|\\bthen\\b|\\bou\\b|\\bor\\b)\\s*${numero})*`, 'gi'), (x, motCle) => `${motCle} ${new RegExp(`${HEX}[\\s\\S]*${HEX}`).test(x) ? m.commitsPrives : m.commitPrive}`);
  } else {
    if (nomReserve) t = sansNomReserve(t, nomReserve, langue, () => { retraits.nomReserve = (retraits.nomReserve || 0) + 1; });
    remplacer('projet', new RegExp(DOSSIER_P, 'giu'), m.slug);
    remplacer('projet', new RegExp(DOSSIER_INFINI, 'giu'), m.slug);
    if (langue !== 'en') remplacer('projet', new RegExp(`\\bde\\s+${P}\\b(?:\\s+de\\s+l['’]IA)?`, 'gu'), `d’${REMPLACANT_PROJET}`);
    remplacer('projet', new RegExp(`\\b${P}\\b(?:\\s+de\\s+l['’]IA)?`, 'gu'), m.projet);
    // Reprise finale : le nom du langage, en capitales, prend aussi l'élision (« le dépôt de … » devenait « le dépôt de un autre projet »).
    if (langue !== 'en') remplacer('projet', new RegExp(`\\bde\\s+${PU}∞?`, 'gu'), `d’${REMPLACANT_PROJET}`);
    remplacer('projet', new RegExp(`${PU}∞?`, 'gu'), m.projet);
  }
  // Le dossier juridique : les lignes de tableau qui y renvoient disparaissent ; les liens et les mentions deviennent du texte.
  const j = echapper(JURIDIQUE);
  remplacer('juridique', new RegExp(`^\\|[^\\n]*\\b${j}[^\\n]*\\n?`, 'gm'), '');
  remplacer('juridique', new RegExp(`\\[([^\\]]*)\\]\\(\\s*${j}[^)]*\\)`, 'g'), (_m, lien) => `${lien.replace(new RegExp(j, 'g'), m.dossier)} (${m.prive})`);
  remplacer('juridique', new RegExp(`\`${j}[^\`]*\``, 'g'), m.code);
  remplacer('juridique', new RegExp(`\\b${j}[^\\s)\\]»,;]*`, 'g'), m.mention);
  for (const x of extra) remplacer(x.cle || x.nom, x.motif, x.par);
  return { texte: t, retraits };
}

// Le nom d'utilisateur de la machine et des e-mails, en motifs (pour nettoyerTexte et traces). Rien n'est écrit en dur :
// la copie publique et la documentation les lisent sur la machine au moment de travailler.
export function motifsPrives({ utilisateur = '', courriels = [] } = {}) {
  const r = [];
  if (utilisateur && String(utilisateur).length >= 4) r.push({ cle: 'utilisateur', nom: 'le nom d’utilisateur de la machine', en: 'the machine’s user name', motif: new RegExp(`(?<![A-Za-z0-9])${echapper(utilisateur)}(?![A-Za-z0-9])`, 'gi'), par: 'utilisateur' });
  for (const c of courriels.filter((x) => /@/.test(String(x)))) r.push({ cle: 'courriel', nom: 'l’e-mail de l’auteur des commits du dépôt privé', en: 'the e-mail of the private repository’s commit author', motif: new RegExp(echapper(c), 'gi'), par: 'courriel-retire@exemple.invalid' });
  return r;
}
