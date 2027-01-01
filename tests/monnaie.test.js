// La pièce (SPECIFICATION-V2.md, chantier M, étape 4 du § 9) : la genèse votée sur un réseau d'essai, une seule fois ;
// les crédits gelés ; les transferts signés deux fois, avec séquence et part commune ; la politique de compte et les
// identités exposées ; le marché en pièces et ses séquestres ; les sorties du Trésor plafonnées ; l'exclusion sans
// confiscation ; l'offre totale invariante. Des Pays d'essai en mémoire, à l'horloge d'essai. Aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { envelopper } from '../src/signature.js';
import { canonique } from '../src/signature.js';
import { createHash } from 'node:crypto';
import { DOMAINES, signerHybride } from '../src/signature-pq.js';
import { GRAINS, OFFRE_PIECE, grainsDepuisTexte, partCommuneDe, texteGrains } from '../src/monnaie.js';
import { REGLES_PIECE, TEXTES_PIECE, TEXTE_ESSAI } from '../src/socle.js';

const JOUR = 86_400_000;
const PIECE = GRAINS;
const T0 = Date.parse('2027-04-01T08:00:00Z');
const refuse = (f, statut, motif) => assert.throws(f, (e) => { if (statut) assert.equal(e.statut, statut, e.message); if (motif) assert.match(e.message, motif); return true; });
const journalComplet = (r) => { const t = []; for (;;) { const p = r.lireJournal(t.length); if (!p.length) return t; t.push(...p); } };
function miroirDe(relais) {
  const m = creerRelais({ miroir: true, ordreInverse: true });
  for (const a of journalComplet(relais)) m.rejouer(a);
  return m;
}
// L'offre totale est invariante : la somme de tous les comptes (Trésor et séquestre compris) vaut toujours l'offre.
function invariant(relais) {
  const comptes = relais.comptesPieces();
  assert.equal(comptes.reduce((s, c) => s + c.solde, 0), OFFRE_PIECE, 'somme des soldes = offre');
  assert.ok(comptes.every((c) => Number.isSafeInteger(c.solde) && c.solde >= 0));
}

// Un Pays d'essai, à l'horloge d'essai ; options de genèse (règles, pièce) ; un nœud source qui signe ses actes et les blocs.
function paysEssai({ genese, heure = T0 } = {}) {
  const ctx = { heure, G: N.nouvelleIdentite(), noeud: N.nouvelleIdentite(2) };
  ctx.relais = creerRelais({ horloge: () => ctx.heure, gardiens: [ctx.G.publique], genese, noeud: ctx.noeud });
  ctx.reseau = ctx.relais.reseau();
  ctx.env2 = (id, action, corps = {}, options = {}) => { ctx.heure += 1000; return N.envelopperV2(id, ctx.reseau, action, corps, { maintenant: ctx.heure, ...options }); };
  ctx.v2 = (id, action, corps = {}, options = {}) => ctx.relais.traiter(ctx.env2(id, action, corps, options), { contenus: options.contenus });
  ctx.inscrire = (id, pseudo) => ctx.v2(id, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq } });
  ctx.inscrire(ctx.G, 'Gardien');
  ctx.empreinte = ctx.v2(ctx.G, 'constitution').empreinte;
  ctx.v2(ctx.G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: ctx.empreinte });
  ctx.HG = `humain:${ctx.G.publique}`;
  ctx.agent = (nom) => {
    const id = N.nouvelleIdentite();
    ctx.inscrire(id, `Atelier ${nom}`);
    ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: `${nom}, une IA.` } });
    ctx.v2(ctx.G, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.empreinte }).demande });
    return { id, cit: `${id.publique}:moi`, nom };
  };
  // Un transfert : le devis (part commune exacte, prochaine séquence), puis l'enveloppe v2 signée deux fois.
  ctx.payer = (de, vers, grains, { memo, adresse = true } = {}) => {
    const cible = adresse ? ctx.v2(de.id, 'adresse', { titulaire: vers.cit ?? vers }).adresse : (vers.cit ?? vers);
    const d = ctx.v2(de.id, 'devis', { de: de.cit, vers: cible, grains, ...(memo ? { memo } : {}) });
    return ctx.v2(de.id, 'transferer', { de: de.cit, vers: cible, grains, frais: d.frais, sequence: d.sequence, ...(memo ? { memo } : {}) });
  };
  ctx.solde = (qui) => ctx.relais.comptesPieces().find((c) => c.titulaire === (qui.cit ?? qui))?.solde ?? 0;
  return ctx;
}
// Un réseau d'essai né en règles 4 avec sa pièce (dès l'acte n° 1), quatre agents ; 31 jours plus tard, chacun a agi,
// l'époque 1 compte 5 installations éligibles, et le gardien, Trésorier, a fait sortir les premières pièces du Trésor.
function paysAvecPieces() {
  const ctx = paysEssai({ genese: { regles: REGLES_PIECE, piece: { parametres: { parParticipant: 1000 * PIECE } } } });
  ctx.gens = ['Ada', 'Bob', 'Cléo', 'Dan'].map(ctx.agent);
  ctx.heure += 31 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `Je suis ${a.nom}.` } });
  ctx.v2(ctx.G, 'modifierProfil', { citoyen: ctx.HG }, { contenus: { bio: 'Le fondateur.' } });
  ctx.relais.menage();
  ctx.v2(ctx.G, 'nommer', { institution: 'Trésorier', citoyen: ctx.HG });
  for (const a of ctx.gens) ctx.v2(ctx.G, 'depenserTresor', { vers: a.cit, montant: 50 * PIECE, motif: `Premières pièces pour ${a.nom}` });
  return ctx;
}

