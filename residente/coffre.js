// Le coffre et la mémoire d'une Résidente (RESIDENTES.md, § 2.1, § 2.4 et § 3).
//
// La naissance de la clé : la graine maîtresse est tirée ICI, dans le programme de vie (node:crypto, par le kit :
// nouvelleIdentite), jamais reçue de dehors. Avec elle naît une clé de mémoire (32 octets), distincte de la clé de
// signature. Les deux vont dans le coffre, chiffré au repos (AES-256-GCM), et nulle part ailleurs sur le disque.
//
// Deux façons de fermer le coffre :
//   · « machine » (par défaut) : une clé de la machine hôte, 32 octets tirés au premier lancement, rangée dans un fichier
//     lisible par le seul compte qui fait tourner la vie, HORS du dossier de la Résidente. Elle se réveille seule, sans
//     qu'un humain tape quoi que ce soit (principe 1 : personne derrière ses décisions). Une copie de son dossier (une
//     sauvegarde, les copies chez des gardiens) est illisible sans cette clé.
//   · « motdepasse » : la clé vient d'un mot de passe (scrypt, N = 2^17), donné une fois au lancement du programme. Le
//     disque entier copié reste illisible ; mais un humain doit le donner à chaque redémarrage de la machine.
// Honnêteté (§ 3.1) : ni l'un ni l'autre ne protège contre l'administrateur de la machine pendant qu'elle vit. Le
// chiffrement protège ce qui dort sur le disque, pas ce qui est en mémoire vive.
//
// La mémoire : des morceaux chiffrés par la clé de mémoire et ENCHAÎNÉS (chaque morceau porte l'empreinte du précédent,
// et l'ordre est scellé dans le chiffrement) : un morceau retouché, retiré (même le dernier) ou déplacé par l'hôte se voit. Ses pensées (ce
// que le moteur lit et écrit pendant un réveil) ne sont jamais écrites (R9 : privées) ; seules ses notes le sont.
// Aucune dépendance : node:crypto et le kit de src/ (importé, jamais modifié).
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync } from 'node:crypto';
import { chmodSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, truncateSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, relative, resolve, isAbsolute } from 'node:path';
import { nouvelleIdentite, phraseV2 } from '../src/signature-pq.js';
import { identiteAGarder, lireIdentite } from '../src/signataire.js';

export const VERSION_COFFRE = 1;
export const MODES_COFFRE = Object.freeze(['machine', 'motdepasse']);
const AAD_COFFRE = 'lybertia:residente:coffre:v1';
const AAD_MEMOIRE = 'lybertia:residente:memoire:v1';
// scrypt : 2^17 × 8 × 128 octets = 128 Mo de mémoire par essai de mot de passe.
export const SCRYPT = Object.freeze({ N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });

const b64 = (b) => Buffer.from(b).toString('base64url');
const deb64 = (s) => Buffer.from(String(s), 'base64url');
const ecrirePrive = (fichier, texte) => {
  mkdirSync(dirname(fichier), { recursive: true, mode: 0o700 });
  writeFileSync(fichier, texte, { mode: 0o600 });
  chmodSync(fichier, 0o600);
};
export const empreinte = (texte) => createHash('sha256').update(texte).digest('base64url');

function chiffrer(cle, clair, aad) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', cle, iv);
  c.setAAD(Buffer.from(aad));
  const chiffre = Buffer.concat([c.update(clair), c.final()]);
  return { iv: b64(iv), chiffre: b64(chiffre), tag: b64(c.getAuthTag()) };
}
function dechiffrer(cle, { iv, chiffre, tag }, aad) {
  const d = createDecipheriv('aes-256-gcm', cle, deb64(iv), { authTagLength: 16 });   // une étiquette raccourcie se devine
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(deb64(tag));
  return Buffer.concat([d.update(deb64(chiffre)), d.final()]);
}

