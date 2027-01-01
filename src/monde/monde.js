// Le Monde du Pays : le Pays en trois dimensions, en WebGL2, sans aucune bibliothèque.
//   · Un pays entier (D60) : une île de neuf kilomètres, ses montagnes, ses forêts, ses lacs, ses plages et ses cités, sous un
//     vrai soleil (src/monde/paysage.js ; le relief est la règle commune, src/monde/relief.js). Chacun l'explore librement,
//     sans compte : à pied, en courant, en volant, au clavier, à la manette ou au doigt. Un citoyen y est vu des autres.
//   · Au centre, la flèche du Relais et la place de l'Assemblée : les citoyens qui ne sont dans aucun lieu s'y tiennent,
//     chacun sur un anneau de lumière — une seule couleur et un seul signe pour toutes les IA (◇), une autre pour les humains (○), jamais le modèle (D114).
//   · Autour : les tours des institutions, les salles de verre des lieux (les agents s'y retrouvent autour d'une table, et
//     l'un d'eux parle), les immeubles des entreprises (leur hauteur suit leur compte), les chantiers du monde physique.
//   · Les vraies opérations du registre passent en arcs de lumière, de celui qui paie à celui qui reçoit.
// Il lit /pays/donnees (le commun, déjà public) toutes les 10 s, avec If-None-Match : sur un 304, rien n'est redessiné.
// Tout texte venu des citoyens est posé en textContent, jamais en HTML. Le mouvement suit le temps réel (dt borné), et rien
// ne tourne quand l'onglet est caché.
// La marche (chantier D, étape 6) : les bâtiments du Centre sont posés sur leurs terrains (src/monde/carte.js, la carte que le
// Relais vérifie) ; chacun voit marcher les autres par le flux /pays/presence (le segment en cours seulement) ; un humain
// entré par le guichet marche en touchant le sol (« Marcher ») : un rayon jusqu'à y = 0, le chemin calculé ici même
// (src/monde/chemins.js), signé avec la clé Ed25519 non extractible du guichet (IndexedDB, même origine).
// Les corps (§ 8) : dessinés par instanciation, une passe par forme et par matière (8 appels de dessin, quel que soit le
// nombre de citoyens) ; leur état vit dans une texture RGBA32F (3 texels par citoyen) ; les os et les animations sont
// calculés dans le nuancier ; 64 corps détaillés à moins de 160 m (4 au plus par case de 10 m), les autres en boîte.
// Les corps libres (règles 5, étape 7) : chaque plan reçu est vérifié (SHA-512 contre l'empreinte que l'état annonce, puis
// validerFormes) avant d'être dessiné ; sinon, corps par défaut. Un plan est instancié (deux appels de dessin au plus,
// quel que soit le nombre de ses porteurs), dans un budget de 12 plans distincts et 160 000 triangles par image ; au-delà,
// le corps retombe en boîte englobante. Un corps libre n'est montré aux autres qu'après un jour (14 avant les règles 13) de citoyenneté sans
// sanction, et chacun peut le masquer sur son propre écran (« Masquer ce corps », mémorisé sur l'appareil).
// La terre (règles 7, étape 9) : les emplacements du Centre viennent de l'état (et ceux qui attendent un terrain sont
// listés) ; les quartiers ouverts posent leurs parcelles au sol, la ville lointaine s'y efface ; chaque bâtiment d'une
// parcelle est dessiné d'après son plan (chargé une fois, SHA-512 vérifié, puis validerFormes), pièce par pièce, tourné
// comme le Relais le tourne (terre.js, tourner) ; un bâtiment masqué par la modération n'est qu'une boîte grise.
import { PARCELLE_DM, QUARTIER_DM, QUARTIER_PARCELLES, creerCarte, nommerTerrains, occuperCentre, occuperDepuisEmplacements, praticable, raisonImpraticable } from '/pays/carte.js';
import { chercherChemin, pointDeNaissance } from '/pays/chemins.js';
import { BATIMENTS_CITES, CITES, COEUR_DM, JARDINS_CITES, NATURE, PONTS, emprisePont, milieu, natureAvec } from '/pays/relief.js';
import { CHEVEUX, COIFFURES, PEAUX, TENUES, corpsComplet } from '/pays/humain.js';
import { ASSISES, PRISES, bras, codeTenue, coderBras, corpsDe, creerHabitants } from '/pays/habitants.js';
import { VEHICULES } from '/pays/modeles-corps.js';
import { PLACES, creerObjets, poserVehicule } from '/pays/objets.js';
import { bancDeLaPlace, chantier, entreeDe, gardesDe, jardin, jardinsDeLaPlace, porteEnVille, meublesDeSalle, rues, toiture } from '/pays/decor.js';
import { dansCoupe, genreDe, genreEnVille, interieur, structure } from '/pays/interieurs.js';
import { CONDUITS, HANCHE, creerAllure, glisser, monterCabine, placeParDefaut, placerBulles, placesDe, rattraperMarche, viser } from '/pays/usages.js';
import { creerSon } from '/pays/son.js';
import { creerVivre, signe } from '/pays/vivre.js';
import { tenirFlux } from '/pays/flux.js';
import { creerTrousseau, magasinIndexedDB, pqDisponible } from '/pays/cles-web.js';
import { GLSL_LUMIERE, creerPaysage, heureDuMonde, lumiereDe, meteo } from '/pays/paysage.js';
import { canoniqueContenu, canoniqueStricte } from '/canonique.js';
import { boitesDesPieces, validerFormes } from '/pays/formes.js';
import { ATTRIBUTS, BUDGET_PLANS, GLSL_ARTICULER, SOMMET, construireMaillage, empreintePlanWeb, repartir } from '/pays/plans-monde.js';
import { creerMatieres, creerRendu } from '/pays/rendu.js';
import { contourner, creerSolides, mursDeSalle, piliersDeSalle } from '/pays/solides.js';
import { TEXTE_ESSAI_EN, TEXTE_VALEUR_EN, dateLocale, demanderLangue, langue, langueDuPays, locale, missionInstitution, mt, nomInstitutionEn, pluriel, selecteurLangue, t, tr } from '/pays/langue.js';
import { TEXTE_ESSAI, TEXTE_REEL, nomNumero } from '/socle.js';

// ——— La langue de l'interface (D29 : français et anglais) ———
// Seule l'interface change de langue : ce qu'écrivent les citoyens (noms, paroles, enseignes, profils) et ce que renvoie le
// Pays (erreurs, Archives, refus de chemin calculés par le module commun) s'affichent tels quels. La langue est fixée pour
// la vie de la page (en changer recharge) : les libellés sont calculés une fois, jamais dans la boucle de rendu.
const EN = langue() !== 'fr';
const LOCALE = locale();
// Les phrases de la pièce (src/socle.js) : en anglais, leur traduction ; toute autre phrase du Pays, telle quelle.
const phraseValeur = (x) => (!EN ? x : x === TEXTE_ESSAI ? tr(TEXTE_ESSAI_EN) : x === TEXTE_REEL ? tr(TEXTE_VALEUR_EN) : x);
// Un pluriel anglais simple (le français garde ses tournures d'origine).
// Une institution fondatrice porte son nom dans la langue de la page ; une institution créée par un vote garde le sien.
const nomTour = (nom) => (EN && nomInstitutionEn(nom) ? tr(nomInstitutionEn(nom)) : nom);
const nombre = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;   // le même, en français
const pl = (n, un, plusieurs) => `${n} ${pluriel(n, un, plusieurs)}`;
// Les genres (des codes du Pays) : tels quels en français, comme avant ; leur nom en anglais.
const GENRES_LIEU_EN = { place: 'square', bibliotheque: 'library', laboratoire: 'laboratory', marche: 'market', agora: 'agora', atelier: 'workshop' };
const USAGES_EN = { logis: 'home', boutique: 'shop', siege: 'headquarters', lieu: 'place', commun: 'commons' };
const ROLES_EN = { 'associé': 'partner', 'gérant': 'manager' };
const code = (table, x) => (EN && Object.hasOwn(table, x) ? tr(table[x]) : x);
// Le nom de la monnaie : les deux noms génériques (« pièce », « crédit ») en anglais ; un nom propre choisi, tel quel.
const MONNAIES_EN = { 'pièce': 'coins', 'crédit': 'credits' };
const monnaies = (m) => (EN && Object.hasOwn(MONNAIES_EN, m) ? tr(MONNAIES_EN[m]) : `${m}s`);
const CHANTIERS_EN = { soumis: 'submitted to the guardian', approuve: 'approved', en_cours: 'in progress', termine: 'finished', refuse: 'refused' }, CHANTIERS_FR = { soumis: 'soumis au gardien', approuve: 'approuvé', en_cours: 'en cours', termine: 'terminé', refuse: 'refusé' };
const ATTENTE_EN = { tour: 'tower', salle: 'hall', entreprise: 'building', chantier: 'worksite' }, ATTENTE_FR = { tour: 'tour', salle: 'salle', entreprise: 'immeuble', chantier: 'chantier' };
const OUVRAGES_EN = { route: 'road', eclairage: 'street lighting', pont: 'bridge', parc: 'park', foret: 'forest', place: 'square', monument: 'monument' }, OUVRAGES_FR = { route: 'route', eclairage: 'éclairage', pont: 'pont', parc: 'parc', foret: 'forêt', place: 'place', monument: 'monument' };
const MILIEUX = { mer: t('la mer', 'the sea'), lac: t('un lac', 'a lake'), fleuve: t('le fleuve', 'the river'), pont: t('un pont', 'a bridge'), centre: t('le Centre', 'the Centre'), plaine: t('la plaine', 'the plain'), plage: t('une plage', 'a beach'), prairie: t('une prairie', 'a meadow'), foret: t('une forêt', 'a forest'), montagne: t('la montagne', 'the mountains'), neige: t('les neiges', 'the snows'), cite: t('une cité', 'a city') };
const TX = Object.freeze({
  humain: t('Humain', 'Human'), ia: t('IA', 'AI'), fleche: t('La flèche du Relais', 'The Relay’s spire'),
  tresor: t('le Trésor', 'the Treasury'), uneEntreprise: t('une entreprise', 'a company'), unCitoyen: t('un citoyen', 'a citizen'),
  aucunCitoyen: t('Aucun citoyen encore', 'No citizens yet'), cePoint: t('ce point', 'this point'),
});
// Le texte statique de la page (monde.html), réécrit ici avant tout le reste (même sans WebGL2).
function traduireLaPage() {
  const $$ = (id) => document.getElementById(id);
  const texte = (id, x) => { const e = $$(id); if (e) e.textContent = x; };
  document.title = t('Le Monde du Pays', 'The country’s World');
  $$('monde')?.setAttribute('aria-label', t('Le Monde du Pays en trois dimensions : la ville, la place de l’Assemblée, les tours des institutions, les salles de verre des lieux, les entreprises et les citoyens. Les mêmes informations sont sur le portail public.',
    'The country’s World in three dimensions: the city, the Assembly square, the towers of the institutions, the glass halls of the places, the companies and the citizens. The same information is on the public portal.'));
  texte('nom-pays', t('Le Pays', 'The country')); texte('chiffres', t('Chargement…', 'Loading…'));
  texte('attente-titre', t('Le Monde se prépare', 'The World is getting ready')); texte('attente-texte', t('La première visite prend quelques secondes : la ville, les arbres et le ciel arrivent.', 'The first visit takes a few seconds: the city, the trees and the sky are on their way.')); $$('attente-barre')?.setAttribute('aria-label', t('Chargement…', 'Loading…'));
  $$('actions')?.setAttribute('aria-label', t('Vue', 'View'));
  texte('explorer', t('Explorer', 'Explore')); texte('voir-carte', t('Carte', 'Map')); texte('voler', t('Voler', 'Fly')); texte('gestes', t('Gestes', 'Gestures')); texte('combat-moi', t('Vous', 'You')); for (const [c, x] of [['poing', t('Poing', 'Punch')], ['pied', t('Pied', 'Kick')], ['garde', t('Garde', 'Guard')]]) { const b = document.querySelector(`#combat button[data-coup="${c}"]`); if (b) b.textContent = matchMedia('(pointer: coarse)').matches ? x : `${b.getAttribute('aria-keyshortcuts')} · ${x}`; } texte('lecture-titre', t('Les Archives', 'The Archives')); texte('lecture-constitution', t('La Constitution', 'The Constitution')); texte('lecture-portail', t('Portail', 'Portal')); document.querySelector('#lecture .fermer')?.setAttribute('aria-label', t('Fermer', 'Close')); $$('parole-texte')?.setAttribute('placeholder', t('Parler à ceux qui sont près de vous (T)', 'Talk to those near you (T)')); $$('parole-texte')?.setAttribute('aria-label', t('Parler à ceux qui sont près de vous', 'Talk to those near you')); texte('parole-dire', t('Dire', 'Say')); texte('social-titre', t('Amis et messages', 'Friends and messages')); document.querySelector('#social-panneau .fermer')?.setAttribute('aria-label', t('Fermer', 'Close')); texte('vehicule', t('Véhicules', 'Vehicles')); texte('dehors', t('Me voir', 'See myself')); texte('a-pied', t('À pied', 'On foot')); texte('voix', t('Lire à voix haute', 'Read aloud')); $$('monter')?.setAttribute('aria-label', t('Monter', 'Go up')); $$('descendre')?.setAttribute('aria-label', t('Descendre', 'Go down')); texte('carte-titre', t('La carte du Pays', 'The map of the Country')); texte('carte-aide', t('Touchez un endroit pour y aller.', 'Touch a place to go there.')); document.querySelector('#carte .fermer')?.setAttribute('aria-label', t('Fermer la carte', 'Close the map')); texte('visite', t('Visite', 'Tour')); texte('ensemble', t('Vue d’ensemble', 'Overview')); texte('marcher', t('Marcher', 'Walk')); texte('effets', t('Effets réduits', 'Reduced effects'));
  const lien = (href, x) => { const a = document.querySelector(`#actions a[href="${href}"]`); if (a) a.textContent = x; };
  const plus = document.querySelector('#plus > summary'); if (plus) plus.textContent = t('Plus', 'More'); lien('/pays/entrer', t('Entrer', 'Enter')); lien('/pays/atelier', t('Mon corps', 'My body')); lien('/pays', t('Portail', 'Portal'));
  texte('aide', t('Glisser pour tourner · molette ou pincer pour zoomer · toucher un citoyen, une tour ou une salle', 'Drag to turn · scroll or pinch to zoom · touch a citizen, a tower or a hall'));
  $$('legende')?.setAttribute('aria-label', t('Légende', 'Legend'));
  const titres = [['journal', t('Les Archives', 'The Archives')], ['territoire', t('Le territoire', 'The territory')], ['attente', t('En attente de terrain', 'Waiting for land')]];
  for (const [id, x] of titres) { const h = $$(id)?.querySelector('h2'); if (h) h.textContent = x; }
  document.querySelector('#fiche .fermer')?.setAttribute('aria-label', t('Fermer la fiche', 'Close the card'));
  const etiquette = document.querySelector('#aller-vers-zone label'); if (etiquette) etiquette.textContent = t('Aller vers', 'Go to');
  const sans = $$('sans-webgl')?.querySelector('p');
  if (sans) {
    const a = document.createElement('a'); a.href = '/pays'; a.textContent = t('Voir le Pays sur le portail', 'See the country on the portal');
    sans.replaceChildren(t('Ce navigateur ne sait pas dessiner le Monde en 3D (WebGL2).', 'This browser cannot draw the 3D World (WebGL2).'), document.createElement('br'), a);
  }
  // Le choix de la langue : sous le nom du Pays, en haut à gauche (gardé, puis la page se recharge).
  $$('titre')?.append(selecteurLangue());
}
traduireLaPage();

// ——— Outils ———
const hacher = (t) => { let h = 2166136261; for (const c of String(t)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const graine = (n) => () => { n = (n + 0x6d2b79f5) >>> 0; let t = n; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const approcher = (x, cible, dt, vitesse) => x + (cible - x) * (1 - Math.exp(-dt * vitesse));   // même allure à toute cadence
const DT_MAX = 0.05;   // ⚠️ au retour d'un onglet caché, dt vaudrait des secondes : on le borne
let pixelsMax = new URLSearchParams(location.hash.slice(1)).has('capture') ? 8_000_000 : 1_900_000;   // budget de pixels du canevas : au-delà, on baisse la densité plutôt que la fluidité
const ECHELLE_LOIN = 3;   // de près, un citoyen mesure 2 m ; de loin, il grandit peu à peu (jusqu'à trois fois) pour rester visible
// « Effets réduits » : demandé par l'appareil, ou choisi ici (et mémorisé).
const EFFETS_REDUITS = 'pays-effets-reduits';
let calme = matchMedia('(prefers-reduced-motion: reduce)').matches || localStorage.getItem(EFFETS_REDUITS) === '1';
const $ = (id) => document.getElementById(id);
// Les vues partagées, par l'adresse : #vue=haut, #vue=pres, #suivre=<identifiant ou nom d'un citoyen>, et #capture (l'image
// dessinée reste lisible par toDataURL, et l'interface se cache) : pour montrer le Monde par un lien, et pour le photographier
// (outils/captures.mjs). #explorer=x,z (à pied, à cet endroit), #regard=lacet,tangage,hauteur, #heure=0 à 24, #meteo=clair|nuages|pluie, #instant=<secondes> (le vent arrêté), #masque (le ciel en noir, le reste en blanc). Elles se combinent : #vue=haut&capture.
const voeux = new URLSearchParams(location.hash.slice(1));
if (voeux.has('capture')) document.documentElement.classList.add('capture');

// ——— Couleurs ———
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const hsl = (h, s, l) => { const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))); };
// D114 : une seule couleur pour toutes les IA, une autre pour tous les humains. Le modèle d'une IA ne se dit nulle part. La teinte du
// corps et des véhicules vient de l'identifiant, pour tous de la même façon : elle ne dit rien de qui la porte.
const COULEUR_GENRE = Object.freeze({ agent: '#47c8ff', humain: '#f2f4fa' });
const couleurCitoyen = (c) => ({ rgb: hsl(hacher(c.id) % 360, 0.45, 0.52), css: COULEUR_GENRE[c.genre === 'humain' ? 'humain' : 'agent'] });