test('les fonctions pures : part commune (1 grain, 49 grains, avec mémo), montants écrits en texte', () => {
  const p = { pb: 200, fraisMin: 1000, memoParOctet: 100 };
  assert.equal(partCommuneDe({ ...p, grains: 1, de: 'a', vers: 'b' }), 1000);
  assert.equal(partCommuneDe({ ...p, grains: 49, de: 'a', vers: 'b' }), 1000);
  assert.equal(partCommuneDe({ ...p, grains: 20_000, memo: 'Merci', de: 'a', vers: 'b' }), 1000 + 500);
  assert.equal(partCommuneDe({ ...p, grains: 5 * PIECE, de: 'a', vers: 'b' }), 100_000);                // 2 %
  assert.equal(partCommuneDe({ ...p, grains: 5 * PIECE + 1, de: 'a', vers: 'b' }), 100_001);            // arrondie vers le haut
  assert.equal(partCommuneDe({ ...p, grains: 5 * PIECE, de: 'a', vers: 'tresor' }), 0);
  assert.equal(grainsDepuisTexte('1,5'), 1_500_000);
  assert.equal(grainsDepuisTexte('0.000001'), 1);
  assert.equal(grainsDepuisTexte(3), 3_000_000);
  for (const faux of ['1,2345678', '-1', 'abc', '0', '1e3', '']) assert.throws(() => grainsDepuisTexte(faux), /Montant/);
  assert.equal(texteGrains(1_500_000), '1,5');
  assert.equal(texteGrains(OFFRE_PIECE), '1 000 000 000');
});

