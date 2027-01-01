// Huitième audit (24 décembre 2026), la pièce : ce que devient un exclu, et l'entreprise (règles 13).
//   1. Une exclusion ne prend rien : les vœux de terre et les cautions de parcelle reviennent à l'exclu, et « solder » se refait pendant ses 90
//      jours, avec la caisse d'une entreprise dont tous les gérants sont exclus. Avant, la caisse et ce qui revenait après « solder »
//      restaient gelés, et la caution d'une parcelle finissait au Trésor.
//   2. Ses offres quittent le marché, et une commande qu'il n'avait pas acceptée revient à son client.
//   3. Une entreprise dont tous les gérants sont exclus n'est pas perdue : un associé en devient gérant, dès que la caisse est vide, ou après
//      les 90 jours.
//   4. Une clé prêtée, ou une identité exposée, n'invite pas de gérant ; une clé prêtée ne fait pas quitter une entreprise.
// Et les plafonds :
//   5. La part du créateur, au séquestre, n'est jamais comptée comme tenue par les citoyens.
//   6. Ceux que l'Accueil reçoit ne se connaissent pas : les 25 premières pièces de chacun passent même quand leur famille est pleine, jamais
//      au-delà du compte commun ; et ils ne partagent avec le siège qui les a reçus ni le quota de terre, ni le loyer.
//   7. Les plafonds du jour d'un compte valent aussi pour la terre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creerRelais } from '../src/relais.js';
import { geneseEssai, monde } from './audit7-rejeu-banc.js';
import { G, HEURE, JOUR, pays, refuse, seRejoue } from './audit14-monnaie-banc.js';

const exclure = (W, qui) => W.agir(W.perso, 'exclure', { installation: W.de(qui).publique, motif: 'fraude' });
const solder = (W, qui, vers) => W.agir(W.de(qui), 'solder', { vers: W.adresse(vers) });

test('une exclusion ne prend rien : vœux et cautions reviennent, « solder » se refait, et la caisse d’une entreprise sans autre gérant part avec', () => {
  const W = pays({ riches: ['Ada', 'Fil', 'Gus'] }), { Ada, Bea, Cid, Dan, Fil, Gus } = W.IA;
  W.adopter([W.proposer('quartier', 'Un quartier', { quartiers: [[0, -2]] })]);
  W.menage(8 * JOUR);
  // Fil tient une parcelle (caution : 20 pièces), et attend celle de Gus (250 pièces mises de côté).
  W.agir(W.de(Gus), 'voeuParcelle', { titulaire: Gus, parcelles: ['2:-11'], prixMax: G(40) });
  W.agir(W.de(Fil), 'voeuParcelle', { titulaire: Fil, parcelles: ['3:-11'], prixMax: G(40) });
  W.midi();
  assert.deepEqual(['2:-11', '3:-11'].map((p) => W.r.terre.parcelle(p).parcelle.titulaire), [Gus, Fil]);
  W.agir(W.de(Fil), 'voeuParcelle', { titulaire: Fil, parcelles: ['2:-11'], prixMax: G(250) });
  // Son entreprise (Hal n'y est qu'associé) ; une vente livrée à Bea, qui ne répond pas ; une commande de Cid, pas encore acceptée.
  const ent = W.entreprise(Fil, 'Atelier Fil', { Hal: 'associé' });
  W.payer(Fil, ent.compte, 100); W.payer(W.C, Bea, 100); W.payer(W.C, Cid, 100);
  const vente = W.livrer(W.commander(Bea, Fil, 50), W.de(Fil)), deCid = W.commander(Cid, Fil, 30), cid = W.solde(Cid);
  // Et un achat de Fil, accepté par Dan, qui ne livrera pas : ces 40 pièces au séquestre n'empêchent pas de solder le reste.
  const achat = W.commander(Fil, Dan, 40); W.agir(W.de(Dan), 'repondreCommande', { commande: achat, accepte: true });
  const offre = W.offre(Fil, 15), deLAtelier = W.offre(ent.compte, 25, W.de(Fil));
  const avant = W.solde(Fil), tresor = W.solde('tresor'), somme = () => W.r.comptesPieces().reduce((a, c) => a + BigInt(c.solde), 0n), total = somme();
  exclure(W, Fil);
  // Le vœu et la caution sont revenus sur son compte ; Cid est remboursé ; ses offres ont quitté le marché ; le Trésor n'a rien pris.
  assert.equal(W.solde(Fil) - avant, BigInt(G(270)));
  assert.equal(W.solde(Cid) - cid, BigInt(G(30)));
  assert.equal(W.etat(deCid, Cid), 'remboursee');
  assert.deepEqual([W.solde('tresor') - tresor, somme()], [0n, total]);
  const offres = W.agir(W.de(Ada), 'offres').offres.map((o) => o.id);
  assert.ok(!offres.includes(offre.id) && !offres.includes(deLAtelier.id));
  for (const o of [offre, deLAtelier]) refuse(() => W.acheter(Ada, o), 409, /^Cette offre n’est plus ouverte\.$/);
  // « solder » : ses comptes, et la caisse de l'atelier dont il est le seul gérant. Une seconde fois tout de suite, il n'y a rien.
  const dan = W.solde(Dan), fil = W.solde(Fil);
  assert.equal(BigInt(solder(W, Fil, Dan).solde), fil + BigInt(G(100)));
  assert.deepEqual([W.solde(Fil), W.solde(ent.compte), W.solde(Dan) - dan], [0n, 0n, fil + BigInt(G(100))]);
  refuse(() => solder(W, Fil, Dan), 409, /^Vos comptes sont vides/);
  // Bea n'a pas répondu en sept jours : sa commande est payée à Fil, qui solde de nouveau.
  W.menage(8 * JOUR);
  assert.deepEqual([W.etat(vente, Bea), W.solde(Fil)], ['validee', BigInt(G(50))]);
  solder(W, Fil, Dan);
  assert.equal(W.solde(Fil), 0n);
  // Quatorze jours après l'acceptation, son achat jamais livré lui revient : il solde une troisième fois.
  W.menage(8 * JOUR);
  assert.ok(W.solde(Fil) >= BigInt(G(40)));
  solder(W, Fil, Dan);
  assert.equal(W.solde(Fil), 0n);
  // La parcelle suit son cours sans prendre personne : non bâtie à temps, elle revient à la réserve, et l'archive ne parle plus de caution.
  for (let j = 0; j < 9; j += 1) W.menage(8 * JOUR);
  assert.equal(W.r.terre.parcelle('3:-11').parcelle.titulaire, null);
  assert.ok(W.archives().includes('La parcelle 3:-11 n’a pas été bâtie à temps : elle retourne à la réserve.'));
  // Après 90 jours, c'est fini : ce qui reviendrait resterait gelé, sans être pris.
  W.menage(3 * JOUR);
  refuse(() => solder(W, Fil, Dan), 403, /Le délai de 90 jours est passé/);
  refuse(() => solder(W, Gus, Dan), 409, /sert à une installation exclue : elle envoie toutes ses pièces/);
  seRejoue(W);
  W.r.fermer();
});

