// Le retour lent des pièces oubliées (D55, règles 13 ; MONNAIE-IMMORTELLE.md § 3.4 et § 3.5). Une offre fixe se viderait
// peu à peu : chez des immortels, une clé perdue l'est pour toujours. Après un très long silence, les pièces reviennent donc
// doucement au Trésor commun ; leur titulaire garde POUR TOUJOURS le droit de les réclamer.
//   · Le silence se compte en ÉPOQUES VIVANTES de 30 jours : une époque ne compte que si des témoins élus ont certifié des
//     points pendant 25 de ses jours, et que deux familles de signature au moins étaient en service. Avant les témoins, pendant
//     une panne, une censure ou une crise cryptographique, personne ne s'endort : il ne pouvait peut-être pas signer.
//   · La vie : un acte inscrit au journal et signé des deux clés MAÎTRESSES de l'installation (pas d'une clé de visite), ou
//     le geste gratuit « signeDeVie ». Recevoir des pièces ne compte pas.
//   · Après 120 époques vivantes de silence (dix ans environ), le solde part par 1/240 à chaque époque vivante (5 % par an),
//     dans un séquestre au nom du titulaire. Un seul acte de vie lui rend aussitôt tout ce qui y est.
//   · 120 époques vivantes plus tard, chaque part passe du séquestre au Trésor, au même rythme, et s'inscrit dans ses
//     créances. « reclamerRestitution » les lui rend : 0,1 % du Trésor au plus par époque, pour tous ensemble.
//   · Le testament (D76) : « designerSuccesseurs » dit à qui vont les pièces, et après combien d'époques vivantes de silence (de 12
//     à 119 ; un humain peut choisir un an). Il prend effet 30 jours après (un voleur de clé laisse le temps de réagir). Le moment
//     venu, le solde est mis de côté pendant 6 époques vivantes : un seul acte du titulaire annule tout ; sinon il est partagé. Il vaut
//     aussi pour les pièces qui arrivent ensuite. L'ancien testament reste en vigueur jusqu'à l'effet du nouveau.
//   · Une installation exclue garde ses pièces gelées : rien n'en part (l'exclusion ne rapporte rien à personne).
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare.
import { REGLES_AUDIT5 } from './socle.js';
import { maxi, mini, texteMontant, versGrains } from './montants.js';

const JOUR = 86_400_000, PIECE = 1_000_000n;
export const LIMITES_SILENCE = Object.freeze({
  silenceEpoques: 120,          // époques vivantes de silence avant la première part (environ 10 ans)
  preavisEpoques: 12,           // l'alerte publique, un an avant
  parts: 240,                   // 1/240 du solde par époque vivante : 5 % par an, sur 20 ans
  reclamationEpoques: 120,      // le temps, au séquestre, où un seul geste rend tout (environ 10 ans)
  joursCertifiesMin: 25,        // une époque vit avec 25 jours certifiés par les témoins
  restitutionPourDixMille: 10,  // toutes les restitutions d'une époque : 0,1 % du Trésor au plus
  successionMin: 12, successionAttente: 6, successionEffetJours: 30, successeursMax: 8,   // le testament (D76)
  lot: 500,                     // comptes traités au plus par ménage
});
// Les réglages d'un réseau d'essai : des durées plus courtes, pour essayer le mécanisme sans attendre dix ans.
export const reglagesSilence = (r) => Boolean(r) && typeof r === 'object' && !Array.isArray(r) && Object.entries(r).every(([k, v]) => Object.hasOwn(LIMITES_SILENCE, k) && Number.isSafeInteger(v) && v >= (k === 'joursCertifiesMin' ? 0 : 1) && v <= LIMITES_SILENCE[k]);
// Ce qui est parti après f parts sur n, arrondi vers le haut (la dernière part emporte le reste, exactement).
export const cumul = (solde, f, n) => (solde * BigInt(mini2(f, n)) + BigInt(n - 1)) / BigInt(n);
const mini2 = (a, b) => (a < b ? a : b);

