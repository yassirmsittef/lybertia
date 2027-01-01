// L'arbre de Merkle (src/arbre.js) : la RFC 6962 rejouée sur ses vecteurs publiés (en SHA-256, la seule forme publiée),
// puis l'arbre du Pays en SHA-512 comparé à une écriture directe de la définition de la RFC ; les preuves d'inclusion,
// vraies et falsifiées ; les paniers de l'état ; la racine incrémentale comparée au recalcul complet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  arbreMerkle, racineMerkle, cheminInclusion, verifierInclusion, hacherFeuille, hacherNoeud,
  PANIERS, BITS_PANIER, PANIER_VIDE, hacherLigne, panierDe, hacherPanier, racinePaniers, racineComplete,
  creerArbrePaniers, creerEtatIncremental, verifierPreuveLigne,
} from '../src/arbre.js';
import { canonique } from '../src/signature.js';

const hex = (b64) => Buffer.from(b64, 'base64url').toString('hex');
const sha = (algo, ...p) => { const h = createHash(algo); for (const x of p) h.update(x); return h.digest(); };

// ——— Les vecteurs de la RFC 6962 (projet Certificate Transparency), en SHA-256 ———
const D = ['', '00', '10', '2021', '3031', '40414243', '5051525354555657', '606162636465666768696a6b6c6d6e6f'].map((h) => Buffer.from(h, 'hex'));
const RACINES_RFC = [
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',   // arbre vide : SHA-256 de rien
  '6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d',
  'fac54203e7cc696cf0dfcb42c92a1d9dbaf70ad9e621f4bd8d98662f00e3c125',
  'aeb6bcfe274b70a14fb067a5e5578264db0fa9b51af5e0ba159158f329e06e77',
  'd37ee418976dd95753c1c73862b9398fa2a2cf9b4ff0fdfe8b30cd95209614b7',
  '4e3bbb1f7b478dcfe71fb631631519a3bca12c9aefca1612bfce4c13a86264d4',
  '76e67dadbcdf1e10e1b74ddc608abd2f98dfb16fbce75277b5232a127f2087ef',
  'ddb89be403809e325750d3d263cd78929c2942b7942a34b77e122c9594a74c8c',
  '5dc9da79a70659a9ad559cb701ded9a2ab9d823aad2f4960cfe370eff4604328',
];
const CHEMINS_RFC = [
  [0, 8, ['96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7', '5f083f0a1a33ca076a95279832580db3e0ef4584bdff1f54c8a360f50de3031e', '6b47aaf29ee3c2af9af889bc1fb9254dabd31177f16232dd6aab035ca39bf6e4']],
  [5, 8, ['bc1a0643b12e4d2d7c77918f44e0f4f79a838b6cf9ec5b5c283e1f4d88599e6b', 'ca854ea128ed050b41b35ffc1b87b8eb2bde461e9e3b5596ece6b9d5975a0ae0', 'd37ee418976dd95753c1c73862b9398fa2a2cf9b4ff0fdfe8b30cd95209614b7']],
  [2, 3, ['fac54203e7cc696cf0dfcb42c92a1d9dbaf70ad9e621f4bd8d98662f00e3c125']],
  [1, 5, ['6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d', '5f083f0a1a33ca076a95279832580db3e0ef4584bdff1f54c8a360f50de3031e', 'bc1a0643b12e4d2d7c77918f44e0f4f79a838b6cf9ec5b5c283e1f4d88599e6b']],
  [0, 1, []],
];

test('RFC 6962 : les racines publiées, de 0 à 8 feuilles', () => {
  const a = arbreMerkle('sha256');
  RACINES_RFC.forEach((r, n) => assert.equal(hex(a.racine(D.slice(0, n))), r, `${n} feuilles`));
});

