// Le logiciel d'un témoin (SPECIFICATION-V2.md, § R2, R4) : un miroir qui suit la source, rejoue tout, et, pour chaque
// point de contrôle dont il est témoin :
//   1. s'engage sur SA racine (celle qu'il a calculée en rejouant, cachée par un sel tiré ici), avant la révélation ;
//   2. 2 minutes après le bloc, révèle sa racine et son sel, avec son vote de finalité signé ;
//   3. répond à son défi (le hachage d'un panier de l'état à ce point, et son chemin) : il garde les paniers de ses points ;
//   4. comme tout nœud déclaré, prouve chaque point révélé par la source (prouverNoeud). Règles 13 (D45) : en deux temps,
//      comme un témoin : il s'engage sur SA racine (cachée par un sel, liée à son numéro et à la hauteur) dans les 2 minutes
//      qui suivent le bloc du point, avant toute révélation ; puis, la source ayant révélé, il ouvre son engagement. Le sel
//      est gardé dans le registre local (preuves_noeud), pour survivre à un redémarrage.
// Il signe avec la clé du nœud (sa délégation : jamais la graine de l'opérateur). Son registre local « signes » (un fichier
// à part, signes.db) REFUSE de signer une autre racine pour un point déjà signé : une machine honnête ne fait jamais
// d'équivoque, même après un redémarrage ou un rejeu.
// Rien ici n'entre dans l'état par soi-même : tout passe par des actes envoyés à la source, que chaque miroir rejoue.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { b64url } from './canonique.js';
import { DOMAINES, envelopperV2, signerHybride } from './signature-pq.js';
import { creerArbrePaniers } from './arbre.js';
import { LIMITES_NOEUDS, engagementNoeud, engagementTemoin, messageEngagement, voteFinalite } from './reseau.js';
import { REGLES_AUDIT5 } from './socle.js';

// Le registre local « signes » (signes.db). Les derniers restes (D99) : ce qu'il efface l'est aussi du fichier (secure_delete), comme dans
// relais.db et boite.db. Aujourd'hui, il n'efface rien ; une ligne effacée plus tard ne restera pas dans ses pages libres.
export function ouvrirSignes(fichierSignes = ':memory:') {
  const db = new DatabaseSync(fichierSignes);
  if (fichierSignes !== ':memory:') db.exec('PRAGMA secure_delete = ON');
  db.exec(`CREATE TABLE IF NOT EXISTS signes (hauteur INTEGER PRIMARY KEY, racine TEXT NOT NULL, sel TEXT NOT NULL, engagement TEXT NOT NULL,
    engage INTEGER NOT NULL DEFAULT 0, revele INTEGER NOT NULL DEFAULT 0, le INTEGER NOT NULL)`);
  // Règles 13 (D45) : les engagements de ce nœud sur la racine de chaque point (sa racine, son sel).
  db.exec('CREATE TABLE IF NOT EXISTS preuves_noeud (noeud INTEGER NOT NULL, hauteur INTEGER NOT NULL, racine TEXT NOT NULL, sel TEXT NOT NULL, engagement TEXT NOT NULL, le INTEGER NOT NULL, PRIMARY KEY (noeud, hauteur))');
  return db;
}

