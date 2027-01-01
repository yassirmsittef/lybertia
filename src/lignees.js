// D90 (règles 13) : cent identités ne valent pas mieux qu'une.
//
// Un plafond par identité (D89) ne retient pas quelqu'un qui en fabrique cent. On suit donc les pièces REÇUES SANS TRAVAILLER (un
// transfert, un achat, une succession), et on les compte à deux étages que le nombre d'identités ne change pas :
//   · par FAMILLE DE PARRAINAGE : celui que le gardien a accueilli lui-même, tous ceux qu'il a parrainés, ceux qu'ils ont parrainés, et
//     ainsi de suite. Toute la famille partage UN plafond, celui d'une seule identité (monnaie.js, plafondsPays().detention). Ceux que
//     l'Accueil reçoit forment une famille par siège et par période de 30 jours (sauf ceux d'un siège pourvu par un vote, pendant ses 90
//     premiers jours : ils rejoignent la famille de son titulaire, src/pays.js, accueilLibre) ;
//   · TOUTES ENSEMBLE : les familles dont la racine n'a pas prouvé qu'elle est une personne unique (un permis d'entrée) ne tiennent pas, à
//     elles toutes, plus d'un cinquième de ce que tiennent les citoyens. Chacune garde quand même une petite part toujours ouverte
//     (plafondsPays().garantie), pour que personne ne ferme la porte aux autres en remplissant le compte commun. Dans ce compte, une famille
//     ne pèse jamais plus que son propre plafond : une succession ou un « solder » qui la fait déborder ne ferme plus la porte à toutes les
//     autres, et un transfert entre deux familles sous leur plafond n'y change rien (troisième audit de D90).
// Huitième audit : ceux que l'Accueil reçoit ne se connaissent pas, et l'un d'eux, avec 500 pièces, fermait les dons aux dix-neuf autres. Les
// 25 premières pièces de chacun passent donc même quand sa famille est pleine, jamais au-delà du compte commun, où elles pèsent en entier.
// Elles se comptent une fois pour toutes, depuis son arrivée : une famille de l'Accueil tient au pire 975 pièces au lieu de 500. (Simulé : si
// elles passaient aussi au-delà du compte commun, cent fausses identités et un siège complice tiendraient 4 425 pièces au lieu de 2 000.)
// Seules les deux premières de chacun passent toujours (contre-audit) : 200 pièces de plus au pire, dans ce même cas.
// Qui a un permis ouvre sa propre famille, hors du compte commun. Les pièces gelées d'un exclu en sortent aussi. Ce qu'on dépense sort du
// compte. Ce qu'on gagne par une commande ou une dépense votée n'y entre pas, sauf entre membres d'une même famille, où les pièces gardent
// leur marque (se commander des services entre clones n'efface rien). Un compte tenu par plusieurs familles (une entreprise à plusieurs
// gérants) porte une marque PAR famille : un don d'un étranger y compte pour toutes, l'argent de l'une d'elles ne compte que pour les autres,
// et qui arrive comme gérant compte toute la caisse, sans alourdir ceux qui l'ont gagnée. (Deux audits de D90 : une seule marque par compte
// s'effaçait avec un cogérant étranger, ou chargeait des gens honnêtes.) Une famille qui quitte l'entreprise y laisse sa marque (une « marque
// partie ») : ces pièces restent comptées pour elle, lui reviennent marquées si la caisse paie l'un des siens pour un travail, et baissent
// quand la caisse paie hors de la famille. Ce qu'elle n'avait reçu qu'en arrivant comme gérant (la caisse reprise) tombe avec son départ.
// (Troisième audit et regard neuf sur D90 : une famille qui partait effaçait sa marque, et un cogérant d'une autre famille la payait ensuite
// sans marque, à chaque cycle ; refuser le départ pendant une commande ne fermait que la moitié du chemin, et faisait attendre des honnêtes.)
// Une part d'un long silence qui part au Trésor garde sa marque dans la créance : rendue, elle la retrouve.
// Un échange pris (un achat de pièces) réserve la place de l'acheteur jusqu'à son issue : 48 heures s'il n'est pas payé (jusqu'à 7 jours
// par vote) ; payé, le temps que le vendeur confirme (72 heures, jusqu'à 14 jours par vote), quel que soit le moyen ; payé par un moyen
// réversible, en plus, jusqu'à la fin de la garde (120 jours au plus) ; contesté, jusqu'à la fin du litige, qui n'a pas de terme fixe :
// un échange contesté reste en cours tant qu'il n'est pas tranché (la Médiation a 30 jours, jusqu'à 90 par vote, puis la garde), ou
// qu'une partie n'y a pas mis fin (le vendeur reconnaît le paiement, ou l'acheteur renonce). Après une décision de la Médiation, 72 heures
// d'appel. C'est le prix d'un litige sans gagnant par défaut (finitions) : une partie honnête peut attendre longtemps, et la place reste
// réservée pendant ce temps. Le temps des freins ne compte pas dans ces délais (src/echange.js).
//
// Ce que cela n'arrête PAS : de vraies familles complices qui se paient de faux services. Rien, dans un registre, ne distingue un faux
// travail d'un vrai. Ce que tient la plus grande famille est donc publié (monnaie.js, concentration()), pour que cela se voie. Une
// entreprise partagée n'y ajoute rien : un cogérant d'une autre famille ne suffit plus, il faut que sa famille reçoive les pièces de la
// caisse (un faux travail) puis les rende (un autre) : c'est le cas de deux familles complices, avec un faux service de plus.
// Ce qui passe au-dessus du plafond, parce que cela ne doit jamais échouer : une succession, les pièces qu'un exclu envoie (« solder »), ce
// que le Trésor rend après un long silence. Elles sont comptées pour la famille qui les reçoit : elle ne reçoit plus rien d'autre avant
// d'avoir dépensé.
// Au passage des règles 12 aux règles 13, ceux que l'Accueil a parrainés rejoignent la famille du membre de l'Accueil (ou celle de son
// parrain) : l'histoire des mandats n'est pas gardée. C'est plus serré, jamais plus large, et cela ne touche que des réseaux d'essai (le vrai
// Pays naît en règles 13).
import { texteMontant, versGrains } from './montants.js';

