// L'heure qu'il fait dans le pays, et les photos de l'accueil qui vont avec (D68). Module pur : la page et le serveur le partagent.
// Le même cadran que le Monde (heureDuMonde, src/monde/paysage.js ; tests/site-accueil.test.js compare les deux).
export const JOURNEE_MS = 4 * 3_600_000;
export function heureDuPays(ms) { const u = (((ms % JOURNEE_MS) + JOURNEE_MS) % JOURNEE_MS) / JOURNEE_MS; return u < 0.75 ? 5 + (u / 0.75) * 16 : (21 + ((u - 0.75) / 0.25) * 8) % 24; }
export const enClair = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
// Les heures photographiées (toujours le même endroit), et la part de chacune à une heure donnée.
const CLES = [[0, 'nuit'], [5.3, 'nuit'], [6.2, 'aube'], [7, 'aube'], [8.2, 'matin'], [10.5, 'matin'], [12.2, 'midi'], [16.6, 'midi'], [18, 'soir'], [18.6, 'soir'], [19.1, 'dore'], [19.5, 'dore'], [20.2, 'nuit'], [24, 'nuit']];
export function vuesDe(h) {
  const x = ((Number(h) % 24) + 24) % 24; let k = 0; while (k + 2 < CLES.length && CLES[k + 1][0] <= x) k += 1;
  const [a, b] = [CLES[k], CLES[k + 1]], u = a[1] === b[1] ? 0 : (x - a[0]) / (b[0] - a[0]);
  return { a: a[1], b: b[1], part: Math.max(0, Math.min(1, u)) };
}