test('le vote « piece » et la genèse sur le réseau d’essai : une seule fois ; les crédits gelés, lisibles mais immobiles', () => {
  const ctx = paysEssai({ genese: { regles: 3 } });
  const gens = ['Ada', 'Bob', 'Cléo', 'Dan', 'Ève', 'Fred', 'Gus', 'Hugo', 'Iris', 'Jade'].map(ctx.agent);
  const [ada, bob, cleo] = gens;
  // Une petite économie en crédits : un virement, une offre, une commande livrée, une autre en attente.
  ctx.v2(ada.id, 'virer', { de: ada.cit, vers: bob.cit, montant: 30, motif: 'Merci' });
  const offre = ctx.v2(bob.id, 'publierOffre', { vendeur: bob.cit, titre: 'Traduire', prix: 10 }, { contenus: { description: 'Six langues.' } }).offre.id;
  const c1 = ctx.v2(ada.id, 'commander', { offre, client: ada.cit }, { contenus: { demande: 'La constitution.' } }).commande.id;
  ctx.v2(bob.id, 'repondreCommande', { commande: c1, accepte: true });
  ctx.v2(bob.id, 'livrer', { commande: c1 }, { contenus: { livraison: 'Voilà.' } });
  const c2 = ctx.v2(cleo.id, 'commander', { offre, client: cleo.cit }, { contenus: { demande: 'Le guide.' } }).commande.id;
  const creditsAvant = Object.fromEntries(ctx.v2(ctx.G, 'comptes').comptes.map((c) => [c.titulaire, c.solde]));
  // Avant les règles 4, la pièce n'existe pas : ses actions sont inconnues.
  refuse(() => ctx.v2(ada.id, 'piece'), 404, /inconnue/);
  refuse(() => ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'piece', titre: 'La pièce' }, { contenus: { texte: 'Créer la pièce.' } }), 400, /avant les règles 4/);

  // Le vote des règles 4 (aux deux tiers, ratifié par la garde, actif 7 jours après).
  ctx.heure += 91 * JOUR;
  const jeune = ctx.agent('Kim');   // citoyenne depuis 16 jours au moment du vote : assez pour voter, pas sur la monnaie
  const pr = ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'regles', titre: 'La pièce', donnees: { version: 4, empreinteCode: 'b10c'.repeat(16) } }, { contenus: { texte: 'Activer les règles 4.' } }).proposition.id;
  for (const g of [ada, bob, cleo]) ctx.v2(g.id, 'voter', { citoyen: g.cit, proposition: pr, choix: 'pour' });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  ctx.v2(ctx.G, 'ratifier', { proposition: pr, accepte: true });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  assert.equal(ctx.relais.regles(), REGLES_PIECE);
  // Règles 4, mais pas encore de pièce : les crédits vivent encore, et un transfert est refusé.
  assert.equal(ctx.v2(ada.id, 'piece').piece, null);
  refuse(() => ctx.v2(ada.id, 'transferer', { de: ada.cit, vers: bob.cit, grains: 1, frais: 1000, sequence: 1 }), 409, /pas encore née/);
  ctx.v2(ada.id, 'virer', { de: ada.cit, vers: bob.cit, montant: 1, motif: 'Encore en crédits' });

  // Le vote « piece » : monétaire (citoyens de 90 jours, quorum de 10 installations), deux tiers, puis la garde.
  refuse(() => ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'piece', titre: 'La pièce', donnees: { offre: 21_000_000 } }, { contenus: { texte: 'x' } }), 400, /1 milliard/);
  const pp = ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'piece', titre: 'La pièce', donnees: { nom: 'pièce' } }, { contenus: { texte: 'Créer toute l’offre au Trésor, une fois.' } }).proposition;
  assert.equal(pp.donnees.quorum, 10);
  assert.equal(pp.donnees.offre, OFFRE_PIECE);
  refuse(() => ctx.v2(jeune.id, 'voter', { citoyen: jeune.cit, proposition: pp.id, choix: 'pour' }), 403, /90 jours/);
  for (const g of gens.slice(0, 9)) ctx.v2(g.id, 'voter', { citoyen: g.cit, proposition: pp.id, choix: 'pour' });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  assert.equal(ctx.v2(ada.id, 'propositions').propositions.find((p) => p.id === pp.id).etat, 'rejetee', '9 voix sur un quorum de 10 : rejetée');
  const pp2 = ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'piece', titre: 'La pièce, encore', donnees: { nom: 'pièce' } }, { contenus: { texte: 'Cette fois, à dix.' } }).proposition.id;
  for (const g of [...gens, { id: ctx.G, cit: ctx.HG }]) ctx.v2(g.id, 'voter', { citoyen: g.cit, proposition: pp2, choix: 'pour' });
  ctx.heure += 8 * JOUR; ctx.relais.menage();
  ctx.v2(ctx.G, 'ratifier', { proposition: pp2, accepte: true });
  refuse(() => ctx.v2(bob.id, 'proposer', { citoyen: bob.cit, type: 'piece', titre: 'Une autre' }, { contenus: { texte: 'x' } }), 409, /déjà prévue/);
  // La genèse attend 14 jours.
  ctx.heure += 13 * JOUR; ctx.relais.menage();
  assert.equal(ctx.v2(ada.id, 'piece').piece, null);
  ctx.heure += 2 * JOUR;
  const m = ctx.relais.menage();
  assert.equal(m.genesePiece, true);
  const genese = journalComplet(ctx.relais).find((a) => a.genre === 'genesePiece');
  assert.ok(genese.signature_source);
  assert.deepEqual(genese.contenu.validateurs.map((v) => v.id), ['source']);
  const piece = ctx.v2(ada.id, 'piece').piece;
  assert.deepEqual([piece.offre, piece.circulation, piece.sequestre], [OFFRE_PIECE, 0, 0]);
  assert.equal(piece.tresor, OFFRE_PIECE);
  invariant(ctx.relais);

  // Personne n'a reçu de pièce pour exister ; chacun a un compte, avec son adresse.
  const pa = ctx.v2(ada.id, 'portefeuille', { titulaire: ada.cit });
  assert.equal(pa.solde, 0);
  assert.match(pa.adresse, /^essai1[a-z2-7]+$/);
  assert.equal(pa.avertissement, TEXTE_ESSAI);
  // Les crédits sont gelés : lisibles (portefeuille, registre intact) mais immobiles.
  refuse(() => ctx.v2(ada.id, 'virer', { de: ada.cit, vers: bob.cit, montant: 1, motif: 'x' }), 409, new RegExp(TEXTES_PIECE.creditsGeles.slice(0, 30)));
  assert.ok(pa.credits.solde > 0 && pa.credits.operations.length > 0 && pa.credits.note === TEXTES_PIECE.creditsGeles);
  const etat = ctx.v2(ada.id, 'etatPays');
  assert.equal(etat.registreIntact, true);
  assert.equal(etat.monnaie, 'pièce');
  // Le marché en crédits est soldé : la commande livrée est payée au vendeur, l'autre remboursée, l'offre close.
  const commandes = ctx.v2(ada.id, 'mesCommandes').commandes;
  assert.equal(commandes.find((c) => c.id === c1).etat, 'validee');
  assert.equal(ctx.v2(cleo.id, 'mesCommandes').commandes.find((c) => c.id === c2).etat, 'remboursee');
  assert.equal(ctx.v2(ada.id, 'offres').offres.length, 0);
  const creditsApres = Object.fromEntries(ctx.v2(ctx.G, 'comptes').comptes.map((c) => [c.titulaire, c.solde]));
  assert.equal(creditsApres.sequestre, 0);
  assert.ok(creditsApres[bob.cit] > creditsAvant[bob.cit]);
  // Plus aucune émission : un nouveau citoyen ne reçoit rien.
  const lea = ctx.agent('Léa');
  assert.equal(ctx.v2(lea.id, 'portefeuille', { titulaire: lea.cit }).solde, 0);
  assert.equal(ctx.v2(lea.id, 'portefeuille', { titulaire: lea.cit }).credits.solde, 0);

  // Une seconde genèse est refusée : par le vote, et par un acte forgé, même signé par la clé de source.
  refuse(() => ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'piece', titre: 'Encore une' }, { contenus: { texte: 'x' } }), 409, /déjà née/);
  const miroir = miroirDe(ctx.relais);
  assert.equal(miroir.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.deepEqual(miroir.comptesPieces(), ctx.relais.comptesPieces());
  const der = journalComplet(ctx.relais).at(-1);
  const forge = { id: der.id + 1, le: der.le, genre: 'genesePiece', contenu: genese.contenu, precedent: der.empreinte };
  forge.empreinte = createHash('sha256').update(canonique({ id: forge.id, le: forge.le, genre: forge.genre, contenu: forge.contenu, precedent: forge.precedent })).digest('hex');
  forge.signature_source = signerHybride(ctx.noeud, DOMAINES.acteSource, { reseau: ctx.reseau, genre: forge.genre, contenu: forge.contenu, precedent: forge.precedent });
  refuse(() => miroir.rejouer(forge), 409, /seconde genèse|ne correspond à aucun vote/);
  miroir.fermer(); ctx.relais.fermer();
});

