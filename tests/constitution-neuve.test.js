// La constitution de naissance d'un réseau neuf (relevé du 11 décembre 2026) : un réseau né avec la pièce durable (règles 9
// et plus) ne naît plus avec les articles 7 et 8 des crédits (« Chaque citoyen en reçoit cent à son arrivée », « chaque
// virement »), mais avec deux articles qui disent ce que fait le code : toute l'offre créée une seule fois, 99 % au Trésor
// commun et 1 % au créateur libéré sur 4 ans, rien pour le seul fait d'exister, la part commune et le plafond du Trésor.
//   · le vrai pays (la refondation, outils/refonder.mjs) et un réseau d'essai né comme la démonstration (la dernière version
//     des règles) naissent avec les seize articles, 7 et 8 sur la pièce, dans les deux langues ; en règles 13, l'article 10
//     demande aussi deux voix pour au moins (avant la naissance : un « pour » et deux abstentions ne suffisent plus) ;
//   · un réseau neuf en règles 9 ou 10 naît avec les quinze articles, 7 et 8 sur la pièce ;
//   · un réseau né en règles 2 à 8 naît encore avec les articles d'origine, et un réseau déjà né garde la constitution de son
//     acte n° 1 (le journal de référence D29 se rejoue avec son article 7 des crédits) : seul un amendement voté la change.
// Toutes les clés viennent de graines fixes ; l'heure est une horloge d'essai ; rien n'est lancé en ligne.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerRelais } from '../src/relais.js';
import * as N from '../src/signature-pq.js';
import { ARTICLES_PIECE, ARTICLE_CITOYENNETE, ARTICLE_INSTITUTIONS, ARTICLE_INTERDIT, ARTICLE_LANGUES, CONSTITUTION_BILINGUE, CONSTITUTION_NAISSANCE } from '../src/constitution.js';
import { REGLES_GARDE } from '../src/pays.js';
import { REGLES_AUDIT5, REGLES_DERNIERES, REGLES_DURABLE, REGLES_ECHANGES, REGLES_PASSATION } from '../src/socle.js';

const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
const ANCIEN_FR = /crédit|virement|cent à son arrivée/i, ANCIEN_EN = /credit|one hundred on arrival|each transfer/i;

// Ce qu'un réseau neuf doit dire de la pièce : articles 7 et 8 exactement ceux de ARTICLES_PIECE, dans les deux langues, et
// plus aucun mot des crédits dans aucun article.
// En règles 13, ces deux articles ont en plus les précisions de D127.
function verifierPiece(articles, regles = REGLES_DERNIERES) {
  for (const n of [7, 8]) {
    const a = articles.find((x) => x.numero === n), attendu = regles >= REGLES_AUDIT5 ? CONSTITUTION_NAISSANCE[n - 1] : ARTICLES_PIECE[n];
    assert.deepEqual({ titre: a.titre, texte: a.texte, en: { titre: a.en.titre, texte: a.en.texte } }, { titre: attendu.titre, texte: attendu.texte, en: { titre: attendu.en.titre, texte: attendu.en.texte } }, `article ${n}`);
  }
  for (const a of articles) {
    assert.doesNotMatch(a.texte, ANCIEN_FR, `article ${a.numero} (français)`);
    assert.doesNotMatch(a.en.texte, ANCIEN_EN, `article ${a.numero} (anglais)`);
  }
  const a7 = articles.find((x) => x.numero === 7);
  for (const r of [/est la pièce/, /un milliard de pièces/, /quatre-vingt-dix-neuf pour cent au Trésor commun/, /un pour cent au créateur/, /quarante-huitièmes tous les trente jours pendant quatre ans/, /Personne ne reçoit de pièces pour le seul fait d’exister/]) assert.match(a7.texte, r);
  for (const r of [/is the coin/, /one billion coins/, /ninety-nine percent to the common Treasury/, /one percent to the creator/, /forty-eighths every thirty days over four years/, /No one receives coins just for existing/]) assert.match(a7.en.texte, r);
  // Ce qui attend une décision du créateur n'est pas tranché par le texte de naissance (MONNAIE.md, « Les articles 7 et 8,
  // à voter ») : ni achat, ni vente, ni échange contre de l'argent réel.
  assert.doesNotMatch(a7.texte, /achète|vend|convert|argent réel/);
  assert.doesNotMatch(a7.en.texte, /\bbuy|\bsold\b|\bsell|convert|real money/);
  const a8 = articles.find((x) => x.numero === 8);
  assert.match(a8.texte, /deux pour cent au départ, cinq pour cent au plus/);
  assert.match(a8.en.texte, /two percent at the start, five percent at most/);
}

