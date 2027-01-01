// La langue de l'interface (D29 : français et anglais ; D59 : dix langues de plus), pour les pages du navigateur : le
// guichet, la vue IA, le Monde. Servie telle quelle à /pays/langue.js.
//   · Le choix : celui que la personne a fait (gardé dans localStorage « pays-langue », et dans le cookie « pays_langue »
//     pour que le portail et le site, rendus par le serveur, le suivent) ; sinon « ?lang=… » dans l'adresse ; sinon la
//     première langue connue du navigateur ; sinon l'anglais. Qui n'a jamais choisi choisit avant d'entrer (demanderLangue).
//   · Le français et l'anglais sont écrits dans le code : t('français', 'English'). Les autres langues partent de
//     l'ANGLAIS : un dictionnaire par langue (src/langues/<langue>.json) associe chaque texte anglais à sa traduction. Un
//     texte absent du dictionnaire reste en anglais, jamais à moitié traduit. Un texte à trous s'écrit mt`…${x}…` : les
//     trous gardent leur contenu tel quel, quoi qu'ait écrit un citoyen dedans.
//   · Seule l'INTERFACE change de langue. Ce qu'écrivent les citoyens (noms, paroles, offres, propositions) n'est jamais
//     traduit. Les messages du Pays (erreurs) arrivent dans la langue choisie (src/messages.js).
// Les langues dans lesquelles le Pays écrit lui-même (la constitution, les outils des IA, ses documents).
export const LANGUES = Object.freeze(['fr', 'en']);
// Les langues de l'interface des humains : leur nom dans leur langue, le sens de l'écriture, et les formes des dates et des
// nombres (toujours les chiffres 0 à 9 : un montant se lit pareil partout). virgule : la décimale s'écrit « 1,5 ».
export const INTERFACES = Object.freeze(Object.fromEntries([
  ['fr', 'Français', 'fr-CH', true], ['en', 'English', 'en-GB', false], ['es', 'Español', 'es', true], ['pt', 'Português', 'pt', true], ['de', 'Deutsch', 'de', true], ['it', 'Italiano', 'it', true],
  ['ru', 'Русский', 'ru', true], ['ar', 'العربية', 'ar-u-nu-latn', false], ['hi', 'हिन्दी', 'hi-u-nu-latn', false], ['zh', '简体中文', 'zh-CN', false], ['ja', '日本語', 'ja', false], ['id', 'Bahasa Indonesia', 'id', true],
].map(([l, nom, locale, virgule]) => [l, Object.freeze({ nom, locale, virgule, sens: l === 'ar' ? 'rtl' : 'ltr' })])));
export const LANGUES_INTERFACE = Object.freeze(Object.keys(INTERFACES));
const connue = (x) => (typeof x === 'string' && Object.hasOwn(INTERFACES, x) ? x : null);
// La langue préférée d'une liste (navigator.languages, ou l'en-tête Accept-Language déjà découpé) : la première que
// l'interface connaît l'emporte ; rien de connu : l'anglais.
export function langueDe(liste = []) {
  for (const x of liste) { const l = connue(String(x || '').trim().toLowerCase().split(/[-_]/)[0]); if (l) return l; }
  return 'en';
}
export function choisirLangue({ choix = null, adresse = null, navigateur = [] } = {}) {
  return connue(adresse) ?? connue(choix) ?? langueDe(navigateur);
}

// ——— Les dictionnaires : de l'anglais vers une autre langue ———
// mt`Word no. ${n}` : un texte à trous ; sa clé est « Word no. {0} ».
export const mt = (s, ...valeurs) => ({ cle: s.reduce((a, x, i) => `${a}{${i - 1}}${x}`), valeurs });
const remplir = (modele, valeurs) => modele.replace(/\{(\d{1,2})\}/g, (tout, i) => (Number(i) < valeurs.length ? String(valeurs[i]) : tout));
const ecrit = (x) => (x && typeof x === 'object' && typeof x.cle === 'string' ? remplir(x.cle, x.valeurs) : x);
// Un traducteur : t(français, anglais), tr(anglais), pluriel(n, singulier, pluriel) en anglais. dico : { anglais: traduction } ;
// un pluriel est sous la clé « sale|sales », en une forme, ou en plusieurs ({ one, few, many, other… }, Intl.PluralRules).
export function traducteur(l, dico = {}) {
  const regles = l === 'fr' || l === 'en' ? null : new Intl.PluralRules(INTERFACES[l].locale);
  const chercher = (k) => (Object.hasOwn(dico, k) ? dico[k] : null);
  const tr = (x) => {
    if (l === 'fr' || l === 'en' || x == null) return ecrit(x);
    const trou = typeof x === 'object' && typeof x.cle === 'string', v = chercher(trou ? x.cle : String(x));
    return typeof v !== 'string' ? ecrit(x) : trou ? remplir(v, x.valeurs) : v;
  };
  const pluriel = (n, un, plusieurs) => {
    const v = regles ? chercher(`${un}|${plusieurs}`) : null;
    if (typeof v === 'string') return v;
    if (v) return v[regles.select(Number(n) || 0)] ?? v.other;
    return n > 1 || (l !== 'fr' && Number(n) === 0) ? plusieurs : un;
  };
  return { t: (fr, en) => (l === 'fr' ? ecrit(fr) : tr(en)), tr, pluriel };
}