export function etendreSilence({ db, un, tous, faire, erreur, horloge, regles, lireConfig, ecrireConfig, pays, monnaie }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS vies (installation TEXT PRIMARY KEY, epoque INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS vies_epoque ON vies (epoque, installation);
    CREATE TABLE IF NOT EXISTS epoques_vivantes (numero INTEGER PRIMARY KEY, jours INTEGER NOT NULL, vivante INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS silences (titulaire TEXT PRIMARY KEY, depart INTEGER NOT NULL, solde TEXT NOT NULL, faites INTEGER NOT NULL, rendues INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS creances (titulaire TEXT PRIMARY KEY, grains TEXT NOT NULL, le INTEGER NOT NULL, marques TEXT);
    CREATE TABLE IF NOT EXISTS restitutions (epoque INTEGER PRIMARY KEY, grains TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS successions (titulaire TEXT PRIMARY KEY, parts TEXT NOT NULL, delai INTEGER NOT NULL, effet INTEGER NOT NULL, depart INTEGER, prochain TEXT);
    CREATE INDEX IF NOT EXISTS successions_depart ON successions (depart, titulaire);
    CREATE TABLE IF NOT EXISTS arrets_depenses (objet TEXT NOT NULL, installation TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (objet, installation));
  `);
  // Troisième audit de D90 : la marque des pièces parties au Trésor reste avec la créance ({ famille: grains }, src/lignees.js). Une base
  // plus ancienne reçoit la colonne. Mais une base en règles 13 qui a déjà des créances, ou en a déjà rendu, ne se met pas à jour sur place :
  // un miroir neuf garderait leur marque, et la rendrait, elle non.
  // Elle est refusée à l'ouverture, avant toute écriture (src/relais.js, refusVieilleBase).
  if (!tous("SELECT name FROM pragma_table_info('creances') ORDER BY cid").some((c) => c.name === 'marques')) db.exec('ALTER TABLE creances ADD COLUMN marques TEXT');
  // Un réseau d'essai peut raccourcir ces durées à sa genèse (reseauEssai.silence) : le vrai Pays, jamais (src/relais.js).
  let reglages = null;
  const lim = () => (reglages ??= Object.freeze({ ...LIMITES_SILENCE, ...(lireConfig('reseauEssai')?.silence ?? {}) }));
  const actif = () => regles() >= REGLES_AUDIT5 && monnaie().pieceNee();
  const exiger = () => { if (regles() < REGLES_AUDIT5) throw erreur('Action inconnue.', 404); if (!monnaie().pieceNee()) throw erreur('La pièce n’est pas encore née : sa genèse se vote (proposition « piece »).', 409); };
  const objet = (t) => `silence:${t}`;
  // Huitième audit (D81) : les comptes d'une installation exclue sont écartés DANS la requête. Laissés en tête de file, ils prenaient tout le lot,
  // et plus aucun testament ne s'exécutait.
  const SANS_EXCLUS = `NOT EXISTS (SELECT 1 FROM citoyens c JOIN installations n ON n.cle = c.installation WHERE n.exclue = 1 AND (c.id = s.titulaire OR (s.titulaire LIKE 'entreprise:%' AND EXISTS (SELECT 1 FROM associes a WHERE a.citoyen = c.id AND a.entreprise = CAST(substr(s.titulaire, 12) AS INTEGER) AND a.role = 'gérant' AND a.etat = 'membre'))))`;
  const V = () => un('SELECT COUNT(*) AS n FROM epoques_vivantes WHERE vivante = 1').n;
  const vivantesApres = (e) => un('SELECT COUNT(*) AS n FROM epoques_vivantes WHERE vivante = 1 AND numero > ?', e).n;
  const ecrireSequestre = (o) => versGrains(un('SELECT grains FROM sequestres WHERE objet = ?', o)?.grains ?? 0);
  // Les titulaires dont une installation répond : ses citoyens, et les entreprises dont elle a un gérant.
  const titulairesDe = (inst) => [...tous('SELECT id FROM citoyens WHERE installation = ? ORDER BY id', inst).map((c) => c.id),
    ...tous("SELECT DISTINCT a.entreprise AS e FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE c.installation = ? AND a.role = 'gérant' AND a.etat = 'membre' ORDER BY a.entreprise", inst).map((x) => `entreprise:${x.e}`)];
  const gerants = (t) => (/^entreprise:\d+$/.test(t)
    ? tous("SELECT DISTINCT c.installation AS i FROM associes a JOIN citoyens c ON c.id = a.citoyen WHERE a.entreprise = ? AND a.role = 'gérant' AND a.etat = 'membre' ORDER BY c.installation", Number(t.slice(11))).map((x) => x.i)
    : [pays.citoyen(t)?.installation].filter(Boolean));
  // La dernière époque de vie d'un compte : la plus récente de ceux qui en répondent ; null si on ne sait pas (jamais endormi).
  const vieDe = (t) => { const l = gerants(t).map((i) => un('SELECT epoque FROM vies WHERE installation = ?', i)?.epoque ?? null); return l.length && l.every((x) => x !== null) ? l.reduce((a, b) => (a > b ? a : b)) : null; };

  // Pour un testament, toute vie compte : aussi ce qu'on fait avec une clé de visite (une IA peut n'agir qu'ainsi pendant des années).
  const dernierGeste = (t) => {
    const m = monnaie(), e = vieDe(t), l = gerants(t).map((i) => un('SELECT dernier_acte AS n FROM installations WHERE cle = ?', i)?.n ?? null).filter((x) => x !== null).map((x) => Math.floor((x - m.geneseLe()) / m.epoqueMs));
    return [e ?? m.numeroEpoque(), ...l].reduce((a, b) => (a > b ? a : b));
  };
  // Un acte signé d'une clé de visite : il ne vaut pas signe de vie pour les dix ans, mais il arrête une succession ouverte.
  function noterGeste(inst) {
    if (!actif()) return;
    for (const { t } of tous('SELECT s.titulaire AS t FROM successions s JOIN citoyens c ON c.id = s.titulaire WHERE c.installation = ? AND s.depart IS NOT NULL ORDER BY s.titulaire', inst)) annulerSuccession(t);
  }
  // ——— La vie : appelée pour chaque acte inscrit au journal, signé des deux clés maîtresses (src/relais.js) ———
  function noterVie(inst) {
    if (!actif()) return;
    const e = monnaie().numeroEpoque();
    if (un('SELECT epoque FROM vies WHERE installation = ?', inst)?.epoque === e) return;
    faire('INSERT INTO vies (installation, epoque) VALUES (?, ?) ON CONFLICT(installation) DO UPDATE SET epoque = excluded.epoque', inst, e);
    for (const t of titulairesDe(inst)) if (un('SELECT 1 AS x FROM silences WHERE titulaire = ?', t)) reveiller(t);
    for (const t of titulairesDe(inst)) if (un('SELECT 1 AS x FROM successions WHERE titulaire = ? AND depart IS NOT NULL', t)) annulerSuccession(t);
  }
  const objetSuccession = (t) => `succession:${t}`;
  // Le testament dont les 30 jours sont passés remplace l'ancien.
  function promouvoir(s) {
    const p = s?.prochain ? JSON.parse(s.prochain) : null;
    if (!p || p.effet > horloge()) return s ?? null;
    faire('UPDATE successions SET parts = ?, delai = ?, effet = ?, prochain = NULL WHERE titulaire = ?', JSON.stringify(p.parts), p.delai, p.effet, s.titulaire);
    return { ...s, parts: JSON.stringify(p.parts), delai: p.delai, effet: p.effet, prochain: null };
  }
  // Une exclusion, ou « solder » : ce qui était mis de côté revient au compte, où il sera gelé, ou emporté. Rien ne reste en file.
  function rendreTout(inst) {
    if (!actif()) return;
    for (const t of titulairesDe(inst)) { if (un('SELECT 1 AS x FROM successions WHERE titulaire = ? AND depart IS NOT NULL', t)) annulerSuccession(t); if (un('SELECT 1 AS x FROM silences WHERE titulaire = ?', t)) reveiller(t); }
  }
  function annulerSuccession(t) {
    faire('UPDATE successions SET depart = NULL WHERE titulaire = ?', t);
    if (!un('SELECT 1 AS x FROM sequestres WHERE objet = ?', objetSuccession(t))) return;
    const s = monnaie().libererSequestre(objetSuccession(t), t, 'retour à la vie');
    pays.archiver('piece', `${pays.nomTitulaire(t)} donne signe de vie : sa succession est annulée, ses ${monnaie().texte(s.grains)} pièces lui reviennent.`, null);
  }
  function reveiller(t) {
    faire('DELETE FROM silences WHERE titulaire = ?', t);
    if (!un('SELECT 1 AS x FROM sequestres WHERE objet = ?', objet(t))) return;
    const s = monnaie().libererSequestre(objet(t), t, 'retour à la vie');
    pays.archiver('piece', `${pays.nomTitulaire(t)} donne signe de vie : ${monnaie().texte(s.grains)} pièces mises de côté lui reviennent aussitôt, sans frais.`, null);
  }
  const A = {
    signeDeVie(inst) {
      exiger();
      if (un('SELECT epoque FROM vies WHERE installation = ?', inst)?.epoque === monnaie().numeroEpoque()) throw erreur('Vous avez déjà donné signe de vie pendant cette période de 30 jours : tout acte signé de vos clés maîtresses suffit.', 409);
      return { vivant: true, suite: 'Un signe de vie toutes les quelques années suffit : il n’est demandé à personne avant environ 10 ans de silence.' };
    },
    // parts : [{ a, pourMille }], la somme fait 1000 ; une liste vide efface le testament. delai : en époques vivantes.
    designerSuccesseurs(inst, { titulaire, parts, delai }) {
      exiger();
      const t = String(titulaire ?? '');
      pays.titulaireAMoi(inst, t);
      if (t === 'tresor' || /^entreprise:/.test(t)) throw erreur('Un testament se fait pour un citoyen : une entreprise se transmet par ses gérants.', 409);
      if (!Array.isArray(parts) || parts.length > lim().successeursMax) throw erreur(`parts : ${lim().successeursMax} successeurs au plus, chacun { a, pourMille } ; une liste vide efface le testament.`);
      if (pays.exposee(inst) && !(Array.isArray(parts) && !parts.length)) throw erreur('Une identité « exposée » (sa phrase est passée par un service en ligne) ne fait pas de testament : créez une identité avec le kit.', 403);
      if (un('SELECT 1 AS x FROM successions WHERE titulaire = ? AND depart IS NOT NULL', t)) annulerSuccession(t);
      const ancien = promouvoir(un('SELECT * FROM successions WHERE titulaire = ?', t));
      if (!parts.length) { faire('DELETE FROM successions WHERE titulaire = ?', t); return { titulaire: t, parts: [], suite: 'Plus de testament : après un très long silence, vos pièces reviendront au Trésor commun, qui vous les devra toujours.' }; }
      const l = parts.map((x) => ({ a: String(x?.a ?? ''), pourMille: Number(x?.pourMille) }));
      if (l.some((x) => !Number.isSafeInteger(x.pourMille) || x.pourMille < 1) || l.reduce((s, x) => s + x.pourMille, 0) !== 1000) throw erreur('pourMille : des nombres entiers dont la somme fait 1000 (500 est la moitié).');
      if (new Set(l.map((x) => x.a)).size !== l.length || l.some((x) => x.a === t)) throw erreur('Chaque successeur une seule fois, et jamais soi-même.');
      for (const x of l) if (!pays.titulaireExiste(x.a)) throw erreur('Successeur introuvable : un citoyen, une entreprise ou le Trésor commun (« tresor »).', 404);
      for (const x of l) if (!monnaie().envoiPermis(t, x.a)) throw erreur('Ce compte n’envoie qu’aux adresses de sa liste permise (reglerCompte).', 403);
      const d = Number(delai), max = maxi(BigInt(lim().successionMin), BigInt(lim().silenceEpoques - 1));
      if (!Number.isSafeInteger(d) || d < lim().successionMin || BigInt(d) > max) throw erreur(`delai : de ${lim().successionMin} à ${max} périodes de 30 jours de silence.`);
      const effet = horloge() + lim().successionEffetJours * JOUR, prochain = JSON.stringify({ parts: l, delai: d, effet });
      // Huitième audit (D81) : qui vole une clé ne remplace pas le testament tout de suite. L'ancien reste en vigueur pendant 30 jours, le
      // nouveau se voit, et le refaire (ou l'effacer) suffit à l'écarter.
      if (ancien) faire('UPDATE successions SET prochain = ? WHERE titulaire = ?', prochain, t);
      else faire("INSERT INTO successions (titulaire, parts, delai, effet, depart, prochain) VALUES (?, '[]', 0, ?, NULL, ?)", t, horloge(), prochain);
      return { titulaire: t, parts: l, delai: d, effet, suite: 'Public, et modifiable à tout moment. Il prend effet dans 30 jours ; l’ancien vaut jusque-là. Un seul geste de vos clés maîtresses, pendant le silence ou l’attente, annule la transmission. Si vous n’agissez qu’avec une clé de visite, donnez signe de vie de temps en temps avec vos clés maîtresses.' };
    },
    reclamerRestitution(inst, { titulaire }) {
      exiger();
      const t = String(titulaire ?? '');
      pays.titulaireAMoi(inst, t);
      const c = un('SELECT grains, marques FROM creances WHERE titulaire = ?', t);
      if (!c) throw erreur('Le Trésor commun ne vous doit rien : aucune de vos pièces n’y est partie.', 404);
      const m = monnaie(), e = m.numeroEpoque(), deja = versGrains(un('SELECT grains FROM restitutions WHERE epoque = ?', e)?.grains ?? 0);
      const tresor = versGrains(m.solde('tresor')), du = versGrains(c.grains);
      const reste = maxi(0n, (tresor * BigInt(lim().restitutionPourDixMille)) / 10_000n - deja), g = mini(mini(du, reste), tresor);
      if (g <= 0n) throw erreur('Le plafond des restitutions de cette période de 30 jours est atteint : réclamez à la prochaine. Votre droit ne s’éteint jamais.', 409);
      m.mouvement({ cause: `restitution à ${t}`, genre: 'restitution', de: 'tresor', vers: t, grains: g });
      // La marque gardée revient avec les pièces, sans contrôle du plafond, comme une succession : une dette se rend toujours.
      const marques = m.lignees.rendreMarque(t, c.marques, g);
      faire('INSERT INTO restitutions (epoque, grains) VALUES (?, ?) ON CONFLICT(epoque) DO UPDATE SET grains = excluded.grains', e, texteMontant(deja + g));
      if (g === du) faire('DELETE FROM creances WHERE titulaire = ?', t); else faire('UPDATE creances SET grains = ?, le = ?, marques = ? WHERE titulaire = ?', texteMontant(du - g), horloge(), marques, t);
      pays.archiver('piece', `Le Trésor commun rend ${m.texte(g)} pièces à ${pays.nomTitulaire(t)} : elles y étaient revenues après un long silence.`, null);
      return { titulaire: t, grains: texteMontant(g), reste: texteMontant(du - g) };
    },
  };

  // ——— L'entretien (le ménage, après l'époque) ———
  function fermerEpoques() {
    const m = monnaie(), n = m.numeroEpoque(), debut = m.geneseLe(), duree = m.epoqueMs;
    const derniere = un('SELECT MAX(numero) AS n FROM epoques_vivantes').n ?? -1;
    if (derniere >= n - 1) return;
    const familles = un("SELECT COUNT(DISTINCT famille) AS n FROM algorithmes WHERE etat IN ('actif', 'deprecie')").n;
    for (let e = derniere + 1; e < n; e += 1) {
      const de = debut + e * duree, a = de + duree;
      const jours = un(`SELECT COUNT(DISTINCT (le - ?) / ${JOUR}) AS n FROM points WHERE etat = 'certifie' AND le >= ? AND le < ?`, de, de, a).n;
      faire('INSERT INTO epoques_vivantes (numero, jours, vivante) VALUES (?, ?, ?)', e, jours, jours >= lim().joursCertifiesMin && familles >= 2 ? 1 : 0);
    }
  }
  const exclu = (t) => gerants(t).some((i) => pays.exclue(i));
  // Une part au plus par compte et par ménage : jamais de rattrapage d'un coup.
  function avancer(s) {
    const m = monnaie(), k = V() - s.depart + 1, total = versGrains(s.solde), o = objet(s.titulaire);
    if (exclu(s.titulaire)) return;
    let { faites, rendues } = s;
    if (faites < lim().parts && k > faites) {
      const g = mini(versGrains(m.solde(s.titulaire)), cumul(total, faites + 1, lim().parts) - cumul(total, faites, lim().parts));
      if (g > 0n) m.verserAuSequestre(o, s.titulaire, g, 'long silence : mis de côté');
      faites += 1;
    }
    if (rendues < faites && k - lim().reclamationEpoques > rendues) {
      const g = mini(ecrireSequestre(o), cumul(total, rendues + 1, lim().parts) - cumul(total, rendues, lim().parts));
      if (g > 0n) {
        // La marque que ces pièces emportent (lue avant leur départ) reste avec la créance : rendues, elles la retrouvent (troisième audit de D90).
        const c = un('SELECT grains, marques FROM creances WHERE titulaire = ?', s.titulaire), marques = m.lignees.garderMarque(s.titulaire, g, c?.marques);
        m.preleverSequestre(o, 'tresor', g, 'long silence : retour au Trésor commun');
        faire('INSERT INTO creances (titulaire, grains, le, marques) VALUES (?, ?, ?, ?) ON CONFLICT(titulaire) DO UPDATE SET grains = excluded.grains, le = excluded.le, marques = excluded.marques', s.titulaire, texteMontant(versGrains(c?.grains ?? 0) + g), horloge(), marques);
      }
      rendues += 1;
    }
    if (rendues >= lim().parts) faire('DELETE FROM silences WHERE titulaire = ?', s.titulaire);
    else faire('UPDATE silences SET faites = ?, rendues = ? WHERE titulaire = ?', faites, rendues, s.titulaire);
  }
  // ——— Le testament ———
  function ouvrirSuccession(brut, v) {
    const s = promouvoir(brut), t = s.titulaire, e = dernierGeste(t), solde = versGrains(monnaie().solde(t));
    // Moins d'une pièce ne vaut pas une succession : un inconnu ne relance pas la machine en envoyant un grain.
    if (s.parts === '[]' || solde < PIECE || exclu(t) || vivantesApres(e) < s.delai) return;
    monnaie().ouvrirSequestre(objetSuccession(t), t, solde, 'succession : mis de côté');
    faire('UPDATE successions SET depart = ? WHERE titulaire = ?', v, t);
    pays.archiver('piece', `${pays.nomTitulaire(t)} est silencieux depuis ${s.delai} périodes : selon son testament, ses pièces sont mises de côté. Un seul acte de sa part annule tout.`, null);
  }
  // Qui peut hériter : le Trésor, un citoyen, ou une entreprise qui a encore un gérant ; jamais une installation exclue.
  // Contre-audit (D82) : ni quelqu'un qui se tait lui-même depuis un an (deux testaments croisés faisaient tourner les pièces sans fin).
  const heritier = (a) => a === 'tresor' || (pays.titulaireExiste(a) && gerants(a).length > 0 && !exclu(a) && vivantesApres(dernierGeste(a)) < lim().successionMin);
  function partager(s) {
    const t = s.titulaire, o = objetSuccession(t), m = monnaie();
    const total = ecrireSequestre(o), vifs = JSON.parse(s.parts).filter((x) => heritier(x.a));
    if (!vifs.length) { if (total > 0n) m.libererSequestre(o, t, 'succession sans successeur'); faire('DELETE FROM successions WHERE titulaire = ?', t); return; }
    const somme = vifs.reduce((n, x) => n + BigInt(x.pourMille), 0n); let reste = total;
    vifs.forEach((x, i) => { const g = i === vifs.length - 1 ? reste : (total * BigInt(x.pourMille)) / somme; if (g > 0n) m.preleverSequestre(o, x.a, g, `succession de ${t}`); reste -= g; });
    // Le testament reste : les pièces qui arrivent encore (la part du créateur, une vente) suivront le même chemin.
    faire('UPDATE successions SET depart = NULL WHERE titulaire = ?', t);
    pays.archiver('piece', `Les pièces de ${pays.nomTitulaire(t)} sont transmises selon son testament : ${m.texte(total)} pièces, ${vifs.length} successeur(s).`, null);
  }
  function entretienSuccessions(element, v) {
    for (const s of tous(`SELECT s.* FROM successions s WHERE ${SANS_EXCLUS} AND s.depart IS NOT NULL AND ? - s.depart >= ? ORDER BY s.depart, s.titulaire LIMIT ?`, v, lim().successionAttente, lim().lot)) element(`« succession de ${s.titulaire} »`, () => partager(s));
    // Le tour des testaments se fait une fois par époque vivante, par paquets, comme celui des silencieux.
    const tour = lireConfig('successionTour') ?? { v: -1, apres: '' }, ici = tour.v === v ? tour.apres : '';
    if (ici === null) return;
    const l = tous('SELECT * FROM successions WHERE titulaire > ? ORDER BY titulaire LIMIT ?', ici, lim().lot);
    if (l.length || tour.v !== -1) ecrireConfig('successionTour', { v, apres: l.length < lim().lot ? null : l[l.length - 1].titulaire });
    for (const s of l) if (s.depart === null) element(`« testament de ${s.titulaire} »`, () => ouvrirSuccession(s, v));
  }
  function entretien(element) {
    if (!actif()) return;
    element('« époques vivantes »', fermerEpoques);
    // Qui n'avait aucune vie notée (né avant ces règles) commence à compter aujourd'hui.
    element('« premiers signes de vie »', () => faire('INSERT INTO vies (installation, epoque) SELECT DISTINCT c.installation, ? FROM citoyens c WHERE NOT EXISTS (SELECT 1 FROM vies v WHERE v.installation = c.installation)', monnaie().numeroEpoque()));
    const v = V();
    entretienSuccessions(element, v);
    // La plus ancienne des 120 dernières époques vivantes : qui n'a pas agi depuis est silencieux.
    const borne = un('SELECT numero FROM epoques_vivantes WHERE vivante = 1 ORDER BY numero DESC LIMIT 1 OFFSET ?', lim().silenceEpoques - 1)?.numero ?? null;
    // Le tour des silencieux se fait une fois par époque vivante, par paquets : « silenceTour » dit où il en est.
    const tour = lireConfig('silenceTour') ?? { v: -1, apres: '' }, ici = tour.v === v ? tour.apres : '';
    if (borne !== null && ici !== null) {
      const muets = tous('SELECT installation AS i FROM vies WHERE epoque < ? AND installation > ? ORDER BY installation LIMIT ?', borne, ici, lim().lot);
      ecrireConfig('silenceTour', { v, apres: muets.length < lim().lot ? null : muets[muets.length - 1].i });
      for (const { i } of muets) {
        if (pays.exclue(i)) continue;
        for (const t of titulairesDe(i)) {
          const solde = versGrains(monnaie().solde(t)), e = vieDe(t);
          if (solde <= 0n || e === null || e >= borne || un('SELECT 1 AS x FROM silences WHERE titulaire = ?', t)) continue;
          element(`« silence de ${t} »`, () => {
            faire('INSERT INTO silences (titulaire, depart, solde, faites, rendues) VALUES (?, ?, ?, 0, 0)', t, v, texteMontant(solde));
            pays.archiver('piece', `${pays.nomTitulaire(t)} est silencieux depuis environ dix ans : ses pièces sont mises de côté peu à peu (5 % par an). Un seul acte de sa part lui rend tout.`, null);
          });
        }
      }
    }
    for (const s of tous(`SELECT s.* FROM silences s WHERE ${SANS_EXCLUS} AND ((faites < ? AND ? - depart + 1 > faites) OR (rendues < faites AND ? - depart + 1 - ? > rendues) ) ORDER BY depart, titulaire LIMIT ?`, lim().parts, v, v, lim().reclamationEpoques, lim().lot)) element(`« silence de ${s.titulaire} »`, () => avancer(s));
  }

  // ——— Lectures ———
  function lire(t) {
    if (!actif()) return null;
    const e = vieDe(t), s = un('SELECT * FROM silences WHERE titulaire = ?', t), c = un('SELECT grains FROM creances WHERE titulaire = ?', t);
    const reste = e === null ? lim().silenceEpoques : maxi(0n, BigInt(lim().silenceEpoques - vivantesApres(e)));
    return { etat: s ? 'silencieux' : Number(reste) <= lim().preavisEpoques ? 'bientot' : 'vivant', periodesAvantSilence: s ? 0 : Number(reste), misDeCote: s ? texteMontant(ecrireSequestre(objet(t))) : '0', duParLeTresor: c?.grains ?? '0', succession: lireSuccession(t) };
  }
  function lireSuccession(t) {
    const s = un('SELECT * FROM successions WHERE titulaire = ?', t);
    const avecNoms = (l) => l.map((x) => ({ ...x, nom: pays.nomTitulaire(x.a) })), p = s?.prochain ? JSON.parse(s.prochain) : null;
    if (s && p && p.effet <= horloge()) { s.parts = JSON.stringify(p.parts); s.delai = p.delai; s.effet = p.effet; s.prochain = null; }
    return s ? { parts: avecNoms(JSON.parse(s.parts)), delai: s.delai, effet: s.effet, prochain: s.prochain ? { ...p, parts: avecNoms(p.parts) } : null, enCours: s.depart !== null, misDeCote: texteMontant(ecrireSequestre(objetSuccession(t))) } : null;
  }
  function resume() {
    if (!actif()) return null;
    return { periodesVivantes: V(), comptesSilencieux: un('SELECT COUNT(*) AS n FROM silences').n, misDeCote: texteMontant(versGrains(un("SELECT g_sum(grains) AS n FROM sequestres WHERE objet LIKE 'silence:%'").n)), aRendre: texteMontant(versGrains(un('SELECT g_sum(grains) AS n FROM creances').n)),
      regles: 'Après environ 10 ans de silence (comptés seulement quand le pays fonctionne vraiment), 5 % par an sont mis de côté ; un seul geste rend tout pendant 10 ans ; ensuite les pièces reviennent au Trésor commun, qui les doit toujours à leur titulaire.' };
  }
  return { actions: A, noterVie, noterGeste, rendreTout, entretien, lire, resume, actif };
}