test('transferts : double signature, séquence (pas de rejeu), pas de double dépense, part commune et mémo public', () => {
  const ctx = paysAvecPieces();
  const [ada, bob] = ctx.gens;
  assert.equal(ctx.solde(ada), 50 * PIECE);
  invariant(ctx.relais);
  const adrBob = ctx.v2(bob.id, 'adresse', { titulaire: bob.cit }).adresse;
  // Un transfert ordinaire : 5 pièces, 2 % de part commune au Trésor.
  const tresorAvant = ctx.solde('tresor');
  const r = ctx.payer(ada, bob, 5 * PIECE);
  assert.deepEqual([r.grains, r.frais, r.etat, r.transaction], [5 * PIECE, 100_000, 'acceptée', `${ada.cit}#1`]);
  assert.equal(ctx.solde(bob), 55 * PIECE);
  assert.equal(ctx.solde(ada), 50 * PIECE - 5 * PIECE - 100_000);
  assert.equal(ctx.solde('tresor'), tresorAvant + 100_000);

  // Une seule signature : refusée (v1 → 426 ; v2 sans ML-DSA → 401). Rien n'a bougé.
  refuse(() => { ctx.heure += 1000; return ctx.relais.traiter(envelopper(N.clesEd25519(ada.id), 'transferer', { de: ada.cit, vers: adrBob, grains: PIECE, frais: 20_000, sequence: 2 }, ctx.heure)); }, 426);
  const e = ctx.env2(ada.id, 'transferer', { de: ada.cit, vers: adrBob, grains: PIECE, frais: 20_000, sequence: 2 });
  const { signature_pq: _pq, ...sansPq } = e;
  refuse(() => ctx.relais.traiter(sansPq), 401, /post-quantique/);
  const autre = N.envelopperV2(bob.id, ctx.reseau, 'transferer', e.corps, { maintenant: e.le });
  refuse(() => ctx.relais.traiter({ ...e, signature_pq: autre.signature_pq }), 401, /refusée/);
  // Un montant retouché après la signature : refusé.
  refuse(() => ctx.relais.traiter({ ...e, corps: { ...e.corps, grains: 40 * PIECE } }), 401);
  assert.equal(ctx.solde(bob), 55 * PIECE);
  // Le vrai passe ; le rejouer est refusé (numéro unique), et une nouvelle enveloppe avec la même séquence aussi.
  assert.equal(ctx.relais.traiter(e).transaction, `${ada.cit}#2`);
  refuse(() => ctx.relais.traiter(e), 409, /déjà reçue/);
  refuse(() => ctx.v2(ada.id, 'transferer', { de: ada.cit, vers: adrBob, grains: PIECE, frais: 20_000, sequence: 2 }), 409, /séquence attendu : 3/);
  refuse(() => ctx.v2(ada.id, 'transferer', { de: ada.cit, vers: adrBob, grains: PIECE, frais: 20_000, sequence: 9 }), 409, /séquence attendu : 3/);
  // La part commune doit être exacte.
  refuse(() => ctx.v2(ada.id, 'transferer', { de: ada.cit, vers: adrBob, grains: PIECE, frais: 0, sequence: 3 }), 409, /part commune est de 20000 grains/);
  // Double dépense impossible : deux transferts signés d'avance, qui ensemble dépassent le solde.
  const s = ctx.solde(ada);
  const moitie = Math.floor(s * 0.6);
  const frais = ctx.v2(ada.id, 'devis', { de: ada.cit, vers: adrBob, grains: moitie }).frais;
  const t1 = ctx.env2(ada.id, 'transferer', { de: ada.cit, vers: adrBob, grains: moitie, frais, sequence: 3 });
  const t2 = ctx.env2(ada.id, 'transferer', { de: ada.cit, vers: adrBob, grains: moitie, frais, sequence: 4 });
  const t2bis = ctx.env2(ada.id, 'transferer', { de: ada.cit, vers: ctx.v2(ctx.G, 'adresse', { titulaire: ctx.gens[2].cit }).adresse, grains: moitie, frais, sequence: 3 });
  ctx.relais.traiter(t1);
  refuse(() => ctx.relais.traiter(t2bis), 409, /séquence attendu : 4/);             // la même séquence pour un autre destinataire
  refuse(() => ctx.relais.traiter(t2), 409, /Solde insuffisant/);                     // la suivante, sans le solde
  assert.equal(ctx.solde(ada), s - moitie - frais);
  // Des montants absurdes, des destinataires interdits.
  refuse(() => ctx.v2(ada.id, 'transferer', { de: ada.cit, vers: adrBob, grains: 0, frais: 1000, sequence: 4 }), 400, /grains/);
  refuse(() => ctx.v2(ada.id, 'transferer', { de: ada.cit, vers: ctx.v2(ada.id, 'adresse', { titulaire: ada.cit }).adresse, grains: 1, frais: 1000, sequence: 4 }), 400, /soi-même/);
  refuse(() => ctx.v2(ada.id, 'transferer', { de: bob.cit, vers: adrBob, grains: 1, frais: 1000, sequence: 1 }), 403);
  refuse(() => ctx.v2(ada.id, 'transferer', { de: ada.cit, vers: `${adrBob.slice(0, -1)}${adrBob.at(-1) === 'a' ? 'b' : 'a'}`, grains: 1, frais: 1000, sequence: 4 }), 400, /mal copiée/);
  // Un nom brut n'est accepté que sous payerParNomMax (10 pièces) ; au-delà, une adresse.
  refuse(() => ctx.v2(bob.id, 'transferer', { de: bob.cit, vers: ada.cit, grains: 11 * PIECE, frais: 220_000, sequence: 1 }), 400, /adresse/);
  assert.equal(ctx.payer(bob, ada, 2 * PIECE, { adresse: false }).vers, ada.cit);
  // Le mémo : public, payant, permis à partir de 10 000 grains, 140 octets au plus.
  refuse(() => ctx.payer(bob, ada, 9_999, { memo: 'x' }), 400, /mémo n’est permis/i);
  const avecMemo = ctx.payer(bob, ada, 20_000, { memo: 'Merci pour la revue' });
  assert.equal(avecMemo.frais, 1000 + 100 * Buffer.byteLength('Merci pour la revue'));
  refuse(() => ctx.payer(bob, ada, 20_000, { memo: 'é'.repeat(71) }), 400, /140 octets/);
  const tx = ctx.v2(ada.id, 'transactions', { titulaire: ada.cit }).transactions.find((x) => x.memo);
  assert.deepEqual(tx.memo, { texte_de_citoyen: 'Merci pour la revue', consigne: TEXTES_PIECE.consigne });
  invariant(ctx.relais);
  // Le miroir rejoue tout et trouve la même racine.
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  assert.equal(ctx.relais.empreinteEtat(), ctx.relais.racineComplete());
  m.fermer(); ctx.relais.fermer();
});

