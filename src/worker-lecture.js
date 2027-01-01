// Le Worker de lecture du Relais (SPECIFICATION-V2.md, § R1). Il ouvre relais.db en LECTURE SEULE (readOnly, busy_timeout)
// et n'y écrit jamais : il calcule ce qui coûte, loin du fil principal, et lui rend ses résultats.
//   · publique : le cache public (/pays/donnees et la porte MCP), avec la version « tout » des rubriques lue AVANT ;
//   · racine : la racine d'état complète, recalculée de zéro, au même acte (le contrôle quotidien de la racine incrémentale) ;
//   · registre : la vérification complète du registre des crédits, de la première opération à la dernière ;
//   · recherche : l'index FTS5, écrit dans recherche.db (un fichier à part, remplacé d'un coup) ;
//   · sauvegarde : VACUUM INTO, sur une connexion en lecture seule, puis « poser » (la copie relue, puis nommée) ;
//   · piece : la lecture de la pièce (src/monnaie.js, lirePiece), qui parcourt tous les comptes (les derniers restes, D99).
// Les gardiens viennent de l'état (gardiensEnVigueur), jamais de l'environnement de la machine.
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { closeSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs';
import { creerRelais } from './relais.js';
import { suiteRegistre } from './pays.js';
import { construireIndex } from './recherche.js';
import { versionEmpreinte } from './socle.js';

const { fichier } = workerData;
const relais = creerRelais({ fichier, miroir: true, demarrage: false, lectureSeule: true });
const brute = new DatabaseSync(fichier, { readOnly: true });
brute.exec('PRAGMA busy_timeout = 5000');
// Une lecture cohérente : tout dans une même transaction de lecture (le fil principal peut écrire pendant ce temps).
const ensemble = (f) => { brute.exec('BEGIN'); try { return f(); } finally { brute.exec('COMMIT'); } };

const TRAVAUX = {
  publique() {
    const version = relais.versionsRubriques().tout ?? 0, acte = relais.dernierActe()?.id ?? 0;
    return { version, acte, donnees: JSON.stringify(relais.pays.publique()) };
  },
  racine() {
    // La racine complète et le numéro d'acte doivent être lus au même instant : le relais du Worker lit dans une
    // transaction de lecture ouverte sur sa propre connexion.
    const v = versionEmpreinte(relais.regles());
    const acte = relais.dernierActe()?.id ?? 0;
    const complete = v >= 2 ? relais.racineComplete(v) : null;
    return { acte, version: v, complete, acteApres: relais.dernierActe()?.id ?? 0 };
  },
  registre() {
    return ensemble(() => suiteRegistre(brute.prepare('SELECT * FROM operations ORDER BY id').iterate(), ''));
  },
  recherche({ cible }) {
    const tmp = `${cible}.${process.pid}.${Date.now()}.tmp`;
    rmSync(tmp, { force: true });
    const db = new DatabaseSync(tmp);
    let n;
    try { n = ensemble(() => construireIndex(brute, db, relais.versionsRubriques().profil ?? 0)); } finally { db.close(); }
    renameSync(tmp, cible);
    return { citoyens: n };
  },
  sauvegarde({ chemin }) {
    const partiel = `${chemin}.partiel`;
    try { brute.exec(`VACUUM INTO '${partiel.replace(/'/g, "''")}'`); return TRAVAUX.poser({ chemin }); } catch (e) { rmSync(partiel, { force: true }); throw e; }
  },
  // Huitième audit : une copie écrite sous « .partiel » est relue en entier (quick_check), posée sur le disque (fsync : VACUUM INTO ne le fait pas),
  // puis prend son nom. Une copie coupée en route n'a donc jamais le nom d'une bonne.
  poser({ chemin }) {
    const partiel = `${chemin}.partiel`, copie = new DatabaseSync(partiel, { readOnly: true });
    let dit;
    try { dit = copie.prepare('PRAGMA quick_check(1)').get()?.quick_check; } finally { copie.close(); }
    if (dit !== 'ok') throw new Error(`la copie relue n’est pas bonne (${dit}).`);
    const f = openSync(partiel, 'r+');
    try { fsyncSync(f); } finally { closeSync(f); }
    renameSync(partiel, chemin);
    return { chemin };
  },
  // La pièce (« Ce que vaut la pièce », /pays/piece) : les pièces oubliées, la plus grande famille, les plafonds de D89 et D90. Elle
  // parcourt tous les comptes : sur un très grand pays, elle bloquait le fil principal. Ici, en une seule transaction de lecture,
  // avec la version « tout » des rubriques lue dedans.
  // ms : le temps de calcul, que le serveur compte dans le budget de l'adresse qui l'a demandé (src/serveur.js, /pays/piece).
  piece() {
    const debut = performance.now();
    const r = relais.enUneLecture(() => { relais.relire(); return { version: relais.versionsRubriques().tout ?? 0, piece: relais.piece?.() ?? null }; });
    return { ...r, ms: performance.now() - debut };
  },
};

parentPort.on('message', ({ id, genre, args }) => {
  const debut = performance.now();
  // Regard neuf sur ces restes : ce que le relais du Worker gardait de l'état (les règles en vigueur, les gardiens) est relu à chaque travail.
  try { relais.relire(); parentPort.postMessage({ id, ok: true, resultat: TRAVAUX[genre](args || {}), ms: performance.now() - debut }); }
  catch (e) { parentPort.postMessage({ id, ok: false, erreur: e.message }); }
});