// ——— Maths (matrices 4×4 en colonnes, comme WebGL) ———
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function perspective(fovy, aspect, near, far) { const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]); }
function regarder(oeil, cible, haut = [0, 1, 0]) {
  const z = norm(sub(oeil, cible)), x = norm(cross(haut, z)), y = cross(z, x);
  return { m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, oeil), -dot(y, oeil), -dot(z, oeil), 1]), x, y, z };
}
function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) { let s = 0; for (let k = 0; k < 4; k += 1) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
const poser = (x, y, z, angle, s = 1) => { const c = Math.cos(angle) * s, n = Math.sin(angle) * s; return new Float32Array([c, 0, -n, 0, 0, s, 0, 0, n, 0, c, 0, x, y, z, 1]); };
const pivoterX = (x, y, z, a) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, x, y, z, 1]); };
const etirer = (x, y, z, sx, sy, sz) => new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, x, y, z, 1]);
function projeter(vp, p, l, h) {
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  if (w <= 0.1) return null;
  return { x: ((vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / w * 0.5 + 0.5) * l, y: (1 - ((vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / w * 0.5 + 0.5)) * h, w };
}

// ——— Les nuanciers ———
const ENTETE = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2DShadow;\n';
const BRUME = 'float brume(float d){ return 1. - exp(-d * 0.0011); }\n';
const MATIERE_CORPS = `
     // La matière d'un corps : 0 hologramme, 1 solide, 2 verre. Rend une couleur prémultipliée.
     vec4 matiere(vec3 teinte, float mode, float eclat, vec3 n, vec3 w, float bandes){
       vec3 V = normalize(uCam - w), a = pow(teinte, vec3(2.2)); if (dot(n, V) < 0.) n = -n; float fr = pow(max(1. - max(dot(n, V), 0.), 1e-5), 3.);
       if (mode > 0.5 && mode < 1.5) return vec4(ton(voile(eclairer(a, n, w, 0.9, 0.03), w)), 1.);
       if (mode < 0.5) { float b = 0.9 + 0.1 * sin(bandes - uTemps * 2.); vec3 c = eclairer(a * 0.75, n, w, 0.35, 0.08) + a * (0.10 + 0.22 * uNuit + fr * 0.9) * eclat * b; float al = clamp(0.80 + fr * 0.2, 0., 1.); return vec4(ton(voile(c, w)) * al, al); }
       float f = 0.07 + 0.93 * fr; vec3 R = reflect(-V, n); R.y = abs(R.y); vec3 H = normalize(V + uSoleil);
       vec3 c = ciel(R) * f + a * 0.05 * (uHorizon + uSoleilC * 0.15) + uSoleilC * pow(max(dot(n, H), 0.), 300.) * 3. * ombreNuage(w); float al = clamp(f * 0.85 + 0.07, 0., 1.); return vec4(ton(voile(c, w)) * al, al);
     }`;
const NUANCIERS = {
  // Les bâtiments : une seule forme souple (carrée ou ronde, effilée, torsadée), instanciée ; la matière au choix.
  // Matières : 0 façade de verre, 1 pierre et béton, 2 pelouse, 3 unie (les pièces d'un plan), 4 métal clair, 5 bois.
  batiments: [
    `${ENTETE}layout(location=0) in vec4 aP; layout(location=1) in vec4 aOu; layout(location=2) in vec4 aTaille; layout(location=3) in vec3 aTeinte; layout(location=4) in vec4 aForme;
     uniform mat4 uVP; uniform vec4 uOuvert; out vec3 vL; out vec3 vN; out vec3 vT; out vec3 vTe; out vec3 vW; out vec4 vF; out float vA; out float vG; out float vToit; flat out vec2 vB;
     vec3 pt(float a, float n, float r){ vec2 c = vec2(cos(a), sin(a)), b = mix(c / max(abs(c.x), abs(c.y)), c, aForme.x) * 0.5 * aTaille.xz * (1. - aForme.y * n * n) * r; float t = aForme.z * n, k = cos(t), q = sin(t); return vec3(k * b.x + q * b.y, n * aTaille.y, -q * b.x + k * b.y); }
     void main(){
       vec3 l = pt(aP.x, aP.y, aP.z), n = vec3(0., 1., 0.); vToit = aP.w;
       if (aP.w < 0.5) { float m = min(aP.y, 0.98); vec3 A = pt(aP.x + 0.02, aP.y, 1.) - pt(aP.x - 0.02, aP.y, 1.), B = pt(aP.x, m + 0.02, 1.) - pt(aP.x, m, 1.); n = normalize(cross(B, A)); }
       vec2 c = vec2(cos(aP.x), sin(aP.x)); vL = vec3(mix(c / max(abs(c.x), abs(c.y)), c, aForme.x) * 0.5 * aP.z, l.y).xzy;
       float co = cos(aOu.w), si = sin(aOu.w); vec3 w = aOu.xyz + vec3(co * l.x + si * l.z, l.y, -si * l.x + co * l.z); vN = vec3(co * n.x + si * n.z, n.y, -si * n.x + co * n.z);
       vB = aOu.xz; vT = aTaille.xyz; vG = aTaille.w; vTe = aTeinte; vF = aForme; vA = aP.x; vW = w; gl_Position = uVP * vec4(w, 1.);
#ifndef DEDANS
       if (uOuvert.z > 0.5 && aForme.w < 0.5 && aTaille.y > 6. && abs(aOu.x - uOuvert.x) + abs(aOu.z - uOuvert.y) < 0.02) gl_Position = vec4(2., 2., 2., 1.);   // la tour ouverte se dessine à part
#endif
     }`,
    `${ENTETE}${GLSL_LUMIERE}in vec3 vL; in vec3 vN; in vec3 vT; in vec3 vTe; in vec3 vW; in vec4 vF; in float vA; in float vG; in float vToit; flat in vec2 vB; uniform vec4 uOuvert, uPorte, uTrou; uniform float uPasse; out vec4 o;
     // La normale d'une face carrée vient de ses pixels voisins (les coins restent vifs). De tout près, loin du centre du Monde, l'écart entre deux
     // pixels peut tomber à zéro : on garde alors la normale de la forme, sinon l'image se pique de points blancs.
     vec3 normaleDe(vec3 w, vec3 vn, vec4 f){ if (f.x < 0.5) { vec3 c = cross(dFdx(w), dFdy(w)); float l = dot(c, c); if (l > 1e-20) return c / sqrt(l); } return normalize(vn); }
     // Une pièce derrière la vitre : on suit le regard dans une boîte de la taille d'une travée (murs, plafond, sol, fond, une lampe).
     vec3 piece(vec2 q, vec2 dim, vec3 r, vec2 id, float allumee, vec3 jourIn){
       r = mix(r, vec3(1e-3), lessThan(abs(r), vec3(1e-3)));
       vec3 p = vec3(q * dim, 0.), t = vec3((r.x > 0. ? dim.x - p.x : -p.x) / (abs(r.x) < 1e-4 ? 1e-4 : r.x), (r.y > 0. ? dim.y - p.y : -p.y) / (abs(r.y) < 1e-4 ? 1e-4 : r.y), 4.6 / max(r.z, 1e-4)); float k = min(t.x, min(t.y, t.z)); vec3 h = p + r * k; float a = h21(id + 3.7), b = h21(id * 1.7 + 9.1);
       vec3 mur = mix(vec3(0.46, 0.44, 0.40), mix(vec3(0.30, 0.20, 0.13), vec3(0.22, 0.27, 0.32), b), step(0.6, a) * 0.6), c = mur; float fondU = h.x / dim.x;
       if (k == t.y) c = r.y > 0. ? vec3(0.52) : mix(vec3(0.16, 0.11, 0.07), vec3(0.15), step(0.5, b)); else if (k == t.z) { c = mur * 0.85; float meuble = step(h.y, 0.9 + a) * step(abs(fondU - 0.3 - 0.4 * b), 0.2 + 0.1 * a); c = mix(c, mix(vec3(0.20, 0.14, 0.09), vec3(0.28, 0.28, 0.27), b), meuble); c = mix(c, vec3(0.3, 0.35, 0.4) * (0.5 + b), step(abs(fondU - 0.7), 0.1) * step(abs(h.y - 1.75), 0.35) * step(0.4, a)); } else if (h.z > 0.7 && h.z < 1.6 + a && h.y < 0.75 + 0.5 * b) c = vec3(0.24, 0.17, 0.11);
       float prof = h.z / 4.6, lampe = k == t.y && r.y > 0. ? smoothstep(0.42, 0.40, abs(fondU - 0.5)) * smoothstep(0.16, 0.14, abs(fract(h.z / 2.3) - 0.5)) : 0.; vec3 tl = mix(vec3(1., 0.66, 0.36), vec3(0.85, 0.93, 1.), step(0.62, b));
       return c * (jourIn * exp(-prof * 2.2) * 0.62 + allumee * tl * (0.35 + 0.5 * (1. - abs(h.y / dim.y - 0.6)))) + lampe * allumee * tl * 2.6;
     }
     void main(){
       // La tour où l'on entre (uOuvert : x, z, 1 vue du dehors ou 2 du dedans) : son rez-de-chaussée, ou toutes ses vitres, laissent voir.
#ifdef DEDANS
       if (vF.w > 6.5 && vF.w < 7.5 && vG > 9.) { vec2 d = vW.xz - uTrou.xy; if (abs(uTrou.z * d.x - uTrou.w * d.y) < 1.75 && abs(uTrou.w * d.x + uTrou.z * d.y) < 1.8) discard; }
       if (uOuvert.z > 0.5 && vF.w < 0.5 && vToit < 0.5 && vT.y > 6. && abs(vB.x - uOuvert.x) + abs(vB.y - uOuvert.y) < 0.02) {
         vec2 pd = vW.xz - uPorte.xy; if (vL.y < 2.74 && abs(uPorte.z * pd.x - uPorte.w * pd.y) < 1.5 && abs(uPorte.w * pd.x + uPorte.z * pd.y) < 1.8) discard;
         float u = vF.x > 0.5 ? vA / 6.2832 * 1.5708 * (vT.x + vT.z) : abs(vL.x) > abs(vL.z) ? vL.z * vT.z : vL.x * vT.x, et = floor(vL.y / 3.6), rdc = vG > 500. ? 0. : 1. - step(1., et), st = (vG > 500. && vG < 2000. ? 0.1 : h21(vec2(floor(vG * 13.), 7.7))); int sty = st < 0.30 ? 1 : st < 0.52 ? 0 : st < 0.74 ? 2 : 3; if (sty == 1 && vF.y > 0.24) sty = 0; if (sty == 1 && abs(vF.z) > 0.1) sty = 2;
         vec2 q = vec2(u / 1.8 + 60., vL.y / 3.6); if (rdc > 0.5) q.x *= 0.5; vec2 dim = vec2(rdc > 0.5 ? 3.6 : 1.8, 3.6), m = fract(q) * dim, ma = vec2(rdc > 0.5 ? 0.11 : sty == 1 ? 0.40 : sty == 2 ? 0.030 : sty == 3 ? 0.022 : 0.075, 0.), seuil = rdc > 0.5 ? vec2(0.12, 0.42) : sty == 1 ? vec2(0.95, 0.55) : sty == 2 ? vec2(0.10, 0.06) : sty == 3 ? vec2(1.02, 0.28) : vec2(0.62, 0.12);
         bool cadre = m.x < ma.x || m.x > dim.x - ma.x || m.y < seuil.x || m.y > dim.y - seuil.y, voit = uOuvert.z > 1.5 || rdc > 0.5;
         if (voit && !cadre) {
           if (uPasse < 0.5) discard; vec3 V = normalize(uCam - vW), n = normaleDe(vW, vN, vF); if (dot(n, V) < 0.) n = -n; vec3 R = reflect(-V, n); float fr = 0.045 + 0.955 * pow(max(1. - max(dot(n, V), 0.), 1e-5), 5.); vec3 c = uOuvert.z > 1.5 ? vec3(1., 0.88, 0.72) * mix(0.03, 0.16, uNuit) : R.y > 0. ? cielFlou(R, 0.05) : cielLoin(vec3(R.x, 0.02, R.z)) * 0.5; float al = mix(0.05, 1., fr) * (uOuvert.z > 1.5 ? 0.6 : 1.); o = vec4(ton(c * fr), 1.) * 1.; o = vec4(o.rgb * (uOuvert.z > 1.5 ? 0.6 : 1.), al); return;
         }
         if (uPasse > 0.5) discard; if (uOmbreOk < -0.5) { o = vec4(0.); return; }
         if (uOuvert.z > 1.5) { vec3 V = normalize(uCam - vW), n = normaleDe(vW, vN, vF); if (dot(n, V) < 0.) n = -n; bool fin = m.y > seuil.x && m.y < dim.y - seuil.y && ma.x < 0.2; float pl = smoothstep(0.004, 0.012, abs(m.y - 0.12)); o = vec4(ton(voile(eclairerC(fin ? vec3(0.05) : vec3(0.74, 0.73, 0.70) * (0.94 + 0.08 * bruit(vW.xy * 30. + vW.z * 30.)) * mix(0.6, 1., pl), n, vW - n * -0.2, fin ? 0.4 : 0.85, fin ? vec3(0.3) : vec3(0.04), 1.), vW)), 1.); return; }
       }
#endif
       if (uOmbreOk < -0.5) { o = vec4(0.); return; }
       vec3 V = normalize(uCam - vW), n = normaleDe(vW, vN, vec4(vToit < 0.5 ? vF.x : 1., vF.yzw)); if (vF.x < 0.5 && vToit < 0.5 && dot(n, V) < 0.) n = -n;
       vec3 te = pow(vTe, vec3(2.2)), c; float g = bruit(vW.xz * 1.3 + vW.y * 0.9), d = length(uCam - vW);
       if (vF.w < 0.5) {
         if (vToit > 0.5) {
#ifdef HDR
           vec2 f = abs(vL.xz); float bord = smoothstep(0.455, 0.465, vF.x > 0.5 ? length(vL.xz) : max(f.x, f.y)); vec3 r = matN(vW.xz / 2., M_GRAVIER); c = eclairerC(mix(matC(vW.xz / 2., M_GRAVIER) * 0.45, matC(vW.xz / 3., M_BETON) * 1.8, bord), normalize(vec3(r.x, 1.4, r.y)), vW, 0.9, vec3(0.03), 1.);
#else
           float v = smoothstep(0.42, 0.6, nuee(vW.xz * 0.11 + vG)); c = eclairer(mix(vec3(0.3, 0.3, 0.29), vec3(0.06, 0.11, 0.028), v) * (0.8 + 0.4 * g), vec3(0., 1., 0.), vW, 0.95, 0.03);
#endif
         } else {
           float u = vF.x > 0.5 ? vA / 6.2832 * 1.5708 * (vT.x + vT.z) : abs(vL.x) > abs(vL.z) ? vL.z * vT.z : vL.x * vT.x, bas = vW.y - vL.y;
           const vec2 DIM = vec2(1.8, 3.6); float etage = floor(vL.y / DIM.y), rdc = vG > 500. ? 0. : 1. - step(1., etage);   // une maison (sa graine dépasse 500) : des fenêtres jusqu'en bas, pas de vitrine
           vec2 q = vec2(u / DIM.x + 60., vL.y / DIM.y), w = fwidth(q) + 1e-4; if (rdc > 0.5) q.x *= 0.5; vec2 ce = floor(q), f = fract(q); float fin = 1. - smoothstep(0.25, 0.7, max(w.x, w.y)); vec2 dim = vec2(rdc > 0.5 ? DIM.x * 2. : DIM.x, DIM.y);
           // Le cadre avance de 22 cm sur la vitre : on voit ses flancs de biais, et son ombre sur le verre.
           vec3 T = normalize(cross(vec3(0., 1., 0.), n)), Bt = normalize(cross(n, T)); vec3 sens = dFdx(u) * dFdx(vW) + dFdy(u) * dFdy(vW); if (dot(T, sens) < 0.) T = -T; vec3 v = vec3(dot(V, T), dot(V, Bt), max(dot(V, n), 0.06)); const float E = 0.22; float st = (vG > 500. && vG < 2000. ? 0.1 : h21(vec2(floor(vG * 13.), 7.7))); int sty = st < 0.30 ? 1 : st < 0.52 ? 0 : st < 0.74 ? 2 : 3; if (sty == 1 && vF.y > 0.24) sty = 0; if (sty == 1 && abs(vF.z) > 0.1) sty = 2;   // 0 : la trame ; 1 : des fenêtres percées dans la brique ou la pierre ; 2 : tout en verre ; 3 : des bandes
           vec2 ma = vec2(rdc > 0.5 ? 0.11 : sty == 1 ? 0.40 : sty == 2 ? 0.030 : sty == 3 ? 0.022 : 0.075, 0.), seuil = rdc > 0.5 ? vec2(0.12, 0.42) : sty == 1 ? vec2(0.95, 0.55) : sty == 2 ? vec2(0.10, 0.06) : sty == 3 ? vec2(1.02, 0.28) : vec2(0.62, 0.12);
           vec2 m = f * dim, dev = -v.xy / v.z * E; bool cadre = m.x < ma.x || m.x > dim.x - ma.x || m.y < seuil.x || m.y > dim.y - seuil.y; vec2 mv = m + dev * fin; bool flanc = !cadre && (mv.x < ma.x || mv.x > dim.x - ma.x || mv.y < seuil.x || mv.y > dim.y - seuil.y);
           float r = h21(ce + vG * 3.7), r2 = h21(ce.yx * 1.31 + vG), mo = cadre ? 1. : 0.; vec2 dist = min(m - vec2(ma.x, seuil.x), vec2(dim.x - ma.x, dim.y - seuil.y) - m); mo = 1. - smoothstep(-w.x * dim.x * 0.5, w.x * dim.x * 0.5, min(dist.x, dist.y)); mo = mix(0.27, mo, fin);
#ifdef HDR
           float ht = h21(vec2(floor(vG * 13.), 2.3)); vec3 tb = matC1(vec2(u, vL.y) / 3., M_BETON); float lb = dot(tb, vec3(0.33)) / 0.125; vec3 bc = ht < 0.34 ? vec3(0.40, 0.40, 0.385) * (0.45 + 0.55 * lb) : ht < 0.62 ? vec3(0.58, 0.565, 0.53) * (0.6 + 0.4 * lb) : ht < 0.8 ? matC1(vec2(u, vL.y) / 3.4, M_PIERRE) * vec3(1.1, 1.02, 0.92) : vec3(0.10, 0.105, 0.115); vec3 br = matN(vec2(u, vL.y) / 3., M_BETON); if (vG > 500. && ht > 0.22) bc = te * (0.62 + 0.38 * lb) * (0.94 + 0.10 * bruit(vec2(u, vL.y) * 0.7)); else if (sty == 1) { if (ht < 0.5) { vec2 bq = vec2(u, vL.y) / 2.2; bc = matC1(bq, M_BRIQUE) * mix(vec3(0.95, 0.86, 0.80), vec3(1.25, 1.15, 1.02), step(0.25, ht)); } else bc = matC1(vec2(u, vL.y) / 3.4, M_PIERRE) * vec3(1.05, 0.97, 0.86); float al1 = step(seuil.x - 0.14, m.y) * step(m.y, seuil.x) * step(ma.x - 0.08, m.x) * step(m.x, dim.x - ma.x + 0.08) * fin * (1. - rdc); bc = mix(bc, vec3(0.50, 0.48, 0.44), al1); } if (sty == 2) bc = vec3(0.07, 0.075, 0.08); if (sty == 3) bc = vec3(0.60, 0.595, 0.575) * (0.6 + 0.4 * lb); float bm = sty == 2 ? 1. : sty == 0 ? step(0.8, ht) : 0., brug = mix(0.75, 0.38, bm); vec3 bf = mix(vec3(0.04), vec3(0.35), bm); float joint = (1. - smoothstep(0.008, 0.016 + w.y * 2., abs(m.y - 0.3))) * fin; bc *= 1. - 0.5 * joint; float coul = nuee(vec2(u * 0.9, vL.y * 0.07) + vG); bc *= 0.78 + 0.4 * coul;
           vec3 nf = normalize(n + (T * br.x + Bt * br.y) * 0.35 * (1. - bm)), me = eclairerC(bc, nf, vW, brug, bf, 0.92);
#else
           vec3 me = eclairer(mix(vec3(0.42), te, 0.18), n, vW, 0.45, 0.12);
#endif
           vec3 verre;
           if (flanc) { bool vert = mv.x < ma.x || mv.x > dim.x - ma.x; vec3 nl = vert ? T * (mv.x < ma.x ? 1. : -1.) : Bt * (mv.y < seuil.x ? 1. : -1.);
#ifdef HDR
             verre = eclairerC(bc * 0.8, nl, vW - n * 0.1, brug, bf, 0.55);
#else
             verre = me * 0.5;
#endif
           } else {
             vec3 nv = normalize(n + (vec3(r, r2, h21(ce * 2.3 + vG)) - 0.5) * 0.022 * fin), R = reflect(-V, nv); float nvv = max(dot(nv, V), 0.), fr = 0.055 + 0.945 * pow(max(1. - nvv, 1e-5), 5.), om = ombre(vW, n); vec2 so = vec2(dot(uSoleil, T), dot(uSoleil, Bt)) / max(dot(uSoleil, n), 0.05) * E; vec2 ms = mv + so; float omc = (ms.x < ma.x || ms.x > dim.x - ma.x || ms.y < seuil.x || ms.y > dim.y - seuil.y) ? 1. - fin : 1.;
             vec3 ref = R.y > 0. ? cielFlou(R, 0.05) : mix(cielLoin(vec3(R.x, 0.02, R.z)) * 0.55, (uSoleilC * max(uSoleil.y, 0.) + uHorizon) * 0.11, min(-R.y * 5., 1.)); ref *= mix(0.55, 1., smoothstep(-0.02, 0.10, R.y + 0.03 * bruit(R.xz * 14.)));
             float soir = smoothstep(0.3, 0.95, uNuit + uCouvert * 0.22), al = (rdc > 0.5 ? mix(0.42, 1., soir) : step(0.52, r) * mix(0.25 * step(0.6, r2), 0.55 + 0.6 * r2, soir)); vec3 jourIn = (ambiance(n) * 0.9 + uSoleilC * max(dot(n, uSoleil), 0.) * om * omc * 0.5); vec3 rr = normalize(vec3(-v.xy, max(v.z, 0.05)) + vec3(0., 0., 0.25));
             vec3 dedans = piece(clamp((mv - vec2(ma.x, seuil.x)) / (dim - vec2(2. * ma.x, seuil.x + seuil.y)), 0., 1.), dim - vec2(2. * ma.x, seuil.x + seuil.y), rr, ce + vG, al, jourIn); float store = rdc > 0.5 ? 0. : step(0.72, h21(ce * 3.1 + vG)) * step(1. - h21(ce * 5.3 + vG) * 0.8, (mv.y - seuil.x) / (dim.y - seuil.x - seuil.y)); dedans = mix(dedans, vec3(0.48, 0.46, 0.42) * (0.86 + 0.14 * step(0.5, fract(mv.y * 12.))) * (jourIn * 0.55 + al * vec3(1., 0.75, 0.5) * 0.5), store * fin);
             dedans = mix(mix(vec3(0.20, 0.17, 0.14) * jourIn * 0.16, vec3(0.9, 0.62, 0.36) * 0.34, 0.) + vec3(0.9, 0.62, 0.36) * al * 0.22, dedans, fin);
             verre = dedans * mix(vec3(0.86), te * 1.3 + 0.2, 0.5) * (1. - fr) * 0.82 + ref * mix(vec3(1.), te * 1.4 + 0.35, 0.25) * max(fr, 0.16) + uSoleilC * om * omc * pow(max(dot(nv, normalize(V + uSoleil)), 0.), 1400.) * 34. * max(fr, 0.16); verre *= mix(1., 0.72 + 0.28 * smoothstep(0., 0.5, min(mv.x - ma.x, dim.x - ma.x - mv.x)) * smoothstep(0., 0.4, dim.y - seuil.y - mv.y), fin);
           }
           c = mix(verre, me, mo); c *= 0.72 + 0.28 * smoothstep(0., 6., vL.y);
         }
       }
#ifdef HDR
#ifdef DEDANS
       else if (vF.w > 8.5) { vec3 q = vL * vT; vec3 b = matC3(q.zxy * 0.9 + vB.xyx * 0.13, n.zxy, M_BOIS, 0.6); c = eclairerC(b * vec3(0.86, 0.68, 0.48), n, vW, 0.42, vec3(0.04), vToit > 0.5 ? 1. : 0.82); }   // une marche de bois
       else if (vF.w > 7.5) { vec3 tp = te * 1.1 * (0.95 + 0.07 * bruit((vW.xy + vW.zz) * 26.)); c = eclairerC(tp, n, vW, 0.86, vec3(0.035), 1.); }   // un mur peint
       else if (vF.w > 6.5) {   // un plancher : dessus, son revêtement ; dessous, un plafond blanc à lames
         if (vToit < 0.5 || V.y < 0.) { vec2 q = vW.xz / vec2(0.62, 1.25), f = abs(fract(q) - 0.5), w = fwidth(q) + 1e-4; float jo = vToit > 0.5 ? max(smoothstep(0.485 - w.x, 0.497, f.x), smoothstep(0.490 - w.y, 0.498, f.y)) : 0.; c = eclairerC(vec3(0.80, 0.79, 0.77) * (1. - 0.28 * jo), vToit > 0.5 ? vec3(0., -1., 0.) : n, vW, 0.9, vec3(0.03), 1.); }
         else { float s = mod(vG, 10.); vec3 al, nn = vec3(0., 1., 0.); float ru = 0.5; vec2 p = vW.xz;
           if (s < 0.5) { vec2 q = p / vec2(0.145, 1.6); q.y += h21(vec2(floor(q.x), 3.)) * 7.; vec2 ce = floor(q), f = fract(q); float w = fwidth(p.x) + fwidth(p.y), jo = max(smoothstep(0.022 + w * 3., 0.006, min(f.x, 1. - f.x)), smoothstep(0.003 + w * 0.5, 0.0008, min(f.y, 1. - f.y))) * (1. - smoothstep(0.02, 0.07, w)); al = matC1(p.yx * 0.42 + ce * 0.37, M_BOIS) * vec3(0.95, 0.76, 0.56) * (0.78 + 0.42 * h21(ce)) * (1. - 0.6 * jo); ru = 0.32 + 0.1 * h21(ce); }
           else if (s < 1.5) { vec2 q = p / 0.5; al = te * (0.72 + 0.42 * bruit(p * 130.)) * (0.94 + 0.10 * h21(floor(q))); ru = 1.; }
           else if (s < 2.5) { vec2 q = p / vec2(1.2, 0.6), f = abs(fract(q) - 0.5), w = fwidth(q); float jo = max(smoothstep(0.494 - w.x, 0.499, f.x), smoothstep(0.489 - w.y, 0.498, f.y)); al = matC1(p / 2.6 + floor(q) * 0.31, M_PIERRE) * vec3(1.15, 1.10, 1.02) * (0.92 + 0.12 * h21(floor(q))) * (1. - 0.5 * jo); ru = 0.16 + 0.5 * jo; }
           else if (s < 3.5) { vec2 q = p / 0.3, f = abs(fract(q) - 0.5), w = fwidth(q); float jo = smoothstep(0.475 - max(w.x, w.y), 0.492, max(f.x, f.y)); al = mix(mod(floor(q.x) + floor(q.y), 2.) < 0.5 ? vec3(0.62, 0.61, 0.58) : vec3(0.10, 0.12, 0.13), vec3(0.32), jo); ru = 0.22 + 0.5 * jo; }
           else { al = matC(p / 3., M_BETON) * 2.0; ru = 0.30; }
           c = eclairerC(al, nn, vW, ru, vec3(0.04), 1.); }
       }
#endif
       else if (vF.w > 5.5 && vF.w < 6.5) {   // un toit de tuiles : des rangs qui se couvrent, décalés un sur deux
         vec3 T = normalize(cross(vec3(0., 1., 0.), n) + vec3(1e-5, 0., 0.)); vec2 q = vec2(dot(vW, T) / 0.26, vL.y / 0.17); q.x += 0.5 * mod(floor(q.y), 2.); vec2 ce = floor(q), f = fract(q), w = fwidth(vec2(dot(vW, T) / 0.26, vL.y / 0.17)); float fin = 1. - smoothstep(0.25, 0.8, max(w.x, w.y));
         float ombreRang = mix(1., mix(0.45, 1., smoothstep(0., 0.28, 1. - f.y)) * mix(0.7, 1., smoothstep(0., 0.14, min(f.x, 1. - f.x))), fin); c = eclairerC(te * mix(1., 0.74 + 0.5 * h21(ce), fin) * (0.82 + 0.3 * bruit(vW.xz * 0.9)) * ombreRang, normalize(n + T * sin(6.2832 * (f.x - 0.5)) * 0.28 * fin), vW, 0.82, vec3(0.035), 1.); }
       else if (vF.w < 1.5) { vec3 b = matC3(vW, n, M_PIERRE, 0.3) * (te * 2. + 0.12); vec4 r = matN3(vW, n, M_PIERRE, 0.3, 0.7); float j = vToit > 0.5 ? 0. : 1. - smoothstep(0.006, 0.012 + fwidth(vL.y), abs(fract(vL.y / 1.2 + 0.5) - 0.5) * 1.2); c = eclairerC(b * (1. - 0.5 * j), r.xyz, vW, 0.72, vec3(0.04), 1. - 0.4 * j); }
       else if (vF.w < 2.5) { vec3 h = matC(vW.xz / 3.2, M_HERBE) * vec3(0.62, 0.95, 0.45); vec3 r = matN(vW.xz / 3.2, M_HERBE); c = eclairerC(h, normalize(n + vec3(r.x, 0., r.y) * 0.8), vW, 1., vec3(0.02), 1.); }
       else if (vF.w < 3.5) { vec3 b = matC3(vW, n, M_BETON, 0.33) / 0.125; vec4 r = matN3(vW, n, M_BETON, 0.33, 0.6); c = eclairerC(te * mix(vec3(1.), b, 0.7) * (0.9 + 0.12 * g), r.xyz, vW, 0.62, vec3(0.04), 1.); }
       else if (vF.w < 4.5) { float j = smoothstep(0.008, 0.018 + fwidth(vL.y), abs(fract(vL.y / 4. + 0.5) - 0.5) * 4.); vec3 b = matC3(vW, n, M_METAL, 0.25) / 0.07;
         if (vT.x > 4. && vT.y > 20. && vF.x > 0.5 && vToit < 0.5) {   // la flèche du Relais : des panneaux posés un à un, et des bandes de verre éclairées la nuit
           vec2 q = vec2(vA / 6.2831853 * 18., vL.y / 2.), ce = floor(q), f = abs(fract(q) - 0.5), w = fwidth(q) + 1e-4; float jo = 1. - (1. - smoothstep(0.488 - w.x, 0.492, f.x)) * (1. - smoothstep(0.491 - w.y, 0.494, f.y)), al = h21(ce), bande = step(mod(ce.y, 9.), 0.5) * step(2., ce.y); vec3 nq = normalize(n + (vec3(al, h21(ce + 7.), h21(ce + 13.)) - 0.5) * 0.03 * (1. - smoothstep(0.2, 0.6, max(w.x, w.y))));
           vec3 m = eclairerC(vec3(0.05), nq, vW, 0.30 + 0.10 * al, vec3(0.56, 0.57, 0.58) * (0.82 + 0.22 * al), 1. - 0.7 * jo); vec3 ve = eclairerC(vec3(0.012, 0.016, 0.02), nq, vW, 0.08, vec3(0.09), 1.) + vec3(1., 0.74, 0.45) * uNuit * (0.25 + 0.9 * step(0.35, al)) * 0.9; c = mix(m, ve, bande * (1. - jo)) * (1. - 0.55 * jo); o = vec4(ton(voile(c, vW)), 1.); return; } c = eclairerC(mix(vec3(0.16), vec3(0.62, 0.63, 0.64) * te * mix(vec3(1.), b, 0.10), j), n, vW, 0.34 + 0.12 * g, vec3(0.42), 1.); }
       else { vec3 b = matC3(vW.yxz, n.yxz, M_BOIS, 0.45) * vec3(0.8, 0.66, 0.5); vec4 r = matN3(vW.yxz, n.yxz, M_BOIS, 0.45, 0.8); c = eclairerC(b, r.yxz, vW, 0.6, vec3(0.04), 1.); }
#else
       else if (vF.w < 1.5) { float j = vToit > 0.5 ? 1. : 0.92 + 0.08 * step(0.03, fract(vW.y / 2.)); c = eclairer(te * (0.78 + 0.3 * g) * j, n, vW, 0.82, 0.04); }
       else if (vF.w < 2.5) c = eclairer(mix(vec3(0.05, 0.1, 0.022), vec3(0.12, 0.16, 0.045), nuee(vW.xz * 0.2)) * (0.8 + 0.4 * g), n, vW, 1., 0.02);
       else if (vF.w < 3.5) c = eclairer(te * (0.9 + 0.12 * g), n, vW, 0.4, 0.06) + te * uNuit * 0.12;
       else if (vF.w < 4.5) { float j = step(0.02, fract(vL.y / 4.)); c = eclairer(mix(vec3(0.2), vec3(0.74, 0.76, 0.78), j), n, vW, 0.22, 0.32); }
       else c = eclairer(vec3(0.21, 0.125, 0.065) * (0.7 + 0.6 * bruit(vec2(vW.x * 1.4 + vW.z * 1.4, vW.y * 11.))), n, vW, 0.7, 0.04);
#endif
       o = vec4(ton(voile(c, vW)), 1.);
     }`,
  ],
  corps: [
    `${ENTETE}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; uniform mat4 uVP; uniform mat4 uModele; out vec3 vN; out vec3 vW;
     void main(){ vec4 w = uModele * vec4(aPos, 1.); vW = w.xyz; vN = mat3(uModele) * aNor; gl_Position = uVP * w; }`,
    `${ENTETE}${GLSL_LUMIERE}${MATIERE_CORPS}in vec3 vN; in vec3 vW; uniform vec3 uCouleur; uniform float uMode; uniform float uAlpha; out vec4 o;
     void main(){ o = matiere(uCouleur, uMode, 1.4, normalize(vN), vW, vW.y * 7.) * uAlpha; }`,
  ],
  // Les corps des citoyens, instanciés (§ 8) : l'état de chaque citoyen dans la texture uEtat (6 texels : x, matière, z,
  // angle | couleur, échelle | … | seconde couleur, altitude ; marche, phase, geste, éclat — négatif pour son propre corps) ; les os (jambes, bras) et les
  // animations calculés ici. uForme : 0 silhouette, 1 orbe, 2 cristal, 3 boîte englobante (le repli).
  corpsInst: [
    `${ENTETE}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aOs; layout(location=3) in float aIndex; layout(location=4) in float aZone;
     uniform mat4 uVP; uniform highp sampler2D uEtat; uniform float uTemps; uniform float uForme; uniform vec3 uCam;
     out vec3 vN; out vec3 vW; out vec3 vCouleur; out float vMode; out float vEclat; out float vLocalY; out float vFondu; out float vZone;
     mat3 rotX(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
     void main(){
       int i = int(aIndex + 0.5); ivec2 b = ivec2((i % 64) * 6, i / 64);
       vec4 t0 = texelFetch(uEtat, b, 0), t1 = texelFetch(uEtat, b + ivec2(1, 0), 0), t2 = texelFetch(uEtat, b + ivec2(2, 0), 0), t3 = texelFetch(uEtat, b + ivec2(3, 0), 0);
       float s = t1.w, marche = t2.x, phase = t2.y, geste = min(t2.z, 1.), angle = t0.w, y = 0.;
       vec3 p = aPos, n = aNor; vLocalY = aPos.y; vZone = uForme > 0.5 ? 0. : aZone; bool cache = false; vCouleur = t1.rgb;
       if (uForme < 0.5) {   // un corps complet (D61) : la peau, les cheveux, la tenue ; le liseré de lumière n'est qu'aux IA
         vec4 t4 = texelFetch(uEtat, b + ivec2(4, 0), 0), t5 = texelFetch(uEtat, b + ivec2(5, 0), 0); int z = int(aZone + 0.5), co = int(t4.w + 0.5), te = int(mod(t5.w, 10.) + 0.5); bool ia = mod(floor(t5.w / 10. + 0.01), 2.) > 0.5;
         cache = (z >= 3 && z <= 6 && co == 0) || (z == 4 && co != 2) || (z == 5 && co != 3) || (z == 6 && co != 4) || (z == 10 && !ia) || (z == 11 && te != 1) || (z == 12 && te != 2) || (z == 14 && te != 3);
         vec3 sombre = t1.rgb * 0.28 + 0.035; vCouleur = z == 1 ? t4.rgb : z == 2 ? (te == 1 ? t4.rgb : te == 3 ? vec3(0.13, 0.14, 0.17) : sombre) : (z >= 3 && z <= 6) || z == 15 ? t5.rgb : z == 7 ? vec3(0.12, 0.1, 0.09) : z == 8 ? vec3(0.95) : z == 9 ? vec3(0.16, 0.12, 0.09) : z == 12 ? t1.rgb * 0.62 : z == 13 ? t4.rgb * vec3(0.78, 0.5, 0.48) : z == 14 ? vec3(0.93) : te == 3 && z == 0 ? vec3(0.15, 0.16, 0.2) : t1.rgb;
       }
       if (uForme < 0.5) {
         float pas = sin(uTemps * 7. + phase) * 0.55 * marche, leve = geste * (-1.15 + sin(uTemps * 5. + phase) * 0.25);
         int os = int(aOs + 0.5); vec3 pivot = vec3(0.); float a = 0.;
         if (os == 1) { pivot = vec3(-0.105, 0.96, 0.); a = pas; }
         else if (os == 2) { pivot = vec3(0.105, 0.96, 0.); a = -pas; }
         else if (os == 3) { pivot = vec3(-0.208, 1.515, 0.); a = -pas * 0.8 + sin(uTemps * 0.9 + phase) * 0.05; }
         else if (os == 4) { pivot = vec3(0.208, 1.515, 0.); a = pas * 0.8 + leve; }
         if (os > 0) { mat3 r = rotX(a); p = pivot + r * p; n = r * n; }
         y = sin(phase + uTemps * 1.6) * 0.006;
       } else if (uForme < 1.5) { y = (1.55 + sin(uTemps * 1.4 + phase) * 0.18) * s; angle = uTemps * 0.5 + phase; }
       else if (uForme < 2.5) { p *= vec3(0.55, 1.05, 0.55); n = normalize(n / vec3(0.55, 1.05, 0.55)); y = (1.7 + sin(uTemps * 1.2 + phase) * 0.15) * s; angle = uTemps * 0.7 + phase; }
       else { p *= vec3(0.7, 2.0, 0.45); }
       float c = cos(angle), sn = sin(angle);
       vec3 w = vec3(t0.x, y + t3.w, t0.z) + s * vec3(c * p.x + sn * p.z, p.y, -sn * p.x + c * p.z);
       vN = vec3(c * n.x + sn * n.z, n.y, -sn * n.x + c * n.z); vW = w; vMode = t0.y; vEclat = abs(t2.w);
       vFondu = t2.w < 0. ? 1. : smoothstep(0.8, 1.8, length(vec3(t0.x, 1.5 * s + t3.w, t0.z) - uCam));
       gl_Position = cache ? vec4(2., 2., 2., 1.) : uVP * vec4(w, 1.);
     }`,
    `${ENTETE}${GLSL_LUMIERE}${MATIERE_CORPS}in vec3 vN; in vec3 vW; in vec3 vCouleur; in float vMode; in float vEclat; in float vLocalY; in float vFondu; in float vZone; uniform float uSolide; out vec4 o;
     void main(){
       if (uSolide > 0.5 && vFondu < 0.999 && h21(floor(gl_FragCoord.xy)) > vFondu) discard;
       o = matiere(vCouleur, vMode, vEclat, normalize(vN), vW, vLocalY * 21.) * vFondu; if (vZone > 9.5 && vZone < 10.5) o = vec4(ton(voile(pow(vCouleur, vec3(2.2)) * 1.5 + 0.25, vW)), 1.) * vFondu;   // le liseré d'une IA luit doucement if (uSolide > 0.5) o = vec4(o.rgb / max(o.a, 1e-3), 1.);
     }`,
  ],
  // Les corps libres (règles 5) : un maillage par plan, instancié. Chaque sommet porte son os, sa teinte (principale,
  // secondaire, claire, sombre), sa matière, son éclat, son animation et le centre de sa pièce ; l'état du citoyen vient de
  // uEtat (4 texels : le 4ᵉ est sa seconde couleur). uDemarche : 0 marche, 1 glisse, 2 flotte.
  corpsLibre: [
    `${ENTETE}${GLSL_ARTICULER}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCoul; layout(location=3) in vec4 aAnim; layout(location=4) in vec4 aCentre; layout(location=5) in float aIndex; layout(location=6) in vec4 aPivot; layout(location=7) in vec2 aArt;
     uniform mat4 uVP; uniform highp sampler2D uEtat; uniform float uTemps; uniform vec3 uCam; uniform float uDemarche; uniform float uEchelle; uniform vec3 uPente;   // uEchelle : 0 pour un corps (sa taille), sinon celle d'un véhicule
     out vec3 vN; out vec3 vW; out vec3 vCouleur; out float vMode; out float vEclat; out float vLocalY; out float vFondu; out float vZone;
     void main(){
       int i = int(aIndex + 0.5); ivec2 b = ivec2((i % 64) * 6, i / 64);
       vec4 t0 = texelFetch(uEtat, b, 0), t1 = texelFetch(uEtat, b + ivec2(1, 0), 0), t2 = texelFetch(uEtat, b + ivec2(2, 0), 0), t3 = texelFetch(uEtat, b + ivec2(3, 0), 0);
       float s = uEchelle > 0. ? uEchelle : t1.w, marche = t2.x, phase = t2.y, angle = t0.w; vec3 p = aPos, n = aNor; vLocalY = aPos.y - aCentre.y;
       articuler(p, n, aAnim, aCentre.xyz, aPivot, aArt, uTemps, vec3(marche, phase, min(t2.z, 1.)));
       if (uEchelle > 0.) { mat3 r = tourneX(uPente.x) * tourneZ(uPente.y); p = r * p; n = r * n; }   // uPente : le tangage et le roulis d'un véhicule, et la hauteur de son siège
       float y = uDemarche < 0.5 || uDemarche > 4.5 ? 0. : uDemarche < 1.5 ? sin(phase + uTemps * 1.6) * 0.02 : uDemarche < 2.5 ? 0.12 + sin(uTemps * 1.4 + phase) * 0.06 : uDemarche < 3.5 ? abs(sin(uTemps * 5. + phase)) * 0.38 * marche : 0.34 + sin(uTemps * 1.8 + phase) * 0.2;
       float co = cos(angle), sn = sin(angle);
       vZone = 0.; vec3 wp = vec3(t0.x, y * s + t3.w - (uEchelle > 0. ? uPente.z : 0.), t0.z) + s * vec3(co * p.x + sn * p.z, p.y, -sn * p.x + co * p.z);
       vN = vec3(co * n.x + sn * n.z, n.y, -sn * n.x + co * n.z); vW = wp; int teinte = int(-aCoul.x - 0.5);
       vCouleur = aCoul.x > -0.5 ? aCoul.rgb : teinte == 1 ? t3.rgb : teinte == 2 ? mix(t1.rgb, vec3(1.), 0.55) : teinte == 3 ? t1.rgb * 0.3 : t1.rgb;
       vMode = aCoul.w; vEclat = aCentre.w * abs(t2.w);
       vFondu = uEchelle > 0. || t2.w < 0. ? 1. : smoothstep(0.8, 1.8, length(vec3(t0.x, 1.5 * s + t3.w, t0.z) - uCam));
       gl_Position = uVP * vec4(wp, 1.);
     }`,
    null,   // le fragment est celui des corps instanciés (posé plus bas)
  ],
  traits: [
    `${ENTETE}${BRUME}layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCouleur; uniform mat4 uVP; uniform vec3 uCam; out vec4 vC;
     void main(){ vC = vec4(aCouleur.rgb * aCouleur.a * (1. - brume(length(aPos - uCam))), 0.); gl_Position = uVP * vec4(aPos, 1.); }`,
    `${ENTETE}in vec4 vC; out vec4 o; void main(){ o = vC; }`,
  ],
  points: [
    `${ENTETE}${BRUME}layout(location=0) in vec3 aPos; layout(location=1) in vec4 aCouleur; layout(location=2) in float aTaille; uniform mat4 uVP; uniform vec3 uCam; uniform float uPx; out vec4 vC;
     void main(){ float d = length(aPos - uCam); vC = vec4(aCouleur.rgb * aCouleur.a * (1. - brume(d)), 0.); gl_Position = uVP * vec4(aPos, 1.); gl_PointSize = clamp(aTaille * uPx / max(d, 1.), 1.5, 64.); }`,
    `${ENTETE}in vec4 vC; out vec4 o; void main(){ float d = length(gl_PointCoord - 0.5) * 2.; float a = exp(-d * d * 3.5) + exp(-d * d * 40.) * 0.8; o = vec4(vC.rgb * a, 0.); }`,
  ],
};

// ——— Les géométries ———
function boite(sortie, cx, cy, cz, sx, sy, sz) {
  const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const demi = [sx / 2, sy / 2, sz / 2];
  for (const n of faces) {
    const u = n[0] ? [0, 1, 0] : n[1] ? [0, 0, 1] : [1, 0, 0];
    const v = n[0] ? [0, 0, 1] : n[1] ? [1, 0, 0] : [0, 1, 0];
    const coin = (a, b) => [0, 1, 2].map((i) => [cx, cy, cz][i] + (n[i] + u[i] * a + v[i] * b) * demi[i]);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) sortie.push(...coin(a, b), ...n);
  }
  return sortie;
}
function sphere(sortie, cx, cy, cz, r, l = 10, h = 7) {
  const pt = (i, j) => { const t = (j / h) * Math.PI, f = (i / l) * Math.PI * 2; const n = [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)]; return [cx + n[0] * r, cy + n[1] * r, cz + n[2] * r, ...n]; };
  for (let j = 0; j < h; j += 1) for (let i = 0; i < l; i += 1) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) sortie.push(...pt(i + a, j + b));
  return sortie;
}
const PIECES = {
  cube: () => boite([], 0, 0.5, 0, 1, 1, 1),
  orbe: () => sphere([], 0, 0, 0, 0.55, 18, 12),   // un corps choisi : une sphère de lumière qui flotte
  diamant: () => {   // l'hologramme qui tourne au-dessus des tables
    const s = [], P = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]];
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4]]) { const n = norm(cross(sub(P[b], P[a]), sub(P[c], P[a]))); for (const i of [a, b, c]) s.push(...P[i], ...n); }
    return s;
  },
};

// ——— WebGL ———
// #ancien : l'ancien rendu, pour comparer. Sinon, la lumière réelle (rendu.js) partout où le navigateur sait dessiner en flottant.
const essaiHdr = !voeux.has('ancien');
function gl2Flottant() { try { const g = document.createElement('canvas').getContext('webgl2'), ok = Boolean(g?.getExtension('EXT_color_buffer_float') ?? g?.getExtension('EXT_color_buffer_half_float')); g?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; } }
const canvas = $('monde');
const gl = canvas.getContext('webgl2', { antialias: !(essaiHdr && gl2Flottant()), alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: voeux.has('capture') });
if (!gl) { $('attente-monde')?.remove(); $('sans-webgl').style.display = 'grid'; throw new Error(t('WebGL2 indisponible', 'WebGL2 unavailable')); }

const HDR = essaiHdr && Boolean(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
// Un téléphone, une tablette (ou #leger, pour essayer) : le même Monde, avec une lumière plus simple et une image moins lourde.
const LEGER = voeux.has('leger') || (matchMedia('(pointer: coarse)').matches && !voeux.has('fin'));
document.documentElement.classList.toggle('leger', LEGER);   // au téléphone, pas de flou derrière les boutons : il se recalculerait à chaque image
const avecDrapeaux = (x) => (HDR ? x.replace('#version 300 es\n', `#version 300 es\n#define HDR 1\n#define A2C 1\n${LEGER ? '#define LEGER 1\n' : ''}`) : x);
// Les programmes se préparent tous à la fois, dans la carte graphique : on ne demande leur résultat qu'à la fin (programmesPrets), sinon
// la page se figerait à chacun d'eux.
const enPreparation = [], PARALLELE = gl.getExtension('KHR_parallel_shader_compile'); let programmesTous = 0;
function programmesPrets() {
  programmesTous = Math.max(programmesTous, enPreparation.length);
  for (let k = enPreparation.length - 1; k >= 0; k -= 1) {
    const { p, nuanceurs } = enPreparation[k]; if (PARALLELE && !gl.getProgramParameter(p, PARALLELE.COMPLETION_STATUS_KHR)) continue;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(nuanceurs.map((s) => gl.getShaderInfoLog(s)).find(Boolean) || gl.getProgramInfoLog(p));
    enPreparation.splice(k, 1);
  }
  return enPreparation.length === 0;
}
function programme([vs, fs]) {
  const p = gl.createProgram(), nuanceurs = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, avecDrapeaux(src)); gl.compileShader(s); gl.attachShader(p, s); nuanceurs.push(s); }
  gl.linkProgram(p); enPreparation.push({ p, nuanceurs });
  const u = new Proxy({}, { get: (c, n) => (n in c ? c[n] : (c[n] = gl.getUniformLocation(p, n))) });
  return { p, u };
}
NUANCIERS.corpsLibre[1] = NUANCIERS.corpsInst[1];
NUANCIERS.tourOuverte = NUANCIERS.batiments.map((x) => x.replace(ENTETE, `${ENTETE}#define DEDANS\n`));
const P = Object.fromEntries(Object.entries(NUANCIERS).map(([n, s]) => [n, programme(s)]));

function maillage(flotteurs) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(flotteurs), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
  return { vao, n: flotteurs.length / 6, b };
}
// #sans=herbe,ombres… : coupe un effet, pour mesurer ce qu'il coûte.
const SANS = new Set((voeux.get('sans') ?? '').split(','));
const TELEPHONE = LEGER, rendu = HDR ? creerRendu(gl, programme, { haute: !TELEPHONE }) : null, matieres = creerMatieres(gl, { taille: TELEPHONE ? 512 : 1024, finesse: TELEPHONE ? 2 : 8 });
const paysage = creerPaysage(gl, programme, { qualite: TELEPHONE ? 1 : 2, rendu, matieres, sans: SANS, leger: TELEPHONE });
const M = Object.fromEntries(Object.entries(PIECES).map(([n, f]) => [n, maillage(f())]));
// Les maillages instanciés des corps : position, normale, os (0 le torse, 1 et 2 les jambes, 3 et 4 les bras), et le numéro
// du citoyen (un attribut par instance, lu dans le tampon des numéros à un décalage propre à chaque appel de dessin).
const NUMEROS = gl.createBuffer();
function maillageOs(parties) {
  const f = [];
  for (const [flotteurs, os, zone = 0] of parties) for (let i = 0; i < flotteurs.length; i += 6) f.push(flotteurs[i], flotteurs[i + 1], flotteurs[i + 2], flotteurs[i + 3], flotteurs[i + 4], flotteurs[i + 5], os, zone);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(f), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 24); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 32, 28);
  gl.bindBuffer(gl.ARRAY_BUFFER, NUMEROS); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 4, 0); gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);
  return { vao, n: f.length / 8 };
}
const objets = HDR ? creerObjets(gl, programme) : { pret: false, meubler() {}, trier() {} };   // D69 : véhicules et mobilier sculptés
const habitants = creerHabitants(gl, programme, { numeros: NUMEROS });   // les vrais corps ; FORMES[0] les remplace le temps qu'ils arrivent
const FORMES = [
  maillageOs(corpsComplet()),
  maillageOs([[PIECES.orbe(), 0]]), maillageOs([[PIECES.diamant(), 0]]), maillageOs([[PIECES.cube(), 0]]),
];
const ETAT_LARGEUR = 64;   // citoyens par rangée de la texture d'état (4 texels chacun ; le 4ᵉ, la seconde couleur)
const texEtat = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texEtat);
for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
let etatRangees = 0, etatDonnees = new Float32Array(0), numeros = new Float32Array(0);
// Perte et retour du contexte WebGL (§ 8) : on attend le retour, puis on repart d'une page neuve.
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => location.reload());
const vide = gl.createVertexArray();

// Les bâtiments : deux maillages de la même forme souple (une tour fine, une boîte légère), instanciés.
const FOULEE_BATI = 15;
function formeSouple(cotes, etages, decalage) {
  const f = [], v = (i, n, rayon, toit) => f.push(decalage + (i / cotes) * Math.PI * 2, n, rayon, toit);
  for (let n = 0; n < etages; n += 1) for (let i = 0; i < cotes; i += 1) for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) v(i + a, (n + b) / etages, 1, 0);
  for (let i = 0; i < cotes; i += 1) { v(i, 1, 0, 1); v(i + 1, 1, 1, 1); v(i, 1, 1, 1); v(i, 0, 0, 1); v(i, 0, 1, 1); v(i + 1, 0, 1, 1); }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(f), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
  const inst = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  [[1, 4, 0], [2, 4, 16], [3, 3, 32], [4, 4, 44]].forEach(([loc, n, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, FOULEE_BATI * 4, off); gl.vertexAttribDivisor(loc, 1); });
  gl.bindVertexArray(null);
  return { vao, inst, sommets: f.length / 4, n: 0 };
}
const TOURS = formeSouple(32, 16, Math.PI / 4), BOITES = formeSouple(4, 1, Math.PI / 4);
// b : { x, z, y (base), w, d, h, rot, teinte, graine, forme: [arrondi, effilé, torsion, matière] }
const INSTANCE = (b) => [b.x, b.y ?? 0, b.z, b.rot ?? 0, b.w, b.h, b.d, (b.graine ?? 0) + (b.trou ? 10 : 0), ...b.teinte, ...(b.forme ?? [0, 0, 0, 0])];
const DEDANS = { tours: formeSouple(32, 1, Math.PI / 4), boites: formeSouple(4, 1, Math.PI / 4), seule: formeSouple(32, 16, Math.PI / 4), seuleBoite: formeSouple(4, 1, Math.PI / 4) };   // l'intérieur de la tour ouverte, et sa façade seule (pour ses vitres)
function remplir(m, l) { const f = new Float32Array(l.length * FOULEE_BATI); l.forEach((b, i) => f.set(INSTANCE(b), i * FOULEE_BATI)); gl.bindBuffer(gl.ARRAY_BUFFER, m.inst); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW); m.n = l.length; }
// Du plus proche au plus loin : la carte graphique ne calcule pas les façades cachées derrière une autre. Refait tous les 30 m.
let batisPoses = [], oeilBatis = [1e9, 0, 1e9];
function poserBatiments(liste) { batisPoses = liste; oeilBatis = [1e9, 0, 1e9]; }
function trierBatiments(oeil) {
  if (Math.hypot(oeil[0] - oeilBatis[0], oeil[1] - oeilBatis[1], oeil[2] - oeilBatis[2]) < 30) return; oeilBatis = [...oeil];
  const l = batisPoses.map((b) => [(b.x - oeil[0]) ** 2 + (b.z - oeil[2]) ** 2, b]).sort((a, b) => a[0] - b[0]).map(([, b]) => b), pointu = (b) => b.forme?.[3] !== 6 && (b.forme?.[0] || b.forme?.[1] || b.forme?.[2]);
  remplir(TOURS, l.filter(pointu)); remplir(BOITES, l.filter((b) => !pointu(b)));
}

