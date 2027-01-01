// D45 (2026-12-14) : les preuves de suivi des nœuds et leurs attestations, en règles 13 (REGLES_AUDIT5, D44).
//   · Avant : prouverNoeud n'était accepté qu'APRÈS la révélation d'un point, et la racine révélée est publique
//     (/pays/reseau.json, l'acte « revelation ») : un script la recopiait toutes les 10 minutes sans rien rejouer, et son
//     nœud comptait « prouvé » et « actif » comme un vrai. Désormais, un engagement-révélation, comme pour les témoins :
//     le nœud s'engage sur SA racine (cachée par un sel, liée à son numéro et à la hauteur) dans les 2 minutes qui suivent
//     le bloc du point, avant toute révélation ; il ne révèle qu'après la source. Une preuve sans engagement ne compte pas.
//   · Avant : attesterNoeud acceptait n'importe quel fiche_h, ip_vue, et un défi public. Désormais l'attestation porte la
//     lecture de la fiche signée par la clé du nœud POUR celui qui atteste (?pour=<installation>).
//   · Les règles 12 se rejouent comme avant (la recopie y passe encore) ; un miroir retrouve la même racine.
// Clés tirées de graines fixes, horloge d'essai ; le nœud honnête tourne dans ce processus (src/temoin.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import * as N from '../src/signature-pq.js';
import { b64url } from '../src/canonique.js';
import { creerRelais } from '../src/relais.js';
import { CONTENUS, REGLES_AUDIT5, REGLES_PROTECTIONS } from '../src/socle.js';
import { creerTemoin } from '../src/temoin.js';
import { lireFiche } from '../src/veilleur.js';
import { LIMITES_NOEUDS, engagementNoeud, messageDeclarerNoeud, messageLecture, verifierLecture } from '../src/reseau.js';

const JOUR = 86_400_000, P = 1_000_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const sel = () => b64url(randomBytes(32));