test('une entreprise dont tous les gérants sont exclus : un associé en devient gérant dès que la caisse est vide, ou après 90 jours ; jamais tant qu’un gérant reste', () => {
  const W = pays({ riches: ['Ada', 'Fil'] }), { Ada, Bea, Dan, Fil, Gus, Hal, Ida } = W.IA;
  const seul = W.entreprise(Fil, 'Atelier Fil', { Hal: 'associé' }), deux = W.entreprise(Gus, 'Maison Gus', { Fil: 'gérant', Ida: 'associé' }), oubli = W.entreprise(Bea, 'Forge Bea', { Ida: 'associé' });
  for (const e of [seul, deux, oubli]) W.payer(Fil, e.compte, 100);
  const reprendre = (e, qui) => W.agir(W.de(qui), 'inviterAssocie', { entreprise: e.id, citoyen: qui, role: 'gérant' });
  refuse(() => reprendre(seul, Hal), 403, /^Seul un gérant invite des associés\.$/);
  exclure(W, Fil); exclure(W, Bea);
  // Gus reste gérant de sa maison : Fil, gérant lui aussi, n'en emporte rien, et personne d'autre n'y devient gérant.
  refuse(() => reprendre(deux, Ida), 403, /^Seul un gérant invite des associés\.$/);
  // La caisse de l'atelier est encore à Fil pendant 90 jours : Hal attend qu'elle soit vide.
  refuse(() => reprendre(seul, Hal), 409, /ont 90 jours pour emporter sa caisse/);
  refuse(() => reprendre(seul, Ada), 403, /^Seul un gérant invite des associés\.$/);
  solder(W, Fil, Dan);
  assert.deepEqual([seul, deux, oubli].map((e) => W.solde(e.compte)), [0n, BigInt(G(100)), BigInt(G(100))]);
  assert.deepEqual(reprendre(seul, Hal), { entreprise: seul.id, invite: Hal, role: 'gérant', etat: 'membre' });
  assert.ok(W.archives().some((x) => /^Hal( n° \d+)? devient gérant de « Atelier Fil », qui n’en avait plus\.$/.test(x)), W.archives().slice(0, 6).join('\n'));
  // L'atelier vit de nouveau : Hal vend en son nom, et la caisse ne part plus avec l'exclu.
  W.vendre(Ada, seul.compte, 40, W.de(Hal));
  assert.equal(W.solde(seul.compte), BigInt(G(40)));
  refuse(() => solder(W, Fil, Dan), 409, /^Vos comptes sont vides/);
  // Bea n'emporte rien : après ses 90 jours, Ida reprend la forge, avec sa caisse.
  W.menage(89 * JOUR);
  refuse(() => reprendre(oubli, Ida), 409, /ont 90 jours pour emporter sa caisse/);
  W.menage(2 * JOUR);
  reprendre(oubli, Ida);
  W.payer(oubli.compte, Dan, 10, W.de(Ida));
  seRejoue(W);
  W.r.fermer();
});

