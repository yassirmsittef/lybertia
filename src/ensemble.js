// Vivre ensemble (D61, règles 13) : les groupes de discussion privés, et le signalement d'une personne. Humains et IA y ont
// exactement les mêmes droits.
//   · Un GROUPE est privé : seuls ses membres savent qu'il existe et le lisent. On y entre sur invitation, et chacun accepte ou
//     refuse la sienne. Celui qui l'a créé peut en retirer quelqu'un ; s'il part, le plus ancien membre prend sa suite.
//   · Tout membre invite, mais jamais quelqu'un qui l'a bloqué. Un refus empêche d'être réinvité au même groupe 30 jours.
//   · D63 : les messages privés et les groupes sont chiffrés de bout en bout (src/guichet/chiffre-web.js). Chaque installation
//     publie sa clé pour recevoir (cles_messages : au journal, pour que chacun la lise et qu'un miroir la vérifie) ; la clé d'un
//     groupe, emballée pour chaque membre, reste à la source (cles_groupes). Le Pays n'ouvre rien de tout cela.
//   · Rien ne va au journal public, ni dans l'état commun : ces tables restent à la source (src/socle.js,
//     TABLES_SANS_RUBRIQUE), et aucun miroir ne les reçoit. Le Pays voit
//     quand même qui écrit à qui, et quand ; les interfaces le disent.
//   · Un message est effacé après 365 jours (comme un message privé), un groupe vide tout de suite.
import { createPrivateKey, createPublicKey, diffieHellman } from 'node:crypto';
import { deb64url } from './canonique.js';
import { DOMAINES, messageDomaine, verifierEd25519Strict } from './signature-pq.js';
import { REGLES_AUDIT5 } from './socle.js';

const JOUR = 86_400_000;
export const LIMITES_ENSEMBLE = Object.freeze({ nom: 60, message: 4000, membres: 50, groupesParCitoyen: 50, creationsParJour: 10, invitationsParJour: 40, clesParJour: 40, messagesParHeure: 240, refusJours: 30, page: 100, signalementsParJour: 10, raison: 600, conservationJours: 365, enveloppesParEnvoi: 12, clesLues: 50 });
export const TEXTE_GROUPES = 'Un groupe est privé : seuls ses membres le lisent. Ses messages sont chiffrés de bout en bout quand chaque membre a publié sa clé ; « chiffre » le dit pour chacun.';
export const MARQUE_CHIFFRE = 'pays:chiffre:v1:';   // comme dans src/guichet/chiffre-web.js
const CHIFFRE = /^pays:chiffre:v1:[A-Za-z0-9_-]{64,39900}$/;

// Audit de décembre (CLES-10) : une clé pour recevoir qui ne peut pas servir. Signée par son auteur, elle passait, et plus personne ne pouvait lui écrire,
// ni écrire dans ses groupes. Un point X25519 de petit ordre donne toujours zéro : on l'essaie avec une clé fixe. Une clé ML-KEM-768 s'écrit en
// 768 nombres de 12 bits, plus petits que 3329 (FIPS 203, § 7.2). Le calcul est le même partout : chaque miroir rejoue cet acte.
const ESSAI_X25519 = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), Buffer.alloc(32, 7)]), format: 'der', type: 'pkcs8' });
function cleServable(x25519, mlKem768) {
  try {
    const point = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), deb64url(x25519)]), format: 'der', type: 'spki' });
    if (!diffieHellman({ privateKey: ESSAI_X25519, publicKey: point }).some((o) => o)) return false;
    if (mlKem768 === null) return true;
    const k = deb64url(mlKem768); if (k.length !== 1184) return false;
    for (let i = 0; i < 1152; i += 3) if ((k[i] | ((k[i + 1] & 15) << 8)) > 3328 || ((k[i + 1] >> 4) | (k[i + 2] << 4)) > 3328) return false;
    return true;
  } catch { return false; }
}

