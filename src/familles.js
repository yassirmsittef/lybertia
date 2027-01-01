// Les familles de signature (règles 9, « la pièce durable », MONNAIE-IMMORTELLE.md § 3.7) : la cryptographie sur des
// siècles. Module de règles (rejoué par chaque miroir) : ni hasard, ni heure de la machine.
//   · Le registre des algorithmes, dans l'état : ed25519 (la courbe) et ml-dsa-65 (le réseau euclidien) « actif »,
//     slh-dsa-sha2-192s (le hachage seul) « engage » : chaque identité en engage la clé dès l'inscription (son empreinte
//     seule), et ne la révèle qu'en cas de besoin.
//   · La règle : un acte protégé est valide s'il porte des signatures valables d'au moins DEUX familles en service (actif
//     ou déprécié), ou d'UNE famille en service plus la signature de la clé de secours engagée.
//   · Le régime d'exception (gravé) : si moins de deux familles sont en service, seule une liste fermée passe (voter, lier
//     une clé, contester une liaison, prouver une cassure ; en règles 13, aussi tous les votes et ce qui protège chacun), avec une famille plus la clé de secours, ou la clé de secours
//     seule ; une liaison de clé y attend 30 jours, pendant lesquels l'installation peut la contester.
//   · Les clés-pièges (src/pieges.js), inscrites quand les règles 9 commencent (l'acte n° 1 d'un réseau né en règles 9) :
//     une signature valable sous l'une d'elles (preuveCassure) gèle aussitôt son algorithme. Un gel ne déplace jamais une
//     pièce. La prime du premier qui dépose une preuve (primeCassure, § 3.11) viendra avec le Trésor à 0,25 %.
// Le freinCrypto du Conseil de garde est, depuis les règles 11, la portée « crypto » du frein d'urgence (src/frein.js).
// Le reste du cycle de vie (déprécié avec préavis, retiré, reprise par la graine permanente,
// points gravés) viendra par d'autres versions votées : le registre a déjà ses colonnes (depuis, retrait_prevu).
import { ACTES_EXCEPTION, ALGO_SLH, FAMILLES, LIMITES_DURABLE, REGLES_AUDIT5, REGLES_DURABLE, TEXTES_DURABLE } from './socle.js';
import { DOMAINES, empreinteCle, engagementSecours, messageDomaine, verifierEd25519Strict, verifierMlDsa, verifierSlhDsa, ALGO_PQ } from './signature-pq.js';
import { clesPieges } from './pieges.js';
import { JAMAIS_FREINE } from './frein.js';

export const ALGORITHMES_DEPART = Object.freeze([['ed25519', 'actif'], ['ml-dsa-65', 'actif'], [ALGO_SLH, 'engage']]);
export const EN_SERVICE = Object.freeze(['actif', 'deprecie']);