const TOUTES = '*';   // la ligne qui porte le total des familles non prouvées (chaque compte une seule fois)
const PLUS = '+';     // la ligne qui porte la somme des lignes des familles du compte commun (sans permis, hors gel), pour le compte plafonné
const GEL = 'gel:';   // les pièces d'un exclu, ou d'une entreprise sans gérant : comptées à part, jamais dans le total
const ACCUEIL = 'accueil:';   // les familles de ceux que l'Accueil reçoit : « accueil:<siège>:<période> »
// D121 : entrer est libre, et l'on fabrique autant d'identités libres qu'on veut. Tous ceux qui n'ont pas encore de garant forment donc UNE
// seule famille, pour toujours : un seul plafond pour eux tous, celui d'une identité, puis les 25 premières pièces de chacun, jamais au-delà du
// double de ce plafond (1 000 pièces au départ, 2 % ensuite), et rien au-delà du compte commun. (Essayé : une famille par période de 30 jours,
// comme pour l'Accueil, laissait soixante fausses identités remplir à elles seules le compte commun de tous.) Qui a rempli ce plafond en ferme les
// dons aux autres sans garant, pas le travail payé, ni rien à ceux qui ont un garant. Un garant fait passer dans sa famille.
const LIBRE = `${ACCUEIL}libre`;
const SANS_TRAVAIL = /^(annonce|succession):/;
const COHORTE_MS = 30 * 86_400_000;
// Les achats déjà pris et pas encore remis.
const EN_COURS = "etat IN ('prise', 'payee', 'garde', 'litige')";