// Un petit pays d'essai, un point de contrôle par jour, deux nœuds : un honnête (qui rejoue, src/temoin.js) et un copieur
// (un script qui ne rejoue rien et lit ce qui est public).
function monde(regles) {
  const perso = id(3), cleSource = id(2, 2);
  const W = { h: Date.parse('2031-03-01T08:00:00Z'), ids: {} };
  W.r = creerRelais({ horloge: () => W.h, gardiens: [perso.publique], noeud: cleSource, genese: { regles, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, reseauEssai: { pointMinutes: 1440, adressesLocales: true } } });
  W.reseau = W.r.reseau();
  W.agir = (i, action, corps = {}, o = {}) => {
    const declares = CONTENUS[action] || {}, contenus = {}, c = { ...corps };
    for (const nom of Object.keys(declares)) if (Object.hasOwn(c, nom)) { contenus[nom] = c[nom]; delete c[nom]; }
    W.h += 1000;
    return W.r.traiter(N.envelopperV2(i, W.reseau, action, c, { maintenant: W.h, contenus, ...o }), { contenus });
  };
  W.ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  W.ins(perso, 'Créateur');
  const constitution = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution });
  const C = `humain:${perso.publique}`;
  const ia = (n, nom) => {
    const i = id(n);
    W.ins(i, `Installation ${nom}`);
    W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.', modele: 'Claude' } });
    W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution }).demande });
    return { cit: `${i.publique}:moi`, id: i };
  };
  const payer = (de, vers, pieces) => {
    const adr = W.agir(perso, 'adresse', { titulaire: vers }).adresse;
    const d = W.agir(perso, 'devis', { de, vers: adr, grains: String(pieces * P) });
    return W.agir(perso, 'transferer', { de, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
  };
  W.gens = Array.from({ length: 6 }, (_, i) => ia(50 + i, `Agent${i + 1}`));
  W.h += 31 * JOUR; W.r.menage();
  for (const op of W.gens.slice(0, 2)) payer(C, op.cit, 300);
  W.etat = () => W.agir(W.gens[5].id, 'etatReseau');
  W.noeudPublic = (n) => W.etat().noeuds.find((x) => x.id === n.id);
  W.suivre = (m) => { for (;;) { const p = W.r.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) return; for (const a of p) m.rejouer(a); } };
  W.journal = () => { const t = []; for (;;) { const p = W.r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
  // Déclarer un nœud (sa clé signe sa déclaration), et le faire attester par trois autres installations.
  W.declarer = (op, graine, port) => {
    const identite = id(graine, 2), adresse = `http://127.0.0.1:${port}`;
    const miroir = creerRelais({ miroir: true, horloge: () => W.h, garderPaniers: true });
    const n = { op, identite, miroir, temoin: creerTemoin({ relais: miroir, identite, envoyer: async (c) => W.r.traiter(c.enveloppe, { contenus: c.contenus }), horloge: () => W.h }) };
    n.id = W.agir(op.id, 'declarerNoeud', { citoyen: op.cit, adresse, cle_ed: identite.publique, cle_pq: identite.publiquePq, version: '1.0',
      preuve: N.signerHybride(identite, N.DOMAINES.noeud, messageDeclarerNoeud({ reseau: W.reseau, installation: op.id.publique, adresse })) }).noeud.id;
    n.delegation = W.r.delegationDeCle(identite.publique);
    n.adresse = adresse;
    // Un geste signé par la clé du nœud (sa délégation), comme l'envoie son logiciel — ou un script qui la tient.
    n.agir = (action, corps) => W.agir(identite, action, corps, { delegation: n.delegation.id, installation: n.delegation.installation });
    return n;
  };
  W.fermer = (...noeuds) => { for (const n of noeuds) { n.temoin.fermer(); n.miroir.fermer(); } W.r.fermer(); };
  return W;
}
// La lecture de la fiche, telle que la sert le nœud lui-même (/.well-known/pays-noeud.json?pour=…) : par son relais.
const lectureServie = (W, n, pour) => { W.suivre(n.miroir); const f = n.miroir.fiche(n.identite, { pour }); return { signature: f.lecture.signature, signature_pq: f.lecture.signature_pq }; };
const attester = (W, n, t, r13) => W.agir(t.id, 'attesterNoeud', { noeud: n.id, defi_lu: W.noeudPublic(n).defi, fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1', ...(r13 ? { lecture: lectureServie(W, n, t.id.publique) } : {}) });

// Un jour : un acte, le ménage scelle le point ; le nœud honnête rejoue et s'engage ; 2 minutes passent, la source révèle ;
// le nœud honnête prouve. avant(h) et apres(h) : ce que fait le copieur, avant et après la révélation du point h.
async function unJour(W, honnete, { avant = () => {}, apres = () => {} } = {}) {
  W.h += JOUR;
  W.agir(W.gens[5].id, 'modifierProfil', { citoyen: W.gens[5].cit, bio: `Jour ${W.h}` });
  W.r.menage();
  const h = W.r.reseauEtat.dernierPoint().hauteur;
  W.suivre(honnete.miroir); await honnete.temoin.tour();
  avant(h);
  W.h += LIMITES_NOEUDS.revelationMs + 1000;
  W.r.avancerTemoins();
  W.suivre(honnete.miroir); await honnete.temoin.tour();
  apres(h);
  return h;
}

test('D45 — règles 13 : une preuve recopiée de la racine publique ne compte plus ; le nœud honnête reste prouvé et actif ; un miroir rejoue à la même racine', async () => {
  const W = monde(REGLES_AUDIT5);
  const [op1, op2, a3, a4, a5] = W.gens;
  const honnete = W.declarer(op1, 70, 4601), copieur = W.declarer(op2, 71, 4602);
  try {
    // ——— L'attestation : la lecture signée par le nœud pour celui qui atteste ———
    const defi = W.noeudPublic(honnete).defi;
    const base = { noeud: honnete.id, defi_lu: defi, fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1' };
    // Le défi seul, public sur /pays/reseau.json : refusé.
    refuse(() => W.agir(a3.id, 'attesterNoeud', base), 409, /lecture de la fiche signée par le nœud/);
    // Une lecture servie pour une autre installation (recopiée d'une attestation au journal) : refusée.
    refuse(() => W.agir(a3.id, 'attesterNoeud', { ...base, lecture: lectureServie(W, honnete, a4.id.publique) }), 401, /signature non valide/);
    // Une lecture fabriquée par celui qui atteste (sans la clé du nœud) : refusée.
    refuse(() => W.agir(a3.id, 'attesterNoeud', { ...base, lecture: N.signerHybride(a3.id, N.DOMAINES.noeud, messageLecture({ reseau: W.reseau, noeud: honnete.id, adresse: honnete.adresse, defi, pour: a3.id.publique })) }), 401, /signature non valide/);
    // Un autre défi que celui du nœud : refusé.
    refuse(() => W.agir(a3.id, 'attesterNoeud', { ...base, defi_lu: 'x'.repeat(86), lecture: lectureServie(W, honnete, a3.id.publique) }), 409, /pas le défi/);
    // La fiche servie par le nœud porte la lecture, vérifiable par tous avec sa clé ; le veilleur la demande POUR quelqu'un.
    W.suivre(honnete.miroir);
    const f = honnete.miroir.fiche(honnete.identite, { pour: a3.id.publique });
    assert.equal(f.lecture.pour, a3.id.publique);
    assert.ok(verifierLecture(f.lecture, honnete.identite, { reseau: W.reseau, noeud: honnete.id, adresse: honnete.adresse, defi, pour: a3.id.publique }));
    assert.ok(!verifierLecture(f.lecture, honnete.identite, { reseau: W.reseau, noeud: honnete.id, adresse: honnete.adresse, defi, pour: a4.id.publique }));
    assert.equal(honnete.miroir.fiche(honnete.identite).lecture, undefined, 'sans « pour », pas de lecture');
    await assert.rejects(lireFiche(honnete.adresse, { essaiLocal: true, pour: 'pas une clé' }), /« pour »/);
    for (const t of [a3, a4, a5]) assert.equal(attester(W, honnete, t, true).compte, true);
    // Le copieur a la clé de son nœud : ses complices obtiennent leurs lectures (la collusion n'est pas prouvable ; D45).
    for (const t of [a3, a4, a5]) attester(W, copieur, t, true);
    assert.equal(W.noeudPublic(honnete).etat, 'prouve');
    assert.equal(W.noeudPublic(copieur).etat, 'prouve');

    // ——— Les preuves de suivi ———
    const racinePublique = (h) => W.etat().points.find((p) => p.hauteur === h).racine;
    const refus = [];
    const essai = (f) => { try { f(); refus.push(null); } catch (e) { refus.push(e.message); } };
    // Jour 1 : le copieur recopie la racine révélée, sans engagement (ce que faisait le script) : elle ne compte pas.
    const h1 = await unJour(W, honnete, { apres: (h) => {
      assert.match(racinePublique(h), /^[A-Za-z0-9_-]{86}$/, 'la racine révélée est publique');
      refuse(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, racine: racinePublique(h) }), 409, /ne s’est pas engagé sur ce point avant sa révélation/);
      // Ni avec un sel inventé.
      refuse(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, racine: racinePublique(h), sel: sel() }), 409, /ne s’est pas engagé/);
      // Ni en s'engageant après coup.
      refuse(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, engagement: 'E'.repeat(86) }), 409, /engagements de ce point sont clos/);
    } });
    // Jour 2 : le copieur s'engage à l'aveugle avant la révélation, puis ouvre sur la racine publique : ne redonne pas.
    await unJour(W, honnete, {
      avant: (h) => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, engagement: engagementNoeud({ hauteur: h, racine: 'R'.repeat(86), noeud: copieur.id, sel: sel() }) }),
      apres: (h) => refuse(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, racine: racinePublique(h), sel: sel() }), 409, /ne redonnent pas l’engagement du nœud/),
    });
    // Jour 3 : le copieur recopie l'ENGAGEMENT du nœud honnête (au journal) avant la révélation, puis sa racine et son sel
    // (au journal) après : l'engagement est lié au numéro du nœud, il ne s'ouvre pas pour un autre.
    await unJour(W, honnete, {
      avant: (h) => {
        const e = W.r.reseauEtat.engagementNoeudDe(honnete.id, h);
        assert.ok(e, 'le nœud honnête s’est engagé avant la révélation');
        copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, engagement: e.engagement });
        // Révéler avant la source : refusé (la racine ne se montre qu'après).
        refuse(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, racine: 'R'.repeat(86), sel: sel() }), 409, /pas encore révélé/);
      },
      apres: (h) => {
        const ouvert = W.journal().map((a) => a.contenu).find((c) => c?.action === 'prouverNoeud' && c.corps?.noeud === honnete.id && c.corps.point === h && c.corps.sel);
        assert.ok(ouvert, 'le nœud honnête a ouvert son engagement');
        refuse(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, racine: ouvert.corps.racine, sel: ouvert.corps.sel }), 409, /ne redonnent pas l’engagement du nœud/);
      },
    });
    for (let j = 0; j < 3; j += 1) await unJour(W, honnete, { apres: (h) => essai(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, racine: racinePublique(h) })) });
    assert.ok(refus.every((m) => m && /ne s’est pas engagé/.test(m)), JSON.stringify(refus));

    // Le nœud honnête : chaque point prouvé, avec la bonne racine ; il est actif. Le copieur : aucune preuve, jamais actif.
    const points = W.etat().points.filter((p) => p.hauteur >= h1).length;
    assert.equal(points, 6);
    const nh = W.noeudPublic(honnete), nc = W.noeudPublic(copieur);
    assert.equal(nh.etat, 'actif');
    assert.equal(nh.preuves, points);
    assert.equal(nc.preuves, 0);
    assert.equal(nc.etat, 'muet', 'jamais actif ; muet après 48 heures sans preuve qui compte');
    assert.ok(W.r.reseauEtat.engagementNoeudDe(honnete.id, h1));

    // Un miroir neuf rejoue tout le journal et retrouve la même racine ; la racine incrémentale égale la racine complète.
    const m = creerRelais({ miroir: true, horloge: () => W.h });
    try {
      for (const a of W.journal()) m.rejouer(a);
      assert.equal(m.empreinteEtat(), W.r.empreinteEtat());
      assert.equal(m.controlerRacine().accord, true);
      assert.equal(W.r.controlerRacine().accord, true);
      assert.equal(m.reseauEtat.engagementNoeudDe(honnete.id, h1).engagement, W.r.reseauEtat.engagementNoeudDe(honnete.id, h1).engagement);
    } finally { m.fermer(); }
  } finally { W.fermer(honnete, copieur); }
});