test('RFC 6962 : les chemins publiés, et leur vérification', () => {
  const a = arbreMerkle('sha256');
  for (const [m, n, chemin] of CHEMINS_RFC) {
    const c = a.chemin(D.slice(0, n), m);
    assert.deepEqual(c.map(hex), chemin, `feuille ${m} sur ${n}`);
    assert.ok(a.verifier(D[m], m, n, c, Buffer.from(RACINES_RFC[n], 'hex')));
  }
});

// ——— L'arbre du Pays : SHA-512, comparé à la définition de la RFC écrite ici en toutes lettres ———
function mthReference(donnees) {
  if (donnees.length === 0) return sha('sha512');
  if (donnees.length === 1) return sha('sha512', Buffer.from([0]), donnees[0]);
  let k = 1;
  while (k * 2 < donnees.length) k *= 2;
  return sha('sha512', Buffer.from([1]), mthReference(donnees.slice(0, k)), mthReference(donnees.slice(k)));
}
const donnees = (n) => Array.from({ length: n }, (_, i) => Buffer.from(`feuille ${i}`));

test('SHA-512 : 0, 1, 2, 3 feuilles et puissances de 2, contre la définition', () => {
  assert.equal(hex(racineMerkle([])), sha('sha512').toString('hex'), 'arbre vide = H()');
  assert.equal(hex(racineMerkle([Buffer.from('a')])), sha('sha512', Buffer.from([0]), Buffer.from('a')).toString('hex'), 'une feuille = H(0x00 ‖ d)');
  assert.equal(hex(racineMerkle([Buffer.from('a'), Buffer.from('b')])),
    sha('sha512', Buffer.from([1]), sha('sha512', Buffer.from([0, 0x61])), sha('sha512', Buffer.from([0, 0x62]))).toString('hex'), 'deux feuilles');
  for (const n of [3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 31, 32, 33, 64, 100, 128]) assert.equal(hex(racineMerkle(donnees(n))), mthReference(donnees(n)).toString('hex'), `${n} feuilles`);
  assert.equal(Buffer.from(racineMerkle(donnees(5)), 'base64url').length, 64);
  // Un texte est pris en UTF-8.
  assert.equal(racineMerkle(['é']), racineMerkle([Buffer.from('é', 'utf8')]));
  assert.equal(hacherFeuille('x'), racineMerkle(['x']));
  assert.equal(hacherNoeud(hacherFeuille('a'), hacherFeuille('b')), racineMerkle(['a', 'b']));
});

test('aucune feuille dupliquée : [a, b, c] et [a, b, c, c] n’ont pas la même racine', () => {
  assert.notEqual(racineMerkle(['a', 'b', 'c']), racineMerkle(['a', 'b', 'c', 'c']));
  assert.notEqual(racineMerkle(['a']), racineMerkle(['a', 'a']));
});

test('preuves d’inclusion : chaque feuille de chaque taille se vérifie', () => {
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 16, 17, 33]) {
    const d = donnees(n), r = racineMerkle(d);
    for (let i = 0; i < n; i += 1) {
      const c = cheminInclusion(d, i);
      assert.ok(verifierInclusion(d[i], i, n, c, r), `feuille ${i} sur ${n}`);
      assert.ok(verifierInclusion(d[i], i, n, c.map((h) => Buffer.from(h, 'base64url')), Buffer.from(r, 'base64url')), 'en octets aussi');
    }
  }
  assert.throws(() => cheminInclusion(donnees(3), 3), /Pas de feuille n° 3/);
  assert.throws(() => cheminInclusion([], 0), /Pas de feuille/);
});

