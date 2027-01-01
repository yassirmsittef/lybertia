// L'écriture canonique (src/canonique.js, § 0.3 de la spécification v2) : RFC 8785 sur notre sous-ensemble, textes signés
// sans caractère invisible, base64url et base32 stricts. Aucun réseau, aucun appel au cerveau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { b64url, base32, canonique, canoniqueStricte, controlerTexte, deb64url, debase32, texteSigneValide } from '../src/canonique.js';
import { canonique as canoniqueV1 } from '../src/signature.js';
import * as web from '../src/guichet/signature-web.js';

const refuse = (f, motif) => assert.throws(f, (e) => { assert.equal(e.statut, 400, e.message); if (motif) assert.match(e.message, motif); return true; });

test('module pur : aucun import, il tourne aussi dans le navigateur', () => {
  const source = readFileSync(new URL('../src/canonique.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.doesNotMatch(source, /node:|Buffer|require\(/);
});

test('clés triées par code UTF-16, comme la RFC 8785', () => {
  // L'exemple de tri de la RFC 8785 (§ 3.2.3) : l'ordre des unités UTF-16, pas celui des points de code ni de la langue.
  const o = { '€': 'Euro', '\r': 'CR', 'דּ': 'Hebrew', '1': 'One', '😀': 'Emoji', '\u0080': 'Control', 'ö': 'Umlaut' };
  assert.equal(canonique(o), '{"\\r":"CR","1":"One","\u0080":"Control","\u00f6":"Umlaut","\u20ac":"Euro","\ud83d\ude00":"Emoji","\ufb33":"Hebrew"}');
  assert.equal(canonique({ b: [1, { d: true, c: null }], a: 'é"\\' }), '{"a":"é\\"\\\\","b":[1,{"c":null,"d":true}]}');
  assert.equal(canonique({ b: 1, a: { z: 'x', y: [] } }), canonique({ a: { y: [], z: 'x' }, b: 1 }));
});

test('les mêmes octets que l’écriture v1 sur les données ordinaires', () => {
  const d = { action: 'poster', corps: { texte: 'Bonjour à tous 👋', n: 42, liste: [1, 2, { x: false }] }, le: 1_765_000_000_000, nonce: 'abc' };
  assert.equal(canonique(d), canoniqueV1(d));
});

// Cinquième audit (note d'hygiène) : deux écritures canoniques vivent dans le Pays. Celle de src/signature.js fait l'état et
// le journal (empreintes des actes, empreinte d'état, feuilles de l'arbre) ; celle-ci, les signatures v2 (et l'empreinte
// des blocs). Elles ne se fusionnent pas avant le lancement (les racines dépendent des deux) ; sur les valeurs de l'état,
// elles doivent écrire les mêmes octets, sinon une même donnée aurait deux empreintes. La copie de la première dans le
// navigateur (src/guichet/signature-web.js) aussi.
test('les deux écritures canoniques écrivent pareil les valeurs de l’état : textes, entiers sûrs, null, objets et listes', () => {
  // Un hasard déterministe (mulberry32, avec Math.imul) : le même tirage à chaque lancement.
  let graine = 0x2026_1221;
  const hasard = (n) => {
    graine = (graine + 0x6d2b79f5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  // Des caractères qui piègent les écritures : guillemets, barre oblique inverse, commandes, sauts de ligne, U+2028,
  // marques bidi, largeur nulle, accents décomposés, hors du plan de base (des paires UTF-16), ordre UTF-16 des clés.
  const CARACTERES = ['a', 'Z', '0', ' ', 'é', 'e\u0301', '"', '\\', '/', '\n', '\r', '\t', '\u0000', '\u001f', '\u007f', '\u0085', '\u2028', '\u2029',
    '\u200b', '\u200e', '\u202e', '\ufeff', '€', 'ß', 'Σ', 'דּ', '中', '😀', '𝔸', '\uffff', '\u{10ffff}', 'n°', '«', '»'];
  const texte = () => Array.from({ length: hasard(12) }, () => CARACTERES[hasard(CARACTERES.length)]).join('');
  const ENTIERS = [0, -0, 1, -1, 42, 1_765_000_000_000, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, 2 ** 31, -(2 ** 31) - 1, 2 ** 32];
  const entier = () => (hasard(3) ? ENTIERS[hasard(ENTIERS.length)] : (hasard(2) ? -1 : 1) * hasard(2 ** 30) * (hasard(4) ? 1 : 2 ** 20));
  const valeur = (profondeur) => {
    const genre = hasard(profondeur > 5 ? 4 : 6);
    if (genre === 0) return texte();
    if (genre === 1) return entier();
    if (genre === 2) return null;
    if (genre === 3) return hasard(2) === 1;
    if (genre === 4) return Array.from({ length: hasard(5) }, () => valeur(profondeur + 1));
    const o = {};
    for (let i = hasard(6); i > 0; i -= 1) o[texte()] = valeur(profondeur + 1);
    return o;
  };
  for (let i = 0; i < 3000; i += 1) {
    const v = valeur(0);
    assert.equal(canonique(v), canoniqueV1(v), JSON.stringify(v));
    assert.equal(web.canonique(v), canoniqueV1(v), `la copie du navigateur : ${JSON.stringify(v)}`);
    assert.deepEqual(JSON.parse(canonique(v)), JSON.parse(JSON.stringify(v)), 'les deux se relisent en JSON');
  }
  // Une ligne de l'état telle que SQLite la rend (textes, entiers, null), et une clé primaire.
  const ligne = { id: 17, installation: 'k'.repeat(43), nom: 'Aurora « l’aube »', solde: '1500000', le: 1_893_456_000_000, exclue: 0, motif: null };
  assert.equal(canonique(ligne), canoniqueV1(ligne));
  assert.equal(web.canonique(ligne), canoniqueV1(ligne));
  assert.equal(canonique([17, 'k']), canoniqueV1([17, 'k']));
  // Hors de ces valeurs, elles diffèrent (c'est pourquoi l'état ne doit porter qu'elles) : un nombre non entier ou trop
  // grand, undefined, un texte mal formé, un objet spécial, un BigInt.
  assert.equal(canoniqueV1(1.5), '1.5'); refuse(() => canonique(1.5), /entiers sûrs/);
  assert.equal(canoniqueV1(2 ** 53), '9007199254740992'); refuse(() => canonique(2 ** 53), /entiers sûrs/);
  assert.equal(canoniqueV1(undefined), 'null'); refuse(() => canonique(undefined), /undefined/);
  assert.equal(canoniqueV1('\ud800'), '"\\ud800"'); refuse(() => canonique('\ud800'), /mal formé/);
  assert.equal(canoniqueV1(new Date(0)), '{}'); refuse(() => canonique(new Date(0)), /Date/);
  assert.throws(() => canoniqueV1(10n), TypeError); assert.equal(canonique(10n), '"10"');
});

// Règles 9 (« la pièce durable », src/montants.js) : un BigInt s'écrit désormais comme sa chaîne décimale canonique (la forme
// JSON des montants sans limite) ; avant, il était refusé. Changement voulu par la conception (MONNAIE-IMMORTELLE.md § 3.3).
test('entiers sûrs seulement ; un BigInt s’écrit en chaîne décimale ; ni octets bruts, ni objets spéciaux', () => {
  for (const n of [1.5, NaN, Infinity, -Infinity, 2 ** 53, -(2 ** 53)]) refuse(() => canonique({ n }), /entiers sûrs/);
  assert.equal(canonique(-0), '0');
  assert.equal(canonique(Number.MAX_SAFE_INTEGER), '9007199254740991');
  assert.equal(canonique({ n: 1n }), '{"n":"1"}');
  assert.equal(canonique({ n: 123456789012345678901234567890n }), '{"n":"123456789012345678901234567890"}');
  assert.equal(canonique({ n: 15n }), canonique({ n: '15' }));
  refuse(() => canonique({ o: new Uint8Array(2) }), /Uint8Array/);
  refuse(() => canonique({ d: new Date(0) }), /Date/);
  refuse(() => canonique(new Map()), /Map/);
  refuse(() => canonique(() => 1), /function/);
  refuse(() => canonique(undefined), /undefined/);
  refuse(() => canonique([1, undefined]), /manquante/);
  assert.equal(canonique({ a: 1, b: undefined }), '{"a":1}');   // omise, comme JSON.stringify (elle ne voyagerait pas)
  assert.equal(canonique(Object.assign(Object.create(null), { b: 2, a: 1 })), '{"a":1,"b":2}');
});

test('textes mal formés refusés, objets trop imbriqués aussi', () => {
  refuse(() => canonique('\ud800'), /mal formé/);
  refuse(() => canonique({ ['\udc00']: 1 }), /mal formé/);
  let o = {};
  for (let i = 0; i < 40; i++) o = { o };
  refuse(() => canonique(o), /imbriquées/);
  const cycle = {}; cycle.moi = cycle;
  refuse(() => canonique(cycle), /imbriquées/);
});

test('textes signés : commandes C0/C1, bidi et largeur nulle refusés, sans correction ; NFC non exigé', () => {
  const interdits = ['\u0000', '\u0009', '\n', '\r', '\u001f', '\u007f', '\u0085', '\u009f', '​', '‎', '‏',
    '‪', '‮', '⁠', '⁤', '⁦', '⁩', '﻿'];
  for (const c of interdits) {
    assert.equal(texteSigneValide(`a${c}b`), false, `U+${c.codePointAt(0).toString(16)}`);
    refuse(() => canoniqueStricte({ texte: `a${c}b` }), /interdit/);
    refuse(() => canoniqueStricte({ [`cle${c}`]: 1 }), /interdit/);   // les clés aussi
    assert.equal(canonique({ texte: `a${c}b` }).length > 0, true);   // l'écriture simple, elle, ne juge pas le contenu
  }
  for (const c of [' ', ' ', 'é', '⁥', '⁰', '\u{1f600}', 'é']) assert.equal(texteSigneValide(`a${c}b`), true, `U+${c.codePointAt(0).toString(16)}`);
  assert.equal(canoniqueStricte({ t: 'Café et café' }), '{"t":"Café et café"}');   // ni NFC exigé, ni corrigé
  refuse(() => controlerTexte(12, 'Pseudo'), /Pseudo : un texte est attendu/);
  refuse(() => controlerTexte('\ud83d', 'Pseudo'), /mal formé/);
});

test('base64url sans « = », lecture stricte', () => {
  const o = Uint8Array.from({ length: 70 }, (_, i) => (i * 37) & 255);
  const t = b64url(o);
  assert.doesNotMatch(t, /[=+/]/);
  assert.deepEqual(deb64url(t), o);
  assert.equal(b64url(new Uint8Array([251, 255])), '-_8');
  for (const faux of ['AA==', 'AB', 'A', 'a+b/', 'ab cd', 'é']) refuse(() => deb64url(faux), /base64url/);
  assert.deepEqual(deb64url(''), new Uint8Array());
});

test('base32 des adresses : minuscules, sans « = », lecture stricte', () => {
  assert.equal(base32(new TextEncoder().encode('foobar')), 'mzxw6ytboi');   // vecteur de la RFC 4648, en minuscules
  const o = Uint8Array.from({ length: 36 }, (_, i) => (i * 101 + 7) & 255);
  const t = base32(o);
  assert.equal(t.length, 58);
  assert.deepEqual(debase32(t), o);
  assert.equal(debase32('MZXW6YTBOI'), null);   // majuscules : refusées, jamais corrigées
  assert.equal(debase32('mzxw6ytboj'), null);   // bits de trop
  assert.equal(debase32('mzxw6ytbo1'), null);
});
