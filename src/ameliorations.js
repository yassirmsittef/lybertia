// Les améliorations financées du Pays (SPECIFICATION-V2.md, § R6 ; règles 8). Réseau d'essai : la pièce n'a aucune valeur.
//   · Une amélioration (du code du Pays, de ses serveurs, de ses outils) se découpe en JALONS, chacun avec son prix et
//     l'empreinte du code qui le livre.
//   · Financée par le Trésor : une proposition « amelioration », votée comme une dépense (citoyens de 90 jours, puis, en règles 13, depuis la moitié de l'âge du pays, 360 jours au plus ; quorum
//     renforcé, deux tiers, puis la garde). À son application, tout le budget sort du Trésor par sa seule porte
//     (sortirDuTresor, nature « jalon », plafond d'époque compris) et reste sous séquestre (budget:amelioration:N). Si le
//     Trésor ne suffit pas, la proposition devient « inapplicable ».
//   · Financée par des citoyens : ouvrirAmelioration (le porteur met une première part sous séquestre), puis
//     financerAmelioration (chacun ajoute la sienne, jusqu'au budget). Chaque part a son séquestre
//     (budget:amelioration:N:K), et revient à son payeur si l'amélioration est abandonnée.
//   · Un jalon n'est payé que sur un critère OBJECTIF : la majorité du Conseil technique élu relit et dit « pour » (les
//     tests passent), ET l'empreinte de code du jalon a été activée par un acte « regles » (table « versions »). Jamais
//     par deux installations quelconques. L'exécutant ne relit pas son propre jalon.
//   · Une amélioration sans aucun jalon validé depuis 180 jours est abandonnée au ménage : les séquestres reviennent à
//     leurs payeurs (le Trésor compris).
//   · Les primes de veille (§ R4, R6) : symboliques (1 pièce ; en règles 13, une par témoin et par jour au plus), payées par le Trésor (nature « prime ») seulement contre un
//     défi RÉUSSI par un témoin ; un défi échoué ne rapporte rien.
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare.
import { GRAINS_PAR_PIECE, LIMITES_LECTURE, REGLES_AMELIORATIONS, REGLES_AUDIT5, TEXTE_ESSAI } from './socle.js';

const JOUR = 86_400_000;
const PIECE = GRAINS_PAR_PIECE;
export const LIMITES_AMELIORATIONS = Object.freeze({  ouvertesMax: 5,jalonsMax: 10, titre: 120, budgetMaxPieces: 1_000_000, abandonJours: 180, primeDefi: PIECE, installationsMin: 3 });
export const TEXTES_AMELIORATIONS = Object.freeze({
  critere: 'Un jalon est payé quand la majorité du Conseil technique dit que ses tests passent ET que son code a été activé par un vote des règles (acte « regles »). Jamais sur la parole de deux installations.',
  primes: 'Les primes de veille sont symboliques (1 pièce par témoin et par jour au plus) et ne paient que des défis réussis. Elles ne font vivre personne.',
  failles: 'Une faille se signale hors du journal, aux mainteneurs, et n’est publiée qu’après sa correction (embargo de 90 jours au plus).',
});
const EMPREINTE_CODE = /^[A-Za-z0-9_-]{16,128}$/;