test('preuves falsifiées : toujours refusées, jamais d’exception', () => {
  const d = donnees(11), r = racineMerkle(d);
  for (const i of [0, 4, 9, 10]) {
    const c = cheminInclusion(d, i);
    assert.ok(verifierInclusion(d[i], i, 11, c, r));
    assert.equal(verifierInclusion(Buffer.from('autre'), i, 11, c, r), false, 'donnée changée');
    assert.equal(verifierInclusion(d[i], (i + 1) % 11, 11, c, r), false, 'mauvais indice');
    // La racine ne lie pas la taille : la taille vient de l'entête signé (transactions.nombre). Une taille qui change la
    // forme du chemin est refusée ; une taille qui ne la change pas (feuille 0 de 11 ou de 12) donnerait le même calcul.
    if (i >= 8) assert.equal(verifierInclusion(d[i], i, 16, c, r), false, 'mauvaise taille');
    if (i < 10) assert.equal(verifierInclusion(d[i], i, 4, c, r), false, 'taille plus petite');
    assert.equal(verifierInclusion(d[i], i, 11, c.slice(0, -1), r), false, 'chemin tronqué');
    assert.equal(verifierInclusion(d[i], i, 11, [...c, c[0]], r), false, 'chemin rallongé');
    assert.equal(verifierInclusion(d[i], i, 11, [...c].reverse(), r), false, 'chemin dans le désordre');
    const faux = [...c]; const b = Buffer.from(faux[0], 'base64url'); b[5] ^= 1; faux[0] = b.toString('base64url');
    assert.equal(verifierInclusion(d[i], i, 11, faux, r), false, 'voisin retouché');
    assert.equal(verifierInclusion(d[i], i, 11, c, racineMerkle(d.slice(0, 10))), false, 'autre racine');
  }
  const c = cheminInclusion(d, 2);
  for (const [donnee, i, n, ch, ra] of [
    [d[2], -1, 11, c, r], [d[2], 11, 11, c, r], [d[2], 2, 0, c, r], [d[2], 1.5, 11, c, r], [d[2], 2, 11, 'x', r],
    [d[2], 2, 11, c, 'pas-un-hachage'], [d[2], 2, 11, c, `${r}=`], [d[2], 2, 11, [...c.slice(0, -1), 'AAAA'], r],
    [d[2], 2, 11, c, null], [null, 2, 11, c, r], [42, 2, 11, c, r], [d[2], 2, 11, [null], r],
  ]) assert.equal(verifierInclusion(donnee, i, n, ch, ra), false);
  // Une feuille seule : chemin vide, et rien d'autre.
  assert.ok(verifierInclusion('seule', 0, 1, [], racineMerkle(['seule'])));
  assert.equal(verifierInclusion('seule', 0, 1, [racineMerkle(['x'])], racineMerkle(['seule'])), false);
});

test('séparation feuille / nœud : un nœud intérieur ne passe pas pour une feuille', () => {
  const d = ['a', 'b', 'c', 'd'], r = racineMerkle(d);
  // Sans les préfixes 0x00 / 0x01, la « donnée » F(a) ‖ F(b), à l'indice 0 d'un arbre de 2, mènerait à la racine.
  const fausseFeuille = Buffer.concat([Buffer.from(hacherFeuille('a'), 'base64url'), Buffer.from(hacherFeuille('b'), 'base64url')]);
  const voisin = hacherNoeud(hacherFeuille('c'), hacherFeuille('d'));
  assert.equal(verifierInclusion(fausseFeuille, 0, 2, [voisin], r), false);
  assert.ok(verifierInclusion('a', 0, 4, cheminInclusion(d, 0), r));
});

