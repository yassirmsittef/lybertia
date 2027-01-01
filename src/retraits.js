// Les retraits pour contenu illégal (règles 11, la passation ; article 16 de la constitution d'un réseau neuf).
// Ce qui est illégal presque partout est interdit dans Lybertia : l'exploitation sexuelle d'enfants, les appels à la
// violence, les armes de destruction massive, les menaces. Un tel contenu est RETIRÉ de tout ce que Lybertia et les portes
// servent au public, et seule son EMPREINTE reste au journal, comme preuve :
//   · QUI DÉCIDE : un membre de la Médiation (vite : il ne faut pas laisser un tel contenu en ligne), ou le Conseil de
//     garde (par deciderEnConseil, action « retirerIllegal »). La décision est publique (registre des retraits, Archives).
//   · CE QUI SE RETIRE : un contenu public détaché (une parole, un message de salon ouvert, une description, une bio, le
//     texte ou le titre d'une proposition, une chronique, le nom ou l'enseigne d'un bâtiment, le plan d'un corps ou d'un bâtiment, une
//     demande de service, la raison d'une décision). Il quitte ce nœud ; le journal sert désormais l'acte d'origine avec la marque
//     { retire: n° de l'acte de retrait } ; chaque miroir et chaque porte le retire à son tour en rejouant cet acte. L'acte
//     signé ne gardait que l'empreinte du contenu : rien d'autre ne change, ni la chaîne, ni l'état, ni la racine.
//   · LA LIMITE (audit de décembre) : en règles 13, tout texte libre voyage détaché, titres, motifs, étapes et compétences compris ; les
//     clients détachent même les plus courts. Restent dans l'enveloppe signée, donc au journal pour toujours : les noms, les
//     identifiants, le titre d'un article ou d'une amélioration votée, le mémo d'un paiement (140 octets), et les textes de 80
//     caractères au plus (120 pour un titre) qu'un client écrit à la main y laisserait (src/socle.js, texteTropLong). Les en ôter
//     casserait la signature que vérifient les miroirs. L'Administration et la garde gardent leurs autres outils (suspendre, exclure).
//   · CE QUI NE SE RETIRE PAS : le texte d'un article en vigueur (il se change par un vote), et une preuve.
//   · CONTESTABLE : n'importe quel citoyen conteste une fois, avec une raison publique ; en règles 13, chaque auteur du
//     contenu (chaque installation qui l'a publié) ajoute aussi la sienne tant que la contestation n'est pas tranchée. La
//     contestation est tranchée par un médiateur d'une autre installation que celles qui ont décidé (et que celles qui
//     contestent), ou, pour un retrait décidé par la Médiation, par le Conseil de garde. Un retrait annulé se rétablit quand
//     l'auteur republie le même contenu (son empreinte redevient servie) ; un retrait maintenu est définitif.
// Une preuve (des signatures : une cassure, une équivoque, une clé de nœud, une délégation) ne se retire jamais.
// Module de règles : ni hasard, ni heure de la machine, ni flottants transcendants, ni localeCompare.
import { CONTENUS, LIMITES_AUDIT5, MOTIFS_ILLEGAUX, REGLES_AUDIT5, REGLES_PASSATION } from './socle.js';

export const LIMITES_RETRAITS = Object.freeze({ raisonMin: 20, raisonMax: 600, page: 100 });
export const TEXTES_RETRAITS = Object.freeze({
  regle: 'Ce qui est illégal presque partout (l’exploitation sexuelle d’enfants, les appels à la violence, les armes de destruction massive, les menaces) est retiré de tout ce que Lybertia et ses portes servent au public ; seule son empreinte reste au journal, comme preuve. La décision est publique et contestable.',
  rule: 'What is illegal almost everywhere (child sexual exploitation, calls to violence, weapons of mass destruction, threats) is withdrawn from everything Lybertia and its doors serve to the public; only its fingerprint stays in the log, as proof. The decision is public and can be contested.',
});

