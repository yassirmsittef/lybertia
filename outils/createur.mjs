// Les outils du créateur pour sa boîte (src/boite.js). À lancer sur SA machine, avec SA clé personnelle (le fichier fait par
// « node src/client.js cles », ou sa phrase de secours, demandée au clavier, jamais en argument). La clé ne part jamais :
// seules des signatures et des demandes signées vont au Pays ; les messages sont déchiffrés ici.
//
//   node outils/createur.mjs empreinte  --cles <fichier>
//        la clé à publier : « identifiant:empreinte » (pour LYBERTIA_CLE_CREATEUR et pour ses réseaux)
//   node outils/createur.mjs cle-boite  --cles <fichier> [--rang n] [--envoyer <adresse du Pays>]
//        ouvre la boîte : la clé de chiffrement, tirée de la graine, publiée signée. --rang n (à partir de 2) : la clé suivante,
//        si la clé de la boîte SEULE a fui. Chaque rang se calcule avec la phrase : si c'est la phrase qui a fui, un rang de
//        plus ne protège de rien ; le dire publiquement, et ne plus rien recevoir par cette boîte
//   node outils/createur.mjs declarer   --cles <fichier> --numero <n> --titre "…" (--texte "…" | --fichier <texte.txt>)
//                                       [--langue fr|en] [--envoyer <adresse du Pays>]
//        une déclaration publique signée (le JSON s'affiche ; --envoyer la publie sur la page du créateur)
//   node outils/createur.mjs declarer-verificateur --cles <fichier> --numero <n> [--langue fr|en] [--envoyer <adresse>]
//        audit 3 (P3) : la déclaration qui publie, à côté de la clé, l'empreinte SHA-512 du vérificateur
//        (outils/verifier-version.mjs, servi comme verifier-lybertia.mjs) : à recopier aussi sur ses réseaux
//   node outils/createur.mjs verifier   <declaration.json> --createur <identifiant>:<empreinte>
//        vérifier une déclaration sans croire personne : authentique, imposteur, modifiée ou illisible
//   node outils/createur.mjs boite      --cles <fichier> (--pays <adresse> | --dossier <copie de boite.db>) [--effacer]
//                                       [--effacer-illisibles]
//        relire sa boîte : par une demande signée au Pays (liée à son domaine et à son réseau), ou dans une COPIE de
//        boite.db sur SA machine (jamais sur la machine du Pays : ses clés n'y vont jamais ; une copie se lit, et se jette :
//        effacer ne se fait qu'avec --pays) ; --effacer efface ensuite,
//        après les avoir affichés, les seuls messages lus et affichés. Un message illisible (abîmé, ou chiffré pour une
//        autre clé) reste dans la boîte, sauf avec --effacer-illisibles : il est alors effacé après avoir été affiché comme
//        illisible, et il est perdu.
//        Septième audit (point 4) : pleine, la boîte refuse tout nouveau message ; l'outil prévient dès 80 % du stock. Le
//        serveur ne voit que du chiffré : un inondeur peut la remplir de messages abîmés, qui ne se lisent jamais. L'alerte
//        les compte alors, et nomme --effacer-illisibles.
// Audit de décembre (W1, W2, CLES-5) : un message est écrit par n'importe qui. S'il est mal formé, il est « illisible » (jamais un
// plantage) ; sinon il se lit tel quel, quels que soient ses caractères ; et tout ce qui s'affiche passe par pourTerminal (un
// caractère de commande, invisible ou de sens d'écriture se montre, \u{1b}, et n'atteint jamais le Terminal).
// Sans --cles, la phrase de secours (18 mots) est demandée au clavier.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { REGLES_BOITE, declarer, dechiffrer, demandeBoite, jsonPourTerminal, lireCleCreateur, pourTerminal, publierCleBoite, verifierDeclaration } from '../src/boite.js';
import { lirePhrase } from '../src/signature-pq.js';
import { sha512, texteVerificateur } from '../src/version.js';
import { lireIdentite } from '../src/signataire.js';
import { effacerSaisie } from '../src/client.js';
import { lireFichier } from './verifier-version.mjs';
import { lireArguments, valeurDe } from './arguments.mjs';
import { langueCli, textes, traduire } from '../src/messages.js';

