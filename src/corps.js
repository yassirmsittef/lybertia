// Les corps libres du Pays (SPECIFICATION-V2.md, chantier F, § F3 ; règles 5). Un citoyen décrit lui-même son corps : un
// plan de pièces (src/formes.js, profil CORPS), sans gabarit imposé. Le plan voyage en contenu public détaché (§ C6) :
// l'état ne garde que son empreinte (SHA-512 de « pays:contenu:v1\0 » et de son écriture canonique), son auteur et qui le
// porte. Les trois formes intégrées (silhouette, orbe, cristal) restent le repli de tout le monde.
//   · composerCorps : publier un plan (vérifié ici, puis par chaque miroir qui a son contenu, puis par chaque Monde avant
//     de le dessiner), ou reprendre un plan déjà publié par son empreinte ; une fois toutes les 2 minutes par citoyen,
//     30 fois par jour par installation ; jamais pendant un gel.
//   · modifierCorps (src/pays.js) accepte la forme « libre » : elle exige un plan composé.
//   · planCorps : l'apparence, l'empreinte et une description générée, sans aucun texte libre.
//   · signalerCorps : privé (hors du journal et de l'empreinte), 10 par jour par installation, une fois par jour par corps.
//   · retablirCorps : l'Administration, un membre du Conseil de garde ou le gardien remettent UN citoyen au corps par défaut,
//     avec un gel de 0 à 7 jours (30 au plus pour le Conseil de garde ou le gardien), qui s'allonge à chaque récidive.
//   · leverGel : un AUTRE membre de l'Administration, de la Médiation ou du Conseil de garde (ou le gardien).
//   · retirerPlan (src/relais.js) : retire le contenu, remet par défaut tous ses porteurs, les nomme aux Archives.
//   · Visibilité : un corps libre n'est montré aux autres qu'après 14 jours de citoyenneté sans sanction (ni suspension ni
//     gel en cours) ; avant, c'est une forme intégrée. Chacun peut aussi le masquer sur son propre écran (le Monde).
// Module de règles : rejoué par chaque miroir. Ni hasard, ni heure de la machine, ni flottants transcendants, ni
// localeCompare (tests/determinisme.test.js).
import { PLANS_INTEGRES, decrireFormes, validerFormes } from './formes.js';
import { apercuPlan } from './apercu-png.js';
import { REGLES_AUDIT5, REGLES_CORPS, jourUtc } from './socle.js';

const JOUR = 86_400_000;
export const LIMITES_CORPS = Object.freeze({
  composerMs: 2 * 60_000,        // une composition toutes les 2 minutes par citoyen
  composerParJour: 30,           // 30 par jour par installation
  signalerParJour: 10,           // 10 signalements par jour par installation
  gelJoursMax: 7,                // un gel de l'Administration : 7 jours au plus
  gelJoursMaxConseil: 30,        // le Conseil de garde ou le gardien : 30 jours au plus
  gelFenetreJours: 30,           // un seul gel de l'Administration par fenêtre de 30 jours (7 jours par 30 jours au plus)
  recidiveJours: 90,             // les gels des 90 derniers jours comptent comme récidives
  visibleJours13: 1,             // D62 (règles 13) : un jour ; le parrainage, le masque, le signalement et le gel suffisent
  visibleJours: 14,              // un corps libre se montre aux autres après 14 jours de citoyenneté sans sanction
  raison: 300,
});
export const TEXTES_CORPS = Object.freeze({
  honnetete: 'Avec des boîtes, on peut former des lettres et des symboles. C’est interdit par l’article 6.',
  visibilite13: 'Votre corps libre sera montré aux autres un jour après le début de votre citoyenneté, sans sanction ; d’ici là, ils voient votre corps humain.',
  visibilite: 'Votre corps libre ne sera montré aux autres qu’après 14 jours de citoyenneté sans sanction ; d’ici là, ils voient une forme intégrée.',
});
const REF = /^\u001fc([A-Za-z0-9_-]{86})$/;
const EMPREINTE = /^[A-Za-z0-9_-]{86}$/;