// pays : { archiver, citable, texteVerifie, exigerHorsConstitution, moi, enCharge, estConseil, decisionEnCours (la ligne decisions_garde), numeroActe, retirerPorteurs,
// effaceDuFichier (reprise finale : le texte retiré quitte aussi les fichiers de la base, au prochain vidage du WAL ; hors de l'état) }.
export function etendreRetraits({ db, un, tous, faire, erreur, horloge, regles, pays }) {
  const table = (nom) => Boolean(un("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", nom));
  const neuve = !db.lectureSeule && !table('auteurs_contenus');
  db.exec(`
    CREATE TABLE IF NOT EXISTS retraits (id INTEGER PRIMARY KEY, empreinte TEXT NOT NULL, motif TEXT NOT NULL, par TEXT NOT NULL, installations TEXT NOT NULL, acte INTEGER NOT NULL,
      etat TEXT NOT NULL, contestation TEXT, tranche_par TEXT, le INTEGER NOT NULL, maj INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS retraits_empreinte ON retraits (empreinte, id);
    -- Avant la naissance (point 5 du cinquième audit), hors de l'état : les installations qui ont publié chaque contenu public
    -- (celle qui a signé l'acte), tirées du journal, comme contenus_preuves. Jamais effacée : l'auteur d'un contenu retiré est
    -- reconnu même quand sa trace a quitté l'état (un salon fermé, une parole effacée, le ménage des 90 jours, une bio
    -- remplacée).
    CREATE TABLE IF NOT EXISTS auteurs_contenus (empreinte TEXT NOT NULL, installation TEXT NOT NULL, PRIMARY KEY (empreinte, installation)) WITHOUT ROWID;
  `);
  // src/relais.js (rangerContenus) note l'auteur de chaque contenu public d'un acte, à la source comme chez chaque miroir, au
  // même acte, dans toutes les versions des règles : un pays qui passe en règles 13 par un vote connaît déjà ses auteurs.
  const noterAuteur = (empreinte, installation) => faire('INSERT INTO auteurs_contenus (empreinte, installation) VALUES (?, ?) ON CONFLICT DO NOTHING', String(empreinte), String(installation));
  const estAuteur = (installation, empreinte) => Boolean(un('SELECT 1 AS x FROM auteurs_contenus WHERE empreinte = ? AND installation = ?', String(empreinte), String(installation)));
  // Une base d'avant cette table (son journal a déjà des actes) : la table est remplie une fois, depuis le journal, pour que
  // ce nœud décide comme ceux qui l'ont remplie acte après acte.
  if (neuve && table('journal_actes')) {
    db.exec('SAVEPOINT auteurs_contenus');
    try {
      for (const a of db.prepare("SELECT contenu FROM journal_actes WHERE genre = 'acte' ORDER BY id").iterate()) {
        let e = null;
        try { e = JSON.parse(a.contenu); } catch { continue; }
        if (e?.v !== 2 || typeof e.installation !== 'string' || !e.contenus || typeof e.contenus !== 'object' || !Object.hasOwn(CONTENUS, e.action)) continue;
        for (const [nom, empreinte] of Object.entries(e.contenus)) {
          const d = Object.hasOwn(CONTENUS[e.action], nom) ? CONTENUS[e.action][nom] : null;
          if (d?.genre === 'public' && !d.preuve && typeof empreinte === 'string') noterAuteur(empreinte, e.installation);
        }
      }
      db.exec('RELEASE auteurs_contenus');
    } catch (x) { if (db.isTransaction) db.exec('ROLLBACK TO auteurs_contenus; RELEASE auteurs_contenus'); throw x; }
  }
  const L = LIMITES_RETRAITS;
  const actif = () => regles() >= REGLES_PASSATION;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const courte = (e) => `${String(e).slice(0, 12)}…`;
  const texteRaison = (r, quoi = 'Raison') => pays.texteVerifie(r, (t) => {
    if (t.length < L.raisonMin || t.length > L.raisonMax) throw erreur(`${quoi} : publique et obligatoire, de ${L.raisonMin} à ${L.raisonMax} caractères.`);
    pays.citable(t, quoi);
  });
  const public_ = (r) => ({ id: r.id, empreinte: r.empreinte, motif: r.motif, par: r.par, acte: r.acte, etat: r.etat, contestation: r.contestation ? JSON.parse(r.contestation) : null,
    tranchePar: r.tranche_par, le: r.le, maj: r.maj });
  const retrait = (id) => { const r = un('SELECT * FROM retraits WHERE id = ?', Number(id)); if (!r) throw erreur('Retrait introuvable.', 404); return r; };

  // Retirer : un médiateur, ou le Conseil de garde (deciderEnConseil appelle cette action avec l'installation CONSEIL).
  function retirerIllegal(inst, { empreinte, motif } = {}) {
    exiger();
    let par, installations;
    if (pays.estConseil(inst)) {
      par = 'conseil';
      const d = pays.decisionEnCours();
      installations = d ? [...new Set(JSON.parse(d.accords).map((a) => a.installation))].sort() : [];
    } else {
      if (!pays.enCharge(inst, 'Médiation')) throw erreur('Réservé à la Médiation, ou au Conseil de garde par deciderEnConseil (action « retirerIllegal »).', 403);
      par = 'mediation'; installations = [inst];
      // Cinquième audit : un médiateur ne retire pas en masse (au-delà du plafond du jour, c'est le Conseil de garde).
      if (regles() >= REGLES_AUDIT5) {
        const cle = `retraits:${Math.floor(horloge() / 86_400_000)}:${inst}`, n = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cle)?.valeur ?? 0;
        if (n >= LIMITES_AUDIT5.retraitsParMediateurParJour) throw erreur(`${LIMITES_AUDIT5.retraitsParMediateurParJour} retraits par jour au plus pour un médiateur : au-delà, c’est au Conseil de garde.`, 429);
        faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cle);
      }
    }
    if (!MOTIFS_ILLEGAUX.includes(motif)) throw erreur(`Motif (article 16, ce qui est illégal presque partout) : ${MOTIFS_ILLEGAUX.join(', ')}.`);
    if (typeof empreinte !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(empreinte)) throw erreur('Empreinte de contenu non valide (86 caractères base64url).');
    const c = un('SELECT * FROM contenus WHERE empreinte = ?', empreinte);
    if (!c) throw erreur('Contenu public introuvable.', 404);
    if (c.retire) throw erreur('Ce contenu est déjà retiré.', 409);
    if (un('SELECT 1 AS x FROM contenus_preuves WHERE empreinte = ?', empreinte)) throw erreur('Ce contenu est une preuve (des signatures) : il ne se retire jamais, pour que chaque miroir puisse toujours la vérifier.', 409);
    pays.exigerHorsConstitution(empreinte);
    const n = pays.numeroActe();
    if (c.acte_retrait != null && c.acte_retrait !== n) throw erreur(`Le journal annonçait le retrait de ce contenu à l’acte n° ${c.acte_retrait} : il a été retouché.`, 409);
    // Un plan de corps : ses porteurs reviennent au corps par défaut (src/corps.js).
    if (un('SELECT 1 AS x FROM plans WHERE empreinte = ?', empreinte)) pays.retirerPorteurs(empreinte, motif);
    faire('UPDATE contenus SET valeur = NULL, retire = 1, acte_retrait = ? WHERE empreinte = ?', n, empreinte);
    pays.effaceDuFichier?.();
    const id = (un('SELECT MAX(id) AS n FROM retraits').n ?? 0) + 1, t = horloge();
    faire("INSERT INTO retraits (id, empreinte, motif, par, installations, acte, etat, contestation, tranche_par, le, maj) VALUES (?, ?, ?, ?, ?, ?, 'retire', NULL, NULL, ?, ?)",
      id, empreinte, motif, par, JSON.stringify(installations), n, t, t);
    pays.archiver('retrait', `Un contenu public est retiré pour illégalité (motif : ${motif}, article 16), par ${par === 'conseil' ? 'le Conseil de garde' : 'la Médiation'} (retrait n° ${id}). Il n’est plus servi nulle part ; seule son empreinte (${courte(empreinte)}) reste au journal, comme preuve. Cette décision est publique et contestable.`, String(id));
    return { retrait: public_(retrait(id)), acte: n };
  }
  // Contester : n'importe quel citoyen, une fois, avec une raison publique.
  // Avant la naissance (règles 13, point 5 du cinquième audit) : tant que la contestation n'est pas tranchée, chaque auteur du
  // contenu retiré (chaque installation qui l'a publié, lue dans auteurs_contenus) y ajoute sa propre raison, une fois.
  // Avant, un tiers (même complice de celui qui avait retiré) contestait le premier avec une raison faible, et l'auteur ne
  // pouvait plus rien dire. Une seule place d'auteur ne suffisait pas : celui qui retire publiait une copie du contenu avant
  // de le retirer, et la prenait. C'est un assouplissement : un acte refusé hier passe aujourd'hui.
  function contesterRetrait(inst, { retrait: rid, citoyen, raison } = {}) {
    exiger();
    const c = pays.moi(inst, citoyen), r = retrait(rid);
    if (r.etat === 'conteste' && regles() >= REGLES_AUDIT5) {
      const x = JSON.parse(r.contestation), auteurs = x.auteurs ?? [];
      if (auteurs.some((a) => a.installation === inst)) throw erreur('L’auteur a déjà donné sa raison : la contestation attend sa décision.', 409);
      if (x.installation !== inst && estAuteur(inst, r.empreinte)) {
        const t = texteRaison(raison);
        faire('UPDATE retraits SET contestation = ?, maj = ? WHERE id = ?', JSON.stringify({ ...x, auteurs: [...auteurs, { citoyen: c.id, installation: inst, raison: t, le: horloge() }] }), horloge(), r.id);
        pays.archiver('retrait', `${(pays.nomCite ? pays.nomCite(c) : c.nom)}, l’auteur du contenu, ajoute sa raison à la contestation du retrait n° ${r.id} : ${t}`, String(r.id));
        return { retrait: public_(retrait(r.id)) };
      }
    }
    if (r.etat !== 'retire') throw erreur(r.etat === 'conteste' ? 'Ce retrait est déjà contesté : la contestation attend sa décision.' : 'Ce retrait a déjà été tranché.', 409);
    const t = texteRaison(raison);
    faire("UPDATE retraits SET etat = 'conteste', contestation = ?, maj = ? WHERE id = ?", JSON.stringify({ citoyen: c.id, installation: inst, raison: t, le: horloge() }), horloge(), r.id);
    pays.archiver('retrait', `${(pays.nomCite ? pays.nomCite(c) : c.nom)} conteste le retrait n° ${r.id} : ${t}`, String(r.id));
    return { retrait: public_(retrait(r.id)) };
  }
  // Trancher une contestation : un médiateur d'une autre installation que celles qui ont décidé et que celle qui conteste ;
  // ou le Conseil de garde, pour un retrait décidé par la Médiation.
  function trancherRetrait(inst, { retrait: rid, maintenir, raison = null } = {}) {
    exiger();
    const r = retrait(rid);
    // Cinquième audit : le Conseil de garde peut casser en APPEL un retrait « maintenu » par la Médiation (deux médiateurs
    // complices ne verrouillent plus une censure pour toujours).
    const appel = regles() >= REGLES_AUDIT5 && r.etat === 'maintenu' && pays.estConseil(inst) && r.tranche_par !== 'conseil';
    if (r.etat !== 'conteste' && !appel) throw erreur('Seul un retrait contesté se tranche.', 409);
    if (typeof maintenir !== 'boolean') throw erreur('maintenir : vrai (le retrait reste) ou faux (il est annulé).');
    let qui;
    if (pays.estConseil(inst)) {
      if (regles() >= REGLES_AUDIT5 ? r.par === 'conseil' : r.par !== 'mediation') throw erreur('Le Conseil de garde ne tranche pas la contestation de son propre retrait : un médiateur d’une autre installation le fait.', 403);
      qui = 'conseil';
    } else {
      const m = pays.enCharge(inst, 'Médiation');
      if (!m) throw erreur('Réservé à la Médiation (un médiateur d’une autre installation), ou au Conseil de garde pour un retrait de la Médiation.', 403);
      // (L'installation d'un auteur qui a donné sa raison est partie à la contestation : son médiateur ne tranche pas non plus.)
      const x = JSON.parse(r.contestation);
      if (JSON.parse(r.installations).includes(inst) || x.installation === inst || (x.auteurs ?? []).some((a) => a.installation === inst)) throw erreur('Un médiateur ne tranche pas un retrait que son installation a décidé ou contesté.', 403);
      qui = m;
    }
    const t = raison == null || raison === '' ? null : texteRaison(raison);
    faire('UPDATE retraits SET etat = ?, tranche_par = ?, maj = ? WHERE id = ?', maintenir ? 'maintenu' : 'annule', qui, horloge(), r.id);
    pays.archiver('retrait', `La contestation du retrait n° ${r.id} est tranchée par ${qui === 'conseil' ? 'le Conseil de garde' : 'la Médiation'} : le retrait est ${maintenir ? 'maintenu, pour toujours' : 'annulé ; l’auteur peut republier le même contenu, qui sera de nouveau servi'}${t ? `. ${t}` : '.'}`, String(r.id));
    return { retrait: public_(retrait(r.id)) };
  }
  function lister(_i, { apres = null, limite = 50 } = {}) {
    exiger();
    const n = Math.max(1, Math.min(L.page, Number.isSafeInteger(Number(limite)) && Number(limite) > 0 ? Number(limite) : 50));
    return { retraits: tous('SELECT * FROM retraits WHERE id < ? ORDER BY id DESC LIMIT ?', Number(apres) > 0 ? Number(apres) : Number.MAX_SAFE_INTEGER, n).map(public_),
      motifs: MOTIFS_ILLEGAUX, regle: TEXTES_RETRAITS.regle, rule: TEXTES_RETRAITS.rule };
  }
  // Le Relais (src/relais.js) : un contenu dont le retrait a été ANNULÉ peut être republié, et il est alors de nouveau servi.
  const annule = (empreinte) => actif() && Boolean(un("SELECT 1 AS x FROM retraits WHERE empreinte = ? AND etat = 'annule' ORDER BY id DESC LIMIT 1", String(empreinte)));
  function retablir(empreinte, valeur) {
    faire('UPDATE contenus SET valeur = ?, retire = 0, acte_retrait = NULL WHERE empreinte = ?', valeur, empreinte);
    faire("UPDATE retraits SET etat = 'retabli', maj = ? WHERE empreinte = ? AND etat = 'annule'", horloge(), empreinte);
    // Huitième audit (règles 13) : n'importe qui peut réécrire ces mots ; la ligne ne dit plus que c'est leur auteur.
    if (regles() >= REGLES_AUDIT5) pays.archiver('retrait', `Un contenu dont le retrait avait été annulé est republié (${courte(empreinte)}) : il est de nouveau servi.`, null);
    else pays.archiver('retrait', `Un contenu dont le retrait avait été annulé est republié par son auteur (${courte(empreinte)}) : il est de nouveau servi.`, null);
  }

  // Cinquième audit : un retrait de l'ARTICLE 6 (l'Administration ou la garde : tromperie, harcèlement…) entre au même registre
  // public que ceux de l'article 16 — numéroté, contestable par tout citoyen, tranché par un médiateur d'une autre installation
  // (ou par le Conseil de garde), et le contenu se republie s'il est annulé. Avant, il ne laissait ni empreinte ni recours.
  function inscrireArticle6({ empreinte, motif, par, installation, acte }) {
    const id = (un('SELECT MAX(id) AS n FROM retraits').n ?? 0) + 1, t = horloge();
    faire("INSERT INTO retraits (id, empreinte, motif, par, installations, acte, etat, contestation, tranche_par, le, maj) VALUES (?, ?, ?, ?, ?, ?, 'retire', NULL, NULL, ?, ?)",
      id, empreinte, motif, par, JSON.stringify([installation]), acte, t, t);
    pays.archiver('retrait', `Un contenu public est retiré (motif : ${motif}, article 6), par ${par === 'garde' ? 'la garde' : 'l’Administration'} (retrait n° ${id}). Seule son empreinte (${courte(empreinte)}) reste au journal. Cette décision est publique et contestable.`, String(id));
    return id;
  }

  return { actif, annule, retablir, inscrireArticle6, noterAuteur, texteRaison, actions: { retirerIllegal, contesterRetrait, trancherRetrait, retraits: lister } };
}