// ——— Les paniers ———
test('panier, feuille et panier vide : les formules de la spécification (§ M9)', () => {
  const ligne = { id: 'c1', solde: 5 }, cle = ['c1'];
  const attendu = sha('sha512', Buffer.from('pays:feuille:v1\0'), Buffer.from('comptes'), Buffer.from([0]), Buffer.from(canonique(ligne)));
  assert.equal(hacherLigne('comptes', ligne), attendu.toString('base64url'));
  const hc = sha('sha512', Buffer.from('pays:cle:v1\0'), Buffer.from('comptes'), Buffer.from([0]), Buffer.from('["c1"]'));
  assert.equal(panierDe('comptes', cle), (hc[0] << 4) | (hc[1] >> 4));
  assert.equal(PANIER_VIDE, sha('sha512', Buffer.from('pays:panier:v1\0')).toString('base64url'));
  assert.equal(PANIERS, 4096); assert.equal(BITS_PANIER, 12);
  // Ordre des clés de la ligne : sans effet (écriture canonique).
  assert.equal(hacherLigne('comptes', { solde: 5, id: 'c1' }), hacherLigne('comptes', ligne));
  // Les paniers se répartissent sur tout l'intervalle.
  const vus = new Set();
  for (let i = 0; i < 20_000; i += 1) { const p = panierDe('t', [i]); assert.ok(Number.isInteger(p) && p >= 0 && p < 4096); vus.add(p); }
  assert.ok(vus.size > 3900);
  // La clé primaire est toujours une liste non vide, la table un nom sans « \0 ».
  assert.throws(() => panierDe('t', 'c1'), (e) => e.statut === 400 && /liste non vide/.test(e.message));
  assert.throws(() => panierDe('t', []), /liste non vide/);
  assert.throws(() => panierDe('t\0x', ['a']), /Nom de table/);
  assert.throws(() => hacherLigne('', { a: 1 }), /Nom de table/);
  assert.throws(() => hacherLigne('t', 'texte'), /objet ou une liste/);
});

test('hachage d’un panier : trié par (table, clé) en octets, indépendant de l’ordre reçu, doublon refusé', () => {
  const f = [
    { table: 'b', cle: [1], h: hacherLigne('b', { x: 1 }) },
    { table: 'a', cle: [2], h: hacherLigne('a', { x: 2 }) },
    { table: 'a', cle: [10], h: hacherLigne('a', { x: 3 }) },
    { table: 'a', cle: ['é'], h: hacherLigne('a', { x: 4 }) },
  ];
  const h = hacherPanier(f);
  assert.equal(hacherPanier([...f].reverse()), h);
  // Ordre en octets : table « a » avant « b » ; dans « a », « ["é"] » d'abord (« " » = 0x22 < « 1 »), puis « [10] », puis « [2] ».
  const attendu = sha('sha512', Buffer.from('pays:panier:v1\0'), ...[f[3], f[2], f[1], f[0]].map((x) => Buffer.from(x.h, 'base64url')));
  assert.equal(h, attendu.toString('base64url'));
  assert.throws(() => hacherPanier([...f, { ...f[0] }]), /Deux feuilles pour la même ligne/);
  assert.throws(() => hacherPanier([{ table: 'a', cle: [1], h: 'court' }]), /hachage valide/);
  assert.equal(hacherPanier([]), PANIER_VIDE);
});

test('arbre des paniers : vide, mise à jour, chemins de 12 hachages identiques à ceux de la RFC', () => {
  const a = creerArbrePaniers();
  const vides = Array(PANIERS).fill(PANIER_VIDE);
  assert.equal(a.racine(), racinePaniers(vides));
  assert.equal(a.racine(), racineMerkle(vides.map((h) => Buffer.from(h, 'base64url'))));
  const paniers = [...vides];
  for (const [i, n] of [[0, 1], [4095, 2], [1234, 3], [1235, 4], [2048, 5], [0, 6]]) {
    const h = hacherPanier([{ table: 't', cle: [n], h: hacherLigne('t', { n }) }]);
    a.mettreAJour(i, h); paniers[i] = h;
    assert.equal(a.racine(), racinePaniers(paniers), `après le panier ${i}`);
  }
  const brut = paniers.map((h) => Buffer.from(h, 'base64url'));
  for (const i of [0, 1, 1234, 2047, 2048, 4095]) {
    const c = a.chemin(i);
    assert.equal(c.length, 12);
    assert.deepEqual(c, cheminInclusion(brut, i));
    assert.ok(verifierInclusion(brut[i], i, PANIERS, c, a.racine()));
  }
  // Repartir de la table etat_paniers donne le même arbre.
  assert.equal(creerArbrePaniers(a.paniers()).racine(), a.racine());
  assert.throws(() => a.mettreAJour(4096, PANIER_VIDE), /Pas de panier n° 4096/);
  assert.throws(() => a.mettreAJour(0, 'abc'), /non valide/);
  assert.throws(() => creerArbrePaniers([PANIER_VIDE]), /exactement 4096/);
  assert.throws(() => racinePaniers(vides.slice(1)), /exactement 4096/);
});