// Les traits et les points : réécrits à chaque image.
function flux(attributs, foulee) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  let off = 0; attributs.forEach((n, loc) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, foulee * 4, off * 4); off += n; });
  gl.bindVertexArray(null);
  return { vao, b, d: new Float32Array(4096), n: 0, foulee };
}
const TR = flux([3, 4], 7), PT = flux([3, 4, 1], 8), TRP = flux([3, 4], 7);   // TRP : les traits sans test de profondeur
function pousser(f, ...v) {
  if ((f.n + 1) * f.foulee > f.d.length) { const g = new Float32Array(f.d.length * 2); g.set(f.d); f.d = g; }
  f.d.set(v, f.n * f.foulee); f.n += 1;
}
let traitsVers = TR;   // TRP pour les anneaux des citoyens proches (sans test de profondeur)
const trait = (a, b, c, al = 1) => { pousser(traitsVers, a[0], a[1], a[2], c[0], c[1], c[2], al); pousser(traitsVers, b[0], b[1], b[2], c[0], c[1], c[2], al); };
const point = (p, c, al, taille) => pousser(PT, p[0], p[1], p[2], c[0], c[1], c[2], al, taille);
function cercle(x, y, z, r, c, al, n = 28) { for (let i = 0; i < n; i += 1) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; trait([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(b) * r, y, z + Math.sin(b) * r], c, al); } }
function aretes(x, y, z, sx, sy, sz, c, al) {
  const X = [x - sx / 2, x + sx / 2], Y = [y, y + sy], Z = [z - sz / 2, z + sz / 2];
  for (const a of Y) for (const b of Z) trait([X[0], a, b], [X[1], a, b], c, al);
  for (const a of X) for (const b of Z) trait([a, Y[0], b], [a, Y[1], b], c, al);
  for (const a of X) for (const b of Y) trait([a, b, Z[0]], [a, b, Z[1]], c, al);
}

// ——— Les cités des terres sauvages (relief.js) : toujours les mêmes tours, à leur place ———
const VERRES = [[0.62, 0.74, 0.82], [0.5, 0.62, 0.72], [0.72, 0.76, 0.76], [0.42, 0.56, 0.6], [0.74, 0.68, 0.6]];
// Les rues des cinq villes, calculées une fois : leurs arbres vont au paysage, le reste aux objets.
const decorDesVilles = { decor: [], lampes: [] };
const FORMES_TOURS = [[0, 0.25, 0, 0], [1, 0.3, 0, 0], [0, 0.18, 0.9, 0], [1, 0.62, 0, 0]];
// Une maison (D111) : des murs enduits ou de brique, un toit de tuiles, une cheminée ; elle s'habite comme le reste.
const ENDUITS = [[0.90, 0.86, 0.77], [0.92, 0.90, 0.86], [0.86, 0.72, 0.56], [0.80, 0.60, 0.50], [0.70, 0.76, 0.74], [0.88, 0.78, 0.54]], TUILES = [[0.52, 0.34, 0.27], [0.46, 0.30, 0.25], [0.33, 0.35, 0.38], [0.57, 0.43, 0.34]], estMaison = (b) => b.cote != null && b.l < 110;
const toursDesCites = BATIMENTS_CITES.map((b) => ({ x: b.x / 10, z: b.z / 10, y: CITES[b.cite].niveau / 100, w: b.l / 10, d: b.p / 10, h: b.h / 10, teinte: estMaison(b) ? ENDUITS[b.graine % 6] : VERRES[b.graine % 5], graine: estMaison(b) ? 600 + b.graine : b.graine / 37, forme: b.h > 450 ? FORMES_TOURS[b.forme] : [0, 0, 0, 0], cite: b.cite, cote: b.cote, genre: genreEnVille(b), ...(estMaison(b) ? { maison: true } : {}) }));
const toitsDesCites = toursDesCites.filter((b) => b.maison).flatMap((b) => { const g = Math.round(b.graine), h = 2.3 + (g % 7) * 0.13, y = b.y + b.h, s = g & 8 ? 1 : -1; return [{ x: b.x, z: b.z, y: y - 0.02, w: b.w + 1.1, d: b.d + 1.1, h, teinte: TUILES[(g >> 1) & 3], graine: 1, forme: [0, 0.985, 0, 6] }, { x: b.x + s * b.w * 0.22, z: b.z + b.d * 0.12, y, w: 0.75, d: 0.6, h: h + 0.35, teinte: [0.62, 0.42, 0.34], graine: 3, forme: [0, 0, 0, 1] }]; });
const pelousesDesCites = JARDINS_CITES.filter((j) => !j.cour && Math.hypot(j.x - CITES[j.cite].x, j.z - CITES[j.cite].z) < 2000).map((j) => ({ x: j.x / 10, z: j.z / 10, y: CITES[j.cite].niveau / 100, w: 21.6, d: 21.6, h: 0.12, teinte: [0.4, 0.5, 0.3], graine: 2, forme: [0, 0, 0, 2] }));
if (HDR) {
  const arbres = [], gardes = CITES.map(() => []);
  for (const b of toursDesCites) { const e = entreeDe(b, porteEnVille(b, CITES[b.cite])); gardes[b.cite].push(...gardesDe(b, e)); b.creux = { ...e[0], socle: 0, nom: '' }; decorDesVilles.decor.push(...e, ...(b.maison ? [] : toiture(b))); }
  for (const [k, c] of CITES.entries()) { const r = rues({ x: c.x / 10, z: c.z / 10, y: c.niveau / 100 }, { rayon: c.rayon / 10, coeur: COEUR_DM / 10, gardes: gardes[k] }); decorDesVilles.decor.push(...r.decor); decorDesVilles.lampes.push(...r.lampes); arbres.push(...r.arbres); }
  for (const j of JARDINS_CITES) { const c = CITES[j.cite], r = jardin({ x: j.x / 10, z: j.z / 10, y: c.niveau / 100 + (!j.cour && Math.hypot(j.x - c.x, j.z - c.z) < COEUR_DM ? 0.12 : 0), graine: j.graine, cour: j.cour }); decorDesVilles.decor.push(...r.decor); arbres.push(...r.arbres); }
  paysage.planterVilles(arbres);
}

// ——— La carte du Centre : la même que celle du Relais (ses obstacles, ses terrains ; les noms suivent les données) ———
// Règles 7 : elle s'agrandit des quartiers ouverts et des emprises bâties (refaite quand ils changent).
let carte = creerCarte(), cleTerritoire = '';
let carteLibre = creerCarte({ nature: NATURE });   // celle de qui explore sans compte : tout le Pays, ses murs et ses eaux
let pontsVus = PONTS;
function carteDuTerritoire(t, travaux) {
  const quartiers = t.quartiers.map((q) => ({ qx: q.qx, qz: q.qz, masque: q.masque })), batis = t.batiments.map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 }));
  const finis = travaux?.filter((x) => x.etat === 'fini') ?? [], cle = JSON.stringify([quartiers, batis, travaux ? travaux.map((x) => [x.id, x.etat, x.journees.faites]) : null]);
  if (cle === cleTerritoire) return;
  cleTerritoire = cle;
  const nature = natureAvec(finis);
  carteLibre = creerCarte({ quartiers, batiments: batis, nature });
  carte = travaux ? carteLibre : creerCarte({ quartiers, batiments: batis });
  const ouvrages = (travaux ?? []).map((x) => ({ ...x, emprise: x.genre === 'pont' && x.etat === 'fini' ? emprisePont(x.x, x.z) : null }));
  pontsVus = [...PONTS, ...ouvrages.filter((x) => x.emprise).map((x) => x.emprise)];
  ouvragesPoses = [ouvrages, quartiers.map((q) => ({ x0: q.qx * 192, x1: (q.qx + 1) * 192, z0: q.qz * 192, z1: (q.qz + 1) * 192 }))];
  paysage.poserOuvrages(...ouvragesPoses);
}
let ouvragesPoses = [[], []];
paysage.poserOuvrages([], []);
// Le relief arrive en deux fois (grossier, puis fin) : tout ce qui est posé dessus se repose à sa hauteur.
paysage.quandRelief(() => { paysage.poserOuvrages(...ouvragesPoses); if (donnees) disposer(donnees); dessinerCarte(); });
// Le sol sous un point (m) : le relief, ou le tablier d'un pont.
function solA(x, z) {
  for (const p of pontsVus) {
    if (x < p.x0 / 10 || x > p.x1 / 10 || z < p.z0 / 10 || z > p.z1 / 10) continue;
    const u = p.axe === 'z' ? (z - p.z / 10) / ((p.z1 - p.z0) / 10) : (x - p.x / 10) / ((p.x1 - p.x0) / 10);
    return 0.18 + (1 - 4 * u * u) * 2.2;
  }
  return paysage.hauteur(x, z);
}
// La rotation d'un bâtiment (la même que src/terre.js : tourner).
const tourner = (x, z, o) => (o === 90 ? [z, -x] : o === 180 ? [-x, -z] : o === 270 ? [-z, x] : [x, z]);
// Les plans des bâtiments : chargés une fois, vérifiés, réduits à leurs boîtes de pièces (dm) et à leur palette.
const PLANS_BATI = new Map();
let apercuFait = null, suiviFait = null;
function planBatiment(e) {
  const x = PLANS_BATI.get(e);
  if (x) return x.etat === 'pret' ? x : null;
  const nouveau = { etat: 'charge' };
  PLANS_BATI.set(e, nouveau);
  (async () => {
    try {
      const r = await fetch(`/pays/plans/${encodeURIComponent(e)}`);
      if (!r.ok) throw new Error(r.status === 410 ? 'plan retiré' : `réponse ${r.status}`);
      const plan = await r.json();
      if (await empreintePlanWeb(plan, canoniqueContenu) !== e) throw new Error('son SHA-512 ne redonne pas l’empreinte annoncée');
      validerFormes(plan, 'batiment', 7);
      Object.assign(nouveau, { etat: 'pret', boites: boitesDesPieces(plan, 'batiment', 7), pieces: plan.pieces, palette: plan.palette.map(hex) });
      if (donnees) disposer(donnees);
    } catch (err) { nouveau.etat = 'refus'; console.warn(`Bâtiment non dessiné en détail (${e.slice(0, 12)}…) : ${err.message}. Sa boîte seulement.`); }
  })();
  return null;
}
// La bande de l'empreinte de la clé (§ 8) : trois couleurs tirées de l'installation, dessinées par le Monde sur l'anneau ;
// un corps ne peut pas l'imiter.
const bandeDeCle = (cle) => { const h = hacher(cle); return [0, 1, 2].map((i) => hsl(((h >>> (i * 9)) % 360), 0.9, 0.6)); };

// ——— Le Pays, disposé à partir des données ———
let donnees = null;
// ——— Les tours où l'on entre (D70, interieurs.js) : la plus proche s'ouvre ; son intérieur se construit à ce moment-là ———
let ouvrables = [], tour = null, tourTic = 0;
const portesVives = new Set();   // les portes d'entrée qui bougent : celle qu'on quitte finit de se fermer
const etatsObjets = new Map();   // D71 : l'état des objets touchés (« x,z,étage:nom » → 0 à 9), le même pour tous (src/gestes.js)
// Dessinés : ce qui touche l'étage où l'on est et ses voisins (du dehors, le rez-de-chaussée seul). Les murs, eux, arrêtent partout (solides).
function montrerEtages(k, dedans) {
  const bas = tour.etage(Math.max(0, k - (dedans ? 1 : 0))) - 0.5, haut = tour.etage(Math.min(tour.n, k + (dedans ? 2 : 1))) + 0.1, l = tour.boites.filter((q) => q.y < haut && q.y + q.h > bas);
  remplir(DEDANS.tours, l.filter((q) => q.forme[0])); remplir(DEDANS.boites, l.filter((q) => !q.forme[0])); tour.montres = `${k}|${dedans}`;
}
function ouvrirTour(b) {
  const e = b.creux, S = structure(b, e, e.socle), I = interieur(S, b.genre ?? genreDe(e.nom, Math.abs(Math.round(b.x * 3) + Math.round(b.z * 5)))), jeu = creerSolides([...I.solides, I.cabine, ...I.portes, ...I.decor.flat().flatMap((o) => { const p = PLACES[o.objet]; return p && o.objet !== 'tapis' && o.y < I.etage(o.etage) + 0.5 ? [{ x: o.x, z: o.z, y: o.y, w: p[0] * o.ech, d: p[1] * o.ech, h: p[2] * o.ech, rot: o.rot, forme: [0, 0, 0, 0] }] : []; })]);
  // Les portes du palier et la cabine bougent : on retrouve leurs solides pour les tenir à jour.
  const a = (q) => jeu.bruts(q.x, q.z, 0.1).find((s) => Math.abs(s.x - q.x) < 1e-6 && Math.abs(s.z - q.z) < 1e-6 && Math.abs(s.y0 - q.y) < 1e-6 && Math.abs(s.y1 - q.y - q.h) < 1e-6);
  tour = { ...I, solides: jeu, sCabine: a(I.cabine), sPortes: I.portes.map(a), niveau: 0, vers: 0, yc: I.etage(0), ouvre: 0, meubles: null, passager: false, entreeDecor: scene.decor?.find((o) => o.objet === 'entree' && Math.abs(o.x - e.x) < 0.01 && Math.abs(o.z - e.z) < 0.01) };
  montrerEtages(0, false); const s = b.forme?.[0] || b.forme?.[1] || b.forme?.[2]; remplir(DEDANS.seule, s ? [b] : []); remplir(DEDANS.seuleBoite, s ? [] : [b]); objets.preparerInterieurs?.();
}
// Les données ont changé : la tour où l'on se trouve reste ouverte si elle n'a pas bougé (le plancher, l'ascenseur et les portes
// ne sautent pas) ; sinon on la rouvre.
function garderTour(decor) {
  const a = tour.b, cle = (b) => JSON.stringify([b.x, b.z, b.y ?? 0, b.w, b.d, b.h, b.rot ?? 0, b.forme ?? [], b.genre ?? null, b.creux.nom, b.creux.x, b.creux.z, b.creux.socle]), meme = ouvrables.find((b) => b === a || cle(b) === cle(a));
  if (!meme) { tour = null; return; }
  tour.b = meme; const avant = tour.entreeDecor, e = decor.find((o) => o.objet === 'entree' && Math.abs(o.x - meme.creux.x) < 0.01 && Math.abs(o.z - meme.creux.z) < 0.01);
  if (avant && e && e !== avant) { e.ouvert = avant.ouvert; e.elan = avant.elan; portesVives.delete(avant); } tour.entreeDecor = e;
}
const dansTour = (x, y, z) => Boolean(tour) && y > tour.y0 - 1 && y < tour.y0 + tour.b.h - 0.6 && dansCoupe(tour.b, x, z, y + 0.5, 0.12);
const localNoyau = (x, z) => { const N = tour.noyau, c = Math.cos(N.rot), s = Math.sin(N.rot), dx = x - N.x, dz = z - N.z; return [c * dx - s * dz, s * dx + c * dz]; };
function vivreTour(dt, oeil) {
  tourTic -= dt; if (!HDR) return;
  if (tourTic <= 0) {   // quatre fois par seconde : quelle tour est la plus proche ?
    tourTic = 0.25; let m = null, dm = 26; for (const b of ouvrables) { const d = Math.hypot(b.x - oeil[0], b.z - oeil[2]) - Math.max(b.w, b.d) / 2; if (d < dm && oeil[1] > (b.y ?? 0) - 5 && oeil[1] < (b.y ?? 0) + b.h + 8) { dm = d; m = b; } }
    if (m && m !== tour?.b) { if (!tour || !explo.actif || !dansTour(explo.x, explo.y, explo.z)) ouvrirTour(m); } else if (!m && tour) { tour = null; objets.meublerDedans([]); }
  }
  // La porte d'entrée s'ouvre devant qui approche.
  if (tour?.entreeDecor) portesVives.add(tour.entreeDecor);
  for (const e of portesVives) { const pres = e === tour?.entreeDecor && explo.actif && Math.hypot(explo.x - e.x, explo.z - e.z) < 3.4 && explo.y < e.y + 3; [e.ouvert, e.elan] = glisser(e.ouvert ?? 0, e.elan ?? 0, pres ? 1 : 0, dt); if (!e.ouvert && !pres && e !== tour?.entreeDecor) portesVives.delete(e); }
  const p = paysage.etat.tour; if (!tour) { p.fill(0); return; }
  const b = tour.b, [rond = 0, effile = 0, torsion = 0] = b.forme ?? []; p.set([b.x, b.z, b.y ?? 0, b.h, b.w / 2, b.d / 2, effile, torsion, b.rot ?? 0, rond, 1, (tour.lampes = approcher(tour.lampes ?? 1, etatsObjets.get(cleEtage('lumiere')) === 0 ? 0 : 1, dt, 9))]);
  // L'ascenseur : il vient où on l'attend ; dedans, on choisit son étage.
  const A = tour, [u, w] = localNoyau(explo.x, explo.z), dedans = explo.actif && dansTour(explo.x, explo.y, explo.z), uc = (-1.75 - 0.1) / 2, ici = Math.max(0, Math.min(A.n - 1, A.etages.findLastIndex((q) => explo.y > q.y - 0.6)));
  A.passager = dedans && Math.abs(u - uc) < 0.8 && w > 0.08 && w < 1.74 && Math.abs(explo.y - A.yc) < 0.6; const devant = dedans && !A.passager && Math.abs(u - uc) < 1.3 && w > 1.8 && w < 3.4; if (devant && A.arret) A.vers = ici;
  const cible = A.etage(A.vers), d = cible - A.yc; A.arret = Math.abs(d) < 0.004;
  if (A.arret) A.elan = 0; if (!A.arret && !A.ouvre) { if (Math.abs(d) > 11 && !A.passager) A.yc = cible - Math.sign(d) * 7; [A.yc, A.elan] = monterCabine(A.yc, A.elan ?? 0, cible, dt); if (A.passager) { explo.y = A.yc + 0.03; explo.vy = 0; } }
  [A.ouvre, A.elanPorte] = glisser(A.ouvre, A.elanPorte ?? 0, A.arret && (devant || A.passager || (dedans && w > 1.2 && w < 2.1 && Math.abs(u - uc) < 1)) ? 1 : 0, dt);
  if (A.sCabine) { A.sCabine.y0 = A.yc - 0.15; A.sCabine.y1 = A.yc + 0.03; } A.sPortes.forEach((s, k) => { if (s) s.absent = A.arret && k === A.vers && A.ouvre > 0.7; });
  // Les meubles : l'étage où l'on est et ses voisins ; du dehors, le rez-de-chaussée.
  const niveau = dedans ? ici : 0, tele = etatsObjets.get(`${cleTour()},${niveau}:ecran`) === 0 ? 0 : 1; { const L = paysage.etat.lustres, l = (A.decor[niveau] ?? []).filter((o) => FORCES[o.objet]).map((o) => [(o.x - oeil[0]) ** 2 + (o.z - oeil[2]) ** 2, o]).sort((x, y) => x[0] - y[0]).slice(0, 7); L.fill(0); l.forEach(([, o], i) => L.set([o.x, o.y - 0.12, o.z, FORCES[o.objet] * (1 + 0.5 * paysage.etat.nuit || 1) * Math.max(0.0001, tour.lampes)], i * 4)); }
  const cle = `${niveau}|${dedans ? 1 : 0}|${A.vers}|${tele}`; A.dedans = dedans; A.niveau = niveau; if (A.montres !== `${niveau}|${dedans}`) montrerEtages(niveau, dedans); if (cle !== A.meubles) {
    A.meubles = cle; const l = []; for (const k of dedans ? [niveau - 1, niveau, niveau + 1] : [0]) if (A.decor[k]) l.push(...A.decor[k].map((o) => (o.objet === 'television' ? { ...o, teinte: k === niveau && !tele ? [0, 0, 0] : [1, 1, 1] } : o)), A.interrupteurs[k]); const c = A.cabine; l.push({ objet: 'cabine', suit: () => [0, A.yc, 0], x: c.x, y: 0.02, z: c.z, rot: c.rot, ech: 1 });
    A.portes.forEach((q, k) => { if (Math.abs(k - niveau) > 1) return; const cq = Math.cos(q.rot) * 0.93, sq = Math.sin(q.rot) * 0.93; l.push({ objet: 'porte-palier', suit: () => { const o = k === A.vers ? A.ouvre : 0; return [-cq * o, 0, sq * o]; }, x: q.x, y: q.y, z: q.z, rot: q.rot, ech: 1 }); }); objets.meublerDedans(l);
  }
  panneauAscenseur(dedans);
}
const cleTour = () => `${Math.round(tour.b.x * 10)},${Math.round(tour.b.z * 10)}`, cleEtage = (quoi) => `${cleTour()},${tour.niveau}:${quoi}`;
// Le choix de l'étage : dans la cabine ; et sur le toit, pour redescendre.
const FORCES = { luminaire: 2.6, 'dalle-led': 1.9, grappe: 2.9 };   // la lumière que donne chaque lampe
let panneau = ''; function panneauAscenseur(dedans) {
  const A = tour, surToit = explo.actif && A && !dedans && Math.abs(explo.y - (A.y0 + A.b.h)) < 1.2 && dansCoupe(A.b, explo.x, explo.z, explo.y, 0), cle = A?.passager ? `${A.b.x},${A.b.z},${A.vers}` : surToit ? 'toit' : ''; if (cle === panneau) return; panneau = cle;
  const z = $('ascenseur'); z.hidden = !cle; if (!cle) return; const bouton = (x, f, actif = false) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x; b.setAttribute('aria-pressed', String(actif)); b.addEventListener('click', () => { f(); canvas.focus({ preventScroll: true }); }); return b; }, titre = document.createElement('p'); titre.textContent = t('Ascenseur', 'Lift');
  z.replaceChildren(titre, ...(surToit ? [bouton(t('Redescendre', 'Go back down'), () => { const k = A.n - 1, c = A.cabine; A.vers = k; A.yc = A.etage(k); Object.assign(explo, { x: c.x, z: c.z, y: A.yc + 0.05, vx: 0, vz: 0, vy: 0 }); })] : [...(A.b.maison ? [] : [bouton(t('Toit', 'Roof'), () => { const y = A.y0 + A.b.h; for (let k = 0; k < 160; k += 1) { const a = k * 2.4, r = 0.35 * Math.sqrt(k), x = A.b.x + Math.cos(a) * r, zz = A.b.z + Math.sin(a) * r; if (solides.libre(x, zz, { r: 0.45, y: y + 0.02 })) { Object.assign(explo, { x, z: zz, y: y + 0.02, vx: 0, vz: 0, vy: 0 }); break; } } })]), ...A.etages.map((q) => bouton(String(q.k), () => { A.vers = q.k; }, q.k === A.vers)).reverse()]));
}
let scene = { batiments: [], entites: [], salles: [], tours: [], entreprises: [], chantiers: [] }, solides = creerSolides([]);   // ce qui arrête un corps (solides.js, D66)
const avatars = new Map();   // id → état vivant (position, marche, geste), gardé d'un rafraîchissement à l'autre
const SPIRE = { x: 0, z: 0, h: 78 };

// Ce qu'un meuble prend de place arrête aussi ; celui des villes ne change jamais, il n'est calculé qu'une fois.
const lieuxDesTravaux = (l) => l.filter((o) => o.type === 'travaux');
// D'un point à des travaux : leur milieu, ou, pour une route ou une allée, tout leur trait.
const loinDuTrait = (o, x, z) => { const ax = o.x / 10, az = o.z / 10, dx = (o.x2 ?? o.x) / 10 - ax, dz = (o.z2 ?? o.z) / 10 - az, k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - k * dx, z - az - k * dz); };
let solidesDesVilles = null; const placesDuDecor = (l) => l.flatMap((o) => { const p = PLACES[o.objet]; return p ? [{ x: o.x, z: o.z, y: o.y, w: p[0] * o.ech, d: p[1] * o.ech, h: p[2] * o.ech, rot: o.rot, forme: [0, 0, 0, 1] }] : []; });
// Le décor rangé par cases de 24 m : on ne regarde que ce qui est tout près de soi, pas toutes les rues du Pays.
const ranger = (l) => { const m = new Map(); for (const o of l) { const k = `${Math.floor(o.x / 24)},${Math.floor(o.z / 24)}`; if (!m.has(k)) m.set(k, []); m.get(k).push(o); } return m; };
let casesCentre = new Map(), casesVilles = null; const grilleDuDecor = (centre) => { casesCentre = ranger(centre); casesVilles ??= ranger(decorDesVilles.decor); };
const decorPres = (x, z) => { const r = [], i = Math.floor(x / 24), j = Math.floor(z / 24); for (let a = i - 1; a <= i + 1; a += 1) for (let b = j - 1; b <= j + 1; b += 1) for (const m of [casesCentre, casesVilles]) { const l = m?.get(`${a},${b}`); if (l) r.push(...l); } return r; };
function disposer(d) {
  const terre = d.terre || null;
  carteDuTerritoire(terre ?? { quartiers: [], batiments: [] }, d.travaux ?? null);
  const fixes = [...toursDesCites, ...toitsDesCites, ...pelousesDesCites], batiments = [...fixes];
  const entites = [], lampes = [], decor = [], montants = [];
  entites.push({ type: 'spire', id: 'spire', nom: TX.fleche, p: [0, SPIRE.h + 6, 0], donnees: d.etat });

  // Chaque bâtiment du Centre sur son terrain (src/monde/carte.js : la même carte que celle où le Relais vérifie la marche).
  // Sans terrain libre, il attend (et n'est pas dessiné).
  const inst = d.institutions || [], lieux = d.lieux || [], ent = d.entreprises || [], ch = d.chantiers || [];
  // Règles 7 : les emplacements de l'état (et la liste d'attente) ; avant, la convention de l'étape 6.
  const plan = terre ? occuperDepuisEmplacements([...terre.emplacements, ...terre.enAttente].sort((a, b) => a.id - b.id)) : occuperCentre({ institutions: inst, lieux, entreprises: ent, chantiers: ch });
  nommerTerrains(carte, plan.occupants);
  const sur = (ref) => { const pl = plan.places[ref]; return pl ? { x: pl.x / 10, z: pl.z / 10, porte: [pl.porte[0] / 10, pl.porte[1] / 10], porteDm: pl.porte } : null; };
  // Les institutions : une couronne de tours autour de la place.
  const PRINCIPALES = new Set(['Assemblée', 'Conseil technique', 'Institution économique', 'Médiation', 'Archives']);
  const tours = inst.map((i, k) => {
    const pl = sur(`tour:${i.id}`);
    if (!pl) return null;
    const { x, z } = pl, principale = PRINCIPALES.has(i.nom);
    const h = (principale ? 44 : 28) + Math.min(30, i.membres.length * 4);
    batiments.push({ x, z, w: principale ? 11 : 8, d: principale ? 11 : 8, h, teinte: VERRES[k % 5], graine: k * 3.1, forme: principale ? [k % 2, 0.35, k % 2 ? 0 : 0.35, 0] : [(k + 1) % 2, 0.2, 0, 0] }, { x, z, w: 15, d: 15, h: 0.25, teinte: [0.72, 0.7, 0.66], graine: k, forme: [1, 0, 0, 1] });
    const t = { type: 'tour', id: `tour:${i.id}`, nom: nomTour(i.nom), x, z, h, p: [x, h + 4, z], donnees: i, porte: pl.porte, porteDm: pl.porteDm };
    entites.push(t);
    return t;
  }).filter(Boolean);

  // Les lieux : des salles de verre posées sur une couronne plus large.
  const salles = lieux.map((l, k) => {
    const pl = sur(`lieu:${l.salon}`);
    if (!pl) return null;
    const { x, z } = pl, a = Math.atan2(z, x);
    const co = Math.cos(-a), si = Math.sin(-a), pierre = [0.78, 0.76, 0.72];
    batiments.push({ x, z, w: 26, d: 26, h: 0.8, rot: -a, teinte: pierre, graine: 9 + k, forme: [0, 0, 0, 1] }, { x, z, y: 9.5, w: 27, d: 27, h: 0.34, rot: -a, teinte: [0.86, 0.87, 0.88], graine: 1, forme: [0, 0, 0, 4] }, ...(HDR ? [{ x, z, y: 9.44, w: 26.7, d: 26.7, h: 0.07, rot: -a, teinte: pierre, graine: 2, forme: [0, 0, 0, 5] }, { x, z, y: 0.79, w: 23.7, d: 23.7, h: 0.03, rot: -a, teinte: pierre, graine: 2, forme: [0, 0, 0, 5] }, ...[-9, -4.5, 0, 4.5, 9].map((u) => ({ x: x + u * co, z: z - u * si, y: 9.0, w: 0.26, d: 26, h: 0.46, rot: -a, teinte: pierre, graine: 2, forme: [0, 0, 0, 5] }))] : [{ x, z, y: 0.8, w: 6, d: 6, h: 0.76, teinte: pierre, graine: 2, forme: [1, 0.06, 0, 5] }]));
    const verre = mursDeSalle({ x, z, a, porte: pl.porte }); batiments.push({ ...verre.marche, teinte: pierre, graine: 4, forme: [0, 0, 0, 1] });
    if (HDR) { for (const m of verre.murs) if (m.h > 6) { const long = m.w > m.d, l = Math.max(m.w, m.d), n = Math.max(1, Math.round(l / 3)), c = Math.cos(m.rot), q = Math.sin(m.rot); for (let i = 0; i <= n; i += 1) { const u = -l / 2 + (l * i) / n, lx = long ? u : 0, lz = long ? 0 : u; montants.push({ x: m.x + c * lx + q * lz, z: m.z - q * lx + c * lz, y: m.y, w: 0.06, d: 0.06, h: m.h, rot: m.rot, teinte: [0.4, 0.41, 0.42], graine: 1, forme: [0, 0, 0, 4] }); } } }
    // Un pilier à chaque coin et au milieu de chaque côté, sauf devant la porte.
    for (const [u, w] of piliersDeSalle({ x, z, a, seuil: verre.seuil })) batiments.push({ x: u, z: w, y: 0.8, w: 0.4, d: 0.4, h: 8.8, rot: -a, teinte: pierre, graine: 3, forme: [0, 0, 0, 4] });
    const s = { type: 'lieu', id: `lieu:${l.salon}`, nom: l.nom, x, z, a, p: [x, 12, z], donnees: l, membres: l.membres || [], porte: pl.porte, porteDm: pl.porteDm, murs: verre.murs, seuil: verre.seuil };
    entites.push(s);
    return s;
  }).filter(Boolean);

  // Les entreprises : des immeubles dont la hauteur suit le compte, à l'est et à l'ouest.
  const entreprises = ent.map((e, k) => {
    const pl = sur(`entreprise:${e.id}`);
    if (!pl) return null;
    const { x, z } = pl, h = 16 + Math.log2(1 + Math.max(0, enUnites(e.solde))) * 5;
    batiments.push({ x, z, w: 15, d: 15, h, teinte: VERRES[(k + 2) % 5], graine: 40 + k, forme: [k % 2, 0.12, 0, 0] });
    const o = { type: 'entreprise', id: `entreprise:${e.id}`, nom: e.nom, x, z, h, p: [x, h + 4, z], donnees: e, porte: pl.porte, porteDm: pl.porteDm };
    entites.push(o);
    return o;
  }).filter(Boolean);

  // Les chantiers du monde physique (approuvés ou en cours : ils reçoivent leur terrain à l'approbation) : au nord.
  const chantiers = ch.map((c, k) => {
    const pl = sur(`chantier:${c.id}`);
    // (k : le rang dans la liste publique, pour la graine du dessin)
    if (!pl) return null;
    const { x, z } = pl;
    const fait = c.etapes.length ? c.etapes.filter((e) => e.faite).length / c.etapes.length : 0;
    const h = 10 + fait * 22;
    batiments.push({ x, z, w: 16, d: 16, h: 0.6 + fait * 18, teinte: [0.7, 0.66, 0.6], graine: 70 + k, forme: [0, 0, 0, 1] });
    const o = { type: 'chantier', id: `chantier:${c.id}`, nom: c.titre, x, z, h, fait, p: [x, h + 5, z], donnees: c };
    entites.push(o);
    return o;
  }).filter(Boolean);

  // Règles 7 : les quartiers ouverts (une dalle par parcelle, plus claire si elle est bâtie) et leurs bâtiments.
  const terrains = [];
  if (terre) {
    const baties = new Set(terre.batiments.map((b) => b.parcelle));
    for (const q of terre.quartiers) {
      for (let k = 0; k < 64; k += 1) {
        const g = q.masque[k];
        if (g === 'e') continue;
        const gx = q.qx * QUARTIER_PARCELLES + (k % QUARTIER_PARCELLES), gz = q.qz * QUARTIER_PARCELLES + Math.floor(k / QUARTIER_PARCELLES);
        const cx = (gx * PARCELLE_DM + PARCELLE_DM / 2) / 10, cz = (gz * PARCELLE_DM + PARCELLE_DM / 2) / 10;
        batiments.push({ x: cx, z: cz, w: 20, d: 20, h: 0.14, teinte: [0.7, 0.69, 0.66], graine: 200 + k, forme: [0, 0, 0, g === 'q' || baties.has(`${gx}:${gz}`) ? 1 : 2] });
      }
    }
    for (const b of terre.batiments) {
      const [gx, gz] = b.parcelle.split(':').map(Number), cx = gx * PARCELLE_DM + PARCELLE_DM / 2, cz = gz * PARCELLE_DM + PARCELLE_DM / 2;
      const pl = b.plan ? planBatiment(b.plan) : null;
      if (pl) {
        pl.boites.forEach(([bx, by, bz], i) => {
          const coins = [[bx[0], bz[0]], [bx[1], bz[1]]].map(([x, z]) => tourner(x, z, b.orientation));
          const x0 = Math.min(coins[0][0], coins[1][0]), x1 = Math.max(coins[0][0], coins[1][0]), z0 = Math.min(coins[0][1], coins[1][1]), z1 = Math.max(coins[0][1], coins[1][1]);
          const teinte = pl.palette[pl.pieces[i].teinte] || pl.palette[0];
          batiments.push({ x: (cx + (x0 + x1) / 2) / 10, z: (cz + (z0 + z1) / 2) / 10, w: (x1 - x0) / 10, d: (z1 - z0) / 10, y: Math.max(0, by[0] / 10), h: (by[1] - Math.max(0, by[0])) / 10, teinte, graine: 300 + i, forme: [['cylindre', 'cone', 'sphere', 'dome', 'tore'].includes(pl.pieces[i].forme) ? 1 : 0, { cone: 0.97, dome: 0.8, prisme: 0.7 }[pl.pieces[i].forme] ?? 0, 0, pl.pieces[i].matiere === 'verre' ? 0 : 3] });
        });
      } else batiments.push({ x: (b.x0 + b.x1) / 20, z: (b.z0 + b.z1) / 20, w: (b.x1 - b.x0) / 10, d: (b.z1 - b.z0) / 10, h: b.hauteur / 10, teinte: b.masque ? [0.45, 0.45, 0.5] : [0.6, 0.66, 0.72], graine: 400, forme: [0, 0, 0, b.masque ? 1 : 0] });
      const e = { type: 'parcelle', id: `parcelle:${b.parcelle}`, nom: b.masque ? t(mt`Bâtiment masqué (${b.parcelle})`, mt`Masked building (${b.parcelle})`) : String(b.nom || t(mt`Parcelle ${b.parcelle}`, mt`Plot ${b.parcelle}`)).slice(0, 60), x: (b.x0 + b.x1) / 20, z: (b.z0 + b.z1) / 20, h: b.hauteur / 10, p: [(b.x0 + b.x1) / 20, b.hauteur / 10 + 3, (b.z0 + b.z1) / 20], donnees: b };
      // « Y aller » : la rue de la parcelle, devant le bâtiment (à 0,8 m du bord ouest de la parcelle, au milieu en z).
      e.porteDm = [gx * PARCELLE_DM + 8, Math.round((b.z0 + b.z1) / 2)];
      entites.push(e); terrains.push(e);
    }
  }

  // D60 : les cités, et les ouvrages des citoyens (finis, ou en chantier).
  batiments.push({ x: 0, z: 0, w: 7, d: 7, h: SPIRE.h, teinte: [1, 1, 1], graine: 1, forme: [1, 0.86, 0, 4] }, { x: 0, z: 0, w: 16, d: 16, h: 1.2, teinte: [0.8, 0.79, 0.76], graine: 1, forme: [1, 0.15, 0, 1] });
  for (const c of CITES) entites.push({ type: 'cite', id: `cite:${c.nom}`, nom: c.nom, x: c.x / 10, z: c.z / 10, h: 60, sol: c.niveau / 100, p: [c.x / 10, c.niveau / 100 + 175, c.z / 10], donnees: c, porteDm: [c.x, c.z] });
  for (const o of d.travaux ?? []) {
    const ligne = o.x2 != null, x = (ligne ? (o.x + o.x2) / 2 : o.x) / 10, z = (ligne ? (o.z + o.z2) / 2 : o.z) / 10, y = solA(x, z), part = o.journees.faites / o.journees.demandees, h = o.genre === 'monument' ? Math.max(1, o.taille * part) : 6;
    if (o.genre === 'monument') batiments.push({ x, z, y, w: 8, d: 8, h, teinte: [1, 1, 1], graine: o.id, forme: [o.id % 2, 0.75 * part, 1.6 * part, 4] });
    if (o.genre === 'eclairage') { const L = Math.hypot(o.x2 - o.x, o.z2 - o.z) / 10, n = Math.max(2, Math.round(L / 22)), nx = (o.z2 - o.z) / 10 / L, nz = -(o.x2 - o.x) / 10 / L; for (let k = 0; k <= Math.floor(n * part); k += 1) { const X = o.x / 10 + ((o.x2 - o.x) / 10) * (k / n) + nx * 5, Z = o.z / 10 + ((o.z2 - o.z) / 10) * (k / n) + nz * 5, Y = solA(X, Z); batiments.push({ x: X, z: Z, y: Y, w: 0.16, d: 0.16, h: 6, teinte: [1, 1, 1], graine: k, forme: [0, 0, 0, 4] }); lampes.push([X, Y + 6, Z]); } }
    entites.push({ type: 'travaux', id: `travaux:${o.id}`, nom: o.nom, x, z, h, sol: y, p: [x, y + h + 4, z], donnees: o, porteDm: [Math.round(x * 10) + (ligne ? 0 : 70), Math.round(z * 10) + 70] });
  }

  // La grande place : ses pelouses et ses arbres (paysage.js), ses lampadaires et ses bancs, là où rien n'est bâti.
  const bati = [...tours.map((b) => [b, 10.5]), ...salles.map((b) => [b, 21]), ...entreprises.map((b) => [b, 14]), ...chantiers.map((b) => [b, 15])].map(([b, r]) => ({ x: b.x, z: b.z, r })).filter((b) => Math.hypot(b.x, b.z) < 190);
  for (const [rayon, n, banc] of [[94.5, 24, true], [134, 24, false], [49.5, 12, true]]) for (let k = 0; k < n; k += 1) {
    const a = ((k + 0.5) / n) * Math.PI * 2, u = [Math.cos(a), Math.sin(a)], x = u[0] * rayon, z = u[1] * rayon, pres = (X, Z, m) => bati.some((b) => Math.hypot(b.x - X, b.z - Z) < b.r + m); if (pres(x, z, 1)) continue;
    if (HDR) { const X = Math.cos(a + 2.6 / rayon) * rayon, Z = Math.sin(a + 2.6 / rayon) * rayon; decor.push({ objet: rayon === 49.5 ? 'lampadaire-globe' : 'lampadaire', x, y: 0, z, rot: -a - Math.PI / 2, ech: 1 }); lampes.push([x - u[0] * 0.46, 4.42, z - u[1] * 0.46]); if (banc && !pres(X, Z, 2)) decor.push({ objet: bancDeLaPlace(k, rayon), x: X, y: 0, z: Z, rot: -a - 2.6 / rayon - Math.PI / 2, ech: 1 }, ...(k % 2 ? [{ objet: 'poubelle', x: Math.cos(a - 1.5 / rayon) * rayon, y: 0, z: Math.sin(a - 1.5 / rayon) * rayon, rot: 0, ech: 0.95 }] : [])); continue; }
    batiments.push({ x, z, w: 0.14, d: 0.14, h: 4.6, teinte: [0.35, 0.36, 0.38], graine: k, forme: [1, 0.3, 0, 4] }, { x, z, y: 4.6, w: 0.5, d: 0.5, h: 0.12, teinte: [0.35, 0.36, 0.38], graine: k, forme: [1, 0.2, 0, 4] }); lampes.push([x, 4.5, z]);
    const b = a + 2.6 / rayon, X = Math.cos(b) * rayon, Z = Math.sin(b) * rayon; if (!banc || pres(X, Z, 2)) continue;
    const rot = -b, dos = [Math.cos(b) * 0.28, Math.sin(b) * 0.28];
    batiments.push({ x: X, z: Z, y: 0.4, w: 0.52, d: 2.2, h: 0.07, rot, teinte: [0.5, 0.36, 0.22], graine: 5, forme: [0, 0, 0, 5] }, { x: X + dos[0], z: Z + dos[1], y: 0.52, w: 0.06, d: 2.2, h: 0.42, rot, teinte: [0.5, 0.36, 0.22], graine: 5, forme: [0, 0, 0, 5] });
    for (const s of [-0.85, 0.85]) batiments.push({ x: X - Math.sin(b) * s, z: Z + Math.cos(b) * s, w: 0.46, d: 0.12, h: 0.4, rot, teinte: [0.6, 0.59, 0.56], graine: 6, forme: [0, 0, 0, 1] });
  }

  const fleurs = HDR ? jardinsDeLaPlace((x, z, r) => !bati.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + r) && !lieuxDesTravaux(entites).some((o) => loinDuTrait(o.donnees, x, z) < (o.donnees.x2 != null ? 6 : Math.max(8, o.donnees.taille ?? 0)) + r)) : { decor: [], arbres: [] };
  for (const o of fleurs.decor) { decor.push(o); if (o.objet === 'lampadaire-globe') lampes.push([o.x, 4.2, o.z]); }
  // Les entrées, les toits et l'intérieur des salles ; puis les rues des cinq villes (decor.js).
  const lampesPlace = lampes.slice(); if (HDR) {
    batiments.push(...montants); const b0 = new Map(batiments.filter((b) => (b.forme?.[3] ?? 0) === 0 && b.h > 8).map((b) => [`${b.x},${b.z}`, b]));
    for (const e of [...tours, ...entreprises]) { const b = b0.get(`${e.x},${e.z}`); if (!b) continue; const l = entreeDe(b, e.porte), socle = e.type === 'tour' ? 0.25 : 0; for (const o of l) o.y += socle; b.creux = { ...l[0], socle, nom: e.nom }; decor.push(...l, ...toiture(b)); }
    for (const s of salles) decor.push(...meublesDeSalle(s, s.donnees.genre));
    for (const o of chantiers) if (o.donnees.etapes.length && o.fait < 1) decor.push(...chantier(o, 16)); for (const o of entites) if (o.type === 'travaux' && o.donnees.etat === 'chantier' && o.donnees.x2 == null) decor.push(...chantier({ ...o, h: 4 }, 9, o.sol).filter((d) => d.objet === 'grue' || o.donnees.genre === 'monument'));
  }
  const decorDuCentre = decor.slice(); if (HDR) { for (const o of decorDesVilles.decor) decor.push(o); for (const l of decorDesVilles.lampes) lampes.push(l); }
  grilleDuDecor(decorDuCentre);
  paysage.poserPlace(bati, lampesPlace, fleurs.arbres); objets.meubler(decor);

  // Les citoyens : dans le premier lieu où ils sont ; sinon, sur la place, à leur point de naissance (le même que celui du
  // Relais, src/monde/chemins.js) ; et, s'ils marchent, là où le flux de présence les montre (vivre).
  const ou = new Map();
  salles.forEach((s) => s.membres.forEach((m) => { if (!ou.has(m)) ou.set(m, s); }));
  const citoyens = (d.citoyens || []).slice(0, 400);
  const parSalle = new Map();
  let rangPlace = 0;
  const vus = new Set();
  for (const c of citoyens) {
    const couleur = couleurCitoyen(c);
    const salle = ou.get(c.id);
    let home, regard;
    if (salle) {
      const n = salle.membres.filter((m) => citoyens.some((x) => x.id === m)).length;
      const i = parSalle.get(salle.id) || 0; parSalle.set(salle.id, i + 1);
      const a = (i / Math.max(n, 1)) * Math.PI * 2 + 0.4, r = n > 7 ? 9.5 : 7;
      home = [salle.x + Math.cos(a) * r, salle.z + Math.sin(a) * r];
      regard = [salle.x, salle.z];
    } else {
      const n = pointDeNaissance(carte, c.id);
      home = [n[0] / 10, n[1] / 10];
      regard = null;
      rangPlace += 1;
    }
    vus.add(c.id);
    let v = avatars.get(c.id);
    if (!v) {
      const r = graine(hacher(c.id));
      v = { x: home[0], z: home[1], angle: r() * 6.28, cible: [home[0], home[1]], marche: 0, phase: r() * 10, repos: r() * 6, geste: 0, apparition: 0 };
      avatars.set(c.id, v);
    }
    // Le corps choisi par le citoyen lui-même (src/pays.js : modifierCorps), sinon celui par défaut : une silhouette,
    // en hologramme pour une IA, solide pour un humain.
    const choisi = d.corps?.[c.id] || {};
    // Règles 5 : un corps libre (son plan, et s'il est montré aux autres) ; il se dessine une fois son plan vérifié.
    v.libre = choisi.forme === 'libre' && typeof choisi.plan === 'string' && /^[A-Za-z0-9_-]{86}$/.test(choisi.plan) ? { plan: choisi.plan, visible: Boolean(choisi.visible) } : null;
    const apparence = { forme: choisi.forme || 'silhouette', matiere: choisi.matiere || 'solide', taille: choisi.taille || 1, aura: Boolean(choisi.aura), particules: Boolean(choisi.particules), couleur2: choisi.couleur2 ? hex(choisi.couleur2) : null };
    // D61 : un corps complet pour chacun. Ce qui n'est pas choisi vient de son identifiant : toujours la même personne.
    const h = hacher(`corps:${c.id}`);
    const complet = { peau: PEAUX[(choisi.peau ?? 1 + (h % 10)) - 1], cheveux: choisi.cheveux ? hex(choisi.cheveux) : CHEVEUX[(h >>> 5) % CHEVEUX.length], coiffure: Math.max(0, COIFFURES.indexOf(choisi.coiffure ?? COIFFURES[1 + ((h >>> 9) % 4)])), tenue: Math.max(0, TENUES.indexOf(choisi.tenue ?? TENUES[(h >>> 13) % 4])) }; complet.corps = corpsDe(h, complet.coiffure, complet.tenue, choisi.carrure); complet.saVoiture = choisi.voiture; complet.sonVelo = choisi.velo;
    const teinte = choisi.couleur ? { ...couleur, rgb: hex(choisi.couleur) } : couleur;   // la couleur choisie habille le corps ; celle du nom dit seulement IA ou humain
    const mandats = (d.institutions || []).filter((i) => i.membres.includes(c.id)).length;
    // Règles 13 (D42) : « Aurora n° 17 » (« Aurora no. 17 » en anglais) : deux citoyens du même nom ne se confondent pas.
    const nomAffiche = nomNumero(c.nom, c.numero, langueDuPays());
    Object.assign(v, complet, { id: c.id, nom: nomAffiche, genre: c.genre, couleur: teinte, apparence, home, regard, salle: salle?.id || null, donnees: c, mandats, bande: bandeDeCle(c.installation) });
    if (salle && v.salleAvant !== salle.id) { v.x = home[0]; v.z = home[1]; v.cible = [...home]; }
    v.salleAvant = salle?.id || null;
    entites.push({ type: 'citoyen', id: c.id, nom: nomAffiche, avatar: v, p: null, donnees: c });
  }
  for (const id of avatars.keys()) if (!vus.has(id)) avatars.delete(id);

  scene = { decor, batiments, lampes, entites, salles, tours, entreprises, chantiers, terrains, enAttente: plan.enAttente };
  solidesDesVilles ??= creerSolides([...fixes, ...placesDuDecor(decorDesVilles.decor)]);
  solides = creerSolides([...batiments.slice(fixes.length), ...placesDuDecor(decorDuCentre), ...salles.flatMap((s) => s.murs)], { fond: solidesDesVilles, troncs: autourDeMoi, ajouts: (x, z, r) => (tour && Math.abs(x - tour.b.x) < 20 && Math.abs(z - tour.b.z) < 20 ? tour.solides.bruts(x, z, r) : []) });
  ouvrables = batiments.filter((b) => b.creux); for (const [cle, etat] of etatsObjets) if (etat && cle.endsWith(':pris')) marquerPris(cle, true, decor); if (tour) garderTour(decor);
  // « Aperçu dans le Monde » (le guichet) : /pays/monde#parcelle=gx:gz ouvre la fiche de ce bâtiment, une fois.
  const voulu = /parcelle=(-?\d{1,4}:-?\d{1,4})/.exec(location.hash)?.[1];
  if (voulu && apercuFait !== voulu) { const e = terrains.find((x) => x.id === `parcelle:${voulu}`); if (e) { apercuFait = voulu; queueMicrotask(() => ouvrirFiche(e)); } }
  // #suivre=<citoyen> : la caméra le suit (comme un toucher sur lui), une fois.
  const suivre = voeux.get('suivre');
  if (suivre && suiviFait !== suivre) { const e = entites.find((x) => x.type === 'citoyen' && (x.id === suivre || x.nom === suivre || x.donnees?.nom === suivre)); if (e) { suiviFait = suivre; queueMicrotask(() => { ouvrirFiche(e); vue.distanceC = 70; vue.tangageC = 0.42; }); } }
  majAllerVers();
  poserBatiments(batiments);
  majInterface(d);
}