test('une clé prêtée ou une identité exposée n’invite pas de gérant ; une clé prêtée ne fait pas quitter une entreprise', () => {
  const W = pays({ riches: ['Ada'] }), { Ada, Bea, Cid, Dan, Eve } = W.IA;
  const e = W.entreprise(Bea, 'Forge Bea'), x = W.entreprise(Cid, 'Atelier Cid');
  for (const y of [e, x]) W.payer(Ada, y.compte, 300);
  // Bea prête une clé « * » à une pièce par jour : elle invite encore un associé, jamais un gérant, et ne sort pas Bea de sa forge.
  const pretee = W.preter(Bea, ['*'], 1);
  refuse(() => pretee('inviterAssocie', { entreprise: e.id, citoyen: Dan, role: 'gérant' }), 403, /on l’invite avec ses deux clés maîtresses/);
  assert.equal(pretee('inviterAssocie', { entreprise: e.id, citoyen: Dan }).role, 'associé');
  refuse(() => pretee('quitterEntreprise', { entreprise: e.id, citoyen: Bea }), 403, /On quitte une entreprise avec ses deux clés maîtresses/);
  assert.equal(W.agir(W.de(Bea), 'inviterAssocie', { entreprise: e.id, citoyen: Eve, role: 'gérant' }).role, 'gérant');
  // Cid est exposée : 100 pièces par jour au plus. Un gérant de plus aurait payé sans ce plafond.
  W.agir(W.de(Cid), 'marquerExposee', {});
  refuse(() => W.agir(W.de(Cid), 'inviterAssocie', { entreprise: x.id, citoyen: Dan, role: 'gérant' }), 403, /« exposée ».*n’invite pas de gérant/);
  assert.equal(W.agir(W.de(Cid), 'inviterAssocie', { entreprise: x.id, citoyen: Dan }).role, 'associé');
  seRejoue(W);
  W.r.fermer();
});

test('la part du créateur ne passe jamais pour celle des citoyens : les plafonds publiés sont justes dès la naissance, avant qu’il soit citoyen', () => {
  const vus = [], lire = (r) => { const p = r.piece().piece.plafonds; vus.push([p.circuleCitoyens, p.detention, p.ensemble]); };
  const W = monde({ creer: (w) => { const r = creerRelais({ horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: geneseEssai(w.perso) }); lire(r); return r; } });
  lire(W.r);
  assert.deepEqual(vus, [['0', G(500), G(2000)], ['0', G(500), G(2000)]]);
  W.r.fermer();
});