// Un petit générateur déterministe (les tests doivent se rejouer à l'identique).
function generateur(graine) { let s = graine >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; }; }

test('racine incrémentale = racine recalculée de zéro, à chaque étape (insertions, modifications, suppressions)', () => {
  const alea = generateur(42);
  const etat = creerEtatIncremental();
  const lignes = new Map();   // « table\0clé » → { table, cle, ligne }
  const tables = ['comptes', 'citoyens', 'mouvements', 'plans'];
  assert.equal(etat.racine(), racineComplete([]).racine, 'état vide');
  for (let etape = 0; etape < 12; etape += 1) {
    for (let k = 0; k < 40; k += 1) {
      const table = tables[alea() % tables.length], cle = table === 'mouvements' ? [`c${alea() % 30}`, alea() % 5] : [`id${alea() % 60}`];
      const id = `${table}\0${canonique(cle)}`;
      if (lignes.has(id) && alea() % 3 === 0) { lignes.delete(id); etat.poser(table, cle, null); }
      else { const ligne = { cle: cle.join(':'), valeur: alea() % 1000, texte: `é${alea() % 7}` }; lignes.set(id, { table, cle, ligne }); etat.poser(table, cle, ligne); }
    }
    assert.equal(etat.racine(), racineComplete([...lignes.values()]).racine, `étape ${etape}`);
  }
  // Retirer une ligne absente ne change rien ; reposer la même valeur ne change rien.
  const avant = etat.racine();
  etat.poser('comptes', ['jamais'], null);
  assert.equal(etat.racine(), avant);
  const une = [...lignes.values()][0];
  etat.poser(une.table, une.cle, structuredClone(une.ligne));
  assert.equal(etat.racine(), avant);
  // L'ordre d'arrivée des lignes ne compte pas.
  assert.equal(racineComplete([...lignes.values()].reverse()).racine, avant);
});