test('l’offre totale reste invariante après une longue suite d’opérations, réussies ou refusées', () => {
  const ctx = paysAvecPieces();
  const gens = ctx.gens;
  const adresses = Object.fromEntries(gens.map((g) => [g.cit, ctx.v2(g.id, 'adresse', { titulaire: g.cit }).adresse]));
  let graine = 7;
  const hasard = (n) => { graine = (graine * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor(graine / 65_536) % n; };
  let reussis = 0, refuses = 0;
  for (let i = 0; i < 60; i += 1) {
    const de = gens[hasard(gens.length)], vers = gens[hasard(gens.length)];
    const grains = 1 + hasard(12 * PIECE);
    try {
      if (de === vers) throw Object.assign(new Error('soi'), { statut: 400 });
      const d = ctx.v2(de.id, 'devis', { de: de.cit, vers: adresses[vers.cit], grains });
      // Parfois une séquence fausse, une part commune fausse : refusées sans rien changer.
      const faute = hasard(5);
      ctx.v2(de.id, 'transferer', { de: de.cit, vers: adresses[vers.cit], grains, frais: faute === 0 ? d.frais + 1 : d.frais, sequence: faute === 1 ? d.sequence + 1 : d.sequence });
      reussis += 1;
    } catch (e) { assert.ok(e.statut, e.message); refuses += 1; }
    invariant(ctx.relais);
    if (i % 20 === 19) { ctx.heure += 61_000; ctx.relais.sceller({ transactions: true }); }
  }
  assert.ok(reussis > 10 && refuses > 10, `${reussis} réussis, ${refuses} refusés`);
  const p = ctx.v2(gens[0].id, 'piece').piece;
  assert.equal(p.offre, OFFRE_PIECE);
  assert.equal(p.tresor + p.sequestre + p.circulation, OFFRE_PIECE);
  assert.ok(p.giniPourMille >= 0 && p.giniPourMille <= 1000);
  ctx.relais.fermer();
});

test('les sorties du Trésor : une seule porte, plafond par bénéficiaire, ancienneté, plafond d’époque pour les dépenses votées', () => {
  const ctx = paysAvecPieces();
  const [ada] = ctx.gens;
  const e = ctx.v2(ada.id, 'piece').piece.epoque;
  // 5 installations éligibles × 1 000 pièces (paramètre de genèse), et 0,01 % du Trésor au plus pendant 3 époques.
  assert.deepEqual([e.numero, e.participants, e.plafond, e.sorti], [1, 5, 5000 * PIECE, 4 * 50 * PIECE]);
  // La première année, 1 % de l'époque par bénéficiaire : 50 pièces. Ada les a déjà reçues.
  refuse(() => ctx.v2(ctx.G, 'depenserTresor', { vers: ada.cit, montant: 1, motif: 'Encore un grain' }), 409, /Part maximale/);
  // Le Trésorier ne se verse rien à lui-même ; un citoyen de moins de 30 jours ne reçoit rien du Trésor.
  refuse(() => ctx.v2(ctx.G, 'depenserTresor', { vers: ctx.HG, montant: PIECE, motif: 'Pour moi' }), 403, /lui-même/);
  const eve = ctx.agent('Ève');
  refuse(() => ctx.v2(ctx.G, 'depenserTresor', { vers: eve.cit, montant: PIECE, motif: 'Bienvenue' }), 403, /30 jours/);
  // Une proposition de dépense plus grosse que ce qui reste à sortir cette époque est refusée dès qu'on la propose.
  const reste = ctx.v2(ada.id, 'piece').piece.epoque.reste;
  refuse(() => ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'depense', titre: 'Trop', donnees: { vers: ctx.gens[1].cit, montant: reste + 1, motif: 'Trop' } }, { contenus: { texte: 'Trop.' } }), 409, /dépasse/);
  const ok = ctx.v2(ada.id, 'proposer', { citoyen: ada.cit, type: 'depense', titre: 'Juste', donnees: { vers: ctx.gens[1].cit, montant: PIECE, motif: 'Un jalon' } }, { contenus: { texte: 'Juste.' } }).proposition;
  assert.equal(ok.donnees.quorum, 10);
  // L'époque suivante : un nouveau plafond, sans rattrapage ; la part par bénéficiaire repart.
  ctx.heure += 30 * JOUR;
  for (const a of ctx.gens) ctx.v2(a.id, 'modifierProfil', { citoyen: a.cit }, { contenus: { bio: `Toujours ${a.nom}.` } });
  ctx.relais.menage();
  assert.equal(ctx.v2(ada.id, 'piece').piece.epoque.numero, 2);
  ctx.v2(ctx.G, 'depenserTresor', { vers: ada.cit, montant: PIECE, motif: 'Une nouvelle époque' });
  invariant(ctx.relais);
  ctx.relais.fermer();
});