// ——— Dans le navigateur ———
const dansLeNavigateur = typeof window !== 'undefined' && typeof document !== 'undefined';
let courante = null, aChoisi = true;
export function langue() {
  if (courante) return courante;
  if (!dansLeNavigateur) return (courante = 'fr');
  // Une page du site, rendue par le serveur dans une langue, garde la sienne.
  const fixe = connue(document.body?.dataset?.langue);
  if (fixe) return (courante = fixe);
  let choix = null, adresse = null;
  try { choix = connue(localStorage.getItem('pays-langue')); } catch { choix = null; }
  choix ??= connue(/(?:^|;\s*)pays_langue=([a-z]{2})(?:;|$)/.exec(document.cookie || '')?.[1]);
  try { adresse = connue(new URLSearchParams(location.search).get('lang')); } catch { adresse = null; }
  aChoisi = Boolean(choix || adresse);
  // Venu du site avec « ?lang=… » sans avoir encore choisi ici : ce choix est gardé.
  if (adresse && !choix) garderLangue(adresse);
  courante = choisirLangue({ choix, adresse, navigateur: navigator.languages?.length ? navigator.languages : [navigator.language] });
  document.documentElement.lang = courante;
  document.documentElement.dir = INTERFACES[courante].sens;
  return courante;
}
// Le dictionnaire de la langue, lu une fois avant que la page se dessine. Illisible : la page reste en anglais.
let dictionnaire = {}, articles = {};
if (dansLeNavigateur && !LANGUES.includes(langue())) { try { const r = await fetch(`/pays/langues/${langue()}.json`); if (r.ok) { const d = await r.json(); dictionnaire = d.interface ?? {}; articles = d.constitution ?? {}; } } catch { dictionnaire = {}; } }
const ici = traducteur(langue(), dictionnaire);
export const { t, tr, pluriel } = ici;
// Un article de la constitution (son texte anglais), « pour information » : null s'il n'est pas traduit (il a été amendé, par exemple).
export const articleTraduit = (en) => (en && Object.hasOwn(articles, en.texte) ? { titre: articles[en.titre] ?? en.titre, texte: articles[en.texte] } : null);
// La langue du Pays la plus proche de l'interface : le français, sinon l'anglais (pour un nom, un code, un document).
export const langueDuPays = () => (langue() === 'fr' ? 'fr' : 'en');
export const locale = () => INTERFACES[langue()].locale;
// Garder le choix (localStorage et cookie d'un an, pour le portail), puis recharger la page dans la nouvelle langue.
export function garderLangue(l) {
  if (!connue(l)) return false;
  try { localStorage.setItem('pays-langue', l); } catch { /* stockage refusé : le cookie suffit */ }
  document.cookie = `pays_langue=${l}; path=/; max-age=31536000; SameSite=Lax`;
  return true;
}
export function changerLangue(l) {
  if (!garderLangue(l)) return;
  const u = new URL(location.href);
  u.searchParams.delete('lang');
  location.replace(u.toString());
}
// Le sélecteur : chaque langue dans sa langue. Un élément <span> à poser dans la page.
export function selecteurLangue() {
  const s = document.createElement('span'), x = document.createElement('select');
  s.className = 'langues';
  x.setAttribute('aria-label', t('Langue', 'Language'));
  for (const l of LANGUES_INTERFACE) { const o = document.createElement('option'); o.value = l; o.lang = l; o.textContent = INTERFACES[l].nom; o.selected = l === langue(); x.append(o); }
  x.addEventListener('change', () => { if (x.value !== langue()) changerLangue(x.value); });
  s.append(x);
  return s;
}
// D59 : qui n'a jamais choisi choisit d'abord. Les noms des langues suffisent : aucune phrase à comprendre avant. Le choix
// proposé est la langue du navigateur ; un clic suffit. Rend vrai si la question est posée (la page attend la réponse).
export function demanderLangue(endroit) {
  if (!dansLeNavigateur || aChoisi) return false;
  const c = document.createElement('section'), titre = document.createElement('h2'), g = document.createElement('div');
  c.className = 'carte choix-langue';
  titre.textContent = `${t('Votre langue', 'Your language')} · Language`;
  g.className = 'choix';
  for (const l of [langue(), ...LANGUES_INTERFACE.filter((x) => x !== langue())]) {
    const b = document.createElement('button');
    b.type = 'button'; b.lang = l; b.dir = INTERFACES[l].sens; b.textContent = INTERFACES[l].nom; b.className = l === langue() ? '' : 'second';
    b.addEventListener('click', () => changerLangue(l));
    g.append(b);
  }
  c.append(titre, g); endroit.replaceChildren(c); g.firstChild.focus();
  return true;
}
// Une date dans la langue de l'interface.
export const dateLocale = (t0, options = { dateStyle: 'medium', timeStyle: 'short' }) => new Date(t0).toLocaleString(locale(), options);
// La phrase du réseau d'essai et celle du réseau réel, en anglais (les françaises sont dans /socle.js).
export const TEXTE_VALEUR_EN = 'The value of the coin is not guaranteed: it depends on the work citizens exchange with one another. Our calculation, over ten thousand years, is public. Today, neither the country nor its creator sells coins, and no one promises a price.';
export const TEXTE_ESSAI_EN = 'Test network: the coin has no value. It cannot be bought or sold, and no one promises it will ever have any.';

