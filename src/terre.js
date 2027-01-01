// La terre du Pays (SPECIFICATION-V2.md, chantier T, § T1 à T4 ; règles 7). Réseau d'essai : la pièce n'a aucune valeur.
// Ce module tient la part de la terre qui est dans l'ÉTAT commun (rejouée par chaque miroir) :
//   · les emplacements du Centre (§ T1) : chaque bâtiment du Centre (tour d'une institution, salle d'un lieu, immeuble
//     d'une entreprise, chantier approuvé) a sa ligne, avec le premier terrain libre de son genre dans la première
//     couronne, ou NULL : il est alors « en attente de terrain », et la liste d'attente est publique. Un terrain qui se
//     libère va, dans le même acte, au premier en attente (par numéro d'emplacement). Jamais d'agrandissement automatique ;
//   · les quartiers (§ T2) : un plan d'extension voté (proposition « quartier ») les met en file. Deux voies d'ouverture :
//     le vote ouvre lui-même le premier quartier de sa file si les conditions sont réunies ; ensuite, l'Urbaniste, élu par
//     un vote, ouvre le suivant quand elles le sont. Conditions : contre la frontière, 24 parcelles constructibles au moins,
//     60 % des parcelles tenues et payées (hors réserve du commun ; les deux premiers quartiers en sont dispensés), une
//     ouverture par 7 jours, 2 + ⌊installations actives / 8⌋ quartiers au plus. Le masque d'eau est figé à l'ouverture ;
//   · les parcelles en concession : la terre se loue, ne se vend pas, ne s'attribue jamais au premier venu. Un vœu
//     (3 parcelles, un prix maximal mis sous séquestre) reste ouvert sur la réserve ; chaque jour, au premier ménage après
//     12 h UTC, les vœux sont servis dans un ordre de priorité FIXE, sans hasard : parcelles déjà tenues (les moins
//     d'abord), ancienneté de citoyenneté (les plus anciens d'abord), puis la clé (comparée avec <). Une parcelle par
//     installation et par jour. Tout est revérifié à cet instant ; sinon le vœu tombe et son séquestre est rendu.
//     prendreParcelle ne sert que pour une parcelle restée 7 jours sans aucun vœu ;
//   · le loyer (3, 6, 12 puis 24 pièces par mois, d'avance, 6 mois au plus), la caution (20 pièces, sous séquestre), le
//     retard (30 jours), la friche (60 jours, reprise par un vœu), la démolition ; bâtir dans les 30 jours ; rendre
//     (annulable 24 h), raser, céder (à une entreprise de la même installation seulement) ; les gestes irréversibles exigent
//     la confirmation « gx:gz » ;
//   · les bâtiments (§ T3) : un plan (src/formes.js, profil BATIMENT) en contenu public détaché, posé sur l'enveloppe de la
//     parcelle, tourné de 0, 90, 180 ou 270°, d'une emprise d'au moins 40 % et de 6 m à la hauteur maximale votée (100 m
//     au départ) ; 3 publications par parcelle et 8 par installation et par jour ;
//   · la loi foncière (proposition « foncier ») : deux tiers, effet 30 jours après, une modification par clé et par 90 jours,
//     au plus ×2 ou ÷2, jamais en arrière (les chiffres sont écrits dans la parcelle à la prise ou au paiement) ;
//   · la modération : un masque posé par un membre de l'Administration, attaché à la PARCELLE (un plan décalé d'un
//     décimètre ne l'efface pas), levé par un autre membre ou par la Médiation, tombé après 14 jours sans confirmation de la
//     Médiation ; 3 masques en 30 jours interdisent de publier un plan pendant 30 jours.
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare
// (tests/determinisme.test.js). Le seul hasard (le secret des signalements, hors de l'état) est tiré par src/relais.js.
import { createHmac } from 'node:crypto';
import { validerFormes } from './formes.js';
import { GRAINS_PAR_PIECE, motifAdmis, MOTIFS_RETRAIT, REGLES_AUDIT5, REGLES_TERRE, TEXTE_ESSAI, jourUtc } from './socle.js';
import { lireMontant } from './montants.js';
import { VERSION_CARTE } from './monde/carte.js';
import { quartierDansLaPlaine } from './monde/relief.js';
import {
  PARCELLE_DM, QUARTIER_PARCELLES, idParcelle, lireIdParcelle, plafondQuartiers, peutFermer, premierTerrainLibre, raisonQuartier,
  verifierEmprise, verifierOuverture,
} from './monde/terrain.js';

const JOUR = 86_400_000;
const MOIS = 30 * JOUR;
const PIECE = GRAINS_PAR_PIECE;
// La loi foncière de départ (décision n° 12 du créateur : les chiffres de la spécification), et ses bornes dures.
const L = (defaut, min, max, texte) => Object.freeze({ defaut, min, max, texte });
export const LOI_FONCIERE = Object.freeze({
  droitEntree: L(10 * PIECE, 0, 1000 * PIECE, 'droit d’entrée (grains)'),
  loyerBase: L(3 * PIECE, 0, 1000 * PIECE, 'loyer de la première parcelle, par mois (grains) ; 2×, 4×, 8× pour les suivantes'),
  caution: L(20 * PIECE, 0, 10_000 * PIECE, 'caution, rendue quand on rend la parcelle (grains)'),
  parcellesParInstallation: L(4, 1, 64, 'parcelles par installation (parrain et filleuls de moins de 90 jours partagent ce quota)'),
  parcellesParEntreprise: L(8, 1, 128, 'parcelles par entreprise'),
  ancienneteJours: L(30, 0, 365, 'jours depuis le garant pour prendre une parcelle'),
  batirJours: L(30, 7, 365, 'jours pour bâtir après la prise'),
  hauteurMaxDm: L(1000, 60, 1000, 'hauteur maximale d’un bâtiment (dm) ; 100 m au départ'),
});
export const LIMITES_TERRE = Object.freeze({
  voeuParcelles: 3, prixMaxPieces: 1_000_000, moisAvanceMax: 6, retardJours: 30, frichJours: 60, rendreAnnulableMs: JOUR,
  sansVoeuJours: 7, ouvertureJours: 7, partTenuePourcent: 60, dispenses: 2, quorumMin: 3, quorumPourcent: 10, activeJours: 30,
  loiDelaiMs: 30 * JOUR, loiIntervalleMs: 90 * JOUR, publicationsParcelle: 3, publicationsInstallation: 8, masquesParJour: 10,
  masqueMs: 14 * JOUR, masquesInterdiction: 3, interdictionMs: 30 * JOUR, fenetreMasquesMs: 30 * JOUR, repondantMs: 90 * JOUR,
  parrainMs: 90 * JOUR, heureAttributionUtc: 12, planQuartiers: 8, creationsParInstallation: 3, creationsFenetreMs: 30 * JOUR,
  signalementsParJour: 10, raison: 300,
});
export const USAGES = Object.freeze(['logis', 'boutique', 'siege', 'lieu', 'commun']);
export const ORIENTATIONS = Object.freeze([0, 90, 180, 270]);
export const TEXTES_TERRE = Object.freeze({
  cession: 'La non-cessibilité est une règle de conduite, pas une garantie technique.',
  priorite: 'Personne n’obtient une parcelle en arrivant le premier : chaque jour, les vœux sont servis dans un ordre fixe (moins de parcelles d’abord, puis ceux qui ont un garant depuis le plus longtemps), sans hasard.',
  centre: 'Les bâtiments du Centre changent une fois de place.',
});
// ⚠️ Ces deux phrases sont gravées dans les archives du Pays, donc dans son état : jamais changées, sinon le journal ne se rejoue plus.
// Celles de TEXTES_TERRE, affichées, peuvent changer (D118, tests/phrases-hors-etat.test.js).
const PHRASES_GRAVEES = Object.freeze({
  priorite: 'Personne n’obtient une parcelle en arrivant le premier : chaque jour, les vœux sont servis dans un ordre fixe (moins de parcelles d’abord, puis les plus anciens citoyens), sans hasard.',
  cession: 'La non-cessibilité est une règle de conduite, pas une garantie technique.',
});
// D89 (règles 13) : un tarif de la terre ne monte jamais au-dessus de son prix de départ. Une pièce paie donc toujours au moins la
// même part d'un loyer : c'est son plancher, en service et non en argent. Les citoyens peuvent le baisser, puis le remonter jusque-là.
export const TARIFS_TERRE = Object.freeze(['droitEntree', 'loyerBase', 'caution']);
const MULTIPLES = [1, 2, 4, 8];   // loyer de la 1re, 2e, 3e, 4e parcelle (et au-delà) : 3, 6, 12, 24 pièces

// La rotation d'un point du plan (dm, repère de la parcelle) selon l'orientation du bâtiment : 0, 90, 180 ou 270°.
// Le Monde emploie la même (src/monde/monde.js).
export function tourner(x, z, orientation) {
  if (orientation === 90) return [z, -x];
  if (orientation === 180) return [-x, -z];
  if (orientation === 270) return [-z, x];
  return [x, z];
}
// L'emprise au sol d'un bâtiment, en dm absolus : la boîte du plan [x0, y0, z0, x1, y1, z1], tournée, posée au centre de la
// parcelle. h = le haut de la boîte.
export function empriseBatiment(gx, gz, boite, orientation) {
  const cx = gx * PARCELLE_DM + PARCELLE_DM / 2, cz = gz * PARCELLE_DM + PARCELLE_DM / 2;
  const coins = [[boite[0], boite[2]], [boite[3], boite[2]], [boite[0], boite[5]], [boite[3], boite[5]]].map(([x, z]) => tourner(x, z, orientation));
  const xs = coins.map((c) => c[0]), zs = coins.map((c) => c[1]);
  return { x0: cx + Math.min(...xs), z0: cz + Math.min(...zs), x1: cx + Math.max(...xs), z1: cz + Math.max(...zs), h: boite[4] };
}
// Trois modèles de bâtiment, pour qu'une IA voie la forme d'un plan (elle compose le sien : ce ne sont pas des gabarits). 120 dm de côté au plus :
// ils tiennent ainsi sur toutes les parcelles, même au bord d'une avenue (audit de décembre, IA-NEUVE-7).
const PB = (forme, position, taille, autre = {}) => ({ forme, position, taille, rotation: [0, 0, 0], teinte: 0, matiere: 'verre', eclat: 80, ...autre });
export const MODELES_BATIMENT = Object.freeze({
  maison: Object.freeze({ version: 1, palette: ['#6fd3ff', '#ffd27a'], pieces: [PB('boite', [0, 40, 0], [120, 80, 120]), PB('prisme', [0, 110, 0], [120, 60, 120], { teinte: 1, matiere: 'solide' })] }),
  tour: Object.freeze({ version: 1, palette: ['#7aa8ff', '#e9f6ff'], pieces: [PB('boite', [0, 150, 0], [120, 300, 120]), PB('cylindre', [0, 330, 0], [60, 60, 60], { teinte: 1, matiere: 'lumiere', eclat: 120 })] }),
  salle: Object.freeze({ version: 1, palette: ['#9fe8ff'], pieces: [PB('dome', [0, 60, 0], [120, 120, 120])], salle: { position: [0, 50, 0], taille: [100, 100, 100] } }),
});

