// L'outil du vendeur (D118) : les commandes de la vente de pièces du créateur (src/vente.js). À lancer sur la machine du Pays, sous
// le compte du Pays (sudo -u pays) : il n'ouvre que vente.db et le fichier des réglages. Il ne connaît aucune clé et ne déplace ni pièce
// ni argent : les pièces se paient au guichet, l'argent se renvoie à la banque.
//
//   node outils/vente.mjs verifier   --reglages <vente.json> [--reel] [--vendeur "…"] [--contact "…"]
//        ce qui empêche encore d'ouvrir (par défaut, le vendeur et le contact viennent de LYBERTIA_CREATEUR et LYBERTIA_CONTACT ;
//        le prix le plus bas, privé, de LYBERTIA_PRIX_MINIMUM : aucune réponse ne le dit)
//   node outils/vente.mjs liste      --dossier <dossier du Pays>
//   node outils/vente.mjs payee      <numéro> --recu <montant> --dossier <…> --reglages <…>
//        le virement est arrivé, au centime près : dit ensuite quoi envoyer, à qui, avec quel mot
//   node outils/vente.mjs remboursee <numéro> --dossier <…>
//        l'argent est renvoyé (à faire d'abord à la banque)
//   node outils/vente.mjs registre   --dossier <…>
//        toutes les ventes payées, en CSV, pour la comptabilité
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { pourTerminal } from '../src/boite.js';
import { langueCli, traduire } from '../src/messages.js';
import { creerVente, lirePrixMinimum, lireReglagesVente, montantTexte, raisonsDeFermeture } from '../src/vente.js';

const jour = (t) => (t ? new Date(t).toISOString().slice(0, 10) : '');
const csv = (x) => { const t = String(x ?? ''); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
export function executer(args, { env = process.env, langue = langueCli(), dire = console.log } = {}) {
  const fr = langue === 'fr', t = (f, e) => (fr ? f : e), refuser = (f, e) => { throw Object.assign(new Error(t(f, e)), { statut: 400 }); };
  const { values: o, positionals: [geste, numero] } = parseArgs({ args, allowPositionals: true, options: { reglages: { type: 'string' }, dossier: { type: 'string' }, recu: { type: 'string' }, vendeur: { type: 'string' }, contact: { type: 'string' }, reel: { type: 'boolean', default: false } } });
  const lireFichier = () => { const f = o.reglages ?? env.LYBERTIA_VENTE; if (!f) refuser('Donnez --reglages <vente.json>.', 'Give --reglages <vente.json>.'); return JSON.parse(readFileSync(resolve(f), 'utf8')); };
  if (geste === 'verifier') {
    const prixMinimum = lirePrixMinimum(env.LYBERTIA_PRIX_MINIMUM), { r, raisons } = lireReglagesVente(lireFichier(), prixMinimum);
    const non = r ? raisonsDeFermeture(r, { reel: o.reel, vendeur: o.vendeur ?? env.LYBERTIA_CREATEUR ?? '', contact: o.contact ?? env.LYBERTIA_CONTACT ?? '', prixMinimum }) : raisons;
    if (!non.length) { dire(t(`Rien n’empêche la vente (${r.etat}).`, `Nothing prevents the sale (${r.etat}).`)); return 0; }
    dire(t('La vente reste fermée :', 'The sale stays closed:'));
    for (const x of non) dire(`  · ${traduire(x, langue)}`);
    return 1;
  }
  if (!['liste', 'payee', 'remboursee', 'registre'].includes(geste)) refuser('Un geste : verifier, liste, payee, remboursee, registre.', 'One action: verifier, liste, payee, remboursee, registre.');
  const fichier = join(resolve(o.dossier ?? refuser('Donnez --dossier <dossier du Pays>.', 'Give --dossier <the Country’s folder>.')), 'vente.db');
  if (!existsSync(fichier)) { dire(t('Aucune commande : la vente n’a jamais ouvert ici.', 'No order: the sale has never opened here.')); return 0; }
  const v = creerVente({ fichier, reglages: geste === 'payee' ? lireFichier : () => null, prixMinimum: () => env.LYBERTIA_PRIX_MINIMUM });
  const ligne = (c) => `${c.numero}  ${c.etat.padEnd(10)}  ${String(c.pieces).padStart(7)} ${t('pièces', 'coins')}  ${montantTexte(c.montant)} ${c.devise}  ${jour(c.le)}${c.essai ? t('  (essai)', '  (trial)') : ''}`;
  try {
    if (geste === 'liste') { const l = v.liste(); for (const c of l) dire(ligne(c)); dire(t(`${l.length} commande(s), dont ${l.filter((c) => c.etat === 'payee').length} à livrer.`, `${l.length} order(s), ${l.filter((c) => c.etat === 'payee').length} to deliver.`)); return 0; }
    if (geste === 'registre') {
      dire('numero,etat,essai,commandee,payee,finie,pieces,prix,montant,devise,pays,adresse,conditions,txid');
      for (const c of v.liste().filter((x) => x.payeLe)) dire([c.numero, c.etat, c.essai ? 1 : 0, jour(c.le), jour(c.payeLe), jour(c.finiLe), c.pieces, montantTexte(c.prix), montantTexte(c.montant), c.devise, c.pays, c.adresse, c.conditions, c.txid].map(csv).join(','));
      return 0;
    }
    if (!numero) refuser('Donnez le numéro de la commande.', 'Give the order number.');
    if (geste === 'remboursee') { dire(ligne(v.remboursee(numero))); return 0; }
    const c = v.payee(numero, o.recu ?? refuser('Donnez --recu <montant reçu>.', 'Give --recu <amount received>.'));
    dire(ligne(c));
    dire(t(`À envoyer maintenant, depuis votre guichet, avant le ${jour(c.livrerAvant)} :`, `To send now, from your front desk, before ${jour(c.livrerAvant)}:`));
    dire(`  ${c.pieces} ${t('pièces, à', 'coins, to')} ${pourTerminal(c.adresse)}`);
    dire(`  ${t('le mot :', 'the memo:')} ${c.numero}`);
    dire(t('Si le guichet refuse (le compte tient déjà trop de pièces), renvoyez l’argent, puis : remboursee.', 'If the front desk refuses (the account already holds too many coins), return the money, then: remboursee.'));
    return 0;
  } finally { v.fermer(); }
}
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && lance()) {
  try { process.exitCode = executer(process.argv.slice(2)); } catch (e) { console.error(pourTerminal(traduire(e.message, langueCli()))); process.exitCode = 1; }
}