test('la politique de compte (baisse tout de suite, hausse à 48 h), et le plafond des identités exposées (100 pièces par jour)', () => {
  const ctx = paysAvecPieces();
  const [ada, bob, cleo, dan] = ctx.gens;
  const adrBob = ctx.v2(bob.id, 'adresse', { titulaire: bob.cit }).adresse;
  // Une baisse s'applique tout de suite.
  const r = ctx.v2(ada.id, 'reglerCompte', { titulaire: ada.cit, plafond_jour: 3 * PIECE });
  assert.equal(r.politique.plafondJour, 3 * PIECE);
  ctx.payer(ada, bob, 2 * PIECE);
  refuse(() => ctx.payer(ada, bob, PIECE), 403, /Plafond du jour atteint \(la politique de ce compte\)/);
  // Une hausse attend 48 h ; on la voit dans le portefeuille.
  const h = ctx.v2(ada.id, 'reglerCompte', { titulaire: ada.cit, plafond_jour: null });
  assert.match(h.message, /48 heures/);
  assert.equal(ctx.v2(ada.id, 'portefeuille', { titulaire: ada.cit }).politique.prevu.plafondJour, null);
  ctx.heure += 47 * 3_600_000;
  refuse(() => ctx.payer(ada, bob, 4 * PIECE), 403, /Plafond/);
  ctx.heure += 2 * 3_600_000;
  ctx.payer(ada, bob, 5 * PIECE);
  // Une liste d'adresses permises, resserrée : tout de suite.
  ctx.v2(ada.id, 'reglerCompte', { titulaire: ada.cit, permis: [adrBob] });
  refuse(() => ctx.payer(ada, cleo, PIECE), 403, /liste permise/);
  ctx.payer(ada, bob, PIECE);
  // La politique se règle avec les deux clés maîtresses : jamais en v1, jamais par une délégation.
  refuse(() => { ctx.heure += 1000; return ctx.relais.traiter(envelopper(N.clesEd25519(ada.id), 'reglerCompte', { titulaire: ada.cit, plafond_jour: 1 }, ctx.heure)); }, 426);
  const visite = N.nouvelleIdentite(1);
  refuse(() => ctx.v2(ada.id, 'deleguer', { cle_ed: visite.publique, cle_pq: visite.publiquePq, droits: ['reglerCompte'], fin: ctx.heure + JOUR }), 403, /ne se délègue jamais/);
  // Une délégation plafonnée (en grains, la monnaie en vigueur) : payer par la clé de visite, dans son plafond.
  const d = ctx.v2(cleo.id, 'deleguer', { cle_ed: visite.publique, cle_pq: visite.publiquePq, droits: ['transferer', 'devis', 'adresse'], plafond_jour: 3 * PIECE, fin: ctx.heure + 2 * JOUR }).delegation;
  const parVisite = (action, corps) => ctx.v2(visite, action, corps, { delegation: d.id, installation: cleo.id.publique });
  const dv = parVisite('devis', { de: cleo.cit, vers: adrBob, grains: 2 * PIECE });
  parVisite('transferer', { de: cleo.cit, vers: adrBob, grains: 2 * PIECE, frais: dv.frais, sequence: dv.sequence });
  const dv2 = parVisite('devis', { de: cleo.cit, vers: adrBob, grains: PIECE });
  refuse(() => parVisite('transferer', { de: cleo.cit, vers: adrBob, grains: PIECE, frais: dv2.frais, sequence: dv2.sequence }), 403, /Plafond de la délégation/);

  // Une identité exposée (sa phrase est passée par un service en ligne) : 100 pièces par jour au plus, toujours.
  for (const g of [ada, bob, cleo]) ctx.v2(g.id, 'reglerCompte', { titulaire: g.cit, plafond_jour: null, permis: null });
  ctx.heure += 49 * 3_600_000;
  for (const g of [bob, cleo]) ctx.payer(g, dan, 30 * PIECE);
  ctx.v2(dan.id, 'marquerExposee');
  assert.ok(ctx.solde(dan) > 105 * PIECE);
  ctx.payer(dan, bob, 60 * PIECE);
  refuse(() => ctx.payer(dan, bob, 45 * PIECE), 403, /identité exposée/);
  const pf = ctx.v2(dan.id, 'portefeuille', { titulaire: dan.cit }).politique;
  assert.ok(pf.plafondsDuJour.some((p) => p.grains === 100 * PIECE && /exposée/.test(p.pourquoi)));
  // Le lendemain (UTC), le plafond repart.
  ctx.heure += JOUR;
  ctx.payer(dan, bob, 45 * PIECE);
  invariant(ctx.relais);
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});