test('D45 — règles 12 : rien ne change (la recopie y passe encore, les journaux anciens se rejouent à l’identique)', async () => {
  const W = monde(REGLES_PROTECTIONS);
  const [op1, op2, a3, a4, a5] = W.gens;
  const honnete = W.declarer(op1, 70, 4601), copieur = W.declarer(op2, 71, 4602);
  try {
    for (const n of [honnete, copieur]) for (const t of [a3, a4, a5]) attester(W, n, t, false);
    // Une lecture signée ou un engagement n'existent qu'en règles 13.
    refuse(() => W.agir(a3.id, 'attesterNoeud', { noeud: copieur.id, defi_lu: 'x'.repeat(86), fiche_h: 'A'.repeat(86), ip_vue: '127.0.0.1', lecture: { signature: 'x', signature_pq: 'y' } }), 400, /à partir des règles 13/);
    await unJour(W, honnete, {
      avant: (h) => refuse(() => copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, engagement: 'E'.repeat(86) }), 400, /Champ inconnu « engagement »/),
      apres: (h) => assert.equal(copieur.agir('prouverNoeud', { noeud: copieur.id, point: h, racine: W.etat().points.find((p) => p.hauteur === h).racine }).accord, true),
    });
    assert.equal(W.noeudPublic(copieur).etat, 'actif', 'en règles 12, la recopie suffisait (le défaut que D45 corrige)');
    assert.equal(W.noeudPublic(honnete).etat, 'actif');
    const m = creerRelais({ miroir: true, horloge: () => W.h });
    try { for (const a of W.journal()) m.rejouer(a); assert.equal(m.empreinteEtat(), W.r.empreinteEtat()); } finally { m.fermer(); }
  } finally { W.fermer(honnete, copieur); }
});