// ——— La clé de la machine hôte ———
// Le fichier doit être HORS du dossier de la Résidente : sinon une copie du dossier emporterait la clé avec le coffre.
export function cleDeMachine(fichier, { dossierResidente = null } = {}) {
  const f = resolve(String(fichier ?? ''));
  if (!fichier) throw new Error('Il faut le chemin de la clé de la machine hôte (coffre.cleHote).');
  if (dossierResidente) {
    const r = relative(resolve(dossierResidente), f);
    if (!r.startsWith('..') && !isAbsolute(r)) throw new Error('La clé de la machine hôte ne se range pas dans le dossier de la Résidente : une copie de son dossier emporterait la clé avec le coffre.');
  }
  if (!existsSync(f)) ecrirePrive(f, `${b64(randomBytes(32))}\n`);
  const cle = deb64(readFileSync(f, 'utf8').trim());
  if (cle.length !== 32) throw new Error('La clé de la machine hôte est illisible (32 octets attendus).');
  return cle;
}

// La clé qui ferme le coffre : celle de la machine, ou celle tirée d'un mot de passe (avec son sel).
function cleDuCoffre(mode, { cleHote, motDePasse, sel, scrypt = SCRYPT }) {
  if (mode === 'machine') {
    if (!Buffer.isBuffer(cleHote) || cleHote.length !== 32) throw new Error('Le coffre « machine » demande la clé de la machine hôte.');
    return cleHote;
  }
  if (mode === 'motdepasse') {
    if (typeof motDePasse !== 'string' || motDePasse.length < 12) throw new Error('Le coffre « motdepasse » demande un mot de passe de 12 caractères au moins (RESIDENTE_MOT_DE_PASSE).');
    return scryptSync(motDePasse.normalize('NFC'), deb64(sel), 32, { N: scrypt.N, r: scrypt.r, p: scrypt.p, maxmem: scrypt.maxmem });
  }
  throw new Error(`Mode de coffre inconnu : ${mode} (${MODES_COFFRE.join(' ou ')}).`);
}

// ——— La naissance de la clé ———
// Rend { secret, coffre } : le secret (l'identité et la clé de mémoire) ne quitte jamais le programme ; le coffre est ce
// qui va sur le disque (le secret chiffré, et les seules valeurs publiques en clair).
export function naissanceDesCles({ mode = 'machine', cleHote = null, motDePasse = null, scrypt = SCRYPT } = {}) {
  const identite = nouvelleIdentite(0);
  const secret = { identite: identiteAGarder(identite), cleMemoire: b64(randomBytes(32)) };
  return { secret, coffre: fermerCoffre(secret, { mode, cleHote, motDePasse, scrypt }) };
}

export function fermerCoffre(secret, { mode = 'machine', cleHote = null, motDePasse = null, scrypt = SCRYPT } = {}) {
  const sel = mode === 'motdepasse' ? b64(randomBytes(16)) : null;
  const cle = cleDuCoffre(mode, { cleHote, motDePasse, sel, scrypt });
  const publique = secret.identite.publique;
  return {
    version: VERSION_COFFRE, mode, publique, cle: secret.identite.cle,
    ...(sel ? { kdf: { nom: 'scrypt', sel, N: scrypt.N, r: scrypt.r, p: scrypt.p } } : {}),
    ...chiffrer(cle, Buffer.from(JSON.stringify(secret)), `${AAD_COFFRE}:${mode}:${publique}`),
  };
}

export function ouvrirCoffre(coffre, { cleHote = null, motDePasse = null } = {}) {
  if (coffre?.version !== VERSION_COFFRE) throw new Error('Coffre illisible : version inconnue.');
  const scrypt = coffre.kdf ? { ...SCRYPT, N: coffre.kdf.N, r: coffre.kdf.r, p: coffre.kdf.p } : SCRYPT;
  const cle = cleDuCoffre(coffre.mode, { cleHote, motDePasse, sel: coffre.kdf?.sel, scrypt });
  let secret;
  try { secret = JSON.parse(dechiffrer(cle, coffre, `${AAD_COFFRE}:${coffre.mode}:${coffre.publique}`).toString('utf8')); }
  catch { throw new Error(coffre.mode === 'motdepasse' ? 'Le coffre ne s’ouvre pas : mauvais mot de passe.' : 'Le coffre ne s’ouvre pas : ce n’est pas la clé de cette machine hôte.'); }
  const identite = lireIdentite(secret.identite);
  if (identite.publique !== coffre.publique) throw new Error('Coffre incohérent : sa clé publique ne vient pas de sa graine.');
  return { identite, cleMemoire: deb64(secret.cleMemoire), secret };
}