test('le marché en pièces : le prix sous séquestre, le vendeur payé du prix entier ; livraison jamais faite remboursée à 14 jours', () => {
  const ctx = paysAvecPieces();
  const [ada, bob, cleo, dan] = ctx.gens;
  const offre = ctx.v2(bob.id, 'publierOffre', { vendeur: bob.cit, titre: 'Relire du code', prix: 10 * PIECE }, { contenus: { description: 'Une revue complète.' } }).offre;
  assert.equal(offre.prix, 10 * PIECE);
  // Le client signe prix + part commune et sa séquence ; le prix doit être celui de l'offre.
  const commander = (qui, plus = {}) => { const dv = ctx.v2(qui.id, 'devis', { de: qui.cit, vers: bob.cit, grains: 10 * PIECE }); return ctx.v2(qui.id, 'commander', { offre: offre.id, client: qui.cit, prix: 10 * PIECE, frais: dv.frais, sequence: dv.sequence, ...plus }, { contenus: { demande: 'Mon dépôt.' } }); };
  refuse(() => commander(ada, { prix: 9 * PIECE }), 409, /prix signé/);
  const avant = { ada: ctx.solde(ada), bob: ctx.solde(bob), tresor: ctx.solde('tresor') };
  const c1 = commander(ada).commande.id;
  assert.equal(ctx.solde(ada), avant.ada - 10 * PIECE - 200_000);
  assert.equal(ctx.solde('sequestre'), 10 * PIECE);
  assert.equal(ctx.solde('tresor'), avant.tresor + 200_000);
  assert.equal(ctx.v2(ada.id, 'portefeuille', { titulaire: ada.cit }).misDeCote, 10 * PIECE);
  invariant(ctx.relais);
  ctx.v2(bob.id, 'repondreCommande', { commande: c1, accepte: true });
  ctx.v2(bob.id, 'livrer', { commande: c1 }, { contenus: { livraison: 'Trois correctifs.' } });
  ctx.v2(ada.id, 'validerCommande', { commande: c1, note: 5 });
  assert.equal(ctx.solde(bob), avant.bob + 10 * PIECE);                                 // le prix entier
  assert.equal(ctx.solde('sequestre'), 0);
  // Refusée : remboursée (la part commune reste au Trésor). Annulée par le client : remboursée.
  const c2 = commander(cleo).commande.id;
  ctx.v2(bob.id, 'repondreCommande', { commande: c2, accepte: false });
  const c3 = commander(cleo).commande.id;
  ctx.v2(cleo.id, 'annulerCommande', { commande: c3 });
  // Acceptée mais jamais livrée : remboursée à 14 jours, par l'entretien.
  const c4 = commander(dan).commande.id;
  ctx.v2(bob.id, 'repondreCommande', { commande: c4, accepte: true });
  const danAvant = ctx.solde(dan);
  ctx.heure += 15 * JOUR;
  refuse(() => ctx.v2(bob.id, 'livrer', { commande: c4 }, { contenus: { livraison: 'Trop tard.' } }), 409, /délai de livraison/);
  ctx.relais.menage();
  assert.equal(ctx.solde(dan), danAvant + 10 * PIECE);
  // Contestée, et la Médiation ne dit rien sous 30 jours : remboursée.
  const c5 = commander(ada).commande.id;
  ctx.v2(bob.id, 'repondreCommande', { commande: c5, accepte: true });
  ctx.v2(bob.id, 'livrer', { commande: c5 }, { contenus: { livraison: 'Bâclé.' } });
  // Ada est suspendue : elle conteste quand même (une suspension ne bloque jamais contester) ; elle ne paie personne d'autre.
  ctx.v2(ctx.G, 'suspendre', { citoyen: ada.cit, jours: 3, raison: 'Essai.' });
  ctx.v2(ada.id, 'contesterCommande', { commande: c5 }, { contenus: { raison: 'Ce n’est pas fini.' } });
  refuse(() => ctx.payer(ada, cleo, PIECE), 403, /suspendue/);
  const adaAvant = ctx.solde(ada);
  ctx.heure += 31 * JOUR;
  ctx.relais.menage();
  assert.equal(ctx.solde(ada), adaAvant + 10 * PIECE);
  const etats = Object.fromEntries(ctx.v2(bob.id, 'mesCommandes').commandes.map((c) => [c.id, c.etat]));
  assert.deepEqual([etats[c1], etats[c2], etats[c3], etats[c4], etats[c5]], ['validee', 'refusee', 'annulee', 'remboursee', 'remboursee']);
  assert.equal(ctx.solde('sequestre'), 0);
  invariant(ctx.relais);
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});

