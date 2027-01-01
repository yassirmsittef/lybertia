// Ce qu'un texte peut cacher (audit de décembre : CLES-15, REGLES-14).
//
// Certains caractères ne s'affichent pas : une phrase entière peut être glissée dans une offre d'apparence banale (les « étiquettes »
// U+E0020 à U+E007E sont une copie invisible de l'alphabet). L'œil ne voit rien, une IA lit tout. Beaucoup de ces caractères sont pourtant
// utiles : le liant du persan, de l'hindi ou du malayalam, les emoji composés, les trois drapeaux à étiquettes, les variantes d'un idéogramme.
//
// La source seule fait ce contrôle, sur un acte nouveau, avant de l'inscrire. Il ne fait donc pas partie des règles du journal : il dépend de la
// version d'Unicode du programme, et un miroir n'a pas à le refaire. Les règles du journal, elles, refusent partout les caractères de
// commande et de sens d'écriture (src/canonique.js).
// Module du serveur et du kit (src/agent.js) : le navigateur ne le charge pas.

// Les suites permises, remplacées par ce qu'elles montrent. L'ordre compte.
const DRAPEAUX = /\u{1F3F4}(?:\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}|\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}|\u{E0067}\u{E0062}\u{E0077}\u{E006C}\u{E0073})\u{E007F}/gu;   // Angleterre, Écosse, pays de Galles
const EMOJI_COMPOSES = /(?<=\p{Extended_Pictographic}|\p{Emoji_Modifier})\uFE0F?\u200D(?=\p{Extended_Pictographic})/gu;
const PRESENTATION = /(?<=\p{Emoji})[\uFE0E\uFE0F]/gu;                                       // une seule, juste après son emoji (ou un chiffre : 1️⃣)
const VARIANTES = /(?<=\p{Script=Han})[\uFE00-\uFE0D\u{E0100}-\u{E01EF}]|(?<=\p{Sm})\uFE00|(?<=\p{Script=Mongolian})[\u180B-\u180D\u180F]/gu;
// Un liant ne sert que dans une écriture qui lie ses lettres : jamais entre deux lettres latines, grecques ou cyrilliques, ni en chinois, en japonais ou en coréen.
const LIANTS = /(?<=[\p{L}\p{M}])(?<![\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])[\u200C\u200D]/gu;
const CESURE = /(?<=\p{L})\u00AD(?=\p{L})/gu;                                                // la césure conditionnelle, dans un mot (un texte copié d'une page)
const MARQUE_ARABE = /(?<=[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{N}\p{P}\s])\u061C|\u061C(?=[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}])/gu;
const BRAILLE = /(?<=[\u2801-\u28FF])\u2800+(?=[\u2801-\u28FF])/gu;                          // l'espace d'un texte en braille
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\uFFF9-\uFFFB\u2800]/u, TOUS_INVISIBLES = new RegExp(INVISIBLE.source, 'gu');
// Ce que src/canonique.js refuse partout : les commandes (sauf le retour à la ligne), le sens d'écriture, une moitié de caractère.
const COMMANDES = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\p{Cs}]/u;

// Les caractères cachés d'un texte : la place (dans le texte d'origine) de chacun. Les suites permises s'ôtent une à une, et l'on se souvient d'où vient
// chaque caractère qui reste.
function placesCachees(texte) {
  if (!INVISIBLE.test(texte)) return [];   // le cas courant
  const arabe = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u.test(texte);
  let reste = texte, places = Array.from({ length: texte.length }, (_, i) => i);
  for (const permis of [DRAPEAUX, EMOJI_COMPOSES, PRESENTATION, VARIANTES, LIANTS, CESURE, BRAILLE, ...(arabe ? [MARQUE_ARABE] : [])]) {
    let suite = '', fin = 0; const gardees = [], garder = (a, b) => { suite += reste.slice(a, b); for (let i = a; i < b; i += 1) gardees.push(places[i]); };
    for (const m of reste.matchAll(permis)) { garder(fin, m.index + (permis === DRAPEAUX ? 2 : 0)); fin = m.index + m[0].length; }   // d'un drapeau, il reste le drapeau noir
    if (fin) { garder(fin, reste.length); reste = suite; places = gardees; }
  }
  return [...reste.matchAll(TOUS_INVISIBLES)].map((m) => places[m.index]);
}
const code = (texte, i) => texte.codePointAt(i).toString(16);
// Le premier caractère caché d'un texte, écrit « U+E0073 » ; null s'il ne cache rien. La source refuse un texte public qui en a un.
export function caractereCache(texte) {
  const t = String(texte ?? ''), [i] = placesCachees(t);
  return i === undefined ? null : `U+${code(t, i).toUpperCase().padStart(4, '0')}`;
}
// Le même texte, chaque caractère que la source refuserait montré : « \u{e0073} ». Le kit s'en sert pour ce qu'il donne à lire à une IA : la source ne
// voit pas un message chiffré (CLES-15 ; CONTRE-CLES-5 : une seule règle pour les deux). Le retour à la ligne reste, celui de Windows aussi, et la
// tabulation : elle se voit, et un programme envoyé en message devenait illisible.
export function montrerCachesDe(recu) {
  const texte = recu.replace(/\r\n/g, '\n');
  if (!INVISIBLE.test(texte) && !COMMANDES.test(texte)) return texte;
  const caches = new Set(placesCachees(texte));
  let s = '';
  for (let i = 0; i < texte.length;) { const c = String.fromCodePoint(texte.codePointAt(i)); s += caches.has(i) || (c !== '\t' && COMMANDES.test(c)) ? `\\u{${code(texte, i)}}` : c; i += c.length; }
  return s;
}