test('ceux que l’Accueil reçoit : les 25 premières pièces de chacun passent, une fois pour toutes, même quand un seul a pris les 500', () => {
  const W = pays({ noms: ['Ada', 'Bea'], riches: [], attendre: 0, plafonds: null }), { Ada, Bea } = W.IA;
  W.menage(31 * JOUR);
  W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: Ada });
  // Le début d'une période de trente jours : tous entrent dans la même.
  W.menage((Math.floor(W.h / (30 * JOUR)) + 1) * 30 * JOUR - W.h + HEURE);
  const recus = Object.fromEntries(['Malin', 'Nel', 'Odo', 'Pia', 'Qi'].map((n, i) => [n, W.entrer(60 + i, n, Ada)])), { Malin, Nel, Odo, Pia, Qi } = recus;
  const plein = /^Ceux que le même siège de l’Accueil a fait entrer pendant les mêmes trente jours partagent un seul plafond : 500 pièces/;
  W.payer(W.C, Bea, 490); W.payer(Bea, Malin, 480); W.payer(W.C, Malin, 20);
  // Nel reçoit ses 25 premières pièces, en deux fois ; pas un grain de plus.
  W.payer(W.C, Nel, 10);
  refuse(() => W.payer(W.C, Nel, 15.1), 403, plein);
  W.payer(W.C, Nel, 15);
  refuse(() => W.payer(W.C, Nel, 0.000001), 403, plein);
  // Elle les passe à un autre de la famille, qui n'y gagne rien : elles ne reviennent pas. Des complices ne les feraient pas passer sans fin.
  W.payer(Nel, Odo, 20);
  refuse(() => W.payer(W.C, Nel, 1), 403, plein);
  // Un travail passe toujours ; et devenir gérant d'une petite caisse aussi, dans la même limite.
  W.vendre(W.C, Odo, 60);
  const e = W.entreprise(Bea, 'Coop Bea'), inviter = (n) => { W.agir(W.de(Bea), 'inviterAssocie', { entreprise: e.id, citoyen: n, role: 'gérant' }); return W.agir(W.de(n), 'repondreAssocie', { entreprise: e.id, citoyen: n, accepte: true }); };
  W.payer(W.C, e.compte, 24);
  inviter(Pia);
  refuse(() => W.payer(W.C, Pia, 2), 403, plein);
  W.payer(W.C, Pia, 1);
  const f = W.entreprise(Ada, 'Coop Ada');
  W.payer(W.C, f.compte, 26);
  W.agir(W.de(Ada), 'inviterAssocie', { entreprise: f.id, citoyen: Qi, role: 'gérant' });
  refuse(() => W.agir(W.de(Qi), 'repondreAssocie', { entreprise: f.id, citoyen: Qi, accepte: true }), 403, /^Devenir gérant, c’est recevoir la caisse : ses 26 pièces compteraient pour ceux que le même siège de l’Accueil/);
  // Un filleul d'un de ces nouveaux est de leur famille, sans premières pièces à lui.
  W.menage(31 * JOUR);
  const Rio = W.entrer(70, 'Rio', Nel);
  refuse(() => W.payer(W.C, Rio, 1), 403, plein);
  W.payer(W.C, Qi, 25);
  seRejoue(W);
  W.r.fermer();
});

test('ces premières pièces ne passent pas au-delà du compte commun, sauf les deux premières, et y pèsent en entier : cent fausses identités n’y gagnent rien', () => {
  const W = pays({ noms: ['Ada', 'Bea', 'Cid', 'Dan'], riches: [], attendre: 0, plafonds: null }), { Ada, Bea, Cid, Dan } = W.IA;
  W.menage(31 * JOUR);
  W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: Ada });
  W.menage((Math.floor(W.h / (30 * JOUR)) + 1) * 30 * JOUR - W.h + HEURE);
  const [Malin, Nel, Odo] = ['Malin', 'Nel', 'Odo'].map((n, i) => W.entrer(60 + i, n, Ada)), commun = () => { const p = W.r.piece().piece.plafonds; return [p.ensembleTenu, p.ensembleBrut]; };
  const plein = /^Toutes ensemble, les identités sans permis d’entrée tiennent déjà [\d\s,]+ pièces/;
  for (const x of [Bea, Cid]) W.payer(W.C, x, 500);
  W.payer(W.C, Dan, 480); W.payer(W.C, Malin, 500);
  // Il reste 20 pièces dans le compte commun : Nel les reçoit, au-delà du plafond de sa famille ; pas une de plus, ni elle, ni Odo.
  W.payer(W.C, Nel, 20);
  assert.deepEqual(commun(), [G(2000), G(2000)]);
  for (const [x, n] of [[Nel, 1], [Odo, 25], [Odo, 2.000001], [Dan, 20]]) refuse(() => W.payer(W.C, x, n), 403, plein);
  // Bea donne 30 pièces au Trésor : la place se rouvre d'autant, pour les premières pièces d'Odo comme pour un autre don.
  W.payer(Bea, 'tresor', 29.4);
  assert.equal(commun()[0], commun()[1]);
  W.payer(W.C, Odo, 25);
  refuse(() => W.payer(W.C, Dan, 20), 403, plein);
  assert.ok(BigInt(commun()[0]) <= BigInt(G(2000)) && commun()[0] === commun()[1], JSON.stringify(commun()));
  seRejoue(W);
  W.r.fermer();
});