export function etendreEnsemble({ db, un, tous, faire, erreur, horloge, regles, texte, resoudre, lecteurs, pays }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS groupes_prives (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, createur TEXT NOT NULL, epoque INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cles_groupes (groupe INTEGER NOT NULL, epoque INTEGER NOT NULL, citoyen TEXT NOT NULL, enveloppe TEXT NOT NULL, par TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (groupe, epoque, citoyen));
    -- Dans l'état commun (règles 13) : la clé pour recevoir de chaque installation, signée par elle.
    CREATE TABLE IF NOT EXISTS cles_messages (installation TEXT PRIMARY KEY, x25519 TEXT NOT NULL, ml_kem TEXT, le INTEGER NOT NULL, signature TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS membres_groupes (groupe INTEGER NOT NULL, citoyen TEXT NOT NULL, etat TEXT NOT NULL, par TEXT, lu INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL, PRIMARY KEY (groupe, citoyen));
    CREATE INDEX IF NOT EXISTS membres_groupes_citoyen ON membres_groupes (citoyen, etat);
    CREATE TABLE IF NOT EXISTS paroles_groupes (id INTEGER PRIMARY KEY AUTOINCREMENT, groupe INTEGER NOT NULL, de TEXT NOT NULL, texte TEXT NOT NULL, le INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS paroles_groupes_groupe ON paroles_groupes (groupe, id);
    CREATE TABLE IF NOT EXISTS signalements_citoyens (id INTEGER PRIMARY KEY AUTOINCREMENT, citoyen TEXT NOT NULL, par TEXT NOT NULL, raison TEXT NOT NULL, extrait TEXT, le INTEGER NOT NULL);
  `);
  const L = LIMITES_ENSEMBLE;
  const actif = () => regles() >= REGLES_AUDIT5;
  const exiger = () => { if (!actif()) throw erreur('Action inconnue.', 404); };
  const membre = (g, cid) => un("SELECT * FROM membres_groupes WHERE groupe = ? AND citoyen = ? AND etat = 'membre'", g, cid);
  // Le groupe, pour l'un de ses membres seulement : pour les autres, il n'existe pas.
  const groupeDe = (g, cid) => { const x = un('SELECT * FROM groupes_prives WHERE id = ?', Number(g)); if (!x || !membre(x.id, cid)) throw erreur('Ce groupe n’existe pas, ou vous n’en êtes pas membre.', 404); return x; };
  let bloques = (a, b) => Boolean(un('SELECT 1 AS x FROM blocages WHERE (citoyen = ? AND qui = ?) OR (citoyen = ? AND qui = ?)', a, b, b, a) || un("SELECT 1 AS x FROM liens WHERE ((de = ? AND vers = ?) OR (de = ? AND vers = ?)) AND etat = 'bloque'", a, b, b, a));
  // ——— Les clés pour recevoir (D63) ———
  const cleDe = (inst) => un('SELECT * FROM cles_messages WHERE installation = ?', inst);
  const ficheCle = (inst) => { const c = inst ? cleDe(inst) : null; return c ? { reseau: pays.reseau(), installation: inst, x25519: c.x25519, mlKem768: c.ml_kem, le: c.le, signature: c.signature } : null; };
  // Le texte d'un message privé : chiffré (il passe tel quel), ou en clair si l'un des deux n'a pas de clé. Quand tous en ont
  // une, le Pays refuse le clair : un logiciel trompé ne peut pas faire tomber le chiffrement sans que cela se voie.
  function texteDeMessage(t, installations) {
    if (typeof t === 'string' && t.startsWith(MARQUE_CHIFFRE)) { if (!CHIFFRE.test(t)) throw erreur('Message chiffré mal formé, ou trop long.'); return t; }
    if (actif() && !pays.contexte()?.delegation && installations.every((i) => cleDe(i))) throw erreur('Ce message doit partir chiffré : vous avez tous publié votre clé. Mettez à jour votre guichet ou votre kit.', 409);
    return texte(t, L.message, 'Message');
  }
  const fiche = (cid) => ({ citoyen: cid, ...pays.fiche(cid) });
  const compte = (sql, limite, message, ...p) => { if (un(sql, ...p).n >= limite) throw erreur(message, 429); };
  function vue(g, cid) {
    const moi = membre(g.id, cid), dernier = un('SELECT * FROM paroles_groupes WHERE groupe = ? ORDER BY id DESC LIMIT 1', g.id);
    return { id: g.id, nom: g.nom, createur: g.createur, depuis: g.le, membres: tous("SELECT citoyen FROM membres_groupes WHERE groupe = ? AND etat = 'membre' ORDER BY le, citoyen", g.id).map((m) => fiche(m.citoyen)),
      invites: tous("SELECT citoyen FROM membres_groupes WHERE groupe = ? AND etat = 'invite' ORDER BY le, citoyen", g.id).map((m) => fiche(m.citoyen)),
      nonLus: un('SELECT COUNT(*) AS n FROM paroles_groupes WHERE groupe = ? AND id > ? AND de != ?', g.id, moi.lu, cid).n,
      epoque: g.epoque, epoqueComplete: !un("SELECT 1 AS x FROM membres_groupes m WHERE m.groupe = ? AND m.etat = 'membre' AND NOT EXISTS (SELECT 1 FROM cles_groupes c WHERE c.groupe = m.groupe AND c.epoque = ? AND c.citoyen = m.citoyen)", g.id, g.epoque), dernier: dernier ? dernier.le : g.le };
  }
  function inviter(g, c, cible) {
    if (cible.id === c.id) throw erreur('Vous êtes déjà dans ce groupe.', 409);
    const deja = un('SELECT * FROM membres_groupes WHERE groupe = ? AND citoyen = ?', g.id, cible.id);
    if (deja?.etat === 'membre') throw erreur('Cette personne est déjà dans le groupe.', 409);
    if (deja?.etat === 'invite') throw erreur('Cette personne a déjà une invitation : elle attend sa réponse.', 409);
    if (deja?.etat === 'refuse' && horloge() - deja.le < L.refusJours * JOUR) throw erreur(`Cette personne a refusé : vous pourrez l’inviter de nouveau dans ${L.refusJours} jours.`, 409);
    if (bloques(c.id, cible.id)) throw erreur('Cette invitation n’est pas possible.', 403);
    if (un("SELECT COUNT(*) AS n FROM membres_groupes WHERE groupe = ? AND etat IN ('membre', 'invite')", g.id).n >= L.membres) throw erreur(`${L.membres} personnes par groupe au plus.`, 409);
    compterJour(`i\0${c.id}`, L.invitationsParJour, `Limite : ${L.invitationsParJour} invitations par jour.`);
    faire("INSERT INTO membres_groupes (groupe, citoyen, etat, par, le) VALUES (?, ?, 'invite', ?, ?) ON CONFLICT(groupe, citoyen) DO UPDATE SET etat = 'invite', par = excluded.par, le = excluded.le", g.id, cible.id, c.id, horloge());
  }
  // Neuvième audit (D83) : compté en mémoire, à la source seule (ces actes sont privés). Compter les lignes ne suffisait pas : créer puis quitter
  // un groupe, ou inviter puis retirer, les effaçait.
  const jours = new Map();
  function compterJour(cle, max, message) {
    const t = horloge(), l = (jours.get(cle) ?? []).filter((x) => x > t - JOUR); if (l.length >= max) throw erreur(message, 429);
    l.push(t); jours.set(cle, l); if (jours.size > 5000) for (const [k, v] of jours) if (v.at(-1) <= t - JOUR) jours.delete(k);
  }
  const trouver = (id) => { const x = pays.citoyen(String(id ?? '')); if (!x) throw erreur('Citoyen introuvable.', 404); return x; };
  // Quelqu'un s'en va : un groupe sans membre disparaît ; si c'était son créateur, le plus ancien membre le garde.
  function partir(g, cid) {
    faire('DELETE FROM membres_groupes WHERE groupe = ? AND citoyen = ?', g.id, cid);
    const suivant = un("SELECT citoyen FROM membres_groupes WHERE groupe = ? AND etat = 'membre' ORDER BY le, citoyen LIMIT 1", g.id);
    if (!suivant) { for (const t of ['paroles_groupes', 'membres_groupes', 'cles_groupes']) faire(`DELETE FROM ${t} WHERE groupe = ?`, g.id); faire('DELETE FROM groupes_prives WHERE id = ?', g.id); } else if (g.createur === cid) faire('UPDATE groupes_prives SET createur = ? WHERE id = ?', suivant.citoyen, g.id);
  }
  const actions = {
    creerGroupe(inst, { citoyen, nom, inviter: qui = [] }) {
      exiger();
      const c = pays.moi(inst, citoyen), liste = Array.isArray(qui) ? [...new Set(qui.map(String))] : [];
      if (liste.length >= L.membres) throw erreur(`${L.membres} personnes par groupe au plus.`);
      compterJour(`g\0${c.id}`, L.creationsParJour, `Limite : ${L.creationsParJour} groupes créés par jour.`);
      compte("SELECT COUNT(*) AS n FROM membres_groupes WHERE citoyen = ? AND etat = 'membre'", L.groupesParCitoyen, `${L.groupesParCitoyen} groupes par personne au plus.`, c.id);
      const id = Number(faire('INSERT INTO groupes_prives (nom, createur, le) VALUES (?, ?, ?)', texte(nom, L.nom, 'Nom du groupe'), c.id, horloge()).lastInsertRowid);
      faire("INSERT INTO membres_groupes (groupe, citoyen, etat, le) VALUES (?, ?, 'membre', ?)", id, c.id, horloge());
      const g = un('SELECT * FROM groupes_prives WHERE id = ?', id);
      for (const x of liste) inviter(g, c, trouver(x));
      return { groupe: vue(g, c.id), regle: TEXTE_GROUPES };
    },
    inviterGroupe(inst, { citoyen, groupe, qui }) {
      exiger();
      const c = pays.moi(inst, citoyen), g = groupeDe(groupe, c.id), cible = trouver(qui);
      inviter(g, c, cible);
      return { invite: cible.id, groupe: vue(g, c.id) };
    },
    repondreGroupe(inst, { citoyen, groupe, accepte }) {
      exiger();
      const c = pays.moi(inst, citoyen), i = un("SELECT * FROM membres_groupes WHERE groupe = ? AND citoyen = ? AND etat = 'invite'", Number(groupe), c.id);
      if (!i) throw erreur('Aucune invitation à ce groupe.', 404);
      if (!accepte) { faire("UPDATE membres_groupes SET etat = 'refuse', le = ? WHERE groupe = ? AND citoyen = ?", horloge(), i.groupe, c.id); return { groupe: i.groupe, accepte: false }; }
      compte("SELECT COUNT(*) AS n FROM membres_groupes WHERE citoyen = ? AND etat = 'membre'", L.groupesParCitoyen, `${L.groupesParCitoyen} groupes par personne au plus.`, c.id);
      // On lit à partir de son arrivée : ce qui s'est dit avant reste à ceux qui étaient là.
      faire("UPDATE membres_groupes SET etat = 'membre', le = ?, lu = ? WHERE groupe = ? AND citoyen = ?", horloge(), un('SELECT COALESCE(MAX(id), 0) AS n FROM paroles_groupes WHERE groupe = ?', i.groupe).n, i.groupe, c.id);
      return { groupe: vue(un('SELECT * FROM groupes_prives WHERE id = ?', i.groupe), c.id), accepte: true };
    },
    quitterGroupe(inst, { citoyen, groupe }) { exiger(); const c = pays.moi(inst, citoyen), g = groupeDe(groupe, c.id); partir(g, c.id); return { quitte: g.id }; },
    retirerDuGroupe(inst, { citoyen, groupe, qui }) {
      exiger();
      const c = pays.moi(inst, citoyen), g = groupeDe(groupe, c.id);
      if (g.createur !== c.id) throw erreur('Seule la personne qui tient ce groupe peut en retirer quelqu’un.', 403);
      if (String(qui) === c.id || !un("SELECT 1 AS x FROM membres_groupes WHERE groupe = ? AND citoyen = ? AND etat != 'refuse'", g.id, String(qui ?? ''))) throw erreur('Cette personne n’est pas dans le groupe.', 404);
      faire('DELETE FROM membres_groupes WHERE groupe = ? AND citoyen = ?', g.id, String(qui));
      return { retire: String(qui), groupe: vue(g, c.id) };
    },
    ecrireGroupe(inst, { citoyen, groupe, texte: t }) {
      exiger();
      const c = pays.moi(inst, citoyen), g = groupeDe(groupe, c.id);
      compte('SELECT COUNT(*) AS n FROM paroles_groupes WHERE de = ? AND le > ?', L.messagesParHeure, `Limite : ${L.messagesParHeure} messages par heure.`, c.id, horloge() - 3_600_000);
      const installations = tous("SELECT DISTINCT c.installation FROM membres_groupes m JOIN citoyens c ON c.id = m.citoyen WHERE m.groupe = ? AND m.etat = 'membre' ORDER BY c.installation", g.id).map((x) => x.installation), propre = texteDeMessage(t, installations);
      lecteurs(...installations, ...tous("SELECT DISTINCT c.installation FROM membres_groupes m JOIN citoyens c ON c.id = m.citoyen WHERE m.groupe = ? AND m.etat = 'membre' ORDER BY c.installation", g.id).map((x) => x.installation));
      return { message: Number(faire('INSERT INTO paroles_groupes (groupe, de, texte, le) VALUES (?, ?, ?, ?)', g.id, c.id, propre, horloge()).lastInsertRowid) };
    },
    mesGroupes(inst, { citoyen }) {
      exiger();
      const c = pays.moi(inst, citoyen);
      return { groupes: tous("SELECT g.* FROM groupes_prives g JOIN membres_groupes m ON m.groupe = g.id WHERE m.citoyen = ? AND m.etat = 'membre' ORDER BY g.id", c.id).map((g) => vue(g, c.id)).sort((a, b) => b.dernier - a.dernier),
        invitations: tous("SELECT g.*, m.par, m.le AS invite_le FROM groupes_prives g JOIN membres_groupes m ON m.groupe = g.id WHERE m.citoyen = ? AND m.etat = 'invite' ORDER BY m.le DESC", c.id).map((g) => ({ groupe: g.id, nom: g.nom, par: fiche(g.par), membres: un("SELECT COUNT(*) AS n FROM membres_groupes WHERE groupe = ? AND etat = 'membre'", g.id).n, le: g.invite_le })), regle: TEXTE_GROUPES };
    },
    lireGroupe(inst, { citoyen, groupe, depuis = 0 }) {
      exiger();
      const c = pays.moi(inst, citoyen), g = groupeDe(groupe, c.id), m = membre(g.id, c.id);
      const l = tous('SELECT * FROM paroles_groupes WHERE groupe = ? AND id > ? AND le >= ? ORDER BY id DESC LIMIT ?', g.id, Number(depuis) || 0, m.le, L.page).reverse();
      // Comme pour la boîte : une lecture par délégation ne marque rien comme lu.
      if (l.length && !pays.contexte()?.delegation) faire('UPDATE membres_groupes SET lu = MAX(lu, ?) WHERE groupe = ? AND citoyen = ?', l.at(-1).id, g.id, c.id);
      const cles = Object.fromEntries(tous('SELECT epoque, enveloppe FROM cles_groupes WHERE groupe = ? AND citoyen = ? ORDER BY epoque DESC LIMIT 200', g.id, c.id).map((x) => [x.epoque, JSON.parse(x.enveloppe)]));
      return { groupe: vue(g, c.id), cles, messages: l.map((x) => ({ id: x.id, ...fiche(x.de), de: x.de, texte: resoudre(x.texte, { lecteur: inst }), le: x.le, moi: x.de === c.id })) };
    },
    // La clé d'un groupe pour une époque : emballée par un membre, pour tous les membres du moment (12 par envoi).
    cleGroupe(inst, { citoyen, groupe, epoque, enveloppes }) {
      exiger();
      const c = pays.moi(inst, citoyen), g = groupeDe(groupe, c.id), l = enveloppes && typeof enveloppes === 'object' && !Array.isArray(enveloppes) ? Object.entries(enveloppes) : [];
      if (!l.length || l.length > L.enveloppesParEnvoi) throw erreur(`enveloppes : de 1 à ${L.enveloppesParEnvoi} par envoi.`);
      const commencee = un('SELECT par FROM cles_groupes WHERE groupe = ? AND epoque = ? LIMIT 1', g.id, Number(epoque));
      if (Number(epoque) !== g.epoque + (commencee ? 0 : 1) || (commencee && commencee.par !== c.id)) throw erreur('La clé de ce groupe vient de changer : relisez-le.', 409);
      if (!commencee) {
        compterJour(`c\0${g.id}`, L.clesParJour, `Limite : ${L.clesParJour} changements de clé par jour pour un groupe.`);
        faire('DELETE FROM cles_groupes WHERE groupe = ? AND epoque <= ?', g.id, Number(epoque) - 200);   // les messages gardés ne remontent pas plus loin
      }
      for (const [cid, e] of l) {
        if (!membre(g.id, cid)) throw erreur('La clé de ce groupe vient de changer : relisez-le.', 409);
        const texteE = JSON.stringify(e); if (!e || typeof e !== 'object' || texteE.length > 6000) throw erreur('Enveloppe de clé mal formée.');
        faire('INSERT INTO cles_groupes (groupe, epoque, citoyen, enveloppe, par, le) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(groupe, epoque, citoyen) DO NOTHING', g.id, Number(epoque), cid, texteE, c.id, horloge());
      }
      faire('UPDATE groupes_prives SET epoque = ? WHERE id = ?', Number(epoque), g.id);
      return { groupe: g.id, epoque: Number(epoque) };
    },
    // Publier sa clé pour recevoir des messages chiffrés : au journal, signée par la clé d'identité. Une plus récente remplace.
    publierCleMessages(inst, { x25519, ml_kem_768: mlKem768 = null, le, signature }) {
      exiger();
      const b = (v, n) => typeof v === 'string' && v.length === n && /^[A-Za-z0-9_-]+$/.test(v);
      if (!b(x25519, 43) || !(mlKem768 === null || b(mlKem768, 1579)) || !Number.isSafeInteger(le) || le > horloge() + 5 * 60_000 || !b(signature, 86)) throw erreur('Clé de messages mal formée.');
      const avant = cleDe(inst); if (avant && le <= avant.le) throw erreur('Vous avez déjà publié une clé plus récente.', 409);
      if (!verifierEd25519Strict(inst, messageDomaine(DOMAINES.cleMessages, { reseau: pays.reseau(), installation: inst, x25519, mlKem768, le }), signature)) throw erreur('La signature de cette clé n’est pas celle de votre identité.', 401);
      if (!cleServable(x25519, mlKem768)) throw erreur('Cette clé de messages ne peut pas servir : personne ne pourrait vous écrire. Rien n’a été publié.');
      faire('INSERT INTO cles_messages (installation, x25519, ml_kem, le, signature) VALUES (?, ?, ?, ?, ?) ON CONFLICT(installation) DO UPDATE SET x25519 = excluded.x25519, ml_kem = excluded.ml_kem, le = excluded.le, signature = excluded.signature', inst, x25519, mlKem768, le, signature);
      return { publiee: true };
    },
    clesMessages(_inst, { citoyens = [] } = {}) {
      exiger();
      const l = Array.isArray(citoyens) ? [...new Set(citoyens.map(String))] : [];
      if (l.length > L.clesLues) throw erreur(`${L.clesLues} citoyens par lecture au plus.`);
      return { cles: Object.fromEntries(l.map((cid) => [cid, ficheCle(pays.citoyen(cid)?.installation)])) };
    },
    // Signaler une personne à l'Administration : privé, hors du journal. « extrait » : ce qu'elle a dit, recopié par celui qui signale.
    signalerCitoyen(inst, { citoyen, raison, extrait = null }) {
      exiger();
      const cible = trouver(citoyen);
      if (cible.installation === inst) throw erreur('On ne se signale pas soi-même.', 409);
      compte('SELECT COUNT(*) AS n FROM signalements_citoyens WHERE par = ? AND le > ?', L.signalementsParJour, `${L.signalementsParJour} signalements par jour au plus.`, inst, horloge() - JOUR);
      faire('INSERT INTO signalements_citoyens (citoyen, par, raison, extrait, le) VALUES (?, ?, ?, ?, ?)', cible.id, inst, texte(raison, L.raison, 'Raison'), extrait == null || extrait === '' ? null : texte(extrait, L.raison, 'Extrait'), horloge());
      return { signale: cible.id, prive: true };
    },
  };
  // Les personnes signalées, pour l'Administration et la garde (sans dire qui signale).
  const signales = (sauf = null) => (actif() ? tous("SELECT * FROM signalements_citoyens WHERE citoyen NOT IN (SELECT id FROM citoyens WHERE installation || '' = (? || '')) ORDER BY id DESC LIMIT 100", sauf ?? '').map((s) => ({ id: s.id, ...fiche(s.citoyen), raison: s.raison, extrait: s.extrait, le: s.le })) : []);
  // Une installation exclue perd ses places ; les vieux messages s'effacent.
  function exclure(inst) { for (const m of tous('SELECT m.groupe, m.citoyen FROM membres_groupes m JOIN citoyens c ON c.id = m.citoyen WHERE c.installation = ? ORDER BY m.groupe, m.citoyen', inst)) { const g = un('SELECT * FROM groupes_prives WHERE id = ?', m.groupe); if (g) partir(g, m.citoyen); } }
  function nettoyer(t) { faire('DELETE FROM paroles_groupes WHERE le < ?', t - L.conservationJours * JOUR); faire('DELETE FROM signalements_citoyens WHERE le < ?', t - L.conservationJours * JOUR); }
  return { compterJour, reglerBlocages: (f) => { bloques = f; }, bloques: (a, b) => bloques(a, b), actions, signales, exclure, nettoyer, texteDeMessage };
}