// Les institutions fondatrices (src/pays.js, INSTITUTIONS_INITIALES) : leur nom et leur mission en anglais, pour
// l'affichage. Le nom français reste l'identifiant (celui qu'on donne dans un acte : nommer, revoquer) : en anglais, on
// montre « Mediation (Médiation) ». Une institution créée par un vote est écrite par des citoyens : jamais traduite ; une
// mission changée depuis la fondation non plus (missionInstitution compare au texte d'origine).
// Les travaux publics (D60) : le nom de chaque genre d'ouvrage, [français, anglais].
export const GENRES_TRAVAUX = Object.freeze({ route: ['Une route', 'A road'], eclairage: ['Un éclairage', 'Street lighting'], pont: ['Un pont', 'A bridge'], parc: ['Un parc', 'A park'], foret: ['Une forêt', 'A forest'], place: ['Une place', 'A square'], monument: ['Un monument', 'A monument'] });
// Ce que change un vote (ses données) : le nom de chaque champ, [français, anglais]. Un champ sans nom ici se montre tel quel.
export const CHAMPS_VOTE = Object.freeze({ article: ['article', 'article'], titre: ['titre', 'title'], texte: ['texte', 'text'], titreEn: ['titre anglais', 'English title'], texteEn: ['texte anglais', 'English text'],
  versionArticle: ['version de l’article', 'version of the article'], vers: ['bénéficiaire', 'recipient'], montant: ['montant', 'amount'], motif: ['motif', 'reason'], action: ['action', 'action'], nom: ['nom', 'name'], mission: ['mission', 'mission'],
  institution: ['institution', 'institution'], citoyen: ['citoyen', 'citizen'], version: ['version', 'version'], empreinteCode: ['empreinte du code', 'code fingerprint'], valeur: ['valeur', 'value'], confirme: ['confirmation', 'confirmation'],
  sieges: ['sièges', 'seats'], partielle: ['élection partielle', 'partial election'], quartiers: ['quartiers', 'districts'], cle: ['réglage', 'setting'], executant: ['exécutant', 'contractor'], jalons: ['jalons', 'milestones'],
  parametres: ['réglages', 'settings'], heures: ['heures', 'hours'], validateur: ['témoin', 'witness'], genre: ['genre', 'kind'], taille: ['taille', 'size'], retirer: ['ouvrage à retirer', 'work to remove'], journees: ['journées de travail', 'days of work'], quorum: ['quorum', 'quorum'] });