test('preuve d’un compte : son panier et un chemin de 12 hachages ; présence, absence, falsifications', () => {
  const etat = creerEtatIncremental();
  for (let i = 0; i < 3000; i += 1) etat.poser('comptes', [`c${i}`], { id: `c${i}`, solde: i * 7 });
  etat.poser('citoyens', ['c5'], { id: 'c5', nom: 'Ada' });
  const racine = etat.racine();
  const p = etat.preuve('comptes', ['c5']);
  assert.equal(p.chemin.length, 12);
  assert.equal(p.panier, panierDe('comptes', ['c5']));
  assert.ok(p.feuilles.some((f) => f.table === 'comptes' && f.cle[0] === 'c5'));
  // Les lignes de cet état d'essai ont pour clé primaire « id » (sixième audit : chaque feuille est liée à sa ligne).
  const bon = { table: 'comptes', cle: ['c5'], ligne: { id: 'c5', solde: 35 }, preuve: p, racine, clesPrimaires: { comptes: ['id'], citoyens: ['id'] } };
  assert.ok(verifierPreuveLigne(bon));
  // Sixième audit : une feuille renommée (même hachage, autre étiquette) ne prouve plus l'absence du compte…
  const renomme = structuredClone(p), f5 = renomme.feuilles.find((f) => f.table === 'comptes' && f.cle[0] === 'c5');
  f5.cle = ['c5bis'];
  assert.equal(verifierPreuveLigne({ ...bon, ligne: null, preuve: renomme }), false, 'feuille renommée : fausse absence');
  // … et une feuille sans sa ligne, ou avec la ligne d'un autre, est refusée.
  const sansLigne = structuredClone(p); delete sansLigne.feuilles[0].ligne;
  assert.equal(verifierPreuveLigne({ ...bon, preuve: sansLigne }), false, 'feuille sans sa ligne');
  const autreLigne = structuredClone(p); autreLigne.feuilles.find((f) => f.cle[0] === 'c5').ligne = { id: 'c5', solde: 0 };
  assert.equal(verifierPreuveLigne({ ...bon, preuve: autreLigne }), false, 'ligne qui ne redonne pas le hachage');
  assert.equal(verifierPreuveLigne({ ...bon, ligne: { id: 'c5', solde: 36 } }), false, 'montant retouché');
  assert.equal(verifierPreuveLigne({ ...bon, ligne: null }), false, 'la ligne existe : pas de preuve d’absence');
  assert.equal(verifierPreuveLigne({ ...bon, cle: ['c6'] }), false, 'autre clé');
  assert.equal(verifierPreuveLigne({ ...bon, table: 'citoyens' }), false, 'autre table');
  assert.equal(verifierPreuveLigne({ ...bon, racine: racineComplete([]).racine }), false, 'autre racine');
  assert.equal(verifierPreuveLigne({ ...bon, preuve: { ...p, chemin: p.chemin.slice(1) } }), false, 'chemin tronqué');
  assert.equal(verifierPreuveLigne({ ...bon, preuve: { ...p, panier: (p.panier + 1) % 4096 } }), false, 'autre panier');
  if (p.feuilles.length > 1) {
    const autres = p.feuilles.filter((f) => f.cle[0] !== 'c5');
    assert.equal(verifierPreuveLigne({ ...bon, preuve: { ...p, feuilles: [p.feuilles.find((f) => f.cle[0] === 'c5'), ...autres.slice(1)] } }), false, 'voisine cachée');
  }
  const etrangere = { table: 'comptes', cle: ['ailleurs'], h: hacherLigne('comptes', { id: 'ailleurs' }), ligne: { id: 'ailleurs' } };
  assert.equal(verifierPreuveLigne({ ...bon, preuve: { ...p, feuilles: [...p.feuilles, etrangere] } }), false, 'feuille d’un autre panier ajoutée');
  assert.equal(verifierPreuveLigne({ ...bon, preuve: null }), false);
  assert.equal(verifierPreuveLigne({}), false);
  // Absence : un compte qui n'existe pas se prouve absent, et ne se prouve pas présent.
  const q = etat.preuve('comptes', ['inconnu']);
  assert.ok(verifierPreuveLigne({ table: 'comptes', cle: ['inconnu'], ligne: null, preuve: q, racine, clesPrimaires: bon.clesPrimaires }));
  assert.equal(verifierPreuveLigne({ table: 'comptes', cle: ['inconnu'], ligne: { id: 'inconnu' }, preuve: q, racine, clesPrimaires: bon.clesPrimaires }), false);
  // La preuve suit l'état : après un changement, l'ancienne preuve ne vaut plus pour la nouvelle racine.
  etat.poser('comptes', ['c5'], { id: 'c5', solde: 0 });
  const r2 = etat.racine();
  assert.equal(verifierPreuveLigne({ ...bon, racine: r2 }), false);
  assert.ok(verifierPreuveLigne({ table: 'comptes', cle: ['c5'], ligne: { id: 'c5', solde: 0 }, preuve: etat.preuve('comptes', ['c5']), racine: r2, clesPrimaires: bon.clesPrimaires }));
});

