// Lire la ligne de commande des outils. Huitième audit (LENTEURS-9) : une valeur oubliée prenait le mot suivant, sans erreur : « --nom
// --personnelle … » fondait un pays nommé « --personnelle », et ce nom est écrit dans l'acte n° 1. Ici, une valeur absente, une option inconnue
// ou donnée deux fois, un mot en trop (un nom à espaces, sans guillemets) arrêtent tout, avant de rien écrire.

const erreur = (fr, en) => Object.assign(new Error(fr), { statut: 400, en });
// La clé publique du créateur (« identifiant:empreinte ») s'écrit en base64url : une sur quatre mille environ commence par « -- ».
const CLE = /^[A-Za-z0-9_-]{43}:[A-Za-z0-9_-]{86}$/;
const manque = (x) => x === undefined || (x.startsWith('--') && !CLE.test(x));

// La valeur d'une option, ou undefined si l'option n'est pas donnée.
export function valeurDe(args, option) {
  const i = args.indexOf(option);
  if (i < 0) return undefined;
  if (manque(args[i + 1])) throw erreur(`${option} attend une valeur, et il n’y en a pas. Rien n’a été fait.`, `${option} needs a value, and there is none. Nothing was done.`);
  return args[i + 1];
}

// valeurs : les options suivies d'une valeur ; vides : celles dont la valeur peut être "" ; drapeaux : les options seules. Rend val(option) et
// a(option). Un drapeau ne porte jamais de valeur.
export function lireArguments(args, { valeurs = [], vides = [], drapeaux = [] } = {}) {
  const vus = new Set();
  for (let i = 0; i < args.length; i += 1) {
    const x = args[i], connue = valeurs.includes(x);
    if (!connue && !drapeaux.includes(x)) throw erreur(x.startsWith('--') ? `Option inconnue : ${x}. Rien n’a été fait.` : `Un mot en trop : « ${x} ». Un texte à espaces se met entre guillemets. Rien n’a été fait.`, x.startsWith('--') ? `Unknown option: ${x}. Nothing was done.` : `One word too many: “${x}”. A text with spaces goes in quotes. Nothing was done.`);
    if (vus.has(x)) throw erreur(`${x} est donné deux fois. Rien n’a été fait.`, `${x} is given twice. Nothing was done.`);
    vus.add(x);
    if (!connue) continue;
    if (!valeurDe(args, x) && !vides.includes(x)) throw erreur(`${x} attend une valeur, et elle est vide. Rien n’a été fait.`, `${x} needs a value, and it is empty. Nothing was done.`);
    i += 1;
  }
  return { val: (o) => valeurDe(args, o), a: (o) => vus.has(o) };
}
