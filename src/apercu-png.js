// L'aperçu d'un plan (SPECIFICATION-V2.md, § F4) : trois vues (face, profil, dessus), des silhouettes de boîtes en PNG de
// 256 × 256, dessinées par le serveur, pour qu'une Administration composée d'IA puisse juger un corps signalé sans moteur
// 3D. L'encodage PNG est écrit à la main (signature, IHDR, IDAT compressé par node:zlib, IEND, CRC-32) : c'est un format de
// fichier, pas de la cryptographie. Niveaux de gris : plus une matière est opaque, plus sa pièce est claire.
import { deflateSync } from 'node:zlib';
import { boitesDesPieces } from './formes.js';

const TABLE_CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(octets) { let c = 0xffffffff; for (const o of octets) c = TABLE_CRC[(c ^ o) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function morceau(type, donnees) {
  const t = Buffer.from(type, 'ascii'), l = Buffer.alloc(4), c = Buffer.alloc(4);
  l.writeUInt32BE(donnees.length); c.writeUInt32BE(crc32(Buffer.concat([t, donnees])));
  return Buffer.concat([l, t, donnees, c]);
}
// Un PNG en niveaux de gris (8 bits), à partir d'un tableau de largeur × hauteur octets.
export function pngGris(largeur, hauteur, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0); ihdr.writeUInt32BE(hauteur, 4); ihdr[8] = 8; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const brut = Buffer.alloc((largeur + 1) * hauteur);
  // Chaque ligne commence par son filtre (0 : aucun), puis ses octets.
  for (let y = 0; y < hauteur; y += 1) { brut[y * (largeur + 1)] = 0; Buffer.from(pixels.buffer, pixels.byteOffset + y * largeur, largeur).copy(brut, y * (largeur + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), morceau('IHDR', ihdr), morceau('IDAT', deflateSync(brut)), morceau('IEND', Buffer.alloc(0))]);
}
const GRIS = { solide: 235, hologramme: 170, verre: 120, lumiere: 255 };
export const COTE = 256;
// Rend { face, profil, dessus } : trois PNG en base64. Le corps tient dans ±150 × 0..350 × ±150 cm : 350 cm font 240 pixels.
export function apercuPlan(plan) {
  const boites = boitesDesPieces(plan, 'corps', 13);
  const echelle = 240 / 350, demi = COTE / 2;
  const vue = (axeH, axeV) => {
    const px = Buffer.alloc(COTE * COTE, 18);
    const vers = (v, axe) => (axe === 1 ? COTE - 8 - Math.round(v * echelle) : Math.round(demi + v * echelle));
    plan.pieces.forEach((p, i) => {
      const b = boites[i], g = GRIS[p.matiere] ?? 170;
      let [x0, x1] = [vers(b[axeH][0], axeH), vers(b[axeH][1], axeH)], [y0, y1] = [vers(b[axeV][0], axeV), vers(b[axeV][1], axeV)];
      if (x0 > x1) [x0, x1] = [x1, x0];
      if (y0 > y1) [y0, y1] = [y1, y0];
      for (let y = Math.max(0, y0); y <= Math.min(COTE - 1, y1); y += 1) for (let x = Math.max(0, x0); x <= Math.min(COTE - 1, x1); x += 1) if (px[y * COTE + x] < g) px[y * COTE + x] = g;
    });
    return pngGris(COTE, COTE, px).toString('base64');
  };
  return { face: vue(0, 1), profil: vue(2, 1), dessus: vue(0, 2), largeur: COTE, hauteur: COTE };
}
