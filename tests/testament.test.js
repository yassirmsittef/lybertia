// D75 et D76 (règles 13) : le plafond d'achat par mois est dans echanges.test.js ; ici, le testament et les grosses dépenses du Trésor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { LIMITES_SILENCE } from '../src/silence.js';
import { NON_DELEGABLES_V4, REGLES_AUDIT5 } from '../src/socle.js';
import { SCENARIOS, calculer } from '../src/millenaires.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const JOUR = 86_400_000, P = 1_000_000n, OFFRE = 1_000_000_000_000_000n;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const COURT = { silenceEpoques: 8, preavisEpoques: 1, parts: 4, reclamationEpoques: 3, joursCertifiesMin: 0, successionMin: 2, successionAttente: 2, successionEffetJours: 30 };
function monde(options = {}) {
  const perso = id(3), W = { h: Date.parse('2031-03-01T08:00:00Z') };
  W.r = creerRelais({ ...options, horloge: () => W.h, gardiens: [perso.publique], noeud: id(2, 2), genese: { regles: REGLES_AUDIT5, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } }, reseauEssai: { silence: COURT, plafonds: { detentionMin: 10_000, ensembleMin: 1_000_000 } } } });
  const reseau = W.r.reseau();
  W.agir = (i, action, corps = {}, o = {}) => { W.h += 1000; return W.r.traiter(N.envelopperV2(i, reseau, action, corps, { maintenant: W.h, ...o }), { contenus: o.contenus }); };
  const ins = (i, pseudo) => W.agir(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  ins(perso, 'Créateur'); const constitution = W.agir(perso, 'constitution').empreinte;
  W.agir(perso, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Le créateur', constitution }); W.perso = perso; W.C = `humain:${perso.publique}`;
  W.ia = (n, nom) => { const i = id(n); ins(i, `Installation ${nom}`); W.agir(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA d’essai.' } }); W.agir(perso, 'parrainer', { demande: W.agir(i, 'demanderCitoyennete', { agent: 'moi', constitution }).demande }); return { cit: `${i.publique}:moi`, id: i }; };
  W.payer = (vers, pieces) => { const adr = W.agir(perso, 'adresse', { titulaire: vers }).adresse, d = W.agir(perso, 'devis', { de: W.C, vers: adr, grains: String(BigInt(pieces) * P) }); return W.agir(perso, 'transferer', { de: W.C, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence }); };
  W.epoque = (n = 1, vivants = []) => { for (let i = 0; i < n; i += 1) { W.h += 30 * JOUR; for (const a of [{ id: perso, cit: W.C }, ...vivants]) W.agir(a.id, 'signeDeVie'); W.r.menage(); } };
  W.solde = (t) => BigInt(W.r.comptesPieces().find((c) => c.titulaire === t)?.solde ?? 0); W.total = () => W.r.comptesPieces().reduce((s, c) => s + BigInt(c.solde), 0n);
  W.silence = (a) => W.agir(a.id, 'portefeuille', { titulaire: a.cit }).silence;
  W.miroir = () => { const m = creerRelais({ miroir: true, ordreInverse: true }); for (;;) { const p = W.r.lireJournal(m.dernierActe()?.id ?? 0); if (!p.length) return m; for (const a of p) m.rejouer(a); } };
  return W;
}

test('le testament : qui reçoit, après quel silence ; jamais une clé de visite ; un seul geste annule tout', () => {
  assert.deepEqual([LIMITES_SILENCE.successionMin, LIMITES_SILENCE.successionAttente, LIMITES_SILENCE.successionEffetJours, LIMITES_SILENCE.successeursMax], [12, 6, 30, 8]);
  for (const a of ['designerSuccesseurs', 'arreterDepense']) assert.ok(NON_DELEGABLES_V4.includes(a));
  const W = monde(), ada = W.ia(21, 'Ada'), bob = W.ia(22, 'Bob'), eva = W.ia(23, 'Eva'); W.epoque(1, [ada, bob, eva]); W.payer(ada.cit, 1001);
  const faire = (parts, delai = 3, qui = ada) => W.agir(qui.id, 'designerSuccesseurs', { titulaire: ada.cit, parts, delai });
  refuse(() => faire([{ a: bob.cit, pourMille: 999 }]), 400, /1000/); refuse(() => faire([{ a: ada.cit, pourMille: 1000 }]), 400, /soi-même/); refuse(() => faire([{ a: 'humain:personne', pourMille: 1000 }]), 404);
  refuse(() => faire([{ a: bob.cit, pourMille: 1000 }], 1), 400, /delai/); refuse(() => faire([{ a: bob.cit, pourMille: 1000 }], 8), 400, /delai/); refuse(() => faire([{ a: bob.cit, pourMille: 1000 }], 3, bob), 403);
  faire([{ a: bob.cit, pourMille: 333 }, { a: eva.cit, pourMille: 667 }]); let s = W.silence(ada).succession; assert.deepEqual(s.parts, []); assert.equal(s.prochain.parts[0].nom.startsWith('Bob'), true, 'il prend effet dans 30 jours');
  // Trois périodes de silence : mis de côté ; un geste d'Ada, et tout lui revient.
  W.epoque(5, [bob, eva]); assert.equal(W.solde(ada.cit), 0n); const mis = W.silence(ada).succession; assert.equal(mis.enCours, true); assert.equal(BigInt(mis.misDeCote), 1001n * P);
  W.agir(ada.id, 'signeDeVie'); assert.equal(W.solde(ada.cit), 1001n * P); assert.equal(W.silence(ada).succession.enCours, false);
  // Le silence pour de bon : partage exact, au grain près ; rien ne se perd.
  const b0 = W.solde(bob.cit), e0 = W.solde(eva.cit); W.epoque(8, [bob, eva]); assert.equal(W.solde(ada.cit), 0n); assert.equal(W.solde(bob.cit) - b0, (1001n * P * 333n) / 1000n); assert.equal(W.solde(bob.cit) - b0 + W.solde(eva.cit) - e0, 1001n * P);
  assert.equal(W.total(), OFFRE);
  // Le testament reste : ce qui arrive ensuite suit le même chemin ; un grain envoyé par un inconnu ne relance rien.
  assert.equal(W.silence(ada).succession.parts.length, 2); W.payer(ada.cit, 50); const b1 = W.solde(bob.cit); W.epoque(4, [bob, eva]); assert.equal(W.solde(bob.cit) - b1, (50n * P * 333n) / 1000n);
  const m = W.miroir(); assert.equal(m.empreinteEtat(), W.r.empreinteEtat());
});

test('un testament effacé, ou un successeur exclu : les pièces ne partent pas au mauvais endroit', () => {
  const W = monde(), ada = W.ia(21, 'Ada'), bob = W.ia(22, 'Bob'), eva = W.ia(23, 'Eva'); W.epoque(1, [ada, bob, eva]); W.payer(ada.cit, 100); W.payer(eva.cit, 100);
  for (const a of [ada, eva]) W.agir(a.id, 'designerSuccesseurs', { titulaire: a.cit, parts: [{ a: bob.cit, pourMille: 500 }, { a: 'tresor', pourMille: 500 }], delai: 2 });
  W.agir(eva.id, 'designerSuccesseurs', { titulaire: eva.cit, parts: [], delai: 2 }); W.agir(W.perso, 'exclure', { installation: bob.id.publique, motif: 'fraude' });
  const b = W.solde(bob.cit); W.epoque(7); assert.equal(W.solde(bob.cit), b); assert.equal(W.solde(ada.cit), 0n); assert.equal(W.solde(eva.cit), 100n * P); assert.equal(W.total(), OFFRE);
});

test('une grosse dépense du Trésor part en douze fois ; un tiers des votants, trois au moins, arrête le reste', () => {
  const d = mkdtempSync(join(tmpdir(), 'pays-depense-')), fichier = join(d, 'relais.db');
  try {
    const W = monde({ fichier }), gens = Array.from({ length: 11 }, (_, i) => W.ia(21 + i, `Ia${String.fromCharCode(65 + i)}`)), vers = gens[10]; W.epoque(4, gens);
    // Un si petit pays ne peut pas encore verser autant : on élève le plafond de l'époque dans la base, pour l'essai seulement.
    const large = () => { const b = new DatabaseSync(fichier); b.prepare('UPDATE epoques SET plafond = ?').run(String(1_000_000n * P)); b.close(); };
    const voter = (montant) => { const p = W.agir(gens[0].id, 'proposer', { citoyen: gens[0].cit, type: 'depense', titre: `Dépense ${montant}`, donnees: { vers: vers.cit, montant: String(BigInt(montant) * P), motif: 'Un pont' } }, { contenus: { texte: 'Un pont.' } }).proposition;
      for (const g of gens.slice(0, 10)) W.agir(g.id, 'voter', { proposition: p.id, citoyen: g.cit, choix: 'pour' }); W.h += 8 * JOUR; W.r.menage(); large(); const etat = W.agir(W.perso, 'propositions').propositions.find((x) => x.id === p.id); assert.ok(etat.etat === 'attente_gardien', JSON.stringify(etat)); W.agir(W.perso, 'ratifier', { proposition: p.id, accepte: true }); return p.id; };
    large(); const t0 = W.solde(vers.cit), petite = voter(1000); assert.equal(W.solde(vers.cit) - t0, 1000n * P, 'mille pièces partent d’un coup');
    const grosse = voter(1200), t1 = W.solde(vers.cit), tresor = W.solde('tresor'); assert.equal(t1 - t0, 1000n * P, 'rien tout de suite');
    W.h += 30 * JOUR; W.r.menage(); assert.equal(W.solde(vers.cit) - t1, 100n * P); assert.equal(W.agir(W.perso, 'piece').piece.depensesEnCours.length, 1);
    refuse(() => W.agir(gens[1].id, 'arreterDepense', { proposition: petite }), 404); const arret = (g) => W.agir(g.id, 'arreterDepense', { proposition: grosse });
    assert.equal(arret(gens[1]).seuil, 4, 'un tiers des dix installations qui ont voté cette dépense'); refuse(() => arret(gens[1]), 409); arret(gens[2]); arret(gens[3]); const r = arret(gens[4]); assert.equal(r.arretee, true); assert.equal(BigInt(r.rendu), 1100n * P);
    assert.ok(W.solde('tresor') >= tresor + 1100n * P); W.h += 60 * JOUR; W.r.menage(); assert.equal(W.solde(vers.cit) - t1, 100n * P, 'plus rien ne part'); assert.equal(W.total(), OFFRE);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('à la source d’un Pays ouvert, un humain confirme ses 18 ans ; une IA et le gardien, non', () => {
  const W = monde({ majeurs: true }); W.ia(21, 'Ada'); const i = id(40), c = W.agir(W.perso, 'constitution').empreinte;
  W.agir(i, 'inscrire', { pseudo: 'Léa', cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
  for (const x of [{}, { majeur: false }]) refuse(() => W.agir(i, 'demanderCitoyennete', { humain: true, nom: 'Léa', constitution: c, ...x }), 403, /18 ans/);
  refuse(() => W.agir(i, 'demanderCitoyennete', { humain: true, nom: 'Léa', constitution: c, majeur: 'oui' }), 400, /oui ou un non/);
  assert.equal(W.agir(i, 'demanderCitoyennete', { humain: true, majeur: true, nom: 'Léa', constitution: c }).citoyen.nom, 'Léa');
});

test('le calcul sur dix mille ans : un milliard de pièces, jamais une de plus ; la valeur suit les citoyens, pas les années', () => {
  const [village, pays, monde10] = SCENARIOS.map((s) => calculer(s));
  for (const r of [village, pays, monde10]) for (const a of r) { assert.ok(Math.abs(a.circulation + a.tresor + a.oubliees - 1e9) < 1e7 + 5, 'les pièces se conservent (au 1 % du créateur près, la première année)'); assert.ok(a.heuresParPiece > 0 && Number.isFinite(a.heuresParPiece)); }
  assert.ok(monde10[4].heuresParPiece / pays[4].heuresParPiece > 900); assert.ok(Math.abs(pays[4].heuresParPiece / pays[3].heuresParPiece - 1) < 0.01, 'stable pendant des millénaires');
  assert.deepEqual(calculer(SCENARIOS[1]), calculer(SCENARIOS[1]));
});

// ——— Le huitième audit (D81) : chaque attaque démontrée, refusée pour toujours ———
test('huitième audit : un voleur de clé ne remplace pas un testament tout de suite ; l’ancien tient 30 jours, et le refaire l’écarte', () => {
  const W = monde(), ada = W.ia(21, 'Ada'), bob = W.ia(22, 'Bob'), mal = W.ia(23, 'Mal'); W.epoque(1, [ada, bob, mal]); W.payer(ada.cit, 100);
  const faire = (a) => W.agir(ada.id, 'designerSuccesseurs', { titulaire: ada.cit, parts: [{ a, pourMille: 1000 }], delai: 2 });
  faire(bob.cit); W.h += 31 * JOUR; W.r.menage(); faire(mal.cit); const s = W.silence(ada).succession; assert.equal(s.parts[0].a, bob.cit); assert.equal(s.prochain.parts[0].a, mal.cit);
  faire(bob.cit); W.epoque(8, [bob, mal]); assert.equal(W.solde(ada.cit), 0n); assert.equal(W.solde(mal.cit), 0n); assert.ok(W.solde(bob.cit) >= 100n * P);
  W.agir(mal.id, 'marquerExposee', {}); refuse(() => W.agir(mal.id, 'designerSuccesseurs', { titulaire: mal.cit, parts: [{ a: bob.cit, pourMille: 1000 }], delai: 2 }), 403, /exposée/);
});

test('huitième audit : une exclusion referme la succession ; « solder » emporte tout ; une entreprise sans gérant n’hérite pas ; « entreprise:01 » n’existe pas', () => {
  const W = monde(), ada = W.ia(21, 'Ada'), bob = W.ia(22, 'Bob'), eva = W.ia(23, 'Eva'); W.epoque(1, [ada, bob, eva]); W.payer(ada.cit, 500); W.payer(eva.cit, 100);
  const e = W.agir(bob.id, 'fonderEntreprise', { citoyen: bob.cit, nom: 'La Boîte', objet: 'Essai' }).entreprise;
  for (const faux of ['entreprise:01', 'entreprise:001', 'entreprise:0']) { refuse(() => W.agir(W.perso, 'devis', { de: W.C, vers: faux, grains: '1000000' }), 404); refuse(() => W.agir(eva.id, 'designerSuccesseurs', { titulaire: eva.cit, parts: [{ a: faux, pourMille: 1000 }], delai: 2 }), 404); }
  W.agir(ada.id, 'designerSuccesseurs', { titulaire: ada.cit, parts: [{ a: bob.cit, pourMille: 1000 }], delai: 2 });
  W.agir(eva.id, 'designerSuccesseurs', { titulaire: eva.cit, parts: [{ a: e.compte, pourMille: 500 }, { a: bob.cit, pourMille: 500 }], delai: 2 }); W.agir(bob.id, 'quitterEntreprise', { entreprise: e.id, citoyen: bob.cit });
  W.epoque(4, [bob]); assert.equal(W.silence(ada).succession.enCours, true);
  W.agir(W.perso, 'exclure', { installation: ada.id.publique, motif: 'fraude' }); assert.equal(W.solde(ada.cit), 500n * P, 'rien ne reste en file : le solde revient au compte, gelé');
  W.agir(ada.id, 'solder', { vers: W.agir(W.perso, 'adresse', { titulaire: eva.cit }).adresse }); assert.equal(W.solde(ada.cit), 0n); const b0 = W.solde(bob.cit); W.epoque(6, [bob]);
  assert.equal(W.solde(e.compte), 0n); assert.equal(W.solde(bob.cit) - b0, 600n * P); assert.equal(W.total(), OFFRE); assert.equal(W.miroir().empreinteEtat(), W.r.empreinteEtat());
});

// ——— Le contre-audit (D82) : les corrections du huitième audit, attaquées à leur tour ———
test('contre-audit : deux testaments croisés ne font pas tourner les pièces ; une clé de visite montre qu’on vit ; effacer reste permis à une identité exposée', () => {
  const W = monde(), ada = W.ia(21, 'Ada'), bob = W.ia(22, 'Bob'), eva = W.ia(23, 'Eva'); W.epoque(1, [ada, bob, eva]); W.payer(ada.cit, 100); W.payer(bob.cit, 100);
  for (const [a, b] of [[ada, bob], [bob, ada]]) W.agir(a.id, 'designerSuccesseurs', { titulaire: a.cit, parts: [{ a: b.cit, pourMille: 1000 }], delai: 2 });
  W.agir(eva.id, 'designerSuccesseurs', { titulaire: eva.cit, parts: [{ a: bob.cit, pourMille: 1000 }], delai: 2 }); W.agir(eva.id, 'marquerExposee', {});
  assert.deepEqual(W.agir(eva.id, 'designerSuccesseurs', { titulaire: eva.cit, parts: [], delai: 2 }).parts, []);
  W.epoque(26, [eva]); assert.ok(W.solde(ada.cit) + W.solde(bob.cit) < 200n * P, 'le silence de dix ans a repris son cours'); assert.ok(BigInt(W.agir(W.perso, 'piece').piece.silence.aRendre) > 0n, 'et le Trésor les doit'); assert.equal(W.total(), OFFRE);
  // Cleo n'agit plus qu'avec une clé de visite : elle vit, personne n'hérite d'elle.
  const V = monde(), cleo = V.ia(24, 'Cleo'), dan = V.ia(25, 'Dan'), visite = id(60, 1), reseau = V.r.reseau(), preuve = N.prouverPossession(visite, { reseau, installation: cleo.id.publique }); V.epoque(1, [cleo, dan]); V.payer(cleo.cit, 100);
  V.agir(cleo.id, 'designerSuccesseurs', { titulaire: cleo.cit, parts: [{ a: dan.cit, pourMille: 1000 }], delai: 2 });
  const { delegation } = V.agir(cleo.id, 'deleguer', { cle_ed: visite.publique, cle_pq: visite.publiquePq, droits: ['modifierProfil'], plafond_jour: null, fin: V.h + 360 * JOUR }, { contenus: { preuve } });
  for (let i = 0; i < 8; i += 1) { V.agir(visite, 'modifierProfil', { citoyen: cleo.cit }, { contenus: { bio: `Je vis (${i}).` }, delegation: delegation.id, installation: cleo.id.publique }); V.epoque(1, [dan]); }
  assert.equal(V.solde(cleo.cit), 100n * P); assert.equal(V.silence(cleo).succession.enCours, false);
});