// Un réseau neuf, comme la démonstration : la clé du créateur jouée par le gardien (graine 3), le nœud (graine 2).
function fonder(regles) {
  const perso = id(3), c = { h: Date.parse('2031-03-01T08:00:00Z'), perso };
  c.r = creerRelais({ horloge: () => c.h, gardiens: [perso.publique], noeud: id(2, 2),
    genese: { regles, piece: regles >= REGLES_DURABLE ? { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } : {} } });
  c.v2 = (i, action, corps = {}) => { c.h += 1000; return c.r.traiter(N.envelopperV2(i, c.r.reseau(), action, corps, { maintenant: c.h })); };
  c.ins = (i, pseudo) => c.v2(i, 'inscrire', { pseudo, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, ...(regles >= REGLES_DURABLE ? { secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } } : {}) });
  return c;
}

test('le vrai pays (la refondation) naît avec seize articles, 7 et 8 sur la pièce ; personne n’y reçoit rien pour exister', async () => {
  const { refonder } = await import('../outils/refonder.mjs');
  const dossier = join(mkdtempSync(join(tmpdir(), 'constitution-neuve-')), 'pays-reel');
  const perso = id(3);   // une clé d'essai jetable : jamais celle du créateur
  let h = Date.parse('2031-01-01T08:00:00Z');
  const r = await refonder({ dossier, nom: 'Le Pays d’essai', createur: { personnelle: `${perso.publique}:${perso.cle}` }, horloge: () => h });
  assert.equal(r.regles, REGLES_DERNIERES);
  const noeud = N.identiteDepuisGraine(JSON.parse(readFileSync(join(dossier, 'noeud.json'), 'utf8')).graine, 2);
  const s = creerRelais({ fichier: join(dossier, 'relais.db'), horloge: () => h, gardiens: [perso.publique], noeud });
  try {
    // Le gardien est dans l'état du pays, pas dans un réglage : le serveur ne dit « sans gardien » que si c'est vrai (essai sur Debian 13).
    const nu = creerRelais({ fichier: join(dossier, 'relais.db'), horloge: () => h, noeud }); assert.equal(nu.sansGarde(), false); nu.fermer();
    const vide = creerRelais({ fichier: ':memory:', horloge: () => h }); assert.equal(vide.sansGarde(), true); vide.fermer();
    // L'acte n° 1 porte les seize articles : c'est lui qu'un miroir rejoue, à jamais.
    const acte1 = s.lireJournal(0)[0].contenu;
    assert.equal(acte1.articles.length, 16);
    assert.deepEqual(acte1.articles.map((a) => a.numero), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    verifierPiece(acte1.articles);
    assert.equal(acte1.articles[14].texte, ARTICLE_LANGUES.texte);
    assert.equal(acte1.articles[15].texte, ARTICLE_INTERDIT.texte.replace('Chaque gardien d’une porte', 'Chaque responsable d’une porte'));
    // D127 : ce que ces articles disaient mal ou ne disaient pas, dans les deux langues, avec les nombres du code.
    const art = (n) => acte1.articles[n - 1], dit = (n, fr, en) => { assert.ok(art(n).texte.includes(fr), `article ${n} : ${fr}`); assert.ok(art(n).en.texte.includes(en), `article ${n} : ${en}`); };
    dit(2, 'est rattaché à une installation', 'is attached to an installation');
    dit(6, 'l’aide à fabriquer ou à obtenir des armes', 'help with making or obtaining weapons'); dit(6, 'ils les votent', 'they adopt them by a vote');
    dit(7, 'on en gagne par son travail', 'they can be earned through work');
    dit(8, 'cinq pour cent au plus, avec un minimum par paiement', 'five percent at most, with a minimum per payment');
    dit(8, 'Sauf pour rendre ses pièces à qui revient après un long silence', 'Except to give back their coins to those who return after a long silence');
    dit(10, 'les charges qui donnent un pouvoir demandent au moins les deux tiers', 'the offices that give power require at least two thirds');
    dit(12, 'préparer des chantiers', 'prepare work projects');
    dit(13, 'les votes sur la monnaie (sauf son échange contre de l’argent) et sur les règles', 'votes on money (except its exchange for real money) and on the rules');
    dit(13, 'il peut aussi, sans vote, suspendre, exclure, retirer un contenu', 'they may also, without a vote, suspend, exclude, withdraw content');
    dit(13, 'a ses cinq membres et qu’assez d’installations différentes, trente au moins', 'has its five members and enough different installations, thirty at least');
    assert.deepEqual([REGLES_GARDE.sieges, REGLES_GARDE.electeursPourRenoncer], [5, 30]);
    assert.doesNotMatch(art(13).texte, /au moins trois membres/); assert.doesNotMatch(art(13).en.texte, /at least three members/);
    // Les autres articles sont ceux de la constitution bilingue, mot pour mot, dans les deux langues.
    // L'article 6 d'un pays neuf est celui de la liberté (D73) ; son article 10 demande deux voix pour au moins (règles 13) ; son article 3 ouvre l'entrée (D121).
    for (const a of CONSTITUTION_BILINGUE.filter((x) => ![2, 6, 7, 8, 10, 12, 13].includes(x.numero)).map((x) => (x.numero === 3 ? ARTICLE_CITOYENNETE : x.numero === 11 ? ARTICLE_INSTITUTIONS : x))) {
      const b = acte1.articles.find((x) => x.numero === a.numero);
      assert.deepEqual([b.titre, b.texte, b.en.titre, b.en.texte], [a.titre, a.texte, a.en.titre, a.en.texte], `article ${a.numero}`);
    }
    assert.match(acte1.articles[9].texte, /adoptée si trois installations au moins ont voté, si deux au moins ont voté pour, et si les voix pour dépassent les voix contre/);
    assert.match(acte1.articles[9].en.texte, /adopted if at least three installations have voted, if at least two have voted for, and if the votes for exceed the votes against/);
    // D110 : l'article 11 dit la même chose dans les deux langues (le Trésorier dépense seul, sans vote ; pas « lui et personne d'autre »).
    assert.match(acte1.articles[10].texte, /le Trésorier dépense seul une petite part du Trésor chaque semaine/);
    assert.match(acte1.articles[10].en.texte, /the Treasurer may spend a small share of the Treasury each week on their own, without a vote;/); assert.doesNotMatch(acte1.articles[10].en.texte, /Treasurer alone/);
    // D126 : l'article 13 compte le délai pour voter depuis le garant, comme le code (D121).
    assert.match(acte1.articles[12].texte, /on vote quatorze jours après avoir eu un garant\.$/); assert.doesNotMatch(acte1.articles[12].texte, /jours de citoyenneté/);
    assert.match(acte1.articles[12].en.texte, /citizens vote from fourteen days after someone has vouched for them\.$/); assert.doesNotMatch(acte1.articles[12].en.texte, /days of citizenship/);
    // La constitution servie est la même, et on devient citoyen en signant son empreinte.
    const v2 = (i, action, corps = {}) => { h += 1000; return s.traiter(N.envelopperV2(i, s.reseau(), action, corps, { maintenant: h })); };
    const ins = (i, p) => v2(i, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
    ins(perso, 'Le créateur');
    const k = v2(perso, 'constitution');
    assert.equal(k.articles.length, 16);
    verifierPiece(k.articles);
    v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: k.empreinte });
    // Les Archives de la fondation comptent seize articles.
    assert.ok(s.pays.publique().journal.some((x) => /16 articles, en français et en anglais ; les deux textes font foi, à égalité\)/.test(x.texte)));
    // Ce que dit l'article 7 est ce que fait le code : un humain parrainé reçoit une adresse pays1…, et zéro pièce.
    const lea = id(8);
    ins(lea, 'Léa');
    const d = v2(lea, 'demanderCitoyennete', { humain: true, nom: 'Léa', constitution: k.empreinte });
    v2(perso, 'parrainer', { demande: d.demande });
    const pf = v2(lea, 'portefeuille', { titulaire: `humain:${lea.publique}` });
    assert.match(pf.adresse, /^pays1/);
    assert.equal(pf.solde, '0');
    assert.deepEqual([r.piece.piece.tresor, r.piece.piece.sequestre], ['990000000000000', '10000000000000']);
  } finally { s.fermer(); }
});

