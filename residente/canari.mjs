// LE CANARI DE LA PASSERELLE — un essai RÉEL, lancé À LA MAIN par le créateur, JAMAIS par les tests ni par Claude (D43).
//
// Il traverse 20 vraies URL publiques par la passerelle de sortie (residente/passerelle.js), avec le vrai DNS et le vrai
// réseau (aucune injection), puis il affiche le journal d'événements : statut, domaine, durée, et le numéro de l'entrée de
// la trace signée. C'est l'outil du créateur pour voir, de ses yeux, que la sortie « libre par défaut » fonctionne et
// reste polie. Rien n'est publié, rien n'est modifié ; une identité et une clé de mémoire éphémères sont tirées au hasard,
// et la trace est écrite dans un dossier temporaire effacé à la fin.
//
//   Usage :  node residente/canari.mjs
//
// Les 20 URL sont des pages de documentation et d'institutions ouvertes, réparties sur moins de quinze domaines (pour
// rester sous le plafond anti-balayage du socle) et jamais martelées (la passerelle espace déjà d'une requête par seconde).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { creerInternet } from './internet.js';
import { creerTrace, signataireDe } from './trace.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';

const URLS = [
  'https://example.com/',
  'https://example.org/',
  'https://www.iana.org/',
  'https://www.rfc-editor.org/',
  'https://www.w3.org/',
  'https://www.gnu.org/',
  'https://www.python.org/',
  'https://www.python.org/about/',
  'https://nodejs.org/en/',
  'https://nodejs.org/en/about',
  'https://www.mozilla.org/',
  'https://www.mozilla.org/en-US/about/',
  'https://www.debian.org/',
  'https://www.kernel.org/',
  'https://www.rust-lang.org/',
  'https://en.wikipedia.org/wiki/Free_software',
  'https://fr.wikipedia.org/wiki/Logiciel_libre',
  'https://commons.wikimedia.org/wiki/Main_Page',
  'https://creativecommons.org/',
  'https://www.fsf.org/',
];

const dossier = mkdtempSync(join(tmpdir(), 'canari-passerelle-'));
try {
  const identite = identiteDepuisGraine(randomBytes(32), 0);
  const cleMemoire = randomBytes(32);
  const trace = creerTrace({ fichier: join(dossier, 'trace-internet.jsonl'), signataire: signataireDe(identite), cleMemoire });
  const net = creerInternet({
    qui: { nom: 'Canari', citoyenne: 'canari', publique: identite.publique },
    signataire: signataireDe(identite), trace,
    reglage: { page: 'https://lybertia.com' },
    journal: (e) => { /* le journal est aussi gardé en mémoire par la passerelle ; on l'affiche à la fin */ },
  });

  console.log(`Canari : ${URLS.length} URL publiques, traversées par la passerelle. Dossier d'essai : ${dossier}\n`);
  let servies = 0, refus = 0, erreurs = 0;
  for (const url of URLS) {
    try {
      const r = await net.traverser({ methode: 'GET', url });
      servies += 1;
      console.log(`  ✔ ${String(r.statut).padEnd(3)}  ${url}  (${r.octets} octets, trace n° ${r.trace}${r.cache ? ', cache' : ''})`);
    } catch (e) {
      if (e.refusInternet || e.refusReseau) { refus += 1; console.log(`  ⛔ refus  ${url}\n        ${e.message}`); }
      else { erreurs += 1; console.log(`  ✖ erreur ${url}\n        ${e.message}`); }
    }
  }

  console.log(`\nJournal de la passerelle (${net.passerelle.journal().length} événements) :`);
  for (const e of net.passerelle.journal()) {
    console.log(`  ${new Date(e.le).toISOString()}  ${String(e.genre).padEnd(8)} ${String(e.domaine ?? '').padEnd(22)} ${e.statut ?? e.motif ?? ''}  ${e.dureeMs ?? 0} ms  (trace ${e.trace ?? '-'})`);
  }
  console.log(`\nBilan : ${servies} servies, ${refus} refus (motif factuel), ${erreurs} erreurs réseau.`);
  console.log('La doctrine (D43) : la liberté de sortie est le défaut ; un refus est motivé par un fait ; aucun arrêt permanent.');
} finally {
  rmSync(dossier, { recursive: true, force: true });
}