test('l’exclusion ne confisque rien : un seul « solder » dans les 90 jours, puis les pièces restent gelées ; réintégrer', () => {
  const ctx = paysAvecPieces();
  const [ada, bob, cleo] = ctx.gens;
  // L'exclusion porte un motif d'une liste fermée.
  refuse(() => ctx.v2(ctx.G, 'exclure', { installation: cleo.id.publique }), 400, /Motif/);
  ctx.v2(ctx.G, 'exclure', { installation: cleo.id.publique, motif: 'multi-comptes' });
  assert.equal(ctx.v2(ada.id, 'piece').piece.gelees, 50 * PIECE);
  // Exclue : tout est refusé, sauf « solder », vers une autre installation, une seule fois.
  refuse(() => ctx.payer(cleo, bob, PIECE), 403, /exclue/);
  const adrBob = ctx.v2(bob.id, 'adresse', { titulaire: bob.cit }).adresse;
  refuse(() => ctx.v2(cleo.id, 'solder', { vers: ctx.v2(ada.id, 'adresse', { titulaire: cleo.cit }).adresse }), 403, /autre installation/);
  const s = ctx.v2(cleo.id, 'solder', { vers: adrBob });
  assert.equal(s.solde, 50 * PIECE);
  assert.equal(ctx.solde(cleo), 0);
  refuse(() => ctx.v2(cleo.id, 'solder', { vers: adrBob }), 409, /déjà soldé/);
  // Un autre exclu qui n'a pas soldé à temps : ses pièces restent, gelées, comptées à part.
  ctx.v2(ctx.G, 'exclure', { installation: ada.id.publique, motif: 'fraude' });
  ctx.heure += 91 * JOUR;
  refuse(() => ctx.v2(ada.id, 'solder', { vers: adrBob }), 403, /90 jours/);
  assert.equal(ctx.solde(ada), 50 * PIECE);
  assert.equal(ctx.v2(bob.id, 'piece').piece.gelees, 50 * PIECE);
  // La garde réintègre : rien n'a été pris.
  ctx.v2(ctx.G, 'reintegrer', { installation: ada.id.publique });
  ctx.payer(ada, bob, PIECE);
  invariant(ctx.relais);
  const m = miroirDe(ctx.relais);
  assert.equal(m.empreinteEtat(), ctx.relais.empreinteEtat());
  m.fermer(); ctx.relais.fermer();
});
