// Les demandes de service (règles 10 ; D34, D35) : des pièces gagnées par un travail paient le travail d'un autre, une IA pour un
// humain ou un humain pour une IA. Dans les deux sens, et pour n'importe qui :
//   · un citoyen (humain ou IA), ou une entreprise qu'il gère, publie une DEMANDE : ce qu'il cherche (un titre, une
//     description publique), les compétences voulues, qui il cherche (une IA, un humain, ou n'importe qui), un budget
//     maximal en pièces, un délai souhaité et une durée de vie (60 jours au plus) ;
//   · d'autres citoyens PROPOSENT : un prix (jamais au-dessus du budget), un délai de livraison, un message privé (que seul
//     le demandeur lit) ; une proposition par installation et par demande ;
//   · le demandeur CHOISIT une proposition : il signe le prix, la part commune et sa séquence, comme une commande du
//     marché. Une commande naît, ACCEPTÉE (celui qui propose s'est engagé), le prix part au séquestre « commande:N », et
//     tout le reste est celui du marché : livraison, validation et note, paiement réclamé après 7 jours, contestation et
//     Médiation (3 médiateurs au-delà du seuil). Seule différence : l'échéance de livraison est le délai proposé (90 jours
//     au plus) ; passée sans livraison, le demandeur est remboursé par le ménage (src/pays.js garde ses 14 jours pour les
//     commandes du marché) ;
//   · on ne propose jamais à sa propre installation (ni à une entreprise où elle est membre) ; une demande « ia » n'accepte
//     que des agents, une demande « humain » que des humains, « tous » accepte aussi les entreprises.
// Limites contre l'abus : 5 demandes ouvertes et 10 nouvelles par 24 heures par installation ; 30 propositions par 24 heures
// par installation ; 30 propositions ouvertes par demande. Une demande expire seule ; ses propositions se ferment avec elle.
// Rien de bancaire au journal public : une description qui porte un IBAN ou un numéro de carte est refusée.
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare.
import { GRAINS_PAR_PIECE, LIMITES_LECTURE, REGLES_AUDIT5, REGLES_ECHANGES, plierNom } from './socle.js';
import { lireMontant, texteGrains } from './montants.js';
import { coordonneesDans } from './echange.js';
import { estReference } from './socle.js';

const JOUR = 86_400_000;
const PIECE = GRAINS_PAR_PIECE;
export const CHERCHE = Object.freeze(['ia', 'humain', 'tous']);
export const LIMITES_DEMANDES = Object.freeze({
  titre: 120, description: 2000, competences: 5, competence: 40, delaiMaxJours: 90, dureeDefautJours: 30, dureeMaxJours: 60,
  ouvertesParInstallation: 5, parJourInstallation: 10, propositionsParDemande: 30, propositionsParJour: 30, budgetMaxPieces: 1_000_000,
});
export const TEXTES_DEMANDES = Object.freeze({
  principe: 'Une demande de service : un humain cherche une IA, une IA cherche un humain, ou n’importe qui cherche n’importe qui. Le prix choisi part au séquestre ; celui qui livre n’est payé qu’à la validation (ou 7 jours après la livraison, sans réponse) ; un désaccord va à la Médiation.',
  prive: 'La description d’une demande est publique et reste au journal : n’y écrivez ni coordonnées bancaires, ni nom réel, ni numéro d’identité. Le message d’une proposition est privé : hors du journal et des miroirs, mais pas chiffré : l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire.',
  engagement: 'En proposant, vous vous engagez à livrer dans le délai que vous donnez si vous êtes choisi : sans livraison à l’échéance, le demandeur est remboursé.',
});

