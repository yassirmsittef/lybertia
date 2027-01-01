// Restes techniques (D49) : le répertoire figé des noms. Le pliage d'un nom (NFKC, minuscules, accents ôtés : socle.js,
// plierNom) dépend de la version d'Unicode de la machine : un caractère ajouté dans une version récente (U+A7CB, Unicode
// 16, la majuscule de « ɤ ») se plie sur une machine et pas sur une autre, et un miroir divergeait de sa source. À partir
// des règles 13, un nom ou un pseudonyme ne prend que des caractères assignés dans Unicode 17.0 (cette table, figée ici),
// hors usage privé, substituts et commandes. Les machines plus anciennes qu'Unicode 17.0 ne savent pas plier tout le
// répertoire : le Relais refuse d'y tourner (relais.js, creerRelais).
// Une machine plus RÉCENTE n'est pas sûre non plus. Unicode garantit la normalisation des caractères déjà assignés, mais
// pas leur catégorie (U+180E est passé d'espace à « format » en Unicode 6.3), ni leur alphabet. Et les textes libres de
// l'état (titres, raisons, motifs…) ne sont pas limités au répertoire : une machine qui assigne un caractère de plus (une
// espace, un caractère de format) les lirait autrement au rejeu. Alors l'empreinte des tables Unicode dont se sert le rejeu
// (EMPREINTE_NOMS, plus bas : les noms sur tout le répertoire, et les textes sur tous les autres points de code) est écrite
// ici ; chaque nœud la recalcule au démarrage (d'un tiers à une demi-seconde, selon la machine et sa charge), et ne démarre
// pas si elle diffère, source comme miroir.
import { createHash } from 'node:crypto';
import { INVISIBLES_NOM, INVISIBLES_PSEUDO, PIEGES_NOM, alphabetsDe, plierNom } from './socle.js';