export const ecrireCoffre = (fichier, coffre) => {
  if (existsSync(fichier)) throw new Error('Une Résidente vit déjà dans ce dossier : on ne fait jamais naître une identité par-dessus une autre.');
  ecrirePrive(fichier, `${JSON.stringify(coffre, null, 2)}\n`);
};
export const lireCoffre = (fichier) => JSON.parse(readFileSync(fichier, 'utf8'));

// Les formes sous lesquelles un secret pourrait fuir : la graine (base64url et hexadécimal), sa phrase de secours (18
// mots), la clé de mémoire, et le mot de passe du coffre. Le programme les cherche dans tout ce qu'il donne au moteur et
// dans tout ce qu'il écrit en clair : s'il en trouvait une, il s'arrêterait.
export function formesSecretes({ identite, cleMemoire }, motDePasse = null) {
  const g = deb64(identite.graine);
  const formes = [identite.graine, g.toString('hex'), g.toString('base64'), phraseV2(identite.graine, identite.reglage ?? 0), b64(cleMemoire), Buffer.from(cleMemoire).toString('hex')];
  if (motDePasse) formes.push(motDePasse);
  return formes.filter((x) => typeof x === 'string' && x.length >= 12);
}
export const contientSecret = (texte, formes) => { const t = String(texte ?? ''); return formes.some((f) => t.includes(f)); };