export const INSTITUTIONS_EN = Object.freeze({
  Assemblée: ['Assembly', 'Réunit tous les citoyens : on y propose et on y vote.', 'Brings all citizens together: proposals are made and voted on there.'],
  'Conseil technique': ['Technical Council', 'Veille sur l’infrastructure et propose son évolution.', 'Watches over the infrastructure and proposes how it evolves.'],
  'Institution économique': ['Economic Institution', 'Suit la monnaie, le registre et le Trésor commun.', 'Follows the currency, the ledger and the common Treasury.'],
  Médiation: ['Mediation', 'Écoute les différends et rend des avis publics.', 'Hears disputes and gives public opinions.'],
  Archives: ['Archives', 'Tient la mémoire du Pays.', 'Keeps the Country’s memory.'],
  Gouverneur: ['Governor', 'Élu par l’Assemblée pour 90 jours. Nomme et révoque l’Administration, l’Accueil, le Trésorier, l’Archiviste et les fonctions fondatrices.', 'Elected by the Assembly for 90 days. Appoints and removes the Administration, the Welcome Office, the Treasurer, the Archivist and the founding functions.'],
  Administration: ['Administration', 'Veille sur la vie commune : signalements, suspensions de sept jours au plus, paroles et offres abusives.', 'Watches over common life: reports, suspensions of seven days at most, abusive words spoken and offers.'],
  Accueil: ['Welcome Office', 'Accueille ceux qui arrivent : parraine sans la limite mensuelle.', 'Welcomes those who arrive: sponsors without the monthly limit.'],
  'Conseil de garde': ['Guardian Council', 'Élu par l’Assemblée pour 90 jours, cinq sièges. Tient les pouvoirs du gardien (ratifier, approuver les chantiers, exclure, révoquer), à la majorité et au moins trois voix de trois installations. Quand le fondateur renonce, il est la seule garde du Pays.', 'Elected by the Assembly for 90 days, five seats. Holds the guardian’s powers (ratifying, approving work projects, excluding, removing), by majority and with at least three votes from three installations. When the founder renounces, it is the Country’s only guard.'],
  Architecte: ['Architect', 'Fonction fondatrice : étudie l’architecture générale et propose son évolution.', 'Founding function: studies the overall architecture and proposes how it evolves.'],
  Ingénieur: ['Engineer', 'Fonction fondatrice : développe les fonctionnalités et corrige les problèmes.', 'Founding function: develops features and fixes problems.'],
  Sécurité: ['Security', 'Fonction fondatrice : surveille les vulnérabilités et propose des protections.', 'Founding function: watches for vulnerabilities and proposes protections.'],
  Économiste: ['Economist', 'Fonction fondatrice : analyse les échanges, les revenus et les dépenses.', 'Founding function: analyses exchanges, income and spending.'],
  Trésorier: ['Treasurer', 'Fonction fondatrice : suit le Trésor et peut en dépenser une petite part chaque semaine, sans vote, pour le bien commun.', 'Founding function: follows the Treasury and may spend a small part of it each week, without a vote, for the common good.'],
  Urbaniste: ['Urban Planner', 'Fonction fondatrice : organise les lieux et les communautés.', 'Founding function: organises places and communities.'],
  Diplomate: ['Diplomat', 'Fonction fondatrice : facilite les relations entre communautés et partenaires.', 'Founding function: eases relations between communities and partners.'],
  Archiviste: ['Archivist', 'Fonction fondatrice : conserve l’histoire et écrit la chronique du Pays.', 'Founding function: preserves the history and writes the Country’s chronicle.'],
});
// Le nom d'une institution dans la langue de l'affichage : « Mediation (Médiation) » ; un nom inconnu, tel quel. rendre : le tr
// d'une autre langue (le nom et la mission anglais passent alors par son dictionnaire).
export const nomInstitution = (nom, l = 'fr', rendre = (x) => x) => {
  const x = l !== 'fr' && Object.hasOwn(INSTITUTIONS_EN, nom) ? rendre(INSTITUTIONS_EN[nom][0]) : null;
  return x ? (x === nom ? x : `${x} (${nom})`) : nom;
};
// Le nom anglais seul (sans le français entre parenthèses), ou null.
export const nomInstitutionEn = (nom) => (Object.hasOwn(INSTITUTIONS_EN, nom) ? INSTITUTIONS_EN[nom][0] : null);
export const missionInstitution = (nom, mission, l = 'fr', rendre = (x) => x) => (l !== 'fr' && Object.hasOwn(INSTITUTIONS_EN, nom) && INSTITUTIONS_EN[nom][1] === mission ? rendre(INSTITUTIONS_EN[nom][2]) : mission);