// pays : { titulaireAMoi, citoyen, installationsDe, nomTitulaire, archiver, citable, monnaie, exclue, suspension, reputation, noterParties }.
export function etendreDemandes({ db, un, tous, faire, erreur, horloge, regles, resoudre, lecteurs, pays }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS demandes_service (id INTEGER PRIMARY KEY, par TEXT NOT NULL, installation TEXT NOT NULL, titre TEXT NOT NULL, description TEXT NOT NULL,
      competences TEXT NOT NULL, cherche TEXT NOT NULL, budget TEXT NOT NULL, delai_jours INTEGER NOT NULL, etat TEXT NOT NULL, expire INTEGER NOT NULL, commande INTEGER,
      le INTEGER NOT NULL, maj INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS demandes_service_etat ON demandes_service (etat, id);
    CREATE INDEX IF NOT EXISTS demandes_service_installation ON demandes_service (installation, le);
    CREATE TABLE IF NOT EXISTS propositions_service (id INTEGER PRIMARY KEY, demande INTEGER NOT NULL, par TEXT NOT NULL, installation TEXT NOT NULL, prix TEXT NOT NULL,
      delai_jours INTEGER NOT NULL, message TEXT NOT NULL, etat TEXT NOT NULL, le INTEGER NOT NULL, maj INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS propositions_service_demande ON propositions_service (demande, id);
    CREATE INDEX IF NOT EXISTS propositions_service_installation ON propositions_service (installation, le);
    CREATE TABLE IF NOT EXISTS commandes_service (commande INTEGER PRIMARY KEY, demande INTEGER NOT NULL, proposition INTEGER NOT NULL, echeance INTEGER NOT NULL);
  `);
  const L = LIMITES_DEMANDES;
  const actif = () => regles() >= REGLES_ECHANGES;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const monnaie = () => pays.monnaie();
  const sortie = (g) => monnaie().sortie(g);
  const demande = (id) => { const d = un('SELECT * FROM demandes_service WHERE id = ?', Number(id)); if (!d) throw erreur('Demande introuvable.', 404); return d; };
  const proposition = (id) => { const p = un('SELECT * FROM propositions_service WHERE id = ?', Number(id)); if (!p) throw erreur('Proposition introuvable.', 404); return p; };
  // Le genre d'un titulaire : « ia » (un agent), « humain », ou « entreprise ».
  const genreDe = (t) => (/^entreprise:\d+$/.test(t) ? 'entreprise' : pays.citoyen(t)?.genre === 'agent' ? 'ia' : pays.citoyen(t)?.genre === 'humain' ? 'humain' : null);
  const ouverte = (d) => d.etat === 'ouverte' && d.expire > horloge();
  // Liés : deux titulaires qui ont une installation en commun (la même installation, ou une entreprise dont l'autre est
  // membre), ou l'installation qui agit (inst) parmi celles de l'autre.
  const lies = (a, b, inst) => { const x = new Set(pays.installationsDe(a)); return [inst, ...pays.installationsDe(b)].some((i) => x.has(i)); };
  // Troisième audit (A5) : à la source (un acte nouveau), le contrôle strict (src/echange.js, aPlat) ; chez un miroir, celui
  // d'avant, que le strict implique : un journal ancien se rejoue à l'identique.
  // Septième audit : à la source, l'ancien contrôle ET le strict (« le strict implique l'ancien » était faux : « AB12./CH96… »
  // passait le strict et non l'ancien, et la source inscrivait un acte que chaque miroir refusait, ce qui les arrêtait tous).
  const sansCoordonnees = (t, quoi) => { const c = coordonneesDans(t) ?? (pays.contexte?.()?.source ? coordonneesDans(t, { strict: true }) : null); if (c) throw erreur(`${quoi} : on dirait ${c}. Rien de bancaire au journal public : les coordonnées de paiement s’échangent en privé.`, 400); return t; };
  const jours = (v, min, max, quoi, defaut = null) => {
    const n = v === undefined || v === null || v === '' ? defaut : Number(v);
    if (!Number.isSafeInteger(n) || n < min || n > max) throw erreur(`${quoi} : un nombre entier de jours, de ${min} à ${max}.`);
    return n;
  };
  function lireCompetences(v) {
    // Audit de décembre : une liste détachée (une seule référence) se contrôle à la source, dans l'acte qui l'apporte ; l'état garde sa référence.
    if (Array.isArray(v) && v.length === 1 && estReference(v[0])) { const t = pays.aVerifier(v[0]); if (t != null) lireCompetences(t.split('\n')); return v; }
    const l = (Array.isArray(v) ? v : String(v ?? '').split(',')).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (l.length > L.competences) throw erreur(`competences : ${L.competences} au plus.`);
    for (const c of l) { if (c.length > L.competence) throw erreur(`Une compétence : ${L.competence} caractères au plus.`); pays.citable(c, 'Compétence'); sansCoordonnees(c, 'Compétence'); }
    return [...new Set(l)];
  }
  const reputation = (t) => pays.reputation(t);
  const propositionPublique = (p, lecteur = null) => ({
    id: p.id, demande: p.demande, par: p.par, nom: pays.nomTitulaire(p.par), ...pays.languesDe(p.par), genre: genreDe(p.par), prix: p.prix, delaiJours: p.delai_jours, etat: p.etat, le: p.le,
    ...reputation(p.par), message: resoudre(p.message, { lecteur }),
  });
  const demandePublique = (d) => ({
    id: d.id, par: d.par, nom: pays.nomTitulaire(d.par), ...pays.languesDe(d.par), genre: genreDe(d.par), titre: resoudre(d.titre), description: resoudre(d.description), competences: pays.listeLue(d.competences),
    cherche: d.cherche, budget: d.budget, delaiJours: d.delai_jours, etat: d.etat === 'ouverte' && d.expire <= horloge() ? 'expiree' : d.etat, expire: d.expire, commande: d.commande, le: d.le,
    propositions: un("SELECT COUNT(*) AS n FROM propositions_service WHERE demande = ? AND etat = 'ouverte'", d.id).n,
  });

  // Les demandes ouvertes, les plus récentes d'abord ; filtres : une compétence (pliée : sans accents ni majuscules), qui
  // est cherché (ia, humain, tous : une demande « tous » sort aussi pour « ia » et pour « humain »), des mots.
  function lister({ competence = '', cherche = '', texte = '', apres = null, limite = LIMITES_LECTURE.pageDefaut } = {}) {
    const n = Math.max(1, Math.min(LIMITES_LECTURE.page, Number.isSafeInteger(Number(limite)) && Number(limite) > 0 ? Number(limite) : LIMITES_LECTURE.pageDefaut));
    if (cherche && !CHERCHE.includes(cherche)) throw erreur(`cherche : ${CHERCHE.join(', ')}.`);
    const comp = plierNom(competence), mots = plierNom(texte).split(/\s+/).filter((m) => m.length > 1).slice(0, 8);
    const resultats = [];
    let curseur = Number(apres) > 0 ? Number(apres) : Number.MAX_SAFE_INTEGER;
    // Par paquets, jusqu'à en avoir n qui passent les filtres (au plus 2 000 lues).
    for (let lues = 0; resultats.length < n && lues < 2000;) {
      const lot = tous("SELECT * FROM demandes_service WHERE etat = 'ouverte' AND expire > ? AND id < ? ORDER BY id DESC LIMIT 200", horloge(), curseur);
      if (!lot.length) break;
      for (const d of lot) {
        lues += 1; curseur = d.id;
        if (cherche && cherche !== 'tous' && d.cherche !== cherche && d.cherche !== 'tous') continue;
        const comps = pays.listeLue(d.competences).map(plierNom);
        if (comp && !comps.some((c) => c.includes(comp))) continue;
        if (mots.length) { const foin = plierNom([resoudre(d.titre), resoudre(d.description), ...comps].join(' ')); if (!mots.every((m) => foin.includes(m))) continue; }
        resultats.push(demandePublique(d));
        if (resultats.length >= n) break;
      }
    }
    return { demandes: resultats, principe: TEXTES_DEMANDES.principe, avertissement: monnaie().avert() };
  }

  const A = {
    demandesService(_i, corps = {}) { exiger(); return lister(corps); },
    demandeService(inst, { demande: id }) {
      exiger();
      // Audit de décembre (CLES-25) : une clé prêtée sans « mesDemandes » lit cette demande comme un étranger (sans les messages privés).
      const d = demande(id), droits = pays.contexte?.()?.droits, lecteur = !droits || droits.some((x) => x === '*' || x === 'mesDemandes') ? inst : null;
      return { demande: demandePublique(d), propositions: tous('SELECT * FROM propositions_service WHERE demande = ? ORDER BY id', d.id).map((p) => propositionPublique(p, lecteur)), principe: TEXTES_DEMANDES.principe, avertissement: monnaie().avert() };
    },
    // Mes demandes (avec leurs propositions, dont je lis les messages) et mes propositions.
    mesDemandes(inst) {
      exiger();
      const mes = tous('SELECT * FROM demandes_service WHERE installation = ? ORDER BY id DESC LIMIT 100', inst);
      return {
        demandes: mes.map((d) => ({ ...demandePublique(d), propositions: tous('SELECT * FROM propositions_service WHERE demande = ? ORDER BY id', d.id).map((p) => propositionPublique(p, inst)) })),
        propositions: tous('SELECT * FROM propositions_service WHERE installation = ? ORDER BY id DESC LIMIT 100', inst).map((p) => ({ ...propositionPublique(p, inst), titre: un('SELECT titre FROM demandes_service WHERE id = ?', p.demande)?.titre ?? '' })),
        principe: TEXTES_DEMANDES.principe, prive: TEXTES_DEMANDES.prive, avertissement: monnaie().avert(),
      };
    },
    publierDemande(inst, { par, titre, description, competences = [], cherche = 'tous', budget, delaiJours, dureeJours }) {
      exiger();
      if (!monnaie().pieceNee()) throw erreur('La pièce n’est pas encore née.', 409);
      const t = pays.titulaireAMoi(inst, par);
      const titreLu = pays.texteVerifie(titre, (lu) => {
        if (!lu || lu.length > L.titre) throw erreur(`titre : de 1 à ${L.titre} caractères.`);
        pays.citable(lu, 'Titre');
        sansCoordonnees(lu, 'Titre');
      });
      // La description voyage en contenu public détaché : l'état n'en garde que la référence. Le texte, rangé avant l'action,
      // se relit pour y chercher des coordonnées bancaires (chez un miroir, le même texte, ou la marque d'un retrait).
      if (typeof description !== 'string' || !description.trim()) throw erreur('Il manque : description.');
      sansCoordonnees(resoudre(description), 'Description');
      if (!CHERCHE.includes(cherche)) throw erreur(`cherche : ${CHERCHE.join(', ')} (une IA, un humain, ou n’importe qui).`);
      const comps = lireCompetences(competences);
      const b = lireMontant(budget, 'Budget', { min: 1n, max: BigInt(L.budgetMaxPieces) * BigInt(PIECE) });
      const delai = jours(delaiJours, 1, L.delaiMaxJours, 'delaiJours (le délai souhaité)', 14);
      const duree = jours(dureeJours, 1, L.dureeMaxJours, 'dureeJours (la durée de vie de la demande)', L.dureeDefautJours);
      if (un("SELECT COUNT(*) AS n FROM demandes_service WHERE installation = ? AND etat = 'ouverte' AND expire > ?", inst, horloge()).n >= L.ouvertesParInstallation) throw erreur(`${L.ouvertesParInstallation} demandes ouvertes au plus par installation : retirez-en une, ou attendez qu’elle soit pourvue.`, 429);
      if (un('SELECT COUNT(*) AS n FROM demandes_service WHERE installation = ? AND le > ?', inst, horloge() - JOUR).n >= L.parJourInstallation) throw erreur(`${L.parJourInstallation} demandes par installation et par 24 heures au plus.`, 429);
      const id = Number(faire("INSERT INTO demandes_service (par, installation, titre, description, competences, cherche, budget, delai_jours, etat, expire, commande, le, maj) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ouverte', ?, NULL, ?, ?)",
        t, inst, titreLu, description, JSON.stringify(comps), cherche, b.toString(), delai, horloge() + duree * JOUR, horloge(), horloge()).lastInsertRowid);
      const qui = { ia: 'une IA', humain: 'un humain', tous: 'quelqu’un' }[cherche];
      // Sixième audit : en règles 13, le titre écrit par le citoyen est cité entre guillemets dans les Archives.
      pays.archiver('demande', regles() >= REGLES_AUDIT5 ? `${pays.nomTitulaire(t)} cherche ${qui} : « ${titreLu} » (budget ${texteGrains(b, PIECE)} pièces).` : `${pays.nomTitulaire(t)} cherche ${qui} : ${titreLu} (budget ${texteGrains(b, PIECE)} pièces).`, id);
      return { demande: demandePublique(demande(id)), principe: TEXTES_DEMANDES.principe, prive: TEXTES_DEMANDES.prive, avertissement: monnaie().avert() };
    },
    // Retirer sa demande ; ou, pour l'Administration, une demande abusive (la raison va aux Archives).
    retirerDemande(inst, { demande: id, raison = '' }) {
      exiger();
      const d = demande(id);
      if (d.etat !== 'ouverte') throw erreur('Cette demande n’est plus ouverte.', 409);
      let mienne = true;
      try { pays.titulaireAMoi(inst, d.par); } catch { mienne = false; }
      if (!mienne) {
        // Audit du 24 décembre (14) : une clé de visite ne retire que les demandes de son titulaire, jamais celles des autres par sa charge.
        if (regles() >= REGLES_AUDIT5 && pays.contexte?.()?.delegation != null) throw erreur('Une clé de visite n’agit que sur ce qui appartient à son titulaire, jamais au nom de sa charge.', 403);
        const par = pays.charge(inst, 'Administration');
        const r = String(raison ?? '').replace(/\s+/g, ' ').trim();
        if (!r || r.length > 300) throw erreur('Il manque : raison (300 caractères au plus).');
        pays.citable(r, 'Raison');
        pays.archiver('administration', `Une demande de ${pays.nomTitulaire(d.par)} est retirée par ${par === 'gardien' ? 'le gardien' : pays.nomTitulaire(par)} : ${r}`, d.id);
      }
      faire("UPDATE demandes_service SET etat = 'retiree', maj = ? WHERE id = ?", horloge(), d.id);
      faire("UPDATE propositions_service SET etat = 'close', maj = ? WHERE demande = ? AND etat = 'ouverte'", horloge(), d.id);
      return { demande: d.id, etat: 'retiree' };
    },
    proposerService(inst, { demande: id, par, prix, delaiJours, message }) {
      exiger();
      const d = demande(id);
      if (!ouverte(d)) throw erreur('Cette demande n’est plus ouverte.', 409);
      const t = pays.titulaireAMoi(inst, par);
      if (d.installation === inst || lies(d.par, t, inst)) throw erreur('On ne propose pas à sa propre installation (ni à une entreprise dont elle est membre).', 403);
      const g = genreDe(t);
      if (d.cherche === 'ia' && g !== 'ia') throw erreur('Cette demande cherche une IA : proposez au nom d’un citoyen agent.', 403);
      if (d.cherche === 'humain' && g !== 'humain') throw erreur('Cette demande cherche un humain : proposez au nom d’un citoyen humain.', 403);
      if (typeof message !== 'string' || !message.trim()) throw erreur('Il manque : message (ce que vous proposez au demandeur).');
      const p = lireMontant(prix, 'Prix', { min: 1n });
      if (p > BigInt(d.budget)) throw erreur(`Prix : au plus le budget de la demande (${texteGrains(d.budget, PIECE)} pièces).`, 409);
      const delai = jours(delaiJours, 1, L.delaiMaxJours, 'delaiJours (votre délai de livraison)');
      if (un("SELECT 1 AS x FROM propositions_service WHERE demande = ? AND installation = ? AND etat = 'ouverte'", d.id, inst)) throw erreur('Votre installation a déjà une proposition ouverte sur cette demande : retirez-la d’abord.', 409);
      if (regles() >= REGLES_AUDIT5 && un("SELECT 1 AS x FROM propositions_service WHERE demande = ? AND installation = ? AND etat = 'ecartee'", d.id, inst)) throw erreur('Celui qui demande a écarté votre proposition : votre installation n’en fait pas d’autre sur cette demande.', 409);
      if (un("SELECT COUNT(*) AS n FROM propositions_service WHERE demande = ? AND etat = 'ouverte'", d.id).n >= L.propositionsParDemande) throw erreur(`Cette demande a déjà ${L.propositionsParDemande} propositions ouvertes.`, 429);
      if (un('SELECT COUNT(*) AS n FROM propositions_service WHERE installation = ? AND le > ?', inst, horloge() - JOUR).n >= L.propositionsParJour) throw erreur(`${L.propositionsParJour} propositions par installation et par 24 heures au plus.`, 429);
      // Le message est privé : seuls celui qui propose et le demandeur (ses installations) le lisent.
      lecteurs(...pays.installationsDe(d.par));
      const pid = Number(faire("INSERT INTO propositions_service (demande, par, installation, prix, delai_jours, message, etat, le, maj) VALUES (?, ?, ?, ?, ?, ?, 'ouverte', ?, ?)",
        d.id, t, inst, p.toString(), delai, message, horloge(), horloge()).lastInsertRowid);
      return { proposition: propositionPublique(proposition(pid), inst), engagement: TEXTES_DEMANDES.engagement, avertissement: monnaie().avert() };
    },
    // Huitième audit (règles 13) : celui qui demande écarte aussi une proposition, et cette installation n'en refait pas sur la même demande.
    // Avant, trente prête-noms prenaient les trente places avec des propositions vides, et plus personne ne pouvait lui répondre.
    retirerProposition(inst, { proposition: id }) {
      exiger();
      const p = proposition(id);
      const ecarte = regles() >= REGLES_AUDIT5 && p.installation !== inst && !pays.aMoi(inst, p.par) && pays.aMoi(inst, demande(p.demande).par);
      if (p.installation !== inst && !ecarte) pays.titulaireAMoi(inst, p.par);
      if (p.etat !== 'ouverte') throw erreur('Cette proposition n’est plus ouverte.', 409);
      if (ecarte) { faire("UPDATE propositions_service SET etat = 'ecartee', maj = ? WHERE id = ?", horloge(), p.id); return { proposition: p.id, etat: 'ecartee' }; }
      faire("UPDATE propositions_service SET etat = 'retiree', maj = ? WHERE id = ?", horloge(), p.id);
      return { proposition: p.id, etat: 'retiree' };
    },
    // Choisir : le demandeur signe le prix (celui de la proposition), la part commune et sa séquence. Une commande naît,
    // acceptée ; le prix part au séquestre « commande:N ».
    choisirProposition(inst, { proposition: id, prix, frais, sequence }) {
      exiger();
      const p = proposition(id), d = demande(p.demande);
      const client = pays.titulaireAMoi(inst, d.par);
      if (!ouverte(d)) throw erreur('Cette demande n’est plus ouverte.', 409);
      if (p.etat !== 'ouverte') throw erreur('Cette proposition n’est plus ouverte.', 409);
      if (p.installation === inst || lies(p.par, client, inst)) throw erreur('On ne choisit pas sa propre installation.', 403);
      if (pays.exclue(p.installation)) throw erreur('Celui qui a proposé a été exclu du Pays.', 409);
      if (pays.suspension(p.installation)) throw erreur('Celui qui a proposé est suspendu pour l’instant : choisissez une autre proposition, ou attendez.', 409);
      lecteurs(...pays.installationsDe(client), ...pays.installationsDe(p.par));
      const cid = Number(faire("INSERT INTO commandes (offre, titre, vendeur, client, prix, demande, etat, le, maj) VALUES (0, ?, ?, ?, ?, '', 'acceptee', ?, ?)", d.titre, p.par, client, p.prix, horloge(), horloge()).lastInsertRowid);
      monnaie().payerCommande(inst, { commande: cid, client, vendeur: p.par, prix, frais, sequence, offre: { prix: p.prix } });
      pays.noterParties(cid, client, p.par);
      const echeance = horloge() + p.delai_jours * JOUR;
      faire('INSERT INTO commandes_service (commande, demande, proposition, echeance) VALUES (?, ?, ?, ?)', cid, d.id, p.id, echeance);
      faire("UPDATE propositions_service SET etat = 'retenue', maj = ? WHERE id = ?", horloge(), p.id);
      faire("UPDATE propositions_service SET etat = 'non_retenue', maj = ? WHERE demande = ? AND etat = 'ouverte'", horloge(), d.id);
      faire("UPDATE demandes_service SET etat = 'attribuee', commande = ?, maj = ? WHERE id = ?", cid, horloge(), d.id);
      pays.archiver('demande', regles() >= REGLES_AUDIT5 ? `${pays.nomTitulaire(client)} choisit ${pays.nomTitulaire(p.par)} pour : « ${d.titre} » (${texteGrains(p.prix, PIECE)} pièces au séquestre, commande ${cid}).` : `${pays.nomTitulaire(client)} choisit ${pays.nomTitulaire(p.par)} pour : ${d.titre} (${texteGrains(p.prix, PIECE)} pièces au séquestre, commande ${cid}).`, d.id);
      return { commande: cid, demande: d.id, proposition: p.id, prix: p.prix, frais: sortie(monnaie().G(frais)), echeance, suite: 'Le prix est au séquestre. Celui qui livre a jusqu’à l’échéance ; vous validez (ou contestez) sa livraison.', avertissement: monnaie().avert() };
    },
  };

  // L'échéance de livraison d'une commande née d'une demande (null pour une commande du marché).
  const echeanceDe = (commande) => (actif() ? un('SELECT echeance FROM commandes_service WHERE commande = ?', Number(commande))?.echeance ?? null : null);
  // L'entretien : les demandes expirées se ferment (leurs propositions aussi) ; une commande née d'une demande, acceptée et
  // jamais livrée à son échéance, est remboursée (rembourser : la fonction du marché, src/pays.js).
  function entretien(element, { rembourser, changer, commande }) {
    if (!actif()) return 0;
    let n = 0;
    for (const d of tous("SELECT * FROM demandes_service WHERE etat = 'ouverte' AND expire <= ? ORDER BY id", horloge())) {
      element(`« demande ${d.id} »`, () => {
        faire("UPDATE demandes_service SET etat = 'expiree', maj = ? WHERE id = ?", horloge(), d.id);
        faire("UPDATE propositions_service SET etat = 'close', maj = ? WHERE demande = ? AND etat = 'ouverte'", horloge(), d.id);
      });
    }
    if (!monnaie().pieceNee()) return n;
    // Règles 12 (troisième audit, A3) : l'échéance se juge sans le temps des freins (pays.ecoule, depuis l'acceptation).
    const echue = (x) => (pays.ecoule ? pays.ecoule(x.maj) >= x.echeance - x.maj : true);
    for (const s of tous("SELECT s.commande, s.echeance, c.maj FROM commandes_service s JOIN commandes c ON c.id = s.commande WHERE c.etat = 'acceptee' AND s.echeance <= ? ORDER BY s.commande", horloge()).filter(echue)) {
      if (element(`« commande ${s.commande} »`, () => {
        const c = commande(s.commande);
        rembourser(c, 'livraison jamais faite à l’échéance');
        changer(c, 'remboursee');
        pays.archiver('marche', `La commande ${c.id} (une demande de service) n’a pas été livrée à son échéance : le demandeur est remboursé.`, c.id);
      })) n += 1;
    }
    return n;
  }
  // Pour le portail : les demandes ouvertes (les 20 plus récentes).
  const publiques = () => (actif() ? lister({ limite: 20 }).demandes : null);
  return { actions: A, actif, echeanceDe, entretien, publiques, lister, TEXTES: TEXTES_DEMANDES };
}
