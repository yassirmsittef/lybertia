// Les fichiers que le serveur sert aux navigateurs (le guichet, le Monde, l'atelier, les dictionnaires des langues, les photos, les
// modèles et les polices). Les derniers restes (D99) : la liste est déclarée une seule fois, dans src/fichiers-servis.json, des données
// et non du code. Le serveur la lit ici (src/serveur.js). outils/verifier-guichet.mjs la lit dans l'archive d'une version signée, sans
// rien lancer de l'archive : la signature de la version couvre l'archive, donc cette liste. Avant, l'outil la retrouvait dans le texte
// de src/serveur.js, et une autre écriture de ses tables l'aurait trompé.
import { readFileSync } from 'node:fs';

// Regard neuf sur ces restes : figée jusqu'au bout (chaque liste, chaque paire). Figée au premier niveau seulement, un module pouvait encore
// y ajouter un fichier (FICHIERS_SERVIS.guichet.push) que le serveur aurait servi et que l'outil n'aurait jamais lu.
const figer = (x) => { if (x && typeof x === 'object') { for (const v of Object.values(x)) figer(v); Object.freeze(x); } return x; };
export const FICHIERS_SERVIS = figer(JSON.parse(readFileSync(new URL('./fichiers-servis.json', import.meta.url), 'utf8')));