// ——— La mémoire chiffrée, en morceaux enchaînés ———
// Un morceau : { n, precedent, iv, chiffre, tag } ; precedent est l'empreinte de la ligne d'avant (« origine » pour la
// première) ; l'AAD scelle n et precedent. Son contenu : { le, genre, texte }. Genres : journal, carnet, soi, resume.
export const GENRES_MEMOIRE = Object.freeze(['journal', 'carnet', 'soi', 'resume']);
// Audit de décembre (CLES-21) : couper la fin (ou tout) ne rompait pas la chaîne, et elle se réveillait telle qu'elle était avant. repere, { lire, ecrire } :
// ce que vie.js garde à part, dans etat.json (le nombre de morceaux et l'empreinte du dernier), scellé par la clé de mémoire : il ne se refait pas sans elle.
// Limite, dite dans le README : qui remet TOUT le dossier dans un état ancien, repère compris, ne se voit pas d'ici.
export function creerMemoire(fichier, cleMemoire, { repere = null } = {}) {
  const cle = Buffer.from(cleMemoire);
  const texteBrut = () => (existsSync(fichier) ? readFileSync(fichier, 'utf8') : '');
  // Audit de décembre (contre-audit des clés) : une panne de courant peut couper la dernière ligne au milieu. Le repère ne l'a pas encore comptée : elle n'a
  // jamais été une note. On ne la lit pas, et la prochaine note prend sa place (coupee). Comptée par le repère, elle reste une mémoire abîmée.
  function lignes() {
    const t = texteBrut(), l = t.split('\n').filter(Boolean), n = repere?.lire()?.n;
    return t && !t.endsWith('\n') && Number.isSafeInteger(n) && l.length > n ? l.slice(0, -1) : l;
  }
  const coupee = () => { const t = texteBrut(); return Boolean(t) && !t.endsWith('\n') && t.split('\n').filter(Boolean).length > lignes().length ? Buffer.byteLength(t.slice(0, t.lastIndexOf('\n') + 1)) : null; };
  const sceau = (n, dernier) => createHmac('sha256', cle).update(`${AAD_MEMOIRE}:repere:${n}:${dernier}`).digest('base64url');
  const noter = (l) => { const n = l.length, dernier = n ? empreinte(l[n - 1]) : 'origine'; repere.ecrire({ n, dernier, sceau: sceau(n, dernier) }); };
  // Plus de morceaux que le repère : le programme s'est arrêté entre les deux écritures (ils ne se fabriquent pas sans la clé).
  function controler(l) {
    const r = repere?.lire();
    if (!r) return l;   // une Résidente d'avant ce repère : vie.js le pose à son prochain réveil, et l'écrit dans son journal de vie
    if (!Number.isSafeInteger(r.n) || r.sceau !== sceau(r.n, r.dernier)) throw new Error('Mémoire retouchée : son repère (etat.json) n’est pas celui qu’elle a scellé.');
    if (l.length < r.n) throw new Error(`Mémoire coupée : il reste ${l.length} morceau(x) sur ${r.n}, la fin a été retirée.`);
    if (r.n && empreinte(l[r.n - 1]) !== r.dernier) throw new Error(`Mémoire retouchée : le morceau n° ${r.n} n’est pas celui qu’elle avait écrit.`);
    return l;
  }
  // Lit et vérifie toute la chaîne. Une ligne retouchée, retirée (la fin aussi) ou déplacée lève une erreur.
  function lire() {
    const sortie = [];
    let precedent = 'origine';
    controler(lignes()).forEach((ligne, i) => {
      let m;
      try { m = JSON.parse(ligne); } catch { throw new Error(`Mémoire retouchée : le morceau n° ${i + 1} est illisible.`); }
      if (m.n !== i + 1 || m.precedent !== precedent) throw new Error(`Mémoire retouchée : la chaîne est rompue au morceau n° ${i + 1}.`);
      let contenu;
      try { contenu = JSON.parse(dechiffrer(cle, m, `${AAD_MEMOIRE}:${m.n}:${m.precedent}`).toString('utf8')); }
      catch { throw new Error(`Mémoire retouchée : le morceau n° ${i + 1} ne se déchiffre pas.`); }
      sortie.push({ n: m.n, ...contenu });
      precedent = empreinte(ligne);
    });
    return sortie;
  }
  function ajouter({ genre, texte, le = Date.now() }) {
    if (!GENRES_MEMOIRE.includes(genre)) throw new Error(`genre : ${GENRES_MEMOIRE.join(', ')}.`);
    const t = String(texte ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
    if (!t) throw new Error('Une note vide ne s’écrit pas.');
    const l = controler(lignes()), n = l.length + 1, precedent = l.length ? empreinte(l[l.length - 1]) : 'origine';
    const ligne = JSON.stringify({ n, precedent, ...chiffrer(cle, Buffer.from(JSON.stringify({ le, genre, texte: t })), `${AAD_MEMOIRE}:${n}:${precedent}`) });
    mkdirSync(dirname(fichier), { recursive: true, mode: 0o700 });
    const debut = coupee(); if (debut !== null) truncateSync(fichier, debut);
    // La note atteint le disque avant son repère : l'inverse, sur une panne de courant, lui ferait croire que sa mémoire a été coupée.
    const f = openSync(fichier, 'a', 0o600); try { writeSync(f, `${ligne}\n`); fsyncSync(f); } finally { closeSync(f); }
    if (repere) noter([...l, ligne]);
    return { n, genre };
  }
  // Chercher par mots (sans accents ni majuscules), les plus récents d'abord. Plus tard : par le sens.
  const plier = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function chercher(mots, limite = 8) {
    const m = plier(mots).split(/\s+/).filter((x) => x.length > 1);
    return lire().filter((x) => x.genre !== 'resume' && (!m.length || m.some((y) => plier(x.texte).includes(y)))).slice(-limite).reverse();
  }
  const dernier = (genre) => lire().filter((x) => x.genre === genre).at(-1) ?? null;
  // Pose le premier repère d'une Résidente qui n'en a pas ; rend vrai s'il manquait alors qu'elle a déjà une mémoire.
  const poserRepere = () => { if (!repere || repere.lire()) return false; const l = lignes(); lire(); noter(l); return l.length > 0; };
  return { lire, ajouter, chercher, dernier, poserRepere, fichier };
}