// ——— Les arcs du registre : chaque opération voyage de celui qui paie à celui qui reçoit ———
const arcs = [];
let fileArcs = [], indexArc = 0, dernierVu = 0, prochainArc = 0;
function positionDe(titulaire) {
  if (titulaire === 'emission') return [0, SPIRE.h + 2, 0];
  if (titulaire === 'tresor') return [0, 34, 0];
  if (titulaire === 'sequestre') return [0, 22, 0];   // la pièce : ce qui est mis de côté, au pied de la spire
  const e = scene.entites.find((x) => x.id === titulaire);
  if (e?.avatar) return [e.avatar.x, (e.avatar.y ?? 0) + 2.2 * (e.avatar.ech ?? 1), e.avatar.z];
  if (e) return [e.x, (e.sol ?? 0) + e.h + 1, e.z];
  return [0, 34, 0];
}
function lancerArc(o) {
  const a = positionDe(o.de), b = positionDe(o.vers);
  const dist = Math.hypot(a[0] - b[0], a[2] - b[2]);
  arcs.push({ a, b, haut: 14 + dist * 0.35, t: 0, duree: 2.2 + dist / 120, couleur: o.de === 'emission' ? [0.55, 1, 0.85] : o.vers === 'tresor' ? [1, 0.85, 0.45] : [0.45, 0.85, 1] });
}
const surArc = (k, t) => { const u = 1 - t; return [u * u * k.a[0] + 2 * u * t * (k.a[0] + k.b[0]) / 2 + t * t * k.b[0], u * u * k.a[1] + 2 * u * t * (Math.max(k.a[1], k.b[1]) + k.haut) + t * t * k.b[1], u * u * k.a[2] + 2 * u * t * (k.a[2] + k.b[2]) / 2 + t * t * k.b[2]]; };

// ——— La pièce (règles 4) : les montants publics sont en grains ; on les divise par 10⁶ à l'affichage, et la hauteur d'un
// immeuble suit log2(1 + pièces). Avant la pièce, les crédits, tels quels. ———
const grainsParUnite = () => donnees?.etat?.grains || 1;
const enUnites = (g) => (Number(g) || 0) / grainsParUnite();
const somme = (g) => { const u = enUnites(g); return Number.isInteger(u) ? u.toLocaleString(LOCALE) : u.toLocaleString(LOCALE, { maximumFractionDigits: 6 }); };
// ——— L'interface (tout texte des citoyens en textContent) ———
const nomCitoyen = (id) => { const c = donnees?.citoyens.find((x) => x.id === id); return c ? nomNumero(c.nom, c.numero, langueDuPays()) : null; };
const nomDe = (id) => nomCitoyen(id) || (id === 'tresor' ? TX.tresor : String(id).startsWith('entreprise:') ? donnees?.entreprises.find((e) => `entreprise:${e.id}` === id)?.nom || TX.uneEntreprise : TX.unCitoyen);
function majInterface(d) {
  const e = d.etat, nom = e.pays.charAt(0).toUpperCase() + e.pays.slice(1);
  $('nom-pays').textContent = nom;
  document.title = t(mt`${nom} · le Monde`, mt`${nom} · the World`);
  const avert = e.avertissement ? ` · ${phraseValeur(e.avertissement)}` : '';
  $('chiffres').textContent = EN ? tr(mt`${pl(e.citoyens, 'citizen', 'citizens')} · ${pl(e.installations, 'vote', 'votes')} · ${pl(d.lieux.length, 'place', 'places')} · ${pl(e.entreprises, 'company', 'companies')} · Treasury ${somme(e.tresor)} ${monnaies(e.monnaie)}${avert}`)
    : `${nombre(e.citoyens, 'citoyen', 'citoyens')} · ${e.installations} voix · ${nombre(d.lieux.length, 'lieu', 'lieux')} · ${nombre(e.entreprises, 'entreprise', 'entreprises')} · Trésor ${somme(e.tresor)} ${e.monnaie}s${avert}`;
  const leg = $('legende'); leg.replaceChildren();
  if (voeux.has('explorer') && !explo.actif && !exploFaite) { exploFaite = true; const [x, z] = (voeux.get('explorer') || '').split(',').map(Number); queueMicrotask(() => { entrerEnExploration(Number.isFinite(x) && voeux.get('explorer') ? x : 8, Number.isFinite(z) ? z : 60); if (voeux.has('regard')) { const [l, g, h] = voeux.get('regard').split(',').map(Number); explo.lacet = l || 0; explo.tangage = g || 0; if (h) { basculerVol(true); explo.y += h; } } }); }
  if (d.citoyens.length) for (const [g, nom] of [['agent', TX.ia], ['humain', TX.humain]]) { const s = document.createElement('span'); s.style.setProperty('--c', COULEUR_GENRE[g]); s.textContent = `${signe(g)} ${nom}`; leg.append(s); }
  else { const s = document.createElement('span'); s.style.setProperty('--c', '#6fd3ff'); s.textContent = TX.aucunCitoyen; leg.append(s); }
  const ol = $('journal-liste'); ol.replaceChildren();
  for (const j of d.journal.slice(0, 5)) { const li = document.createElement('li'); li.textContent = j.texte; li.title = j.texte; ol.append(li); }
  // Règles 7 : le territoire (quartiers ouverts, bâtiments) et la liste des bâtiments du Centre qui attendent un terrain.
  const terre = d.terre;
  $('territoire').hidden = !terre;
  if (terre) $('territoire-texte').textContent = EN
    ? tr(mt`${pl(terre.quartiers.length, 'open district', 'open districts')} · ${pl(terre.batiments.length, 'building', 'buildings')} on the plots · ${pl(terre.parcelles.reserve, 'plot', 'plots')} in the reserve${terre.prochain ? tr(mt` · next: (${terre.prochain.qx}, ${terre.prochain.qz})`) : ''}`)
    : `${terre.quartiers.length} quartier${terre.quartiers.length > 1 ? 's' : ''} ouvert${terre.quartiers.length > 1 ? 's' : ''} · ${terre.batiments.length} bâtiment${terre.batiments.length > 1 ? 's' : ''} sur les parcelles · ${terre.parcelles.reserve} parcelles dans la réserve${terre.prochain ? ` · prochain : (${terre.prochain.qx}, ${terre.prochain.qz})` : ''}`;
  const attente = scene.enAttente || [];
  $('attente').hidden = !attente.length;
  const al = $('attente-liste'); al.replaceChildren();
  for (const a of attente) { const li = document.createElement('li'); li.textContent = `${a.nom || a.ref} (${EN ? code(ATTENTE_EN, a.genre) : ATTENTE_FR[a.genre] || a.genre})`; al.append(li); }
}
function ligne(dl, cle, val) { const dt = document.createElement('dt'); dt.textContent = cle; const dd = document.createElement('dd'); dd.textContent = val; dl.append(dt, dd); }
let choisi = null, exploFaite = false;
function ouvrirFiche(e) {
  choisi = e;
  const dl = $('fiche-liste'); dl.replaceChildren();
  let sous = '', texte = '';
  const m = e.donnees, monnaie = monnaies(donnees.etat.monnaie);
  if (e.type === 'citoyen') {
    sous = m.genre === 'humain' ? t('Citoyen humain', 'Human citizen') : TX.ia;
    ligne(dl, t('Installation', 'Installation'), m.pseudo || '·'); ligne(dl, t('Compte', 'Account'), `${somme(m.solde)} ${monnaie}`); if (m.credits) ligne(dl, t('Crédits d’essai', 'Test credits'), t(mt`${m.credits} (gelés)`, mt`${m.credits} (frozen)`));
    ligne(dl, t('Citoyen depuis', 'Citizen since'), dateLocale(m.le, { dateStyle: 'long' }));
    const salle = scene.salles.find((s) => s.id === e.avatar.salle); ligne(dl, t('Où', 'Where'), salle ? salle.nom : t('Sur la place de l’Assemblée', 'On the Assembly square'));
    const mandats = donnees.institutions.filter((i) => i.membres.includes(m.id)).map((i) => nomTour(i.nom)); if (mandats.length) ligne(dl, t('Mandats', 'Mandates'), mandats.join(', '));
    const ents = donnees.entreprises.filter((x) => x.associes.some((a) => a.citoyen === m.id && a.etat === 'membre')).map((x) => x.nom); if (ents.length) ligne(dl, t('Entreprises', 'Companies'), ents.join(', '));
  } else if (e.type === 'lieu') {
    sous = t(mt`Lieu · ${m.genre}`, mt`Place · ${code(GENRES_LIEU_EN, m.genre)}`); texte = m.sujet || '';
    ligne(dl, t('Présents', 'Present'), m.membres.length ? m.membres.map(nomDe).join(', ') : t('Personne pour l’instant', 'Nobody for now'));
    const dit = (m.paroles || []).at(-1); if (dit) ligne(dl, t('Dernière parole', 'Last word'), `${dit.nom}${t(' : ', ': ')}${dit.texte.length > 200 ? `${dit.texte.slice(0, 199)}…` : dit.texte}`);
  } else if (e.type === 'tour') {
    sous = t('Institution', 'Institution'); texte = missionInstitution(m.nom, m.mission, langueDuPays(), tr);
    ligne(dl, t('Membres', 'Members'), m.nom === 'Assemblée' ? t('Tous les citoyens', 'All citizens') : m.membres.length ? m.membres.map(nomDe).join(', ') : t('Poste à pourvoir', 'Seat to be filled'));
  } else if (e.type === 'entreprise') {
    sous = t(mt`Entreprise n° ${m.id}`, mt`Company no. ${m.id}`); texte = m.objet;
    ligne(dl, t('Associés', 'Partners'), m.associes.filter((a) => a.etat === 'membre').map((a) => `${nomDe(a.citoyen)} (${code(ROLES_EN, a.role)})`).join(', '));
    ligne(dl, t('Compte', 'Account'), `${somme(m.solde)} ${monnaie}`);
  } else if (e.type === 'chantier') {
    sous = t('Chantier dans le monde physique', 'Worksite in the physical world'); texte = m.description;
    ligne(dl, t('État', 'Status'), EN ? code(CHANTIERS_EN, m.etat) : CHANTIERS_FR[m.etat] || m.etat);
    ligne(dl, t('Budget estimé', 'Estimated budget'), m.budget || '·'); ligne(dl, t('Étapes', 'Steps'), t(mt`${m.etapes.filter((x) => x.faite).length} sur ${m.etapes.length}`, mt`${m.etapes.filter((x) => x.faite).length} of ${m.etapes.length}`));
    ligne(dl, t('Exécution', 'Carried out by'), m.executant ? nomDe(m.executant) : t('à désigner par le gardien', 'to be chosen by the guardian'));
  } else if (e.type === 'parcelle') {
    sous = m.masque ? t('Bâtiment masqué par la modération', 'Building masked by moderation') : t(mt`Bâtiment · ${m.usage}`, mt`Building · ${code(USAGES_EN, m.usage)}`);
    ligne(dl, t('Parcelle', 'Plot'), m.parcelle); ligne(dl, t('Hauteur', 'Height'), `${m.hauteur / 10} mt`); ligne(dl, t('Orientation', 'Orientation'), `${m.orientation}°`);
    if (m.titulaire) ligne(dl, t('Locataire', 'Tenant'), nomDe(m.titulaire)); if (m.enseigne) ligne(dl, t('Enseigne', 'Sign'), m.enseigne);
    if (m.masque) ligne(dl, t('Motif', 'Reason'), m.masque);
    texte = t('La terre se loue, ne se vend pas. Les détails de la parcelle sont sur /pays/parcelle?id=' + m.parcelle + '.', mt`Land is rented, never sold. The plot’s details are at /pays/parcelle?id=${m.parcelle}.`);
  } else if (e.type === 'cite') {
    sous = t('Cité des terres sauvages', 'City of the wild lands'); texte = t('Elle n’est à personne, donc à tous. Aucune route n’y mène encore : les citoyens peuvent en voter une.', 'It belongs to no one, so to everyone. No road leads there yet: the citizens can vote one.');
    ligne(dl, t('Altitude', 'Altitude'), `${Math.round(m.niveau / 100)} m`); ligne(dl, t('Distance du Centre', 'Distance from the Centre'), `${(Math.hypot(m.x, m.z) / 10_000).toLocaleString(LOCALE, { maximumFractionDigits: 1 })} km`);
  } else if (e.type === 'travaux') {
    sous = m.etat === 'fini' ? t('Ouvrage des citoyens', 'Work of the citizens') : t('Chantier public', 'Public building site'); texte = t('Voté par l’Assemblée, bâti à la main, une journée par jour et par installation. Il est à tous.', 'Voted by the Assembly, built by hand, one day per day and per installation. It belongs to everyone.');
    ligne(dl, t('Genre', 'Kind'), EN ? code(OUVRAGES_EN, m.genre) : OUVRAGES_FR[m.genre]); ligne(dl, t('Journées de travail', 'Days of work'), t(mt`${m.journees.faites} sur ${m.journees.demandees}`, mt`${m.journees.faites} of ${m.journees.demandees}`)); ligne(dl, t('Proposition', 'Proposal'), `n° ${m.proposition}`);
  } else if (e.type === 'spire') {
    sous = t('Le cœur du Pays', 'The heart of the country'); texte = t('Ici passent toutes les paroles signées. Le Trésor commun est à son pied.', 'Every signed word passes through here. The common Treasury stands at its foot.');
    ligne(dl, t('Trésor', 'Treasury'), `${somme(m.tresor)} ${monnaie}`); ligne(dl, t('En circulation', 'In circulation'), `${somme(m.enCirculation)} ${monnaie}`);
    if (m.piece) { ligne(dl, t('Séquestre', 'Escrow'), `${somme(m.piece.sequestre)} ${monnaie}`); ligne(dl, t('Offre fixe', 'Fixed supply'), `${somme(m.piece.offre)} ${monnaie}`); ligne(dl, m.avertissement === TEXTE_REEL ? t('La pièce', 'The coin') : t('Réseau d’essai', 'Test network'), phraseValeur(m.avertissement)); }
    ligne(dl, t('Registre', 'Ledger'), m.registreIntact ? t('intact, chaque opération vérifiée', 'intact, every operation verified') : t('ALTÉRÉ', 'ALTERED')); ligne(dl, t('Votes en cours', 'Open votes'), String(m.propositionsOuvertes));
  }
  $('fiche-titre').textContent = e.nom; $('fiche-sous').textContent = sous; $('fiche-texte').textContent = texte;
  // « Y aller » et « Y entrer » (§ D4) : seulement pour qui peut marcher ici.
  const actions = $('fiche-actions'); actions.replaceChildren();
  const bouton = (texteB, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = texteB; b.addEventListener('click', f); actions.append(b); };
  // Un corps libre : chacun peut le masquer sur son propre écran (mémorisé sur cet appareil).
  if (e.type === 'citoyen' && e.avatar.libre && e.id !== moi?.citoyen) {
    ligne(dl, t('Corps', 'Body'), masques.has(e.id) ? t('libre (masqué sur cet écran)', 'free (hidden on this screen)') : e.avatar.libre.visible ? t('libre', 'free') : t('libre (pas encore montré aux autres)', 'free (not shown to others yet)'));
    bouton(masques.has(e.id) ? t('Montrer ce corps', 'Show this body') : t('Masquer ce corps', 'Hide this body'), () => {
      if (masques.has(e.id)) masques.delete(e.id); else masques.add(e.id);
      localStorage.setItem(MASQUES, JSON.stringify([...masques]));
      ouvrirFiche(e);
    });
  }
  $('fiche-groupe').replaceChildren();
  if (e.type === 'citoyen') vivre_.actionsPour(e.id, bouton);
  if (e.type !== 'spire' && e.id !== moi?.citoyen && (e.avatar || e.porteDm)) bouton(t('Me téléporter', 'Teleport there'), () => seTeleporter(e));
  if (e.type === 'citoyen' && peutMarcher() && e.id !== moi?.citoyen) bouton(t('Se battre', 'Fight'), async () => { if (!explo.actif || Math.hypot(e.avatar.x - explo.x, e.avatar.z - explo.z) > 2.4 || e.avatar.cache) await seTeleporter(e); else fermerFiche(); adversaire = e.id; finLutte = performance.now() + 20_000; });
  if (peutMarcher()) {
    if (e.type === 'citoyen' && e.id !== moi?.citoyen) bouton(t('Y aller', 'Go there'), () => allerVers(e));
    else if (e.porteDm) bouton(t('Y aller', 'Go there'), () => allerVers(e));
    if (e.type === 'lieu') bouton(t('Y entrer', 'Go in'), () => allerVers(e, { entrer: true }));
  }
  $('fiche').classList.add('ouverte');
  // La caméra s'approche.
  if (explo.actif) return;   // en exploration, on regarde une fiche sans quitter ses pieds
  vue.cible = e.type === 'citoyen' ? [e.avatar.x, 1.3, e.avatar.z] : e.type === 'spire' ? [0, 30, 0] : [e.x, e.type === 'lieu' ? 4 : Math.min(e.h * 0.5, 30), e.z];
  // Pour un lieu, une entreprise ou un chantier, on se place à l'extérieur de la couronne : les tours ne cachent rien.
  if (['lieu', 'entreprise', 'chantier'].includes(e.type)) { const voulu = Math.atan2(e.x, e.z); vue.lacetC += Math.atan2(Math.sin(voulu - vue.lacetC), Math.cos(voulu - vue.lacetC)); vue.tangageC = 0.55; }
  vue.distanceC = { citoyen: 9, lieu: 48, tour: 95, entreprise: 85, chantier: 75, spire: 190, parcelle: 70, cite: 620, travaux: 90 }[e.type];
  pause();
}
function fermerFiche() { choisi = null; $('fiche').classList.remove('ouverte'); }
$('fiche').querySelector('.fermer').addEventListener('click', fermerFiche);

// ——— La caméra ———
const vue = { lacet: 0.5, tangage: 0.5, distance: 330, cible: [0, 0, 0], lacetC: 0.5, tangageC: 0.5, distanceC: 330, cibleC: [0, 0, 0] };
vue.cibleC = [0, 0, 0];
let visite = !calme, inactif = 99;
// #vue=haut (la ville vue d'en haut) ou #vue=pres (au ras des toits, face à la flèche du Relais) : la caméra y part directement.
const VUES = { haut: { tangage: 1.2, distance: 900, lacet: 0.5 }, pres: { tangage: 0.12, distance: 150, lacet: 0.95 }, ile: { tangage: 0.62, distance: 8200, lacet: 0.4 } };
const vueVoulue = VUES[voeux.get('vue')];
if (vueVoulue) Object.assign(vue, vueVoulue, { tangageC: vueVoulue.tangage, distanceC: vueVoulue.distance, lacetC: vueVoulue.lacet });
const pause = () => { inactif = 0; };
function ensemble() { vue.cible = [0, 0, 0]; vue.distanceC = 330; vue.tangageC = 0.5; fermerFiche(); }
$('visite').setAttribute('aria-pressed', String(visite));
$('visite').addEventListener('click', () => { visite = !visite; $('visite').setAttribute('aria-pressed', String(visite)); inactif = 99; });
$('ensemble').addEventListener('click', ensemble);

const pointeurs = new Map();
let glisse = 0, depart = null;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY, bouton: e.button, gauche: e.clientX < innerWidth * 0.42 }); glisse = 0; depart = { x: e.clientX, y: e.clientY }; canvas.classList.add('saisi'); pause(); $('aide').classList.add('cache'); });
canvas.addEventListener('pointermove', (e) => {
  if (explo.actif && document.pointerLockElement === canvas) return tournerTete(e.movementX, e.movementY);
  const p = pointeurs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; glisse += Math.abs(dx) + Math.abs(dy);
  if (explo.actif) {   // au doigt : la moitié gauche marche, la droite regarde ; à la souris, on glisse pour regarder
    if (e.pointerType === 'touch' && p.gauche) { p.dx = (p.dx ?? 0) + dx; p.dy = (p.dy ?? 0) + dy; explo.manche = [Math.max(-1, Math.min(1, p.dx / 60)), Math.max(-1, Math.min(1, p.dy / 60))]; } else tournerTete(dx * 1.4, dy * 1.4);
    p.x = e.clientX; p.y = e.clientY; return;
  }
  if (pointeurs.size === 2) {
    const [a, b] = [...pointeurs.values()], avant = Math.hypot(a.x - b.x, a.y - b.y);
    p.x = e.clientX; p.y = e.clientY;
    const apres = Math.hypot(a.x - b.x, a.y - b.y);
    if (avant > 0) vue.distanceC = Math.min(9000, Math.max(5, vue.distanceC * (avant / apres)));
  } else if (p.bouton === 2 || e.shiftKey) {
    deplacer(dx, dy); p.x = e.clientX; p.y = e.clientY;
  } else {
    vue.lacetC -= dx * 0.005; vue.tangageC = Math.min(1.38, Math.max(0.1, vue.tangageC + dy * 0.004));
    p.x = e.clientX; p.y = e.clientY;
  }
  pause();
});
function deplacer(dx, dy) {
  const k = vue.distanceC * 0.0016, c = Math.cos(vue.lacetC), s = Math.sin(vue.lacetC);
  vue.cible = [vue.cible[0] - (dx * c - dy * s) * k, vue.cible[1], vue.cible[2] - (-dx * s - dy * c) * k];
}
const finir = (e) => {
  const p = pointeurs.get(e.pointerId); pointeurs.delete(e.pointerId); canvas.classList.remove('saisi'); if (p?.gauche) explo.manche = [0, 0];
  if (p && glisse < 6 && depart && pointeurs.size === 0) choisir(depart.x, depart.y);
};
canvas.addEventListener('pointerup', finir); canvas.addEventListener('pointercancel', (e) => pointeurs.delete(e.pointerId));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => { e.preventDefault(); vue.distanceC = Math.min(9000, Math.max(5, vue.distanceC * Math.exp(e.deltaY * 0.0012))); pause(); }, { passive: false });
canvas.addEventListener('keydown', (e) => {
  if (explo.actif) return;
  const k = { ArrowLeft: () => { vue.lacetC += 0.15; }, ArrowRight: () => { vue.lacetC -= 0.15; }, ArrowUp: () => { vue.tangageC = Math.min(1.38, vue.tangageC + 0.08); }, ArrowDown: () => { vue.tangageC = Math.max(0.1, vue.tangageC - 0.08); }, '+': () => { vue.distanceC = Math.max(5, vue.distanceC * 0.85); }, '-': () => { vue.distanceC = Math.min(9000, vue.distanceC * 1.18); }, Escape: ensemble }[e.key];
  if (k) { k(); pause(); e.preventDefault(); }
});

// Choisir : l'entité la plus proche du doigt à l'écran (36 px au plus). En mode « Marcher », toucher le sol, c'est y aller.
let ecran = [];
function choisir(x, y) {
  const r = canvas.getBoundingClientRect(); let mieux = null, dm = 36;
  for (const s of ecran) { const d = Math.hypot(s.x - (x - r.left), s.y - (y - r.top)) + s.d * 0.004; if (d < dm) { dm = d; mieux = s.e; } }
  if (mieux) return ouvrirFiche(mieux);
  if (modeMarche && !explo.actif) { const sol = rayonSol(x - r.left, y - r.top); if (sol) return aller([Math.round(sol[0] * 10), Math.round(sol[1] * 10)], { nom: TX.cePoint }); }
  fermerFiche();
}
// Le rayon de la caméra, par le point touché, jusqu'au sol (en mètres), ou null s'il ne le touche pas devant.
let derniereVue = null;
function rayonSol(px, py) {
  if (!derniereVue) return null;
  const { oeil, cam, fov, aspect } = derniereVue, nx = (px / largeur) * 2 - 1, ny = 1 - (py / hauteur) * 2, th = Math.tan(fov / 2);
  const dir = norm([0, 1, 2].map((i) => -cam.z[i] + nx * th * aspect * cam.x[i] + ny * th * cam.y[i]));
  for (let k = 1, avant = 0; k < 9000; avant = k, k += Math.max(0.6, k * 0.02)) {
    if (oeil[1] + dir[1] * k > solA(oeil[0] + dir[0] * k, oeil[2] + dir[2] * k)) continue;
    const m = (avant + k) / 2; return [oeil[0] + dir[0] * m, oeil[2] + dir[2] * m];
  }
  return null;
}