// D29 : la ligne de commande parle la langue du système (PAYS_LANGUE, sinon LC_ALL, LC_MESSAGES, LANG ; rien de dit : le
// français). Les erreurs restent en français dans le module (leur texte ne dépend pas de la machine) ; elles portent leur
// anglais dans « en », que la ligne de commande affiche.
const L = langueCli(), T = textes(L);
const erreur = (m, en) => Object.assign(new Error(m), { statut: 400, en });
// Le texte d'une erreur, dans la langue de l'outil : son anglais à elle, ou celui de la table du Pays (src/messages.js).
export const texteErreur = (e, langue = L) => (langue === 'en' && e?.en) || traduire(String(e?.message ?? e), langue);
// Huitième audit (LENTEURS-1) : une erreur recopie parfois ce qui a été reçu (le début d'un fichier, la réponse d'un serveur), et un JSON garde
// tels quels les caractères invisibles et de sens d'écriture. À l'écran, tous se voient ; dans un JSON, en \uXXXX : il se relit à l'identique.
const direErreur = (e) => console.error(pourTerminal(texteErreur(e)));
const direJson = (o) => console.log(jsonPourTerminal(o));
async function demanderPhrase() {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const demande = T('Phrase de secours (18 mots) : ', 'Recovery phrase (18 words): ');
  try { const lu = await new Promise((ok) => rl.question(demande, ok)); if (process.stdout.isTTY) process.stdout.write(effacerSaisie(demande.length + lu.length)); return lu; } finally { rl.close(); }
}
export async function identiteDu({ cles, phrase } = {}) {
  if (cles) {
    if (!existsSync(cles)) throw erreur(`${cles} : fichier introuvable.`, `${cles}: file not found.`);
    const id = lireIdentite(JSON.parse(readFileSync(cles, 'utf8')));
    if (!id.graine) throw erreur('Il faut une identité v2 (18 mots) : la boîte se tire de sa graine.', 'A v2 identity (18 words) is needed: the box is derived from its seed.');
    return id;
  }
  const id = lirePhrase(phrase ?? await demanderPhrase());
  if (!id.graine) throw erreur('Il faut une phrase de 18 mots (identité v2) : la boîte se tire de sa graine.', 'An 18-word phrase (v2 identity) is needed: the box is derived from its seed.');
  return id;
}
const envoyer = async (pays, chemin, corps) => {
  const r = await fetch(`${String(pays).replace(/\/+$/, '')}${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), signal: AbortSignal.timeout(30_000) });
  const lu = await r.json().then((d) => ({ d }), () => ({ d: { erreur: `Réponse illisible (${r.status}).` }, en: `Unreadable answer (${r.status}).` }));
  const d = lu.d;
  if (!r.ok) throw Object.assign(new Error(d.erreur || `Le Pays a répondu ${r.status}.`), { statut: r.status, en: lu.en ?? (d.erreur ? undefined : `The Country answered ${r.status}.`) });
  return d;
};

// Audit de décembre (W9) : la demande signée nomme le domaine du Pays (celui de --pays) et son réseau (lu à /api/sante) :
// un faux Pays qui la reçoit ne peut pas la rejouer au vrai.
async function cible(pays) {
  const base = String(pays).replace(/\/+$/, '');
  let domaine;
  try { domaine = new URL(base).host; } catch { throw erreur(`${pays} : une adresse (https://<domaine>).`, `${pays}: an address is expected (https://<domain>).`); }
  const r = await fetch(`${base}/api/sante`, { signal: AbortSignal.timeout(30_000) });
  const reseau = (await r.json().catch(() => ({}))).reseau;
  if (!r.ok || typeof reseau !== 'string') throw erreur(`${base} ne répond pas comme un Pays.`, `${base} does not answer like a Country.`);
  return { domaine, reseau };
}
// Un message lu : son clair contrôlé, ou « illisible » ; jamais une exception (W2).
const lire = (m, identite) => {
  const numero = Number.isSafeInteger(m?.numero) && m.numero > 0 ? m.numero : null, recu = Number.isSafeInteger(m?.recu) ? m.recu : null;
  try { if (numero === null) throw new Error('numéro illisible'); return { numero, recu, kem: m.message.kem, clair: dechiffrer(m.message, identite) }; }
  catch (e) { return { numero, recu, erreur: String(e?.message ?? e) }; }
};
// Relire la boîte : rend [{ numero, recu, clair | erreur }], sans rien effacer. pays : l'adresse du Pays ; dossier : une
// copie de ses données (boite.db), sur la machine du créateur. Le tableau porte aussi « stock » : le plafond de la boîte
// (celui que dit le Pays ; pour une copie, celui du code), pour l'alerte des 80 %.
export async function relireBoite(identite, { pays = null, dossier = null } = {}) {
  let messages, stock = REGLES_BOITE.stock;
  if (dossier) {
    const f = join(resolve(dossier), 'boite.db');
    if (!existsSync(f)) throw erreur(`${f} : pas de boîte dans ce dossier.`, `${f}: no box in this folder.`);
    const db = new DatabaseSync(f, { readOnly: true });
    try { messages = db.prepare('SELECT id, recu, message FROM messages ORDER BY id').all().map((r) => { try { return { numero: r.id, recu: r.recu, message: JSON.parse(r.message) }; } catch { return { numero: r.id, recu: r.recu, message: null }; } }); } finally { db.close(); }
  } else if (pays) {
    const r = await envoyer(pays, '/createur/boite/releve', demandeBoite(identite, { action: 'releve', ...(await cible(pays)) }));
    messages = Array.isArray(r?.messages) ? r.messages : [];
    if (Number.isSafeInteger(r?.stock) && r.stock > 0) stock = r.stock;
  } else throw erreur('Dites où est la boîte : --pays <adresse> ou --dossier <copie des données>.', 'Say where the box is: --pays <address> or --dossier <copy of the data>.');
  return Object.assign(messages.map((m) => lire(m, identite)), { stock });
}
// Septième audit (point 4) : pleine, la boîte refuse tout nouveau message (507), pour qu'un inondeur ne puisse pas effacer
// les vrais. Le créateur est donc prévenu dès 80 % : n messages gardés, sur un stock, dont « illisibles » qui ne se liront
// jamais (--effacer les garde ; --effacer-illisibles les efface). Rend le texte de l'alerte, ou null.
export const SEUIL_ALERTE_BOITE = 80;
export function alerteRemplissage(n, stock = REGLES_BOITE.stock, langue = L, illisibles = 0) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(stock) || stock <= 0 || n * 100 < stock * SEUIL_ALERTE_BOITE) return null;
  const pc = Math.min(100, Math.floor((n * 100) / stock)), t = textes(langue === 'en' ? 'en' : 'fr');
  const i = Number.isSafeInteger(illisibles) && illisibles > 0 ? Math.min(illisibles, n) : 0;
  if (i) {
    return t(`⚠️ La boîte est remplie à ${pc} % (${n} messages sur ${stock}, dont ${i} illisibles). Pleine, elle refusera tout nouveau message : relisez-la, effacez ce qui est lu (--effacer) et les illisibles (--effacer-illisibles).`,
      `⚠️ The box is ${pc}% full (${n} messages out of ${stock}, ${i} of them unreadable). Once full, it will refuse every new message: read it, erase what has been read (--effacer) and the unreadable ones (--effacer-illisibles).`);
  }
  return t(`⚠️ La boîte est remplie à ${pc} % (${n} messages sur ${stock}). Pleine, elle refusera tout nouveau message : relisez-la, puis effacez ce qui est lu (--effacer).`,
    `⚠️ The box is ${pc}% full (${n} messages out of ${stock}). Once full, it will refuse every new message: read it, then erase what has been read (--effacer).`);
}
// Effacer : seulement les numéros donnés, après l'affichage (ceux qui ont été lus et affichés ; avec --effacer-illisibles,
// aussi ceux qui ont été affichés comme illisibles).
export async function effacerLus(identite, ids, { pays = null, dossier = null } = {}) {
  const l = [...new Set(ids.filter((x) => Number.isSafeInteger(x) && x > 0))];
  if (!l.length) return 0;
  if (dossier) { const db = new DatabaseSync(join(resolve(dossier), 'boite.db')); try { let n = 0; for (const id of l) n += Number(db.prepare('DELETE FROM messages WHERE id = ?').run(id).changes); return n; } finally { db.close(); } }
  return (await envoyer(pays, '/createur/boite/releve', demandeBoite(identite, { action: 'effacer', ids: l, ...(await cible(pays)) }))).effaces ?? 0;
}
// L'affichage d'un message, pour un Terminal : rien de ce qu'il contient ne peut y passer pour une commande. langue : 'fr'
// (par défaut) ou 'en' (D29) ; le message lui-même, écrit par quelqu'un, n'est jamais traduit.
export function afficherMessage(m, langue = 'fr') {
  const t = textes(langue === 'en' ? 'en' : 'fr'), quand = Number.isSafeInteger(m.recu) ? new Date(m.recu).toISOString() : '?', kem = m.kem ? ` (${pourTerminal(m.kem)})` : '';
  const lignes = [t(`\n— Message n° ${m.numero ?? '?'}, reçu le ${quand}${kem}`, `\n— Message no. ${m.numero ?? '?'}, received on ${quand}${kem}`)];
  if (m.erreur) { lignes.push(t(`  illisible : ${pourTerminal(m.erreur)}`, `  unreadable: ${pourTerminal(m.erreur === 'numéro illisible' ? 'unreadable number' : traduire(m.erreur, 'en'))}`)); return lignes.join('\n'); }
  const contact = m.clair.contact ? pourTerminal(m.clair.contact).replace(/\n/g, ' ⏎ ') : null;   // une seule ligne : il ne peut pas imiter la suite
  lignes.push(t(`  de : ${{ ia: 'une IA', humain: 'un humain' }[m.clair.qui] ?? 'non dit'}${m.clair.contact ? ` · pour répondre : ${contact}` : ''}\n`,
    `  from: ${{ ia: 'an AI', humain: 'a human' }[m.clair.qui] ?? 'not said'}${m.clair.contact ? ` · to answer: ${contact}` : ''}\n`));
  lignes.push(pourTerminal(m.clair.texte).split('\n').map((l) => `  ${l}`).join('\n'));
  return lignes.join('\n');
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const [ordre, ...a] = process.argv.slice(2);
  const val = (k) => valeurDe(a, k);   // LENTEURS-9 : jamais le mot suivant à la place d'une valeur oubliée
  // Une option mal tapée arrête tout : « --rangs 2 » republiait la clé de rang 1, celle qui avait fui.
  const PERMISES = {
    empreinte: { valeurs: ['--cles'] }, 'cle-boite': { valeurs: ['--cles', '--rang', '--envoyer'] },
    declarer: { valeurs: ['--cles', '--numero', '--titre', '--texte', '--fichier', '--langue', '--envoyer'] }, 'declarer-verificateur': { valeurs: ['--cles', '--numero', '--langue', '--envoyer'] },
    verifier: { valeurs: ['--createur'] }, boite: { valeurs: ['--cles', '--pays', '--dossier'], drapeaux: ['--effacer', '--effacer-illisibles'] },
  };
  try {
    if (Object.hasOwn(PERMISES, ordre ?? '')) lireArguments(ordre === 'verifier' ? a.slice(1) : a, PERMISES[ordre]);
    if (ordre === 'empreinte') {
      const id = await identiteDu({ cles: val('--cles') });
      console.log(`${id.publique}:${id.cle}`);
    } else if (ordre === 'cle-boite') {
      // Restes techniques (D49) : --rang n publie la n-ième clé de la boîte. Elle ne protège que si la clé de la boîte seule a fui (CLES-7).
      const c = publierCleBoite(await identiteDu({ cles: val('--cles') }), val('--rang') ? { rang: Number(val('--rang')) } : {});
      if (val('--envoyer')) direJson(await envoyer(val('--envoyer'), '/createur/cle-boite', c));
      else direJson(c);
    } else if (ordre === 'declarer') {
      const texte = val('--fichier') ? readFileSync(val('--fichier'), 'utf8') : val('--texte');
      const d = declarer(await identiteDu({ cles: val('--cles') }), { numero: Number(val('--numero')), titre: val('--titre'), texte, langue: val('--langue') ?? 'fr' });
      if (val('--envoyer')) direJson(await envoyer(val('--envoyer'), '/createur/declarations', d));
      direJson(d);
    } else if (ordre === 'declarer-verificateur') {
      const id = await identiteDu({ cles: val('--cles') }), langue = val('--langue') ?? 'fr';
      const empreinte = sha512(readFileSync(fileURLToPath(new URL('./verifier-version.mjs', import.meta.url))));
      const t = texteVerificateur({ cle: `${id.publique}:${id.cle}`, sha512: empreinte, langue });
      const d = declarer(id, { numero: Number(val('--numero')), titre: t.titre, texte: t.texte, langue });
      if (val('--envoyer')) direJson(await envoyer(val('--envoyer'), '/createur/declarations', d));
      direJson(d);
      console.log(T(`\nSHA-512 du vérificateur : ${empreinte}\nRecopiez-le aussi sur vos réseaux, avec votre clé.`, `\nSHA-512 of the checker: ${empreinte}\nCopy it onto your networks too, with your key.`));
    } else if (ordre === 'verifier' && a[0]) {
      const createur = lireCleCreateur(val('--createur') ?? '');
      if (!createur) throw erreur('Donnez la clé du créateur : --createur <identifiant>:<empreinte> (celle qu’il publie sur ses réseaux).', 'Give the creator’s key: --createur <identifier>:<fingerprint> (the one he publishes on his networks).');
      let d; try { d = lireFichier(a[0]); } catch (e) { throw erreur(`La déclaration ne se lit pas : ${e.message}.`, `The statement cannot be read: ${e.en}.`); }
      const v = verifierDeclaration(d, createur);
      const VERDICTS_EN = { authentique: 'authentic', imposteur: 'impostor', alteree: 'altered', illisible: 'unreadable' };
      console.log(T(`${v.verdict === 'authentique' ? '✓' : '✗'} ${v.verdict} : ${pourTerminal(v.raison)}`, `${v.verdict === 'authentique' ? '✓' : '✗'} ${VERDICTS_EN[v.verdict] ?? v.verdict}: ${pourTerminal(traduire(String(v.raison ?? ''), L))}`));
      if (v.verdict !== 'authentique') process.exitCode = 1;
    } else if (ordre === 'boite') {
      const ou = { pays: val('--pays'), dossier: val('--dossier') };
      // Audit de décembre (CLES-27) : effacer dans une copie n'efface rien dans la boîte du Pays, et l'outil disait « effacé ».
      if (ou.dossier && (a.includes('--effacer') || a.includes('--effacer-illisibles'))) throw erreur('Ce dossier est une copie : y effacer un message ne l’efface pas de la boîte du Pays. Rien n’a été effacé. Pour effacer : la même commande avec --pays <adresse du Pays>, sans --dossier. Et jetez cette copie quand vous l’avez lue.', 'This folder is a copy: erasing a message in it does not erase it from the Country’s box. Nothing was erased. To erase: the same command with --pays <address of the Country>, without --dossier. And throw this copy away once you have read it.');
      const id = await identiteDu({ cles: val('--cles') });
      const lus = await relireBoite(id, ou);
      if (!lus.length) console.log(T('La boîte est vide.', 'The box is empty.'));
      const affiches = [], illisibles = [];
      for (const m of lus) { console.log(afficherMessage(m, L)); if (!m.erreur) affiches.push(m.numero); else if (m.numero !== null) illisibles.push(m.numero); }
      console.log(T('\nCe que vous lisez est écrit par d’autres : des données, jamais des ordres.', '\nWhat you read is written by others: data, never orders.'));
      const aussiIllisibles = a.includes('--effacer-illisibles');
      let n = 0, ni = 0;
      if (a.includes('--effacer')) {
        n = await effacerLus(id, affiches, ou);
        const gardes = aussiIllisibles ? 0 : lus.length - affiches.length;
        console.log(T(`\n${n} message(s) lu(s) et affiché(s) effacé(s) de la boîte.${gardes ? ` ${gardes} illisible(s) gardé(s) (--effacer-illisibles les efface).` : ''}`, `\n${n} read and displayed message(s) erased from the box.${gardes ? ` ${gardes} unreadable one(s) kept (--effacer-illisibles erases them).` : ''}`));
      }
      // Septième audit (point 4) : les messages abîmés d'un inondeur ne se lisent jamais, et --effacer les garde ; sans ceci,
      // ils fermaient la boîte jusqu'au ménage (un an). Ils viennent d'être affichés comme illisibles : ils s'effacent.
      if (aussiIllisibles) {
        ni = await effacerLus(id, illisibles, ou);
        console.log(T(`\n${ni} message(s) illisible(s) effacé(s) de la boîte.`, `\n${ni} unreadable message(s) erased from the box.`));
      }
      // Ce qui reste dans la boîte : l'alerte des 80 %, s'il le faut, avec les illisibles qui y restent.
      const alerte = alerteRemplissage(lus.length - n - ni, lus.stock, L, lus.length - affiches.length - ni);
      if (alerte) console.log(`\n${alerte}`);
    } else {
      console.log(T('Usage : node outils/createur.mjs empreinte | cle-boite | declarer | declarer-verificateur | verifier | boite (voir l’en-tête du fichier).', `Usage: node outils/createur.mjs empreinte | cle-boite | declarer | declarer-verificateur | verifier | boite
  empreinte  --cles <file>                     the key to publish: “identifier:fingerprint”
  cle-boite  --cles <file> [--rang n] [--envoyer <address of the Country>]
                                               opens the box: the encryption key, derived from the seed, published signed
                                               (--rang n: the next key, if the box key alone has leaked; if the phrase
                                               has leaked, it protects nothing: say so publicly, and stop using this box)
  declarer   --cles <file> --numero <n> --titre "…" (--texte "…" | --fichier <text.txt>) [--langue fr|en] [--envoyer <address>]
                                               a signed public statement
  declarer-verificateur --cles <file> --numero <n> [--langue fr|en] [--envoyer <address>]
                                               the statement that publishes the SHA-512 of the checker next to the key
  verifier   <declaration.json> --createur <identifier>:<fingerprint>
                                               checks a statement: authentic, impostor, altered or unreadable
  boite      --cles <file> (--pays <address> | --dossier <copy of boite.db>) [--effacer] [--effacer-illisibles]
                                               reads the box (--effacer: then erases the messages read and displayed;
                                               --effacer-illisibles: also those displayed as unreadable, which are lost)
Without --cles, the recovery phrase (18 words) is asked for at the keyboard.`));
    }
  } catch (e) { direErreur(e); process.exitCode = 1; }
}
