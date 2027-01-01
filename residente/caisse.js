// La caisse d'un cerveau payant (D84) : un plafond en dollars, tenu sur le disque.
//   · Une caisse par CLÉ, dans un dossier de l'hôte (~/.lybertia-residentes/caisses), pas dans celui de la Résidente : un dossier neuf, un
//     essai de plus ou une copie de la clé retrouvent la même caisse, et ce qui est déjà dépensé.
//   · Le pire prix d'un appel est réservé et écrit AVANT l'appel. S'il dépasse ce qui reste, rien n'est envoyé.
//   · Après la réponse, la réservation devient le vrai prix. Une panne, une coupure, un arrêt brutal : la réservation reste comptée comme
//     dépensée. On se trompe toujours dans le sens qui protège l'argent.
//   · Un seul programme à la fois : un verrou tenu par le système, qui tombe de lui-même avec le programme.
//   · Une caisse illisible, disparue, ou un plafond qu'on relève : tout s'arrête tant que l'hôte ne l'a pas dit (nouveauPlafond).
// Elle compte en milliardièmes de dollar, en entiers. Elle ne remplace pas un crédit limité chez le fournisseur : il reste le vrai plafond.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DOLLAR = 1_000_000_000;
export const DOSSIER_CAISSES = join(homedir(), '.lybertia-residentes', 'caisses');
export class CaisseVide extends Error { constructor(m) { super(m); this.name = 'CaisseVide'; this.caisseVide = true; } }
const tenus = new Set();   // un verrou dont plus personne ne tient la référence serait relâché par le ramasse-miettes de Node
const enDollars = (n) => (n / DOLLAR).toFixed(4), entier = (n, min = 0) => Number.isSafeInteger(n) && n >= min;
export function enMilliardiemes(dollars) {
  const n = typeof dollars === 'number' ? Math.round(dollars * DOLLAR) : NaN;
  if (!entier(n, 1) || n > 1000 * DOLLAR) throw new Error('plafondDollars : le plafond total de ce cerveau, en dollars (par exemple 2).');
  return n;
}
const ecrireJson = (fichier, v) => { const t = `${fichier}.tmp`, f = openSync(t, 'w', 0o600); writeSync(f, `${JSON.stringify(v, null, 1)}\n`); fsyncSync(f); closeSync(f); renameSync(t, fichier); const d = openSync(dirname(fichier), 'r'); try { fsyncSync(d); } catch { /* selon le système */ } closeSync(d); };

// attendue : une caisse devrait déjà exister (la Résidente a déjà pensé avec elle).
export function ouvrirCaisse(fichier, { plafondDollars, nouveauPlafond = false, attendue = false }) {
  const plafond = enMilliardiemes(plafondDollars); mkdirSync(dirname(fichier), { recursive: true, mode: 0o700 });
  // Le verrou : un fichier SQLite tenu en exclusivité. Le système le relâche à la mort du programme ; il n'y a rien à « reprendre ».
  const verrou = new DatabaseSync(`${fichier}.verrou`, { timeout: 0 });
  try { verrou.exec('PRAGMA journal_mode = MEMORY; BEGIN EXCLUSIVE'); } catch (e) { verrou.close(); if (/locked|busy/i.test(e.message)) throw new Error('Cette caisse est déjà ouverte par un autre programme : un seul cerveau à la fois par clé.'); throw e; }
  tenus.add(verrou); const relacher = () => { tenus.delete(verrou); verrou.close(); }, refuser = (m) => { relacher(); throw new Error(m); };
  let c = { depense: 0, appels: 0, reservations: {} };
  if (existsSync(fichier)) {
    try { c = JSON.parse(readFileSync(fichier, 'utf8')); } catch { c = null; }
    const r = c?.reservations;
    if (!c || !entier(c.depense) || !entier(c.appels) || !entier(c.plafond, 1) || !r || typeof r !== 'object' || Array.isArray(r) || !Object.values(r).every((n) => entier(n, 1))) refuser('La caisse est illisible : rien ne sera dépensé tant qu’elle n’est pas réparée.');
    if (plafond > c.plafond && !nouveauPlafond) refuser(`Le plafond de cette clé est de ${enDollars(c.plafond)} $. Pour le relever à ${enDollars(plafond)} $, dites-le : nouveauPlafond (--nouveau-plafond).`);
    // Une réservation laissée par un arrêt brutal : l'appel était peut-être parti, elle compte.
    c = { depense: Object.values(r).reduce((a, b) => a + b, c.depense), appels: c.appels, reservations: {} };
  } else if (attendue && !nouveauPlafond) refuser('La caisse de cette Résidente a disparu, ou sa clé a changé : on ne sait plus ce qui est dépensé. Pour repartir de zéro, dites-le : nouveauPlafond (--nouveau-plafond).');
  let numero = 0, fermee = false;
  const ecrire = () => ecrireJson(fichier, { ...c, plafond }), engage = () => c.depense + Object.values(c.reservations).reduce((a, b) => a + b, 0);
  try { ecrire(); } catch (e) { relacher(); throw e; }
  return {
    reserver(pire) {
      if (fermee) throw new Error('Caisse fermée.');
      if (!entier(pire, 1)) throw new Error('Prix illisible : rien n’est envoyé.');
      if (engage() + pire > plafond) throw new CaisseVide(`Le plafond de ce cerveau est atteint : ${enDollars(engage())} $ dépensés sur ${enDollars(plafond)} $ ; le prochain appel pourrait coûter ${enDollars(pire)} $. Rien n’est envoyé.`);
      const id = `n${(numero += 1)}`; c.reservations[id] = pire; c.appels += 1; ecrire(); return id;
    },
    // vrai : le prix facturé ; null : on ne sait pas (la réservation reste dépensée).
    solder(id, vrai) { const r = c.reservations[id]; if (r === undefined) return; delete c.reservations[id]; c.depense += entier(vrai) ? vrai : r; ecrire(); },
    etat: () => ({ depenseDollars: engage() / DOLLAR, plafondDollars: plafond / DOLLAR, resteDollars: Math.max(0, plafond - engage()) / DOLLAR, appels: c.appels }),
    fermer() { if (!fermee) { fermee = true; relacher(); } },
  };
}
// La caisse d'une clé. Le dossier de la Résidente garde seulement le nom de sa caisse : si elle disparaît, on le voit.
export const MARQUE = 'caisse.json';
export function caisseDeLaCle(cle, { dossier, dossierCaisses = DOSSIER_CAISSES, plafondDollars, nouveauPlafond }) {
  const nom = createHash('sha256').update(`caisse de Lybertia\0${cle}`).digest('hex').slice(0, 32), marque = join(dossier, MARQUE);
  const caisse = ouvrirCaisse(join(dossierCaisses, `${nom}.json`), { plafondDollars, nouveauPlafond, attendue: existsSync(marque) });
  mkdirSync(dossier, { recursive: true, mode: 0o700 }); ecrireJson(marque, { caisse: nom });
  return caisse;
}