// pays : { citoyen, moi, titulaireAMoi, titulaireExiste, installationsDe, archiver, monnaie, nomTitulaire, membresDe(nom), enPages }.
export function etendreAmeliorations({ db, un, tous, faire, erreur, horloge, regles, numeroActe, pays }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ameliorations (id INTEGER PRIMARY KEY, proposition INTEGER, titre TEXT NOT NULL, porteur TEXT NOT NULL, executant TEXT NOT NULL, budget INTEGER NOT NULL,
      etat TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS jalons (amelioration INTEGER NOT NULL, rang INTEGER NOT NULL, titre TEXT NOT NULL, grains INTEGER NOT NULL, empreinte_code TEXT NOT NULL, etat TEXT NOT NULL,
      le INTEGER, PRIMARY KEY (amelioration, rang));
    CREATE TABLE IF NOT EXISTS relectures (amelioration INTEGER NOT NULL, rang INTEGER NOT NULL, citoyen TEXT NOT NULL, avis TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (amelioration, rang, citoyen));
    CREATE TABLE IF NOT EXISTS versions (version INTEGER PRIMARY KEY, empreinte_code TEXT NOT NULL, proposition INTEGER, acte INTEGER NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS contributions (id INTEGER PRIMARY KEY, amelioration INTEGER NOT NULL, payeur TEXT NOT NULL, grains INTEGER NOT NULL, reste INTEGER NOT NULL, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS primes_defis (hauteur INTEGER NOT NULL, validateur TEXT NOT NULL, citoyen TEXT NOT NULL, grains INTEGER NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (hauteur, validateur));
    -- Un index local (hors de l'état) : la dernière prime d'un témoin, sans relire toute la table.
    CREATE INDEX IF NOT EXISTS primes_defis_de ON primes_defis (validateur, le);
  `);
  const actif = () => regles() >= REGLES_AMELIORATIONS;
  // Cinquième audit (D44) : les resserrements valent à partir des règles 13 ; un journal plus ancien se rejoue tel quel.
  const audit5 = () => regles() >= REGLES_AUDIT5;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const monnaie = () => pays.monnaie();
  const txt = (g) => { const n = Number(g) || 0, e = Math.floor(n / PIECE), f = String(n % PIECE).padStart(6, '0').replace(/0+$/, ''); return `${e}${f ? `,${f}` : ''}`; };
  const amelioration = (id) => { const a = un('SELECT * FROM ameliorations WHERE id = ?', Number(id)); if (!a) throw erreur('Amélioration introuvable.', 404); return a; };
  const objetTresor = (id) => `budget:amelioration:${id}`;
  const objetPart = (id, k) => `budget:amelioration:${id}:${k}`;
  // Règles 9 : les montants des améliorations sont rangés en chaînes (TEXT) ; ils restent sous 10¹⁶ grains (10 jalons d'un
  // million de pièces au plus), donc exacts en nombres JavaScript dans ce module. On lit avec Number, on écrit avec ecrire.
  const n9 = () => monnaie().n9?.() ?? false;
  const ecrire = (g) => (n9() ? String(g) : g);
  const somme = (sql, ...p) => Number(un(sql.replace('COALESCE(SUM(grains), 0)', n9() ? 'g_sum(grains)' : 'COALESCE(SUM(grains), 0)'), ...p).n);
  // Un montant du corps d'un acte : en règles 9, une chaîne canonique est acceptée aussi (bornée par l'appelant).
  const lireGrains = (v) => (n9() && typeof v === 'string' && /^(0|[1-9][0-9]{0,15})$/.test(v) ? Number(v) : v);
  const finance = (a) => (a.proposition != null ? Number(a.budget) : somme('SELECT COALESCE(SUM(grains), 0) AS n FROM contributions WHERE amelioration = ?', a.id));
  const paye = (id) => somme("SELECT COALESCE(SUM(grains), 0) AS n FROM jalons WHERE amelioration = ? AND etat = 'valide'", id);

  // Les jalons d'une proposition ou d'une ouverture : [{ titre, grains, empreinteCode }], 1 à 10.
  function lireJalons(l) {
    if (!Array.isArray(l) || l.length < 1 || l.length > LIMITES_AMELIORATIONS.jalonsMax) throw erreur(`jalons : de 1 à ${LIMITES_AMELIORATIONS.jalonsMax}, chacun { titre, grains, empreinteCode }.`);
    return l.map((j, i) => {
      const titre = String(j?.titre ?? '').replace(/\s+/g, ' ').trim();
      if (!titre || titre.length > LIMITES_AMELIORATIONS.titre) throw erreur(`Jalon ${i + 1} : un titre de 1 à ${LIMITES_AMELIORATIONS.titre} caractères.`);
      const g = lireGrains(j?.grains);
      if (!Number.isSafeInteger(g) || g < 1 || g > LIMITES_AMELIORATIONS.budgetMaxPieces * PIECE) throw erreur(`Jalon ${i + 1} : grains, un entier (1 pièce = 1 000 000 grains).`);
      if ((audit5() && typeof j.empreinteCode !== 'string') || !EMPREINTE_CODE.test(String(j.empreinteCode ?? ''))) throw erreur(`Jalon ${i + 1} : empreinteCode, l’empreinte du code qui le livrera (16 à 128 caractères base64url ou hexadécimaux), celle qu’un vote des règles activera.`);
      return { titre, grains: g, empreinteCode: j.empreinteCode };
    });
  }
  function lireExecutant(x) {
    const e = String(x ?? '');
    if (!pays.titulaireExiste(e) || e === 'tresor') throw erreur('executant : le citoyen ou l’entreprise qui fera le travail.', 404);
    return e;
  }
  function donnees(d = {}) {
    if (!actif()) throw erreur('Les améliorations financées viennent avec les règles 8.', 409);
    const titre = String(d.titre ?? '').replace(/\s+/g, ' ').trim();
    if (!titre || titre.length > LIMITES_AMELIORATIONS.titre) throw erreur(`titre : de 1 à ${LIMITES_AMELIORATIONS.titre} caractères.`);
    pays.citable?.(titre, 'titre');   // audit de décembre (W11) : cité aux Archives, sans guillemets ni invisibles
    const jalons = lireJalons(d.jalons), budget = jalons.reduce((s, j) => s + j.grains, 0);
    if (budget > monnaie().resteEpoque()) throw erreur(`Amélioration refusée : son budget (${txt(budget)} pièces) dépasse ce qui peut encore sortir du Trésor cette époque (${txt(monnaie().resteEpoque())} pièces).`, 409);
    const executant = lireExecutant(d.executant);
    if (audit5()) monnaie().controlerPart(budget);
    // Règles 9 : les montants des données du vote en chaînes canoniques.
    return { titre, executant, jalons: jalons.map((j) => ({ ...j, grains: ecrire(j.grains) })), budget: ecrire(budget) };
  }
  function creer({ proposition, titre, porteur, executant, jalons }) {
    // Cinquième audit : l'empreinte d'un jalon est celle d'un code À VENIR, propre à ce jalon. Ni deux fois dans la liste,
    // ni déjà promise par un autre jalon en cours ou payé, ni déjà activée (on ne se fait pas payer un code déjà livré).
    if (audit5()) {
      const vues = new Set();
      for (const [i, j] of jalons.entries()) {
        const e = String(j.empreinteCode);
        if (vues.has(e)) throw erreur(`Jalon ${i + 1} : chaque jalon a sa propre empreinte de code (celle-ci est déjà dans la liste).`, 409);
        vues.add(e);
        // Contre-audit (D82) : seule une amélioration votée, payée par le Trésor, réserve une empreinte. Sinon, une amélioration d'un grain en
        // bloquait une autre. Le même code n'est jamais payé deux fois : c'est vérifié au paiement (decompter).
        if (tous("SELECT DISTINCT a.* FROM jalons j JOIN ameliorations a ON a.id = j.amelioration WHERE j.empreinte_code = ? AND (j.etat = 'valide' OR (j.etat = 'prevu' AND a.etat = 'ouverte'))", e).some((a) => a.proposition != null)) throw erreur(`Jalon ${i + 1} : cette empreinte de code est déjà promise par un autre jalon.`, 409);
        if (un('SELECT 1 AS x FROM versions WHERE empreinte_code = ?', e)) throw erreur(`Jalon ${i + 1} : ce code est déjà activé ; un jalon paie un code à venir.`, 409);
      }
    }
    const budget = jalons.reduce((s, j) => s + Number(j.grains), 0);
    const id = Number(faire("INSERT INTO ameliorations (proposition, titre, porteur, executant, budget, etat, le) VALUES (?, ?, ?, ?, ?, 'ouverte', ?)", proposition, titre, porteur, executant, ecrire(budget), horloge()).lastInsertRowid);
    jalons.forEach((j, i) => faire("INSERT INTO jalons (amelioration, rang, titre, grains, empreinte_code, etat) VALUES (?, ?, ?, ?, ?, 'prevu')", id, i + 1, j.titre, ecrire(Number(j.grains)), j.empreinteCode));
    return id;
  }
  // L'application d'une proposition adoptée et ratifiée : le budget sort du Trésor, sous séquestre.
  function appliquer(p, d) {
    const id = creer({ proposition: p.id, titre: d.titre, porteur: p.par, executant: d.executant, jalons: d.jalons });
    monnaie().sortirDuTresor(d.executant, d.budget, 'jalon', `amélioration ${id}`, { objet: objetTresor(id) });
    pays.archiver('amelioration', `Amélioration n° ${id} « ${d.titre} » financée par le Trésor : ${txt(d.budget)} pièces sous séquestre, payées jalon par jalon (proposition ${p.id}).`, p.id);
  }
  // Un acte « regles » (règles 8 et suivantes) inscrit l'empreinte du code qu'il active.
  function noterVersion(c) {
    faire('INSERT INTO versions (version, empreinte_code, proposition, acte, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT(version) DO NOTHING', c.version, String(c.empreinteCode ?? ''), c.proposition ?? null, numeroActe(), horloge());
  }
  const membresConseil = () => pays.membresDe('Conseil technique');
  // Payer un jalon : sur le budget du Trésor, sinon sur les parts des citoyens, dans l'ordre (la plus ancienne d'abord).
  function payerJalon(a, j) {
    let reste = Number(j.grains);
    const m = monnaie();
    if (a.proposition != null) { m.preleverSequestre(objetTresor(a.id), a.executant, reste, `amélioration ${a.id}, jalon ${j.rang}`); reste = 0; }
    for (const c of tous('SELECT * FROM contributions WHERE amelioration = ? AND reste > 0 ORDER BY id', a.id)) {
      if (!reste) break;
      const g = Math.min(reste, Number(c.reste));
      m.preleverSequestre(objetPart(a.id, c.id), a.executant, g, `amélioration ${a.id}, jalon ${j.rang}`);
      if (n9()) faire('UPDATE contributions SET reste = ? WHERE id = ?', String(Number(c.reste) - g), c.id);
      else faire('UPDATE contributions SET reste = reste - ? WHERE id = ?', g, c.id);
      reste -= g;
    }
    if (reste) throw erreur(`Le jalon ${j.rang} n’est pas encore financé : il manque ${txt(reste)} pièces.`, 409);
    faire("UPDATE jalons SET etat = 'valide', le = ? WHERE amelioration = ? AND rang = ?", horloge(), a.id, j.rang);
    pays.archiver('amelioration', `Jalon ${j.rang} de l’amélioration n° ${a.id} validé par le Conseil technique : ${txt(j.grains)} pièces versées à ${pays.nomTitulaire(a.executant)}.`, a.id);
    if (!un("SELECT 1 AS x FROM jalons WHERE amelioration = ? AND etat != 'valide'", a.id)) {
      faire("UPDATE ameliorations SET etat = 'terminee' WHERE id = ?", a.id);
      rendreParts(a, 'amélioration terminée');
    }
  }
  function rendreParts(a, cause) {
    const m = monnaie();
    if (a.proposition != null && un('SELECT 1 AS x FROM sequestres WHERE objet = ?', objetTresor(a.id))) m.libererSequestre(objetTresor(a.id), 'tresor', `amélioration ${a.id} : ${cause}`);
    for (const c of tous('SELECT * FROM contributions WHERE amelioration = ? AND reste > 0 ORDER BY id', a.id)) {
      m.libererSequestre(objetPart(a.id, c.id), c.payeur, `amélioration ${a.id} : ${cause}`);
      faire('UPDATE contributions SET reste = 0 WHERE id = ?', c.id);
    }
  }
  // Contre-audit (règles 13) : à l'exclusion, ce qui reste des parts de l'exclu lui revient tout de suite, comme ses vœux et ses cautions : il a
  // 90 jours pour « solder », et ses parts ne revenaient qu'après 180. Ce qui a déjà payé un jalon reste payé.
  function exclure(comptes) {
    if (!actif() || !audit5()) return;
    for (const t of comptes) for (const c of tous("SELECT c.* FROM contributions c JOIN ameliorations a ON a.id = c.amelioration WHERE a.etat = 'ouverte' AND c.payeur = ? AND c.reste > 0 ORDER BY c.id", t)) {
      monnaie().libererSequestre(objetPart(c.amelioration, c.id), t, `amélioration ${c.amelioration} : part rendue (installation exclue)`);
      faire('UPDATE contributions SET grains = ?, reste = ? WHERE id = ?', ecrire(Number(c.grains) - Number(c.reste)), ecrire(0), c.id);
    }
    // Contre-monnaie (7) : le porteur et l'exécutant exclus tous les deux, plus personne ne peut ni la mener ni l'abandonner. Les parts des autres
    // payeurs n'attendent plus 180 jours.
    // (Une entreprise est dehors quand aucun gérant ne lui reste, dans quelque ordre que les exclusions soient venues.)
    const dehors = (cid) => comptes.includes(cid) || (/^entreprise:/.test(cid) ? !monnaie().teneurs(cid).length : pays.installationsDe(cid).every((i) => pays.exclue(i)));
    for (const a of tous("SELECT * FROM ameliorations WHERE etat = 'ouverte' AND proposition IS NULL ORDER BY id")) {
      if (!dehors(a.porteur) || !dehors(a.executant)) continue;
      faire("UPDATE ameliorations SET etat = 'abandonnee' WHERE id = ?", a.id);
      rendreParts(a, 'son porteur et son exécutant sont exclus');
      pays.archiver('amelioration', `L’amélioration n° ${a.id} est abandonnée (son porteur et son exécutant sont exclus) : les parts non dépensées reviennent à leurs payeurs.`, a.id);
    }
  }
  // Le décompte d'un jalon : null (rien à faire), 'valide' ou 'refuse', ou la raison d'attendre.
  function decompter(a, j) {
    const membres = membresConseil();
    if (!membres.length) return { attente: 'Le Conseil technique n’a aucun membre : élisez-le d’abord.' };
    const avis = tous('SELECT citoyen, avis FROM relectures WHERE amelioration = ? AND rang = ? ORDER BY citoyen', a.id, j.rang).filter((r) => membres.includes(r.citoyen));
    if (audit5()) {
      // Cinquième audit : « jamais sur la parole de deux installations ». La majorité se compte en INSTALLATIONS du Conseil
      // technique (une installation dont les membres disent l'un « pour », l'autre « contre », s'abstient), trois au moins
      // disent « pour », et l'installation de l'exécutant ne compte pas pour son propre jalon.
      const instDe = (cid) => pays.installationsDe(cid)[0] ?? cid;
      const exec = new Set(pays.installationsDe(a.executant));
      const insts = [...new Set(membres.map(instDe))].filter((i) => !exec.has(i));
      const parInst = new Map();
      for (const r of avis) { const i = instDe(r.citoyen); if (exec.has(i)) continue; if (!parInst.has(i)) parInst.set(i, new Set()); parInst.get(i).add(r.avis); }
      const avisI = [...parInst.values()];
      const pour = avisI.filter((x) => x.has('pour') && !x.has('contre')).length, contre = avisI.filter((x) => x.has('contre') && !x.has('pour')).length;
      if (2 * contre > insts.length) return { etat: 'refuse' };
      if (pour < LIMITES_AMELIORATIONS.installationsMin || 2 * pour <= insts.length) return { attente: `${pour} installation${pour > 1 ? 's' : ''} « pour » sur ${insts.length} au Conseil technique (hors celle de l’exécutant) : il faut la majorité des installations, et au moins ${LIMITES_AMELIORATIONS.installationsMin}.` };
      if ([...exec].some((i) => pays.exclue(i) || pays.suspension(i))) return { attente: 'L’exécutant est exclu ou suspendu : rien ne lui est versé.' };
      if (un("SELECT 1 AS x FROM jalons WHERE empreinte_code = ? AND etat = 'valide' AND NOT (amelioration = ? AND rang = ?)", j.empreinte_code, a.id, j.rang)) return { etat: 'refuse' };   // un même code ne se paie qu'une fois
      // Le code doit avoir été activé APRÈS l'ouverture de l'amélioration : une activation d'avant ne paie rien.
      if (!un('SELECT 1 AS x FROM versions WHERE empreinte_code = ? AND le > ?', j.empreinte_code, a.le)) return { attente: 'Le code de ce jalon n’a pas encore été activé par un vote des règles (acte « regles ») depuis l’ouverture de l’amélioration : il sera payé dès qu’il le sera.' };
    } else {
      const pour = avis.filter((r) => r.avis === 'pour').length, contre = avis.filter((r) => r.avis === 'contre').length;
      if (2 * contre > membres.length) return { etat: 'refuse' };
      if (2 * pour <= membres.length) return { attente: `${pour} « pour » sur ${membres.length} membres du Conseil technique : il faut la majorité.` };
      if (!un('SELECT 1 AS x FROM versions WHERE empreinte_code = ?', j.empreinte_code)) return { attente: 'Le code de ce jalon n’est pas encore activé par un vote des règles (acte « regles ») : il sera payé dès qu’il le sera.' };
    }
    if (finance(a) - paye(a.id) < Number(j.grains)) return { attente: `Le jalon n’est pas encore entièrement financé (${txt(finance(a) - paye(a.id))} pièces disponibles sur ${txt(j.grains)}).` };
    return { etat: 'valide' };
  }
  function trancher(a, j) {
    const r = decompter(a, j);
    if (r.etat === 'valide') payerJalon(a, j);
    else if (r.etat === 'refuse') { faire("UPDATE jalons SET etat = 'refuse', le = ? WHERE amelioration = ? AND rang = ?", horloge(), a.id, j.rang); pays.archiver('amelioration', `Jalon ${j.rang} de l’amélioration n° ${a.id} refusé par le Conseil technique.`, a.id); }
    return r;
  }

  const A = {
    // Huitième audit : les ouvertes d'abord, puis les autres, les plus récentes en premier, par pages (« suite »).
    ameliorations(inst, { apres = 0, limite = null } = {}) {
      exiger();
      const { lignes, suite } = pays.enPages({ apres, limite }, LIMITES_LECTURE.page, ["SELECT * FROM ameliorations WHERE etat = 'ouverte' ORDER BY id DESC"], ["SELECT * FROM ameliorations WHERE etat != 'ouverte' ORDER BY id DESC"]);
      return {
        suite,
        ameliorations: lignes.map((a) => ({
          id: a.id, titre: a.titre, porteur: a.porteur, executant: a.executant, nomExecutant: pays.nomTitulaire(a.executant), budget: a.budget, finance: ecrire(finance(a)), paye: ecrire(paye(a.id)),
          etat: a.etat, parLeTresor: a.proposition != null, proposition: a.proposition, le: a.le,
          jalons: tous('SELECT * FROM jalons WHERE amelioration = ? ORDER BY rang', a.id).map((j) => ({ rang: j.rang, titre: j.titre, grains: j.grains, empreinteCode: j.empreinte_code, etat: j.etat,
            codeActive: Boolean(audit5() ? un('SELECT 1 AS x FROM versions WHERE empreinte_code = ? AND le > ?', j.empreinte_code, a.le) : un('SELECT 1 AS x FROM versions WHERE empreinte_code = ?', j.empreinte_code)),
            relectures: tous('SELECT citoyen, avis FROM relectures WHERE amelioration = ? AND rang = ? ORDER BY citoyen', a.id, j.rang) })),
        })),
        versions: tous('SELECT version, empreinte_code AS empreinteCode, proposition, acte, le FROM versions ORDER BY version'),
        primes: tous('SELECT * FROM primes_defis ORDER BY hauteur DESC, validateur LIMIT 100'),
        critere: TEXTES_AMELIORATIONS.critere, primesTexte: TEXTES_AMELIORATIONS.primes, failles: TEXTES_AMELIORATIONS.failles, avertissement: monnaie().avert(),
      };
    },
    ouvrirAmelioration(inst, { citoyen: cid, titre, executant, jalons, financeur, grains }) {
      exiger();
      if (!monnaie().pieceNee()) throw erreur('La pièce n’est pas encore née.', 409);
      const c = pays.moi(inst, cid), f = pays.titulaireAMoi(inst, financeur);
      const t = String(titre ?? '').replace(/\s+/g, ' ').trim();
      if (!t || t.length > LIMITES_AMELIORATIONS.titre) throw erreur(`titre : de 1 à ${LIMITES_AMELIORATIONS.titre} caractères.`);
      pays.citable?.(t, 'titre');   // audit de décembre (W11)
      const l = lireJalons(jalons), budget = l.reduce((s, j) => s + j.grains, 0);
      grains = lireGrains(grains);
      if (!Number.isSafeInteger(grains) || grains < 1 || grains > budget) throw erreur(`grains : votre première part, de 1 grain au budget entier (${txt(budget)} pièces).`);
      if (audit5()) {
        if (un("SELECT COUNT(*) AS n FROM ameliorations a JOIN citoyens c ON c.id = a.porteur WHERE a.etat = 'ouverte' AND a.proposition IS NULL AND c.installation = ?", inst).n >= LIMITES_AMELIORATIONS.ouvertesMax) throw erreur(`${LIMITES_AMELIORATIONS.ouvertesMax} améliorations ouvertes au plus par installation.`, 429);
        monnaie().controlerDepense(inst, f, grains);
      }
      const id = creer({ proposition: null, titre: t, porteur: c.id, executant: lireExecutant(executant), jalons: l });
      const k = Number(faire('INSERT INTO contributions (amelioration, payeur, grains, reste, le) VALUES (?, ?, ?, ?, ?)', id, f, ecrire(grains), ecrire(grains), horloge()).lastInsertRowid);
      monnaie().ouvrirSequestre(objetPart(id, k), f, grains, `amélioration ${id} : part de ${pays.nomTitulaire(f)}`);
      pays.archiver('amelioration', `${(pays.nomCite ? pays.nomCite(c) : c.nom)} ouvre l’amélioration n° ${id} « ${t} », financée par des citoyens (${txt(grains)} pièces sur ${txt(budget)}).`, id);
      return { amelioration: id, budget: ecrire(budget), finance: ecrire(grains), critere: TEXTES_AMELIORATIONS.critere, avertissement: n9() ? monnaie().avert() : TEXTE_ESSAI };
    },
    financerAmelioration(inst, { amelioration: aid, de, grains: grainsLus }) {
      exiger();
      const a = amelioration(aid), f = pays.titulaireAMoi(inst, de), grains = lireGrains(grainsLus);
      if (a.etat !== 'ouverte' || a.proposition != null) throw erreur('On ne finance qu’une amélioration ouverte, portée par des citoyens (celles du Trésor sont déjà financées).', 409);
      const manque = Number(a.budget) - finance(a);
      if (!Number.isSafeInteger(grains) || grains < 1 || grains > manque) throw erreur(`grains : de 1 grain à ce qui manque encore (${txt(manque)} pièces).`, manque ? 400 : 409);
      if (audit5()) monnaie().controlerDepense(inst, f, grains);
      const k = Number(faire('INSERT INTO contributions (amelioration, payeur, grains, reste, le) VALUES (?, ?, ?, ?, ?)', a.id, f, ecrire(grains), ecrire(grains), horloge()).lastInsertRowid);
      monnaie().ouvrirSequestre(objetPart(a.id, k), f, grains, `amélioration ${a.id} : part de ${pays.nomTitulaire(f)}`);
      return { amelioration: a.id, part: k, finance: ecrire(finance(a)), budget: a.budget };
    },
    relireJalon(inst, { citoyen: cid, amelioration: aid, rang, avis }) {
      exiger();
      const c = pays.moi(inst, cid), a = amelioration(aid);
      if (!membresConseil().includes(c.id)) throw erreur('Réservé aux membres du Conseil technique élu.', 403);
      if (pays.installationsDe(a.executant).includes(inst)) throw erreur('L’exécutant ne relit pas son propre travail.', 403);
      if (!['pour', 'contre'].includes(avis)) throw erreur('avis : « pour » (les tests passent) ou « contre ».');
      const j = un('SELECT * FROM jalons WHERE amelioration = ? AND rang = ?', a.id, Number(rang));
      if (!j || j.etat !== 'prevu' || a.etat !== 'ouverte') throw erreur('Ce jalon n’attend pas de relecture.', 409);
      faire('INSERT INTO relectures (amelioration, rang, citoyen, avis, le) VALUES (?, ?, ?, ?, ?) ON CONFLICT(amelioration, rang, citoyen) DO UPDATE SET avis = excluded.avis, le = excluded.le', a.id, j.rang, c.id, avis, horloge());
      const r = trancher(a, j);
      return { amelioration: a.id, rang: j.rang, avis, etat: r.etat === 'valide' ? 'valide' : r.etat === 'refuse' ? 'refuse' : 'prevu', ...(r.attente ? { attente: r.attente } : {}) };
    },
    abandonnerAmelioration(inst, { citoyen: cid, amelioration: aid }) {
      exiger();
      const c = pays.moi(inst, cid), a = amelioration(aid);
      if (a.etat !== 'ouverte') throw erreur('Cette amélioration n’est plus ouverte.', 409);
      // Huitième audit (règles 13) : on nomme un exécutant sans son accord ; lui aussi peut donc se retirer. Avant, une amélioration d'un grain
      // empêchait 180 jours, autant de fois qu'on voulait, le dernier gérant d'une entreprise de la quitter.
      if (audit5() && a.proposition == null && a.porteur !== c.id && (a.executant === c.id || pays.aMoi(inst, a.executant))) {
        faire("UPDATE ameliorations SET etat = 'abandonnee' WHERE id = ?", a.id);
        rendreParts(a, 'son exécutant se retire');
        pays.archiver('amelioration', `L’exécutant de l’amélioration n° ${a.id} se retire : elle est abandonnée, et les parts non dépensées reviennent à leurs payeurs.`, a.id);
        return { amelioration: a.id, etat: 'abandonnee' };
      }
      if (a.proposition != null || a.porteur !== c.id) throw erreur('Seul le porteur abandonne une amélioration portée par des citoyens ; celles du Trésor s’abandonnent d’elles-mêmes après 180 jours sans jalon validé.', 403);
      faire("UPDATE ameliorations SET etat = 'abandonnee' WHERE id = ?", a.id);
      rendreParts(a, 'abandonnée par son porteur');
      pays.archiver('amelioration', `L’amélioration n° ${a.id} est abandonnée : les parts non dépensées reviennent à leurs payeurs.`, a.id);
      return { amelioration: a.id, etat: 'abandonnee' };
    },
  };

  // L'entretien : les jalons qui attendaient leur code (ou leur financement) sont tranchés ; les améliorations sans jalon
  // validé depuis 180 jours sont abandonnées ; les défis réussis reçoivent leur prime.
  function entretien(element) {
    if (!actif() || !monnaie().pieceNee()) return;
    for (const j of tous("SELECT j.* FROM jalons j JOIN ameliorations a ON a.id = j.amelioration WHERE a.etat = 'ouverte' AND j.etat = 'prevu' ORDER BY j.amelioration, j.rang")) {
      element(`« jalon ${j.amelioration}.${j.rang} »`, () => Boolean(trancher(amelioration(j.amelioration), j).etat));
    }
    const limite = horloge() - LIMITES_AMELIORATIONS.abandonJours * JOUR;
    for (const a of tous("SELECT * FROM ameliorations WHERE etat = 'ouverte' ORDER BY id")) {
      const dernier = un("SELECT MAX(le) AS t FROM jalons WHERE amelioration = ? AND etat = 'valide'", a.id).t ?? a.le;
      if (dernier > limite) continue;
      element(`« amélioration ${a.id} »`, () => {
        faire("UPDATE ameliorations SET etat = 'abandonnee' WHERE id = ?", a.id);
        rendreParts(a, '180 jours sans jalon validé');
        pays.archiver('amelioration', `L’amélioration n° ${a.id} est abandonnée (180 jours sans jalon validé) : ce qui reste revient à ses payeurs.`, a.id);
      });
    }
    // Les primes de veille : un défi réussi, une prime, une seule fois.
    for (const d of tous("SELECT d.hauteur, d.validateur, v.installation FROM defis d JOIN validateurs v ON v.id = d.validateur WHERE d.etat = 'reussi' AND NOT EXISTS (SELECT 1 FROM primes_defis p WHERE p.hauteur = d.hauteur AND p.validateur = d.validateur) ORDER BY d.hauteur, d.validateur")) {
      element(`« prime du défi ${d.hauteur} »`, () => {
        const cid = un("SELECT citoyen FROM candidatures WHERE installation = ? AND etat = 'elue' ORDER BY id DESC LIMIT 1", d.installation)?.citoyen
          ?? un('SELECT id FROM citoyens WHERE installation = ? ORDER BY le, id LIMIT 1', d.installation)?.id;
        if (!cid) return;
        let g = LIMITES_AMELIORATIONS.primeDefi;
        // Huitième audit (règles 13) : une prime par témoin et par jour (UTC) au plus, et rien aux Archives pour une prime refusée : elle est notée
        // à 0 ici même. Un défi suit chaque point certifié, 24 à 144 par jour : les primes prenaient en neuf heures toute la part du témoin et
        // de sa famille au Trésor, et noyaient les Archives.
        const dejaPayee = audit5() && un("SELECT 1 AS x FROM primes_defis WHERE validateur = ? AND le >= ? AND CAST(grains AS TEXT) != '0'", d.validateur, Math.floor(horloge() / JOUR) * JOUR);
        // Une prime qui ne peut pas sortir (plafond de l'époque, bénéficiaire trop récent) est notée à 0, une seule fois.
        if (dejaPayee) g = 0;
        else try { monnaie().sortirDuTresor(cid, g, 'prime', `défi réussi à la hauteur ${d.hauteur}`); } catch (e) { if (!e.statut) throw e; g = 0; if (!audit5()) pays.archiver('amelioration', `La prime du défi réussi à la hauteur ${d.hauteur} n’a pas pu être payée : ${e.message}`, null); }
        faire('INSERT INTO primes_defis (hauteur, validateur, citoyen, grains, le) VALUES (?, ?, ?, ?, ?)', d.hauteur, d.validateur, cid, ecrire(g), horloge());
      });
    }
  }

  return { actions: A, actif, donnees, appliquer, noterVersion, entretien, exclure, lire: () => (actif() ? A.ameliorations() : null) };
}