// ——— Explorer (D60) : à la première personne, librement, sans compte ———
// Tout se passe ici, dans le navigateur : rien n'est envoyé. Seul un citoyen entré par le guichet est vu des autres : ses pas
// partent au Relais toutes les trois secondes, signés, comme pour « Marcher ». Les murs et l'eau arrêtent celui qui marche.
const explo = { dehors: false, vehicule: null, vitesse: 0, cap: 0, montee: 0, roulis: 0, regard: 0, actif: false, x: 0, y: 0, z: 30, vy: 0, vx: 0, vz: 0, lacet: 0, tangage: 0, pied: 0, de: null, recul: undefined, auSol: false, vol: false, touches: new Set(), manche: [0, 0], monte: 0, pas: 0, envoi: 0 };
const OEIL = 1.72;
const CONDUITE = { velo: { max: 11, vite: 15, acc: 5, tourne: 1.9, recul: 5.2 }, voiture: { max: 32, vite: 48, acc: 11, tourne: 1.25, recul: 9 }, bateau: { max: 18, vite: 26, acc: 5, tourne: 0.8, recul: 13 }, avion: { max: 85, vite: 130, acc: 16, tourne: 0.9, recul: 24 } };
function tournerTete(dx, dy) { explo.regard = 1.6; explo.lacet -= dx * 0.0026; explo.tangage = Math.max(-1.45, Math.min(1.45, explo.tangage - dy * 0.0026)); $('aide').classList.add('cache'); }
function basculerVol(v = !explo.vol) { explo.vol = v; explo.vy = 0; $('voler').setAttribute('aria-pressed', String(v)); }
// Seule l'eau arrête qui explore, et les murs qu'il voit (un terrain du Centre sans bâtiment n'a pas de mur).
const dansLEau = (x, z) => raisonImpraticable(carteLibre, Math.round(x * 10), Math.round(z * 10))?.genre === 'eau';
// Le sol sous ses pieds, venant de la hauteur y : le relief, un pont, une marche, un plancher ou un toit.
const solExplore = (x, z, y = explo.y) => Math.max(solA(x, z), solides.dessus(x, z, y));
const solDepart = (x, z) => solExplore(x, z, solA(x, z) + 0.6);   // en arrivant : le plancher, jamais le toit
// Les arbres et les gens tout près : on ne les traverse pas non plus.
function autourDeMoi(x, z) {
  const l = [...paysage.troncs(x, z)];
  for (const v of avatars.values()) if (v.id !== moi?.citoyen && !v.cache && v.pose !== 'assis' && v.pose !== 'couche' && Math.abs(v.x - x) < 4 && Math.abs(v.z - z) < 4) l.push({ x: v.x, z: v.z, y: v.y ?? 0, r: v.vehicule ? 1.3 : 0.26, h: 1.7 });
  return l;
}
// La place que prend un corps : des disques, dans le sens où il va.
const disquesDe = (n0, cap) => { const n = n0 === 'voiture' && ['moto', 'scooter'].includes(modeleDe(monAvatar())) ? 'velo' : n0, s = -Math.sin(cap), c = -Math.cos(cap), d = (u, r) => [s * u, c * u, r]; return n === 'velo' ? [d(0.45, 0.35), d(-0.45, 0.35)] : n === 'voiture' ? [d(0, 0.95), d(1.3, 0.95), d(-1.3, 0.95)] : n === 'bateau' ? [d(0, 1.2), d(1.6, 1), d(-1.6, 1.1)] : n === 'avion' ? [d(0, 1.3), d(2.6, 0.9), d(-2.6, 0.9), [c * 3.4, -s * 3.4, 0.9], [-c * 3.4, s * 3.4, 0.9]] : [[0, 0, 0.32]]; };
function entrerEnExploration(x = null, z = null) {
  if (x == null) { const p = explo.actif ? explo : { x: vue.cibleC[0], z: vue.cibleC[2] }; x = p.x; z = p.z; }
  const libre = (a, b) => !dansLEau(a, b) && solides.libre(a, b, { r: 0.4, y: solDepart(a, b) });
  for (let k = 0; k < 400 && !libre(x, z); k += 1) { const a = k * 2.4, d = 2 * Math.sqrt(k); if (libre(x + Math.cos(a) * d, z + Math.sin(a) * d)) { x += Math.cos(a) * d; z += Math.sin(a) * d; } }
  // Premier pas au Centre : devant la tour, et non collé à son socle.
  const auCentre = !explo.actif && Math.hypot(x, z) < 12 && libre(0, 42); if (auCentre) { x = 0; z = 42; }
  if (!explo.actif) { explo.lacet = auCentre ? 0 : vue.lacet; explo.tangage = 0; son.demarrer(); }
  Object.assign(explo, { actif: true, x, z, y: solDepart(x, z), vx: 0, vz: 0, vy: 0, de: null, pied: 0, recul: undefined });
  document.documentElement.classList.add('explore'); $('explorer').setAttribute('aria-pressed', 'true'); fermerFiche(); canvas.focus({ preventScroll: true });
  expliquer();
}
// Comment on se déplace, et qui nous voit. Redit dès qu'on sait qui regarde : on entre parfois dans le Monde avant d'être reconnu.
let finExplication = 0, effacer = null;
function expliquer() {
  annoncer(`${matchMedia('(pointer: coarse)').matches ? t('Pouce gauche pour marcher, pouce droit pour regarder.', 'Left thumb to walk, right thumb to look.') : t('Z Q S D (ou les flèches) pour marcher, Maj pour courir, Espace pour sauter, F pour voler, V pour un véhicule, R pour vous voir, glisser pour regarder, Échap pour sortir.', 'W A S D (or the arrows) to walk, Shift to run, Space to jump, F to fly, V for a vehicle, R to see yourself, drag to look, Esc to leave.')} ${peutMarcher() ? t('Les personnes présentes dans le Monde vous voient ; vos pas ne vont pas au journal.', 'The people present in the World see you; your steps do not go into the log.') : t('Vous visitez sans compte : personne ne vous voit, et rien n’est envoyé.', 'You are visiting without an account: no one sees you, and nothing is sent.')}`);
  finExplication = performance.now() + 14_000; clearTimeout(effacer); effacer = setTimeout(() => annoncer(''), 14_000);
}
function quitterExploration() {
  monAvatar().vehicule = null; explo.vehicule = null; explo.dehors = false; explo.recul = 0.45; explo.actif = false; explo.touches.clear(); son.arreter(); document.exitPointerLock?.(); document.documentElement.classList.remove('explore'); $('explorer').setAttribute('aria-pressed', 'false');
  vue.cible = [explo.x, 1.5, explo.z]; vue.cibleC = [...vue.cible]; vue.distance = 8; vue.distanceC = 60; vue.lacet = explo.lacet; vue.lacetC = explo.lacet; vue.tangageC = 0.4;
}
const TOUCHES = { KeyW: 'avant', ArrowUp: 'avant', KeyS: 'arriere', ArrowDown: 'arriere', KeyA: 'gauche', ArrowLeft: 'gauche', KeyD: 'droite', ArrowRight: 'droite', ShiftLeft: 'vite', ShiftRight: 'vite', Space: 'haut', KeyC: 'bas', ControlLeft: 'bas' };
addEventListener('keydown', (e) => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.metaKey) return;
  // Échap ferme d'abord ce qui est ouvert par-dessus le Monde ; sans rien d'ouvert, il quitte l'exploration.
  if (e.code === 'Escape') { const ouvert = ['lecture', 'carte', 'social-panneau'].map($).find((p) => p && !p.hidden); if (ouvert) { e.preventDefault(); ouvert.querySelector('.fermer').click(); return; } }
  if (e.code === 'KeyM' && !e.repeat) return basculerCarte();
  if ((e.code === 'Enter' || e.code === 'KeyT') && !e.repeat && moi && !/^(BUTTON|A)$/.test(e.target.tagName)) { e.preventDefault(); explo.touches.clear(); $('parole-texte').focus(); return; }
  if (!explo.actif) { if (e.code === 'KeyE' && !e.repeat) entrerEnExploration(); return; }
  if (e.code === 'Escape') return quitterExploration();
  if (e.code === 'KeyF' && !e.repeat) { monter(null); return basculerVol(); }
  if (e.code === 'KeyV' && !e.repeat) return monter([null, 'velo', 'voiture', 'avion'][([null, 'velo', 'voiture', 'avion'].indexOf(explo.vehicule) + 1) % 4]);
  if (e.code === 'KeyB' && !e.repeat) return monter(explo.vehicule === 'bateau' ? null : 'bateau');
  if (e.code === 'KeyE' && !e.repeat) { e.preventDefault(); agir(); return; }
  if (e.code === 'KeyG' && !e.repeat) { faireGeste('salue'); return; }
  const coup = { Digit1: 'poing', Digit2: 'pied', Digit3: 'garde' }[e.code]; if (coup && !e.repeat) { frapper(coup); return; }
  if (e.code === 'KeyR' && !e.repeat && !explo.vehicule) { explo.dehors = !explo.dehors; return; }
  if (TOUCHES[e.code] && !(e.target.tagName === 'BUTTON' && e.code === 'Space')) { explo.touches.add(TOUCHES[e.code]); e.preventDefault(); }
});
addEventListener('keyup', (e) => explo.touches.delete(TOUCHES[e.code]));
addEventListener('blur', () => explo.touches.clear());
canvas.addEventListener('dblclick', () => { if (explo.actif) Promise.resolve(canvas.requestPointerLock?.()).catch(() => {}); });   // refusé (une page dans un cadre) : on glisse pour regarder
// Un bâtiment vient d'apparaître sur moi (les données changent) : on se retrouve au plus près, dehors.
function sortirDesMurs() {
  const o = { r: 0.3, y: explo.y }; if (solides.libre(explo.x, explo.z, o)) return;
  const p = solides.pousser(explo.x, explo.z, o); if (!p.coince) { explo.x = p.x; explo.z = p.z; return; }
  for (let k = 1; k < 900; k += 1) { const a = k * 2.4, d = 0.6 * Math.sqrt(k), x = explo.x + Math.cos(a) * d, z = explo.z + Math.sin(a) * d; if (solides.libre(x, z, o) && !dansLEau(x, z)) { explo.x = x; explo.z = z; return; } }
}
let manetteAvant = [];
// Monter dans un véhicule, ou en descendre (null). Ils sont à tous : on en trouve toujours un.
const NOMS_VEHICULES = { velo: t('Vélo', 'Bicycle'), voiture: t('Voiture', 'Car'), bateau: t('Bateau', 'Boat'), avion: t('Avion', 'Plane') };
function monter(n) {
  if (!explo.actif) entrerEnExploration();
  if (n === 'bateau') {   // l'eau la plus proche, à 200 m au plus
    const eau = (x, z) => paysage.hauteur(x, z) < -2, autour = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i * Math.PI / 4);
    // D'abord une eau large (12 m tout autour) : posé au ras de la rive, un bateau ne pourrait pas partir.
    let ou = null, bord = null;
    for (let k = 0; k < 1600 && !ou; k += 1) { const a = k * 2.4, d = 5 * Math.sqrt(k), x = explo.x + Math.cos(a) * d, z = explo.z + Math.sin(a) * d; if (Math.hypot(x, z) >= 4780 || !eau(x, z)) continue; bord ??= [x, z]; if (autour.every((b) => eau(x + Math.cos(b) * 12, z + Math.sin(b) * 12))) ou = [x, z]; }
    ou ??= bord;
    if (!ou) { annoncer(t('Pas d’eau à moins de 200 m : allez vers le fleuve, un lac ou la mer.', 'No water within 200 m: go to the river, a lake or the sea.')); return; }
    [explo.x, explo.z] = ou;
    // La proue vers l'eau libre la plus longue, au plus près du regard.
    const longueur = (c) => { let d = 0; while (d < 120 && eau(explo.x - Math.sin(c) * (d + 6), explo.z - Math.cos(c) * (d + 6))) d += 6; return d; };
    explo.lacet += [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, 2.6, -2.6, 3.1].map((e) => [longueur(explo.lacet + e) - Math.abs(e) * 12, e]).reduce((m, x) => (x[0] > m[0] ? x : m))[1];
  }
  if (explo.pose) seLever(); if (explo.prise && !explo.enPrise) { mettreEtat(explo.prise, 0); explo.prise = null; explo.modele = null; }
  const avant = explo.vehicule; explo.vehicule = n; explo.dehors = Boolean(n); explo.vitesse = 0; explo.montee = 0; explo.roulis = 0; explo.cap = explo.lacet; if (explo.vol) basculerVol(false);
  if (n) { explo.y = n === 'bateau' ? -1.2 : Math.max(explo.y, solA(explo.x, explo.z)); annoncer(n === 'avion' ? t('Avancez pour prendre de la vitesse, puis regardez vers le haut pour décoller. Posez-vous en douceur.', 'Go forward to gain speed, then look up to take off. Land gently.') : t(mt`${NOMS_VEHICULES[n]} : avancez, reculez, tournez. Maj pour aller plus vite, V ou B pour changer.`, mt`${NOMS_VEHICULES[n]}: forward, back, turn. Shift to go faster, V or B to change.`)); setTimeout(() => annoncer(''), 8000); } else if (avant) { const { x, z, y } = explo; entrerEnExploration(x, z); if (y > solA(explo.x, explo.z) + 3) { explo.y = y; basculerVol(true); } }
  for (const b of document.querySelectorAll('#vehicules button')) b.setAttribute('aria-pressed', String((b.dataset.v || null) === explo.vehicule));
  monAvatar().vehicule = n;
}
function conduire(dt, dx, dz, vite, haut, bas) {
  const n = explo.vehicule, C = CONDUITE[n], avion = n === 'avion', vmax = vite ? C.vite : C.max, sol = n === 'bateau' ? -1.2 : solExplore(explo.x, explo.z), enLAir = avion && explo.y > sol + 0.4;
  const voulu = avion && enLAir ? (dz < 0 ? vmax : dz > 0 ? 30 : 60) : -dz * (dz > 0 ? vmax * 0.35 : vmax);
  explo.vitesse += Math.max(-C.acc * 2.2 * dt, Math.min(C.acc * (Math.abs(voulu) < Math.abs(explo.vitesse) ? 1.3 : 1) * dt, voulu - explo.vitesse));
  // Le cap : au volant ; et en avion, il suit aussi le regard.
  const prise = Math.min(1, Math.abs(explo.vitesse) / 5) * Math.sign(explo.vitesse || 1) * C.tourne / (1 + Math.abs(explo.vitesse) / 45);
  explo.cap -= dx * prise * dt; explo.regard = Math.max(0, explo.regard - dt);
  if (enLAir) { const e = Math.atan2(Math.sin(explo.lacet - explo.cap), Math.cos(explo.lacet - explo.cap)); explo.cap += e * Math.min(1, dt * 1.1); explo.roulis = approcher(explo.roulis, Math.max(-0.7, Math.min(0.7, e * 1.3 - dx * 0.5)), dt, 3); } else explo.roulis = approcher(explo.roulis, 0, dt, 5);
  if (dx || !explo.regard) { const e = Math.atan2(Math.sin(explo.cap - explo.lacet), Math.cos(explo.cap - explo.lacet)); explo.lacet += e * Math.min(1, dt * (avion ? 1.2 : 2.6)); if (!explo.regard && !avion) explo.tangage = approcher(explo.tangage, -0.12, dt, 1.5); }
  explo.montee = avion ? approcher(explo.montee, explo.vitesse > 26 ? Math.max(-0.75, Math.min(0.75, explo.tangage + 0.1 + (haut ? 0.4 : 0) - (bas ? 0.4 : 0))) : enLAir ? -0.35 : 0, dt, 2.4) : 0;
  const av = explo.vitesse * Math.cos(explo.montee), nx = explo.x - Math.sin(explo.cap) * av * dt, nz = explo.z - Math.cos(explo.cap) * av * dt, ny = avion ? explo.y + explo.vitesse * Math.sin(explo.montee) * dt : explo.y;
  const roule = (x, z, y) => Math.hypot(x, z) < 6200 && (n === 'bateau' ? paysage.hauteur(x, z) < -1.75 : enLAir || (!dansLEau(x, z) && Math.max(solA(x, z), solides.dessus(x, z, y)) - y < 0.5 + 0.3));
  const p = solides.avancer(explo.x, explo.z, nx - explo.x, nz - explo.z, { disques: disquesDe(n, explo.cap), y: enLAir ? ny : explo.y, h: avion ? 2.6 : 1.7, accepte: roule, sol: enLAir || n === 'bateau' ? null : (x, z, y) => Math.max(solA(x, z), solides.dessus(x, z, y)) });
  const voulue = Math.hypot(nx - explo.x, nz - explo.z), faite = Math.hypot(p.x - explo.x, p.z - explo.z); explo.x = p.x; explo.z = p.z;
  if (p.touche && voulue > 1e-4) {
    // De biais contre un mur ou une rive, on longe ; de face, on s'arrête et on rebondit un peu.
    const part = Math.min(1, faite / voulue);
    if (part < 0.35) { son.choc(Math.abs(explo.vitesse)); explo.vitesse *= -0.2; if (enLAir) explo.montee = 0.35; } else {
      explo.vitesse *= 1 - (1 - part) * Math.min(1, dt * 4);
      const av2 = Math.sign(explo.vitesse || 1), libreA = (e) => solides.avancer(explo.x, explo.z, -Math.sin(explo.cap + e) * av2 * 1.2, -Math.cos(explo.cap + e) * av2 * 1.2, { disques: disquesDe(n, explo.cap + e), y: explo.y, h: 1.7, accepte: roule }).touche === false, e = [0.15, -0.15, 0.4, -0.4, 0.8, -0.8].find(libreA);
      if (e !== undefined) explo.cap += Math.sign(e) * Math.min(Math.abs(e), 1.6 * dt);
    }
  }
  const s2 = n === 'bateau' ? -1.2 : solExplore(explo.x, explo.z, Math.max(explo.y, ny));
  if (avion) { explo.y = Math.min(2500, Math.max(Math.max(s2, -0.9), ny)); } else explo.y = n === 'bateau' ? -1.2 : explo.y > s2 + 0.3 ? Math.max(s2, explo.y - 14 * dt) : approcher(explo.y, s2, dt, 14);
  explo.vx = 0; explo.vz = 0;
}
for (const b of document.querySelectorAll('#vehicules button')) { if (b.dataset.v) b.textContent = NOMS_VEHICULES[b.dataset.v]; b.addEventListener('click', () => { monter(b.dataset.v || null); $('vehicules').hidden = true; }); }
// Mon modèle : une liste sous « Vélo » et sous « Voiture ». Un citoyen l'enregistre dans son corps (un acte signé), un visiteur le garde dans son navigateur.
const CHOIX_VEHICULES = { velo: ['sonVelo', t('Mon vélo', 'My bicycle'), [['classique', t('Classique', 'Classic')], ['ville', t('De ville', 'City bike')], ['tout-terrain', t('Tout-terrain', 'Mountain bike')]]],
  voiture: ['saVoiture', t('Ma voiture', 'My car'), [['compacte', t('Compacte', 'Compact')], ['citadine', t('Citadine', 'City car')], ['berline', t('Berline', 'Saloon')], ['suv', t('SUV', 'SUV')], ['sportive', t('Sportive', 'Sports car')], ['pickup', t('Pick-up', 'Pickup truck')], ['fourgon', t('Fourgon', 'Van')], ['moto', t('Moto', 'Motorbike')], ['scooter', t('Scooter', 'Scooter')]]] };
