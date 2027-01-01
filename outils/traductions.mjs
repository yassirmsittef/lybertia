// Préparer et vérifier une langue de l'interface (D59).
//   node outils/traductions.mjs liste <dossier> [langue]  : ce qui se traduit (ce qui manque à cette langue), numéroté : <dossier>/{interface,site,constitution,messages}.tsv
//   node outils/traductions.mjs verifier <langue> <dossier> : contrôle <dossier>/<langue>/<partie>.json ({ "<numéro>": "traduction" })
//   node outils/traductions.mjs assembler <langue> <dossier> : l'ajoute à src/langues/<langue>.json, si tout est juste
// Une traduction juste garde chaque trou {0}, chaque balise <a0>…</a0>, chaque mot entre ` `, et n'apporte ni HTML ni adresse.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argumentsDe, cleDe, finLitteral, litteraux, textesDuCode } from './textes-interface.mjs';
import { CONSTITUTION_NAISSANCE, CONSTITUTION_PIECE_PASSATION } from '../src/constitution.js';
import { MESSAGES_EN } from '../src/messages.en.js';
import { TEXTES_RESEAU } from '../src/reseau.js';

const RACINE = join(fileURLToPath(new URL('.', import.meta.url)), '..');
export const PARTIES = ['interface', 'site', 'constitution', 'messages'];
// Finitions : la boîte du créateur (src/boite.js) en est aussi. Ses refus écrits pour qui lui écrit (une boîte pleine, trop de messages depuis
// une adresse ou un réseau, un message vide ou trop long) se lisent dans les douze langues.
const SOURCES = ['pays', 'monnaie', 'lignees', 'terre', 'demandes', 'echange', 'ameliorations', 'frein', 'corps', 'silence', 'travaux', 'ensemble', 'guichet/cles-web', 'permis', 'relais', 'boite'];
// Les messages qu'un humain peut lire au guichet, au portail ou dans le Monde : ceux des règles du Pays. Ceux des miroirs, de
// la genèse, des nœuds et des outils en ligne de commande restent en anglais. De la boîte du créateur restent dehors : ce que voient
// le créateur et ses outils (la clé de la boîte, ses déclarations, son relevé), et ce qui ne vient que d'un message chiffré mal formé
// (que la page et le kit écrivent eux-mêmes) ou d'une preuve de travail à refaire (la page et le kit la refont seuls).
const TECHNIQUES = /\b(genesis|mirror|relay|node|checkpoint|witness|validator|log entr|act no|block|root|envelope|fingerprint|schema|rules \{|rules \d|base64|json|nonce|delegation|algorithm|ml-dsa|slh|ed25519|csca|certificate|chip|icao|brake|plan|shape|mailbox key|box key|mailbox is derived|x25519|ml-kem|derivation|know the creator|signatures are missing|signatures do not match|impostor|declaration|the title: one line|the text: from 1|the language: “fr” or|unreadable message|key exchange|in the encrypted message|encrypted message of|encrypted message too short|bytes expected|hybrid exchange|1 to 16 characters|bits|reads his mailbox|signed for another country|expired request|request already seen)s?\b|^Malformed request\.$/i;
// Les textes des Archives et du registre, que le portail et le Monde montrent à tous : ceux-là se traduisent tous.
function archives() {
  const par = new Map(MESSAGES_EN.map(([a, b]) => [a.replace(/\{\d+\}/g, '{}'), b])), l = new Set();
  for (const f of ['pays', 'monnaie', 'terre', 'demandes', 'echange', 'ameliorations', 'frein', 'corps', 'silence', 'travaux', 'retraits', 'familles', 'reseau', 'relais']) {
    const s = readFileSync(join(RACINE, 'src', `${f}.js`), 'utf8'), garder = (x) => { try { const e = par.get(cleDe(s, x).replace(/\{\d+\}/g, '{}')); if (e) l.add(e); } catch { /* un littéral que l'on ne sait pas lire */ } };
    for (const m of s.matchAll(/\barchiver\(/g)) { const [, texte] = argumentsDe(s, m.index + m[0].length - 1); if (texte) for (const x of litteraux(s, texte)) garder(x); }
    for (const m of s.matchAll(/cause: (?=[`'])/g)) { const d = m.index + m[0].length; garder({ debut: d, fin: finLitteral(s, d) }); }
  }
  return l;
}
export function messagesUtiles() {
  const textes = SOURCES.map((f) => readFileSync(join(RACINE, 'src', `${f}.js`), 'utf8').replace(/\$\{/g, '\u0000'));
  const l = new Set();
  for (const [fr, en] of MESSAGES_EN) {
    const m = fr.split(/\{\d+\}/).sort((a, b) => b.length - a.length)[0];
    if (m.trim().length >= 4 && !TECHNIQUES.test(en) && textes.some((t) => t.includes(m))) l.add(en);
  }
  for (const x of archives()) l.add(x);
  // La page « Le réseau du Pays » : ce que dit chaque phase, l'alerte, et la phrase de secours (src/reseau.js).
  { const par = new Map(MESSAGES_EN); for (const x of Object.values(TEXTES_RESEAU)) if (par.has(x)) l.add(par.get(x)); }
  // Regard neuf sur ces restes : les causes des libérations de séquestre d'une annonce ou d'une commande. Le code écrit le motif seul
  // (src/echange.js, fermerAnnonce ; src/pays.js et src/demandes.js, rembourser) ; « annonce {0} : » ou « commande {0} : » s'y ajoute plus
  // loin (src/echange.js, src/monnaie.js, src/pays.js). Son plus long morceau fixe, collé à « : », ne se trouvait donc pas dans le code :
  // ces gabarits n'entraient pas dans la liste, et ces causes restaient en anglais dans les dix autres langues. Le motif se cherche seul.
  for (const [fr, en] of MESSAGES_EN) {
    const m = /^(?:annonce|commande|Commande) \{0\} : (.+)$/.exec(fr), motif = m?.[1].split(/\{\d+\}/).sort((a, b) => b.length - a.length)[0].trim();
    if (motif && motif.length >= 4 && !TECHNIQUES.test(en) && textes.some((t) => t.includes(motif))) l.add(en);
  }
  // La marche et la voix (src/marche.js) : ce qu'un humain peut lire dans le Monde ; le reste (signatures, formats) est technique.
  const parCle = new Map(MESSAGES_EN);
  for (const fr of ['Vos déplacements sont visibles par les personnes présentes dans le Monde. Ils ne sont pas gardés dans le journal.', 'Trop de mouvements depuis votre adresse : attendez une minute.', 'Votre installation est suspendue : elle ne marche plus dans le Monde jusqu’à la fin de la suspension.', 'Vous ne pouvez pas vous approcher de cette personne.', 'Vous êtes déjà venu près de cette personne 10 fois cette heure : laissez-lui de l’espace.',
    'Une parole fait de 1 à {0} caractères.', 'Trop de paroles depuis votre adresse : attendez une minute.', 'Votre installation est suspendue : elle ne parle plus jusqu’à la fin de la suspension.', 'Trop vite : une parole toutes les 2 s au plus.', 'Limite : {0} paroles par heure.']) { const en = parCle.get(fr); if (!en) throw new Error(`Message inconnu : ${fr}`); l.add(en); }
  // Ce que la marche, les gestes et le serveur répondent à une personne au guichet et dans le Monde (dernier contrôle des pages) : trop vite, trop loin, trop de demandes.
  for (const en of ["Too many movements from your network: try again in a second.",
    "Too many gestures from your network: try again in a second.",
    "The Country is receiving too many movements: try again in a second.",
    "Too soon: one movement every 2 s at most.",
    "Limit reached: {0} movements per hour.",
    "Too fast: one gesture at a time.",
    "Too many gestures from your address: wait a minute.",
    "The Country is receiving too many gestures: try again in a second.",
    "Too soon: one teleport every 4 s at most.",
    "Limit: {0} teleports per hour.",
    "One cannot land there: water, a wall, or the end of the territory.",
    "This tower does not exist.",
    "No free spot at the arrival.",
    "Limit: {0} gestures per hour.",
    "This tower is too far: come closer to its door.",
    "This seat is too far: come closer.",
    "This seat is taken.",
    "This object is too far: come closer.",
    "The Country is waking up after a stop: try again in a minute.",
    "Too much computation requested from your address: wait a minute.",
    "Too many requests from your address: wait a minute.",
    "Too many registrations from your address or network this hour: try again in an hour.",
    "The Country is receiving too many registrations right now: try again in an hour."]) { if (!MESSAGES_EN.some((x) => x[1] === en)) throw new Error(`Ce message n’est plus dans la table : ${en}`); l.add(en); }
  // D118 : ce que la page de la vente répond à un acheteur. Ce que lit le vendeur (les réglages, son outil) reste en français et en anglais.
  for (const fr of ['La vente n’est pas ouverte.', 'Il ne reste pas autant de pièces dans cette vente.', 'Au plus {0} pièces par compte sur 30 jours.', 'Entre {0} et {1} pièces, un nombre entier.', 'La vente n’est pas ouverte aux résidents de ce pays.',
    'La vente est réservée aux personnes de 18 ans et plus.', 'Lisez et acceptez les conditions de vente. Si elles viennent de changer, relisez-les.', 'Confirmez que vous avez compris les risques.', 'Aucun citoyen n’a cette adresse dans ce Pays : copiez-la depuis votre portefeuille.',
    'Le vendeur n’a pas assez de pièces libérées pour cette commande.', 'Trop de commandes attendent leur paiement : réessayez dans quelques jours.', 'Aucune commande avec ce numéro et ce code de suivi.', 'Une commande payée ne s’annule plus ici : écrivez au vendeur.',
    'Cette commande est déjà terminée.', 'Le faux argent n’existe que sur un réseau d’essai.', 'Trop de demandes depuis votre adresse : réessayez plus tard.']) { const en = parCle.get(fr); if (!en) throw new Error(`Ce message n’est plus dans la table : ${fr}`); l.add(en); }
  // Des textes écrits pour un humain, qui parlent des miroirs (« hors du journal et des miroirs ») : le filtre des textes techniques les écartait
  // (regard neuf sur l'ensemble). Le guichet et le kit les montrent sous un champ privé : ils se traduisent.
  for (const fr of ['La description d’une demande est publique et reste au journal : n’y écrivez ni coordonnées bancaires, ni nom réel, ni numéro d’identité. Le message d’une proposition est privé : hors du journal et des miroirs, mais pas chiffré : l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire.',
    'Hors du journal et des miroirs, lu par les parties (et la Médiation en litige). Pas chiffré : l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire.',
    'Hors du journal et des miroirs, lu par les parties (et, en litige, par la Médiation, puis par la garde si le litige lui passe). Pas chiffré : l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire.',
    // Finitions : l'avertissement des coordonnées de paiement (TEXTES_ECHANGE.coordonnees), montré au guichet et par le kit.
    'N’écrivez jamais vos coordonnées bancaires, votre nom réel ni un numéro d’identité dans ce qui est public (annonces, demandes, paroles, profils, mémos) : tout y reste pour toujours. Les coordonnées de paiement se donnent en message privé d’échange, ou mieux, hors de Lybertia, par un canal chiffré. Un message privé d’échange est hors du journal et des miroirs, mais pas chiffré : l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire.']) { const en = parCle.get(fr); if (!en) throw new Error(`Message inconnu : ${fr}`); l.add(en); }
  for (const x of ['coin', 'coins', 'credit', 'credits', 'approves', 'refuses', 'accepts', 'has finished', 'The guardian', 'The Guardian Council']) l.add(x);
  return [...l];
}
export const textesConstitution = () => [...new Set([...CONSTITUTION_PIECE_PASSATION, ...CONSTITUTION_NAISSANCE].flatMap((a) => [a.en.titre, a.en.texte]))];
export async function tout() {
  const { phrasesDuSite } = await import('./textes-site.mjs');
  return { interface: [...textesDuCode()].map(([k, x]) => [k, x.trous.map((e, i) => `{${i}} = ${e.replace(/\s+/g, ' ').slice(0, 90)}`).join(' ; ')]),
    site: [...(await phrasesDuSite())].map(([k, p]) => [k, [...p][0]]), constitution: textesConstitution().map((k) => [k, '']), messages: messagesUtiles().map((k) => [k, '']) };
}
// Ce qui ne va pas dans une traduction, ou null.
// La marque du pluriel anglais (« day{1} », qui vaut « s » ou rien) : elle peut manquer dans une traduction ; l'assemblage l'ôte,
// sauf en espagnol et en portugais, où elle forme aussi le pluriel. Reprise finale : « exchange » n'en est plus : dans le seul
// gabarit qui l'avait (« … per exchange{2}. »), le trou porte une phrase, la raison d'un plafond plus bas, et non un pluriel ;
// l'assemblage l'ôtait dans huit langues.
const SUFFIXES = /\b(day|hour|installation|offer|member|arrival|departure|substitute)(\{\d+\})/g;
export const suffixes = (source) => [...source.matchAll(SUFFIXES)].map((m) => m[2]);
const sansSuffixes = (source, v) => suffixes(source).reduce((t, x) => t.replace(x, ''), v);
const marques = (t) => (t.match(/\{\d+\}|<\/?[a-z]+\d+>/g) ?? []).sort().join(' ');
export function faute(partie, source, v, langue = '') {
  if (partie === 'interface' && /^[^|]+\|[^|]+$/.test(source)) {
    if (typeof v === 'string') return v.trim() ? null : 'vide';
    if (!v || typeof v !== 'object' || typeof v.other !== 'string') return 'un pluriel : une chaîne, ou { one, few, many, other } avec « other »';
    return Object.entries(v).every(([k, x]) => ['zero', 'one', 'two', 'few', 'many', 'other'].includes(k) && typeof x === 'string' && x.trim()) ? null : 'formes du pluriel inconnues';
  }
  if (typeof v !== 'string' || !v.trim()) return 'vide';
  if (marques(v) !== marques(source) && marques(sansSuffixes(source, v)) !== marques(sansSuffixes(source, source))) return `les marques diffèrent : « ${marques(source)} » attendu, « ${marques(v)} » reçu`;
  // Les balises s'ouvrent et se ferment dans l'ordre.
  const pile = [];
  for (const [, f, n] of v.matchAll(/<(\/?)([a-z]+\d+)>/g)) { if (f) { if (pile.pop() !== n) return 'les balises se croisent'; } else if (v.includes(`</${n}>`)) pile.push(n); }
  if (pile.length) return 'une balise reste ouverte';
  if (/<(?!\/?[a-z]+\d+>)\/?[a-z!]/i.test(v) && !/<(?!\/?[a-z]+\d+>)\/?[a-z!]/i.test(source)) return 'du HTML';
  const adresses = (t) => (t.match(/https?:\/\/[^\s)»”"]+|\/(?:pays|en|api)\/[\w./?=-]+|pays_[a-z_]+|essai1|pays1|I renounce/g) ?? []).map((x) => x.replace(/[.,]+$/, '')).sort().join(' ');
  if (adresses(v) !== adresses(source)) return `les adresses ou les noms d'outils diffèrent : « ${adresses(source)} » attendu`;
  if (source.length > 25 && v === source && langue) return 'resté en anglais';
  if (/^\s/.test(source) !== /^\s/.test(v) || /\s$/.test(source) !== /\s$/.test(v)) return 'les espaces du bord';
  return null;
}
const fichierDe = (langue) => join(RACINE, 'src/langues', `${langue}.json`);
const lireDico = (langue) => (existsSync(fichierDe(langue)) ? JSON.parse(readFileSync(fichierDe(langue), 'utf8')) : {});
const lireListe = (dossier, partie) => (existsSync(join(dossier, `${partie}.tsv`)) ? readFileSync(join(dossier, `${partie}.tsv`), 'utf8').trimEnd().split('\n').filter(Boolean).map((l) => { const [n, k] = l.split('\t'); return [n, JSON.parse(k)]; }) : []);
function controler(langue, dossier) {
  const r = {}, fautes = [];
  for (const partie of PARTIES) {
    const f = join(dossier, langue, `${partie}.json`), d = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
    r[partie] = {};
    for (const [n, k] of lireListe(dossier, partie)) { const x = Object.hasOwn(d, n) ? faute(partie, k, d[n], langue) : 'manque'; if (x) fautes.push(`${partie} ${n} : ${x}`); else r[partie][k] = partie === 'messages' && !['es', 'pt'].includes(langue) ? sansSuffixes(k, d[n]) : d[n]; }
  }
  return { r, fautes };
}
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const [, , geste, a, b] = process.argv;
  if (geste === 'liste') {
    // Ce qui manque à une langue (b), ou tout.
    const dico = b ? lireDico(b) : {};
    mkdirSync(a, { recursive: true });
    for (const [partie, tout_] of Object.entries(await tout())) { const l = tout_.filter(([k]) => !Object.hasOwn(dico[partie] ?? {}, k)); writeFileSync(join(a, `${partie}.tsv`), `${l.map(([k, note], i) => `${i + 1}\t${JSON.stringify(k)}${note ? `\t${note}` : ''}`).join('\n')}\n`); console.log(partie, l.length, l.reduce((s, [k]) => s + k.length, 0)); }
  } else if (geste === 'verifier' || geste === 'assembler') {
    const { r, fautes } = controler(a, b);
    for (const x of fautes.slice(0, 60)) console.log(x);
    console.log(fautes.length ? `${fautes.length} à corriger.` : 'Tout est juste.');
    if (fautes.length) process.exitCode = 1;
    else if (geste === 'assembler') {
      // Ajouté au dictionnaire ; un texte qui n'existe plus dans le code en sort, et chaque partie garde l'ordre du code.
      const avant = lireDico(a), textes = await tout(), d = {};
      for (const partie of PARTIES) { const x = { ...avant[partie], ...r[partie] }; d[partie] = Object.fromEntries(textes[partie].filter(([k]) => Object.hasOwn(x, k)).map(([k]) => [k, x[k]])); }
      mkdirSync(join(RACINE, 'src/langues'), { recursive: true }); writeFileSync(fichierDe(a), `${JSON.stringify(d, null, 1)}\n`);
    }
  } else { console.error('liste <dossier> [langue] | verifier <langue> <dossier> | assembler <langue> <dossier>'); process.exitCode = 1; }
}