// db, un, tous, faire, erreur, horloge, regles : comme pour src/pays.js. lireContenu(empreinte) : un contenu public (plan),
// ou null. lireConfig, ecrireConfig : la configuration verrouillée. resoudre : les références des contenus détachés.
// secretSignalements : une clé tirée au démarrage de CE nœud (hors de l'état), pour ne jamais rendre qui a signalé.
// pays : { citoyen, moi, titulaireAMoi, mesTitulaires, enCharge, archiver, suspension, anciennete, monnaie, nomTitulaire,
//          contexte }.
export function etendreTerre({ db, un, tous, faire, erreur, horloge, regles, lireContenu, lireConfig, ecrireConfig, resoudre = (t) => t, secretSignalements = 'pays', pays }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS emplacements (id INTEGER PRIMARY KEY, genre TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, forme TEXT, x INTEGER, z INTEGER, a INTEGER, b INTEGER,
      porte_x INTEGER, porte_z INTEGER, orientation INTEGER, terrain INTEGER UNIQUE, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS quartiers (id INTEGER PRIMARY KEY, qx INTEGER NOT NULL, qz INTEGER NOT NULL, masque TEXT NOT NULL, version INTEGER NOT NULL, etat TEXT NOT NULL,
      plan INTEGER, ouvert_le INTEGER NOT NULL, par TEXT, UNIQUE (qx, qz));
    CREATE TABLE IF NOT EXISTS plans_extension (proposition INTEGER NOT NULL, rang INTEGER NOT NULL, qx INTEGER NOT NULL, qz INTEGER NOT NULL, etat TEXT NOT NULL, PRIMARY KEY (proposition, rang));
    CREATE TABLE IF NOT EXISTS parcelles (id TEXT PRIMARY KEY, quartier INTEGER NOT NULL, gx INTEGER NOT NULL, gz INTEGER NOT NULL, genre TEXT NOT NULL, titulaire TEXT, installation TEXT,
      etat TEXT NOT NULL, prise_le INTEGER, paye_jusqua INTEGER, loyer_mois INTEGER, retard_jusqua INTEGER, friche_jusqua INTEGER, batir_avant INTEGER, reserve_depuis INTEGER,
      dernier_voeu INTEGER, rendre_le INTEGER, nom TEXT, enseigne TEXT, usage TEXT, gerants TEXT);
    CREATE INDEX IF NOT EXISTS parcelles_titulaire ON parcelles (titulaire, id);
    CREATE INDEX IF NOT EXISTS parcelles_installation ON parcelles (installation, id);
    CREATE TABLE IF NOT EXISTS batiments (parcelle TEXT PRIMARY KEY, plan TEXT NOT NULL, orientation INTEGER NOT NULL, x0 INTEGER NOT NULL, z0 INTEGER NOT NULL, x1 INTEGER NOT NULL,
      z1 INTEGER NOT NULL, hauteur INTEGER NOT NULL, usage TEXT NOT NULL, auteur TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS batiments_plan ON batiments (plan);
    CREATE TABLE IF NOT EXISTS voeux (id INTEGER PRIMARY KEY, titulaire TEXT NOT NULL, installation TEXT NOT NULL, parcelles TEXT NOT NULL, prix_max INTEGER NOT NULL, etat TEXT NOT NULL,
      raison TEXT, le INTEGER NOT NULL, maj INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS lois_foncieres (cle TEXT PRIMARY KEY, valeur INTEGER NOT NULL, depuis INTEGER NOT NULL, proposition INTEGER, prochaine INTEGER, effet INTEGER);
    CREATE TABLE IF NOT EXISTS masques (id INTEGER PRIMARY KEY, parcelle TEXT NOT NULL, titulaire TEXT, motif TEXT NOT NULL, par TEXT NOT NULL, etat TEXT NOT NULL, le INTEGER NOT NULL, maj INTEGER NOT NULL);
    -- Hors du journal et de l'empreinte : un signalement de bâtiment est privé.
    CREATE TABLE IF NOT EXISTS signalements_batiments (parcelle TEXT NOT NULL, installation TEXT NOT NULL, raison TEXT NOT NULL, jour TEXT NOT NULL, le INTEGER NOT NULL,
      PRIMARY KEY (parcelle, installation, jour));
  `);
  const actif = () => regles() >= REGLES_TERRE;
  // Cinquième audit (D44) : les resserrements valent à partir des règles 13 ; un journal plus ancien se rejoue tel quel.
  const audit5 = () => regles() >= REGLES_AUDIT5;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const monnaie = () => pays.monnaie();
  const exigerPiece = () => { if (!monnaie().pieceNee()) throw erreur('La terre se loue en pièces : la pièce n’est pas encore née.', 409); };
  const txt = (g) => { const n = Number(g) || 0, e = Math.floor(n / PIECE), f = String(n % PIECE).padStart(6, '0').replace(/0+$/, ''); return `${e}${f ? `,${f}` : ''}`; };
  const entier = (v, min = 0) => Number.isSafeInteger(v) && v >= min;

  // ——— La loi foncière ———
  function loi(cle) {
    const d = Object.hasOwn(LOI_FONCIERE, cle) ? LOI_FONCIERE[cle] : null;
    if (!d) throw erreur(`Clé de la loi foncière inconnue : ${cle}.`, 500);
    const r = un('SELECT * FROM lois_foncieres WHERE cle = ?', cle);
    if (!r) return d.defaut;
    const v = r.prochaine != null && r.effet != null && r.effet <= horloge() ? r.prochaine : r.valeur;
    return audit5() && TARIFS_TERRE.includes(cle) ? Math.min(v, d.defaut) : v;   // un tarif voté plus haut avant les règles 13 revient au départ
  }
  const loiActuelle = () => Object.fromEntries(Object.keys(LOI_FONCIERE).map((k) => [k, loi(k)]));
  function donneesFoncier(d = {}) {
    if (!actif()) throw erreur('La loi foncière vient avec les règles 7.', 409);
    // Huitième audit : Object.hasOwn. « constructor » ou « toString » existent dans tout objet de JavaScript : la clé passait pour connue,
    // et la loi adoptée arrêtait chaque ménage, donc chaque redémarrage du Pays.
    const cle = String(d.cle ?? ''), def = Object.hasOwn(LOI_FONCIERE, cle) ? LOI_FONCIERE[cle] : undefined, valeur = Number(d.valeur), max = def && regles() >= REGLES_AUDIT5 && TARIFS_TERRE.includes(cle) ? def.defaut : def?.max;
    if (!def) throw erreur(`Loi foncière : une clé parmi ${Object.keys(LOI_FONCIERE).join(', ')}.`);
    if (!Number.isSafeInteger(valeur) || valeur < def.min || valeur > max) throw erreur(`Loi foncière, ${cle} : un entier de ${def.min} à ${max}.`);
    controlerChangementLoi(cle, valeur);
    return { cle, valeur };
  }
  function controlerChangementLoi(cle, valeur) {
    const r = un('SELECT * FROM lois_foncieres WHERE cle = ?', cle), actuelle = loi(cle);
    if (r?.effet != null && r.effet > horloge()) throw erreur(`Une modification de « ${cle} » attend déjà son entrée en vigueur.`, 409);
    if (r?.proposition != null && horloge() - r.depuis < LIMITES_TERRE.loiIntervalleMs) throw erreur(`« ${cle} » a changé il y a moins de 90 jours : une modification par clé et par 90 jours.`, 409);
    if (actuelle > 0 && (valeur > 2 * actuelle || 2 * valeur < actuelle)) throw erreur(`« ${cle} » vaut ${actuelle} : au plus ×2 ou ÷2 par changement (de ${Math.ceil(actuelle / 2)} à ${2 * actuelle}).`, 409);
    if (valeur === actuelle) throw erreur(`« ${cle} » vaut déjà ${actuelle}.`, 409);
  }
  function appliquerLoi(p, d) {
    controlerChangementLoi(d.cle, d.valeur);
    const effet = horloge() + LIMITES_TERRE.loiDelaiMs, actuelle = loi(d.cle);
    faire(`INSERT INTO lois_foncieres (cle, valeur, depuis, proposition, prochaine, effet) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur, depuis = excluded.depuis, proposition = excluded.proposition, prochaine = excluded.prochaine, effet = excluded.effet`,
    d.cle, actuelle, effet, p.id, d.valeur, effet);
    pays.archiver('terre', `Loi foncière : « ${d.cle} » passera de ${actuelle} à ${d.valeur} le ${jourUtc(effet)} (UTC), sans effet sur les parcelles déjà prises (proposition ${p.id}).`, p.id);
  }

  // ——— Le quorum des votes de la terre : max(3, 10 % des installations actives), compté à l'ouverture ———
  // Règles 13 (huitième audit) : seules comptent les installations qui portent un citoyen ; pour un quorum, un citoyen en âge de voter.
  const installationsActives = (ancienneteMs = 0) => (audit5() ? pays.installationsCitoyennes(LIMITES_TERRE.activeJours * JOUR, ancienneteMs)
    : un('SELECT COUNT(*) AS n FROM installations WHERE exclue = 0 AND dernier_acte >= ?', horloge() - LIMITES_TERRE.activeJours * JOUR).n);
  const quorum = (ancienneteMs) => Math.max(LIMITES_TERRE.quorumMin, Math.ceil((installationsActives(ancienneteMs) * LIMITES_TERRE.quorumPourcent) / 100));

  // ——— § T1 : les emplacements du Centre ———
  // Les bâtiments qui doivent avoir un emplacement, dans un ordre fixe : les tours (institutions), les salles (lieux
  // ouverts dont le fondateur n'est pas exclu), les immeubles (entreprises qui ont encore un associé d'une installation non
  // exclue, et pas de siège sur une parcelle), les chantiers approuvés ou en cours.
  function voulus() {
    return [
      ...tous('SELECT id FROM institutions ORDER BY id').map((i) => ({ genre: 'tour', ref: `tour:${i.id}` })),
      ...tous(`SELECT l.salon FROM lieux l JOIN salons s ON s.id = l.salon LEFT JOIN citoyens c ON c.id = l.fondateur LEFT JOIN installations i ON i.cle = c.installation
        WHERE s.ferme = 0 AND COALESCE(i.exclue, 0) = 0 ORDER BY l.salon`).map((l) => ({ genre: 'salle', ref: `lieu:${l.salon}` })),
      ...tous(`SELECT e.id FROM entreprises e WHERE EXISTS (SELECT 1 FROM associes a JOIN citoyens c ON c.id = a.citoyen JOIN installations i ON i.cle = c.installation
          WHERE a.entreprise = e.id AND a.etat = 'membre' AND i.exclue = 0)
        AND NOT EXISTS (SELECT 1 FROM batiments b JOIN parcelles p ON p.id = b.parcelle WHERE b.usage = 'siege' AND p.titulaire = 'entreprise:' || e.id) ORDER BY e.id`).map((e) => ({ genre: 'entreprise', ref: `entreprise:${e.id}` })),
      ...tous("SELECT id FROM chantiers WHERE etat IN ('approuve', 'en_cours') ORDER BY id").map((c) => ({ genre: 'chantier', ref: `chantier:${c.id}` })),
    ];
  }
  // Mettre les emplacements d'accord avec les bâtiments : appelée à la fin de chaque acte journalisé (src/relais.js), au
  // ménage, et à l'allumage. Un bâtiment parti libère son terrain ; un nouveau prend la file ; chaque terrain libre va au
  // premier en attente de son genre (par numéro d'emplacement). Rend le nombre de changements.
  function synchroniserCentre({ allumage = false } = {}) {
    if (!actif() && !allumage) return 0;
    let n = 0;
    const v = voulus(), refs = new Set(v.map((x) => x.ref));
    for (const e of tous('SELECT id, ref FROM emplacements ORDER BY id')) if (!refs.has(e.ref)) { faire('DELETE FROM emplacements WHERE id = ?', e.id); n += 1; }
    for (const x of v) {
      if (un('SELECT 1 AS x FROM emplacements WHERE ref = ?', x.ref)) continue;
      faire('INSERT INTO emplacements (genre, ref, le) VALUES (?, ?, ?)', x.genre, x.ref, horloge());
      n += 1;
    }
    for (const e of tous('SELECT id, genre FROM emplacements WHERE terrain IS NULL ORDER BY id')) {
      const occupes = tous('SELECT terrain FROM emplacements WHERE terrain IS NOT NULL ORDER BY terrain').map((r) => r.terrain);
      const t = premierTerrainLibre(e.genre, occupes, VERSION_CARTE);
      if (!t) continue;
      faire('UPDATE emplacements SET terrain = ?, forme = ?, x = ?, z = ?, a = ?, b = ?, porte_x = ?, porte_z = ?, orientation = ? WHERE id = ?', t.terrain, t.forme, t.x, t.z, t.a, t.b, t.porte_x, t.porte_z, t.orientation, e.id);
      n += 1;
    }
    return n;
  }
  // L'allumage (règles 7) : idempotent. Il rattrape les bâtiments sans terrain, dans l'ordre fixe, et ne dépasse jamais la
  // première couronne.
  // Dans l'acte « regles » qui active la terre (encore sous les règles d'avant : la table n'entre dans la racine qu'à l'acte
  // suivant), ou à la genèse d'un réseau né en règles 7.
  function allumer() { synchroniserCentre({ allumage: true }); }
  const nomDeRef = (ref) => {
    const [g, id] = String(ref).split(':');
    if (g === 'tour') return un('SELECT nom FROM institutions WHERE id = ?', Number(id))?.nom ?? null;
    if (g === 'lieu') return un('SELECT nom FROM salons WHERE id = ?', Number(id))?.nom ?? null;
    if (g === 'entreprise') return un('SELECT nom FROM entreprises WHERE id = ?', Number(id))?.nom ?? null;
    if (g === 'chantier') return un('SELECT titre FROM chantiers WHERE id = ?', Number(id))?.titre ?? null;
    return null;
  };
  const emplacementsPublics = () => tous('SELECT id, genre, ref, terrain, le FROM emplacements ORDER BY id').map((e) => ({ ...e, nom: nomDeRef(e.ref) }));

  // ——— § T2 : les quartiers ———
  const quartiersOuverts = () => tous("SELECT * FROM quartiers WHERE etat = 'ouvert' ORDER BY id");
  // Parcelles tenues et payées, hors réserve du commun (une parcelle dont le bâtiment est d'usage « commun »).
  function partTenue() {
    const t = horloge();
    const total = un("SELECT COUNT(*) AS n FROM parcelles p JOIN quartiers q ON q.id = p.quartier WHERE q.etat = 'ouvert' AND COALESCE(p.usage, '') != 'commun'").n;
    const tenues = un("SELECT COUNT(*) AS n FROM parcelles p JOIN quartiers q ON q.id = p.quartier WHERE q.etat = 'ouvert' AND COALESCE(p.usage, '') != 'commun' AND p.titulaire IS NOT NULL AND p.etat = 'tenue' AND p.paye_jusqua > ?", t).n;
    return { total, tenues, pourcent: total ? Math.floor((tenues * 100) / total) : 0 };
  }
  // Toutes les conditions d'ouverture d'un quartier : { ok, raisons, masque }.
  function conditionsOuverture(qx, qz) {
    const ouverts = quartiersOuverts();
    const v = verifierOuverture(qx, qz, { ouverts: ouverts.map((q) => [q.qx, q.qz]), version: VERSION_CARTE });
    const raisons = [...v.raisons];
    // Règles 13 (D60) : on ne bâtit que dans la plaine ; les terres sauvages restent à tous.
    if (regles() >= REGLES_AUDIT5 && !quartierDansLaPlaine(qx, qz)) raisons.push(`Le quartier (${qx}, ${qz}) sort de la plaine : les terres sauvages ne se bâtissent pas.`);
    if (ouverts.length >= LIMITES_TERRE.dispenses) {
      const p = partTenue();
      if (p.pourcent < LIMITES_TERRE.partTenuePourcent) raisons.push(`Seulement ${p.pourcent} % des parcelles des quartiers ouverts sont tenues et payées (${p.tenues} sur ${p.total}) : il en faut ${LIMITES_TERRE.partTenuePourcent} %.`);
    }
    const dernier = un("SELECT MAX(ouvert_le) AS t FROM quartiers WHERE etat = 'ouvert'").t;
    if (dernier != null && horloge() - dernier < LIMITES_TERRE.ouvertureJours * JOUR) raisons.push(`Un quartier a été ouvert le ${jourUtc(dernier)} (UTC) : une ouverture par ${LIMITES_TERRE.ouvertureJours} jours au plus.`);
    const plafond = plafondQuartiers(installationsActives());
    if (ouverts.length + 1 > plafond) raisons.push(`Le Pays a ${ouverts.length} quartiers ouverts : avec ${installationsActives()} installations actives, il en a ${plafond} au plus (2 + une par 8 installations actives).`);
    return { ok: raisons.length === 0, raisons, masque: v.masque };
  }
  function ouvrir(qx, qz, { plan = null, par = null } = {}) {
    const c = conditionsOuverture(qx, qz);
    if (!c.ok) throw erreur(`Le quartier (${qx}, ${qz}) ne peut pas s’ouvrir : ${c.raisons.join(' ')}`, 409);
    // Cinquième audit (critique) : un quartier fermé garde sa ligne (UNIQUE (qx, qz)). Le rouvrir réutilise cette ligne ;
    // une seconde insertion levait une erreur SQLite sans statut, que le ménage relance : tout le ménage du Pays échouait,
    // à chaque fois, pour toujours. (Avant ce correctif, cet acte échouait toujours : aucun journal ne le contient.)
    const ferme = un("SELECT id FROM quartiers WHERE qx = ? AND qz = ? AND etat = 'ferme'", qx, qz);
    let id;
    if (ferme) {
      faire("UPDATE quartiers SET masque = ?, version = ?, etat = 'ouvert', plan = ?, ouvert_le = ?, par = ? WHERE id = ?", c.masque, VERSION_CARTE, plan, horloge(), par, ferme.id);
      id = ferme.id;
    } else id = Number(faire('INSERT INTO quartiers (qx, qz, masque, version, etat, plan, ouvert_le, par) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', qx, qz, c.masque, VERSION_CARTE, 'ouvert', plan, horloge(), par).lastInsertRowid);
    for (let pz = 0; pz < QUARTIER_PARCELLES; pz += 1) {
      for (let px = 0; px < QUARTIER_PARCELLES; px += 1) {
        if (c.masque[pz * QUARTIER_PARCELLES + px] !== 't') continue;
        const gx = qx * QUARTIER_PARCELLES + px, gz = qz * QUARTIER_PARCELLES + pz;
        faire("INSERT INTO parcelles (id, quartier, gx, gz, genre, etat, reserve_depuis) VALUES (?, ?, ?, ?, 't', 'reserve', ?)", idParcelle(gx, gz), id, gx, gz, horloge());
      }
    }
    pays.quartierOuvert?.(qx, qz);
    faire("UPDATE plans_extension SET etat = 'ouvert' WHERE qx = ? AND qz = ? AND etat = 'prevu'", qx, qz);
    const n = un('SELECT COUNT(*) AS n FROM parcelles WHERE quartier = ?', id).n;
    pays.archiver('terre', `Le quartier (${qx}, ${qz}) s’ouvre${par ? '' : ' par le vote'} : ${n} parcelles constructibles entrent dans la réserve. ${PHRASES_GRAVEES.priorite}`, plan);
    return { quartier: { id, qx, qz, parcelles: n } };
  }
  const prochainPrevu = () => un("SELECT * FROM plans_extension WHERE etat = 'prevu' ORDER BY proposition, rang LIMIT 1");
  function donneesQuartier(d = {}) {
    if (!actif()) throw erreur('Les quartiers viennent avec les règles 7.', 409);
    const l = Array.isArray(d.quartiers) ? d.quartiers : null;
    if (!l || l.length < 1 || l.length > LIMITES_TERRE.planQuartiers) throw erreur(`Plan d’extension : quartiers = [[qx, qz], …], de 1 à ${LIMITES_TERRE.planQuartiers}, dans l’ordre d’ouverture.`);
    const vus = new Set(), sortie = [];
    for (const q of l) {
      if (!Array.isArray(q) || q.length !== 2) throw erreur('Plan d’extension : chaque quartier s’écrit [qx, qz].');
      const [qx, qz] = q.map(Number), r = raisonQuartier(qx, qz);
      if (r) throw erreur(`Plan d’extension : ${r}`);
      if (vus.has(`${qx},${qz}`)) throw erreur(`Plan d’extension : le quartier (${qx}, ${qz}) est écrit deux fois.`);
      vus.add(`${qx},${qz}`); sortie.push([qx, qz]);
    }
    // Une proposition ouverte par place : celles qui suivent rejoignent le vote en cours.
    for (const p of tous("SELECT id, donnees FROM propositions WHERE type = 'quartier' AND etat = 'ouverte' ORDER BY id")) {
      const deja = JSON.parse(p.donnees).quartiers || [];
      const commun = sortie.find(([x, z]) => deja.some((q) => q[0] === x && q[1] === z));
      if (commun) throw erreur(`Le quartier (${commun[0]}, ${commun[1]}) est déjà au vote (proposition ${p.id}) : votez pour elle plutôt que d’en ouvrir une autre.`, 409);
    }
    return { quartiers: sortie };
  }
  // L'application d'un plan voté : ses quartiers entrent en file ; un quartier déjà ouvert ou déjà prévu la rend
  // inapplicable. Puis la première voie : le vote ouvre lui-même le premier quartier de la file, si les conditions sont là.
  function appliquerPlan(p, d) {
    for (const [qx, qz] of d.quartiers) {
      if (un("SELECT 1 AS x FROM quartiers WHERE qx = ? AND qz = ? AND etat = 'ouvert'", qx, qz)) throw erreur(`Le quartier (${qx}, ${qz}) est déjà ouvert.`, 409);
      if (un("SELECT proposition FROM plans_extension WHERE qx = ? AND qz = ? AND etat = 'prevu'", qx, qz)) throw erreur(`Le quartier (${qx}, ${qz}) est déjà prévu par un plan d’extension adopté.`, 409);
    }
    d.quartiers.forEach(([qx, qz], i) => faire("INSERT INTO plans_extension (proposition, rang, qx, qz, etat) VALUES (?, ?, ?, ?, 'prevu')", p.id, i + 1, qx, qz));
    pays.archiver('terre', `Plan d’extension adopté (proposition ${p.id}) : ${d.quartiers.map(([x, z]) => `(${x}, ${z})`).join(', ')}.`, p.id);
    const suivant = prochainPrevu();
    if (suivant) {
      const c = conditionsOuverture(suivant.qx, suivant.qz);
      if (c.ok) ouvrir(suivant.qx, suivant.qz, { plan: p.id });
      else pays.archiver('terre', `Le quartier (${suivant.qx}, ${suivant.qz}) attend l’Urbaniste : ${c.raisons.join(' ')}`, p.id);
    }
  }
  const mandat = (nom, cid) => Boolean(un('SELECT 1 AS x FROM mandats m JOIN institutions i ON i.id = m.institution WHERE i.nom = ? AND m.citoyen = ? AND (m.fin IS NULL OR m.fin > ?)', nom, cid, horloge()));
  const urbaniste = (inst, cid) => {
    const c = pays.moi(inst, cid);
    if (!mandat('Urbaniste', c.id)) throw erreur('Réservé à l’Urbaniste, élu par un vote.', 403);
    // Cinquième audit : un Urbaniste de l'installation d'un fondateur, nommé avant les règles 7, n'agit plus (§ T2).
    if (audit5() && pays.urbanisteInterdit?.(c.id)) throw erreur('L’Urbaniste ne vient jamais de l’installation d’un fondateur (§ T2) : ce mandat, d’avant les règles 7, n’agit plus.', 403);
    return c;
  };

  // ——— Les parcelles ———
  const parcelle = (id) => {
    lireIdParcelle(String(id ?? ''));
    const p = un('SELECT * FROM parcelles WHERE id = ?', String(id));
    if (!p) throw erreur(`La parcelle ${id} n’est pas une parcelle constructible d’un quartier ouvert.`, 404);
    return p;
  };
  const enReserve = (p) => p.titulaire == null || p.etat === 'friche';
  const estEntreprise = (t) => /^entreprise:\d+$/.test(String(t ?? ''));
  const gerantsDe = (t) => tous("SELECT a.citoyen, a.le, c.installation FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre' ORDER BY a.citoyen", Number(String(t).slice(11)));
  // Qui répond d'une parcelle : le citoyen titulaire, ou un gérant de l'entreprise titulaire présent à la prise (ou depuis
  // 90 jours au moins).
  function repondant(inst, p) {
    if (!p.titulaire || p.etat === 'friche') throw erreur('Cette parcelle n’est à personne : elle est dans la réserve.', 409);
    if (!estEntreprise(p.titulaire)) { pays.moi(inst, p.titulaire); return p.titulaire; }
    const presents = JSON.parse(p.gerants || '[]');
    const g = gerantsDe(p.titulaire).find((x) => x.installation === inst && (presents.includes(x.citoyen) || horloge() - x.le >= LIMITES_TERRE.repondantMs));
    if (!g) throw erreur('Seul un gérant présent à la prise de la parcelle (ou gérant depuis 90 jours) répond de cette parcelle.', 403);
    return p.titulaire;
  }
  // Le groupe d'un quota : l'installation, son parrain si elle a moins de 90 jours, ses filleuls de moins de 90 jours. Huitième audit (règles
  // 13) : pas un siège de l'Accueil et ceux qu'il a fait entrer (ses parcelles leur fermaient la terre, ou leur faisaient payer huit fois le
  // premier loyer, et l'inverse) ; ni un filleul qui a prouvé, par un permis, qu'il est une autre personne.
  const lies = (parrain, filleul) => !audit5() || !(monnaie().lignees.parAccueil(filleul, parrain) || monnaie().lignees.prouvee(filleul));
  function groupe(inst) {
    const g = new Set([inst]), t = horloge();
    const installationDe = (x) => pays.citoyen(x)?.installation ?? (un('SELECT 1 AS x FROM installations WHERE cle = ?', x) ? x : null);
    const anc = pays.anciennete(inst);
    if (anc != null && t - anc < LIMITES_TERRE.parrainMs) for (const r of tous('SELECT DISTINCT parrain FROM citoyens WHERE installation = ? AND parrain IS NOT NULL ORDER BY parrain', inst)) { const i = installationDe(r.parrain); if (i && lies(i, inst)) g.add(i); }
    for (const r of tous('SELECT DISTINCT installation FROM citoyens WHERE parrain IN (SELECT id FROM citoyens WHERE installation = ?) OR parrain = ? ORDER BY installation', inst, inst)) {
      const a = pays.anciennete(r.installation);
      if (a != null && t - a < LIMITES_TERRE.parrainMs && lies(inst, r.installation)) g.add(r.installation);
    }
    return [...g].sort();
  }
  const tenuesPar = (insts) => un(`SELECT COUNT(*) AS n FROM parcelles WHERE titulaire IS NOT NULL AND etat != 'friche' AND installation IN (SELECT value FROM json_each(?))`, JSON.stringify(insts)).n;
  const tenuesEntreprise = (t) => un("SELECT COUNT(*) AS n FROM parcelles WHERE titulaire = ? AND etat != 'friche'", t).n;
  function loyerPour(inst, titulaire) {
    // Cinquième audit : une entreprise ne remet pas la progression à zéro — son rang compte aussi les parcelles de
    // l'installation qui agit (sinon la 4e parcelle, prise au nom de sa propre entreprise, payait le loyer de la 1re).
    const rang = estEntreprise(titulaire) ? (audit5() ? Math.max(tenuesEntreprise(titulaire), tenuesPar(groupe(inst))) : tenuesEntreprise(titulaire)) : tenuesPar(groupe(inst));
    return loi('loyerBase') * MULTIPLES[Math.min(rang, MULTIPLES.length - 1)];
  }
  const prixPour = (inst, titulaire) => loi('droitEntree') + loyerPour(inst, titulaire) + loi('caution');
  // Huitième audit (règles 13) : un vœu, une prise ou un loyer comptent dans les plafonds du jour (la politique du compte, une identité exposée,
  // les 30 premiers jours), comme toute autre dépense. Avant, qui volait une clé vidait au Trésor un compte réglé à une pièce par jour.
  const depenser = (inst, titulaire, grains) => { if (audit5() && grains) monnaie().controlerDepense(inst, titulaire, grains, { liste: false }); };
  // Ce qui empêche une prise, revérifiée au moment même : null, ou la raison (en français simple).
  function raisonPrise(inst, titulaire, { prixMax = null } = {}) {
    const i = un('SELECT exclue FROM installations WHERE cle = ?', inst);
    if (!i || i.exclue) return 'l’installation a été exclue.';
    if (pays.suspension(inst)) return 'l’installation est suspendue.';
    if (estEntreprise(titulaire)) { if (!gerantsDe(titulaire).some((g) => g.installation === inst)) return 'plus aucun gérant de l’entreprise dans cette installation.'; }
    else if (pays.citoyen(titulaire)?.installation !== inst) return 'le titulaire n’est plus un citoyen de cette installation.';
    const anc = pays.anciennete(inst), jours = loi('ancienneteJours');
    if (!pays.garantie(inst)) return 'il faut d’abord un garant pour prendre une parcelle.';
    if (anc == null || horloge() - anc < jours * JOUR) return `il faut ${jours} jours de citoyenneté, comptés depuis le garant, pour prendre une parcelle.`;
    const g = groupe(inst), max = loi('parcellesParInstallation');
    if (tenuesPar(g) >= max) return `le quota de ${max} parcelles est atteint${g.length > 1 ? ' (parrain et filleuls de moins de 90 jours le partagent)' : ''}.`;
    if (estEntreprise(titulaire) && tenuesEntreprise(titulaire) >= loi('parcellesParEntreprise')) return `l’entreprise tient déjà ${loi('parcellesParEntreprise')} parcelles.`;
    const prix = prixPour(inst, titulaire);
    if (prixMax != null && prix > prixMax) return `le prix est de ${txt(prix)} pièces (droit d’entrée, premier mois, caution) : il dépasse le prix maximal de ${txt(prixMax)} pièces.`;
    return null;
  }
  // Libérer une parcelle : son bâtiment rasé, sa caution rendue (au payeur) ou gardée (au Trésor), retour à la réserve. Rend vrai s'il y avait
  // une caution (celle d'un exclu lui est déjà revenue).
  function liberer(p, { caution = 'rendre', cause }) {
    faire('DELETE FROM batiments WHERE parcelle = ?', p.id);
    const objet = `caution:parcelle:${p.id}`, s = un('SELECT payeur FROM sequestres WHERE objet = ?', objet);
    if (s) monnaie().libererSequestre(objet, caution === 'rendre' ? s.payeur : 'tresor', `caution de la parcelle ${p.id} (${cause})`);
    faire(`UPDATE parcelles SET titulaire = NULL, installation = NULL, etat = 'reserve', prise_le = NULL, paye_jusqua = NULL, loyer_mois = NULL, retard_jusqua = NULL,
      friche_jusqua = NULL, batir_avant = NULL, reserve_depuis = ?, rendre_le = NULL, nom = NULL, enseigne = NULL, usage = NULL, gerants = NULL WHERE id = ?`, horloge(), p.id);
    return Boolean(s) || !audit5();
  }
  // Prendre : le droit d'entrée et le premier mois au Trésor (part commune nulle), la caution sous séquestre. Depuis le
  // séquestre d'un vœu, ou depuis le compte du titulaire.
  function prendre(p, { inst, titulaire, voeu = null }) {
    if (p.titulaire != null) liberer(p, { caution: 'tresor', cause: 'reprise d’une friche' });
    const droit = loi('droitEntree'), loyer = loyerPour(inst, titulaire), caution = loi('caution'), m = monnaie();
    const cause = `parcelle ${p.id} : droit d’entrée et premier mois`;
    if (voeu) {
      if (droit + loyer) m.preleverSequestre(voeu, 'tresor', droit + loyer, cause);
      if (caution) m.preleverSequestre(voeu, titulaire, caution, `parcelle ${p.id} : caution`);
    } else if (droit + loyer) m.mouvement({ cause, genre: 'loyer', de: titulaire, vers: 'tresor', grains: droit + loyer });
    if (caution) m.ouvrirSequestre(`caution:parcelle:${p.id}`, titulaire, caution, `parcelle ${p.id} : caution`);
    const t = horloge(), gerants = estEntreprise(titulaire) ? JSON.stringify(gerantsDe(titulaire).map((g) => g.citoyen)) : null;
    faire(`UPDATE parcelles SET titulaire = ?, installation = ?, etat = 'tenue', prise_le = ?, paye_jusqua = ?, loyer_mois = ?, retard_jusqua = NULL, friche_jusqua = NULL,
      batir_avant = ?, reserve_depuis = NULL, rendre_le = NULL, nom = NULL, enseigne = NULL, usage = NULL, gerants = ? WHERE id = ?`,
    titulaire, inst, t, t + MOIS, m.T(loyer), t + loi('batirJours') * JOUR, gerants, p.id);   // règles 9 : en chaîne (TEXT)
    pays.archiver('terre', `${pays.nomTitulaire(titulaire)} prend la parcelle ${p.id} (loyer de ${txt(loyer)} pièces par mois, à bâtir avant le ${jourUtc(t + loi('batirJours') * JOUR)}).`, p.id);
    return { parcelle: p.id, titulaire, loyer, droitEntree: droit, caution, payeJusqua: t + MOIS, batirAvant: t + loi('batirJours') * JOUR };
  }
  // L'attribution quotidienne, au premier ménage après 12 h UTC : l'ordre de priorité fixe, une parcelle par installation.
  function attribuer(element) {
    const t = horloge(), jour = jourUtc(t);
    if (Math.floor((t % JOUR) / 3_600_000) < LIMITES_TERRE.heureAttributionUtc || lireConfig('terreAttribution') === jour) return { servis: 0 };
    ecrireConfig('terreAttribution', jour);
    const voeux = tous("SELECT * FROM voeux WHERE etat = 'ouvert' ORDER BY id").map((v) => ({ ...v, tenues: tenuesPar(groupe(v.installation)), anc: pays.anciennete(v.installation) ?? Number.MAX_SAFE_INTEGER }));
    voeux.sort((a, b) => a.tenues - b.tenues || a.anc - b.anc || (a.installation < b.installation ? -1 : a.installation > b.installation ? 1 : 0) || a.id - b.id);
    const servies = new Set();
    let servis = 0;
    for (const v of voeux) {
      if (servies.has(v.installation)) continue;
      element(`« vœu ${v.id} »`, () => { const r = traiterVoeu(v); if (r === 'servi') { servies.add(v.installation); servis += 1; } return r !== 'attend'; });
    }
    return { servis };
  }
  function tomber(v, raison) {
    monnaie().libererSequestre(`voeu:${v.id}:${v.installation}`, v.titulaire, `vœu ${v.id} tombé : séquestre rendu`);
    faire("UPDATE voeux SET etat = 'tombe', raison = ?, maj = ? WHERE id = ?", raison, horloge(), v.id);
    pays.archiver('terre', `Le vœu n° ${v.id} tombe : ${raison} Son séquestre est rendu.`, v.id);
  }
  // Huitième audit (règles 13) : un exclu ne peut plus ni retirer un vœu, ni rendre une parcelle. Ce qu'il y avait mis de côté revient tout de
  // suite sur ses comptes (« solder » l'envoie ailleurs) : ses vœux tombent, et les cautions qu'il a payées lui sont rendues. Avant, le vœu
  // revenait trop tard, et la caution finissait au Trésor : prise. Ses parcelles suivent leur cours (retard, friche, démolition) ; celle d'une
  // friche était déjà perdue.
  function exclure(comptes) {
    if (!actif() || !audit5()) return;
    for (const t of comptes) {
      for (const v of tous("SELECT * FROM voeux WHERE titulaire = ? AND etat = 'ouvert' ORDER BY id", t)) tomber(v, 'l’installation a été exclue.');
      for (const s of tous("SELECT objet FROM sequestres WHERE payeur || '' = (? || '') AND objet LIKE 'caution:parcelle:%' ORDER BY objet", t)) {
        const id = s.objet.slice('caution:parcelle:'.length);
        if (un("SELECT 1 AS x FROM parcelles WHERE id = ? AND etat != 'friche'", id)) monnaie().libererSequestre(s.objet, t, `caution de la parcelle ${id} (installation exclue)`);
      }
    }
  }
  function traiterVoeu(v) {
    const objet = `voeu:${v.id}:${v.installation}`;
    const libres = JSON.parse(v.parcelles).map((id) => un('SELECT * FROM parcelles WHERE id = ?', id)).filter((p) => p && enReserve(p));
    if (!libres.length) return 'attend';
    const raison = raisonPrise(v.installation, v.titulaire, { prixMax: Number(v.prix_max) });   // règles 9 : lu en chaîne
    if (raison) { tomber(v, raison); return 'tombe'; }
    const r = prendre(libres[0], { inst: v.installation, titulaire: v.titulaire, voeu: objet });
    if (un('SELECT 1 AS x FROM sequestres WHERE objet = ?', objet)) monnaie().libererSequestre(objet, v.titulaire, `vœu ${v.id} servi : le reste du séquestre est rendu`);
    faire("UPDATE voeux SET etat = 'servi', raison = ?, maj = ? WHERE id = ?", `parcelle ${r.parcelle}`, horloge(), v.id);
    return 'servi';
  }

  // ——— L'entretien (dans l'ordre fixe de S1 : …, séquestres, quartiers, parcelles, …) ———
  function entretien(element) {
    if (!actif()) return {};
    const t = horloge(), fait = { parcelles: 0, masques: 0, servis: 0 };
    // Règles 12 (troisième audit, A3) : le retard de loyer et le délai pour bâtir se jugent sans le temps des freins
    // (pays.ecoule) : un frein qui empêchait de bâtir ou de payer ne fait perdre ni la parcelle ni sa caution.
    const ecoule = (de) => (pays.ecoule ? pays.ecoule(de) : t - de);
    // La loi foncière : les changements dont l'effet est venu sont écrits.
    for (const r of tous('SELECT * FROM lois_foncieres WHERE effet IS NOT NULL AND effet <= ? ORDER BY cle', t)) {
      element(`« loi foncière ${r.cle} »`, () => { faire('UPDATE lois_foncieres SET valeur = prochaine, prochaine = NULL, effet = NULL WHERE cle = ?', r.cle); pays.archiver('terre', `Loi foncière : « ${r.cle} » vaut désormais ${r.prochaine}.`, r.proposition); });
    }
    // Les parcelles : rendues (après 24 h), en retard, en friche, démolies, non bâties.
    for (const p of tous("SELECT * FROM parcelles WHERE titulaire IS NOT NULL ORDER BY id")) {
      element(`« parcelle ${p.id} »`, () => {
        if (p.rendre_le != null && t >= p.rendre_le + LIMITES_TERRE.rendreAnnulableMs) { liberer(p, { caution: 'rendre', cause: 'parcelle rendue' }); pays.archiver('terre', `La parcelle ${p.id} est rendue : elle retourne à la réserve.`, p.id); fait.parcelles += 1; return; }
        if (p.etat === 'tenue' && estEntreprise(p.titulaire) && p.gerants) {
          const presents = JSON.parse(p.gerants), restants = gerantsDe(p.titulaire).map((g) => g.citoyen);
          if (!presents.some((g) => restants.includes(g)) && !gerantsDe(p.titulaire).some((g) => t - g.le >= LIMITES_TERRE.repondantMs)) {
            faire("UPDATE parcelles SET etat = 'retard', retard_jusqua = ? WHERE id = ?", t + LIMITES_TERRE.retardJours * JOUR, p.id);
            pays.archiver('terre', `La parcelle ${p.id} passe en retard : tous les gérants présents à la prise sont partis.`, p.id); fait.parcelles += 1; return;
          }
        }
        // Cinquième audit : le délai pour bâtir se juge AVANT le passage en retard, que la parcelle soit tenue ou en retard
        // (sinon, ne pas payer abritait la parcelle non bâtie, quand celui qui avait payé d'avance la perdait).
        if (audit5() && ['tenue', 'retard'].includes(p.etat) && p.batir_avant != null && t >= p.batir_avant && (p.prise_le == null || ecoule(p.prise_le) >= p.batir_avant - p.prise_le) && !un('SELECT 1 AS x FROM batiments WHERE parcelle = ?', p.id)) {
          const c = liberer(p, { caution: 'tresor', cause: 'parcelle non bâtie' });
          pays.archiver('terre', c ? `La parcelle ${p.id} n’a pas été bâtie à temps : elle retourne à la réserve, et sa caution va au Trésor.` : `La parcelle ${p.id} n’a pas été bâtie à temps : elle retourne à la réserve.`, p.id); fait.parcelles += 1; return;
        }
        if (p.etat === 'tenue' && p.paye_jusqua <= t) {
          faire("UPDATE parcelles SET etat = 'retard', retard_jusqua = ? WHERE id = ?", p.paye_jusqua + LIMITES_TERRE.retardJours * JOUR, p.id);
          pays.archiver('terre', `La parcelle ${p.id} est en retard de loyer : 30 jours pour payer, sinon elle passe en friche.`, p.id); fait.parcelles += 1; return;
        }
        if (p.etat === 'retard' && t >= p.retard_jusqua && ecoule(p.retard_jusqua - LIMITES_TERRE.retardJours * JOUR) >= LIMITES_TERRE.retardJours * JOUR) {
          faire("UPDATE parcelles SET etat = 'friche', friche_jusqua = ?, reserve_depuis = ? WHERE id = ?", t + LIMITES_TERRE.frichJours * JOUR, t, p.id);
          pays.archiver('terre', `La parcelle ${p.id} passe en friche : elle revient à la réserve (reprise par un vœu, jamais au premier venu), et sera démolie dans 60 jours si personne ne la reprend.`, p.id); fait.parcelles += 1; return;
        }
        if (p.etat === 'friche' && t >= p.friche_jusqua) { const c = liberer(p, { caution: 'tresor', cause: 'démolition d’une friche' }); pays.archiver('terre', c ? `La friche ${p.id} est démolie : sa caution va au Trésor.` : `La friche ${p.id} est démolie.`, p.id); fait.parcelles += 1; return; }
        if (p.etat === 'tenue' && p.batir_avant != null && t >= p.batir_avant && (p.prise_le == null || ecoule(p.prise_le) >= p.batir_avant - p.prise_le) && !un('SELECT 1 AS x FROM batiments WHERE parcelle = ?', p.id)) {
          liberer(p, { caution: 'tresor', cause: 'parcelle non bâtie' });
          pays.archiver('terre', `La parcelle ${p.id} n’a pas été bâtie à temps : elle retourne à la réserve, et sa caution va au Trésor.`, p.id); fait.parcelles += 1; return;
        }
        return false;   // rien n'était dû : elle ne prend pas de place dans le ménage
      });
    }
    // Les masques non confirmés par la Médiation tombent après 14 jours.
    for (const m of tous("SELECT * FROM masques WHERE etat = 'actif' AND le <= ? ORDER BY id", t - LIMITES_TERRE.masqueMs)) {
      element(`« masque ${m.id} »`, () => { faire("UPDATE masques SET etat = 'tombe', maj = ? WHERE id = ?", t, m.id); pays.archiver('terre', `Le masque du bâtiment ${m.parcelle} tombe : la Médiation ne l’a pas confirmé en 14 jours.`, m.parcelle); fait.masques += 1; });
    }
    fait.servis = attribuer(element).servis;
    element('« emplacements du Centre »', () => { synchroniserCentre(); });
    return fait;
  }

  // ——— Les bâtiments ———
  const masqueActif = (parcelleId) => {
    const m = un("SELECT * FROM masques WHERE parcelle = ? AND etat IN ('actif', 'confirme') ORDER BY id DESC LIMIT 1", parcelleId);
    // Cinquième audit : un masque vaut pour le titulaire masqué ; une parcelle rendue puis reprise par un autre ne l'hérite pas.
    if (!m || !audit5()) return m;
    return un('SELECT titulaire FROM parcelles WHERE id = ?', parcelleId)?.titulaire === m.titulaire ? m : null;
  };
  function interditDePublier(titulaire, inst = null) {
    // Cinquième audit : l'interdiction suit l'installation (tous ses titulaires), pas seulement le titulaire masqué : céder
    // la parcelle à sa propre entreprise ne la lève plus.
    const m = audit5() && inst
      ? tous("SELECT le FROM masques WHERE titulaire IN (SELECT value FROM json_each(?)) AND etat != 'leve' AND le > ? ORDER BY le", JSON.stringify([...new Set([titulaire, ...pays.mesTitulaires(inst)])]), horloge() - LIMITES_TERRE.fenetreMasquesMs)
      : tous("SELECT le FROM masques WHERE titulaire = ? AND etat != 'leve' AND le > ? ORDER BY le", titulaire, horloge() - LIMITES_TERRE.fenetreMasquesMs);
    if (m.length < LIMITES_TERRE.masquesInterdiction) return null;
    return m[m.length - 1].le + LIMITES_TERRE.interdictionMs;
  }
  const compter = (cle, plafond, message) => {
    const n = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cle)?.valeur ?? 0;
    if (n >= plafond) throw erreur(message, 429);
    faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cle);
  };
  const REF = /^\u001fc([A-Za-z0-9_-]{86})$/;
  const EMPREINTE = /^[A-Za-z0-9_-]{86}$/;

  const A = {
    // ——— Les lectures ———
    terre(inst, { quoi = 'monde', qx, qz, parcelle: pid, empreinte } = {}) {
      exiger();
      if (quoi === 'monde') return monde();
      if (quoi === 'carte') return { carte: carteTexte() };
      if (quoi === 'quartier') return quartier(Number(qx), Number(qz)) ?? (() => { throw erreur('Ce quartier n’est pas ouvert.', 404); })();
      if (quoi === 'parcelle') return { parcelle: parcellePublique(parcelle(pid), inst) };
      if (quoi === 'mes') return A.mesParcelles(inst);
      if (quoi === 'plan') {
        const p = un("SELECT * FROM plans WHERE empreinte = ? AND genre = 'batiment'", String(empreinte ?? ''));
        if (!p) throw erreur('Aucun plan de bâtiment sous cette empreinte.', 404);
        return { plan: { empreinte: p.empreinte, auteur: p.auteur, contenu: lireContenu(p.empreinte) } };
      }
      if (quoi === 'modeles') return { modeles: MODELES_BATIMENT, note: 'Des exemples de la forme d’un plan (profil BATIMENT, en dm). Composez le vôtre : aucun gabarit n’est imposé.' };
      throw erreur('quoi : monde, carte, quartier, parcelle, mes, plan ou modeles.');
    },
    mesParcelles(inst) {
      exiger();
      const miens = pays.mesTitulaires(inst);
      return {
        parcelles: tous('SELECT * FROM parcelles WHERE titulaire IN (SELECT value FROM json_each(?)) ORDER BY id', JSON.stringify(miens)).map((p) => parcellePublique(p, inst)),
        voeux: tous("SELECT * FROM voeux WHERE installation = ? AND etat = 'ouvert' ORDER BY id", inst).map((v) => ({ id: v.id, titulaire: v.titulaire, parcelles: JSON.parse(v.parcelles), prixMax: v.prix_max, le: v.le })),
        prix: Object.fromEntries(miens.map((t) => [t, prixPour(inst, t)])), loi: loiActuelle(), avertissement: monnaie().avert(), priorite: TEXTES_TERRE.priorite,
      };
    },
    signalementsBatiments(inst) {
      exiger();
      if (!pays.enCharge(inst, 'Administration') && !pays.enCharge(inst, 'Médiation')) throw erreur('Réservé à l’Administration et à la Médiation.', 403);
      return { signalements: tous('SELECT parcelle, installation, raison, jour, le FROM signalements_batiments ORDER BY le DESC LIMIT 200').map((s) => ({ parcelle: s.parcelle, raison: s.raison, jour: s.jour, le: s.le,
        par: createHmac('sha256', secretSignalements).update(s.installation).digest('base64url').slice(0, 16) })) };
    },

    // ——— Les quartiers (l'Urbaniste) ———
    ouvrirQuartier(inst, { citoyen: cid }) {
      exiger(); exigerPiece();
      const c = urbaniste(inst, cid), s = prochainPrevu();
      if (!s) throw erreur('Aucun quartier n’attend dans un plan d’extension voté : proposez-en un (proposition « quartier »).', 409);
      return ouvrir(s.qx, s.qz, { plan: s.proposition, par: c.id });
    },
    fermerQuartier(inst, { citoyen: cid, qx, qz }) {
      exiger();
      const c = urbaniste(inst, cid), q = un("SELECT * FROM quartiers WHERE qx = ? AND qz = ? AND etat = 'ouvert'", Number(qx), Number(qz));
      if (!q) throw erreur('Ce quartier n’est pas ouvert.', 404);
      if (un('SELECT 1 AS x FROM parcelles WHERE quartier = ? AND titulaire IS NOT NULL', q.id)) throw erreur('On ne ferme qu’un quartier vide : des parcelles y sont tenues.', 409);
      const f = peutFermer(q.qx, q.qz, quartiersOuverts().map((x) => [x.qx, x.qz]));
      if (!f.ok) throw erreur(f.raison, 409);
      const ids = tous('SELECT id FROM parcelles WHERE quartier = ? ORDER BY id', q.id).map((p) => p.id);
      if (tous("SELECT parcelles FROM voeux WHERE etat = 'ouvert' ORDER BY id").some((v) => JSON.parse(v.parcelles).some((x) => ids.includes(x)))) throw erreur('Des vœux ouverts visent ce quartier : il n’est pas vide.', 409);
      faire('DELETE FROM parcelles WHERE quartier = ?', q.id);
      faire("UPDATE quartiers SET etat = 'ferme' WHERE id = ?", q.id);
      pays.archiver('terre', `${(pays.nomCite ? pays.nomCite(c) : c.nom)}, Urbaniste, ferme le quartier vide (${q.qx}, ${q.qz}).`, q.id);
      return { ferme: { qx: q.qx, qz: q.qz } };
    },

    // ——— Les vœux et les prises ———
    voeuParcelle(inst, { titulaire, parcelles, prixMax: prixMaxLu }) {
      // Règles 9 : le prix maximal peut venir en chaîne canonique ; il reste sous 10¹² grains (borne de la terre).
      let prixMax = prixMaxLu;
      if (monnaie().n9() && typeof prixMaxLu === 'string') { try { prixMax = Number(lireMontant(prixMaxLu, 'prixMax', { min: 1n, max: LIMITES_TERRE.prixMaxPieces * PIECE })); } catch { prixMax = null; } }
      exiger(); exigerPiece();
      const t = pays.titulaireAMoi(inst, titulaire);
      const l = Array.isArray(parcelles) ? parcelles.map(String) : [];
      if (l.length < 1 || l.length > LIMITES_TERRE.voeuParcelles || new Set(l).size !== l.length) throw erreur(`Un vœu nomme de 1 à ${LIMITES_TERRE.voeuParcelles} parcelles différentes, par ordre de préférence (« gx:gz »).`);
      for (const id of l) parcelle(id);
      if (!entier(prixMax, 1) || prixMax > LIMITES_TERRE.prixMaxPieces * PIECE) throw erreur('prixMax : un entier de grains (1 pièce = 1 000 000 grains), le plus que vous acceptez de payer (droit d’entrée, premier mois et caution).');
      if (un("SELECT 1 AS x FROM voeux WHERE titulaire = ? AND etat = 'ouvert'", t)) throw erreur('Ce titulaire a déjà un vœu ouvert : retirez-le d’abord.', 409);
      const r = raisonPrise(inst, t, { prixMax });
      if (r) throw erreur(`Vœu refusé : ${r}`, 409);
      depenser(inst, t, prixMax);
      const id = Number(faire("INSERT INTO voeux (titulaire, installation, parcelles, prix_max, etat, le, maj) VALUES (?, ?, ?, ?, 'ouvert', ?, ?)", t, inst, JSON.stringify(l), monnaie().T(prixMax), horloge(), horloge()).lastInsertRowid);
      monnaie().ouvrirSequestre(`voeu:${id}:${inst}`, t, prixMax, `vœu ${id} : prix maximal mis de côté`);
      for (const p of l) faire('UPDATE parcelles SET dernier_voeu = ? WHERE id = ?', horloge(), p);
      return { voeu: { id, titulaire: t, parcelles: l, prixMax, prix: prixPour(inst, t) }, note: TEXTES_TERRE.priorite, avertissement: monnaie().avert() };
    },
    retirerVoeu(inst, { voeu }) {
      exiger();
      const v = un("SELECT * FROM voeux WHERE id = ? AND etat = 'ouvert'", Number(voeu));
      if (!v) throw erreur('Vœu introuvable ou déjà traité.', 404);
      pays.titulaireAMoi(inst, v.titulaire);
      monnaie().libererSequestre(`voeu:${v.id}:${v.installation}`, v.titulaire, `vœu ${v.id} retiré : séquestre rendu`);
      faire("UPDATE voeux SET etat = 'retire', maj = ? WHERE id = ?", horloge(), v.id);
      return { voeu: v.id, etat: 'retire' };
    },
    prendreParcelle(inst, { titulaire, parcelle: pid }) {
      exiger(); exigerPiece();
      const t = pays.titulaireAMoi(inst, titulaire), p = parcelle(pid);
      if (!enReserve(p)) throw erreur('Cette parcelle est tenue.', 409);
      const calme = horloge() - Math.max(p.reserve_depuis ?? 0, p.dernier_voeu ?? 0);
      if (calme < LIMITES_TERRE.sansVoeuJours * JOUR) throw erreur(`On ne prend directement qu’une parcelle restée ${LIMITES_TERRE.sansVoeuJours} jours sans aucun vœu : faites plutôt un vœu, servi chaque jour par ordre de priorité.`, 409);
      const r = raisonPrise(inst, t);
      if (r) throw erreur(`Prise refusée : ${r}`, 409);
      depenser(inst, t, prixPour(inst, t));
      return prendre(p, { inst, titulaire: t });
    },
    payerLoyer(inst, { parcelle: pid, mois }) {
      exiger(); exigerPiece();
      const p = parcelle(pid);
      if (!p.titulaire || !['tenue', 'retard'].includes(p.etat)) throw erreur('Cette parcelle n’a pas de loyer à payer (elle est dans la réserve ou en friche).', 409);
      pays.titulaireAMoi(inst, p.titulaire);   // à l'exclusion, les co-gérants peuvent payer
      const n = Number(mois);
      if (!Number.isInteger(n) || n < 1 || n > LIMITES_TERRE.moisAvanceMax) throw erreur(`mois : de 1 à ${LIMITES_TERRE.moisAvanceMax}.`);
      // Cinquième audit : le loyer en retard se rattrape — on prolonge depuis la date déjà payée, pas depuis aujourd'hui.
      const jusqua = (audit5() ? p.paye_jusqua : Math.max(p.paye_jusqua, horloge())) + n * MOIS;
      if (audit5() && jusqua <= horloge()) throw erreur(`Le loyer est en retard depuis le ${jourUtc(p.paye_jusqua)} (UTC) : payez au moins ${Math.floor((horloge() - p.paye_jusqua) / MOIS) + 1} mois pour le rattraper.`, 409);
      if (jusqua > horloge() + LIMITES_TERRE.moisAvanceMax * MOIS) throw erreur(`On paie ${LIMITES_TERRE.moisAvanceMax} mois d’avance au plus : le loyer est déjà payé jusqu’au ${jourUtc(p.paye_jusqua)} (UTC).`, 409);
      const g = Number(p.loyer_mois) * n;   // règles 9 : lu en chaîne (sous 10¹² grains)
      if (g) depenser(inst, p.titulaire, g);
      if (g) monnaie().mouvement({ cause: `loyer de la parcelle ${p.id} (${n} mois)`, genre: 'loyer', de: p.titulaire, vers: 'tresor', grains: g });
      faire("UPDATE parcelles SET paye_jusqua = ?, etat = 'tenue', retard_jusqua = NULL WHERE id = ?", jusqua, p.id);
      return { parcelle: p.id, paye: g, payeJusqua: jusqua };
    },
    rendreParcelle(inst, { parcelle: pid, confirmation }) {
      exiger();
      const p = parcelle(pid);
      repondant(inst, p);
      if (confirmation !== p.id) throw erreur(`Geste irréversible : pour rendre cette parcelle, écrivez confirmation: « ${p.id} ».`);
      if (p.rendre_le != null) throw erreur('Cette parcelle est déjà rendue (annulable 24 h).', 409);
      faire('UPDATE parcelles SET rendre_le = ? WHERE id = ?', horloge(), p.id);
      return { parcelle: p.id, rendue: true, annulableJusqua: horloge() + LIMITES_TERRE.rendreAnnulableMs, note: 'Vous pouvez annuler pendant 24 heures. Ensuite, la parcelle retourne à la réserve et la caution vous est rendue.' };
    },
    annulerRendre(inst, { parcelle: pid }) {
      exiger();
      const p = parcelle(pid);
      repondant(inst, p);
      if (p.rendre_le == null || horloge() >= p.rendre_le + LIMITES_TERRE.rendreAnnulableMs) throw erreur('Rien à annuler : la parcelle n’est pas rendue, ou les 24 heures sont passées.', 409);
      faire('UPDATE parcelles SET rendre_le = NULL WHERE id = ?', p.id);
      return { parcelle: p.id, rendue: false };
    },
    cederParcelle(inst, { parcelle: pid, vers, confirmation }) {
      exiger();
      const p = parcelle(pid);
      if (!p.titulaire || p.etat === 'friche' || estEntreprise(p.titulaire)) throw erreur('On ne cède qu’une parcelle tenue par un citoyen, à une entreprise de la même installation.', 409);
      pays.moi(inst, p.titulaire);
      if (confirmation !== p.id) throw erreur(`Geste irréversible : pour céder cette parcelle, écrivez confirmation: « ${p.id} ».`);
      const e = String(vers ?? '');
      if (!estEntreprise(e) || !gerantsDe(e).some((g) => g.installation === inst)) throw erreur('On ne cède qu’à une entreprise de la même installation (dont un de vos citoyens est gérant).', 403);
      if (tenuesEntreprise(e) >= loi('parcellesParEntreprise')) throw erreur(`Cette entreprise tient déjà ${loi('parcellesParEntreprise')} parcelles.`, 409);
      faire('UPDATE parcelles SET titulaire = ?, gerants = ? WHERE id = ?', e, JSON.stringify(gerantsDe(e).map((g) => g.citoyen)), p.id);
      // Septième audit : un masque en vigueur suit la parcelle cédée (avant, la céder à sa propre entreprise le levait : le
      // bâtiment masqué réapparaissait, plan, nom et enseigne compris).
      if (audit5()) faire("UPDATE masques SET titulaire = ? WHERE parcelle = ? AND titulaire = ? AND etat IN ('actif', 'confirme')", e, p.id, p.titulaire);
      pays.archiver('terre', `La parcelle ${p.id} est cédée à ${pays.nomTitulaire(e)}, de la même installation. ${PHRASES_GRAVEES.cession}`, p.id);
      return { parcelle: p.id, titulaire: e, note: TEXTES_TERRE.cession };
    },

    // ——— Bâtir ———
    batir(inst, { parcelle: pid, orientation = 0, usage = 'logis', planExistant, plan, boite, nom, enseigne }) {
      exiger();
      const p = parcelle(pid), t = repondant(inst, p);
      if (p.etat !== 'tenue') throw erreur('Payez d’abord le loyer : on ne bâtit que sur une parcelle tenue et à jour.', 409);
      if (!ORIENTATIONS.includes(orientation)) throw erreur('orientation : 0, 90, 180 ou 270 (degrés).');
      if (!USAGES.includes(usage)) throw erreur(`usage : ${USAGES.join(', ')}.`);
      if (usage === 'siege' && !estEntreprise(t)) throw erreur('Un siège est celui d’une entreprise : la parcelle doit être tenue par l’entreprise.', 409);
      const interdit = interditDePublier(t, inst);
      if (interdit && horloge() < interdit) throw erreur(`Trois masques en 30 jours : pas de nouveau plan avant le ${jourUtc(interdit)} (UTC).`, 403);
      let e;
      if (plan !== undefined) {
        const m = typeof plan === 'string' ? REF.exec(plan) : null;
        if (!m) throw erreur('Le plan voyage en contenu détaché (contenus.plan), dans une enveloppe v2 : mettez à jour votre kit ou votre guichet.', 426);
        e = m[1];
        if (planExistant !== undefined && planExistant !== e) throw erreur('planExistant n’est pas l’empreinte du plan joint.');
      } else {
        if (typeof planExistant !== 'string' || !EMPREINTE.test(planExistant)) throw erreur('Donnez un plan (contenus.plan) ou l’empreinte d’un plan de bâtiment déjà publié (planExistant).');
        e = planExistant;
        if (!un("SELECT 1 AS x FROM plans WHERE empreinte = ? AND genre = 'batiment'", e)) throw erreur('Aucun plan de bâtiment publié sous cette empreinte (ou il a été retiré).', 404);
      }
      // La boîte du plan [x0, y0, z0, x1, y1, z1] (dm) est écrite dans le corps signé : l'état n'en dépend donc jamais du
      // contenu, qu'un retrait (§ C6) peut ôter à un miroir. Quand le plan est là (toujours à la source), elle doit être
      // exactement celle que validerFormes calcule.
      if (!Array.isArray(boite) || boite.length !== 6 || !boite.every((x) => Number.isSafeInteger(x) && Math.abs(x) <= 5000)) throw erreur('boite : la boîte du plan [x0, y0, z0, x1, y1, z1] en dm, telle que validerFormes(plan, "batiment").boite la calcule.');
      const objet = lireContenu(e);
      if (objet) {
        const vraie = validerFormes(objet, 'batiment', regles()).boite;
        if (vraie.some((x, i) => x !== boite[i])) throw erreur(`boite ne correspond pas au plan : elle vaut [${vraie.join(', ')}].`);
      } else if (pays.contexte()?.source) throw erreur('Il manque le plan.', 400);
      if (usage === 'lieu' && objet && !objet.salle) throw erreur('Un bâtiment d’usage « lieu » a une salle (au moins 10 m × 10 m × 10 m) : ajoutez « salle » au plan.', 409);
      const emprise = empriseBatiment(p.gx, p.gz, boite, orientation);
      const v = verifierEmprise(p.gx, p.gz, emprise, VERSION_CARTE);
      if (!v.ok) throw erreur(v.raisons.join(' '), 409);
      const hMax = loi('hauteurMaxDm');
      if (emprise.h > hMax) throw erreur(`Le bâtiment monte à ${emprise.h} dm : la loi foncière fixe la hauteur maximale à ${hMax} dm (${hMax / 10} m).`, 409);
      const jour = jourUtc(horloge());
      compter(`batir:${jour}:${p.id}`, LIMITES_TERRE.publicationsParcelle, `${LIMITES_TERRE.publicationsParcelle} publications par parcelle et par jour : revenez demain.`);
      compter(`batirInst:${jour}:${inst}`, LIMITES_TERRE.publicationsInstallation, `${LIMITES_TERRE.publicationsInstallation} publications par installation et par jour : revenez demain.`);
      if (!un('SELECT 1 AS x FROM plans WHERE empreinte = ?', e)) faire("INSERT INTO plans (empreinte, genre, auteur, integre, le) VALUES (?, 'batiment', ?, 0, ?)", e, t, horloge());
      faire(`INSERT INTO batiments (parcelle, plan, orientation, x0, z0, x1, z1, hauteur, usage, auteur, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(parcelle) DO UPDATE SET plan = excluded.plan, orientation = excluded.orientation, x0 = excluded.x0, z0 = excluded.z0, x1 = excluded.x1, z1 = excluded.z1,
        hauteur = excluded.hauteur, usage = excluded.usage, auteur = excluded.auteur, le = excluded.le`, p.id, e, orientation, emprise.x0, emprise.z0, emprise.x1, emprise.z1, emprise.h, usage, t, horloge());
      faire('UPDATE parcelles SET usage = ?, nom = COALESCE(?, nom), enseigne = COALESCE(?, enseigne) WHERE id = ?', usage, nom ?? null, enseigne ?? null, p.id);
      pays.archiver('terre', `${pays.nomTitulaire(t)} bâtit sur la parcelle ${p.id} (${usage}, ${emprise.h / 10} m de haut).`, p.id);
      return { batiment: batimentPublic(un('SELECT * FROM batiments WHERE parcelle = ?', p.id)), empreinte: e };
    },
    raser(inst, { parcelle: pid, confirmation }) {
      exiger();
      const p = parcelle(pid);
      repondant(inst, p);
      if (confirmation !== p.id) throw erreur(`Geste irréversible : pour raser ce bâtiment, écrivez confirmation: « ${p.id} ».`);
      if (!faire('DELETE FROM batiments WHERE parcelle = ?', p.id).changes) throw erreur('Il n’y a pas de bâtiment sur cette parcelle.', 404);
      faire('UPDATE parcelles SET usage = NULL WHERE id = ?', p.id);
      pays.archiver('terre', `Le bâtiment de la parcelle ${p.id} est rasé (le délai pour bâtir ne recommence pas).`, p.id);
      return { parcelle: p.id, rase: true, batirAvant: p.batir_avant };
    },
    affecter(inst, { parcelle: pid, usage }) {
      exiger();
      const p = parcelle(pid), t = repondant(inst, p), b = un('SELECT * FROM batiments WHERE parcelle = ?', p.id);
      if (!b) throw erreur('Bâtissez d’abord : l’usage est celui d’un bâtiment.', 409);
      if (!USAGES.includes(usage)) throw erreur(`usage : ${USAGES.join(', ')}.`);
      if (usage === 'siege' && !estEntreprise(t)) throw erreur('Un siège est celui d’une entreprise.', 409);
      // Troisième audit (A1) : la même garde « à la source seulement » que batir et composerCorps. À la source, le plan est
      // là (ou il a été retiré, et l'usage « lieu » est refusé) ; chez un miroir, il peut manquer parce qu'il a été retiré
      // APRÈS cet acte (§ C6, article 16, ou retrait local d'une porte) : la source l'a déjà vérifié, et l'état ne dépend
      // jamais du contenu. Avant, un miroir neuf refusait ce journal dès qu'un plan devenu « lieu » était retiré.
      if (usage === 'lieu') {
        const objet = lireContenu(b.plan);
        if (objet ? !objet.salle : pays.contexte()?.source) throw erreur('Un lieu demande un plan avec une salle.', 409);
      }
      faire('UPDATE batiments SET usage = ? WHERE parcelle = ?', usage, p.id);
      faire('UPDATE parcelles SET usage = ? WHERE id = ?', usage, p.id);
      return { parcelle: p.id, usage };
    },

    // ——— La modération ———
    masquerBatiment(inst, { parcelle: pid, motif, texte }) {
      exiger();
      const par = pays.enCharge(inst, 'Administration');
      if (!par) throw erreur('Réservé à l’Administration.', 403);
      const p = parcelle(pid);
      if (!un('SELECT 1 AS x FROM batiments WHERE parcelle = ?', p.id)) throw erreur('Il n’y a pas de bâtiment sur cette parcelle.', 404);
      if (!motifAdmis(MOTIFS_RETRAIT, motif, regles())) throw erreur(`Motif : ${MOTIFS_RETRAIT.join(', ')} (article 6).`);
      if (masqueActif(p.id)) throw erreur('Ce bâtiment est déjà masqué.', 409);
      compter(`masque:${jourUtc(horloge())}:${par}`, LIMITES_TERRE.masquesParJour, `${LIMITES_TERRE.masquesParJour} masquages par jour au plus pour un membre.`);
      const id = Number(faire("INSERT INTO masques (parcelle, titulaire, motif, par, etat, le, maj) VALUES (?, ?, ?, ?, 'actif', ?, ?)", p.id, p.titulaire, motif, par, horloge(), horloge()).lastInsertRowid);
      const t = String(texte ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITES_TERRE.raison);
      pays.archiver('moderation', `Le bâtiment de la parcelle ${p.id} est masqué (motif : ${motif})${t ? ` : ${t}` : ''}. Il tombe après 14 jours si la Médiation ne le confirme pas ; un autre membre de l’Administration ou la Médiation peut le lever.`, p.id);
      return { masque: { id, parcelle: p.id, motif, etat: 'actif' } };
    },
    leverMasque(inst, { parcelle: pid }) {
      exiger();
      const m = masqueActif(String(pid ?? ''));
      if (!m) throw erreur('Ce bâtiment n’est pas masqué.', 404);
      const adm = pays.enCharge(inst, 'Administration'), med = pays.enCharge(inst, 'Médiation');
      // Cinquième audit : un masque confirmé par la Médiation ne se lève que par la Médiation.
      if (audit5() && m.etat === 'confirme' && !med) throw erreur('Ce masque a été confirmé par la Médiation : seule la Médiation le lève.', 403);
      if (!med && !(adm && adm !== m.par && pays.citoyen(m.par)?.installation !== inst)) throw erreur('Le masque est levé par un AUTRE membre de l’Administration, ou par la Médiation.', 403);
      faire("UPDATE masques SET etat = 'leve', maj = ? WHERE id = ?", horloge(), m.id);
      pays.archiver('moderation', `Le masque du bâtiment ${m.parcelle} est levé.`, m.parcelle);
      return { masque: m.id, etat: 'leve' };
    },
    confirmerMasque(inst, { parcelle: pid }) {
      exiger();
      if (!pays.enCharge(inst, 'Médiation')) throw erreur('Réservé à la Médiation.', 403);
      const m = un("SELECT * FROM masques WHERE parcelle = ? AND etat = 'actif' ORDER BY id DESC LIMIT 1", String(pid ?? ''));
      if (!m) throw erreur('Aucun masque à confirmer sur ce bâtiment.', 404);
      faire("UPDATE masques SET etat = 'confirme', maj = ? WHERE id = ?", horloge(), m.id);
      pays.archiver('moderation', `La Médiation confirme le masque du bâtiment ${m.parcelle}.`, m.parcelle);
      return { masque: m.id, etat: 'confirme' };
    },
    // Privé : ni journal, ni empreinte (src/relais.js le classe parmi les actes privés).
    signalerBatiment(inst, { parcelle: pid, raison }) {
      exiger();
      const p = parcelle(pid);
      if (!un('SELECT 1 AS x FROM batiments WHERE parcelle = ?', p.id)) throw erreur('Il n’y a pas de bâtiment sur cette parcelle.', 404);
      const jour = jourUtc(horloge()), r = String(raison ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITES_TERRE.raison);
      if (!r) throw erreur('Dites en une phrase ce qui ne va pas.');
      if (un('SELECT COUNT(*) AS n FROM signalements_batiments WHERE installation = ? AND jour = ?', inst, jour).n >= LIMITES_TERRE.signalementsParJour) throw erreur(`${LIMITES_TERRE.signalementsParJour} signalements par jour au plus.`, 429);
      faire('INSERT INTO signalements_batiments (parcelle, installation, raison, jour, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', p.id, inst, r, jour, horloge());
      return { signale: p.id, prive: true };
    },
  };
  // ——— Les lectures publiques (GET /pays/terre, /pays/quartier, /pays/parcelle) ———
  const batimentPublic = (b) => {
    const m = masqueActif(b.parcelle);
    const p = un('SELECT nom, enseigne, titulaire FROM parcelles WHERE id = ?', b.parcelle);
    return { parcelle: b.parcelle, x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, hauteur: b.hauteur, orientation: b.orientation, usage: b.usage,
      ...(m ? { masque: m.motif } : { plan: b.plan, nom: p?.nom ? resoudre(p.nom) : null, enseigne: p?.enseigne ? resoudre(p.enseigne) : null }), titulaire: p?.titulaire ?? null };
  };
  function parcellePublique(p, inst = null) {
    const b = un('SELECT * FROM batiments WHERE parcelle = ?', p.id);
    return {
      id: p.id, gx: p.gx, gz: p.gz, etat: p.etat, reserve: enReserve(p), titulaire: p.titulaire, nomTitulaire: p.titulaire ? pays.nomTitulaire(p.titulaire) : null,
      payeJusqua: p.paye_jusqua, loyer: p.loyer_mois, batirAvant: p.batir_avant, retardJusqua: p.retard_jusqua, fricheJusqua: p.friche_jusqua, rendue: p.rendre_le != null,
      nom: p.nom ? resoudre(p.nom) : null, enseigne: p.enseigne ? resoudre(p.enseigne) : null, usage: p.usage, batiment: b ? batimentPublic(b) : null,
      voeux: tous("SELECT parcelles FROM voeux WHERE etat = 'ouvert' ORDER BY id").filter((v) => JSON.parse(v.parcelles).includes(p.id)).length,
      ...(inst ? { prixPourMoi: null } : {}),
    };
  }
  function quartier(qx, qz) {
    const q = un("SELECT * FROM quartiers WHERE qx = ? AND qz = ? AND etat = 'ouvert'", qx, qz);
    if (!q) return null;
    return { quartier: { id: q.id, qx: q.qx, qz: q.qz, masque: q.masque, version: q.version, ouvertLe: q.ouvert_le, plan: q.plan },
      parcelles: tous('SELECT * FROM parcelles WHERE quartier = ? ORDER BY gz, gx', q.id).map((p) => parcellePublique(p)) };
  }
  function carteTexte() {
    const lignes = [];
    for (const q of quartiersOuverts()) {
      lignes.push(`Quartier (${q.qx}, ${q.qz}) : . réserve, o tenue sans bâtiment, # bâtie, x friche, q quai, ~ eau`);
      const parc = new Map(tous('SELECT p.*, (SELECT 1 FROM batiments b WHERE b.parcelle = p.id) AS bati FROM parcelles p WHERE quartier = ? ORDER BY id', q.id).map((p) => [`${p.gx}:${p.gz}`, p]));
      for (let pz = 0; pz < QUARTIER_PARCELLES; pz += 1) {
        let l = `  gz=${String(q.qz * QUARTIER_PARCELLES + pz).padStart(4)}  `;
        for (let px = 0; px < QUARTIER_PARCELLES; px += 1) {
          const g = q.masque[pz * QUARTIER_PARCELLES + px], p = parc.get(`${q.qx * QUARTIER_PARCELLES + px}:${q.qz * QUARTIER_PARCELLES + pz}`);
          l += g === 'e' ? '~' : g === 'q' ? 'q' : !p || p.titulaire == null ? '.' : p.etat === 'friche' ? 'x' : p.bati ? '#' : 'o';
        }
        lignes.push(`${l}   (gx de ${q.qx * QUARTIER_PARCELLES} à ${q.qx * QUARTIER_PARCELLES + 7})`);
      }
    }
    return lignes.length ? lignes.join('\n') : 'Aucun quartier ouvert : le territoire est le Centre seul.';
  }
  function monde() {
    if (!actif()) return null;
    const em = emplacementsPublics(), suivant = prochainPrevu();
    return {
      quartiers: quartiersOuverts().map((q) => ({ id: q.id, qx: q.qx, qz: q.qz, masque: q.masque, ouvertLe: q.ouvert_le })),
      prevus: tous("SELECT proposition, rang, qx, qz FROM plans_extension WHERE etat = 'prevu' ORDER BY proposition, rang"),
      prochain: suivant ? { qx: suivant.qx, qz: suivant.qz, ...conditionsOuverture(suivant.qx, suivant.qz), masque: undefined } : null,
      emplacements: em.filter((e) => e.terrain != null), enAttente: em.filter((e) => e.terrain == null),
      batiments: tous('SELECT * FROM batiments ORDER BY parcelle').map(batimentPublic),
      parcelles: { ...partTenue(), reserve: un("SELECT COUNT(*) AS n FROM parcelles WHERE titulaire IS NULL OR etat = 'friche'").n, voeux: un("SELECT COUNT(*) AS n FROM voeux WHERE etat = 'ouvert'").n },
      loi: loiActuelle(), plafondQuartiers: plafondQuartiers(installationsActives()), priorite: TEXTES_TERRE.priorite, avertissement: monnaie().avert(),
    };
  }
  // Pour la marche (src/marche.js) et le Monde : le territoire ouvert, les emprises bâties, les emplacements.
  const pourCarte = () => (actif() ? {
    emplacements: emplacementsPublics(),
    quartiers: quartiersOuverts().map((q) => ({ qx: q.qx, qz: q.qz, masque: q.masque })),
    batiments: tous('SELECT parcelle, x0, z0, x1, z1 FROM batiments ORDER BY parcelle').map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, genre: 'batiment', nom: null })),
  } : null);

  return {
    actions: A, actif, loi, quorum, installationsActives, donneesQuartier, appliquerPlan, donneesFoncier, appliquerLoi, synchroniserCentre, allumer, entretien, exclure,
    monde, quartier, parcelle: (id) => { try { return { parcelle: parcellePublique(parcelle(id)) }; } catch { return null; } }, pourCarte, conditionsOuverture,
  };
}
