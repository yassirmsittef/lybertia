// Les dictionnaires des langues de l'interface (D59), lus au démarrage du serveur : src/langues/<langue>.json, de l'anglais
// vers la langue. Le navigateur en reçoit deux parties, l'interface et la constitution, à /pays/langues/<langue>.json.
import { existsSync, readFileSync } from 'node:fs';
import { LANGUES, LANGUES_INTERFACE } from './guichet/langue.js';
import { enregistrerDictionnaire } from './messages.js';

export const DICTIONNAIRES = Object.freeze(Object.fromEntries(LANGUES_INTERFACE.filter((l) => !LANGUES.includes(l)).map((l) => {
  const f = new URL(`./langues/${l}.json`, import.meta.url), d = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
  enregistrerDictionnaire(l, d);
  return [l, Object.freeze(d)];
})));
// Ce que reçoit le navigateur.
export const pourLeNavigateur = (l) => JSON.stringify({ interface: DICTIONNAIRES[l].interface ?? {}, constitution: DICTIONNAIRES[l].constitution ?? {} });