export const UNICODE_FIGE = '17.0';
// Les plages, en base 36 : « début » ou « début-longueur moins un », séparées par des virgules.
const TABLE = 'w-2m,4g-k7,oq-5,p0-6,p8,pa-j,pv-b0,10x-11,121-1d,13h-2,13l-1i,15c-q,167-5,16o-7h,1e7-1n,1fx-2s,1j4-1m,1kt-1c,1m8-e,1mo-r,1ni,1nk-a,1o0-x,1p3-6k,1vp-7,1vz-1,1w3-l,1wq-6,1wy,1x2-3,1x8-8,1xj-1,1xn-3,1xz,1y4-1,1y7-4,1ye-o,1z5-2,1z9-5,1zj-1,1zn-l,20a-6,20i-1,20l-1,20o-1,20s,20u-4,213-1,217-2,21d,21l-3,21q,21y-g,22p-2,22t-8,233-2,237-l,23u-6,242-1,245-4,24c-9,24n-2,24r-2,24w,25c-3,25i-b,261-6,269-2,26d-7,26n-1,26r-l,27e-6,27m-1,27p-4,27w-8,287-1,28b-2,28l-2,28s-1,28v-4,292-h,29u-1,29x-5,2a6-2,2aa-3,2ah-1,2ak,2am-1,2ar-1,2aw-2,2b2-b,2bi-4,2bq-2,2bu-3,2c0,2c7,2cm-k,2dc-c,2dq-2,2du-m,2ei-f,2f0-8,2fa-2,2fe-3,2fp-1,2fs-2,2fw-1,2g0-3,2g6-9,2gn-l,2ha-2,2he-m,2i2-9,2id-4,2ik-8,2iu-2,2iy-3,2j9-1,2jg-2,2jk-3,2jq-9,2k1-2,2kg-c,2ku-2,2ky-1e,2me-2,2mi-5,2ms-f,2na-p,2o1-2,2o5-h,2oq-n,2pf-8,2pp,2ps-6,2q2,2q7-5,2qe,2qg-7,2qu-9,2r6-2,2rl-1l,2tb-s,2v5-1,2v8,2va-4,2vg-n,2w5,2w7-m,2ww-4,2x2,2x4-6,2xc-9,2xo-3,2yo-1z,30p-z,31t-12,32x-z,33y-e,34e-c,35s-5h,3bb,3bh,3bk-ag,3m2-3,3m8-6,3mg,3mi-3,3mo-14,3nu-3,3o0-w,3oy-3,3p4-6,3pc,3pe-3,3pk-e,3q0-1k,3rm-3,3rs-1u,3tp-v,3uo-p,3vk-2d,3y0-5,3y8-ik,4gw-2g,4jk-l,4kf-n,4lc-j,4m8-c,4mm-2,4mq-1,4n4-2l,4ps-9,4q8-9,4qo-p,4rk-2g,4u8-16,4vk-1x,4xs-u,4yo-b,4z4-b,4zk,4zo-15,50w-4,51c-17,52o-p,53k-a,53y-1p,55q-1s,57k-s,58f-a,58w-9,59c-d,59s-19,5b4-b,5c0-24,5e6-4l,5j0-1n,5kr-e,5l9-1p,5n4-16,5od-a,5ow-16,5q8-et,654-5,65c-11,66g-5,66o-7,66x,66z,671,673-u,680-1g,69i-e,69y-d,6ae-5,6al-i,6b6-2,6ba-8,6bk-2s,6ee-b,6es-q,6fk-c,6g0-x,6hc-w,6io-3v,6mo-ih,75s-a,76o-1eb,8l2-al,8vt-18,8x3,8x9,8xc-1j,8z3-1,8zj-n,90g-6,90o-6,90w-6,914-6,91c-6,91k-6,91s-6,920-6,928-3h,96o-p,97f-2g,9a8-5x,9gw-27,9j5-2d,9ll-2u,9ol-16,9pt-2l,9sg-2d,9v3-1b,9wg-mlo,wi8-1i,wk0-9n,wu8-53,wzk-64,x69-1n,x80-9,x8g-1j,xa8-1x,xce-b,xcw-37,xgf-t,xhc-25,xjj-a,xjy-w,xkw-1i,xmo-d,xn4-9,xng-2u,xqz-r,xs1-5,xs9-5,xsh-5,xsw-6,xt4-6,xtc-1n,xv4-3h,xyo-9,xz4-8mb,16ls-m,16mj-1c,1d6o-a5,1dgw-2x,1dkw-6,1dlf-4,1dlp-p,1dmg-4,1dmm,1dmo-1,1dmr-1,1dmu-i1,1e5s-15,1e74-1e,1e8k-i,1e94-3,1e9c-4,1e9i-3q,1edb,1edd-59,1eiq-5,1eiy-5,1ej6-5,1eje-2,1ejk-6,1ejs-6,1ek9-4,1ekg-b,1ekt-p,1elk-i,1em4-1,1em7-e,1emo-d,1eo0-3e,1erk-2,1err-18,1et3-2f,1evk-c,1ew0,1exc-19,1f28-s,1f34-1c,1f4w-r,1f5s-z,1f71-t,1f80-16,1f9c-t,1fa7-10,1fbc-d,1fcw-4d,1fhc-9,1fhs-z,1fiw-z,1fk0-13,1flc-1f,1fn3-b,1fng-e,1fnw-6,1fo4-1,1fo7-a,1foj-e,1foz-6,1fp7-1,1fpc-1f,1fr4-8m,1g00-l,1g0w-7,1g1s-5,1g1z-15,1g36-8,1g5c-5,1g5k,1g5m-17,1g6v-1,1g70,1g73-m,1g7r-1z,1g9z-8,1gbk-i,1gc4-1,1gcb-w,1gdb-q,1ge7-q,1gg0-1j,1gho-j,1gia-1d,1gjp-1,1gjw-7,1gk5-2,1gk9-s,1gl4-2,1glb-9,1gls-8,1gm8-1r,1gow-12,1gq3-b,1gqo-1h,1gs9-s,1gt4-q,1gu0-p,1gux-3,1gvd-6,1gxs-20,1h1c-1e,1h34-1e,1h4q-19,1h68-9,1h6o-11,1h7t-s,1h8u-1,1heo-u,1hfk-15,1hgr-2,1hgw-1,1hhe-5,1hhs-8,1hiy-19,1hkg-15,1hm8-p,1ho0-r,1hpc-m,1hq8-25,1hsi-z,1htr-1v,1hvx,1hw0-o,1hww-9,1hxc-1g,1hyu-h,1hzk-12,1i0w-2n,1i3l-j,1i4g-h,1i4z-1a,1i80-6,1i88,1i8a-3,1i8f-e,1i8v-a,1i9c-1m,1ib4-9,1ibk-3,1ibp-7,1ibz-1,1ic3-l,1icq-6,1icy-1,1id1-4,1id7-9,1idj-1,1idn-2,1ids,1idz,1ie5-6,1iee-6,1ieo-4,1if4-9,1iff,1ifi,1ifk-11,1ign-9,1igy,1ih1,1ih3-3,1ih8-9,1ihj-1,1iht-1,1iio-2j,1il9-4,1im8-1z,1iog-9,1itc-1h,1iuw-11,1iww-1w,1iz4-9,1izk-c,1j0g-1l,1j28-9,1j2o-j,1j40-q,1j4t-e,1j5c-m,1jb4-1n,1jfk-2a,1ji7-7,1jih,1jik-7,1jit-1,1jiw-t,1jjr-1,1jjv-b,1jkg-9,1jmo-7,1jmy-19,1joa-a,1jpc-1z,1jrk-2a,1ju8-20,1jwg-9,1jz4-7,1k1s-x,1k34-9,1k3k-8,1k3u-18,1k54-d,1k5s-s,1k6o-v,1k7m-l,1k89-d,1kao-6,1kaw-1,1kaz-17,1kca,1kcc-1,1kcf-8,1kcw-9,1kdc-5,1kdj-1,1kdm-10,1keo-1,1ker-5,1kf4-9,1kfk-17,1kgw-9,1ko0-o,1kow-g,1kpe-14,1kqm-s,1kts,1ku8-1d,1kvz-pm,1log-32,1lrk-4,1ls0-5f,1nyo-2q,1o1s-ut,1oww-32y,1s00-g6,1xq8-1l,1z40-fs,1zk0-u,1zkw-9,1zla-28,1znk-9,1zo0-t,1zow-5,1zpc-1x,1zrk-9,1zrv-6,1zs3-k,1zst-i,205c-1l,20cg-2i,20f4-o,20fv-o,20hs-22,20jz-1k,20lr-g,20o0-4,20og-6,20ow-5p1,26f3-v,26io-36,2dbk-3,2dbp-6,2dbx-1,2dc0-82,2dki,2dlc-2,2dlh,2dlw-3,2dm8-az,2fpc-2y,2fsg-c,2fsw-8,2ftc-9,2fto-7,2iv4-70,2j28-c3,2jei-m,2jfk-g,2jgg-19,2jhs-m,2jio-37,2jnk-6t,2juo-12,2jvt-5d,2k1s-1x,2k74-j,2k80-j,2k8w-2e,2kbk-o,2kg0-2c,2kie-1y,2kke-1,2kki,2kkl-1,2kkp-3,2kku-b,2kl7,2kl9-6,2klh-1s,2knb-3,2knh-7,2knq-6,2kny-r,2kor-3,2kow-4,2kp2,2kp6-6,2kpe-9f,2kyw-83,2l72-jh,2lqz-4,2lr5-e,2mm8-u,2mn9-5,2mtc-6,2mtk-g,2mu3-6,2mub-1,2mue-4,2muo-1p,2mxb,2n0g-18,2n1s-d,2n28-9,2n2m-1,2nbk-u,2ncw-1l,2nen,2nrk-15,2nyo-16,2nzz,2o5c-u,2o68-l,2o72-1,2odc-6,2odk-3,2odp-1,2ods-e,2oe8-5g,2ojr-f,2olc-23,2onk-9,2ony-1,2p9t-1v,2pdt-1o,2pkw-3,2pl1-q,2plt-1,2plw,2plz,2pm1-9,2pmc-3,2pmh,2pmj,2pmq,2pmv,2pmx,2pmz,2pn1-2,2pn5-1,2pn8,2pnb,2pnd,2pnf,2pnh,2pnj,2pnl-1,2pno,2pnr-3,2pnw-6,2po4-3,2po9-3,2poe,2pog-9,2por-g,2ppd-2,2pph-4,2ppn-g,2prk-1,2pz4-17,2q0g-2r,2q3k-e,2q41-e,2q4h-e,2q4x-10,2q68-4t,2qcm-s,2qds-17,2qf4-8,2qfk-1,2qg0-5,2qkg-rc,2rbw-g,2rcg-c,2rcw-61,2rj4-b,2rjk,2rk0-b,2rkg-1j,2rm8-9,2rmo-13,2ro0-t,2row-b,2rpc-1,2rps-8,2rr4-9j,2s0w-d,2s1c-c,2s1s-a,2s26-1k,2s3s,2s3x-f,2s4f-b,2s4v-9,2s5c-42,2s9g-2u,2t4w-wyn,3q4g-3dp,3ti8-4gd,3xyo-5rk,43qo-h9,464g-f1,47pc-3t6,4bio-6jt,jny9,jnz4-2n,jo5c-6n';
const PLAGES = TABLE.split(',').map((x) => { const [a, l] = x.split('-'); const d = parseInt(a, 36); return [d, d + (l ? parseInt(l, 36) : 0)]; });
export function dansLeRepertoire(cp) {
  let g = 0, h = PLAGES.length - 1;
  while (g <= h) { const m = (g + h) >> 1; if (cp < PLAGES[m][0]) h = m - 1; else if (cp > PLAGES[m][1]) g = m + 1; else return true; }
  return false;
}
// Le premier caractère d'un texte hors du répertoire figé (« U+XXXX »), ou null.
export function horsDuRepertoire(texte) {
  for (const c of String(texte ?? '')) { const cp = c.codePointAt(0); if (!dansLeRepertoire(cp)) return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`; }
  return null;
}
// Vrai si cette machine connaît au moins la version d'Unicode du répertoire figé.
export const unicodeSuffisant = (v = process.versions.unicode) => { const [a, b] = String(v).split('.').map(Number); const [x, y] = UNICODE_FIGE.split('.').map(Number); return a > x || (a === x && (b || 0) >= (y || 0)); };

// ——— L'empreinte des tables Unicode du rejeu (septième audit, point 1, resté en attente) ———
// Deux parts, hachées ensemble en SHA-256.
// 1. Les noms. Pour chaque caractère du répertoire : sa forme NFKC ; son pliage (plierNom) ; les minuscules autour d'un
//    sigma (la règle du sigma final dépend des caractères voisins) ; ses alphabets (alphabetsDe) ; s'il est une lettre, une
//    espace (« \s » et trim, que le pliage et le rejeu réduisent ou ôtent), un piège des noms (PIEGES_NOM, que vérifie aussi
//    chaque titre cité), un invisible des noms (INVISIBLES_NOM, que le pliage retire) ou un invisible des pseudonymes
//    (INVISIBLES_PSEUDO).
// 2. Les textes libres, qui peuvent porter n'importe quel point de code. Pour tous ceux qui sont hors du répertoire (non
//    assignés, usage privé, commandes) : ceux que cette machine ne classe plus ainsi (attendu : aucun ; une machine plus
//    récente qui assigne un caractère de plus, une espace ou un caractère de format, change donc l'empreinte), ceux qui sont
//    une espace, un caractère de format ou un « ignorable », et si les normalisations et la casse les laissent tels quels.
// Calculée avec Node 24.24.0 (ICU 78.3, Unicode 17.0) ; la même avec Node 24.18.0.
// Si une règle des noms change dans le code, l'empreinte change aussi : c'est voulu (un tel changement change ce
// qu'acceptent les miroirs, il demande une nouvelle version des règles). Une mise à jour de Node qui change ses tables
// Unicode (ICU) arrête aussi tous les nœuds, source comprise, jusqu'à une empreinte revérifiée.
export const EMPREINTE_NOMS = 'KOLSS_MvO5OlTA0SqjWQYxmyzVaYF6LHOT4qC85b0K4';
// La version de Node (et d'ICU) qui donne cette empreinte : celle de service/installer-serveur.sh.
export const NODE_EMPREINTE = '24.24.0', ICU_EMPREINTE = '78.3';
const LETTRE = /\p{L}/u, ESPACE = /\s/;
// Tous les points de code hors du répertoire, en un seul texte. Sauf les substituts (U+D800 à U+DFFF) : leur catégorie est
// fixée pour toujours, et un texte bien formé n'en porte pas.
function texteHorsRepertoire() {
  const morceaux = [];
  let lot = [], suivant = 0;
  const ajouter = (debut, fin) => {
    for (let cp = debut; cp <= fin; cp += 1) {
      if (cp >= 0xD800 && cp <= 0xDFFF) { cp = 0xDFFF; continue; }
      lot.push(cp);
      if (lot.length === 4096) { morceaux.push(String.fromCodePoint(...lot)); lot = []; }
    }
  };
  for (const [debut, fin] of PLAGES) { if (debut > suivant) ajouter(suivant, debut - 1); suivant = fin + 1; }
  ajouter(suivant, 0x10FFFF);
  morceaux.push(String.fromCodePoint(...lot));
  return morceaux.join('');
}
const points = (t) => Array.from(t, (c) => c.codePointAt(0).toString(36)).join(',');
function calculerEmpreinteNoms() {
  const h = createHash('sha256');
  let lot = '';
  for (const [debut, fin] of PLAGES) {
    for (let cp = debut; cp <= fin; cp += 1) {
      const c = String.fromCodePoint(cp);
      lot += `${cp}:${c.normalize('NFKC')}|${plierNom(c)}|${`aΣ${c}`.toLowerCase()}|${`a${c}Σ`.toLowerCase()}|${alphabetsDe(c).join(',')}|`
        + `${LETTRE.test(c) ? 1 : 0}${ESPACE.test(c) ? 1 : 0}${c.trim() ? 0 : 1}${PIEGES_NOM.test(c) ? 1 : 0}${c.replace(INVISIBLES_NOM, '') ? 0 : 1}${INVISIBLES_PSEUDO.test(c) ? 1 : 0}\n`;
      if (lot.length > 65_536) { h.update(lot); lot = ''; }
    }
  }
  h.update(lot);
  // La part 2, en bloc (environ 0,1 seconde) : un seul texte, quelques passages.
  const hors = texteHorsRepertoire();
  h.update([`hors:${hors.length}`,
    points(hors.replace(/[\p{Cn}\p{Co}\p{Cc}]/gu, '')),                       // ceux que cette machine assigne (attendu : aucun)
    PIEGES_NOM.test(hors) ? 1 : 0,                                              // un piège des titres cités (attendu : aucun)
    points(hors.replace(/[^\s\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '')),  // les espaces, le format, les ignorables
    ['NFC', 'NFD', 'NFKC', 'NFKD'].map((f) => (hors.normalize(f) === hors ? 1 : 0)).join('') + (hors.toLowerCase() === hors ? 1 : 0) + (hors.toUpperCase() === hors ? 1 : 0),
  ].join('|'));
  return h.digest('base64url');
}
// Calculée une fois par processus (et par Worker), au premier Relais créé.
let empreinteIci = null;
export const empreinteNoms = () => (empreinteIci ??= calculerEmpreinteNoms());

// Le contrôle de démarrage (servirRelais, puis creerRelais : la source, chaque miroir, chaque porte, chaque outil qui rejoue
// le journal) : la version d'Unicode d'abord, puis l'empreinte. version et empreinte : celles de cette machine ; un essai
// peut en donner d'autres.
export function controlerUnicode({ version = process.versions.unicode, empreinte = null } = {}) {
  if (!unicodeSuffisant(version)) throw new Error(`Cette machine suit Unicode ${version} ; le Pays plie les noms selon Unicode ${UNICODE_FIGE} : installez la version de Node du dépôt (package.json).`);
  const ici = empreinte ?? empreinteNoms();
  if (ici !== EMPREINTE_NOMS) throw new Error(`Cette machine (Node ${process.versions.node}, ICU ${process.versions.icu}, Unicode ${version}) ne lit pas les noms et les textes comme le Pays : l’empreinte de ses tables Unicode est ${ici}, le Pays attend ${EMPREINTE_NOMS}. Ce nœud ne démarre pas, source ou miroir : il accepterait un nom ou un texte que les autres refusent, et le Pays divergerait. Installez Node ${NODE_EMPREINTE} (ICU ${ICU_EMPREINTE}, la version de service/installer-serveur.sh), ou une version de Node qui donne la même empreinte.`);
}