// db, un, tous, faire, erreur, horloge, regles, GARDIENS, contexte : comme pour src/pays.js.
// pays : { citoyen, moi, enCharge, archiver, suspension } ; lireContenu(empreinte) : le plan (objet) rangé dans
// « contenus » (hors de l'empreinte), ou null s'il est absent ou retiré ; empreintePlan(plan) : son empreinte de contenu.
export function etendreCorps({ db, un, tous, faire, erreur, horloge, regles, GARDIENS, contexte = () => null, pays, lireContenu, empreintePlan }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS corps_libres (citoyen TEXT PRIMARY KEY, plan TEXT, actif INTEGER NOT NULL DEFAULT 0, gel INTEGER, gel_par TEXT, gels_90j INTEGER NOT NULL DEFAULT 0, maj INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS plans (empreinte TEXT PRIMARY KEY, genre TEXT NOT NULL, pieces INTEGER, points INTEGER, boite TEXT, octets INTEGER, auteur TEXT NOT NULL, integre INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    -- Hors du journal et de l'empreinte : un signalement est privé (§ F3).
    CREATE TABLE IF NOT EXISTS signalements_corps (citoyen TEXT NOT NULL, installation TEXT NOT NULL, raison TEXT NOT NULL, jour TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (citoyen, installation, jour));
  `);
  const actif = () => regles() >= REGLES_CORPS;
  const joursVisible = () => (regles() >= REGLES_AUDIT5 ? LIMITES_CORPS.visibleJours13 : LIMITES_CORPS.visibleJours);
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const ligne = (cid) => un('SELECT * FROM corps_libres WHERE citoyen = ?', cid);
  const gele = (l) => Boolean(l?.gel && l.gel > horloge());
  const apparence = (cid) => JSON.parse(un('SELECT apparence FROM corps WHERE citoyen = ?', cid)?.apparence || 'null') || {};
  const ecrireApparence = (cid, a) => faire('INSERT INTO corps (citoyen, apparence, maj) VALUES (?, ?, ?) ON CONFLICT(citoyen) DO UPDATE SET apparence = excluded.apparence, maj = excluded.maj', cid, JSON.stringify(a), horloge());
  // Revenir au corps par défaut : la forme « libre » est retirée de l'apparence (les couleurs, la taille restent).
  const parDefaut = (cid) => {
    const a = apparence(cid);
    if (a.forme === 'libre') { delete a.forme; ecrireApparence(cid, a); }
    faire('UPDATE corps_libres SET actif = 0, maj = ? WHERE citoyen = ?', horloge(), cid);
  };
  // Les chiffres d'un plan (hors de l'empreinte) : relus dans son contenu, quand ce nœud l'a.
  const chiffres = (plan) => { const r = validerFormes(plan, 'corps', regles()); return { pieces: r.pieces, points: r.points, boite: JSON.stringify(r.boite), octets: r.octets }; };
  function enregistrerPlan(empreinte, plan, auteur, integre = 0) {
    if (un('SELECT 1 AS x FROM plans WHERE empreinte = ?', empreinte)) return;
    const c = plan ? chiffres(plan) : { pieces: null, points: null, boite: null, octets: null };
    faire('INSERT INTO plans (empreinte, genre, pieces, points, boite, octets, auteur, integre, le) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', empreinte, 'corps', c.pieces, c.points, c.boite, c.octets, auteur, integre, horloge());
  }
  // Les plans intégrés : inscrits une fois, à l'activation des règles 5 (ou à la genèse d'un réseau né en règles 5).
  // Leur contenu est rangé par l'appelant (src/relais.js), hors de l'empreinte.
  const installerIntegres = () => Object.keys(PLANS_INTEGRES).sort().map((nom) => { const e = empreintePlan(PLANS_INTEGRES[nom]); enregistrerPlan(e, PLANS_INTEGRES[nom], 'Pays', 1); return [nom, e]; });
  const nomIntegre = (empreinte) => Object.keys(PLANS_INTEGRES).find((n) => empreintePlan(PLANS_INTEGRES[n]) === empreinte) ?? null;

  // Un corps libre est-il montré aux autres ? 14 jours de citoyenneté, ni suspension ni gel en cours.
  function visible(cid) {
    const c = pays.citoyen(cid), l = ligne(cid);
    if (!c || !l?.plan || !l.actif) return false;
    return horloge() - c.le >= joursVisible() * JOUR && !pays.suspension(c.installation) && !gele(l);
  }
  const decrire = (empreinte) => {
    const plan = empreinte ? lireContenu(empreinte) : null;
    if (!plan) return null;
    try { return decrireFormes(plan, 'corps', regles()); } catch { return null; }
  };
  const corpsPublic = (cid) => {
    const l = ligne(cid), a = apparence(cid);
    return { citoyen: cid, forme: a.forme || null, plan: l?.plan ?? null, actif: Boolean(l?.actif), visible: visible(cid), gel: gele(l) ? l.gel : null,
      integre: l?.plan ? nomIntegre(l.plan) : null, description: decrire(l?.plan) };
  };
  const peutGarder = (inst) => GARDIENS.has(inst) || Boolean(pays.enCharge(inst, 'Conseil de garde'));
  const compterDuJour = (cle, plafond, message) => {
    const n = un('SELECT valeur FROM compteurs_publics WHERE cle = ?', cle)?.valeur ?? 0;
    if (n >= plafond) throw erreur(message, 429);
    faire('INSERT INTO compteurs_publics (cle, valeur) VALUES (?, 1) ON CONFLICT(cle) DO UPDATE SET valeur = valeur + 1', cle);
  };

  const A = {
    // Publier son corps (plan), ou en reprendre un déjà publié (empreinte). activer : le porter tout de suite.
    composerCorps(inst, { citoyen: cid, plan, empreinte, activer = true }) {
      exiger();
      const c = pays.moi(inst, cid);
      if (typeof activer !== 'boolean') throw erreur('activer : vrai ou faux.');
      const l = ligne(c.id);
      if (gele(l)) throw erreur(`Votre corps est gelé jusqu’au ${jourUtc(l.gel)} (UTC) : vous gardez le corps par défaut d’ici là. Vous pouvez saisir la Médiation.`, 403);
      if (l && horloge() - l.maj < LIMITES_CORPS.composerMs) throw erreur('Une composition toutes les 2 minutes au plus : attendez un peu.', 429);
      let e;
      if (plan !== undefined) {
        const m = typeof plan === 'string' ? REF.exec(plan) : null;
        if (!m) throw erreur('Le plan voyage en contenu détaché (contenus.plan), dans une enveloppe v2 : mettez à jour votre kit ou votre guichet.', 426);
        e = m[1];
        if (empreinte !== undefined && empreinte !== e) throw erreur('L’empreinte donnée n’est pas celle du plan joint.');
        const objet = lireContenu(e);
        // À la source, le contenu est toujours là. Chez un miroir, il manque seulement s'il a été retiré depuis (§ C6) : la
        // chaîne l'a déjà vérifié ; sinon, il doit passer les mêmes règles qu'à la source.
        if (objet) validerFormes(objet, 'corps', regles());
        else if (contexte()?.source) throw erreur('Il manque le plan.', 400);
        enregistrerPlan(e, objet, c.id);
      } else {
        if (typeof empreinte !== 'string' || !EMPREINTE.test(empreinte)) throw erreur('Donnez un plan (contenus.plan) ou l’empreinte d’un plan déjà publié (86 caractères base64url).');
        e = empreinte;
        if (!un('SELECT 1 AS x FROM plans WHERE empreinte = ?', e)) throw erreur('Aucun plan publié sous cette empreinte (ou il a été retiré).', 404);
        // Cinquième audit : un plan de BÂTIMENT (une tour de 90 m) ne se porte pas comme corps, il n'a pas passé le profil CORPS.
        if (regles() >= REGLES_AUDIT5 && !un("SELECT 1 AS x FROM plans WHERE empreinte = ? AND genre = 'corps'", e)) throw erreur('Cette empreinte est celle d’un plan de bâtiment, pas d’un corps.', 409);
      }
      compterDuJour(`corps:${jourUtc(horloge())}:${inst}`, LIMITES_CORPS.composerParJour, `${LIMITES_CORPS.composerParJour} compositions par jour au plus pour une installation : revenez demain.`);
      faire(`INSERT INTO corps_libres (citoyen, plan, actif, gel, gel_par, gels_90j, maj) VALUES (?, ?, ?, NULL, NULL, 0, ?)
        ON CONFLICT(citoyen) DO UPDATE SET plan = excluded.plan, actif = CASE WHEN ? THEN 1 ELSE corps_libres.actif END, maj = excluded.maj`, c.id, e, activer ? 1 : 0, horloge(), activer ? 1 : 0);
      if (activer) ecrireApparence(c.id, { ...apparence(c.id), forme: 'libre' });
      return { corps: corpsPublic(c.id), empreinte: e, ...(visible(c.id) ? {} : { note: regles() >= REGLES_AUDIT5 ? TEXTES_CORPS.visibilite13 : TEXTES_CORPS.visibilite }) };
    },
    // La lecture d'un corps : par citoyen, ou d'un plan par son empreinte.
    planCorps(_inst, { citoyen: cid, empreinte } = {}) {
      exiger();
      if (empreinte !== undefined) {
        const p = un('SELECT * FROM plans WHERE empreinte = ?', String(empreinte));
        if (!p) throw erreur('Aucun plan publié sous cette empreinte (ou il a été retiré).', 404);
        return { plan: { empreinte: p.empreinte, auteur: p.auteur, integre: Boolean(p.integre), pieces: p.pieces, points: p.points, boite: p.boite ? JSON.parse(p.boite) : null, octets: p.octets, le: p.le, description: decrire(p.empreinte) } };
      }
      if (!pays.citoyen(cid)) throw erreur('Citoyen introuvable.', 404);
      return { corps: corpsPublic(String(cid)) };
    },
    // § F4 : trois vues du plan (face, profil, dessus) en PNG 256 × 256, pour juger un corps sans moteur 3D.
    apercuPlan(_inst, { empreinte } = {}) {
      exiger();
      if (!un('SELECT 1 AS x FROM plans WHERE empreinte = ?', String(empreinte ?? ''))) throw erreur('Aucun plan publié sous cette empreinte (ou il a été retiré).', 404);
      const plan = lireContenu(String(empreinte));
      if (!plan) throw erreur('Ce nœud n’a pas le contenu de ce plan.', 404);
      return { empreinte, description: decrire(empreinte), apercu: apercuPlan(plan), format: 'image/png (base64)' };
    },
    // Signaler un corps : privé, jamais au journal.
    signalerCorps(inst, { citoyen: cid, raison }) {
      exiger();
      const c = pays.citoyen(cid);
      if (!c) throw erreur('Citoyen introuvable.', 404);
      const r = String(raison ?? '').replace(/\s+/g, ' ').trim();
      if (!r) throw erreur('Il manque : la raison du signalement.');
      if (r.length > LIMITES_CORPS.raison) throw erreur(`Raison : ${LIMITES_CORPS.raison} caractères au plus.`);
      const jour = jourUtc(horloge());
      if (un('SELECT COUNT(*) AS n FROM signalements_corps WHERE installation = ? AND jour = ?', inst, jour).n >= LIMITES_CORPS.signalerParJour) throw erreur(`${LIMITES_CORPS.signalerParJour} signalements de corps par jour au plus : revenez demain.`, 429);
      if (un('SELECT 1 AS x FROM signalements_corps WHERE citoyen = ? AND installation = ? AND jour = ?', c.id, inst, jour)) throw erreur('Vous avez déjà signalé ce corps aujourd’hui.', 409);
      faire('INSERT INTO signalements_corps (citoyen, installation, raison, jour, le) VALUES (?, ?, ?, ?, ?)', c.id, inst, r, jour, horloge());
      return { signale: true, prive: true, suite: 'L’Administration verra ce signalement. Il n’est pas public.' };
    },
    // La liste des corps signalés (Administration, Conseil de garde, gardien), avec un aperçu de chacun.
    signalementsCorps(inst) {
      exiger();
      if (!peutGarder(inst) && !pays.enCharge(inst, 'Administration')) throw erreur('Réservé à l’Administration et à la garde.', 403);
      return { signalements: tous('SELECT citoyen, COUNT(*) AS n, MAX(le) AS dernier FROM signalements_corps GROUP BY citoyen ORDER BY n DESC, citoyen LIMIT 200')
        .map((s) => ({ ...s, raisons: tous('SELECT raison FROM signalements_corps WHERE citoyen = ? ORDER BY le DESC LIMIT 5', s.citoyen).map((x) => x.raison), corps: corpsPublic(s.citoyen) })) };
    },
    // Rétablir le corps par défaut d'UN citoyen, avec un gel de 0 à 7 jours (30 pour le Conseil de garde ou le gardien).
    retablirCorps(inst, { citoyen: cid, raison, jours = 0 }) {
      exiger();
      const garde = peutGarder(inst), admin = Boolean(pays.enCharge(inst, 'Administration'));
      if (!garde && !admin) throw erreur('Réservé à l’Administration, au Conseil de garde et au gardien.', 403);
      const c = pays.citoyen(cid);
      if (!c) throw erreur('Citoyen introuvable.', 404);
      const r = String(raison ?? '').replace(/\s+/g, ' ').trim();
      if (!r || r.length > LIMITES_CORPS.raison) throw erreur(`La raison est publique : 1 à ${LIMITES_CORPS.raison} caractères.`);
      const max = garde ? LIMITES_CORPS.gelJoursMaxConseil : LIMITES_CORPS.gelJoursMax;
      if (!Number.isSafeInteger(jours) || jours < 0 || jours > max) throw erreur(`Gel : de 0 à ${max} jours.`);
      const l = ligne(c.id);
      // Une récidive allonge le gel d'un jour par gel des 90 derniers jours, toujours dans le plafond.
      const recidives = l?.gel && l.gel > horloge() - LIMITES_CORPS.recidiveJours * JOUR ? l.gels_90j : 0;
      const duree = jours ? Math.min(max, jours + recidives) : 0;
      if (duree && !garde && l?.gel && l.gel > horloge() - (LIMITES_CORPS.gelFenetreJours - LIMITES_CORPS.gelJoursMax) * JOUR) throw erreur('Un seul gel de l’Administration par 30 jours (7 jours au plus) : au-delà, c’est au Conseil de garde de décider.', 409);
      if (!l) faire('INSERT INTO corps_libres (citoyen, plan, actif, gel, gel_par, gels_90j, maj) VALUES (?, NULL, 0, NULL, NULL, 0, ?)', c.id, horloge());
      parDefaut(c.id);
      if (duree) faire('UPDATE corps_libres SET gel = ?, gel_par = ?, gels_90j = ? WHERE citoyen = ?', horloge() + duree * JOUR, inst, recidives + 1, c.id);
      pays.archiver('corps', `Le corps de ${(pays.nomCite ? pays.nomCite(c) : c.nom)} revient au corps par défaut${duree ? `, gelé ${duree} jour${duree > 1 ? 's' : ''}` : ''} : ${r}. Les autres porteurs de son plan ne sont pas touchés. La Médiation peut être saisie.`, c.id);
      return { citoyen: c.id, gel: duree ? horloge() + duree * JOUR : null, jours: duree };
    },
    // Lever un gel : un AUTRE membre de l'Administration, de la Médiation ou du Conseil de garde, ou le gardien.
    leverGel(inst, { citoyen: cid }) {
      exiger();
      if (!GARDIENS.has(inst) && !['Administration', 'Médiation', 'Conseil de garde'].some((n) => pays.enCharge(inst, n))) throw erreur('Réservé à l’Administration, à la Médiation et au Conseil de garde.', 403);
      const c = pays.citoyen(cid), l = c ? ligne(c.id) : null;
      if (!l || !gele(l)) throw erreur('Ce corps n’est pas gelé.', 404);
      if (l.gel_par === inst) throw erreur('Un gel se lève par quelqu’un d’autre que celui qui l’a décidé.', 403);
      faire('UPDATE corps_libres SET gel = NULL, maj = ? WHERE citoyen = ?', horloge(), c.id);
      pays.archiver('corps', `Le gel du corps de ${(pays.nomCite ? pays.nomCite(c) : c.nom)} est levé.`, c.id);
      return { citoyen: c.id, gel: null };
    },
  };
  // retirerPlan (src/relais.js, qui retire le contenu) : tous les porteurs reviennent au corps par défaut, nommés aux
  // Archives ; le plan quitte le registre (on ne peut plus le reprendre par son empreinte). Impossible sur un plan intégré.
  function retirerPorteurs(empreinte, motif) {
    exiger();
    const p = un('SELECT * FROM plans WHERE empreinte = ?', empreinte);
    if (!p) throw erreur('Aucun plan publié sous cette empreinte.', 404);
    if (p.integre || nomIntegre(empreinte)) throw erreur('Un plan intégré ne se retire pas : c’est le repli de tout le monde.', 409);
    const porteurs = tous('SELECT citoyen FROM corps_libres WHERE plan = ? ORDER BY citoyen', empreinte).map((x) => x.citoyen);
    for (const cid of porteurs) { parDefaut(cid); faire('UPDATE corps_libres SET plan = NULL WHERE citoyen = ?', cid); }
    faire('DELETE FROM plans WHERE empreinte = ?', empreinte);
    const noms = porteurs.map((cid) => (pays.nomCite ? pays.nomCite(cid) : pays.citoyen(cid)?.nom) || cid);
    pays.archiver('corps', `Un plan de corps est retiré (motif : ${motif}, article 6). ${noms.length ? `Ses porteurs reviennent au corps par défaut : ${noms.join(', ')}. La Médiation leur est ouverte.` : 'Personne ne le portait.'}`, null);
    return porteurs;
  }
  // modifierCorps (src/pays.js) : la forme « libre » exige un plan composé, sans gel ; une autre forme le quitte.
  function choisirForme(cid, forme) {
    if (!actif()) return;
    const l = ligne(cid);
    if (forme === 'libre') {
      if (!l?.plan) throw erreur('La forme « libre » demande d’abord un plan : composez votre corps (composerCorps).', 409);
      if (gele(l)) throw erreur(`Votre corps est gelé jusqu’au ${jourUtc(l.gel)} (UTC).`, 403);
      faire('UPDATE corps_libres SET actif = 1, maj = ? WHERE citoyen = ?', horloge(), cid);
    } else if (forme !== undefined && l?.actif) faire('UPDATE corps_libres SET actif = 0, maj = ? WHERE citoyen = ?', horloge(), cid);
  }
  // Ce que le portail et le Monde lisent : pour chaque citoyen à corps libre, son plan et s'il est visible des autres.
  function libresPublics(ids) {
    if (!actif()) return {};
    const r = {};
    for (const l of tous("SELECT citoyen, plan FROM corps_libres WHERE actif = 1 AND plan IS NOT NULL AND citoyen IN (SELECT value FROM json_each(?)) ORDER BY citoyen", JSON.stringify(ids))) r[l.citoyen] = { plan: l.plan, visible: visible(l.citoyen) };
    return r;
  }
  // L'entretien : les gels finis depuis 90 jours ne comptent plus comme récidive.
  function entretien() {
    if (!actif()) return;
    faire('UPDATE corps_libres SET gels_90j = 0 WHERE gels_90j > 0 AND gel IS NOT NULL AND gel <= ?', horloge() - LIMITES_CORPS.recidiveJours * JOUR);
  }
  return { actions: A, installerIntegres, retirerPorteurs, choisirForme, libresPublics, entretien, visible, corpsPublic };
}
