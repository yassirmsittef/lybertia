// Le lecteur du Relais (SPECIFICATION-V2.md, § R1 et S12) : ce que le fil principal demande au Worker de lecture
// (src/worker-lecture.js), et le cache public qui en sort.
//   · Une base en mémoire (les essais) n'a pas de Worker : tout se calcule ici, de la même façon.
//   · Le cache public ne se vide JAMAIS sur une lecture. Quand une rubrique change, il est recalculé en arrière-plan, au
//     plus toutes les 3 s ; pendant le calcul, l'ancienne version est servie. Seule la toute première lecture attend.
//   · Il garde le JSON, sa forme gzip (calculée une seule fois) et son ETag (la version « tout » des rubriques).
//   · La lecture de la pièce (piece) : calculée par le Worker, au plus une fois par cachePublicMs, comme le cache public : une
//     demande qui arrive plus tôt reçoit la dernière lecture, même si l'état a changé depuis. Deux demandes en même temps n'en font
//     qu'un calcul. Le serveur compte le temps du calcul dans le budget de l'adresse qui l'a demandé (calcul).
//   · Les derniers restes (D99) : quand plus rien n'est en cours dans le Worker, la source revide son fichier WAL si un effacement
//     l'attend (relais.viderWal) : une lecture du Worker en cours au moment du ménage l'en avait empêchée.
import { Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { LIMITES_LECTURE } from './socle.js';
import { suiteRegistre } from './pays.js';

// horloge : l'heure du délai de la lecture de la pièce (un essai peut la fixer).
export function creerLecteur({ relais, fichier = ':memory:', cachePublicMs = LIMITES_LECTURE.cachePublicMs, horloge = () => Date.now() }) {
  const enMemoire = !fichier || fichier === ':memory:';
  let worker = null, n = 0;
  const attente = new Map();
  const lancer = () => {
    worker = new Worker(new URL('./worker-lecture.js', import.meta.url), { workerData: { fichier } });
    worker.on('message', ({ id, ok, resultat, erreur }) => { const a = attente.get(id); if (!a) return; attente.delete(id); if (ok) a.ok(resultat); else a.ko(new Error(erreur)); });
    const perdu = (e) => { for (const a of attente.values()) a.ko(e instanceof Error ? e : new Error('Le Worker de lecture s’est arrêté.')); attente.clear(); worker = null; };
    worker.on('error', perdu);
    worker.on('exit', (code) => { if (code) perdu(new Error(`Worker de lecture arrêté (code ${code}).`)); worker = null; });
    worker.unref();
  };
  // Ici même, pour une base en mémoire.
  const LOCAL = {
    publique: () => ({ version: relais.versionsRubriques().tout ?? 0, acte: relais.dernierActe()?.id ?? 0, donnees: JSON.stringify(relais.pays.publique()) }),
    racine: () => { const v = relais.empreinte().version, acte = relais.dernierActe()?.id ?? 0; return { acte, version: v, complete: v >= 2 ? relais.racineComplete(v) : null, acteApres: acte }; },
    registre: () => suiteRegistre(relais.operationsPourVerifier(), ''),
    recherche: () => ({ citoyens: relais.construireRecherche() }),
    sauvegarde: ({ chemin }) => { relais.sauvegarder(chemin); return { chemin }; },
    piece: () => { const debut = performance.now(), r = { version: relais.versionsRubriques().tout ?? 0, piece: relais.piece?.() ?? null }; return { ...r, ms: performance.now() - debut }; },
  };
  function demander(genre, args = {}) {
    if (enMemoire) return Promise.resolve().then(() => LOCAL[genre](args));
    if (!worker) lancer();
    worker.ref();
    return new Promise((ok, ko) => { const id = (n += 1); attente.set(id, { ok, ko }); worker.postMessage({ id, genre, args }); })
      .finally(() => {
        if (attente.size) return;
        if (worker) worker.unref();
        try { relais.viderWal?.(); } catch { /* au prochain essai */ }
      });
  }

  // ——— Le cache public ———
  let cache = null, enCours = null, debutDernier = 0, programme = null;
  const empaqueter = (r) => { const octets = Buffer.from(r.donnees); return { ...r, octets, gz: gzipSync(octets), etag: `"tout-${r.version}"`, le: Date.now() }; };
  const calculer = () => (enCours ??= (debutDernier = Date.now(), demander('publique').then((r) => { cache = empaqueter(r); return cache; }).finally(() => { enCours = null; })));
  // Recalculer si quelque chose a changé, au plus toutes les 3 s, sans jamais bloquer une lecture.
  function rafraichir() {
    if (!cache || enCours) return;
    if ((relais.versionsRubriques().tout ?? 0) === cache.version) return;
    const reste = debutDernier + cachePublicMs - Date.now();
    if (reste <= 0) { calculer().catch(() => {}); return; }
    if (!programme) { programme = setTimeout(() => { programme = null; rafraichir(); }, reste); programme.unref(); }
  }
  async function publique() {
    if (!cache) return calculer();
    rafraichir();
    return cache;
  }

  // ——— La lecture de la pièce ———
  // Regard neuf sur ces restes : elle se refaisait à chaque changement de l'état, sans le délai qui borne le cache public, et hors du
  // budget de calcul des adresses ; sur un grand pays très actif, le Worker pouvait enchaîner ces calculs. Elle se refait maintenant au
  // plus une fois par cachePublicMs (même quand l'état change plus vite), et calcul(ms) reçoit le temps du Worker pour chaque demande
  // qui a attendu un calcul : le serveur le compte dans le budget de son adresse, comme avant (septième audit).
  let piece = null, pieceEnCours = null;
  function lirePiece({ calcul = null } = {}) {
    if (piece && horloge() - piece.debut < cachePublicMs) return Promise.resolve(piece.r);
    pieceEnCours ??= (() => { const debut = horloge(); return demander('piece').then((r) => { piece = { debut, r }; return r; }).finally(() => { pieceEnCours = null; }); })();
    return calcul ? pieceEnCours.then((r) => { calcul(r.ms ?? 0); return r; }) : pieceEnCours;
  }
  return {
    publique, rafraichir, demander, enMemoire, piece: lirePiece,
    racine: () => demander('racine'), registre: () => demander('registre'),
    recherche: (cible) => demander('recherche', { cible }), sauvegarde: (chemin) => demander('sauvegarde', { chemin }), poser: (chemin) => demander('poser', { chemin }),
    mesure: async (f) => { const a = performance.now(); await f(); return performance.now() - a; },
    fermer: async () => { if (programme) clearTimeout(programme); if (worker) await worker.terminate(); worker = null; },
  };
}