export function etendreLignees({ db, un, tous, faire, erreur, heure, actif, teneurs, comptesDe, estCreateur, plafonds, avoir, texte, hors, premieres = 0n, sures = 0n }) {
  // Troisième audit de D90 : une base déjà en règles 13, dont le journal a des actes, mais sans les tables des familles, est née avant D90.
  // Rien n'y referait les familles, et un miroir neuf ne la rejouerait pas : elle ne se met pas à jour sur place. Elle est refusée à
  // l'ouverture, avant toute écriture (src/relais.js, refusVieilleBase), comme une base dont les familles ont des marques mais pas encore
  // la ligne « + ».
  // premieres : ce que l'installation a déjà pris de ses premières pièces (25 au plus) ; NULL pour qui n'est pas entré par l'Accueil.
  db.exec(`CREATE TABLE IF NOT EXISTS lignees (installation TEXT PRIMARY KEY, lignee TEXT NOT NULL, premieres TEXT);
    CREATE TABLE IF NOT EXISTS recus (titulaire TEXT NOT NULL, lignee TEXT NOT NULL, grains TEXT NOT NULL, PRIMARY KEY (titulaire, lignee));
    CREATE TABLE IF NOT EXISTS recus_lignees (lignee TEXT PRIMARY KEY, grains TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS lignees_de ON lignees (lignee, installation);
    CREATE INDEX IF NOT EXISTS recus_de ON recus (lignee, titulaire);
    -- Un index local (hors de l'état) : les montants dans l'ordre des nombres (moins de chiffres d'abord), pour trouver les seules familles
    -- au-dessus du plafond (plafonne). Seule cette requête-là emploie l'expression : l'ordre des autres ne bouge pas.
    CREATE INDEX IF NOT EXISTS recus_lignees_montant ON recus_lignees ((length(grains)), grains);
    -- Regard neuf sur l'ensemble : la part de la marque d'une famille sur une entreprise qu'elle n'a reçue qu'en y arrivant comme gérant.
    CREATE TABLE IF NOT EXISTS arrivees (titulaire TEXT NOT NULL, lignee TEXT NOT NULL, grains TEXT NOT NULL, PRIMARY KEY (titulaire, lignee))`);
  if (!tous("SELECT name FROM pragma_table_info('lignees') ORDER BY cid").some((c) => c.name === 'premieres')) db.exec('ALTER TABLE lignees ADD COLUMN premieres TEXT');
  const mini = (a, b) => (a < b ? a : b), maxi = (a, b) => (a > b ? a : b);
  const ligneeDe = (inst) => un('SELECT lignee FROM lignees WHERE installation = ?', inst)?.lignee ?? inst;
  const exclue = (i) => Boolean(un('SELECT 1 AS x FROM installations WHERE cle = ? AND exclue = 1', i));
  // Un permis prouve une personne unique ; son expiration n'y change rien (le document vieillit, pas la personne).
  const prouvee = (l) => Boolean(un('SELECT 1 AS x FROM permis WHERE installation = ?', l));
  const commune = (l) => !l.startsWith(GEL) && !prouvee(l);   // cette famille compte-t-elle dans le total ?
  const nue = (l) => (l.startsWith(GEL) ? l.slice(GEL.length) : l);   // la famille, gelée ou non
  // Les familles de ceux qui tiennent un compte, triées ; rien pour le Trésor, le Fonds, ou le seul créateur (sa part est publique). Celle d'un
  // exclu y reste, sous « gel: » : elle ne compte plus, et retrouve sa marque s'il est réintégré.
  function lignees(t) {
    if (hors(t)) return [];
    const i = /^entreprise:\d+$/.test(t) ? tous("SELECT DISTINCT c.installation AS i FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre'", Number(t.slice(11))).map((x) => x.i) : teneurs(t);
    if (!i.length) return [GEL + t];
    const l = i.filter((x) => !estCreateur(x)).map((x) => ({ l: ligneeDe(x), gel: exclue(x) })), vives = new Set(l.filter((x) => !x.gel).map((x) => x.l));
    return [...vives, ...new Set(l.filter((x) => x.gel && !vives.has(x.l)).map((x) => GEL + x.l))].sort();
  }
  // La marque d'un compte : pour chaque famille qui le tient, combien de ses pièces elle a reçues sans travailler.
  const marque = (t) => new Map(tous('SELECT lignee, grains FROM recus WHERE titulaire = ? ORDER BY lignee', t).map((x) => [x.lignee, versGrains(x.grains)]));
  // Dans le total commun, un compte n'entre qu'une fois : pour sa plus forte marque parmi les familles non prouvées.
  const part = (m) => [...m].reduce((a, [l, g]) => (g > a && commune(l) ? g : a), 0n);
  const somme = (l) => versGrains(un('SELECT grains FROM recus_lignees WHERE lignee = ?', l)?.grains ?? '0');
  function ecrire(l, n) {
    if (n < 0n) throw erreur('Compte des pièces reçues : total négatif.', 500);
    if (n === 0n) faire('DELETE FROM recus_lignees WHERE lignee = ?', l);
    else faire('INSERT INTO recus_lignees (lignee, grains) VALUES (?, ?) ON CONFLICT(lignee) DO UPDATE SET grains = excluded.grains', l, texteMontant(n));
  }
  // Une ligne change ; celle d'une famille du compte commun change aussi la somme « + » (regard neuf sur l'ensemble : le compte plafonné la lit,
  // au lieu de relire toutes les familles). Une famille qui reçoit un permis, ou qui est gelée, en sort par ses propres lignes (prouver, refaire).
  function varier(l, d) {
    if (d === 0n) return;
    ecrire(l, somme(l) + d);
    if (l !== TOUTES && commune(l)) ecrire(PLUS, somme(PLUS) + d);
  }
  function poser(t, m) {
    const a = marque(t);
    for (const l of [...new Set([...a.keys(), ...m.keys()])].sort()) {
      const avant = a.get(l) ?? 0n, n = m.get(l) ?? 0n;
      if (avant === n) continue;
      varier(l, n - avant);
      if (n > 0n) faire('INSERT INTO recus (titulaire, lignee, grains) VALUES (?, ?, ?) ON CONFLICT(titulaire, lignee) DO UPDATE SET grains = excluded.grains', t, l, texteMontant(n));
      else faire('DELETE FROM recus WHERE titulaire = ? AND lignee = ?', t, l);
    }
    varier(TOUTES, part(m) - part(a));
  }
  // La part d'une marque qu'une famille n'a reçue qu'en arrivant comme gérant (toute la caisse, comptée par précaution) : par famille (son
  // nom, sans « gel: »), pour une entreprise qu'elle tient. Elle baisse comme la marque quand la caisse paie, et tombe quand la famille part.
  // Elle n'entre dans aucun total : elle dit seulement ce qu'une famille qui part ne garde pas.
  const arrivees = (t) => new Map(tous('SELECT lignee, grains FROM arrivees WHERE titulaire = ? ORDER BY lignee', t).map((x) => [x.lignee, versGrains(x.grains)]));
  function poserArrivees(t, n) {
    const a = arrivees(t);
    for (const l of [...new Set([...a.keys(), ...n.keys()])].sort()) {
      const avant = a.get(l) ?? 0n, x = n.get(l) ?? 0n;
      if (avant === x) continue;
      if (x > 0n) faire('INSERT INTO arrivees (titulaire, lignee, grains) VALUES (?, ?, ?) ON CONFLICT(titulaire, lignee) DO UPDATE SET grains = excluded.grains', t, l, texteMontant(x));
      else faire('DELETE FROM arrivees WHERE titulaire = ? AND lignee = ?', t, l);
    }
  }
  const moins = (m, g) => new Map([...m].map(([l, x]) => [l, x - mini(x, g)]));
  const plus = (m, n) => { const r = new Map(m); for (const [l, x] of n) r.set(l, (r.get(l) ?? 0n) + x); return r; };
  // Ce qu'ajoutent g pièces passées de « de » à « vers », pour chaque famille qui tient « vers » :
  //   · elle tenait déjà la source : les pièces y gardent la marque qu'elles avaient pour elle, rien de plus ;
  //   · elle a quitté la source en y laissant sa marque (une « marque partie », voir changerGerants), et c'est un travail : de même, ses
  //     pièces lui reviennent marquées ;
  //   · sinon, un don ajoute tout, un travail n'ajoute rien.
  function ajouts(de, vers, g, travail) {
    const source = de ? marque(de) : new Map(), tenait = new Map();
    if (de) for (const l of lignees(de)) tenait.set(nue(l), source.get(l) ?? 0n);
    if (de && travail) for (const [l, x] of source) if (x > 0n && !tenait.has(nue(l))) tenait.set(nue(l), x);
    return new Map(lignees(vers).map((l) => [l, tenait.has(nue(l)) ? mini(tenait.get(nue(l)), g) : travail ? 0n : g]));
  }
  const entreprise = (t) => /^entreprise:\d+$/.test(t);
  function noter(de, vers, g, travail) {
    if (!actif() || de === vers || g <= 0n) return;
    const d = hors(de ?? '') ? null : de, n = ajouts(d, vers, g, travail), a = d ? marque(d) : new Map();
    for (const [l, x] of n) if (l.startsWith(ACCUEIL)) prendrePremieres(teneurs(vers), l, x - mini(a.get(l) ?? 0n, g));
    if (d) poser(d, moins(a, g));
    if (d && entreprise(d)) poserArrivees(d, moins(arrivees(d), g));
    poser(vers, plus(marque(vers), n));
  }
  // Les premières pièces de qui est entré par l'Accueil (« l » : sa famille) : elles se prennent quand des pièces arrivent d'ailleurs, sans
  // travail, sur un compte qu'il tient, et ne reviennent jamais (sinon des complices les feraient passer sans fin). Un achat en cours les
  // réserve. siennes : ces g pièces tiennent-elles dans ce qui reste à chacun de ceux de la famille qui tiennent le compte ?
  const premieresDe = (i) => un('SELECT premieres FROM lignees WHERE installation = ?', i)?.premieres ?? null;
  const parmi = (qui, l) => (l.startsWith(ACCUEIL) ? qui.filter((i) => ligneeDe(i) === l) : []);
  function prendrePremieres(qui, l, g) {
    if (g > 0n) for (const i of parmi(qui, l)) { const n = premieresDe(i); if (n != null && versGrains(n) < premieres) faire('UPDATE lignees SET premieres = ? WHERE installation = ?', texteMontant(mini(premieres, versGrains(n) + g)), i); }
  }
  function siennes(qui, l, g, borne = premieres) {
    const ici = parmi(qui, l);
    return ici.length > 0 && ici.every((i) => { const n = premieresDe(i); return n != null && versGrains(n) + versGrains(un(`SELECT g_sum(grains) AS n FROM echanges WHERE ${EN_COURS} AND inst_acheteur = ?`, i).n) + g <= borne; });
  }
  // Ce qu'une famille pèse au plus dans le compte commun : son plafond et, pour une famille de l'Accueil, les premières pièces déjà prises par les
  // siens (un achat en cours les réserve). Sans cela, elles passeraient au-delà du compte commun sans que personne ne le voie.
  const poidsMax = (l, D, enCours) => (l === LIBRE ? 2n * D : l.startsWith(ACCUEIL) ? D + enCours + versGrains(un('SELECT g_sum(premieres) AS n FROM lignees WHERE lignee = ?', l).n) : D);
  // Les achats en cours d'une famille ; de plusieurs familles, en une seule lecture groupée (troisième audit de D90 : relire tous les échanges
  // une fois par famille coûtait près d'une seconde pour une entreprise de trois mille familles de gérants). Pour une seule famille, la lecture
  // ciblée reste deux fois plus rapide quand beaucoup d'échanges sont en cours.
  const attendu = (l) => versGrains(un(`SELECT g_sum(grains) AS n FROM echanges WHERE ${EN_COURS} AND (inst_acheteur = ? OR inst_acheteur IN (SELECT installation FROM lignees WHERE lignee = ?))`, l, l).n);
  const achatsEnCours = (familles) => (familles.length === 1 ? new Map([[familles[0], attendu(familles[0])]])
    : new Map(tous(`SELECT COALESCE(l.lignee, e.inst_acheteur) AS f, g_sum(e.grains) AS n FROM echanges e LEFT JOIN lignees l ON l.installation = e.inst_acheteur WHERE e.${EN_COURS} GROUP BY f ORDER BY f`).map((x) => [x.f, versGrains(x.n)])));
  const attenduToutes = () => versGrains(un(`SELECT g_sum(e.grains) AS n FROM echanges e LEFT JOIN lignees l ON l.installation = e.inst_acheteur WHERE e.${EN_COURS} AND NOT EXISTS (SELECT 1 FROM permis p WHERE p.installation = COALESCE(l.lignee, e.inst_acheteur))`).n);
  // Le compte commun, compté de deux façons. Brut : la ligne « * », plus les achats en cours des familles sans permis. Plafonné : chaque famille
  // sans permis pour son propre plafond au plus (poidsMax), achats en cours compris. Le contrôle prend le plus petit des deux.
  const brut = () => somme(TOUTES) + attenduToutes();
  // Le compte plafonné se lit sans parcourir toutes les familles (regard neuf sur l'ensemble : à cent mille familles, chaque don au-dessus de la
  // part garantie relisait toute la table, 150 ms, et chaque lecture de la pièce aussi) : la somme des familles (la ligne « + »), plus leurs
  // achats en cours, moins ce qui dépasse le plafond, famille par famille. Ne peuvent dépasser que les familles au-dessus du plafond (une
  // succession, un « solder », une restitution : l'index des montants les trouve) et celles qui ont un achat en cours (lues avec eux).
  function plafonne(p) {
    const D = p.detention, d = texteMontant(D);
    const pris = tous(`SELECT COALESCE(l.lignee, e.inst_acheteur) AS f, g_sum(e.grains) AS n FROM echanges e LEFT JOIN lignees l ON l.installation = e.inst_acheteur WHERE e.${EN_COURS} GROUP BY f ORDER BY f`)
      .filter((x) => !prouvee(x.f)).map((x) => [x.f, versGrains(x.n)]);
    const enCours = new Map(pris), depasse = (f, r) => { const n = enCours.get(f) ?? 0n; return maxi(0n, r + n - poidsMax(f, D, n)); };
    // Sans ORDER BY dans la requête : trier par famille ferait parcourir toute la table par sa clé. Les lignes, peu nombreuses, se trient ici.
    const grosses = tous('SELECT lignee AS f, grains FROM recus_lignees WHERE length(grains) >= ? AND (length(grains) > ? OR grains > ?)', d.length, d.length, d)
      .filter((x) => x.f !== TOUTES && x.f !== PLUS && commune(x.f)).sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : 0));
    const vues = new Set(grosses.map((x) => x.f));
    let tenu = somme(PLUS) + pris.reduce((a, [, n]) => a + n, 0n);
    for (const x of grosses) tenu -= depasse(x.f, versGrains(x.grains));
    for (const [f] of pris) if (!vues.has(f)) tenu -= depasse(f, somme(f));
    return tenu;
  }
  // Ce que disent les refus, selon le cas : un don (ou un transfert), un achat de pièces, ou la reprise d'une caisse (devenir gérant).
  function refusFamille(cas, p, deja, g, l) {
    // Huitième audit : à des inconnus reçus par l'Accueil, ne pas parler d'un parrain et de filleuls qu'ils n'ont pas.
    if (l === LIBRE) {
      if (cas === 'achat') return `Acheteur : ceux qui n’ont pas encore de garant partagent un seul plafond : ${texte(p.detention)} pièces reçues sans travailler, puis les ${texte(premieres)} premières pièces de chacun, ${texte(2n * p.detention)} en tout. Ils en tiennent déjà ${texte(deja)}. Avec un garant, vous n’êtes plus dans ce compte.`;
      if (cas === 'reprise') return `Devenir gérant, c’est recevoir la caisse : ses ${texte(g)} pièces compteraient pour ceux qui n’ont pas encore de garant, qui partagent un seul plafond (${texte(p.detention)} pièces reçues sans travailler, puis les ${texte(premieres)} premières pièces de chacun, ${texte(2n * p.detention)} en tout) et en tiennent déjà ${texte(deja)}. Avec un garant, vous n’êtes plus dans ce compte.`;
      return `Ceux qui n’ont pas encore de garant partagent un seul plafond : ${texte(p.detention)} pièces reçues sans travailler, puis les ${texte(premieres)} premières pièces de chacun, ${texte(2n * p.detention)} en tout. Ils en tiennent déjà ${texte(deja)}. Pour payer un travail, passez une commande.`;
    }
    if (l.startsWith(ACCUEIL)) {
      if (cas === 'achat') return `Acheteur : ceux que le même siège de l’Accueil a fait entrer pendant les mêmes trente jours partagent un seul plafond : ${texte(p.detention)} pièces reçues sans travailler, déjà ${texte(deja)}. Seules les ${texte(premieres)} premières pièces de chacun passent encore.`;
      if (cas === 'reprise') return `Devenir gérant, c’est recevoir la caisse : ses ${texte(g)} pièces compteraient pour ceux que le même siège de l’Accueil a fait entrer pendant les mêmes trente jours (déjà ${texte(deja)}, plafond ${texte(p.detention)} pièces reçues sans travailler). Seules les ${texte(premieres)} premières pièces de chacun passent encore.`;
      return `Ceux que le même siège de l’Accueil a fait entrer pendant les mêmes trente jours partagent un seul plafond : ${texte(p.detention)} pièces reçues sans travailler, déjà ${texte(deja)}. Seules les ${texte(premieres)} premières pièces de chacun passent encore. Pour payer un travail, passez une commande.`;
    }
    if (cas === 'achat') return `Acheteur : votre famille de parrainage (un parrain, ses filleuls et les leurs) partage un seul plafond : ${texte(p.detention)} pièces reçues sans travailler, déjà ${texte(deja)}.`;
    if (cas === 'reprise') return `Devenir gérant, c’est recevoir la caisse : ses ${texte(g)} pièces compteraient pour votre famille de parrainage (déjà ${texte(deja)}, plafond ${texte(p.detention)} pièces reçues sans travailler). La caisse doit d’abord être allégée.`;
    return `Une famille de parrainage (un parrain, ses filleuls et les leurs) partage un seul plafond : ${texte(p.detention)} pièces reçues sans travailler, déjà ${texte(deja)}. Pour payer un travail, passez une commande.`;
  }
  // Chaque refus est écrit en entier : l'outil des traductions (outils/traductions.mjs) retrouve ainsi chacun dans le code (regard neuf sur
  // l'ensemble : « Acheteur : ${tient} » lui échappait, et ces refus seraient restés en anglais dans les dix autres langues).
  function refusEnsemble(cas, p, deja, g) {
    // Le cas le plus courant (un don, quand le cinquième s'applique) garde son texte d'avant : toutes les langues le traduisent déjà.
    if (cas === 'don' && !p.ensembleAuMinimum) return `Toutes ensemble, les identités sans permis d’entrée tiennent déjà ${texte(deja)} pièces reçues sans travailler, pour ${texte(p.ensemble)} au plus (un cinquième de ce que tiennent les citoyens). Pour payer un travail, passez une commande.`;
    // Au minimum, le plafond ne suit pas encore la taille du pays : on le dit sans répéter le nombre (« pour 2 000 au plus (2 000 au moins) »
    // se lisait mal).
    const pourquoi = p.ensembleAuMinimum ? `ce plafond ne descend jamais sous ${texte(p.ensemble)}, quelle que soit la taille du pays` : 'un cinquième de ce que tiennent les citoyens';
    if (cas === 'achat') return `Acheteur : Toutes ensemble, les identités sans permis d’entrée tiennent déjà ${texte(deja)} pièces reçues sans travailler, pour ${texte(p.ensemble)} au plus (${pourquoi}).`;
    if (cas === 'reprise') return `Devenir gérant, c’est recevoir la caisse : ses ${texte(g)} pièces compteraient. Toutes ensemble, les identités sans permis d’entrée tiennent déjà ${texte(deja)} pièces reçues sans travailler, pour ${texte(p.ensemble)} au plus (${pourquoi}). La caisse doit d’abord être allégée.`;
    return `Toutes ensemble, les identités sans permis d’entrée tiennent déjà ${texte(deja)} pièces reçues sans travailler, pour ${texte(p.ensemble)} au plus (${pourquoi}). Pour payer un travail, passez une commande.`;
  }
  // nouveaux : ce que chaque famille recevrait en plus ; net : ce que la ligne « * » gagnerait ; cas : 'don', 'achat' ou 'reprise' ;
  // perdus : ce que perdraient les familles de la source qui ne tiennent pas le compte qui reçoit (un transfert) ; qui : ceux qui reçoivent.
  function verifier(nouveaux, net, cas = 'don', perdus = new Map(), qui = []) {
    const p = plafonds(), l = [...nouveaux].filter(([k, g]) => g > 0n && !k.startsWith(GEL));
    if (!l.length) return;
    const pris = achatsEnCours(l.map(([k]) => k));
    let garanti = true, hausse = 0n;
    for (const [k, g] of l) {
      const deja = somme(k) + (pris.get(k) ?? 0n), c = commune(k), libre = siennes(qui, k, g);
      // Seules les familles du compte commun décident de la part garantie : une famille prouvée garde son propre plafond (troisième audit).
      if (c && deja + g > p.garantie) garanti = false;
      // Les premières pièces passent au-delà du plafond de la famille ; dans le compte commun, elles pèsent en entier, comme les autres.
      if ((!libre && deja + g > p.detention) || (k === LIBRE && deja + g > 2n * p.detention)) throw erreur(refusFamille(cas, p, deja, g, k), 403);
      if (c) hausse += g;
    }
    if (garanti || !l.some(([k]) => commune(k))) return;
    // Contre-audit : les deux premières pièces de chacun de ceux que l'Accueil reçoit passent toujours, une fois pour toutes. Sinon, dès que le
    // compte commun est plein, un seul d'entre eux prenait les 50 pièces garanties à tous, et les autres ne recevaient plus rien.
    if (l.every(([k, g]) => !commune(k) || (k !== LIBRE && siennes(qui, k, g, sures)))) return;
    // Même un don qui ne change pas le total est refusé quand celui-ci déborde : sinon une famille vide recevait sa part garantie, la
    // passait à une autre, et recommençait (second audit de D90).
    // Le compte plafonné ne se lit que si la ligne brute déborderait : sinon, le plus petit des deux ne dépasse pas le plafond.
    const tenuBrut = brut();
    if (tenuBrut + net <= p.ensemble) return;
    // Ce que perdent les familles de la source se compte de la même façon : min(s, poids) − min(s − x, poids), achats en cours compris.
    // Un transfert entre deux familles sous leur plafond ne change donc pas le compte plafonné ; une famille au-dessus de son plafond n'y
    // perd rien tant qu'elle y reste (troisième audit de D90 : sinon, près du plafond commun, une seule famille qui débordait fermait
    // encore les transferts entre toutes les autres). Ces achats ne se lisent qu'ici, quand le compte plafonné sert.
    const sources = [...perdus].filter(([k, x]) => x > 0n && commune(k));
    if (sources.length) {
      const enCours = achatsEnCours(sources.map(([k]) => k));
      for (const [k, x] of sources) { const n = enCours.get(k) ?? 0n, s = somme(k) + n, D = poidsMax(k, p.detention, n); hausse -= mini(s, D) - mini(s - mini(s, x), D); }
    }
    const tenuPlafonne = plafonne(p);
    if (tenuPlafonne + hausse > p.ensemble) throw erreur(refusEnsemble(cas, p, mini(tenuBrut, tenuPlafonne), l[0][1]), 403);
  }
  // Avant un transfert, ou un achat (de = null : les pièces viennent d'un autre, quel qu'il soit). cas : 'don' ou 'achat'.
  function controler(de, vers, g, cas = 'don') {
    if (!actif() || hors(vers) || de === vers) return;
    const familles = lignees(vers);
    // Un exclu recevait, hors de tout compte, ce que sa famille ne pouvait plus recevoir, puis le lui envoyait (second audit de D90).
    if (familles.length && familles.every((l) => l.startsWith(GEL))) throw erreur('Cette installation est exclue : elle ne reçoit plus de dons.', 403);
    const a = de ? marque(de) : new Map(), b = marque(vers), a2 = moins(a, g), b2 = plus(b, ajouts(de, vers, g, false));
    const gain = new Map([...b2].map(([l, x]) => [l, x - (b.get(l) ?? 0n) - ((a.get(l) ?? 0n) - (a2.get(l) ?? 0n))]));
    // Une famille qui tient aussi le compte qui reçoit compte déjà sa perte dans « gain » ; les autres la comptent à part.
    const perdus = new Map([...a].filter(([l]) => !b2.has(l)).map(([l, x]) => [l, x - (a2.get(l) ?? 0n)]));
    verifier(gain, part(a2) + part(b2) - part(a) - part(b), cas, perdus, teneurs(vers));
  }
  // Devenir gérant, c'est recevoir la caisse : pour une famille qui n'y était pas, et pour elle seule, toute la caisse compte. Une famille qui
  // revient y a encore sa marque partie, déjà comptée : seul le reste de la caisse s'ajoute.
  const nouvelle = (inst, e) => actif() && !estCreateur(inst) && !lignees(e).includes(ligneeDe(inst));
  const caisse = (e) => [...marque(e).values()].reduce(maxi, avoir(e));
  function controlerReprise(inst, e) {
    if (!nouvelle(inst, e)) return;
    const g = caisse(e), m = marque(e), f = ligneeDe(inst);
    verifier(new Map([[f, g - mini(m.get(f) ?? 0n, g)]]), maxi(0n, g - part(m)), 'reprise', undefined, [inst]);
  }
  // La marque d'un compte dont les teneurs ont changé, refaite et posée, avec les arrivées :
  //   · une famille qui le tient garde la sienne, gelée ou non, et sa part d'arrivée ;
  //   · une famille qui ne le tient plus garde aussi sa marque, moins sa part d'arrivée : une « marque partie ». Ces pièces restent comptées
  //     pour elle ; elles lui reviennent marquées si la caisse paie l'un des siens pour un travail (ajouts), et baissent quand la caisse paie
  //     hors de la famille. (Regard neuf sur l'ensemble : une famille qui partait AVANT la commande effaçait encore sa marque ; un cogérant
  //     d'une autre famille passait ensuite la commande à l'un des siens, payé sans marque, à chaque cycle.) Ce qu'elle n'avait reçu qu'en
  //     arrivant (la caisse reprise) tombe avec son départ : qui part sans rien emporter n'est pas chargé de la caisse des autres ;
  //   · ancienne : l'ancien nom d'une famille qui vient d'en changer (un permis) : celle-là n'est pas partie ;
  //   · arrivee : [famille, caisse] quand une famille arrive comme gérant (changerGerants) : toute la caisse est sa marque, et ce qui
  //     s'ajoute à sa marque d'avant (partie, s'il y en a une) est sa part d'arrivée.
  function refaire(t, avant, arr, ancienne = new Map(), arrivee = null) {
    const l = lignees(t), m = new Map(), a = new Map();
    if (l.length === 1 && l[0] === GEL + t) m.set(l[0], [...avant.values()].reduce(maxi, 0n));
    else {
      const par = new Map([...avant].map(([k, g]) => [nue(k), g])), de = (f) => (par.has(f) ? f : ancienne.get(f));
      for (const k of l) {
        const x = par.get(de(nue(k))) ?? 0n, y = mini(arr.get(de(nue(k))) ?? 0n, x);
        m.set(k, x);
        if (y > 0n) a.set(nue(k), y);
      }
      const restent = new Set(l.flatMap((k) => [nue(k), ancienne.get(nue(k))]).filter(Boolean));
      for (const [k, g] of avant) { const x = g - mini(arr.get(nue(k)) ?? 0n, g); if (!restent.has(nue(k)) && x > 0n) m.set(k, x); }
      if (arrivee) { const [f, g] = arrivee, deja = m.get(f) ?? 0n; m.set(f, g); if (g > deja) a.set(f, g - deja); }
    }
    poser(t, m);
    poserArrivees(t, a);
  }
  // Les gérants d'une entreprise viennent de changer (« agir » écrit le changement). Un départ n'est jamais refusé : la marque partie reste
  // sur la caisse (refaire). (Le troisième audit de D90 refusait le départ tant que la caisse payait un travail ; un départ AVANT la commande
  // y échappait, et un honnête attendait des semaines.)
  function changerGerants(inst, e, arrive, agir) {
    if (!actif()) return agir();
    const tout = arrive && nouvelle(inst, e) ? caisse(e) : null, avant = marque(e), arr = arrivees(e);
    agir();
    if (tout !== null) prendrePremieres([inst], ligneeDe(inst), tout - (avant.get(ligneeDe(inst)) ?? 0n));
    refaire(e, avant, arr, undefined, tout === null ? null : [ligneeDe(inst), tout]);
    return undefined;
  }
  // Une exclusion, une réintégration : les marques de tous ses comptes suivent.
  function suivre(inst) { if (actif()) for (const t of comptesDe(inst)) refaire(t, marque(t), arrivees(t)); }
  // La marque gardée avec une créance du Trésor (silence.js) : { famille: grains }, clés triées, chaque famille qui tenait le compte (même à 0).
  const lireGardees = (x) => new Map(Object.entries(x ? JSON.parse(x) : {}).map(([l, g]) => [l, versGrains(g)]));
  const ecrireGardees = (m) => JSON.stringify(Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([l, g]) => [l, texteMontant(g)])));
  // Une part d'un long silence part au Trésor (avant qu'elle parte) : la marque qu'elle emporte reste avec la créance, famille par famille
  // (troisième audit de D90 : sinon les pièces revenaient du Trésor sans marque, et la famille avait reçu d'autres dons entre-temps).
  // Les marques parties (regard neuf sur l'ensemble) partent et reviennent de même.
  function garderMarque(t, g, avant) {
    const k = lireGardees(avant);
    if (actif()) {
      const m = marque(t), l = lignees(t), noms = new Set(l.map(nue));
      for (const x of l) k.set(nue(x), (k.get(nue(x)) ?? 0n) + mini(m.get(x) ?? 0n, g));
      for (const [x, y] of m) if (!noms.has(nue(x)) && y > 0n) k.set(nue(x), (k.get(nue(x)) ?? 0n) + mini(y, g));
    }
    return ecrireGardees(k);
  }
  // Le Trésor rend g de ces pièces : leur marque revient avec elles, jamais plus que g, sur les familles qui tiennent le compte à ce moment.
  // Une famille qui y était reprend la sienne ; une autre (arrivée depuis, ou renommée par un permis) prend la plus forte. Sans contrôle du
  // plafond, comme une succession : une dette se rend toujours. Rend ce qui reste de la marque gardée.
  function rendreMarque(t, gardees, g) {
    const k = lireGardees(gardees);
    if (!actif() || !k.size) return ecrireGardees(k);
    const forte = [...k.values()].reduce(maxi, 0n), m = marque(t), l = lignees(t), noms = new Set(l.map(nue));
    for (const x of l) { const y = mini(k.get(nue(x)) ?? forte, g); if (y > 0n) m.set(x, (m.get(x) ?? 0n) + y); }
    // Une famille qui ne tient plus le compte reprend sa marque partie.
    for (const [f, y] of k) { const x = mini(y, g); if (!noms.has(f) && x > 0n) m.set(f, (m.get(f) ?? 0n) + x); }
    poser(t, m);
    return ecrireGardees(moins(k, g));
  }
  // À la citoyenneté : la famille du parrain, pour toujours. Le gardien et le permis ouvrent une famille (aucune ligne). Le compte passe par
  // l'index citoyens_meme_cle (monnaie.js), et s'arrête à deux.
  function naitre(inst, parrain, accueil = false) {
    if (!actif.regles() || !parrain || prouvee(inst) || un("SELECT COUNT(*) AS n FROM (SELECT 1 FROM citoyens WHERE installation || '' = (? || '') LIMIT 2)", inst).n > 1) return;
    const l = accueil ? `${ACCUEIL}${parrain}:${Math.floor(heure() / COHORTE_MS)}` : ligneeDe(parrain);
    if (l !== inst) faire('INSERT INTO lignees (installation, lignee, premieres) VALUES (?, ?, ?) ON CONFLICT(installation) DO NOTHING', inst, l, accueil ? '0' : null);
  }
  // D121 : qui entre sans garant rejoint la famille de ceux qui n'ont pas de garant.
  function naitreLibre(inst) {
    if (!actif.regles() || prouvee(inst)) return;
    faire('INSERT INTO lignees (installation, lignee, premieres) VALUES (?, ?, ?) ON CONFLICT(installation) DO NOTHING', inst, LIBRE, '0');
  }
  // D121 : cette installation reçoit un garant : elle quitte les entrées libres pour la famille qu'elle aurait eue en entrant par lui (le
  // gardien : la sienne). Les pièces qu'elle tient gardent leur marque, sous le nouveau nom ; ce passage n'est jamais refusé, comme une
  // succession : une famille au-dessus de son plafond ne reçoit plus rien avant d'avoir dépensé. Ses premières pièces déjà prises le restent.
  function garantir(inst, parrain, accueil = false) {
    if (!actif.regles() || prouvee(inst)) return;
    const avant = ligneeDe(inst), l = !parrain ? inst : accueil ? `${ACCUEIL}${parrain}:${Math.floor(heure() / COHORTE_MS)}` : ligneeDe(parrain);
    if (l === avant) return;
    const pris = premieresDe(inst), comptes = [...comptesDe(inst)].sort().map((t) => ({ t, m: marque(t), a: arrivees(t) }));
    faire('DELETE FROM lignees WHERE installation = ?', inst);
    if (l !== inst) faire('INSERT INTO lignees (installation, lignee, premieres) VALUES (?, ?, ?)', inst, l, accueil ? pris ?? '0' : null);
    for (const x of comptes) {
      // Un compte que les deux familles tenaient déjà : la plus forte des deux marques.
      if (x.m.has(l) && x.m.has(avant)) x.m.set(l, maxi(x.m.get(l), x.m.get(avant)));
      refaire(x.t, x.m, x.a, new Map([[l, avant]]));
    }
  }
  // Un pays plus ancien passe aux règles 13 : les familles se refont depuis les parrainages. La première citoyenneté de chaque installation
  // (dans l'ordre le, id) dit son parrain ; sa famille est la racine de la chaîne des parrains, retrouvée en la remontant (avec une mémoire),
  // sans dépendre de l'ordre de traitement : un filleul repris à la même milliseconde que son parrain ne sortait plus de la famille (troisième
  // audit de D90). Un permis arrête la chaîne. Une boucle (des heures égales) a pour racine sa plus petite clé.
  // Limites : les pièces déjà tenues n'ont pas de marque (rien ne dit comment elles ont été reçues) ; ceux que l'Accueil a parrainés
  // rejoignent la famille du membre de l'Accueil (ou celle de son parrain), car les mandats échus sont effacés : c'est plus serré, jamais plus
  // large, et cela ne touche que des réseaux d'essai (le vrai Pays naît en règles 13).
  function reprendreTous() {
    const parent = new Map();
    for (const c of tous('SELECT c.installation AS i, p.installation AS parrain FROM citoyens c LEFT JOIN citoyens p ON p.id = c.parrain ORDER BY c.le, c.id')) {
      if (!parent.has(c.i)) parent.set(c.i, c.parrain && !prouvee(c.i) ? c.parrain : null);
    }
    const racines = new Map();
    function racine(i) {
      const chemin = [], vus = new Set();
      let x = i, r;
      for (;;) {
        if (racines.has(x)) { r = racines.get(x); break; }
        if (vus.has(x)) { r = chemin.slice(chemin.indexOf(x)).reduce((a, b) => (b < a ? b : a)); break; }
        chemin.push(x); vus.add(x);
        if (!parent.get(x)) { r = x; break; }
        x = parent.get(x);
      }
      for (const y of chemin) racines.set(y, r);
      return r;
    }
    for (const i of parent.keys()) { const l = racine(i); if (l !== i) faire('INSERT INTO lignees (installation, lignee) VALUES (?, ?) ON CONFLICT(installation) DO NOTHING', i, l); }
  }
  // Un premier permis : cette personne est prouvée, elle a sa propre famille, hors du compte commun. « inscrire » écrit le permis.
  function prouver(inst, inscrire) {
    if (!actif.regles() || prouvee(inst)) return inscrire();
    const avant = ligneeDe(inst), miens = new Set(comptesDe(inst));
    const l = [...new Set([...miens, ...tous('SELECT titulaire AS t FROM recus WHERE lignee = ? ORDER BY titulaire', inst).map((x) => x.t)])].sort().map((t) => ({ t, m: marque(t), a: arrivees(t) }));
    for (const x of l) poser(x.t, new Map());
    faire('DELETE FROM lignees WHERE installation = ?', inst); inscrire();
    for (const x of l) refaire(x.t, x.m, x.a, miens.has(x.t) && avant !== inst ? new Map([[inst, avant]]) : undefined);
    return undefined;
  }
  // Le compte commun publié : celui que compare le contrôle (le plus petit des deux), et la ligne « * » brute.
  function ensemble(p = plafonds()) { return { tenu: mini(brut(), plafonne(p)), brut: somme(TOUTES) }; }
  // Un siège de l'Accueil et celui qu'il a fait entrer ne sont pas une famille (pour la terre aussi, src/terre.js).
  const parAccueil = (inst, parrain) => ligneeDe(inst).startsWith(`${ACCUEIL}${parrain}:`);
  return { parAccueil, prouvee, noter, liberation: (s, vers, g) => noter(s.payeur, vers, g, !SANS_TRAVAIL.test(s.objet)), controler, controlerReprise, changerGerants, suivre, naitre, naitreLibre, garantir, reprendreTous, prouver, ligneeDe,
    garderMarque, rendreMarque, ensemble, familleDe: somme };
}