// P9 : la clé des parrainages (« id », le numéro de la ligne). Avant les règles 13, la ligne d'un parrainage ne porte pas ce
// numéro : sa feuille n'est pas liée, sa preuve est refusée (comme avant), et une voisine de son panier se prouve quand même.
// En règles 13, la ligne porte « id » : la preuve d'un parrainage est liée et acceptée ; une feuille renommée, un autre
// numéro, une ligne sans sa clé, ou une feuille dont on retire la clé sont refusés. Les clés sont celles du Pays (socle.js).
test('P9 : la preuve d’un parrainage, refusée avant les règles 13 (ligne sans numéro), liée et acceptée en règles 13', () => {
  // Un compte et des parrainages rangés dans le même panier (cherchés dans l'ordre, sans hasard).
  const compte = ['c5'], ligneCompte = { titulaire: 'c5', adresse: 'a5', solde: '35', sequence: 0 }, panier = panierDe('pieces_comptes', compte);
  const memePanier = (depuis) => { let k = depuis; while (panierDe('parrainages', [k]) !== panier) k += 1; return k; };
  const k = memePanier(1), absent = memePanier(k + 41);
  for (const avecNumero of [false, true]) {
    const parrainage = (n) => ({ ...(avecNumero ? { id: n } : {}), installation: `i${n}`, le: 1000 + n });
    const etat = creerEtatIncremental();
    for (let n = 1; n <= k + 40; n += 1) etat.poser('parrainages', [n], parrainage(n));
    etat.poser('pieces_comptes', compte, ligneCompte);
    const racine = etat.racine(), p = etat.preuve('parrainages', [k]), q = etat.preuve('pieces_comptes', compte);
    assert.equal(p.panier, q.panier);
    assert.ok(p.feuilles.some((f) => f.table === 'pieces_comptes') && p.feuilles.some((f) => f.table === 'parrainages'));
    // La voisine (le compte) se prouve dans les deux cas ; le parrainage, seulement quand sa ligne porte son numéro.
    assert.ok(verifierPreuveLigne({ table: 'pieces_comptes', cle: compte, ligne: ligneCompte, preuve: q, racine }), `compte (numéro : ${avecNumero})`);
    assert.equal(verifierPreuveLigne({ table: 'parrainages', cle: [k], ligne: parrainage(k), preuve: p, racine }), avecNumero);
    assert.equal(verifierPreuveLigne({ table: 'parrainages', cle: [absent], ligne: null, preuve: etat.preuve('parrainages', [absent]), racine }), avecNumero);
    if (!avecNumero) continue;
    const bon = { table: 'parrainages', cle: [k], ligne: parrainage(k), preuve: p, racine };
    const renomme = structuredClone(p); renomme.feuilles.find((f) => f.table === 'parrainages' && f.cle[0] === k).cle = [absent];
    assert.equal(verifierPreuveLigne({ ...bon, ligne: null, preuve: renomme }), false, 'feuille renommée : fausse absence');
    assert.equal(verifierPreuveLigne({ ...bon, cle: [absent], preuve: renomme }), false, 'feuille renommée : fausse présence');
    assert.equal(verifierPreuveLigne({ ...bon, ligne: null }), false, 'le parrainage existe : pas de preuve d’absence');
    assert.equal(verifierPreuveLigne({ ...bon, ligne: { ...parrainage(k), installation: 'autre' } }), false, 'autre parrain');
    assert.equal(verifierPreuveLigne({ ...bon, ligne: { ...parrainage(k), id: k + 1 } }), false, 'autre numéro');
    const { id: _id, ...sansNumero } = parrainage(k);
    assert.equal(verifierPreuveLigne({ ...bon, ligne: sansNumero }), false, 'ligne sans sa clé');
    const delie = structuredClone(p); delete delie.feuilles.find((f) => f.table === 'parrainages').ligne.id;
    assert.equal(verifierPreuveLigne({ ...bon, preuve: delie }), false, 'feuille dont on retire la clé');
    assert.equal(verifierPreuveLigne({ table: 'pieces_comptes', cle: compte, ligne: ligneCompte, preuve: { ...q, feuilles: delie.feuilles }, racine }), false, 'voisine déliée');
    assert.equal(verifierPreuveLigne({ table: 'parrainages', cle: [absent], ligne: parrainage(absent), preuve: etat.preuve('parrainages', [absent]), racine }), false, 'absent');
  }
});