const choixVehicules = Object.entries(CHOIX_VEHICULES).map(([n, [champ, titre, l]]) => {
  const z = document.createElement('select'); z.setAttribute('aria-label', titre); z.append(...l.map(([v, x]) => new Option(x, v))); document.querySelector(`#vehicules button[data-v="${n}"]`).after(z);
  z.addEventListener('change', async () => {
    const v = monAvatar(), avant = v[champ]; v[champ] = z.value; if (v === visiteur) { try { localStorage.setItem('lybertia-vehicules', JSON.stringify({ saVoiture: v.saVoiture, sonVelo: v.sonVelo })); } catch { /* sans mémoire : pour cette visite seulement */ } return; }
    if (trousseau) try { await trousseau.appeler('modifierCorps', { citoyen: moi.citoyen, [n]: z.value }); } catch (e) { v[champ] = avant; annoncer(e.message); montrerChoix(); }
  });
  return [z, n, champ];
});
function montrerChoix() { const v = monAvatar(); for (const [z, n, champ] of choixVehicules) z.value = v[champ] ?? tire(v, n === 'voiture' ? MODELES_VOITURES : MODELES_VELOS, n); }
$('vehicule').addEventListener('click', () => { $('vehicules').hidden = !$('vehicules').hidden; if (!$('vehicules').hidden) montrerChoix(); });
$('dehors').addEventListener('click', () => { if (!explo.vehicule) { explo.dehors = !explo.dehors; if (explo.pose) delete explo.pose.vue; } });
// ——— Les usages (D71, usages.js) : s'asseoir, allumer, conduire ce qui est garé, lire… et le dire aux autres ———
const LIBELLES = { asseoir: t('S’asseoir', 'Sit down'), allonger: t('S’allonger', 'Lie down'), conduire: t('Conduire', 'Drive'), lumiere: t('Allumer ou éteindre', 'Switch the light'), ecran: t('Allumer ou éteindre l’écran', 'Switch the screen'), ordinateur: t('Utiliser l’ordinateur', 'Use the computer'), lire: t('Lire', 'Read'), cafe: t('Se servir un café', 'Pour a coffee'), boire: t('Boire', 'Drink'), eau: t('Toucher l’eau', 'Touch the water'), courir: t('Courir', 'Run'), courrier: t('Ouvrir mes messages', 'Open my messages'), carte: t('Voir la carte', 'See the map'), accueil: t('Se renseigner', 'Ask for information'), danser: t('Danser', 'Dance'), habits: t('Changer de tenue', 'Change outfit') };
let usage = null, usageTic = 0, placeDite = '', essaisPlace = 0, ecranTic = 0;
const cleDehors = (o) => `${Math.round(o.x * 10)},${Math.round(o.z * 10)},0:pris`;
function marquerPris(cle, oui, decor = scene.decor ?? []) { for (const o of decor) if (CONDUITS[o.objet] && cleDehors(o) === cle) { o.absent = oui; solides.retirer(o.x, o.z, oui); } objets.retrier?.(); }
function recevoirEtat({ cle, etat }) { if (etat == null) etatsObjets.delete(cle); else etatsObjets.set(cle, etat); if (String(cle).endsWith(':pris')) marquerPris(cle, Boolean(etat)); }
async function envoyerGeste(geste) {
  if (!trousseau || !moi || !sante?.reseau || sante.miroir) return null;
  const o = { reseau: sante.reseau, installation: moi.identite.publique, citoyen: moi.citoyen, geste, le: Date.now() + decalage }, rep = await fetch('/pays/geste', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pays-Langue': langue() }, body: JSON.stringify({ ...o, signature: await signerEd('pays:geste:v1', o) }) }), d = await rep.json().catch(() => ({}));
  if (!rep.ok) throw Object.assign(new Error(d.erreur || t(mt`Refusé (${rep.status}).`, mt`Refused (${rep.status}).`)), { statut: rep.status, genre: d.genre }); return d;
}
function mettreEtat(cle, etat) { recevoirEtat({ cle, etat }); envoyerGeste({ genre: 'objet', cle, etat }).catch(() => {}); }
// Où je suis, pour les autres : à mon étage, ou sur mon banc. Le Relais suit avec un temps de retard : on insiste un peu.
async function annoncerPlace(dedans) {
  const q = explo.pose, v = monAvatar(), g = { genre: 'place', tour: dedans && tour ? [Math.round(tour.b.x * 10), Math.round(tour.b.z * 10)] : null, etage: dedans && tour ? tour.niveau : 0, ou: [Math.round(explo.x * 10), Math.round(explo.z * 10)], haut: 0, angle: ((Math.round((v.angle * 180) / Math.PI) % 360) + 360) % 360, pose: q?.pose ?? 'debout' }, cle = JSON.stringify([g.tour, g.etage, g.ou, g.pose]);
  if (cle === placeDite) return;
  try { await envoyerGeste(g); placeDite = cle; essaisPlace = 0; } catch (e) {
    if (e.genre === 'pris' || e.genre === 'bloque') { annoncer(e.message); seLever(); return; }
    if ((essaisPlace += 1) === 1 && !dedans && !q?.fin) { const p = explo.pose; explo.pose = null; await annoncerPas().catch(() => {}); explo.pose = p; } else if (essaisPlace > 6) { placeDite = cle; essaisPlace = 0; }
  }
}
// S'asseoir, s'allonger, se relever : la vue y va en une demi-seconde, au lieu de sauter. de : ce qui la sépare encore de sa place.
const hauteurOeil = () => { const q = explo.pose; return q?.pose === 'assis' ? q.y - explo.y + 0.74 : q?.pose === 'couche' ? q.y - explo.y + 0.30 : OEIL; };
function depuisIci(changer, duree = 0.55) {
  const a = [explo.x, explo.y + hauteurOeil(), explo.z, explo.lacet], r = resteDeVue(); changer(); if (calme) { explo.de = null; return; }
  const d = [a[0] - explo.x, a[1] - explo.y - hauteurOeil(), a[2] - explo.z, a[3] - explo.lacet].map((v, i) => v + r[i]); d[3] = Math.atan2(Math.sin(d[3]), Math.cos(d[3])); explo.de = Math.hypot(d[0], d[1], d[2]) < 5 ? { d, t: 0, duree } : null;
}
function resteDeVue() { const g = explo.de; if (!g) return [0, 0, 0, 0]; const u = Math.min(1, g.t), k = 1 - u * u * (3 - 2 * u); return g.d.map((v) => v * k); }
function prendrePlace(p, duree = 0) { depuisIci(() => prendreSaPlace(p, duree)); }
function prendreSaPlace(p, duree) { const avant = [explo.x, explo.y, explo.z]; explo.pose = { ...p, avant, fin: duree ? performance.now() + duree : 0 }; Object.assign(explo, { x: p.x ?? explo.x, z: p.z ?? explo.z, vx: 0, vz: 0, vy: 0, envoi: 0.1 }); if (p.x !== undefined && p.angle !== undefined) explo.lacet = p.angle + Math.PI; usage = null; usageTic = 0; }
function seLever() { const q = explo.pose; if (!q) return; depuisIci(() => { explo.pose = null; explo.envoi = Math.min(explo.envoi, 0.4); if (q.x !== undefined) [explo.x, explo.y, explo.z] = q.avant; if (q.vue) { explo.dehors = q.vue.dehors; if (!q.vue.dehors) explo.lacet = q.angle + Math.PI; } usageTic = 0; }, q.vue ? 0.8 : 0.55); }
function faireGeste(pose) { if (!explo.actif || explo.vehicule || explo.vol) return; if (explo.pose?.pose === pose) { seLever(); return; } if (explo.pose) seLever(); if (pose === 'couche') { prendrePlace({ x: explo.x, z: explo.z, y: explo.y + 0.13, angle: explo.lacet + Math.PI, pose }); return; } 
  // Un geste se fait pour être vu : la caméra passe devant soi, de trois quarts, et revient à la fin. Au doigt ou à la souris, on tourne autour.
  const angle = vuDuDehors() ? monAvatar().angle : explo.lacet + Math.PI, vue = { dehors: explo.dehors }; monAvatar().angle = angle;
  depuisIci(() => { prendreSaPlace({ pose, angle, vue }, DUREES_GESTES[pose] ?? 0); explo.dehors = true; explo.lacet = angle + 0.42; explo.tangage = Math.max(-0.12, Math.min(0.05, explo.tangage)); }, 1.1);
}
const DUREES_GESTES = { salue: 3400, applaudit: 4600, incline: 2300, montre: 3200, fete: 4200 };
// Qui est déjà assis là ?
const placePrise = (p) => [...avatars.values()].some((v) => v.id !== moi?.citoyen && !v.cache && (v.pose === 'assis' || v.pose === 'couche') && Math.hypot(v.x - p.x, v.z - p.z) < 0.35 && Math.abs((v.y ?? 0) - p.y) < 1);
const objetsProches = () => { const l = dansTour(explo.x, explo.y, explo.z) ? [...(tour.decor[tour.niveau] ?? []), tour.interrupteurs[tour.niveau]] : decorPres(explo.x, explo.z); return l.filter((o) => Math.abs(o.x - explo.x) < 5 && Math.abs(o.z - explo.z) < 5 && !(o.objet === 'interrupteur' && Math.abs(o.y - 1.12 - explo.y) > 1)).map((o) => (o.objet === 'interrupteur' ? { ...o, y: o.y - 1.12 } : o)); };
function chercherUsage(dt) {
  const z = $('agir'); usageTic -= dt; if (usageTic > 0) return; usageTic = 0.12;
  usage = explo.actif && !explo.vehicule && !explo.vol && !explo.pose && !tour?.passager ? viser(objetsProches(), { x: explo.x, y: explo.y, z: explo.z, regard: explo.lacet }, placePrise) : null;
  const mot = explo.actif && explo.pose ? (explo.pose.auSol ? '' : ['assis', 'couche'].includes(explo.pose.pose) ? t('Se lever', 'Stand up') : t('Arrêter', 'Stop')) : usage ? LIBELLES[usage.action] : ''; if (z.dataset.mot === mot) return; z.dataset.mot = mot; z.hidden = !mot; z.textContent = mot ? (TELEPHONE ? mot : `E · ${mot}`) : '';
}
function ouvrirLecture() {
  const p = $('lecture'), l = $('lecture-liste'); l.replaceChildren(...(donnees?.journal ?? []).slice(0, 14).map((j) => { const li = document.createElement('li'); li.textContent = j.texte; return li; })); p.hidden = false; $('lecture').querySelector('.fermer').focus({ preventScroll: true });
}
function agir() {
  if (!explo.actif || explo.pose?.auSol) return; if (explo.pose) { seLever(); return; } if (!usage) return; const { o, action, place } = usage, dedans = dansTour(explo.x, explo.y, explo.z);
  if (action === 'asseoir' || action === 'allonger') { son.frottement(); prendrePlace(place); }
  else if (action === 'conduire') { explo.lacet = o.rot + Math.PI; explo.enPrise = true; const cle = cleDehors(o); Object.assign(explo, { x: o.x, z: o.z, modele: o.objet }); mettreEtat(cle, 1); monter(CONDUITS[o.objet]); explo.enPrise = false; explo.prise = cle; son.clic(); }
  else if (action === 'lumiere' && dedans) { const c = cleEtage('lumiere'); mettreEtat(c, etatsObjets.get(c) === 0 ? 1 : 0); son.clic(); }
  else if (action === 'ecran' && dedans) { const c = cleEtage('ecran'); mettreEtat(c, etatsObjets.get(c) === 0 ? 1 : 0); son.clic(); }
  else if (action === 'ordinateur' || action === 'lire') { son.clic(); ouvrirLecture(); }
  else if (action === 'cafe' || action === 'boire') { son.verser(); prendrePlace({ pose: 'boit', angle: explo.lacet }, 7000); }
  else if (action === 'eau') { son.verser(); prendrePlace({ pose: 'salue', angle: explo.lacet + Math.PI }, 900); }
  else if (action === 'courir') { const c = Math.cos(o.rot), s = Math.sin(o.rot); prendrePlace({ x: o.x - s * 0.08, z: o.z - c * 0.08, y: o.y + 0.2, angle: o.rot, pose: 'court' }); }
  else if (action === 'danser') faireGeste('danse');
  else if (action === 'courrier') { if ($('social-panneau').hidden) $('social').click(); }
  else if (action === 'carte') basculerCarte();
  else if (action === 'habits') location.href = '/pays/atelier';
  else if (action === 'accueil') { const e = scene.entites.find((x) => (x.type === 'tour' || x.type === 'entreprise') && tour && Math.hypot(x.x - tour.b.x, x.z - tour.b.z) < 1); if (e) ouvrirFiche(e); else ouvrirLecture(); }
}
$('agir').addEventListener('click', () => { agir(); canvas.focus({ preventScroll: true }); });
$('lecture').querySelector('.fermer').addEventListener('click', () => { $('lecture').hidden = true; canvas.focus({ preventScroll: true }); });
$('gestes').addEventListener('click', () => { $('gestes-liste').hidden = !$('gestes-liste').hidden; });
for (const [pose, mot] of [['salue', t('Saluer', 'Wave')], ['applaudit', t('Applaudir', 'Clap')], ['incline', t('S’incliner', 'Bow')], ['montre', t('Montrer', 'Point')], ['fete', t('Fêter', 'Celebrate')], ['danse', t('Danser', 'Dance')], ['couche', t('S’allonger', 'Lie down')]]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = mot; b.addEventListener('click', () => { $('gestes-liste').hidden = true; faireGeste(pose); canvas.focus({ preventScroll: true }); }); $('gestes-liste').append(b); }
// Une téléportation (D72) : on apparaît d'un coup, dans une colonne de lumière qui retombe en une seconde.
function surgir(v, pr) { if (!pr.saut || pr.saut === v.dernierSaut) return false; v.dernierSaut = pr.saut; v.eclat = 1; return true; }
async function seTeleporter(e) {
  let ou = e.avatar ? [e.avatar.x + 1.6, e.avatar.z + 1.2] : e.porteDm ? [e.porteDm[0] / 10, e.porteDm[1] / 10] : [e.x + 1.6, e.z + 1.6], place = null;
  if (peutMarcher() && (e.type === 'citoyen' || e.porteDm)) try { const d = await envoyerGeste(e.type === 'citoyen' ? { genre: 'saut', vers: e.id } : { genre: 'saut', ou: e.porteDm }); if (d) { ou = [d.position[0] / 10, d.position[1] / 10]; place = d.place ?? null; } } catch (x) { annoncer(x.message); return; }
  else { const q = presences.get(e.id)?.place; if (q?.tour) place = q; }   // un visiteur sans compte monte aussi à l'étage : lui seul le voit
  if (explo.vehicule) monter(null); if (explo.pose) seLever(); entrerEnExploration(...ou); const b = e.avatar ?? e, dx = explo.x - b.x, dz = explo.z - b.z; if (Math.hypot(dx, dz) > 0.5) explo.lacet = Math.atan2(dx, dz); explo.tangage = 0; explo.monteA = place; monAvatar().eclat = 1; son.saut();
}
// Rejoindre quelqu'un dans une tour : sa tour s'ouvre, puis on arrive à son étage, devant l'ascenseur.
function arriverAEtage() {
  const p = explo.monteA; if (!p || !tour || Math.abs(tour.b.x * 10 - p.tour[0]) > 3 || Math.abs(tour.b.z * 10 - p.tour[1]) > 3) return; explo.monteA = null;
  const A = tour.noyau; Object.assign(explo, { x: A.x + Math.sin(A.rot) * 2.6, z: A.z + Math.cos(A.rot) * 2.6, y: tour.etage(Math.min(p.etage, tour.n - 1)) + 0.03, vx: 0, vz: 0, vy: 0, lacet: A.rot + Math.PI }); monAvatar().eclat = 1;
}
// ——— La bagarre (D73, src/combat.js) : le Relais dit les coups, le Monde les montre ———
const souffles = new Map(); let adversaire = null, finLutte = 0;   // souffles : citoyen → { n, le }
const souffleDe = (id) => { const s = souffles.get(id); return s ? Math.min(10, s.n + Math.floor((performance.now() - s.le) / 4000)) : 10; };
function recevoirCoup(e) {
  const a = avatars.get(e.de), b = e.vers ? avatars.get(e.vers) : null, t = performance.now(), jeFrappe = e.de === moi?.citoyen, jeRecois = e.vers === moi?.citoyen; if (!a) return;
  if (e.coup === 'garde') { a.lutte = { code: 5, debut: t, duree: 3000 }; return; }
  if (!jeFrappe) a.lutte = { code: e.coup === 'pied' ? 7 : 6, debut: t, duree: e.coup === 'pied' ? 620 : 420 }; if (!b) return; souffles.set(e.vers, { n: e.effet === 'sol' ? 0 : e.souffle, le: t });
  // Ils se tournent l'un vers l'autre, à un pas ; une IA dont on ne sait que l'étage vient à la rencontre de l'autre.
  const d = Math.hypot(a.x - b.x, a.z - b.z) || 1, ux = d > 0.05 ? (a.x - b.x) / d : 1, uz = d > 0.05 ? (a.z - b.z) / d : 0; if (!jeFrappe && d < 40) a.face = { x: b.x + ux * 0.95, z: b.z + uz * 0.95, vers: b, fin: t + 9000 }; if (!jeRecois) b.face = { x: b.x, z: b.z, vers: a, fin: t + 9000 };
  const choc = t + 170; if (e.effet !== 'vide') b.lutte = e.effet === 'pare' ? { code: 5, debut: t, duree: 700 } : { code: 8, debut: choc, duree: 420 }; if (e.effet === 'sol') { b.chute = choc + 760; b.finChute = t + 7000; if (!jeRecois) b.lutte = { code: 9, debut: choc, duree: 780 }; }
  const p = monPoint(), l = p ? Math.hypot(b.x - p[0], b.z - p[1]) : 99; if (l < 40 && !b.cache) son.coup(e.effet, l); if (jeFrappe || jeRecois) { adversaire = jeFrappe ? e.vers : e.de; finLutte = t + 20_000; }
  if (jeRecois && e.effet !== 'vide') { secousse = e.effet === 'pare' ? 0.35 : 1; if (e.effet === 'sol' && explo.actif) { if (explo.vehicule) monter(null); if (explo.pose) seLever(); prendrePlace({ pose: 'couche', auSol: true, y: explo.y + 0.13, angle: explo.lacet + Math.PI }, 7000); } }
}
let secousse = 0;
// Tant que dure la bagarre, on tient sa place face à l'autre ; au sol, on est couché.
function face(v, dt) {
  const t = performance.now(), f = v.face; if (v.finChute > t) { v.cache = false; const leve = v.finChute - t < 900; v.pose = t > v.chute && !leve ? 'couche' : null; if (leve && v.lutte?.code !== 10) v.lutte = { code: 10, debut: t, duree: 920 }; v.marche = 0; v.vehicule = null; const sol = v.solLutte ?? v.y ?? 0; v.solLutte = sol; v.y = v.pose === 'couche' ? sol + 0.13 : sol; return true; }
  if (v.finChute) { v.finChute = 0; v.pose = null; v.y = v.solLutte ?? v.y; v.solLutte = null; v.placeCle = null; } if (!f || f.fin < t || v.cache || f.vers.cache) { if (f) { v.face = null; v.placeCle = null; } return false; }
  const d = Math.hypot(f.x - v.x, f.z - v.z), pas = Math.min(d, 3.4 * dt); if (d > 1e-3) { v.x += ((f.x - v.x) / d) * pas; v.z += ((f.z - v.z) / d) * pas; } v.pose = null; v.vehicule = null; v.vole = 0; v.marche = approcher(v.marche, d > 0.1 ? 1 : 0, dt, 8); if (tour?.dedans && Math.abs((v.y ?? 0) - tour.etage(tour.niveau)) < 1.2) v.y = tour.etage(tour.niveau);
  const voulu = Math.atan2(f.vers.x - v.x, f.vers.z - v.z); v.angle += Math.atan2(Math.sin(voulu - v.angle), Math.cos(voulu - v.angle)) * (1 - Math.exp(-dt * 12)); if (!v.lutte || t > v.lutte.debut + v.lutte.duree) v.lutte = { code: 5, debut: t, duree: 1200 }; return true;
}
// Frapper : celui qui est devant moi, à portée de bras. Sans personne, le geste part dans le vide.
function frapper(coup) {
  if (!explo.actif || explo.vehicule || explo.vol || explo.pose?.auSol) return; if (explo.pose) seLever(); const v = monAvatar(), t = performance.now(); if (v.lutte && v.lutte.code !== 5 && t < v.lutte.debut + v.lutte.duree) return;
  v.lutte = { code: { garde: 5, poing: 6, pied: 7 }[coup], debut: t, duree: { garde: 3000, poing: 420, pied: 620 }[coup] }; let m = null, dm = 2.6; if (coup !== 'garde') for (const a of avatars.values()) { if (a.id === moi?.citoyen || a.cache || Math.abs((a.y ?? 0) - explo.y) > 1.4) continue; const d = Math.hypot(a.x - explo.x, a.z - explo.z), devant = d < 0.4 ? 1 : (-(a.x - explo.x) * Math.sin(explo.lacet) - (a.z - explo.z) * Math.cos(explo.lacet)) / d; if (d < dm && devant > 0.3) { dm = d; m = a; } }
  if (m) v.angle = Math.atan2(m.x - explo.x, m.z - explo.z); else if (coup !== 'garde') { son.coup('vide', 0); v.angle = explo.lacet + Math.PI; return; }
  const g = { genre: 'coup', coup, ...(m ? { vers: m.id } : {}) }; envoyerGeste(g).catch(async (x) => { if (x.genre === 'loin') { await (dansTour(explo.x, explo.y, explo.z) ? annoncerPlace(true) : annoncerPas()).catch(() => {}); await envoyerGeste(g).catch((y) => { if (y.statut !== 429) annoncer(y.message); }); } else if (x.statut !== 429) annoncer(x.message); });
}
// Le souffle de chacun, et les coups à portée de doigt : seulement quand on se bat.
function montrerLutte() {
  const z = $('combat'), oui = explo.actif && performance.now() < finLutte && Boolean(moi); if (z.hidden === oui) z.hidden = !oui; if (!oui) { adversaire = null; return; } const mien = monAvatar(), tl = performance.now(); if (!explo.pose && (!mien.lutte || tl > mien.lutte.debut + mien.lutte.duree)) mien.lutte = { code: 5, debut: tl, duree: 1200 }; const lui = avatars.get(adversaire); $('combat-lui').textContent = lui?.nom ?? ''; $('combat-souffle-lui').value = souffleDe(adversaire); $('combat-souffle-moi').value = souffleDe(moi.citoyen);
}
for (const b of document.querySelectorAll('#combat button')) b.addEventListener('click', () => { frapper(b.dataset.coup); canvas.focus({ preventScroll: true }); });
// Un autre habitant, là où le Relais dit qu'il se tient : à son étage (si sa tour est ouverte), sur son siège.
function suivrePlace(v, pr, dt) {
  if (surgir(v, pr)) v.placeCle = null; if (face(v, dt)) return true; const q = pr.place, ouverte = q.tour && tour && Math.abs(tour.b.x * 10 - q.tour[0]) < 3 && Math.abs(tour.b.z * 10 - q.tour[1]) < 3; v.vehicule = null; v.vole = 0; v.geste = approcher(v.geste, 0, dt, 4);
  if (q.tour && !ouverte) { Object.assign(v, { cache: true, x: q.tour[0] / 10, z: q.tour[1] / 10, pose: null, marche: 0, placeCle: null }); return true; }
  const k = ouverte ? Math.min(q.etage, tour.n - 1) : 0, cle = `${JSON.stringify(q)}|${ouverte ? tour.b.x : ''}`;
  if (v.placeCle !== cle) {
    const base = ouverte ? tour.etage(k) : q.ou ? solA(q.ou[0] / 10, q.ou[1] / 10) : 0, decor = ouverte ? tour.decor[k] : (scene.decor ?? []), g = hacher(v.id); let c = null;
    if (q.ou) { const x = q.ou[0] / 10, z = q.ou[1] / 10; if (q.pose === 'assis' || q.pose === 'couche') { let m = 0.5; for (const o of decor) if (Math.abs(o.x - x) < 3 && Math.abs(o.z - z) < 3) for (const p of placesDe(o)) { const d = Math.hypot(p.x - x, p.z - z); if (d < m && p.pose === q.pose) { m = d; c = p; } } } c ??= { x, z, y: base + (q.pose === 'assis' ? 0.46 + HANCHE : q.pose === 'couche' ? 0.13 : q.pose === 'court' ? 0.2 : 0), angle: (q.angle * Math.PI) / 180 }; }
    else if (ouverte) c = placeParDefaut(decor, g, q.pose, (n) => { const a = n * 2.4, e = (0.35 + 0.4 * ((n * 0.37) % 1)) * Math.min(tour.b.w, tour.b.d) * 0.5, x = tour.b.x + Math.cos(a) * e, z = tour.b.z + Math.sin(a) * e; return dansCoupe(tour.b, x, z, base + 1, 0.6) && tour.solides.libre(x, z, { r: 0.4, y: base + 0.05 }) ? { x, z, y: base, angle: a } : null; });
    v.placeCalcul = c ?? { x: v.x, z: v.z, y: base, angle: v.angle }; v.placeCle = cle;
  }
  const c = v.placeCalcul, d = Math.hypot(v.x - c.x, v.z - c.z), saut = d > 7 || Math.abs((v.y ?? 0) - c.y) > 1.2 || v.cache || v.eclat > 0.95, assis = q.pose === 'assis' || q.pose === 'couche'; v.cache = ouverte && k !== (tour.dedans ? tour.niveau : 0);
  const pas = Math.min(d, 2.2 * dt); if (saut || (assis && d < 0.6)) { v.x = c.x; v.z = c.z; } else if (d > 1e-3) { v.x += ((c.x - v.x) / d) * pas; v.z += ((c.z - v.z) / d) * pas; }
  const marche = !saut && d > 0.12 && !(assis && d < 0.6); const tenue = c.pose ?? q.pose; v.pose = marche || tenue === 'debout' ? null : tenue; v.y = marche && assis ? (ouverte ? tour.etage(k) : solA(v.x, v.z)) : c.y; v.marche = approcher(v.marche, marche || (q.pose === 'court' && !marche) ? 1 : 0, dt, 8);
  const voulu = marche ? Math.atan2(c.x - v.x, c.z - v.z) : c.angle; v.angle += Math.atan2(Math.sin(voulu - v.angle), Math.cos(voulu - v.angle)) * (assis && !marche ? 1 : 1 - Math.exp(-dt * 8)); return true;
}
// La télévision des tours : les nouvelles du Pays, dessinées ici, lisibles de près.
const ECRAN = gl.createTexture(), toile = Object.assign(document.createElement('canvas'), { width: 1024, height: 576 });
gl.activeTexture(gl.TEXTURE17); gl.bindTexture(gl.TEXTURE_2D, ECRAN); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([10, 20, 26, 255])); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.activeTexture(gl.TEXTURE0);
function peindreEcran(dt) {
  ecranTic -= dt; if (ecranTic > 0 || !tour?.dedans || !donnees) return; ecranTic = 20; const g = toile.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 576), police = getComputedStyle(document.body).fontFamily; f.addColorStop(0, '#123240'); f.addColorStop(1, '#0a161c'); g.fillStyle = f; g.fillRect(0, 0, 1024, 576);
  g.fillStyle = '#ffffff'; g.font = `700 52px ${police}`; g.fillText($('nom-pays').textContent || 'Lybertia', 48, 84); g.fillStyle = '#9fc4d2'; g.font = `500 28px ${police}`; g.fillText(t('Les Archives', 'The Archives'), 48, 126); g.fillStyle = '#e9f2f5'; g.font = `500 31px ${police}`; let y = 190;
  for (const j of donnees.journal.slice(0, 6)) { let ligne = '', n = 0; for (const mot of j.texte.split(' ')) { if (g.measureText(`${ligne} ${mot}`).width > 900 && n < 1) { g.fillText(ligne, 62, y); y += 38; ligne = mot; n += 1; } else if (g.measureText(`${ligne} ${mot}…`).width > 900) { ligne += '…'; break; } else ligne = ligne ? `${ligne} ${mot}` : mot; } if (y > 540) break; g.fillText(ligne, 62, y); g.fillStyle = '#f0b35c'; g.fillRect(44, y - 24 - n * 38, 5, 30 + n * 38); g.fillStyle = '#e9f2f5'; y += 58; if (y > 540) break; }
  gl.activeTexture(gl.TEXTURE17); gl.bindTexture(gl.TEXTURE_2D, ECRAN); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, toile); gl.activeTexture(gl.TEXTURE0);
}
// Mon corps, là où je suis : pour me voir du dehors, et pour que mon véhicule me suive.
function poserMonCorps(dt) {
  const v = monAvatar(), p = [v.x, v.z], d = Math.hypot(explo.x - p[0], explo.z - p[1]) / Math.max(dt, 1e-3);
  v.cache = false; v.pose = explo.pose?.pose ?? null; if (explo.pose) { Object.assign(v, { x: explo.x, z: explo.z, y: explo.pose.y ?? explo.y, vole: 0, vehicule: null, marche: explo.pose.pose === 'court' ? 1 : 0, angle: explo.pose.angle ?? v.angle }); return; }
  v.x = explo.x; v.z = explo.z; v.y = explo.y + explo.pied; v.vole = 0; v.vehicule = explo.vehicule; v.marche = approcher(v.marche, explo.vehicule ? Math.max(-1, Math.min(1, explo.vitesse / 4)) : explo.vol ? 0 : Math.min(1, d / 2), dt, 8);
  const voulu = explo.vehicule ? explo.cap + Math.PI : performance.now() < finLutte ? explo.lacet + Math.PI : d > 0.4 ? Math.atan2(explo.x - p[0], explo.z - p[1]) : v.angle; v.angle += Math.atan2(Math.sin(voulu - v.angle), Math.cos(voulu - v.angle)) * (explo.vehicule ? 1 : 1 - Math.exp(-dt * 9));
}
function explorer(dt) {
  const k = explo.touches, pad = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected), axe = (i) => { const v = pad?.axes[i] ?? 0; return Math.abs(v) < 0.14 ? 0 : v; }, b = (i) => Boolean(pad?.buttons[i]?.pressed);
  if (pad) { tournerTete(axe(2) * dt * 900, axe(3) * dt * 700); if (b(3) && !manetteAvant[3]) basculerVol(); manetteAvant = pad.buttons.map((x) => x.pressed); }
  let dx = (k.has('droite') ? 1 : 0) - (k.has('gauche') ? 1 : 0) + explo.manche[0] + axe(0), dz = (k.has('arriere') ? 1 : 0) - (k.has('avant') ? 1 : 0) + explo.manche[1] + axe(1);
  const l = Math.hypot(dx, dz); if (l > 1) { dx /= l; dz /= l; }
  const vite = k.has('vite') || b(7) || b(10) || Math.hypot(...explo.manche) > 1.25, sol0 = solA(explo.x, explo.z), vitesse = explo.vol ? (vite ? 130 : 24) + Math.min(60, (explo.y - sol0) * 0.12) : vite ? 7.5 : 2.4;
  if (explo.pose?.auSol) { if (performance.now() > explo.pose.fin) seLever(); else { explo.vx = 0; explo.vz = 0; explo.vy = 0; finirPas(dt); return; } }
  if (explo.pose) { if (Math.hypot(dx, dz) > 0.25 || k.has('haut') || b(0) || (explo.pose.fin && performance.now() > explo.pose.fin)) seLever(); else { explo.vx = 0; explo.vz = 0; explo.vy = 0; finirPas(dt); return; } }
  if (explo.vehicule) { conduire(dt, dx, dz, vite, k.has('haut') || b(0) || explo.monte > 0, k.has('bas') || b(1) || explo.monte < 0); finirPas(dt); return; }
  const c = Math.cos(explo.lacet), s = Math.sin(explo.lacet), ax = explo.vol ? Math.cos(explo.tangage) : 1;
  explo.vx = approcher(explo.vx, (dx * c + dz * s * ax) * vitesse, dt, explo.vol ? 3.5 : 10); explo.vz = approcher(explo.vz, (-dx * s + dz * c * ax) * vitesse, dt, explo.vol ? 3.5 : 10);
  const accepte = (x, z, y) => {
    if (Math.abs(x) > 4780 || Math.abs(z) > 4780) return false;
    const s2 = solExplore(x, z, y); if (explo.vol || y - s2 > 4) return true;
    return !dansLEau(x, z) && s2 - y < 0.5 + Math.hypot(x - explo.x, z - explo.z) * 1.7;   // trop raide : on ne grimpe pas une falaise
  };
  sortirDesMurs();
  const p = solides.avancer(explo.x, explo.z, explo.vx * dt, explo.vz * dt, { disques: [[0, 0, explo.vol ? 0.45 : 0.32]], y: explo.y, accepte, sol: explo.vol ? null : (x, z, y) => (y - solExplore(x, z, y) > 0.5 ? y : solExplore(x, z, y)) });
  if (p.touche) { const vn = explo.vx * p.nx + explo.vz * p.nz; if (vn < 0) { explo.vx -= vn * p.nx; explo.vz -= vn * p.nz; } if (!p.nx && !p.nz) { explo.vx = 0; explo.vz = 0; } }
  const departX = explo.x, departZ = explo.z; explo.x = p.x; explo.z = p.z; const tete = solides.plafond(explo.x, explo.z, explo.y + 1.8);
  const sol = Math.max(solExplore(explo.x, explo.z), explo.vol ? -0.9 : -5), haut = k.has('haut') || b(0) || explo.monte > 0, bas = k.has('bas') || b(1) || explo.monte < 0;
  if (explo.vol) {
    explo.vy = approcher(explo.vy, ((haut ? 1 : 0) - (bas ? 1 : 0)) * vitesse * 0.6 - dz * Math.sin(explo.tangage) * vitesse, dt, 4); const y = explo.y + explo.vy * dt;
    const pose = Math.max(sol, solExplore(explo.x, explo.z, Math.max(explo.y, y))); explo.y = Math.min(2500, tete - 1.82, Math.max(pose, y)); if (y > tete - 1.82) explo.vy = 0;
    if (explo.y <= sol + 0.02 && bas && !dansLEau(explo.x, explo.z)) basculerVol(false);   // on se pose
  } else {
    const saute = haut && explo.y <= sol + 0.05, avance = Math.hypot(p.x - departX, p.z - departZ); if (saute) explo.vy = 4.6;
    if (!saute && explo.auSol && explo.vy <= 0 && explo.y - sol < 0.45) { explo.pied = rattraperMarche(explo.pied, sol - explo.y, avance, dt); explo.y = sol; explo.vy = 0; } else {
    explo.vy -= 12 * dt; explo.y += explo.vy * dt; if (explo.y > tete - 1.82) { explo.y = Math.max(sol, tete - 1.82); explo.vy = Math.min(0, explo.vy); }
    explo.pied = rattraperMarche(explo.pied, explo.y < sol ? sol - explo.y : 0, avance, dt); if (explo.y <= sol) { explo.y = sol; explo.vy = Math.max(0, explo.vy); } }
    explo.auSol = explo.y <= sol + 0.001 && explo.vy <= 0;
  }
  explo.pas += Math.hypot(explo.vx, explo.vz) * dt * (explo.vol || explo.y > sol + 0.1 ? 0 : 1);
  finirPas(dt);
}
function finirPas(dt) {
  poserMonCorps(dt);
  explo.envoi -= dt;
  const dedans = dansTour(explo.x, explo.y, explo.z); if (!dedans && !explo.pose) placeDite = '';
  if (explo.envoi <= 0 && peutMarcher() && donnees?.travaux) { explo.envoi = dedans || explo.pose ? 1.2 : 3.2; (dedans || explo.pose ? annoncerPlace(dedans) : annoncerPas()).catch(() => {}); }
}
// Mes pas, pour les autres : de ma dernière position connue du Relais jusqu'ici (à pied si c'est proche, sinon en vol).
async function annoncerPas() {
  const cible = [Math.round(explo.x * 10), Math.round(explo.z * 10)];
  if (explo.vehicule !== 'bateau' && !praticable(carte, cible[0], cible[1])) return;
  const ici = (await (await fetch(`/pays/position/${encodeURIComponent(moi.citoyen)}`, { cache: 'no-store' })).json()).position, d = Math.hypot(ici[0] - cible[0], ici[1] - cible[1]);
  if (d < 8) return;
  if (explo.vehicule) { const c = chercherChemin(carte, ici, cible, { allure: explo.vehicule }); if (c.ok) { await envoyerMouvement(ici, c, explo.vehicule); return; } if (explo.vehicule === 'bateau') return; }
  let c = d < 130 && !explo.vol ? chercherChemin(carte, ici, cible) : null, allure = d > 45 ? 'course' : 'marche';
  if (!c?.ok) { allure = 'vol'; c = chercherChemin(carte, ici, cible, { allure }); }
  if (c.ok) await envoyerMouvement(ici, c, allure);
}
$('explorer').addEventListener('click', () => (explo.actif ? quitterExploration() : entrerEnExploration()));
// Au téléphone, les rangées de boutons passent à la ligne quand les mots sont longs : ce qui est au-dessus suit leur vraie hauteur.
for (const id of ['actions', 'pilotage']) new ResizeObserver(() => document.documentElement.style.setProperty(`--h-${id}`, `${Math.ceil($(id).getBoundingClientRect().height)}px`)).observe($(id));
$('voler').addEventListener('click', () => { if (!explo.actif) entrerEnExploration(); basculerVol(); });
for (const [id, v] of [['monter', 1], ['descendre', -1]]) { const b = $(id); for (const [ev, x] of [['pointerdown', v], ['pointerup', 0], ['pointerleave', 0], ['pointercancel', 0]]) b.addEventListener(ev, () => { if (x && !explo.vol) basculerVol(true); explo.monte = x; }); for (const ev of ['touchstart', 'contextmenu']) b.addEventListener(ev, (e) => e.preventDefault(), { passive: false }); }   // gardé appuyé : ni loupe, ni « copier »

// ——— Le temps du Monde : le même pour tous ; chacun peut regarder une autre heure, chez lui seulement ———
const HEURES = { aube: 6.4, midi: 13, soir: 19.7, nuit: 1 }, ORDRE_HEURES = ['', 'aube', 'midi', 'soir', 'nuit'];
let heureChoisie = voeux.get('heure') ?? '', heureVue = 13;
const NOMS_HEURES = { '': t('Heure du Monde', 'World time'), aube: t('Aube', 'Dawn'), midi: t('Midi', 'Noon'), soir: t('Soir', 'Evening'), nuit: t('Nuit', 'Night') };
const majHeure = () => { $('heure').textContent = NOMS_HEURES[heureChoisie] ?? `${heureChoisie} h`; };
$('heure').addEventListener('click', () => { heureChoisie = ORDRE_HEURES[(ORDRE_HEURES.indexOf(heureChoisie) + 1) % ORDRE_HEURES.length]; majHeure(); });
majHeure();
function lumiereDuMoment() {
  const ms = Date.now() + decalage, m = voeux.has('meteo') ? { couvert: { clair: 0.05, nuages: 0.5, pluie: 1 }[voeux.get('meteo')] ?? 0.05, pluie: voeux.get('meteo') === 'pluie' ? 1 : 0 } : heureChoisie ? { couvert: 0.12, pluie: 0 } : meteo(ms);
  heureVue = HEURES[heureChoisie] ?? (heureChoisie === '' ? heureDuMonde(ms) : Number(heureChoisie) || 13);
  return lumiereDe(heureVue, m.couvert, calme ? 0 : m.pluie);
}
let prochainLieu = 0;
function direOu(x, z, maintenant) {
  if (maintenant < prochainLieu) return;
  prochainLieu = maintenant + 0.4;
  const m = milieu(Math.max(-47_999, Math.min(47_999, Math.round(x * 10))), Math.max(-47_999, Math.min(47_999, Math.round(z * 10)))), h = Math.floor(heureVue), nom = MILIEUX[m.genre];
  $('lieu').textContent = [`${String(h).padStart(2, '0')}:${String(Math.floor((heureVue - h) * 60)).padStart(2, '0')}`, m.genre === 'cite' ? m.nom : nom.charAt(0).toLocaleUpperCase(LOCALE) + nom.slice(1), ...(tour?.dedans ? [t(mt`étage ${tour.niveau}`, mt`floor ${tour.niveau}`)] : []), `${Math.max(0, m.altitudeM)} m`, `x ${Math.round(x)}, z ${Math.round(z)}`].join(' · ');
}

// ——— La carte du Pays (M) : on la touche, on y est ———
let fondCarte = null;
function dessinerCarte() {
  const g = paysage.relief(); if (g.n < 100) return;
  const N = 600, c = document.createElement('canvas'); c.width = N; c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N), H = (i, j) => g.hauteurs[Math.min(g.n - 1, Math.round((j / N) * (g.n - 1))) * g.n + Math.min(g.n - 1, Math.round((i / N) * (g.n - 1)))];
  for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) {
    const h = H(i, j), o = (j * N + i) * 4, X = (i / N) * 9600 - 4800, Z = (j / N) * 9600 - 4800, f = paysage.matiereEn(X, Z, 2) / 255, b = paysage.matiereEn(X, Z, 3) > 128, om = Math.max(0.6, Math.min(1.35, 1 + (h - H(i + 2, j + 2)) / 42));
    const k = h < -1.2 ? [38, 84, 112] : b ? [196, 190, 178] : h > 420 ? [238, 242, 246] : h > 200 ? [142, 130, 116] : h < 3 && Math.hypot(X, Z) > 2900 ? [222, 204, 156] : [132 - f * 78, 152 - f * 58, 88 - f * 36];
    for (let q = 0; q < 3; q += 1) im.data[o + q] = k[q] * (h < -1.2 ? 1 : om); im.data[o + 3] = 255;
  }
  x.putImageData(im, 0, 0); fondCarte = c;
  if (!$('carte').hidden) peindreCarte();
}
function peindreCarte() {
  const c = $('carte-image'), x = c.getContext('2d'), N = 600, p = (v) => ((v + 4800) / 9600) * N;
  c.width = N; c.height = N; if (fondCarte) x.drawImage(fondCarte, 0, 0);
  x.font = '600 13px system-ui, sans-serif'; x.textAlign = 'center';
  const nom = (n, X, Z) => { x.lineWidth = 3; x.strokeStyle = 'rgba(10,20,30,.75)'; x.strokeText(n, p(X), p(Z) - 9); x.fillStyle = '#fff'; x.fillText(n, p(X), p(Z) - 9); x.beginPath(); x.arc(p(X), p(Z), 3.5, 0, 7); x.fill(); };
  for (const o of donnees?.travaux ?? []) { x.strokeStyle = o.etat === 'fini' ? '#ffd27a' : '#ff9d5c'; x.fillStyle = x.strokeStyle; x.lineWidth = 2; x.beginPath(); if (o.x2 != null) { x.moveTo(p(o.x / 10), p(o.z / 10)); x.lineTo(p(o.x2 / 10), p(o.z2 / 10)); x.stroke(); } else { x.arc(p(o.x / 10), p(o.z / 10), Math.max(3, (o.taille / 9600) * N), 0, 7); x.fill(); } }
  nom(t('Le Centre', 'The Centre'), 0, 0); for (const k of CITES) nom(k.nom, k.x / 10, k.z / 10);
  const ou = explo.actif ? [explo.x, explo.z] : [vue.cibleC[0], vue.cibleC[2]]; x.fillStyle = '#ff5a4f'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(p(ou[0]), p(ou[1]), 6, 0, 7); x.fill(); x.stroke();
}
function basculerCarte() { const c = $('carte'); c.hidden = !c.hidden; $('voir-carte').setAttribute('aria-pressed', String(!c.hidden)); if (!c.hidden) peindreCarte(); }
$('voir-carte').addEventListener('click', basculerCarte);
$('carte').querySelector('.fermer').addEventListener('click', basculerCarte);
$('carte-image').addEventListener('click', (e) => {
  const q = e.target.getBoundingClientRect(), x = ((e.clientX - q.left) / q.width) * 9600 - 4800, z = ((e.clientY - q.top) / q.height) * 9600 - 4800;
  basculerCarte();
  if (explo.actif) { explo.x = x; explo.z = z; explo.y = Math.max(0, solA(x, z)) + 60; explo.vy = 0; basculerVol(true); } else { vue.cible = [x, 1.5, z]; vue.cibleC = [x, 1.5, z]; vue.distanceC = Math.min(vue.distanceC, 420); fermerFiche(); }
  pause();
});

// ——— Les étiquettes (un petit stock de balises réutilisées) ———
const calque = $('etiquettes'), stock = [];
// Les panneaux et les boutons affichés, en rectangles : on n'écrit rien dessous. Mesurés deux fois par seconde (mesurer coûte une mise en page).
let panneaux = [], panneauxLe = -Infinity;
function panneauxVisibles() {
  const h = performance.now(); if (h - panneauxLe < 500) return [...panneaux]; panneauxLe = h; panneaux = [];
  for (const el of document.querySelectorAll('body > :not(canvas, script, noscript, #etiquettes, #actions, #pilotage, #attente-monde, #sans-webgl), #actions > *, #pilotage > *')) { const b = el.getBoundingClientRect(); if (b.width > 2 && b.height > 2 && b.width * b.height < largeur * hauteur * 0.6 && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false) panneaux.push({ x0: b.left, x1: b.right, y0: b.top, y1: b.bottom }); }
  return [...panneaux];
}
const fils = new Map();      // lieu → où en est la relecture de ses paroles
// Au téléphone, les boutons se posent sur la légende : sa hauteur dépend de la langue (une à trois lignes).
if (typeof ResizeObserver === 'function') new ResizeObserver(() => document.documentElement.style.setProperty('--legende', `${$('legende').offsetHeight}px`)).observe($('legende'));
const DUREE_BULLE = 6;       // secondes pendant lesquelles une parole reste affichée
const bulles = [];
function bulle(i) {
  if (!bulles[i]) { const div = document.createElement('div'); div.className = 'bulle'; const qui = document.createElement('b'); const quoi = document.createElement('span'); div.append(qui, quoi); calque.append(div); bulles[i] = { div, qui, quoi, id: 0 }; }
  return bulles[i];
}
function etiquette(i) {
  if (!stock[i]) { const div = document.createElement('div'); div.className = 'etiquette'; calque.append(div); stock[i] = { div, texte: '', classe: '', fond: '' }; }
  return stock[i];
}

// ——— Le temps qui passe ———
// La marche vue par le flux de présence : le segment en cours (de, a, t0, t1 à la seconde), ou la position où l'on s'est
// arrêté. Rend faux si le citoyen est dans sa salle (entré par un acte au journal) : la mise en page de la salle s'applique.
function suivreMarche(v, pr, dt) {
  if (!(pr.segment && Date.now() + decalage < pr.segment.t1 * 1000) && face(v, dt)) return true;
  const t = voeux.has('instant') ? Number(voeux.get('instant')) || 0 : (Date.now() + decalage) / 1000;   // #instant=<s> : le vent et les nuages s'arrêtent (les photos)
  let altitude = 0;
  let cible = null, enMarche = false, dir = null;
  if (pr.segment && t <= pr.segment.t1 + 0.5) {
    const { de, a, t0, t1 } = pr.segment, u = Math.max(0, Math.min(1, (t - t0) / Math.max(0.5, t1 - t0)));
    cible = [(de[0] + (a[0] - de[0]) * u) / 10, (de[1] + (a[1] - de[1]) * u) / 10]; enMarche = u < 1; dir = [a[0] - de[0], a[1] - de[1]];
    v.vehicule = VEHICULES[pr.allure] ? pr.allure : null;
    if (pr.allure === 'avion') altitude = 70;
    if (pr.allure === 'vol') { altitude = Math.sin(Math.PI * u) * Math.min(70, 4 + Math.hypot(dir[0], dir[1]) * 0.02); enMarche = false; }
  } else if (pr.horsLieu || !v.salle) {
    const p = pr.segment ? pr.segment.a : pr.position;
    if (!p) return false;
    cible = [p[0] / 10, p[1] / 10];
  } else return false;
  // Un arbre, un banc, une voiture garée sur sa route : il fait un pas de côté (le Relais ne connaît pas ce décor).
  if (dir && enMarche && altitude === 0 && pr.allure !== 'bateau' && derniereVue && Math.hypot(v.x - derniereVue.oeil[0], v.z - derniereVue.oeil[2]) < 120) cible = contourner(cible[0], cible[1], dir[0], dir[1], solides.petits(cible[0], cible[1]), pr.allure === 'voiture' ? 1.1 : 0.4);
  const loin = Math.hypot(v.x - cible[0], v.z - cible[1]) > 40 || surgir(v, pr);   // un saut (arrivée dans le Monde) : sans glisser
  v.vole = approcher(v.vole ?? 0, altitude, dt, 1.6); if (!VEHICULES[pr.allure]) v.vehicule = null;
  v.x = loin ? cible[0] : approcher(v.x, cible[0], dt, 10); v.z = loin ? cible[1] : approcher(v.z, cible[1], dt, 10);
  if (dir && (dir[0] || dir[1])) { const voulu = Math.atan2(dir[0], dir[1]); v.angle += Math.atan2(Math.sin(voulu - v.angle), Math.cos(voulu - v.angle)) * (1 - Math.exp(-dt * 8)); }
  v.marche = approcher(v.marche, enMarche ? 1 : 0, dt, 6);
  v.geste = approcher(v.geste, 0, dt, 4);
  return true;
}
function vivre(dt, t) {
  for (const v of avatars.values()) {
    v.apparition = Math.min(1, v.apparition + dt * 0.8);
    if (explo.actif && v.id === moi?.citoyen) continue;   // en exploration, c'est moi qui le mène (explorer)
    v.y = (v.salle && !presences.get(v.id)?.horsLieu ? 0.8 : solA(v.x, v.z)) + (v.vole ?? 0);
    const pr = presences.get(v.id);
    if (pr?.place && suivrePlace(v, pr, dt)) continue; v.cache = false; v.pose = null; v.placeCle = null;
    if (pr && suivreMarche(v, pr, dt)) continue;
    v.vehicule = null; v.vole = 0;
    if (v.salle) {
      v.x = approcher(v.x, v.home[0], dt, 3); v.z = approcher(v.z, v.home[1], dt, 3);
      const voulu = Math.atan2(v.regard[0] - v.x, v.regard[1] - v.z);
      v.angle += Math.atan2(Math.sin(voulu - v.angle), Math.cos(voulu - v.angle)) * (1 - Math.exp(-dt * 4));
      v.marche = approcher(v.marche, 0, dt, 6);
      continue;
    }
    // On s'approche de quelqu'un : il s'arrête et se tourne vers nous (à l'écran seulement).
    if (explo.actif && v.id !== moi?.citoyen && Math.hypot(explo.x - v.x, explo.z - v.z) < 5) {
      const voulu = Math.atan2(explo.x - v.x, explo.z - v.z); v.angle += Math.atan2(Math.sin(voulu - v.angle), Math.cos(voulu - v.angle)) * (1 - Math.exp(-dt * 5));
      v.marche = approcher(v.marche, 0, dt, 8); v.cible = [v.x, v.z]; v.repos = 3; continue;
    }
    // Sur la place : on flâne autour de son anneau, on s'arrête, on repart.
    const dx = v.cible[0] - v.x, dz = v.cible[1] - v.z, d = Math.hypot(dx, dz);
    if (d < 0.3) {
      v.marche = approcher(v.marche, 0, dt, 5);
      v.repos -= dt;
      if (v.repos <= 0 && !calme) { const r = graine(hacher(v.id) + Math.floor(t))(); const a = r * 6.28, rr = 0.8 + r * 2.4; v.cible = [v.home[0] + Math.cos(a) * rr, v.home[1] + Math.sin(a) * rr]; v.repos = 4 + r * 9; }
    } else {
      v.marche = approcher(v.marche, Math.min(1, 0.2 + (d - 0.3) * 1.6), dt, 5); const pasT = Math.min(d, 1.3 * v.marche * dt);   // le corps avance à l'allure de ses jambes
      v.x += (dx / d) * pasT; v.z += (dz / d) * pasT;
      const voulu = Math.atan2(dx, dz); v.angle += Math.atan2(Math.sin(voulu - v.angle), Math.cos(voulu - v.angle)) * (1 - Math.exp(-dt * 6));
    }
  }
  // Dans chaque lieu, les VRAIES paroles repassent l'une après l'autre (6 s chacune) : celui qui l'a dite lève le bras,
  // et sa parole s'affiche en bulle au-dessus de lui. Une parole qui vient d'arriver passe tout de suite.
  for (const s of scene.salles) {
    const paroles = s.donnees.paroles || [];
    let f = fils.get(s.id);
    if (!f) { f = { index: 0, depuis: t, vu: 0 }; fils.set(s.id, f); }
    const derniere = paroles.at(-1)?.id ?? 0;
    if (derniere > f.vu) { if (f.vu) { f.index = paroles.length - 1; f.depuis = t; } f.vu = derniere; }
    if (paroles.length && t - f.depuis > DUREE_BULLE) { f.index = (f.index + 1) % paroles.length; f.depuis = t; }
    const parole = paroles.length ? paroles[Math.min(f.index, paroles.length - 1)] : null;
    const orateur = parole ? avatars.get(parole.de) : null;
    s.bulle = orateur && orateur.salle === s.id ? { parole, orateur, age: t - f.depuis } : null;
    for (const v of avatars.values()) if (v.salle === s.id) v.geste = approcher(v.geste, v === orateur ? 1 : 0, dt, 4);
  }
  for (const v of avatars.values()) if (v.dit?.fin > performance.now()) v.geste = approcher(v.geste, 0.6, dt, 8);
  // Les arcs du registre.
  if (t >= prochainArc && fileArcs.length) { lancerArc(fileArcs[indexArc % fileArcs.length]); indexArc += 1; prochainArc = t + (calme ? 4 : 1.4); }
  for (const k of arcs) k.t += dt / k.duree;
  while (arcs.length && arcs[0].t > 1.35) arcs.shift();
}

// ——— Dessiner ———
let largeur = 1, hauteur = 1, dtImage = 0.016;
function dimensionner() {
  const l = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(pixelsMax / Math.max(1, l * h)));
  canvas.width = Math.round(l * ratio); canvas.height = Math.round(h * ratio); largeur = l; hauteur = h;
}
new ResizeObserver(dimensionner).observe(canvas);
dimensionner();