test('un réseau d’essai neuf naît avec la constitution de sa version : 16 articles (règles 11 et plus), 15 (règles 9 et 10), les articles d’origine avant la pièce durable', () => {
  for (const [regles, nombre] of [[REGLES_DERNIERES, 16], [REGLES_PASSATION, 16], [REGLES_ECHANGES, 15], [REGLES_DURABLE, 15]]) {
    const c = fonder(regles);
    try {
      const acte1 = c.r.lireJournal(0)[0].contenu;
      assert.equal(acte1.regles, regles);
      assert.equal(acte1.articles.length, nombre, `règles ${regles}`);
      verifierPiece(acte1.articles, regles);
      // Règles 13 : l'article 10 dit ce que fait le code (deux voix pour au moins) ; avant, celui d'origine.
      const a10 = acte1.articles.find((a) => a.numero === 10), attendu = regles >= REGLES_AUDIT5 ? CONSTITUTION_NAISSANCE[9] : CONSTITUTION_BILINGUE[9];
      assert.deepEqual([a10.titre, a10.texte, a10.en.titre, a10.en.texte], [attendu.titre, attendu.texte, attendu.en.titre, attendu.en.texte], `article 10, règles ${regles}`);
      c.ins(c.perso, 'Créateur');
      const k = c.v2(c.perso, 'constitution');
      verifierPiece(k.articles, regles);
      c.v2(c.perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: k.empreinte });
      assert.match(c.v2(c.perso, 'portefeuille', { titulaire: `humain:${c.perso.publique}` }).adresse, /^essai1/);
      // Un miroir rejoue la genèse et retrouve la même racine.
      const m = creerRelais({ miroir: true });
      try { for (const a of c.r.lireJournal(0)) m.rejouer(a); assert.equal(m.empreinteEtat(), c.r.empreinteEtat()); } finally { m.fermer(); }
    } finally { c.r.fermer(); }
  }
  // Avant la pièce durable (règles 2 à 8), un réseau neuf naît encore avec les quinze articles bilingues d'origine : leurs
  // journaux, et ceux qu'on fera naître pour les essais, restent ce qu'ils étaient.
  const c = fonder(8);
  try {
    const acte1 = c.r.lireJournal(0)[0].contenu;
    assert.equal(acte1.articles.length, 15);
    assert.deepEqual(acte1.articles.map((a) => a.texte), CONSTITUTION_BILINGUE.map((a) => a.texte));
    assert.match(acte1.articles[6].texte, /La monnaie du Pays est le crédit/);
  } finally { c.r.fermer(); }
});

test('un réseau déjà né garde la constitution de son acte n° 1 : le journal de référence D29 se rejoue avec son article 7 des crédits', () => {
  const { actes, empreintes } = JSON.parse(readFileSync(new URL('./journaux/reference-d29.json', import.meta.url), 'utf8'));
  assert.match(actes[0].contenu.articles[6].texte, /La monnaie du Pays est le crédit/);
  const m = creerRelais({ miroir: true });
  try {
    actes.forEach((a, i) => { m.rejouer(a); assert.equal(m.empreinteEtat(), empreintes[i], `acte n° ${a.id}`); });
    const k = m.pays.publique().constitution;
    const a7 = k.articles.find((a) => a.numero === 7);
    assert.match(a7.texte, /La monnaie du Pays est le crédit/);   // seul un amendement voté, ratifié par la garde, le changerait
  } finally { m.fermer(); }
});