// relais : le miroir que ce témoin tient (creerRelais en miroir, avec garderPaniers) ; identite : la clé du nœud ;
// envoyer(corpsPost) : poste un acte à la source et rend sa réponse (ou lève) ; fichierSignes : le registre local.
export function creerTemoin({ relais, identite, envoyer, horloge = () => Date.now(), fichierSignes = ':memory:' }) {
  const db = ouvrirSignes(fichierSignes);
  const preuveLocale = (n, h) => db.prepare('SELECT * FROM preuves_noeud WHERE noeud = ? AND hauteur = ?').get(n, h);
  // Une racine par point et par nœud, pour toujours : un redémarrage ne tire jamais un second sel pour le même point.
  function engagementPreuve(n, h, racine) {
    const s = preuveLocale(n, h);
    if (s) return s;
    const sel = b64url(randomBytes(32));
    db.prepare('INSERT INTO preuves_noeud (noeud, hauteur, racine, sel, engagement, le) VALUES (?, ?, ?, ?, ?, ?)').run(n, h, racine, sel, engagementNoeud({ hauteur: h, racine, noeud: n, sel }), horloge());
    return preuveLocale(n, h);
  }
  const lire = (h) => db.prepare('SELECT * FROM signes WHERE hauteur = ?').get(h);
  const R = () => relais.reseauEtat;
  const delegation = () => relais.delegationDeCle(identite.publique);
  // Les signatures ML-DSA (4,4 Ko) voyagent en contenus détachés : l'enveloppe signe leur empreinte.
  const enveloppe = (d, action, corps, contenus) => ({ enveloppe: envelopperV2(identite, relais.reseau(), action, corps, { delegation: d.id, installation: d.installation, maintenant: horloge(), ...(contenus ? { contenus } : {}) }), ...(contenus ? { contenus } : {}) });
  // Un 409 de la source (déjà fait, trop tard) n'est pas une panne : on passe au suivant.
  const poster = async (d, action, corps, journal, contenus = null) => {
    try { await envoyer(enveloppe(d, action, corps, contenus)); return true; } catch (e) { journal.push({ action, erreur: e.message, statut: e.statut ?? null }); return false; }
  };
  // Signer une racine pour un point : une seule, pour toujours (le registre local en est garant).
  function engagementPour(h, racine) {
    const s = lire(h);
    if (s) {
      if (s.racine !== racine) throw Object.assign(new Error(`Refus de signer : ce témoin a déjà signé une autre racine pour le point ${h}.`), { equivoque: true });
      return s;
    }
    const sel = b64url(randomBytes(32));
    const id = delegation().installation;
    const engagement = engagementTemoin({ hauteur: h, racine, validateur: id, sel });
    db.prepare('INSERT INTO signes (hauteur, racine, sel, engagement, le) VALUES (?, ?, ?, ?, ?)').run(h, racine, sel, engagement, horloge());
    return lire(h);
  }

  async function tour() {
    const fait = { engagements: 0, revelations: 0, defis: 0, engagementsNoeud: 0, preuves: 0, refus: [] };
    const d = delegation();
    if (!d || !R()?.actif()) return fait;
    const id = d.installation, reseau = relais.reseau(), maintenant = horloge();
    // 1. S'engager sur chaque point dont on est témoin, avant la révélation.
    for (const p of R().points('engage')) {
      if (!JSON.parse(p.validateurs).includes(id) || maintenant >= p.le + LIMITES_NOEUDS.revelationMs) continue;
      if (R().engagementsDe(p.hauteur).some((e) => e.validateur === id) || lire(p.hauteur)?.engage) continue;
      const racine = relais.racinePoint(p.hauteur);
      if (!racine) continue;   // ce nœud n'a pas rejoué ce bloc lui-même : il ne s'engage sur rien
      let s;
      try { s = engagementPour(p.hauteur, racine); } catch (e) { fait.refus.push({ point: p.hauteur, erreur: e.message }); continue; }
      const heure = horloge();
      const sig = signerHybride(identite, DOMAINES.noeud, messageEngagement({ reseau, hauteur: p.hauteur, validateur: id, engagement: s.engagement, heure }));
      if (await poster(d, 'engagementTemoin', { hauteur: p.hauteur, validateur: id, engagement: s.engagement, heure }, fait.refus, { signature: sig })) fait.engagements += 1;
      db.prepare('UPDATE signes SET engage = 1 WHERE hauteur = ?').run(p.hauteur);
    }
    // 2. Révéler, 2 minutes après le bloc : la racine, le sel, et le vote de finalité signé.
    for (const p of [...R().points('engage'), ...R().points('revele')]) {
      if (maintenant < p.le + LIMITES_NOEUDS.revelationMs) continue;
      const s = lire(p.hauteur);
      if (!s || s.revele || !R().engagementsDe(p.hauteur).some((e) => e.validateur === id)) continue;
      if (R().revelationsDe(p.hauteur).some((r) => r.validateur === id)) { db.prepare('UPDATE signes SET revele = 1 WHERE hauteur = ?').run(p.hauteur); continue; }
      const sig = signerHybride(identite, DOMAINES.vote, voteFinalite({ reseau, hauteur: p.hauteur, bloc: p.bloc, racine: s.racine }));
      if (await poster(d, 'revelationTemoin', { hauteur: p.hauteur, validateur: id, racine: s.racine, sel: s.sel }, fait.refus, { vote: sig })) fait.revelations += 1;
      db.prepare('UPDATE signes SET revele = 1 WHERE hauteur = ?').run(p.hauteur);
    }
    // 3. Les défis : le hachage du panier tiré et son chemin, depuis les paniers gardés au point.
    for (const x of R().defisOuverts(id)) {
      const paniers = relais.paniersPoint(x.hauteur);
      if (!paniers) { fait.refus.push({ point: x.hauteur, erreur: 'Ce témoin n’a pas gardé les paniers de ce point : il ne peut pas répondre au défi.' }); continue; }
      if (await poster(d, 'reponseDefi', { hauteur: x.hauteur, validateur: id, hachage: paniers[x.panier], chemin: creerArbrePaniers(paniers).chemin(x.panier) }, fait.refus)) fait.defis += 1;
    }
    // 4. Prouver chaque point révélé (tout nœud déclaré, témoin ou simple miroir).
    const n = R().noeudDeCle(identite.publique);
    const r13 = (relais.regles?.() ?? 0) >= REGLES_AUDIT5;
    if (n && r13) {
      // 4a. Règles 13 : s'engager, avant la révélation, sur la racine que CE nœud a calculée en rejouant le bloc du point.
      for (const p of R().points('engage')) {
        if (maintenant >= p.le + LIMITES_NOEUDS.revelationMs || R().engagementNoeudDe(n.id, p.hauteur)) continue;
        const racine = relais.racinePoint(p.hauteur);
        if (!racine) continue;   // ce nœud n'a pas rejoué ce bloc lui-même : il ne s'engage sur rien
        const s = engagementPreuve(n.id, p.hauteur, racine);
        if (await poster(d, 'prouverNoeud', { noeud: n.id, point: p.hauteur, engagement: s.engagement }, fait.refus)) fait.engagementsNoeud += 1;
      }
    }
    if (n) {
      for (const etat of ['revele', 'certifie', 'litige']) for (const p of R().points(etat)) {
        if (maintenant > p.revele + LIMITES_NOEUDS.preuveMs || relais.preuveNoeud?.(n.id, p.hauteur)) continue;
        if (r13) {
          // 4b. Règles 13 : ouvrir l'engagement posé avant la révélation (sans lui, la preuve ne compte pas : on n'envoie rien).
          const s = preuveLocale(n.id, p.hauteur), e = R().engagementNoeudDe(n.id, p.hauteur);
          if (!s || !e || e.engagement !== s.engagement) continue;
          if (await poster(d, 'prouverNoeud', { noeud: n.id, point: p.hauteur, racine: s.racine, sel: s.sel }, fait.refus)) fait.preuves += 1;
          continue;
        }
        const racine = relais.racinePoint(p.hauteur);
        if (!racine) continue;
        if (await poster(d, 'prouverNoeud', { noeud: n.id, point: p.hauteur, racine }, fait.refus)) fait.preuves += 1;
      }
    }
    return fait;
  }
  // signer(h, racine) : ce que le registre local accepte de signer (lève si une autre racine a déjà été signée pour h).
  return { tour, signe: lire, signer: engagementPour, fermer: () => db.close() };
}