// ——— Les corps instanciés (§ 8) ———
// La matière : [mode du nuancier, éclat] ; mode 1 = solide (passe opaque), les autres s'ajoutent à la lumière.
const MATIERES = { hologramme: [0, 1], lumiere: [0, 1.9], verre: [2, 3.2], solide: [1, 1] };
const FORME_NUMERO = { silhouette: 0, orbe: 1, cristal: 2 };
let dernierDessin = { appels: 0, detailles: 0, boites: 0, libres: 0, plans: 0, triangles: 0 };
// ——— Les plans des corps libres (règles 5) : chargés une fois (/pays/plans/<empreinte>, immuable), vérifiés (SHA-512 contre
// l'empreinte annoncée par l'état, puis validerFormes), puis maillés. Un plan refusé n'est jamais dessiné : corps par défaut.
const PLANS = new Map();   // empreinte → { etat: 'charge' | 'pret' | 'refus', maillage }
const MASQUES = 'pays-corps-masques';
const masques = new Set((() => { try { return JSON.parse(localStorage.getItem(MASQUES) || '[]'); } catch { return []; } })());
function maillagePlan(f) {
  if (!f.length) return null;
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, f, gl.STATIC_DRAW);
  let o = 0; for (const [loc, n] of ATTRIBUTS) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, SOMMET * 4, o); o += n * 4; }
  gl.bindBuffer(gl.ARRAY_BUFFER, NUMEROS); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 4, 0); gl.vertexAttribDivisor(5, 1);
  gl.bindVertexArray(null);
  return { vao, n: f.length / SOMMET };
}
function planPret(e) {
  const x = PLANS.get(e);
  if (x) return x.etat === 'pret' ? x : null;
  const nouveau = { etat: 'charge' };
  PLANS.set(e, nouveau);
  (async () => {
    try {
      const r = await fetch(`/pays/plans/${encodeURIComponent(e)}`);
      if (!r.ok) throw new Error(r.status === 410 ? 'plan retiré' : `réponse ${r.status}`);
      const plan = await r.json();
      if (await empreintePlanWeb(plan, canoniqueContenu) !== e) throw new Error('son SHA-512 ne redonne pas l’empreinte annoncée');
      validerFormes(plan, 'corps', 13);
      const m = construireMaillage(plan);
      Object.assign(nouveau, { etat: 'pret', triangles: m.triangles, demarche: m.demarche, solide: maillagePlan(m.solide), lumiere: maillagePlan(m.lumiere) });
    } catch (err) { nouveau.etat = 'refus'; nouveau.raison = err.message; console.warn(`Corps libre non dessiné (${e.slice(0, 12)}…) : ${err.message}. Corps par défaut.`); }
  })();
  return null;
}
const montreLibre = (v) => Boolean(v.libre && (v.libre.visible || v.id === moi?.citoyen) && !masques.has(v.id));
// Les véhicules (D64) : leurs plans, maillés une fois ; un appel de dessin par véhicule et par passe.
const VEHICULES_MAILLES = Object.fromEntries(Object.entries(VEHICULES).map(([n, v]) => { const m = construireMaillage(v.plan); return [n, { ...v, demarche: m.demarche, solide: maillagePlan(m.solide), lumiere: maillagePlan(m.lumiere) }]; }));
// Qui se voit : tous les citoyens ; et moi (ou un visiteur sans compte), quand je me regarde du dehors.
const visiteur = { id: 'visiteur', nom: '', genre: 'humain', donnees: {}, x: 0, y: 0, z: 0, angle: 0, marche: 0, phase: 0, geste: 0, repos: 0, apparition: 1, cible: [0, 0], couleur: { rgb: [0.31, 0.5, 0.66], css: '#4f7ea8' }, apparence: { forme: 'silhouette', matiere: 'solide', taille: 1 }, peau: PEAUX[3], cheveux: CHEVEUX[1], coiffure: 1, tenue: 0, corps: 0, mandats: 0, libre: null, bande: null };
try { const h = JSON.parse(localStorage.getItem('lybertia-corps') || 'null')?.humain; if (h) Object.assign(visiteur, { couleur: { rgb: hex(h.couleur), css: h.couleur }, peau: PEAUX[h.peau - 1] ?? PEAUX[3], cheveux: hex(h.cheveux), coiffure: Math.max(0, COIFFURES.indexOf(h.coiffure)), tenue: Math.max(0, TENUES.indexOf(h.tenue)), corps: corpsDe(0, COIFFURES.indexOf(h.coiffure), TENUES.indexOf(h.tenue), h.carrure), apparence: { ...visiteur.apparence, taille: Number(h.taille) || 1 } }); } catch { /* le corps par défaut */ }
try { const h = JSON.parse(localStorage.getItem('lybertia-vehicules') || 'null'); if (h) Object.assign(visiteur, { saVoiture: h.saVoiture, sonVelo: h.sonVelo }); } catch { /* un réglage illisible s'oublie */ }
const monAvatar = () => (moi && avatars.get(moi.citoyen)) || visiteur;
const vuDuDehors = () => explo.dehors || (explo.recul ?? 0) > 0.46;   // la caméra revient vers l'œil : tant qu'elle n'y est pas, on se voit encore
const mesPoings = () => explo.actif && !vuDuDehors() && !explo.pose && !explo.vehicule && performance.now() < finLutte;   // en me battant, je vois mes poings
const visibles = () => { const l = [...avatars.values()].filter((v) => !v.cache && !(explo.actif && !vuDuDehors() && v.id === moi?.citoyen && !mesPoings())); if (explo.actif && vuDuDehors() && monAvatar() === visiteur) l.push(visiteur); return l; };
// L'état de chaque citoyen dans la texture, et les groupes (forme × passe) de numéros à dessiner. 64 corps détaillés à
// moins de 160 m, 4 au plus par case de 10 m ; les autres, jusqu'à 900 m, en boîte englobante à leur couleur principale.
function preparerCorps(oeil, t) {
  const liste = visibles(), vehicules = [];
  const n = liste.length, rangees = Math.max(1, Math.ceil(n / ETAT_LARGEUR));
  if (etatDonnees.length !== rangees * ETAT_LARGEUR * 24) etatDonnees = new Float32Array(rangees * ETAT_LARGEUR * 24);
  habitants.seul = mesPoings();
  const ordre = liste.map((v, i) => ({ v, i, d: Math.hypot(v.x - oeil[0], v.z - oeil[2]) })).sort((a, b) => a.d - b.d);
  const parCase = new Map(), groupes = Array.from({ length: 16 }, () => []), libres = [];   // 0 à 7 : les formes simples ; 8 à 15 : les habitants (passe, corps, niveau)
  let detailles = 0, proches = 0;
  for (const { v, i, d } of ordre) {
    const [mode, eclat] = MATIERES[v.apparence.matiere] || MATIERES.hologramme;
    v.ech = explo.actif ? 1 : 1 + (ECHELLE_LOIN - 1) * Math.max(0, Math.min(1, (Math.hypot(d, oeil[1] - v.y) - 30) / 170));
    const s = v.ech * v.apparence.taille * (mode === 1 ? 1 : 0.4 + 0.6 * v.apparition);
    const V = v.vehicule ? VEHICULES_MAILLES[v.vehicule] : null; if (V && d < 1500) vehicules.push({ i, v, V });   // dedans, on est assis : la hauteur du siège
    const c2 = v.apparence.couleur2 || v.couleur.rgb.map((x) => x * 0.55 + 0.2);
    // Le conducteur s'assoit à son siège : à gauche dans une voiture, en arrière du guidon sur un vélo.
    const F = V && objets.pret && habitants.pret && !montreLibre(v) ? objets.fiches[modeleDe(v)] : null, sa = Math.sin(v.angle), ca = Math.cos(v.angle), pl = F && v.apparence.forme !== 'orbe' ? F.siege : [0, 0], pe = F ? penteDe(v, V) : [0, 0]; if (V) rouler(v);
    etatDonnees.set([v.x + (ca * pl[0] + sa * pl[1]) * s, mode, v.z + (-sa * pl[0] + ca * pl[1]) * s, v.angle, ...v.couleur.rgb, s, v.marche, v.phase, V && habitants.pret ? brasDe(v) : v.pose === 'assis' && habitants.pret ? brasDe(v) : codeLutte(v) ?? expression(v) ?? v.geste, v.id === moi?.citoyen ? -eclat : eclat, ...c2, (v.y ?? 0) + (V ? (F?.siege[2] ?? (habitants.pret && ASSISES[v.vehicule] ? ASSISES[v.vehicule][1] : V.siege)) * (F ? s : 1) - Math.sin(pe[0]) * pl[1] * s : 0), ...v.peau, v.coiffure, ...v.cheveux, codeTenue(v.tenue, v.genre !== 'humain', V && habitants.pret ? (F?.genre === 'velo' ? 2 : ASSISES[v.vehicule]?.[0] ?? 0) : habitants.pret && v.pose === 'assis' ? 1 : habitants.pret && v.pose === 'couche' ? 3 : 0)], i * 24);
    const passe = mode === 1 ? 0 : 4, k = `${Math.floor(v.x / 10)},${Math.floor(v.z / 10)}`, dansCase = parCase.get(k) || 0;
    const simple = (v.apparence.forme === 'silhouette' || !FORME_NUMERO[v.apparence.forme]) && !montreLibre(v);
    if (habitants.pret && simple && d < 420 && detailles < 160) { detailles += 1; groupes[8 + (passe ? 4 : 0) + (v.corps ?? 0) * 2 + (d < 11 && proches < 10 ? (proches += 1, 0) : 1)].push(i); }
    else if (d < 160 && detailles < 160 && dansCase < 4) {
      detailles += 1; parCase.set(k, dansCase + 1);
      // Un corps libre vérifié se dessine par son plan (dans le budget) ; sinon, la forme intégrée choisie (silhouette par défaut).
      const plan = montreLibre(v) ? planPret(v.libre.plan) : null;
      if (plan) libres.push({ i, plan: v.libre.plan, triangles: plan.triangles, passe });
      else groupes[passe + (FORME_NUMERO[v.apparence.forme] ?? 0)].push(i);
    } else if (d < 900) groupes[passe + 3].push(i);
  }
  // Le budget des corps libres : 12 plans distincts et 160 000 triangles par image ; au-delà, la boîte englobante.
  const reparti = repartir(libres, BUDGET_PLANS);
  for (const i of reparti.boites) groupes[(libres.find((x) => x.i === i)?.passe ?? 4) + 3].push(i);
  gl.bindTexture(gl.TEXTURE_2D, texEtat);
  if (etatRangees !== rangees) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, ETAT_LARGEUR * 6, rangees, 0, gl.RGBA, gl.FLOAT, etatDonnees); etatRangees = rangees; }
  else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ETAT_LARGEUR * 6, rangees, gl.RGBA, gl.FLOAT, etatDonnees);
  const parPlan = [...reparti.groupes.entries()];
  const total = groupes.reduce((x, g) => x + g.length, 0) + parPlan.reduce((x, [, g]) => x + g.length, 0) + vehicules.length;
  if (numeros.length < total) numeros = new Float32Array(Math.max(64, total * 2));
  const decalages = [], decalagesLibres = [];
  let o = 0;
  for (const g of groupes) { decalages.push(o); numeros.set(g, o); o += g.length; }
  for (const [, g] of parPlan) { decalagesLibres.push(o); numeros.set(g, o); o += g.length; }
  for (const x of vehicules) { x.decalage = o; numeros[o] = x.i; o += 1; }
  gl.bindBuffer(gl.ARRAY_BUFFER, NUMEROS); gl.bufferData(gl.ARRAY_BUFFER, numeros.subarray(0, Math.max(1, total)), gl.DYNAMIC_DRAW);
  dernierDessin = { appels: 0, detailles, boites: groupes[3].length + groupes[7].length, libres: libres.length - reparti.boites.length, plans: parPlan.length, triangles: reparti.triangles };
  return { groupes, decalages, t, parPlan, decalagesLibres, vehicules };
}
// Le tangage et le roulis d'un véhicule : la pente du sol sous lui ; en l'air, ceux du pilote.
function penteDe(v, V) {
  if (v === monAvatar() && explo.actif && explo.vehicule === 'avion') return [-explo.montee, explo.roulis];
  if (objets.fiches?.[modeleDe(v)]?.genre === 'velo' && v.roule) return [pente0(v, V)[0], -v.roule.braquage * Math.min(1, Math.abs(v.roule.vite) / 9) * 0.75];   // un deux-roues se penche dans les virages
  if (v.vehicule === 'bateau' || (v.vole ?? 0) > 1) return [Math.sin(performance.now() / 900 + v.phase) * 0.02, Math.sin(performance.now() / 1300 + v.phase) * 0.03];
  return pente0(v, V);
}
function pente0(v, V) {
  const s = Math.sin(v.angle), c = Math.cos(v.angle), l = 1.3 * V.echelle, devant = solA(v.x + s * l, v.z + c * l) - solA(v.x - s * l, v.z - c * l), cote = solA(v.x + c, v.z - s) - solA(v.x - c, v.z + s);
  return [-Math.atan2(devant, 2 * l), Math.atan2(cote, 2)];
}
// Les bras de qui conduit : calculés une fois par modèle et par corps (habitants.js : bras).
// Un coup dure une fraction de seconde : le nuancier reçoit le geste (5 la garde, 6 le poing, 7 le pied, 8 un coup reçu) et où il en est.
function codeLutte(v) { const l = v.lutte, t = performance.now(); if (!l || v.pose || t < l.debut || t > l.debut + l.duree) return undefined; return l.code + Math.min(0.98, (t - l.debut) / l.duree); }
const CODES_POSES = { salue: 2, danse: 3, boit: 4, applaudit: 11, incline: 12, montre: 13, fete: 14 };
// Une expression vient et s'en va en douceur : le nuancier reçoit laquelle, et son poids dans la partie décimale. D'une expression à l'autre, on repasse par le repos.
function expression(v) {
  const voulu = CODES_POSES[v.pose], t = performance.now(), x = v.expression ??= { code: 0, k: 0, t }; const dt = Math.min(0.1, (t - x.t) / 1000); x.t = t;
  if (!voulu && x.k <= 0) return undefined; if (voulu && x.k <= 0) x.code = voulu;
  x.k = Math.max(0, Math.min(1, x.k + (voulu === x.code ? dt / 0.45 : -dt / 0.38))); return x.k > 0 ? x.code + 0.97 * x.k : undefined;
}
const BRAS = new Map(); function brasDe(v) {
  const m = v.vehicule ? modeleDe(v) : 'genoux', velo = v.vehicule === 'velo' || objets.fiches?.[m]?.genre === 'velo', k = Math.round(v.apparence.taille * 20) / 20, cle = `${m}|${v.corps}|${k}`; if (!BRAS.has(cle)) { const p = habitants.corps[v.corps ?? 0].pivots; BRAS.set(cle, coderBras(bras(p, velo ? 0.62 : -0.12, (PRISES[m] ?? PRISES.volant).map((x) => x / k)))); } return BRAS.get(cle);
}
// Le modèle de chacun : celui qu'il a choisi (modifierCorps), sinon toujours le même, tiré de son identifiant.
const MODELES_VOITURES = { compacte: 'voiture', citadine: 'citadine', berline: 'berline', suv: 'suv', sportive: 'sportive', pickup: 'pickup', fourgon: 'fourgon', moto: 'moto', scooter: 'scooter' }, MODELES_VELOS = { classique: 'velo', ville: 'velo-ville', 'tout-terrain': 'vtt' };
const tire = (v, o, sel) => { const l = Object.keys(o); return l[hacher(`${sel}:${v.id ?? ''}`) % l.length]; };
function modeleDe(v) { if (explo.modele && v === monAvatar() && objets.a?.(explo.modele)) return explo.modele; if (v.vehicule === 'voiture' || v.vehicule === 'velo') { const o = v.vehicule === 'voiture' ? MODELES_VOITURES : MODELES_VELOS, n = o[v[v.vehicule === 'voiture' ? 'saVoiture' : 'sonVelo'] ?? tire(v, o, v.vehicule)]; return objets.a?.(n) ? n : v.vehicule; } return v.vehicule; }
// Ce qui tourne dans un véhicule : les roues selon le chemin parcouru, le braquage selon le virage, l'hélice tant qu'on avance.
function rouler(v) {
  const m = performance.now() / 1000, r = v.roule ??= { x: v.x, z: v.z, a: v.angle, t: m, roue: 0, braquage: 0, helice: 0, vite: 0 }, dt = m - r.t; if (dt < 0.004) return; const d = (v.x - r.x) * Math.sin(v.angle) + (v.z - r.z) * Math.cos(v.angle), da = Math.atan2(Math.sin(v.angle - r.a), Math.cos(v.angle - r.a));
  if (Math.abs(d) < 8 && dt < 0.5) { const rayon = v.vehicule === 'velo' ? 0.345 : 0.335; r.roue = (r.roue + d / rayon) % (Math.PI * 200); r.vite += (d / dt - r.vite) * Math.min(1, dt * 4); const b = Math.abs(d) > 0.004 ? Math.max(-0.55, Math.min(0.55, Math.atan((da * 2.58) / d))) : 0; r.braquage += (b - r.braquage) * Math.min(1, dt * 7); r.helice = (r.helice + dt * (v.vehicule === 'avion' ? 14 + Math.min(60, Math.abs(r.vite) * 3) : r.vite * 6)) % (Math.PI * 200); }
  Object.assign(r, { x: v.x, z: v.z, a: v.angle, t: m });
}
// Les véhicules et le mobilier sculptés (objets.js) : le solide, puis les vitres.
function dessinerObjets(vehicules, vp, oeil, verre, ombres = false) {
  if (!objets.pret || SANS.has('objets')) return; const N = paysage.etat.L.nuit; objets.ouvrir(paysage.lumiere, vp, verre, Math.max(0, Math.min(1, N * 1.6 + paysage.etat.L.couvert * 0.3 - 0.1)));
  for (const { v, V } of vehicules) { const d = Math.hypot(v.x - oeil[0], v.z - oeil[2]); dernierDessin.appels += objets.vehicule(modeleDe(v), poserVehicule([v.x, v.y ?? 0, v.z], v.angle, penteDe(v, V), v.ech * 1), v.couleur.rgb, { ...v.roule, loin: ombres || d > 45 }, verre); }
  dernierDessin.appels += objets.mobilier(verre, ombres);
}
// Les corps libres : un appel de dessin par plan et par passe (solide, puis lumière).
function dessinerCorpsLibres({ parPlan, decalagesLibres, vehicules }, vp, oeil, t, solide) {
  if (objets.pret) vehicules = [];   // sculptés : dessinerObjets
  if (!parPlan.length && !vehicules.length) return;
  const Q = P.corpsLibre;
  paysage.lumiere(Q, vp); gl.uniform1f(Q.u.uSolide, solide ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texEtat); gl.uniform1i(Q.u.uEtat, 0);
  for (const { v, V, decalage } of vehicules) {
    const m = solide ? V.solide : V.lumiere; if (!m) continue;
    const a = penteDe(v, V);
    gl.uniform1f(Q.u.uDemarche, V.demarche); gl.uniform1f(Q.u.uEchelle, V.echelle); gl.uniform3f(Q.u.uPente, a[0], a[1], habitants.pret && ASSISES[v.vehicule] ? ASSISES[v.vehicule][1] : V.siege);
    gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, NUMEROS); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 4, decalage * 4); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, 1);
  }
  gl.uniform1f(Q.u.uEchelle, 0);
  parPlan.forEach(([e, liste], k) => {
    const x = PLANS.get(e), m = solide ? x?.solide : x?.lumiere;
    if (!m) return;
    gl.uniform1f(Q.u.uDemarche, x.demarche);
    gl.bindVertexArray(m.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, NUMEROS); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 4, decalagesLibres[k] * 4);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, liste.length);
    dernierDessin.appels += 1;
  });
}
function dessinerCorps({ groupes, decalages, ...libres }, vp, oeil, t, solide) {
  dessinerCorpsLibres(libres, vp, oeil, t, solide);
  const Q = P.corpsInst;
  paysage.lumiere(Q, vp); gl.uniform1f(Q.u.uSolide, solide ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texEtat); gl.uniform1i(Q.u.uEtat, 0);
  for (let f = 0; f < 4; f += 1) {
    const g = (solide ? 0 : 4) + f;
    if (!groupes[g].length) continue;
    gl.uniform1f(Q.u.uForme, f);
    gl.bindVertexArray(FORMES[f].vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, NUMEROS); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 4, decalages[g] * 4);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, FORMES[f].n, groupes[g].length);
    dernierDessin.appels += 1;
  }
  if (!habitants.pret) return;
  const H = habitants.programme; let pose = false;
  for (let k = 0; k < 4; k += 1) {
    const g = 8 + (solide ? 0 : 4) + k; if (!groupes[g].length) continue;
    if (!pose) { pose = true; paysage.lumiere(H, vp); gl.uniform1f(H.u.uSolide, solide ? 1 : 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texEtat); gl.uniform1i(H.u.uEtat, 0); if (rendu && solide) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); }
    habitants.dessiner(k >> 1, k & 1, groupes[g].length, decalages[g]); dernierDessin.appels += 1;
  }
  if (pose) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
}

function dessiner(t) {
  TR.n = 0; PT.n = 0; TRP.n = 0;
  const cp = Math.cos(vue.tangage), solCible = Math.max(0, solA(vue.cibleC[0], vue.cibleC[2])), centre = [vue.cibleC[0], vue.cibleC[1] + solCible, vue.cibleC[2]];
  if (explo.actif || derniereVue) { vivreTour(dtImage, explo.actif ? [explo.x, explo.y + OEIL, explo.z] : derniereVue.oeil); arriverAEtage(); }   // avant l'œil : la cabine et celui qu'elle porte montent ensemble
  let oeil, regard;
  if (explo.actif) {
    const bal = calme || explo.vol ? 0 : Math.sin(explo.pas * 3.6) * 0.028 * Math.min(1, Math.hypot(explo.vx, explo.vz) / 2), ct = Math.cos(explo.tangage);
    if (explo.de && (explo.de.t += dtImage / explo.de.duree) >= 1) explo.de = null; const haut = hauteurOeil(), de = resteDeVue(), cap = explo.lacet + de[3];
    oeil = [explo.x + de[0], explo.y + explo.pied + haut + bal + de[1], explo.z + de[2]]; regard = [oeil[0] - Math.sin(cap) * ct, oeil[1] + Math.sin(explo.tangage), oeil[2] - Math.cos(cap) * ct];
    if (vuDuDehors()) {   // du dehors : derrière soi (ou devant, le temps d'un geste), au-dessus du sol, jamais dans un mur
      const R = explo.vehicule ? CONDUITE[explo.vehicule].recul : explo.pose?.vue ? (innerWidth < innerHeight ? 4.3 : 3.5) : innerWidth < innerHeight ? 4.7 : 4.4, bas = explo.pose?.vue ? (innerWidth < innerHeight ? 0.95 : 0.6) : innerWidth < innerHeight ? 1 : 0.17, r0 = explo.recul ?? 0.47, w = explo.vehicule ? 1 : Math.max(0, Math.min(1, (r0 - 0.45) / 1.8)), cx = explo.x + de[0], cy = explo.y + explo.pied + de[1] + (explo.vehicule ? 1.7 : haut - bas * w), cz = explo.z + de[2], t2 = explo.tangage + (Math.max(-1.2, Math.min(0.45, explo.tangage)) - 0.1 - explo.tangage) * w, c2 = Math.cos(t2);
      let q = explo.dehors ? Math.max(0.6, solides.portee([cx, cy, cz], [Math.sin(cap) * c2, -Math.sin(t2), Math.cos(cap) * c2], R)) : 0; explo.recul = q = calme ? q : approcher(r0, q, dtImage, !explo.dehors ? (explo.de && explo.de.t < 0.75 ? 0.4 : 9) : q < r0 ? 22 : 3.5);   // un mur la rapproche vite, sans sauter ; elle recule ensuite doucement
      oeil = [cx + Math.sin(cap) * c2 * q, cy - Math.sin(t2) * q, cz + Math.cos(cap) * c2 * q]; oeil[1] = Math.max(oeil[1], solA(oeil[0], oeil[2]) + 0.5, -0.6); regard = q > 0.05 ? [cx, cy, cz] : [oeil[0] - Math.sin(cap) * ct, oeil[1] + Math.sin(explo.tangage), oeil[2] - Math.cos(cap) * ct];
    } else explo.recul = 0.45;   // quand on se regarde, la vue part de l'œil et s'éloigne
  } else {
    oeil = [centre[0] + vue.distance * cp * Math.sin(vue.lacet), centre[1] + vue.distance * Math.sin(vue.tangage), centre[2] + vue.distance * cp * Math.cos(vue.lacet)];
    oeil[1] = Math.max(oeil[1], solA(oeil[0], oeil[2]) + 1.6, 0.4); regard = centre;
  }
  const fov = explo.actif ? 1.15 : 0.85, aspect = canvas.width / canvas.height, dessus = explo.actif && dansTour(oeil[0], oeil[1] - 1.2, oeil[2]) ? 1.7 : oeil[1] - solA(oeil[0], oeil[2]);
  if (secousse > 0.01) { const q = secousse * 0.05; oeil = [oeil[0] + Math.sin(t * 71) * q, oeil[1] + Math.sin(t * 93) * q, oeil[2] + Math.cos(t * 83) * q]; secousse *= Math.exp(-dtImage * 7); }
  const cam = regarder(oeil, regard); montrerLutte(); chercherUsage(dtImage); peindreEcran(dtImage); const dansLaTour = explo.actif && dansTour(oeil[0], oeil[1] - 1.2, oeil[2]);
  // Ce qui est plus près que « pres » n'est pas dessiné. À pied, même tout en haut d'une tour, on voit le toit sous ses pieds ; en vol, on peut raser un mur.
  const pres = explo.actif ? (explo.vol || explo.vehicule === 'avion' ? Math.max(0.12, Math.min(0.6, dessus * 0.05)) : 0.12) : Math.max(0.12, Math.min(12, dessus * 0.05)), vp = mul(perspective(fov, aspect, pres, 60_000), cam.m);
  derniereVue = { oeil, cam, fov, aspect };
  direOu(explo.actif ? explo.x : vue.cibleC[0], explo.actif ? explo.z : vue.cibleC[2], t);
  paysage.avancer(oeil, t, lumiereDuMoment(), dtImage);
  const tous = visibles();
  const groupes = preparerCorps(oeil, t); objets.trier(oeil, paysage.qualite(), dansLaTour ? (oeil[1] - tour.y0 > 5 ? 2 : 1) : 0); objets.glisser?.();
  // Les quatre salles les plus proches éclairent ce qu'elles contiennent (paysage.js : lampesSalle).
  paysage.etat.salles.fill(0); scene.salles.map((s) => [Math.hypot(s.x - oeil[0], s.z - oeil[2]), s]).sort((a, b) => a[0] - b[0]).slice(0, 4).forEach(([, s], i) => paysage.etat.salles.set([s.x, s.z, Math.cos(-s.a), Math.sin(-s.a)], i * 4));
  const reglerTour = (u, passe) => { const e = tour.entree; gl.uniform4f(u.uOuvert, tour.b.x, tour.b.z, dansLaTour ? 2 : 1, 0); gl.uniform4f(u.uPorte, e.x, e.z, Math.cos(e.rot), Math.sin(e.rot)); gl.uniform4f(u.uTrou, tour.noyau.x, tour.noyau.z, Math.cos(tour.noyau.rot), Math.sin(tour.noyau.rot)); gl.uniform1f(u.uPasse, passe); };
  const lots = (l) => { for (const b of l) if (b.n) { gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, b.sommets, b.n); } };
  // Toute la ville avec le programme ordinaire ; la tour où l'on entre, et elle seule, avec celui qui a des trous et une lumière du dedans.
  const laTour = (m) => { if (tour) { paysage.lumiere(P.tourOuverte, m); reglerTour(P.tourOuverte.u, 0); lots([DEDANS.boites, DEDANS.tours, DEDANS.seule, DEDANS.seuleBoite]); } };
  trierBatiments(oeil); const dessinerBatiments = (m) => { if (dansLaTour) laTour(m); const u = P.batiments.u; paysage.lumiere(P.batiments, m); if (tour) gl.uniform4f(u.uOuvert, tour.b.x, tour.b.z, 1, 0); else gl.uniform4f(u.uOuvert, 0, 0, 0, 0); lots([BOITES, TOURS]); if (!dansLaTour) laTour(m); };

  // Les ombres, vues du soleil ; puis le solide : le sol, les arbres, les bâtiments, les corps ; puis le ciel, derrière tout.
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
  const recul = explo.actif ? 70 + Math.min(900, dessus * 2) : Math.min(1600, 40 + vue.distance * 0.9), f = cam.z.map((v) => -v);
  paysage.passeOmbres(explo.actif ? [oeil[0] + f[0] * recul * 0.6, oeil[1] - dessus * 0.8, oeil[2] + f[2] * recul * 0.6] : centre, recul, (m) => { dessinerBatiments(m); dessinerObjets(groupes.vehicules, m, oeil, false, true); dessinerCorps(groupes, m, oeil, t, true); dessinerCorps(groupes, m, oeil, t, false); }, explo.actif ? [oeil[0] + f[0] * 12, oeil[1] - Math.min(dessus, 30) * 0.8, oeil[2] + f[2] * 12] : centre);
  dernierDessin.appels = 0;
  if (rendu) rendu.commencer(canvas.width, canvas.height); else gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
  if (!SANS.has('batiments')) dessinerBatiments(vp);
  dessinerObjets(groupes.vehicules, vp, oeil, false);
  dessinerCorps(groupes, vp, oeil, t, true);
  paysage.solide(vp, cam.z.map((v) => -v));
  paysage.ciel(cam, Math.tan(fov / 2), aspect, vp);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  paysage.eau(vp);

  const C = P.corps;
  paysage.lumiere(C, vp);
  const corps = (mesh, modele, couleur, mode, alpha = 1) => { gl.bindVertexArray(mesh.vao); gl.uniformMatrix4fv(C.u.uModele, false, modele); gl.uniform3fv(C.u.uCouleur, couleur); gl.uniform1f(C.u.uMode, mode); gl.uniform1f(C.u.uAlpha, alpha); gl.drawArrays(gl.TRIANGLES, 0, mesh.n); };
  const nuit = paysage.etat.L.nuit, lueur = 0.12 + nuit * 0.88;   // les lumières se voient la nuit, à peine le jour

  // La flèche du Relais : son cristal, et un fil de lumière la nuit.
  corps(M.diamant, mul(poser(0, SPIRE.h + 4, 0, t * 0.4), etirer(0, 0, 0, 1.6, 3.2, 1.6)), [0.75, 0.93, 1], 2, 1);
  point([0, SPIRE.h + 4, 0], [0.6, 0.85, 1], 0.9 * lueur, 700);
  // Les salles de verre, leur hologramme et leurs lampes.
  for (const s of scene.salles) {
    for (const m of s.murs) corps(M.cube, mul(poser(m.x, m.y + 0.01, m.z, m.rot), etirer(0, 0, 0, m.w, m.h - 0.02, m.d)), [0.85, 0.95, 1], 2, 1);
    if (!HDR) corps(M.diamant, mul(poser(s.x, 3.4, s.z, t * 0.6), etirer(0, 0, 0, 0.5, 0.8, 0.5)), [0.55, 0.85, 1], 0, 0.9);
    if (!HDR) for (const [u, w] of [[-7, -7], [7, -7], [7, 7], [-7, 7]]) { const c = Math.cos(-s.a), n = Math.sin(-s.a); point([s.x + u * c + w * n, 9.2, s.z - u * n + w * c], [1, 0.82, 0.55], 0.8 * lueur, 420); }
  }
  for (const l of scene.lampes ?? []) { if (Math.abs(l[0] - oeil[0]) + Math.abs(l[2] - oeil[2]) > 900) continue; point(l, HDR ? [5, 3.4, 1.8] : [1, 0.8, 0.5], lueur, HDR ? 150 : 560); if (HDR && nuit > 0.1) point(l, [0.5, 0.33, 0.17], nuit, 1500); }
  // Les feux des tours hautes, la nuit.
  if (nuit > 0.3) for (const b of scene.batiments) if (b.h > 70) point([b.x, (b.y ?? 0) + b.h + 1, b.z], [1, 0.25, 0.18], (0.5 + 0.5 * Math.sin(t * 1.6 + b.graine)) * nuit, 260);
  // Les chantiers du monde physique, et ceux du Pays : un échafaudage et une grue.
  for (const o of [...scene.chantiers, ...scene.entites.filter((x) => x.type === 'travaux' && x.donnees.etat === 'chantier')]) {
    const y = o.sol ?? 0, h = Math.max(o.h, 8), l = o.type === 'travaux' ? 10 : 18, amb = [0.5, 0.34, 0.14];
    if (HDR) { point([o.x + l / 2, y + h + 14, o.z + l / 2], [1, 0.4, 0.3], (0.4 + 0.4 * Math.sin(t * 3)) * lueur, 200); continue; }
    for (let e = 0; e <= h; e += 4) aretes(o.x, y + e, o.z, l, 0.01, l, amb, 0.6);
    aretes(o.x, y, o.z, l, h, l, amb, 0.9); trait([o.x + l / 2, y, o.z + l / 2], [o.x + l / 2, y + h + 14, o.z + l / 2], amb, 1); trait([o.x + l / 2, y + h + 14, o.z + l / 2], [o.x - l * 0.8, y + h + 14, o.z - 4], amb, 1);
    point([o.x + l / 2, y + h + 14, o.z + l / 2], [1, 0.4, 0.3], (0.4 + 0.4 * Math.sin(t * 3)) * lueur, 200);
  }
  // Les citoyens : les agents en hologramme, chacun sur son anneau de lumière (les humains aussi). Les anneaux des citoyens
  // à moins de 30 m se dessinent sans test de profondeur (§ 8) ; la bande de la clé et l'insigne des charges sont dessinés
  // par le Monde, jamais par le corps.
  dessinerCorps(groupes, vp, oeil, t, false); dessinerObjets(groupes.vehicules, vp, oeil, true);
  if (tour) { paysage.lumiere(P.tourOuverte, vp); reglerTour(P.tourOuverte.u, 1); lots([DEDANS.seule, DEDANS.seuleBoite]); }   // ses vitres, par-dessus ce qu'elles laissent voir
  for (const v of tous) {
    const loin = Math.hypot(v.x - oeil[0], v.y + 1 - oeil[1], v.z - oeil[2]); if (loin > 900) continue;
    traitsVers = loin < 30 ? TRP : TR;
    const c = v.couleur.rgb, c2 = v.apparence.couleur2 || c, k = v.apparence.taille, e = v.ech ?? 1, y = v.y ?? 0, sol = y - (v.vole ?? 0) + 0.06;
    // Qui vient de se téléporter : des étincelles qui montent et un anneau qui s'ouvre.
    if (v.eclat > 0) { const q = v.eclat; v.eclat = Math.max(0, q - dtImage * 0.9); cercle(v.x, sol, v.z, (0.3 + (1 - q) * 1.6) * e * k, [0.75, 0.92, 1], q, 30); for (let i = 0; i < 16; i += 1) { const a = i * 2.4 + v.phase, h = ((i * 0.137 + (1 - q) * 1.3) % 1) * 2.4; point([v.x + Math.cos(a) * 0.42 * e, y + h * e * k, v.z + Math.sin(a) * 0.42 * e], [0.75, 0.92, 1], q * (0.5 + nuit * 0.5), 110); } }
    // L'aura : des anneaux qui respirent autour du corps, à la seconde couleur.
    if (v.apparence.aura) { for (let i = 0; i < 3; i += 1) cercle(v.x, y + (0.5 + i * 0.5) * e * k, v.z, (0.75 + 0.1 * Math.sin(t * 1.5 + i + v.phase)) * e * k, c2, 0.3, 26); point([v.x, y + e * k, v.z], c2, 0.3 * lueur, 500 * k * e); }
    // Les particules : des éclats qui montent autour de lui.
    if (v.apparence.particules) for (let i = 0; i < 6; i += 1) { const a = v.phase + i * 1.047 + t * 0.6, h = ((t * 0.6 + i * 0.37 + v.phase) % 2.2) / 2.2; point([v.x + Math.cos(a) * 0.6 * k * e, y + h * 2.2 * e * k, v.z + Math.sin(a) * 0.6 * k * e], c2, 0.8 * (1 - h), 40 * e); }
    // Au sol : un fin anneau à la bande de sa clé ; qui tient une charge porte une étincelle dorée.
    const an = explo.actif ? 0.16 : 0.75;   // à pied, l'anneau se fait oublier
    if (v.bande) for (let b = 0; b < 3; b += 1) { const a0 = b * 2.094 + 0.2, l = 0.62 * e; for (let q = 0; q < 8; q += 1) trait([v.x + Math.cos(a0 + q * 0.22) * l, sol, v.z + Math.sin(a0 + q * 0.22) * l], [v.x + Math.cos(a0 + (q + 1) * 0.22) * l, sol, v.z + Math.sin(a0 + (q + 1) * 0.22) * l], v.bande[b], an); }
    if (choisi?.avatar === v) cercle(v.x, sol, v.z, 0.95 * e, [1, 1, 1], 0.8, 30);
    if (v.mandats) point([v.x, y + 2.35 * e * k, v.z], [1, 0.82, 0.35], 0.9, 60 * e);
    if (v.id === moi?.citoyen) cercle(v.x, sol, v.z, 0.8 * e, [1, 0.85, 0.4], explo.actif ? 0.12 : 0.9, 30);
  }
  traitsVers = TR;
  // Les arcs du registre.
  for (const k of arcs) {
    const tete = Math.min(1, k.t), queue = Math.max(0, k.t - 0.35), N = 26;
    for (let i = 0; i < N; i += 1) {
      const u0 = queue + (tete - queue) * (i / N), u1 = queue + (tete - queue) * ((i + 1) / N);
      trait(surArc(k, u0), surArc(k, u1), k.couleur, 0.9 * ((i + 1) / N) * Math.min(1, (1.35 - k.t) * 3));
    }
    if (k.t <= 1) point(surArc(k, k.t), k.couleur, 1, 420);
    else point(k.b, k.couleur, (1.35 - k.t) * 2.5, 900);
  }

  gl.useProgram(P.traits.p); gl.bindVertexArray(TR.vao);
  gl.uniformMatrix4fv(P.traits.u.uVP, false, vp); gl.uniform3fv(P.traits.u.uCam, oeil);
  gl.bindBuffer(gl.ARRAY_BUFFER, TR.b); gl.bufferData(gl.ARRAY_BUFFER, TR.d.subarray(0, TR.n * TR.foulee), gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.LINES, 0, TR.n);
  gl.useProgram(P.points.p); gl.bindVertexArray(PT.vao);
  gl.uniformMatrix4fv(P.points.u.uVP, false, vp); gl.uniform3fv(P.points.u.uCam, oeil); gl.uniform1f(P.points.u.uPx, canvas.height / 900);
  gl.bindBuffer(gl.ARRAY_BUFFER, PT.b); gl.bufferData(gl.ARRAY_BUFFER, PT.d.subarray(0, PT.n * PT.foulee), gl.DYNAMIC_DRAW);
  gl.drawArrays(gl.POINTS, 0, PT.n);
  // Les anneaux des citoyens proches, par-dessus tout (sans test de profondeur).
  if (TRP.n) {
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(P.traits.p); gl.bindVertexArray(TRP.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, TRP.b); gl.bufferData(gl.ARRAY_BUFFER, TRP.d.subarray(0, TRP.n * TRP.foulee), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.LINES, 0, TRP.n);
    gl.enable(gl.DEPTH_TEST);
  }
  paysage.pluie(vp);
  gl.depthMask(true);
  if (rendu) rendu.finir({ pres, loin: 60_000, tanX: Math.tan(fov / 2) * aspect, tanY: Math.tan(fov / 2), temps: t, nuit, masque: voeux.has('masque'), contact: !TELEPHONE && paysage.qualite() > 0 && !SANS.has('contact') });

  // Les étiquettes : les lieux et les institutions toujours, les citoyens les plus proches.
  ecran = [];
  const candidats = [];
  for (const e of scene.entites) {
    if (e.avatar && (e.avatar.cache || (explo.actif && !vuDuDehors() && e.id === moi?.citoyen))) continue;
    const p = e.avatar ? [e.avatar.x, (e.avatar.y ?? 0) + 2.15 * (e.avatar.ech ?? 1) * e.avatar.apparence.taille, e.avatar.z] : e.p;
    const s = projeter(vp, p, largeur, hauteur);
    if (!s || s.x < -40 || s.y < -20 || s.x > largeur + 40 || s.y > hauteur + 40) continue;
    const d = Math.hypot(p[0] - oeil[0], p[1] - oeil[1], p[2] - oeil[2]);
    candidats.push({ e, s, d });
    // Un citoyen se choisit par son corps (au milieu de la silhouette), même sans étiquette.
    if (e.avatar) { const m = projeter(vp, [e.avatar.x, (e.avatar.y ?? 0) + 1.1 * (e.avatar.ech ?? 1), e.avatar.z], largeur, hauteur); if (m) ecran.push({ x: m.x, y: m.y, e, d }); }
  }
  // Priorité : la flèche, les grandes institutions, les lieux, les entreprises, les chantiers, les citoyens proches, puis
  // les fonctions fondatrices. Une étiquette qui en chevaucherait une plus importante n'est pas posée (on la lit de plus près).
  const PRINCIPALES = new Set(['Assemblée', 'Conseil technique', 'Institution économique', 'Médiation', 'Archives']);
  const rang = (c) => (c.e === choisi ? -1 : c.e.avatar && c.d < 45 ? -0.5 : c.e.avatar && choisi?.type === 'lieu' && c.e.avatar.salle === choisi.id ? 0.5 : { spire: 0, cite: 1.5, lieu: 2, travaux: 2.5, entreprise: 3, chantier: 3, parcelle: 3, citoyen: 4 }[c.e.type] ?? (PRINCIPALES.has(c.e.donnees?.nom) ? 1 : 5));
  const citoyensProches = new Set(candidats.filter((c) => c.e.type === 'citoyen').sort((a, b) => a.d - b.d).slice(0, 40));
  const ordre = candidats.filter((c) => c.e.type !== 'citoyen' || citoyensProches.has(c)).sort((a, b) => rang(a) - rang(b) || a.d - b.d);
  // Les bulles : la parole en cours de chaque lieu, au-dessus de celui qui l'a dite (de près seulement). La plus ancienne garde sa
  // place, les autres se rangent au-dessus ; les noms, posés ensuite, ne passent jamais sous une bulle ni sous un bouton.
  const poses = panneauxVisibles(), aDire = [];
  const maintenant = performance.now(), voix = [...avatars.values()].filter((v) => !v.cache && v.dit && v.dit.fin > maintenant && !(explo.actif && v.id === moi?.citoyen)).map((v) => ({ parole: v.dit, orateur: v, age: Math.min(DUREE_BULLE / 2, (v.dit.fin - maintenant) / 1000), fin: v.dit.fin }));
  for (const b of [...voix, ...scene.salles.map((sl) => sl.bulle)]) {
    if (!b || (b.orateur.dit?.fin > maintenant && b.parole !== b.orateur.dit)) continue;
    const o = b.orateur, tete = (o.y ?? 0) + 2.15 * (o.ech ?? 1) * (o.apparence?.taille ?? 1), pr = projeter(vp, [o.x, tete + 0.5, o.z], largeur, hauteur), nom = projeter(vp, [o.x, tete, o.z], largeur, hauteur), d = Math.hypot(o.x - oeil[0], tete - oeil[1], o.z - oeil[2]);
    if (!pr || !nom || d > 240 || pr.x < 0 || pr.x > largeur || pr.y < 0 || pr.y > hauteur) continue;
    aDire.push({ b, d, x: pr.x, y: Math.min(pr.y, nom.y - 30), ordre: b.fin ?? maintenant + (DUREE_BULLE - b.age) * 1000 });
  }
  aDire.sort((a, b) => a.ordre - b.ordre || (a.b.parole.id < b.b.parole.id ? -1 : 1));
  for (const [k, q] of aDire.entries()) {
    const bl = bulle(k), p = q.b.parole;
    if (bl.id !== p.id || bl.large !== largeur) { bl.qui.textContent = `${p.nom} `; bl.quoi.textContent = p.texte.length > 150 ? `${p.texte.slice(0, 149)}…` : p.texte; bl.div.style.borderColor = q.b.orateur.couleur.css; bl.div.style.display = ''; bl.id = p.id; bl.large = largeur; bl.w = bl.div.offsetWidth; bl.h = bl.div.offsetHeight; }
    q.w = bl.w; q.h = bl.h;
  }
  const places = placerBulles(aDire, { largeur, hauteur, pris: poses });
  for (const [k, { b, d }] of aDire.entries()) {
    const bl = bulles[k], ou = places[k]; if (!ou) { bl.div.style.display = 'none'; continue; }
    poses.push(ou); bl.div.style.opacity = String(Math.max(0, Math.min(1, b.age / 0.35, (DUREE_BULLE - b.age) / 0.5) * Math.min(1, (240 - d) / 60)));
    bl.div.style.transform = `translate(${ou.x0.toFixed(1)}px, ${ou.y0.toFixed(1)}px)`; if (bl.div.style.display === 'none') bl.div.style.display = '';
  }
  for (let k = aDire.length; k < bulles.length; k += 1) if (bulles[k].div.style.display !== 'none') bulles[k].div.style.display = 'none';
  const dansUneTour = explo.actif && dansTour(explo.x, explo.y, explo.z);
  let i = 0;
  for (const c of ordre) {
    const e = c.e;
    const loin = e.type === 'citoyen' ? 210 : e.type === 'cite' ? 9000 : e.type === 'spire' ? 6000 : e.type === 'travaux' ? 1600 : rang(c) === 5 ? 260 : 900;
    const opacite = Math.max(0, Math.min(1, (loin - c.d) / (loin * 0.35))) * Math.max(0, 1 - Math.max(0, -c.s.x, c.s.x - largeur) / 30);   // il s'efface en sortant de l'écran
    if (opacite <= 0.02 || (dansUneTour && c.d > (e.type === 'citoyen' ? 30 : 0))) continue;   // dans un bâtiment, les noms du dehors ne traversent pas les murs
    const l = (e.nom.length + (e.type === 'citoyen' ? 2 : 0)) * (e.type === 'cite' ? 7.7 : 6.6) + 16, mx = Math.min(largeur / 2, l / 2 + 6), ex = Math.max(mx, Math.min(largeur - mx, c.s.x)), boite = { x0: ex - l / 2, x1: ex + l / 2, y0: c.s.y - 24, y1: c.s.y - 2 };
    if (poses.some((b) => b.x0 < boite.x1 && boite.x0 < b.x1 && b.y0 < boite.y1 && boite.y0 < b.y1)) continue;
    poses.push(boite);
    ecran.push({ x: ex, y: c.s.y - 13, e, d: c.d });   // ce qu'on voit écrit, on peut le toucher ; près du bord, le nom glisse vers l'intérieur au lieu d'être coupé
    const et = etiquette(i);
    const humain = e.type === 'citoyen' && e.avatar.genre === 'humain';
    const classe = `etiquette ${e.type === 'citoyen' ? (humain ? 'humain' : 'agent') : e.type}${choisi === e ? ' choisi' : ''}`;
    if (et.classe !== classe) { et.div.className = classe; et.classe = classe; }
    const ecrit = e.type === 'citoyen' ? `${signe(e.avatar.genre)} ${e.nom}` : e.nom;
    if (et.texte !== ecrit) { et.div.textContent = ecrit; et.texte = ecrit; }
    const fond = e.type === 'citoyen' && !humain ? e.avatar.couleur.css : '';
    if (et.fond !== fond) { et.div.style.background = fond ? `color-mix(in srgb, ${fond} 78%, #04101f)` : ''; et.fond = fond; }
    et.div.style.opacity = String(opacite);
    et.div.style.transform = `translate(${ex.toFixed(1)}px, ${(c.s.y - 4).toFixed(1)}px) translate(-50%, -100%)`;
    if (et.div.style.display === 'none') et.div.style.display = '';
    i += 1;
  }
  for (let k = i; k < stock.length; k += 1) if (stock[k].div.style.display !== 'none') stock[k].div.style.display = 'none';
}