// archiver(genre, texte, ref) ; lier(inst, { publique, rang }) : la liaison d'une clé ML-DSA, faite par le Relais (rang 1
// ou rotation) quand une liaison différée arrive à son terme.
// lireContenu(empreinte) : un contenu détaché (objet) rangé sur ce nœud ; contexte() : l'acte v2 en cours ({ source, … }).
// algorithmeGele() (règles 11, src/frein.js) : la famille qu'un frein « crypto » du Conseil de garde gèle le temps du frein
// (le freinCrypto de la spécification), ou null. Elle ne compte plus, comme une famille gelée ; le gel finit avec le frein.
// Sous un tel frein, le régime d'exception laisse aussi passer les votes (proposer, voter, clore, décider en Conseil) :
// aucun frein n'empêche le vote qui le lève.
// Troisième audit (A3) : et, depuis, tout ce qu'aucun frein n'arrête jamais (JAMAIS_FREINE, src/frein.js : contester un
// échange ou une commande, déclarer un paiement, payer son loyer, contester un retrait, rendre un avis…), toujours avec la
// clé de secours. Avant, ces actes protecteurs étaient refusés (503) pendant que le ménage appliquait les délais : le
// vendeur muet par force perdait ses pièces. C'est une règle qui ACCEPTE de nouveaux actes, jamais un acte d'avant : un
// journal ancien n'en contient aucun (ils étaient refusés) et se rejoue à l'identique ; elle vaut donc dès les règles 11.
// Un vrai régime d'exception (une cassure prouvée, sans frein) gardait sa liste fermée jusqu'aux règles 12. Huitième audit (24 décembre 2026) : en
// règles 13, les mêmes actes y passent, toujours avec la clé de secours. Sinon, une seule famille cassée arrêtait le pays pour toujours : on n'y
// proposait ni ne ratifiait plus rien, donc jamais l'algorithme suivant, et le ménage payait d'office des livraisons impossibles à contester.
const VOTES_SOUS_FREIN = Object.freeze(['proposer', 'voter', 'voterElection', 'clore', 'ratifier', 'deciderEnConseil']);
export function etendreFamilles({ db, un, tous, faire, erreur, horloge, regles, reseau, numeroActe = () => 0, archiver = () => {}, lier = () => {}, lireContenu = () => null, contexte = () => null, algorithmeGele = () => null }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS algorithmes (id TEXT PRIMARY KEY, famille TEXT NOT NULL, etat TEXT NOT NULL, depuis INTEGER NOT NULL, retrait_prevu INTEGER);
    CREATE TABLE IF NOT EXISTS cles_pieges (algorithme TEXT PRIMARY KEY, publique TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS engagements_secours (installation TEXT PRIMARY KEY, algorithme TEXT NOT NULL, empreinte TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cassures (algorithme TEXT PRIMARY KEY, par TEXT NOT NULL, acte INTEGER NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS liaisons_differees (installation TEXT PRIMARY KEY, algorithme TEXT NOT NULL, publique TEXT NOT NULL, empreinte TEXT NOT NULL, rang INTEGER NOT NULL, effet INTEGER NOT NULL, le INTEGER NOT NULL);
  `);
  // Audit de décembre (M2, c) : l'empreinte d'un engagement de secours n'est plus unique entre identités. Elle se tire de la
  // graine et s'affiche : unique, n'importe qui pouvait « réserver » celle d'un autre et l'empêcher de s'inscrire. Un
  // engagement vaut pour SON installation seulement (la clé de secours signe une enveloppe qui nomme l'installation) :
  // recopier celui d'un autre ne donne rien, et ne bloque plus personne. Une base d'avant (contrainte UNIQUE) est
  // reconstruite à l'identique, sans la contrainte : les lignes ne changent pas, la racine d'état non plus.
  const schema = un("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'engagements_secours'")?.sql ?? '';
  if (/UNIQUE/i.test(schema)) {
    db.exec(`ALTER TABLE engagements_secours RENAME TO engagements_secours_ancien;
      CREATE TABLE engagements_secours (installation TEXT PRIMARY KEY, algorithme TEXT NOT NULL, empreinte TEXT NOT NULL, le INTEGER NOT NULL);
      INSERT INTO engagements_secours (installation, algorithme, empreinte, le) SELECT installation, algorithme, empreinte, le FROM engagements_secours_ancien ORDER BY rowid;
      DROP TABLE engagements_secours_ancien;`);
  }
  const v9 = () => regles() >= REGLES_DURABLE;
  const etat = (algo) => un('SELECT etat FROM algorithmes WHERE id = ?', algo)?.etat ?? null;
  // Avant les règles 9 (ou avant l'allumage), tout compte comme avant : les deux familles sont en service.
  const allume = () => v9() && Boolean(un('SELECT 1 AS x FROM algorithmes LIMIT 1'));
  const compte = (algo) => (!allume() ? true : EN_SERVICE.includes(etat(algo))) && algo !== algorithmeGele();
  const secoursDisponible = () => ['engage', 'actif', 'deprecie'].includes(etat(ALGO_SLH));
  const famillesEnService = () => (!allume() ? 2 : new Set(tous('SELECT id, famille, etat FROM algorithmes ORDER BY id').filter((a) => EN_SERVICE.includes(a.etat) && a.id !== algorithmeGele()).map((a) => a.famille)).size);
  const regime = () => allume() && famillesEnService() < 2;
  const engagementDe = (inst) => un('SELECT empreinte FROM engagements_secours WHERE installation = ?', inst)?.empreinte ?? null;

  // Le début des règles 9 : le registre et les clés-pièges. pieges : les clés-pièges canoniques (src/pieges.js), ou, sur
  // un réseau d'essai seulement (genèse reseauEssai.pieges), des clés d'essai dont les tests connaissent le secret.
  function allumer({ pieges = null } = {}) {
    if (un('SELECT 1 AS x FROM algorithmes LIMIT 1')) return;
    const t = horloge(), l = pieges ?? clesPieges();
    for (const [id, e] of ALGORITHMES_DEPART) faire('INSERT INTO algorithmes (id, famille, etat, depuis, retrait_prevu) VALUES (?, ?, ?, ?, NULL)', id, FAMILLES[id], e, t);
    for (const [id] of ALGORITHMES_DEPART) faire('INSERT INTO cles_pieges (algorithme, publique) VALUES (?, ?)', id, String(l[id]));
    archiver('cryptographie', `Le registre des algorithmes est ouvert : Ed25519 (la courbe) et ML-DSA-65 (le réseau euclidien) en service, SLH-DSA-SHA2-192s (le hachage seul) engagé par chaque identité. Une clé-piège est publiée pour chacun : une signature sous l’une d’elles prouve que son algorithme est cassé, et le gèle. Un gel ne déplace jamais une pièce.`, null);
  }
  // Une clé-piège donnée à la genèse : forme seulement (le Relais n'en accepte d'autres que sur un réseau d'essai).
  function lirePieges(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw erreur('Genèse : reseauEssai.pieges = { ed25519, ml-dsa-65, slh-dsa-sha2-192s }.', 409);
    for (const [id] of ALGORITHMES_DEPART) if (typeof p[id] !== 'string' || !/^[A-Za-z0-9_-]{40,2700}$/.test(p[id])) throw erreur(`Genèse : clé-piège d’essai « ${id} » illisible.`, 409);
    if (Object.keys(p).some((k) => !ALGORITHMES_DEPART.some(([id]) => id === k))) throw erreur('Genèse : clé-piège d’un algorithme inconnu.', 409);
    return p;
  }

  // ——— La vérification d'une enveloppe v2 en règles 9 ———
  // lue : ce que rend lireEnveloppeV2 (message, signatures, et peut-être secours et signature_slh). publiquePq, publiqueEd :
  // les clés lues dans l'ÉTAT. engagement : celui de l'inscription en cours (sinon, celui de l'état). Lève une erreur, ou
  // rend { familles, secours } (ce qui a compté).
  // nouvelleCle (audit de décembre, M2) : l'acte lie une NOUVELLE clé ML-DSA (inscription, lierCle) : tant que ML-DSA est
  // en service, sa signature est exigée, même si Ed25519 et la clé de secours suffiraient (sinon, on s'inscrivait avec la
  // clé publique d'un autre, sans son secret, et il ne pouvait plus jamais s'inscrire).
  function verifierV2(lue, { publiquePq, publiqueEd, action, installation, lecture = false, engagement = null, nouvelleCle = false }) {
    let empreinte;
    try { empreinte = empreinteCle(ALGO_PQ, publiquePq); } catch { throw erreur('Clé post-quantique inconnue pour cette installation.', 401); }
    if (empreinte !== lue.contenu.cle) throw erreur('La clé post-quantique ne correspond pas à celle de l’enveloppe.', 401);
    const edOk = verifierEd25519Strict(publiqueEd, lue.message, lue.signature);
    const pqOk = verifierMlDsa(publiquePq, lue.message, lue.signature_pq);
    const familles = new Set();
    if (edOk && compte('ed25519')) familles.add('courbe');
    if (pqOk && compte(ALGO_PQ)) familles.add('reseau');
    if (nouvelleCle && !lecture && compte(ALGO_PQ) && !pqOk) throw erreur('La nouvelle clé post-quantique doit signer elle-même l’acte qui la lie : c’est la preuve qu’elle est à vous.', 401);
    let secoursOk = false;
    if (lue.secours !== undefined) {
      const eng = engagement ?? engagementDe(installation);
      if (!eng) throw erreur('Cette identité n’a pas engagé de clé de secours : elle ne peut pas s’en servir.', 401);
      if (!secoursDisponible()) throw erreur(`La clé de secours (${ALGO_SLH}) ne compte plus : ${TEXTES_DURABLE.gelee}`, 401);
      let attendue;
      try { attendue = engagementSecours(lue.secours); } catch { attendue = null; }
      if (attendue !== eng) throw erreur('La clé de secours révélée ne correspond pas à son engagement.', 401);
      if (!verifierSlhDsa(lue.secours, lue.message, lue.signature_slh)) throw erreur('Signature de la clé de secours refusée.', 401);
      secoursOk = true;
    }
    if (!regime()) {
      // Cinquième audit : après une rotation de la clé ML-DSA (rang > 1), sa signature est exigée tant que ML-DSA est en
      // service. Sinon, celui qui a volé la phrase d'origine (d'où viennent la clé Ed25519 et la clé de secours, qui ne
      // changent jamais) agissait encore avec « Ed25519 + clé de secours » : la rotation ne le coupait plus.
      if (regles() >= REGLES_AUDIT5 && compte(ALGO_PQ) && !pqOk && (un('SELECT MAX(rang) AS r FROM cles_pq WHERE installation = ? AND active = 1', installation)?.r ?? 1) > 1) throw erreur('Votre clé post-quantique a été remplacée : sa signature est exigée (la clé de secours ne la remplace pas tant que ML-DSA est en service).', 401);
      if (familles.size >= 2 || (familles.size >= 1 && secoursOk)) return { familles: [...familles].sort(), secours: secoursOk };
      if (!edOk) throw erreur('Signature refusée.', 401);
      if (!pqOk) throw erreur('Signature post-quantique refusée.', 401);
      throw erreur(`${TEXTES_DURABLE.gelee} Joignez la signature de votre clé de secours.`, 401);
    }
    // Le régime d'exception : une lecture passe avec une famille ou la clé de secours ; un acte, seulement s'il est de la
    // liste fermée, et seulement avec la clé de secours.
    if (lecture) { if (familles.size >= 1 || secoursOk) return { familles: [...familles].sort(), secours: secoursOk }; throw erreur(TEXTES_DURABLE.exception, 401); }
    if (!ACTES_EXCEPTION.includes(action) && !((algorithmeGele() || regles() >= REGLES_AUDIT5) && (VOTES_SOUS_FREIN.includes(action) || JAMAIS_FREINE.includes(action)))) throw erreur(TEXTES_DURABLE.exception, 503, { genre: 'exception' });
    if (!secoursOk) throw erreur(`${TEXTES_DURABLE.exception} Joignez la signature de votre clé de secours.`, 401);
    return { familles: [...familles].sort(), secours: true };
  }
  // Une enveloppe v1 (Ed25519 seul) ne compte que si la courbe est en service, et jamais en régime d'exception.
  function verifierV1(lecture) {
    if (!allume()) return;
    // Cinquième audit : une LECTURE en v1 (Ed25519 seul) ne passe plus quand Ed25519 ne compte plus (cassure prouvée, ou
    // frein « crypto ») : sinon la clé Ed25519 seule — ce qu'apporterait une machine quantique — lisait les messages privés.
    if (lecture) { if (!compte('ed25519')) throw erreur(`Ed25519 : ${TEXTES_DURABLE.gelee} Lisez en v2.`, 401); return; }
    if (!compte('ed25519')) throw erreur(`Ed25519 : ${TEXTES_DURABLE.gelee} Signez en v2, avec votre clé de secours.`, 401);
    if (regime()) throw erreur(TEXTES_DURABLE.exception, 503, { genre: 'exception' });
  }

  // ——— Les engagements de secours ———
  function lireEngagement(x, champ = 'secours') {
    if (!x || typeof x !== 'object' || Array.isArray(x) || x.algorithme !== ALGO_SLH || typeof x.empreinte !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(x.empreinte) || Object.keys(x).some((k) => !['algorithme', 'empreinte'].includes(k))) {
      throw erreur(`${champ} = { algorithme: "${ALGO_SLH}", empreinte } (86 caractères) : l’engagement de votre clé de secours. Mettez à jour votre kit ou votre guichet.`);
    }
    return { algorithme: x.algorithme, empreinte: x.empreinte };
  }
  function engager(inst, x) {
    const e = lireEngagement(x);
    if (engagementDe(inst)) throw erreur('Cette identité a déjà engagé sa clé de secours : elle ne se change pas.', 409);
    faire('INSERT INTO engagements_secours (installation, algorithme, empreinte, le) VALUES (?, ?, ?, ?)', inst, e.algorithme, e.empreinte, horloge());
    return e;
  }

  // ——— Les liaisons différées (régime d'exception) ———
  function differerLiaison(inst, { publique, rang, empreinte }) {
    // Cinquième audit : une clé déjà demandée par une AUTRE identité est réservée (sinon on demandait la clé d'un autre, sans
    // son secret, et la première liaison au ménage l'emportait).
    if (regles() >= REGLES_AUDIT5 && un('SELECT 1 AS x FROM liaisons_differees WHERE empreinte = ? AND installation != ?', empreinte, inst)) throw erreur('Cette clé est déjà demandée par une autre identité.', 409);
    const effet = horloge() + LIMITES_DURABLE.liaisonDiffereeMs;
    faire(`INSERT INTO liaisons_differees (installation, algorithme, publique, empreinte, rang, effet, le) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(installation) DO UPDATE SET algorithme = excluded.algorithme, publique = excluded.publique, empreinte = excluded.empreinte, rang = excluded.rang, effet = excluded.effet, le = excluded.le`,
    inst, ALGO_PQ, publique, empreinte, rang, effet, horloge());
    archiver('cryptographie', `Régime d’exception : une identité demande à lier une nouvelle clé (rang ${rang}). La liaison prendra effet dans 30 jours, sauf contestation.`, inst.slice(0, 12));
    return { differee: true, rang, effet, message: 'Régime d’exception : votre nouvelle clé sera liée dans 30 jours, si personne ne conteste avec les clés en place.' };
  }

  // ——— Les actions ———
  const actions = {
    algorithmes() {
      return {
        algorithmes: tous('SELECT id, famille, etat, depuis, retrait_prevu FROM algorithmes ORDER BY id'), pieges: tous('SELECT algorithme, publique FROM cles_pieges ORDER BY algorithme'),
        cassures: tous('SELECT algorithme, par, acte, le FROM cassures ORDER BY algorithme'), famillesEnService: famillesEnService(), regimeException: regime(),
        regle: 'Un acte protégé porte des signatures valables d’au moins deux familles en service, ou d’une famille en service plus la clé de secours engagée.',
      };
    },
    // Une identité née avant les règles 9 engage sa clé de secours, une fois.
    engagerSecours(inst, corps) {
      const e = engager(inst, corps);
      return { engage: true, ...e, message: TEXTES_DURABLE.secours };
    },
    // La preuve d'une cassure : une signature valable, sous la clé-piège de l'algorithme, du message
    // messageDomaine("pays:cassure:v1", { reseau, algorithme, par }) (par : l'installation qui dépose, pour qu'une preuve
    // copiée ne serve à personne d'autre). L'algorithme passe aussitôt à « gele ».
    preuveCassure(inst, { algorithme, preuve }) {
      const a = String(algorithme ?? '');
      if (!Object.hasOwn(FAMILLES, a)) throw erreur(`Algorithme : ${Object.keys(FAMILLES).join(', ')}.`);
      const piege = un('SELECT publique FROM cles_pieges WHERE algorithme = ?', a);
      if (!piege) throw erreur('Ce Pays n’a pas de clé-piège pour cet algorithme.', 404);
      if (etat(a) === 'gele' || etat(a) === 'retire') throw erreur('Cet algorithme est déjà gelé.', 409);
      // La preuve voyage en contenu détaché ({ signature }) : le corps porte sa référence. Audit de décembre (M1) : elle ne
      // se retire jamais (src/socle.js, CONTENUS : « preuve ») ; chez un miroir aussi, elle doit être là, et elle est vérifiée.
      // Avant, un miroir acceptait la marque d'un retrait à sa place, sans rien vérifier : une source malhonnête gelait ainsi
      // des familles de signature sans aucune cassure.
      const m = typeof preuve === 'string' ? /^\u001fc([A-Za-z0-9_-]{86})$/.exec(preuve) : null;
      if (!m) throw erreur('« preuve » voyage en contenu détaché (contenus.preuve = { signature }), dans une enveloppe v2.');
      const v = lireContenu(m[1]);
      if (!v) throw erreur('Il manque le contenu « preuve » : une preuve de cassure se vérifie partout, toujours.', 409);
      // Cinquième audit : la preuve ne porte que { signature } (pas de texte libre glissé dans une preuve qui ne se retire jamais).
      if (regles() >= REGLES_AUDIT5 && (typeof v !== 'object' || v === null || Object.keys(v).join(',') !== 'signature')) throw erreur('« preuve » : { signature }, rien d’autre.');
      const signature = typeof v === 'object' ? v.signature : null;
      const message = messageDomaine(DOMAINES.cassure, { reseau: reseau(), algorithme: a, par: inst });
      const ok = typeof signature === 'string' && (a === 'ed25519' ? verifierEd25519Strict(piege.publique, message, signature) : a === ALGO_PQ ? verifierMlDsa(piege.publique, message, signature) : verifierSlhDsa(piege.publique, message, signature));
      if (!ok) throw erreur('Ce n’est pas une signature valable sous la clé-piège : rien n’est prouvé.', 409);
      faire("UPDATE algorithmes SET etat = 'gele', depuis = ? WHERE id = ?", numeroActe(), a);
      faire('INSERT INTO cassures (algorithme, par, acte, le) VALUES (?, ?, ?, ?)', a, inst, numeroActe(), horloge());
      archiver('cryptographie', `Cassure prouvée : une signature valable sous la clé-piège de ${a} a été déposée. ${a} est gelé : ses signatures ne comptent plus. Un gel ne déplace aucune pièce.${regime() ? ' Moins de deux familles restent en service : le Pays entre en régime d’exception.' : ''}`, a);
      return { gele: a, famillesEnService: famillesEnService(), regimeException: regime() };
    },
    // Contester une liaison différée de sa propre identité (régime d'exception).
    contesterLiaison(inst, { motif }) {
      const l = un('SELECT * FROM liaisons_differees WHERE installation = ?', inst);
      if (!l) throw erreur('Aucune liaison de clé n’attend pour cette identité.', 404);
      faire('DELETE FROM liaisons_differees WHERE installation = ?', inst);
      archiver('cryptographie', `Une liaison de clé différée est contestée et annulée${motif ? ` : ${String(motif).slice(0, 200)}` : ''}.`, inst.slice(0, 12));
      return { annulee: true };
    },
  };
  // Le ménage : les liaisons différées arrivées à leur terme.
  function entretien(element) {
    if (!allume()) return;
    for (const l of tous('SELECT * FROM liaisons_differees WHERE effet <= ? ORDER BY installation', horloge())) {
      element(`« liaison différée ${l.installation.slice(0, 12)} »`, () => {
        faire('DELETE FROM liaisons_differees WHERE installation = ?', l.installation);
        // Cinquième audit : une liaison qui ne peut plus se faire (clé prise entre-temps, rang périmé) est close une fois,
        // au lieu d'être retentée à chaque ménage et d'emplir les Archives sans fin. (lier contrôle avant d'écrire.)
        if (regles() >= REGLES_AUDIT5) {
          try { lier(l.installation, { publique: l.publique, rang: l.rang }); } catch (e) {
            if (!e.statut) throw e;
            archiver('cryptographie', `Une liaison de clé différée ne peut pas se faire et est close : ${e.message}`, l.installation.slice(0, 12));
            return;
          }
        } else lier(l.installation, { publique: l.publique, rang: l.rang });
        archiver('cryptographie', `Une liaison de clé différée prend effet (rang ${l.rang}), sans contestation en 30 jours.`, l.installation.slice(0, 12));
      });
    }
  }
  return { allumer, lirePieges, verifierV2, verifierV1, engager, lireEngagement, engagementDe, differerLiaison, regime, compte, etat, famillesEnService, allume, entretien, actions };
}