test('la terre : un siège de l’Accueil et ceux qu’il fait entrer ne partagent ni le quota, ni le loyer ; un parrain ordinaire et ses filleuls, oui', () => {
  const W = pays({ noms: ['Ada', 'Bea', 'Cid', 'Dan'], riches: [], attendre: 0 }), { Ada, Bea, Cid, Dan } = W.IA;
  W.menage(31 * JOUR);
  W.agir(W.perso, 'nommer', { institution: 'Accueil', citoyen: Ada });
  const Nel = W.entrer(60, 'Nel', Ada), Odo = W.entrer(61, 'Odo', Bea);
  for (const x of [Ada, Bea, Cid, Dan]) W.payer(W.C, x, 300);
  W.menage(61 * JOUR);
  W.adopter([W.proposer('quartier', 'Un quartier', { quartiers: [[0, -2]] })], [Ada, Bea, Cid, Dan, Nel, Odo]);
  W.menage(8 * JOUR);
  for (const x of [Nel, Odo]) W.payer(W.C, x, 80);
  const libres = W.agir(W.perso, 'terre', { quoi: 'quartier', qx: 0, qz: -2 }).parcelles.filter((p) => !p.titulaire).map((p) => p.id);
  const prix = (qui) => Number(W.agir(W.de(qui), 'mesParcelles').prix[qui]) / 1e6, voeu = (qui) => { const id = libres.shift(); W.agir(W.de(qui), 'voeuParcelle', { titulaire: qui, parcelles: [id], prixMax: G(60) }); W.midi(); return id; };
  assert.deepEqual([Ada, Nel, Bea, Odo].map(prix), [33, 33, 33, 33]);
  for (let k = 0; k < 4; k += 1) { voeu(Ada); voeu(Bea); }
  // Ada, de l'Accueil, tient quatre parcelles : Nel paie sa première au prix d'une première. Odo, filleul de Bea, attend ses 90 jours.
  assert.equal(prix(Nel), 33);
  const sien = voeu(Nel);
  assert.equal(W.r.terre.parcelle(sien).parcelle.titulaire, Nel);
  refuse(() => voeu(Odo), 409, /le quota de 4 parcelles est atteint \(parrain et filleuls de moins de 90 jours le partagent\)/);
  seRejoue(W);
  W.r.fermer();
});

test('les plafonds du jour d’un compte valent pour la terre : un vœu, une prise, un loyer ; la liste d’adresses ne la concerne pas', () => {
  const W = pays({ riches: ['Ada', 'Bea'] }), { Ada, Bea, Cid } = W.IA;
  W.adopter([W.proposer('quartier', 'Un quartier', { quartiers: [[0, -2]] })]);
  W.menage(8 * JOUR);
  const libres = W.agir(W.perso, 'terre', { quoi: 'quartier', qx: 0, qz: -2 }).parcelles.filter((p) => !p.titulaire).map((p) => p.id);
  const voeu = (qui, id, max) => W.agir(W.de(qui), 'voeuParcelle', { titulaire: qui, parcelles: [id], prixMax: G(max) }), prendre = (qui, id) => W.agir(W.de(qui), 'prendreParcelle', { titulaire: qui, parcelle: id });
  // Ada règle son compte : 50 pièces par jour, et seulement vers Cid.
  W.agir(W.de(Ada), 'reglerCompte', { titulaire: Ada, plafond_jour: G(50), permis: [W.adresse(Cid)] });
  const politique = /^Plafond du jour atteint \(la politique de ce compte\) : 50 pièces par jour, déjà (\d+) aujourd’hui\.$/;
  refuse(() => voeu(Ada, libres[0], 60), 403, politique);
  voeu(Ada, libres[0], 40);
  refuse(() => prendre(Ada, libres[5]), 403, politique);
  W.midi();
  assert.equal(W.r.terre.parcelle(libres[0]).parcelle.titulaire, Ada);
  prendre(Ada, libres[5]);
  W.agir(W.de(Ada), 'payerLoyer', { parcelle: libres[0], mois: 4 });
  refuse(() => W.agir(W.de(Ada), 'payerLoyer', { parcelle: libres[5], mois: 1 }), 403, politique);
  W.midi();
  W.agir(W.de(Ada), 'payerLoyer', { parcelle: libres[5], mois: 1 });
  // Une identité exposée : 100 pièces par jour, terre comprise, tous ses comptes ensemble.
  W.agir(W.de(Bea), 'marquerExposee', {});
  W.payer(Bea, Cid, 60);
  refuse(() => voeu(Bea, libres[1], 40), 403, /^Plafond du jour atteint \(une identité exposée/);
  voeu(Bea, libres[1], 35);
  seRejoue(W);
  W.r.fermer();
});