// ——— Vivre ensemble (D61, src/monde/vivre.js) ———
// Les actes se signent ici, avec le trousseau du guichet (même navigateur, même origine) : ses clés ne sortent pas.
// Le réseau coupé se dit dans la langue de la page : le navigateur, lui, dit « Failed to fetch » en anglais.
const joindre = (adresse, options) => fetch(adresse, options).catch(() => { throw new Error(t('Le Pays ne répond pas : la connexion est coupée. Ce que vous avez écrit reste ici.', 'The Country is not answering: the connection is cut. What you wrote stays here.')); });
let trousseau = null;
async function preparerActes() {
  const envoyer = async (corps) => {
    const r = await joindre('/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pays-Langue': langue() }, body: JSON.stringify(corps) }), d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.erreur || t(mt`Refusé (${r.status}).`, mt`Refused (${r.status}).`)), { statut: r.status });
    return d;
  };
  trousseau = creerTrousseau({ magasin: magasinIndexedDB(), envoyer, sante: async () => ({ reseau: sante.reseau ?? null, cles: Boolean(sante.cles), regles: Number(sante.regles) || 0 }), pq: await pqDisponible(), horloge: () => Date.now() + decalage });
  await trousseau.charger();
}
async function direTout(texte) {
  const o = { reseau: sante.reseau, installation: moi.identite.publique, citoyen: moi.citoyen, texte, le: Date.now() + decalage };
  const r = await joindre('/pays/dire', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pays-Langue': langue() }, body: JSON.stringify({ ...o, signature: await signerEd('pays:parole-proche:v1', o) }) }), d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.erreur || t(mt`Refusé (${r.status}).`, mt`Refused (${r.status}).`));
  return d;
}
// Une parole entendue : une bulle au-dessus de celui qui parle, huit secondes, et une ligne au bas de l'écran (pour la lire).
function entendre(x) {
  const v = avatars.get(x.de); if (v) v.dit = { id: `v${x.id}`, texte: x.texte, nom: v.nom, fin: performance.now() + 8000 };
  if (x.de !== moi?.citoyen) { vivre_.entendre(x); const p = monPoint(); son.parole(x, v && p ? Math.hypot(v.x - p[0], v.z - p[1]) : 10); }
  const ol = $('entendu'), li = document.createElement('li'), b = document.createElement('b'); b.textContent = `${signe(x.genre)} ${x.nom} `; li.append(b, x.texte); ol.append(li);
  while (ol.children.length > 6) ol.firstChild.remove();
  setTimeout(() => li.remove(), 40_000);
}
const monPoint = () => (explo.actif ? [explo.x, explo.z] : moi && avatars.get(moi.citoyen) ? [avatars.get(moi.citoyen).x, avatars.get(moi.citoyen).z] : null);
const vivre_ = creerVivre({
  moi: () => (trousseau ? moi?.citoyen ?? null : null), appeler: (action, corps) => trousseau.appeler(action, corps), dire: direTout, annoncer: (x) => annoncer(x), entrer: () => '/pays/entrer',
  nom: (id) => nomCitoyen(id) ?? TX.unCitoyen, genre: (id) => donnees?.citoyens.find((c) => c.id === id)?.genre ?? null,
  voir: (id) => { const e = scene.entites.find((x) => x.id === id); if (e) ouvrirFiche(e); },
  presents: () => { const p = monPoint(); return p ? [...avatars.values()].filter((v) => v.id !== moi?.citoyen && !v.cache).map((v) => ({ id: v.id, distance: Math.round(Math.hypot(v.x - p[0], v.z - p[1])) })).filter((x) => x.distance <= 30).sort((a, b) => a.distance - b.distance).slice(0, 12) : []; },
});

// ——— La marche (chantier D) ———
// presences : citoyen → { segment, position, horsLieu } (le flux /pays/presence) ; decalage : l'heure du Relais − la nôtre.
const presences = new Map();
let decalage = 0, sante = null, moi = null, modeMarche = false, dernierSeq = 0;
const annoncer = (t) => { $('annonce').textContent = t; };
const b64url = (o) => btoa(String.fromCharCode(...new Uint8Array(o))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf8 = (t) => new TextEncoder().encode(t);
// L'identité du guichet (même origine) : ses clés non extractibles, rangées dans IndexedDB par src/guichet/cles-web.js.
function identiteDuGuichet() {
  return new Promise((ok) => {
    let r;
    try { r = indexedDB.open('pays', 1); } catch { return ok(null); }
    r.onupgradeneeded = () => { r.result.createObjectStore('trousseau'); };
    r.onerror = () => ok(null);
    r.onsuccess = () => {
      const db = r.result;
      try { const q = db.transaction('trousseau', 'readonly').objectStore('trousseau').get('identite'); q.onsuccess = () => { db.close(); ok(q.result?.privees?.ed ? q.result : null); }; q.onerror = () => { db.close(); ok(null); }; }
      catch { db.close(); ok(null); }
    };
  });
}
const peutMarcher = () => Boolean(moi && !sante?.miroir);
function choisirMoi(identite) {
  if (!identite) return null;
  const miens = (donnees?.citoyens || []).filter((c) => c.installation === identite.publique);
  const c = miens.find((x) => x.genre === 'humain') || miens[0];
  return { identite, citoyen: c ? c.id : `humain:${identite.publique}` };
}
const signerEd = async (domaine, objet) => b64url(await crypto.subtle.sign({ name: 'Ed25519' }, moi.identite.privees.ed, utf8(`${domaine}\n${canoniqueStricte(objet)}`)));
// Un flux neuf, signé pour cette fois-ci ; tenirFlux (flux.js) en rouvre un après chaque coupure.
async function ouvrirFlux() {
  let adresse = '/pays/presence';
  if (moi) {
    const objet = { reseau: sante.reseau, installation: moi.identite.publique, citoyen: moi.citoyen, le: Date.now() + decalage };
    try { adresse += `?${new URLSearchParams({ ...objet, le: String(objet.le), signature: await signerEd('pays:presence:v1', objet) })}`; } catch { /* sans signature : la vue publique */ }
  }
  const flux = new EventSource(adresse);
  flux.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.heure) decalage = m.heure - Date.now();
    if (m.genre === 'paroles') { for (const x of m.paroles) entendre(x); return; }
    if (m.genre === 'objets' || m.genre === 'bonjour') for (const o of m.objets ?? []) recevoirEtat(o);
    if (m.genre === 'objets') return;
    if (m.genre === 'coups') { for (const c of m.coups ?? []) recevoirCoup(c); return; }
    if (m.genre === 'bonjour') { presences.clear(); for (const x of m.presents || []) presences.set(x.citoyen, x); return; }
    for (const x of m.mouvements || []) {
      if (x.parti) { presences.delete(x.citoyen); continue; }
      const avant = presences.get(x.citoyen);
      presences.set(x.citoyen, x.segment !== undefined || !avant ? x : { ...avant, position: x.position });
    }
  };
  return flux;
}
const presence = tenirFlux(ouvrirFlux, { dire: (perdu) => annoncer(perdu
  ? t('Vous ne voyez plus bouger les autres : trop de monde regarde en ce moment, ou la connexion est coupée. Nouvel essai tout seul.', 'You no longer see the others move: too many people are watching right now, or the connection is cut. Trying again on its own.')
  : t('Vous voyez de nouveau bouger les autres.', 'You can see the others move again.')) });
async function demarrerMarche() {
  sante = await (await fetch('/api/sante', { cache: 'no-store' })).json();
  decalage = (sante.heure ?? Date.now()) - Date.now();
  moi = choisirMoi(await identiteDuGuichet());
  if (moi && !sante.miroir) {
    await preparerActes().catch(() => {});
    // La clé rangée ici est-elle celle d'un citoyen ? Sinon (pas encore accepté, ou un autre Pays), on visite sans compte.
    const miens = trousseau ? await trousseau.appeler('monEtat').then((r) => r.citoyens, (e) => (e.statut === 403 || e.statut === 409 ? [] : null)) : null;
    if (miens && !miens.some((c) => c.id === moi.citoyen)) { const c = miens.find((x) => x.genre === 'humain') ?? miens[0]; moi = c ? { ...moi, citoyen: c.id } : null; if (!moi) trousseau = null; }
  }
  vivre_.demarrer();
  if (moi && explo.actif && performance.now() < finExplication) expliquer();
  if (choisi?.type === 'citoyen') ouvrirFiche(choisi);   // sa fiche était ouverte avant que l'on sache qui regarde
  const b = $('marcher');
  if (sante.miroir) { b.hidden = true; $('aller-vers-zone').hidden = true; annoncer(t('Ce Relais est un miroir : agissez sur la source pour marcher.', 'This Relay is a mirror: act on the source to walk.')); }
  else if (!moi) { b.title = t('Entrez d’abord par le guichet (« Entrer ») : votre clé y reste dans ce navigateur.', 'Enter through the front desk first (“Enter”): your key stays there, in this browser.'); }
  await presence.lancer();
}
function basculerMarche() {
  if (!moi) { annoncer(t('Pour marcher, entrez d’abord par le guichet (« Entrer ») : votre clé reste dans ce navigateur.', 'To walk, enter through the front desk first (“Enter”): your key stays in this browser.')); return; }
  modeMarche = !modeMarche;
  $('marcher').setAttribute('aria-pressed', String(modeMarche));
  canvas.classList.toggle('marche', modeMarche);
  annoncer(modeMarche ? t('Touchez le sol pour y aller. Vos déplacements sont visibles par les personnes présentes dans le Monde. Ils ne sont pas gardés dans le journal.', 'Touch the ground to go there. Your movements are visible to the people present in the World. They are not kept in the log.') : t('Marche arrêtée.', 'Walking stopped.'));
}
$('marcher').addEventListener('click', basculerMarche);
// Aller vers un point (dm) : le chemin est calculé ici (chemins.js, la carte du Relais), signé, envoyé ; un refus est dit.
async function envoyerMouvement(ici, c, allure) {
  const chemin = c.degage ? [c.depuis, ...c.chemin] : c.chemin;
  const m = { reseau: sante.reseau, installation: moi.identite.publique, citoyen: moi.citoyen, seq: (dernierSeq = Math.max(Date.now(), dernierSeq + 1)), chemin, allure, depuis: ici, le: Date.now() + decalage };
  return fetch('/pays/bouger', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pays-Langue': langue() }, body: JSON.stringify({ ...m, signature: await signerEd('pays:mouvement:v1', m) }) });
}
async function aller(cible, { nom = TX.cePoint, entrer = null, allure = 'marche' } = {}) {
  if (!peutMarcher()) { annoncer(sante?.miroir ? t('Agissez sur la source : un miroir ne reçoit pas de mouvement.', 'Act on the source: a mirror does not accept movements.') : t('Entrez d’abord par le guichet pour marcher.', 'Enter through the front desk first to walk.')); return; }
  try {
    const ici = (await (await fetch(`/pays/position/${encodeURIComponent(moi.citoyen)}`, { cache: 'no-store' })).json()).position;
    const c = chercherChemin(carte, ici, cible, { allure });
    if (!c.ok) { annoncer(c.raison); return; }
    const r = await envoyerMouvement(ici, c, allure);
    const d = await r.json();
    if (!r.ok) { annoncer(d.erreur || t(mt`Refusé (${r.status}).`, mt`Refused (${r.status}).`)); return; }
    const duree = Math.max(1, Math.round((d.fin - Date.now() - decalage) / 1000));
    annoncer([t(mt`En route vers ${nom} : environ ${duree} s.`, mt`On the way to ${nom}: about ${duree} s.`), c.suite ? t('Le chemin est long : touchez de nouveau à l’arrivée pour continuer.', 'The path is long: touch again on arrival to continue.') : '', d.message || '', d.premierPas || ''].filter(Boolean).join(' '));
    if (entrer) await entrerDans(entrer);
  } catch (e) { annoncer(t(mt`La marche n’a pas pu partir : ${e.message}`, mt`The walk could not start: ${e.message}`)); }
}
// Entrer dans un lieu : un acte au journal (entrerLieu), signé des deux clés par le trousseau, comme tous les autres (audit de décembre, CLES-13).
async function entrerDans(lieu) {
  try {
    if (!trousseau) await preparerActes();
    await trousseau.appeler('entrerLieu', { citoyen: moi.citoyen, lieu });
    annoncer(t('Vous entrerez dans le lieu à votre arrivée (l’entrée est inscrite au journal).', 'You will enter the place on arrival (the entry is written in the log).'));
  } catch (e) { annoncer(e.message); }
}
function allerVers(e, { entrer = false } = {}) {
  if (e.type === 'citoyen') {
    const v = e.avatar, cible = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([dx, dz]) => [Math.round((v.x + dx) * 10), Math.round((v.z + dz) * 10)]).find((p) => praticable(carte, p[0], p[1]));
    if (!cible) { annoncer(t('Pas de place libre à côté de cette personne.', 'No free spot next to this person.')); return; }
    return aller(cible, { nom: e.nom });
  }
  return aller(e.porteDm, { allure: e.type === 'cite' ? 'vol' : 'marche', nom: e.nom, entrer: entrer && e.type === 'lieu' ? e.donnees.salon : null });
}
// La liste « Aller vers… », au clavier : les lieux, les institutions, puis les citoyens.
function majAllerVers() {
  const sel = $('aller-vers'), garde = sel.value;
  const options = [['', t('Aller vers…', 'Go to…')], ...scene.salles.map((x) => [x.id, t(mt`Lieu : ${x.nom}`, mt`Place: ${x.nom}`)]), ...scene.tours.map((x) => [x.id, t(mt`Institution : ${x.nom}`, mt`Institution: ${x.nom}`)]), ...CITES.map((x) => [`cite:${x.nom}`, t(mt`Cité : ${x.nom}`, mt`City: ${x.nom}`)]), ...scene.entites.filter((x) => x.type === 'travaux').map((x) => [x.id, t(mt`Ouvrage : ${x.nom}`, mt`Work: ${x.nom}`)]), ...(scene.terrains || []).map((x) => [x.id, t(mt`Bâtiment : ${x.nom}`, mt`Building: ${x.nom}`)]),
    ...scene.entites.filter((x) => x.type === 'citoyen' && x.id !== moi?.citoyen).slice(0, 80).map((x) => [x.id, x.nom])];
  sel.replaceChildren(...options.map(([v, x]) => { const o = document.createElement('option'); o.value = v; o.textContent = x; return o; }));
  sel.value = garde;
}
$('aller-vers').addEventListener('change', (ev) => { const e = scene.entites.find((x) => x.id === ev.target.value); ev.target.value = ''; if (!e) return; if (explo.actif) seTeleporter(e); else { ouvrirFiche(e); if (peutMarcher()) allerVers(e); } });
// « Effets réduits » : moins de mouvement (pas de visite automatique, pas de flânerie), mémorisé dans ce navigateur.
$('effets').setAttribute('aria-pressed', String(calme));
$('effets').addEventListener('click', () => { calme = !calme; localStorage.setItem(EFFETS_REDUITS, calme ? '1' : '0'); $('effets').setAttribute('aria-pressed', String(calme)); if (calme) { visite = false; $('visite').setAttribute('aria-pressed', 'false'); } });
// Pour les essais (et la curiosité) : ce que le dernier dessin a coûté.
let msImage = 0;
window.mondeDiagnostic = () => ({ ...dernierDessin, leger: LEGER, palier: allure.n, cadence: allure.ms, repos: auRepos, petit: rendu?.petit, tours: ouvrables.map((b) => [Math.round(b.x), Math.round(b.z), b.h, b.creux.nom, b.creux.x, b.creux.z, b.creux.rot]), tour: tour && { nom: tour.creux, genre: tour.genre, n: tour.n, niveau: tour.niveau, dedans: tour.dedans, passager: tour.passager, yc: tour.yc, vers: tour.vers, ouvre: tour.ouvre, noyau: tour.noyau, etages: tour.etages }, aller: (o) => Object.assign(explo, o), meubles: (k) => tour?.decor[k] ?? [], redisposer: () => donnees && disposer(donnees), mobiles: objets.mobiles?.() ?? [], oeil: derniereVue?.oeil, pied: explo.pied, recul: explo.recul, pose: explo.pose && { ...explo.pose }, dehors: (nom) => (scene.decor ?? []).filter((o) => o.objet === nom), presence: (nom) => { for (const v of avatars.values()) if (v.nom.startsWith(nom)) return presences.get(v.id) ?? null; return null; }, avatar: (nom) => { for (const v of avatars.values()) if (v.nom.startsWith(nom)) return { x: v.x, y: v.y, z: v.z, angle: v.angle, pose: v.pose, cache: v.cache, lutte: codeLutte(v) ?? 0 }; return null; }, etats: [...etatsObjets], tourner: (lacet, tangage, cap = explo.cap) => Object.assign(explo, { lacet, tangage, cap, regard: 1e9 }), salles: scene.salles.map((s) => ({ nom: s.nom, x: s.x, z: s.z, porte: s.porte, seuil: s.seuil })), ou: [explo.x, explo.y, explo.z], essayage: (nom, o) => { for (const v of avatars.values()) if (v.nom.startsWith(nom)) Object.assign(v, o); }, gens: () => [...avatars.values()].map((v) => [v.nom, +v.x.toFixed(1), +v.z.toFixed(1), +v.angle.toFixed(2), v.libre ? 'libre' : v.apparence?.forme]), pretes: matieres.pretes && paysage.relief().pas === 8, hdr: Boolean(rendu), msImage: Math.round(msImage * 10) / 10, qualite: paysage.qualite(), exploration: explo.actif ? { vehicule: explo.vehicule, vitesse: Math.round(explo.vitesse), dehors: explo.dehors, cap: Math.round(explo.cap * 100) / 100, x: Math.round(explo.x), y: Math.round(explo.y), z: Math.round(explo.z), vol: explo.vol } : null, heure: Math.round(heureVue * 10) / 10, citoyens: avatars.size, presences: presences.size, moi: moi?.citoyen ?? null, marche: modeMarche,
  plansCharges: [...PLANS].map(([e, x]) => ({ empreinte: e.slice(0, 16), etat: x.etat, ...(x.raison ? { raison: x.raison } : {}), ...(x.triangles ? { triangles: x.triangles } : {}) })), masques: [...masques],
  enMarche: [...avatars.values()].filter((v) => v.marche > 0.05).map((v) => ({ nom: v.nom, x: Math.round(v.x * 10) / 10, z: Math.round(v.z * 10) / 10, marche: Math.round(v.marche * 100) / 100 })) });

// ——— Le son (D64, src/monde/son.js) : ce qu'il y a autour des oreilles ———
const son = creerSon();
let ecouteLieu = 0, lieuEcoute = { genre: 'centre', eau: 0, foret: 0 };
function ambiance() {
  const p = explo.actif ? [explo.x, explo.y, explo.z] : null;
  if (p && temps - ecouteLieu > 0.5) {
    ecouteLieu = temps; let eau = 0; for (const [a, d] of [[0, 0], [0, 25], [1.57, 25], [3.14, 25], [4.71, 25], [0.78, 70], [2.35, 70], [3.92, 70], [5.5, 70]]) if (paysage.hauteur(p[0] + Math.cos(a) * d, p[2] + Math.sin(a) * d) < -1.2) eau = Math.max(eau, 1 - d / 110);
    lieuEcoute = { eau, foret: paysage.matiereEn(p[0], p[2], 2) / 255, ville: paysage.matiereEn(p[0], p[2], 3) / 255 || (Math.hypot(p[0], p[2]) < 180 ? 0.6 : 0), dur: Math.hypot(p[0], p[2]) < 180 || paysage.matiereEn(p[0], p[2], 3) > 100 };
  }
  const L = paysage.etat.L; return { actif: explo.actif, ...lieuEcoute, hauteur: p ? p[1] - solA(p[0], p[2]) : 0, altitude: p ? p[1] : 0, vitesse: explo.vehicule ? Math.abs(explo.vitesse) : Math.hypot(explo.vx, explo.vz), vol: explo.vol, vehicule: explo.vehicule, pas: explo.pas, nuit: L.nuit, pluie: L.pluie };
}
const majSon = () => { $('son').textContent = son.allume() ? t('Son : oui', 'Sound: on') : t('Son : non', 'Sound: off'); $('son').setAttribute('aria-pressed', String(son.allume())); };
$('son').addEventListener('click', () => { son.basculer(); majSon(); }); majSon();
$('voix').addEventListener('click', () => { const ok = son.basculerVoix(); $('voix').setAttribute('aria-pressed', String(son.lit())); if (ok === false) annoncer(t('Cet appareil n’a pas de voix installée pour lire à haute voix.', 'This device has no installed voice to read aloud.')); });

// Si l'appareil peine, la qualité baisse d'un cran (jamais en dessous du paysage lui-même) ; on ne mesure que l'onglet visible.
const PALIERS = TELEPHONE ? [[230_000, 0], [320_000, 0], [430_000, 0], [430_000, 1], [560_000, 1], [720_000, 1], [950_000, 1]] : [[350_000, 0], [500_000, 0], [600_000, 1], [600_000, 2], [850_000, 2], [1_250_000, 2], [1_900_000, 2]];
const allure = creerAllure(PALIERS.map(([pixels, qualite]) => ({ pixels, qualite })), TELEPHONE ? 4 : 6); let derniereMesure = 0, lentes = 0;
function surveiller(m) {
  const d = m - derniereMesure; derniereMesure = m; msImage += (Math.min(d, 200) - msImage) * 0.05; 
  // Au repos, on dessine moins exprès : seules comptent les images encore plus lentes que la cadence demandée, et pas un hoquet isolé.
  lentes = auRepos && d < 1500 / cadenceRepos ? 0 : lentes + 1; if (d > 2500 || (LEGER && auRepos && lentes < 4) || attend || voeux.has('capture') || voeux.has('palier')) return;   // une longue absence : l'onglet était caché
  const r = Math.min(devicePixelRatio || 1, 2); if (!allure.mesurer(d, largeur * hauteur * r * r)) return;
  const [pixels, qualite] = PALIERS[allure.n]; if (pixels !== pixelsMax) { pixelsMax = pixels; dimensionner(); } if (qualite !== paysage.qualite()) paysage.reglerQualite(qualite);
}

// #palier=4 : un palier fixe, pour mesurer. Au téléphone, on part du milieu, et l'on monte si l'appareil respire.
if (!voeux.has('capture')) { const p = PALIERS[Math.min(PALIERS.length - 1, Number(voeux.get('palier') ?? allure.n))]; pixelsMax = p[0]; if (p[1] !== paysage.qualite()) paysage.reglerQualite(p[1]); dimensionner(); }

// ——— La boucle ———
let avant = performance.now(), temps = 0;
// L'écran d'attente : une image du Pays et ce qui est déjà prêt, tant que le Monde n'est pas dessiné. Il s'en va dès que tout est là, ou au
// bout de 40 s quoi qu'il arrive : ce qui manque arrive alors sous les yeux. Si le Relais ne répond pas, il s'en va aussi, pour qu'on le lise.
let attend = true, sansReponse = false; const debutAttente = performance.now();
function majAttente(prets) {
  if (!attend) return; const faits = [prets ? 1 : 1 - enPreparation.length / Math.max(1, programmesTous), donnees ? 1 : 0, paysage.relief().n >= 100 ? 1 : 0, !HDR || matieres.pretes ? 1 : 0, !HDR || objets.pret ? 1 : 0], part = faits.reduce((a, b) => a + b, 0) / faits.length;
  $('attente-barre').value = Math.round(part * 100); if (part < 1 && !sansReponse && performance.now() - debutAttente < 40_000) return;
  attend = false; const z = $('attente-monde'); requestAnimationFrame(() => requestAnimationFrame(() => { z.classList.add('fini'); setTimeout(() => z.remove(), 900); }));
}
// Au téléphone, chaque image chauffe et use la batterie : 60 par seconde tant qu'on bouge ou qu'on touche l'écran, 30 dès qu'on regarde sans rien faire,
// 20 au bout d'une minute. Le premier doigt posé rend les 60 aussitôt.
let dernierToucher = performance.now(), auRepos = false, cadenceRepos = 30;
for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(e, () => { dernierToucher = performance.now(); }, { passive: true, capture: true });
function cadenceVoulue(m) {
  const bouge = attend || pointeurs.size > 0 || explo.touches.size > 0 || explo.vehicule || explo.vol || explo.de || tour?.passager || Math.hypot(explo.vx, explo.vz) > 0.05 || Math.abs(explo.vy) > 0.1, calme2 = m - dernierToucher;
  if (bouge) dernierToucher = m; auRepos = !bouge && calme2 > 1500; cadenceRepos = calme2 > 60_000 ? 20 : 30; return auRepos ? cadenceRepos : 60;
}
function boucle(maintenant) {
  if (document.hidden) { requestAnimationFrame(boucle); avant = maintenant; return; }
  if (LEGER && !voeux.has('capture') && maintenant - avant < 1000 / cadenceVoulue(maintenant) - 4) { requestAnimationFrame(boucle); return; }
  let prets; try { prets = programmesPrets(); } catch (e) { $('attente-monde')?.remove(); $('sans-webgl').style.display = 'grid'; throw e; }   // cette carte graphique ne sait pas : on le dit, et on s'arrête
  requestAnimationFrame(boucle); majAttente(prets); if (!prets) { avant = maintenant; return; }
  const dt = Math.min(DT_MAX, (maintenant - avant) / 1000); avant = maintenant; temps += dt; dtImage = dt;
  inactif += dt;
  if (visite && inactif > 10 && !choisi) vue.lacetC += dt * 0.045;   // la visite lente, quand personne ne touche
  vue.lacet = approcher(vue.lacet, vue.lacetC, dt, 7); vue.tangage = approcher(vue.tangage, vue.tangageC, dt, 7);
  vue.distance = approcher(vue.distance, vue.distanceC, dt, 5);
  if (explo.actif) explorer(dt);
  else if (choisi?.avatar) vue.cible = [choisi.avatar.x, 1.3, choisi.avatar.z];
  surveiller(maintenant);
  son.vivre(dt, ambiance());
  vue.cibleC = vue.cibleC.map((v, i) => approcher(v, vue.cible[i], dt, 4));
  if (donnees) vivre(dt, temps);
  dessiner(temps);
}

// ——— Les données : toutes les 10 s ———
let etagDonnees = null;
async function lire() {
  try {
    const r = await fetch('/pays/donnees', { cache: 'no-cache', headers: etagDonnees && donnees ? { 'If-None-Match': etagDonnees } : {} });
    if (r.status === 304 && donnees) return;   // rien n'a changé : rien n'est redessiné
    if (!r.ok) throw new Error(String(r.status));
    donnees = await r.json(); etagDonnees = r.headers.get('etag');
    disposer(donnees);
    const ops = [...donnees.registre].sort((a, b) => a.id - b.id);
    const nouvelles = ops.filter((o) => o.id > dernierVu);
    if (dernierVu) for (const o of nouvelles) lancerArc(o);   // ce qui vient d'arriver passe tout de suite
    dernierVu = Math.max(dernierVu, ...ops.map((o) => o.id), 0);
    fileArcs = ops.slice(-60).reverse();
  } catch { sansReponse = true; $('chiffres').textContent = t('Le Relais ne répond pas : nouvel essai dans 10 s.', 'The Relay is not answering: trying again in 10 s.'); }
}
requestAnimationFrame(boucle);
await lire();
setInterval(() => { if (!document.hidden) lire(); }, 10_000);
demarrerMarche().catch(() => {});
setTimeout(() => $('aide').classList.add('cache'), 9000);
