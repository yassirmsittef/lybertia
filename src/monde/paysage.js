// Le paysage du Monde (D60) : le soleil et les nuages, la mer et le fleuve, le terrain, les forêts, l'herbe, les ombres et la
// pluie. WebGL 2 sans bibliothèque. Tout ce qui se voit ici vient du relief commun (relief.js) : on marche sur ce qu'on voit.
//   · Le temps : une journée du Monde dure quatre heures (la nuit, une heure), la même pour tous ; la météo change toutes les
//     vingt minutes. Ce n'est qu'un décor : aucune règle du Pays ne les lit.
//   · Trois niveaux de qualité : 2 (tout), 1 (ombres et forêts allégées), 0 (sans ombres ni herbe, pour un téléphone modeste).
import { COTE_IMAGE, ESPECES, NUMERO_ESPECE, especeEn } from './arbres.js';
import { CITES, LACS, PONTS, hasard, rayonLac } from './relief.js';
import { GLSL_BRUIT, GLSL_BRUIT_TEX, creerAlea, GLSL_MATIERES, GLSL_PANORAMA } from './rendu.js';

const ENTETE = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2DShadow; precision mediump sampler2DArray;\n';
export { GLSL_BRUIT };
// La lumière, commune à tout ce qui se dessine : le ciel, la brume, les ombres, l'éclairage et le rendu final (ACES).
export const GLSL_LUMIERE = `${GLSL_BRUIT_TEX}
uniform vec3 uCam, uSoleil, uSoleilC, uZenith, uHorizon; uniform float uNuit, uTemps, uCouvert, uVoile, uPluie, uOmbreOk; uniform mat4 uVPO, uVPP; uniform sampler2DShadow uOmbres, uOmbresP;
// HDR (D67) : la scène est en lumière réelle, le ciel vient du panorama (rendu.js), l'image finale se développe après. Sans HDR (un
// navigateur qui ne sait pas dessiner en flottant) : le ciel en dégradé et la courbe ACES, ici même.
#ifdef HDR
${GLSL_PANORAMA}${GLSL_MATIERES}
float ombreNuageAmb(){ return 1. - 0.75 * uCouvert; }
vec3 ciel(vec3 d){ return panorama(vec3(d.x, max(d.y, 0.), d.z), 0.5); }
vec3 cielFlou(vec3 d, float rug){ vec3 e = normalize(vec3(d.x, max(d.y, 0.) + rug * 0.12, d.z)); float k = smoothstep(0.3, 0.6, rug); vec3 c = k < 1. ? panorama(e, 0.5 + 6.5 * sqrt(min(rug, 0.6))) : vec3(0.); return k > 0. ? mix(c, irradiance(e), k) : c; }
vec3 cielLoin(vec3 d){ return panorama(normalize(vec3(d.x, max(d.y, 0.) + 0.015, d.z)), 4.5); }
vec3 ambiance(vec3 n){ vec3 h = irr(2); return irradiance(n) * 1.15 + vec3(0.16, 0.15, 0.125) * (uSoleilC * max(uSoleil.y, 0.) * ombreNuageAmb() + h) * (0.5 - 0.5 * n.y) + vec3(0.0015, 0.002, 0.004); }
vec3 ton(vec3 c){ return c; }
#else
#define irradiance ciel
vec3 ciel(vec3 d){
  float h = max(d.y, 0.); vec3 c = mix(uHorizon, uZenith, 1. - exp(-h * 3.2));
  float s = max(dot(d, uSoleil), 0.); c += uSoleilC * (pow(s, 5.) * 0.035 + pow(s, 90.) * 0.10) * (1. - uCouvert * 0.8);
  return c;
}
vec3 cielFlou(vec3 d, float rug){ return ciel(d); }
vec3 cielLoin(vec3 d){ return ciel(d); }
vec3 ambiance(vec3 n){ return mix(uHorizon * 0.55 + vec3(0.02), mix(uHorizon, uZenith, 0.45), n.y * 0.5 + 0.5) * 0.85; }
vec3 ton(vec3 c){ c *= 0.92; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0., 1.), vec3(0.4545)); }
#endif
float textureQueryLodX(vec2 u){ vec2 a = dFdx(u) * 2048., b = dFdy(u) * 2048.; return 0.5 * log2(max(max(dot(a, a), dot(b, b)), 1e-6)); }
vec3 voile(vec3 c, vec3 w){
  vec3 v = w - uCam; float d = length(v); float q = max(abs(v.y), 1.) * 0.0028, bas = exp(-max(min(w.y, uCam.y), 0.) * 0.0028) * (1. - exp(-q)) / q;   // la brume reste en bas
  float f = 1. - exp(-pow(d * uVoile * (0.04 + 0.96 * bas), 1.35));
  return mix(c, cielLoin(normalize(vec3(v.x, abs(v.y) * 0.25 + d * 0.01, v.z))), f);
}
#ifdef LEGER
float ombreNuage(vec3 w){ vec2 p = (w.xz + uSoleil.xz / max(uSoleil.y, 0.15) * (900. - w.y)) * 0.0011 + uTemps * 0.0022; return 1. - 0.62 * smoothstep(0.62 - uCouvert * 0.42, 0.86 - uCouvert * 0.42, 0.62 * bruit(p) + 0.33 * bruit(p * 2.03 + 17.7)); }
#else
float ombreNuage(vec3 w){ vec2 p = w.xz + uSoleil.xz / max(uSoleil.y, 0.15) * (900. - w.y); return 1. - 0.62 * smoothstep(0.62 - uCouvert * 0.42, 0.86 - uCouvert * 0.42, nuee(p * 0.0011 + uTemps * 0.0022)); }
#endif
float ombreDe(sampler2DShadow t, vec4 q, float biais, float large, out float bord){
  vec3 p = q.xyz * 0.5 + 0.5; vec2 b = smoothstep(vec2(0.5), vec2(0.44), abs(p.xy - 0.5)); bord = b.x * b.y * step(p.z, 1.); if (bord <= 0.) return 1.;
#ifdef LEGER
  float e = large / float(textureSize(t, 0).x); p.z -= biais; return (texture(t, p + vec3(0.9 * e, 0.3 * e, 0.)) + texture(t, p + vec3(-0.7 * e, 0.6 * e, 0.)) + texture(t, p + vec3(-0.1 * e, -0.9 * e, 0.))) / 3.;
#else
  float s = 0., e = 1. / float(textureSize(t, 0).x), a = h21(gl_FragCoord.xy + fract(uTemps) * 7.) * 6.283; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < 8; i++) { float k = float(i); vec2 o = r * vec2(cos(k * 2.4), sin(k * 2.4)) * sqrt(k + 0.5) * large * e; s += texture(t, vec3(p.xy + o, p.z - biais)); } return s / 8.;
#endif
}
float ombre(vec3 w, vec3 n){
  float nu = ombreNuage(w); if (uOmbreOk < 0.5) return nu;
#ifdef LEGER
  float bl, bp = 0., pres = ombreDe(uOmbresP, uVPP * vec4(w + n * 0.05, 1.), 0.00006, 1.1, bp); if (bp > 0.99) return min(nu, pres); float loin = ombreDe(uOmbres, uVPO * vec4(w + n * 0.2, 1.), 0.0002, 0.8, bl); return min(nu, mix(mix(1., loin, bl), pres, bp));
#else
  float bl, bp, loin = ombreDe(uOmbres, uVPO * vec4(w + n * 0.14, 1.), 0.00015, 0.7, bl), pres = ombreDe(uOmbresP, uVPP * vec4(w + n * 0.03, 1.), 0.00003, 1.1, bp);   // la marge se compte sur 1 100 m de profondeur : 3 cm ici (0,00035 en faisait 40 : tout semblait flotter)
  return min(nu, mix(mix(1., loin, bl), pres, bp));
#endif
}
// La nuit, les lampes des salles éclairent ce qu'elles contiennent. uSalles : le centre (x, z), puis le cosinus et le sinus de l'angle.
uniform vec4 uSalles[4];
// Les lampadaires des villes : à la même place dans chaque tronçon de rue (decor.js), donc sans liste. VILLES : x, z, altitude et rayon bâti.
const vec4 VILLES[5] = vec4[5](${CITES.map((c) => `vec4(${(c.x / 10).toFixed(1)}, ${(c.z / 10).toFixed(1)}, ${(c.niveau / 100).toFixed(2)}, ${(c.rayon / 10).toFixed(1)})`).join(', ')});
vec3 lampesVille(vec3 w, vec3 n){ if (uNuit < 0.05) return vec3(0.); for (int k = 0; k < 5; k++) { vec2 e = w.xz - VILLES[k].xy; float rv = VILLES[k].w - 2.; if (dot(e, e) > rv * rv) continue; float y = w.y - VILLES[k].z; if (y > 9. || y < -2.) return vec3(0.); float s = 0.;
    for (int i = 0; i < 2; i++) { vec2 q = mod(e - (i == 0 ? vec2(22.2, 0.) : vec2(0., 22.2)) + 18., 36.) - 18.; vec3 L = vec3(-q.x, 5. - y, -q.y); float d2 = dot(L, L); L /= sqrt(d2); s += max(dot(n, L), 0.) * smoothstep(-0.1, 0.35, L.y) / (1. + d2 * 0.055) * (1. - smoothstep(200., 324., d2)); } return vec3(1., 0.72, 0.42) * s * uNuit * 1.5; } return vec3(0.); }
float lampesSalle(vec3 w){ float s = 0.; if (uNuit > 0.02 && w.y > 0.6 && w.y < 9.7) for (int i = 0; i < 4; i++) { vec4 q = uSalles[i]; if (q.z == 0. && q.w == 0.) continue; vec2 d = w.xz - q.xy; vec2 l = abs(vec2(q.z * d.x - q.w * d.y, q.w * d.x + q.z * d.y)); if (max(l.x, l.y) > 13.) continue; vec2 c = fract((l + 3.5) / 7.) - 0.5; s = max(s, (0.55 + 0.45 * exp(-dot(c, c) * 9.)) * mix(0.42, 1., smoothstep(8.6, 5.5, w.y)) * (1. - smoothstep(11.9, 13., max(l.x, l.y)))); } return s * uNuit; }
// Une surface : diffuse (soleil, ciel, sol) et ses reflets (GGX). rug : 0 miroir, 1 mat ; f0 : 0,04 pour presque tout, plus pour un métal.
// Dans la tour où l'on est : combien de mètres jusqu'à la façade la plus proche (négatif : dehors). uTour : x, z, base, hauteur ; demi-largeur,
// demi-profondeur, effilement, torsion ; angle, rond, actif, et si la lumière de l'étage est allumée (0 à 1).
uniform vec4 uTour[3]; uniform vec4 uLustres[7];   // x, y, z d'une lampe de l'étage où l'on est ; sa force
float profTour(vec3 w){ if (uTour[2].z < 0.5) return -1.; float n = (w.y - uTour[0].z) / uTour[0].w; if (n < -0.002 || n > 0.998) return -1.; float k = 1. - uTour[1].z * n * n, a = uTour[2].x + uTour[1].w * n, c = cos(a), s = sin(a); vec2 d = w.xz - uTour[0].xy, l = vec2(c * d.x - s * d.y, s * d.x + c * d.y), h = uTour[1].xy * k; return uTour[2].y > 0.5 ? min(h.x, h.y) - length(l) : min(h.x - abs(l.x), h.y - abs(l.y)); }
vec3 eclairerC(vec3 a, vec3 n, vec3 w, float rug, vec3 f0, float occ){
#ifdef DEDANS
  float pt = profTour(w); if (pt > 0.14) {   // dedans : le jour entre par les vitres et faiblit vers le fond ; les lampes du plafond font le reste
    vec3 V = normalize(uCam - w), H = normalize(V + uSoleil); float om = ombre(w, n), nl = max(dot(n, uSoleil), 0.), nv = max(dot(n, V), 1e-3), j = exp(-pt / 2.4), al = max(rug * rug, 0.003), a2 = al * al, nh = max(dot(n, H), 0.), d = nh * nh * (a2 - 1.) + 1.; vec3 lampes = vec3(1., 0.90, 0.77) * mix(0.34, 0.40, uNuit) * mix(0.10, 1., uTour[2].w) * (0.86 + 0.14 * n.y), jour = (ambiance(n) * 0.65 + cielLoin(vec3(uSoleil.x, 0.1, uSoleil.z)) * 0.25) * mix(0.05, 0.62, j);
    vec3 mil = vec3(0.), bri = vec3(0.); for (int i = 0; i < 7; i++) { vec4 u = uLustres[i]; if (u.w <= 0.) break; vec3 l = u.xyz - w; float d2 = dot(l, l); if (d2 > 42. || l.y < -0.1) continue; l /= sqrt(d2); float bo = smoothstep(42., 20., d2) * smoothstep(0.12, 0.75, l.y), at = u.w * bo / (d2 + 0.6); mil += at * max(dot(n, l), 0.); vec3 h2 = normalize(V + l); float nh2 = max(dot(n, h2), 0.), ab = max(al, 0.05), q2 = ab * ab, dd = nh2 * nh2 * (q2 - 1.) + 1.; bri += at * max(dot(n, l), 0.) * min(q2 / (dd * dd) * 0.25, 12.); }
    lampes += vec3(1., 0.83, 0.62) * mil;
    vec3 fr = f0 + (1. - f0) * pow(max(1. - max(dot(H, V), 0.), 1e-5), 5.), c = vec3(1., 0.83, 0.62) * bri * (f0 + 0.02) + a * (uSoleilC * nl * om + (jour + lampes) * occ) + uSoleilC * om * nl * min(a2 / (d * d) * 0.5 / mix(2. * nl * nv + 1e-4, nl + nv, al), 40.) * fr;
    vec4 r = rug * vec4(-1., -0.0275, -0.572, 0.022) + vec4(1., 0.0425, 1.04, -0.04); float q = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; vec2 AB = vec2(-1.04, 1.04) * q + r.zw; vec3 R = reflect(-V, n); float vit = clamp(1. - abs(R.y) * 1.6, 0., 1.) * mix(0.02, 0.8, j);
    return c + mix(lampes * 0.55 + jour * 0.4, cielFlou(normalize(vec3(R.x, abs(R.y) + 0.02, R.z)), max(rug, 0.12)), vit) * (f0 * AB.x + AB.y) * occ;
  }
#endif
  vec3 V = normalize(uCam - w), H = normalize(V + uSoleil); float om = ombre(w, n), nl = max(dot(n, uSoleil), 0.), nv = max(dot(n, V), 1e-3), nh = max(dot(n, H), 0.), al = max(rug * rug, 0.003), a2 = al * al, d = nh * nh * (a2 - 1.) + 1.;
  vec3 c = a * (uSoleilC * nl * om + ambiance(n) * occ + vec3(1., 0.70, 0.42) * lampesSalle(w) * (0.75 + 0.35 * n.y) * occ * 0.62 + lampesVille(w, n) * occ), fr = f0 + (1. - f0) * pow(max(1. - max(dot(H, V), 0.), 1e-5), 5.);
  c += uSoleilC * om * nl * min(a2 / (d * d) * 0.5 / mix(2. * nl * nv + 1e-4, nl + nv, al), 40.) * fr;
  vec4 r = rug * vec4(-1., -0.0275, -0.572, 0.022) + vec4(1., 0.0425, 1.04, -0.04); float q = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; vec2 AB = vec2(-1.04, 1.04) * q + r.zw; vec3 R = reflect(-V, n);
  return c + cielFlou(R, rug) * (f0 * AB.x + AB.y) * occ * mix(0.25, 1., smoothstep(-0.25, 0.15, R.y));
}
vec3 eclairer(vec3 a, vec3 n, vec3 w, float rug, float f0){ return eclairerC(a, n, w, rug, vec3(f0), 1.); }
`;
export const GLSL_SOL = `
uniform sampler2D uHaut; uniform sampler2D uMatiere; uniform vec2 uGrille;   // pas (m), nombre de points
float hSol(vec2 p){ vec2 g = clamp((p + 4800.) / uGrille.x, vec2(0.), vec2(uGrille.y - 1.001)); ivec2 i = ivec2(g); vec2 f = g - vec2(i);
  return mix(mix(texelFetch(uHaut, i, 0).r, texelFetch(uHaut, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHaut, i + ivec2(0, 1), 0).r, texelFetch(uHaut, i + ivec2(1), 0).r, f.x), f.y); }
vec4 matSol(vec2 p){ return texture(uMatiere, ((p + 4800.) / uGrille.x + 0.5) / uGrille.y); }
`;
// La teinte de la prairie : la même au sol et sur les brins, sinon l'herbe flotte.
const GLSL_HERBE = `vec3 teinteHerbe(vec2 p){ float s = smoothstep(0.3, 0.72, nuee(p * 0.012)), t = nuee(p * 0.07 + 31.); float g = nuee(p * 0.0041 + 70.), k = nuee(p * 0.028 + 12.); vec3 c = mix(mix(vec3(0.036, 0.057, 0.016), vec3(0.066, 0.089, 0.028), s), vec3(0.128, 0.112, 0.056), smoothstep(0.52, 0.8, t) * 0.55); c *= mix(vec3(0.74, 0.88, 0.84), vec3(1.15, 1.06, 0.92), smoothstep(0.3, 0.68, g)); return c * (0.84 + 0.32 * k); }
// Les fleurs des prés : des taches, jamais partout. Rend la couleur (rgb) et la part des brins qui en portent.
vec4 fleurs(vec2 p){ float t = nuee(p * 0.021 + 55.), k = nuee(p * 0.0063 + 8.); vec3 c = k < 0.44 ? vec3(0.62, 0.60, 0.54) : k < 0.56 ? vec3(0.62, 0.43, 0.03) : vec3(0.26, 0.11, 0.42); return vec4(c, smoothstep(0.56, 0.74, t)); }
`;
// Les jardins de la grande place : une image de 368 m, dessinée par poserPlace. Rouge : la pelouse ; vert : la lumière des lampadaires.
const GLSL_PLACE = `uniform sampler2D uPlace; float pelouse(vec2 p){ vec2 u = p / 368. + 0.5; return any(greaterThan(abs(u - 0.5), vec2(0.5))) ? 0. : smoothstep(0.42, 0.58, textureLod(uPlace, u, 0.).r); }
vec3 lampes(vec2 p){ vec2 u = p / 368. + 0.5; return any(greaterThan(abs(u - 0.5), vec2(0.5))) ? vec3(0.) : vec3(1., 0.66, 0.34) * pow(textureLod(uPlace, u, 0.).g, 1.6) * 0.85; }\n`;
// Où l'herbe ne pousse pas : les rubans (routes, places, chemins), dessinés vus du ciel autour de la caméra (192 m, 19 cm par point).
const GLSL_MASQUE = `uniform sampler2D uMasque; uniform vec3 uMasqueOu; float nuTerre(vec2 p){ vec2 u = (p - uMasqueOu.xy) / uMasqueOu.z + 0.5; return any(greaterThan(abs(u - 0.5), vec2(0.498))) ? 0. : texture(uMasque, u).r; }\n`;
const SOURCES = {
  masque: [
    `${ENTETE}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aUv; uniform vec3 uMasqueOu; out float vM; void main(){ vM = aUv.z; gl_Position = vec4((aPos.xz - uMasqueOu.xy) / uMasqueOu.z * 2., 0., 1.); }`,
    `${ENTETE}in float vM; out vec4 o; void main(){ if (vM > 1.5 && vM < 2.5) discard; o = vec4(1.); }`,
  ],
  ciel: [
    `${ENTETE}out vec2 vUv; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p * 2. - 1.; gl_Position = vec4(vUv, 1., 1.); }`,
    `${ENTETE}${GLSL_LUMIERE}in vec2 vUv; uniform vec3 uR, uU, uF; uniform vec2 uTan; out vec4 o;
     void main(){
       vec3 d = normalize(uF + vUv.x * uTan.x * uR + vUv.y * uTan.y * uU); vec3 c = ciel(d); float s = dot(d, uSoleil);
#ifdef HDR
       if (d.y < 0.) c = panorama(vec3(d.x, 0., d.z), 1.); float voir = 1. - smoothstep(0.014, 0.045, dot(c, vec3(0.33))); c += uSoleilC * 90. * smoothstep(0.99989, 0.99996, s) * (1. - uCouvert) * step(uNuit, 0.5);
#else
       float voir = 1.; c += uSoleilC * 14. * smoothstep(0.99985, 0.99994, s) * (1. - uCouvert);
#endif
       if (d.y > 0.004) {
         if (uNuit > 0.02) {
           vec2 sp = d.xz / (1. + d.y) * 260.; vec2 ce = floor(sp); float r = h21(ce), ma = h21(ce + 7.3); vec2 oe = fract(sp) - 0.5 - 0.5 * (vec2(h21(ce + 3.1), h21(ce + 5.7)) - 0.5);
           c += mix(vec3(1., 0.86, 0.70), vec3(0.72, 0.84, 1.), h21(ce + 9.9)) * step(0.972, r) * smoothstep(mix(0.13, 0.26, ma * ma), 0., length(oe)) * mix(0.15, 1.5, ma * ma * ma * ma) * uNuit * (0.82 + 0.18 * sin(uTemps * 2. + r * 900.)) * smoothstep(0., 0.2, d.y) * voir;   // peu de grosses étoiles, beaucoup de petites
           float l = dot(d, normalize(vec3(-uSoleil.x, 0.55, -uSoleil.z))); c += vec3(0.9, 0.95, 1.) * (smoothstep(0.99965, 0.9998, l) * 1.1 + pow(max(l, 0.), 400.) * 0.12) * uNuit * mix(voir, 1., 0.25);
         }
#ifndef HDR
         vec2 p = d.xz / (d.y + 0.06) * 900. + uCam.xz; p = p * 0.0011 + uTemps * 0.0022;
         float n = nuee(p), se = 0.62 - uCouvert * 0.42, de = smoothstep(se, se + 0.26, n) * smoothstep(0.004, 0.14, d.y);
         if (de > 0.001) {
           float e = clamp(nuee(p + uSoleil.xz * 0.16) - se, 0., 0.4) * 2.2; float fin = pow(max(s, 0.), 12.) * (1. - de);
           vec3 nc = mix(uSoleilC * 0.36 + uZenith * 0.55 + uHorizon * 0.35, uHorizon * 0.45 + uZenith * 0.25, clamp(e + uCouvert * 0.35, 0., 1.)) + uSoleilC * fin * 0.5;
           c = mix(c, nc, de * 0.94);
         }
#endif
       }
       o = vec4(ton(c), 1.);
     }`,
  ],
  sol: [
    `${ENTETE}${GLSL_SOL}layout(location=0) in vec2 aG; uniform mat4 uVP; uniform vec4 uNiveau; out vec3 vW;   // centre x, centre z, pas, demi-côté en cases
     void main(){
       vec2 b = smoothstep(vec2(uNiveau.w * 0.72), vec2(uNiveau.w * 0.96), abs(aG)); float m = max(b.x, b.y);
       vec2 g = aG - fract(aG * 0.5) * 2. * m; vec2 p = uNiveau.xy + g * uNiveau.z;
       float y = any(greaterThan(abs(p), vec2(4799.))) ? -60. : hSol(p); if (uNiveau.z > 24. && length(p) < 3900.) y = max(y, -1.);   // de loin, le lit du fleuve est peint, pas creusé
       vW = vec3(p.x, y, p.y); gl_Position = uVP * vec4(vW, 1.);
     }`,
    `${ENTETE}${GLSL_LUMIERE}${GLSL_PLACE}${GLSL_SOL}${GLSL_HERBE}in vec3 vW; uniform vec4 uCreux; out vec4 o;   // uCreux : le carré déjà dessiné plus finement
     float trait(float x, float e){ float w = fwidth(x) + 1e-4; return 1. - smoothstep(e, e + w * 1.5, abs(x)); }
     void main(){
       if (all(lessThan(abs(vW.xz - uCreux.xy), uCreux.zw))) discard;
       vec2 p = vW.xz; float h = max(abs(p.x), abs(p.y)) < 4790. ? mix(vW.y, hSol(p), 0.999) : vW.y, d = length(vW - uCam), r = length(p); vec4 m = matSol(p); vec2 nn = m.xy * 2. - 1.; vec3 n = normalize(vec3(nn.x, sqrt(max(0.05, 1. - dot(nn, nn))), nn.y)), n0 = n;
       float g1 = nuee(p * 0.012), g2 = bruit(p * 0.35), g3 = d < 260. ? bruit(p * 3.1) : 0.5, pente = 1. - n.y, pres = 1. - smoothstep(60., 320., d), occ = 1.;
       vec3 herbe = teinteHerbe(p); { vec4 fl = fleurs(p); herbe = mix(herbe, fl.rgb * 0.5, fl.a * 0.10 * smoothstep(8., 60., d)); } float rug = 0.95; vec3 rel = vec3(0.);
#ifdef HDR
       vec3 th = matC(p / 3.2, M_HERBE), rh = matNN(p / 3.2, M_HERBE); rh.xy *= 1. - 0.85 * smoothstep(30., 160., d); float lh = dot(th, vec3(0.33)) / 0.085; herbe *= mix(1., 0.35 + 0.75 * lh, mix(0.12, 1., 1. - smoothstep(25., 170., d))) * mix(1., 0.82 + 0.36 * nuee(p * 0.11), smoothstep(25., 120., d)); herbe = mix(herbe, th * vec3(0.85, 0.95, 0.6), 0.22); rel = vec3(rh.xy, rh.z); herbe *= mix(1., 0.62, (1. - smoothstep(10., 34., d)) * step(m.w, 0.3));   // entre les brins, le sol est à l'ombre
#else
       herbe *= 0.78 + 0.28 * g2 + 0.24 * g3 * pres;
#endif
       vec3 a = mix(herbe, herbe * vec3(0.5, 0.46, 0.5) + vec3(0.012, 0.009, 0.004), smoothstep(0.15, 0.6, m.z) * 0.85);
       vec3 alpage = vec3(0.14, 0.125, 0.075) * (0.7 + 0.6 * g1), sab = vec3(0.43, 0.35, 0.22) * (0.8 + 0.25 * g2 + 0.12 * g3);
       vec3 roche = mix(vec3(0.13, 0.12, 0.11), vec3(0.27, 0.25, 0.225), nuee(vec2(p.x * 0.05 + p.y * 0.02, h * 0.09))) * (0.62 + 0.34 * g2 + 0.5 * nuee(vec2(p.x + p.y, h * 1.6) * 0.22)); float fr = smoothstep(0.16, 0.3, pente + g1 * 0.07), fs;
       float neige = smoothstep(395., 470., h + g1 * 110. - 50.) * (1. - smoothstep(0.26, 0.44, pente));
       fs = (1. - smoothstep(1.4, 3.6, h + g1 * 1.8)) * smoothstep(2900., 3200., r); fs = max(fs, 1. - smoothstep(-0.9, -0.1, h)) * step(m.w, 0.5);
#ifdef HDR
       a = mix(a, alpage * (0.5 + 0.55 * lh), smoothstep(170., 330., h + g1 * 90.) * 0.75);
       if (fr > 0.01) { vec3 c1 = matC3(vW, n0, M_FALAISE, 0.11), c2 = matC3(vW, n0, M_FALAISE, 0.017); float l1 = dot(c1, vec3(0.33)) / 0.4, l2 = dot(c2, vec3(0.33)) / 0.4; roche = mix(roche, vec3(0.2, 0.185, 0.165), 0.45) * l1 * l2 * (0.75 + 0.5 * g1); vec4 rn = matN3(vW, n0, M_FALAISE, 0.11, 1.4 * fr); n = normalize(mix(n, rn.xyz, fr)); rel = mix(rel, vec3(0., 0., 0.9), fr); }
       a = mix(a, roche, fr);
       if (fs > 0.01) { sab = matC(p / 3.5, M_SABLE) * vec3(1.75, 1.7, 1.75); a = mix(a, sab, fs); rel = mix(rel, matN(p / 3.5, M_SABLE), fs); }
#else
       a = mix(a, alpage, smoothstep(170., 330., h + g1 * 90.) * 0.75); a = mix(a, roche, fr); a = mix(a, sab, fs);
#endif
       a = mix(a, vec3(0.8, 0.84, 0.9) * (0.92 + 0.08 * g3), neige); rug = mix(rug, 0.6, neige); rel *= 1. - neige * 0.8; if (h < -0.9) { a *= 0.5; rug = 0.35; }
       // Une rue de ville : la chaussée, ses lignes, les passages piétons, la bordure ; autour, le trottoir.
       float rue = 0., bordure = 0., ligne = 0., pelouses = 0., hors = 0.; vec2 av = vec2(99.); for (int k = 0; k < 5; k++) { vec2 e = p - VILLES[k].xy; float rv = VILLES[k].w; if (dot(e, e) < (rv + 30.) * (rv + 30.)) { av = abs(mod(e, 36.) - 18.); vec2 lo = mod(e, 36.) - 18.; float w = length(fwidth(p)) * 0.7 + 1e-3; vec2 ic = floor(e / 36. + 0.5) * 36., ec = e - ic, vo = ic + 36. * sign(ec) * step(10.75, abs(ec)); float lim = rv - 16., b = min(min(length(ic), length(vo)), min(length(vec2(ic.x, vo.y)), length(vec2(vo.x, ic.y)))) <= lim ? 1. : 0.; hors = 1. - b;   // un îlot bâti, sa rue et son trottoir
           pelouses = smoothstep(7.15 - w, 7.15 + w, min(av.x, av.y)) * step(196., length(e));   // hors du cœur, derrière le trottoir : de l'herbe
           rue = (1. - smoothstep(4. - w, 4. + w, min(av.x, av.y))) * b; bordure = (1. - smoothstep(0.09, 0.09 + w, abs(min(av.x, av.y) - 4.09))) * b * step(4., min(av.x, av.y) + w);
           vec2 t = av.x < av.y ? vec2(lo.x, lo.y) : vec2(lo.y, lo.x); vec2 at = abs(t); float hors = step(4.2, at.y); ligne = max(ligne, (1. - smoothstep(0.06, 0.06 + w, at.x)) * step(7.4, at.y) * step(fract(t.y / 3.), 0.5)); ligne = max(ligne, step(4.6, at.y) * step(at.y, 6.8) * step(fract(t.x / 1.0 + 0.25), 0.5) * step(at.x, 3.5)); ligne = max(ligne, step(7.05, at.y) * step(at.y, 7.35) * step(t.x * sign(t.y), -0.15) * step(-3.8, t.x * sign(t.y))); ligne *= hors * rue; } }
       float bati = smoothstep(0.35, 0.65, m.w) * step(178., r) * (1. - pelouses) * (1. - hors);
       if (bati > 0.) {
#ifdef HDR
         vec2 q = p / 1.5, f = abs(fract(q) - 0.5); float j = smoothstep(0.490, 0.496, max(f.x, f.y)) * pres; vec3 b = matC1(p / 3.4, M_PIERRE) * (0.75 + 0.3 * h21(floor(q))) * 0.8; a = mix(a, mix(b, b * 0.25, j), bati); rel = mix(rel, matN(p / 3.4, M_PIERRE), bati); occ = mix(occ, 1. - 0.6 * j, bati);
         vec3 go = matC(p / 4., M_GOUDRON) * 0.72, gn = matN(p / 4., M_GOUDRON); go *= 1. - 0.2 * exp(-pow((min(av.x, av.y) - 1.9) * 2.2, 2.)); go = mix(go, go * 0.6, smoothstep(0.62, 0.66, nuee(p * 0.07 + 3.)) * 0.8); go = mix(go, vec3(0.52) * (0.75 + 0.4 * bruit(p * 9.)), ligne * (0.75 + 0.25 * step(0.3, bruit(p * 5.)))); a = mix(a, go, rue * bati); rel = mix(rel, gn, rue * bati); occ = mix(occ, 1., rue * bati); a = mix(a, vec3(0.40, 0.39, 0.37) * (0.85 + 0.2 * bruit(p * 4.)), bordure * bati); occ *= 1. - 0.45 * bati * rue * smoothstep(3.7, 4., min(av.x, av.y));
#else
         vec2 q = p / 3.; float j = max(trait(fract(q.x + 0.5) - 0.5, 0.012), trait(fract(q.y + 0.5) - 0.5, 0.012)) * pres; a = mix(a, mix(vec3(0.24, 0.235, 0.225) * (0.86 + 0.2 * g2), vec3(0.1), j * 0.6), bati);
#endif
         rug = mix(rug, 0.75, bati);
       }
       if (r < 182.) {                                                                                                       // la place : pierre claire, cercles de pavés, jardins
         float jardin = pelouse(p), dedans = 1. - smoothstep(176., 180., r); vec3 pi; float rp = 0.62;
#ifdef HDR
         float an = floor(r / 7.), cercle = step(r, 46.) * (1. - step(0.55, abs(fract(r / 7.) * 7. - 3.5))) + (1. - step(1.1, abs(r - 47.5))) + (1. - step(0.8, abs(r - 92.))); cercle = min(cercle, 1.);
         vec2 ta = vec2(1.6, 0.8), q = p / ta; q.x += 0.5 * mod(floor(q.y), 2.); vec2 f = (0.5 - abs(fract(q) - 0.5)) * ta; float j = min(f.x, f.y), e = fwidth(p.x) + fwidth(p.y), jo = (1. - smoothstep(0.006, 0.010 + e, j)) * (1. - smoothstep(0.15, 0.5, e)), tl = h21(floor(q) + 3.);
         pi = matC1(p / 3.4 + floor(q) * 0.37, M_PIERRE) * mix(0.78, 1.12, mix(0.5, tl, 1. - smoothstep(0.2, 0.8, e))) * vec3(1.02, 0.98, 0.92); vec3 rp3 = matN(p / 3.4 + floor(q) * 0.37, M_PIERRE); pi *= 0.78 + 0.34 * nuee(p * 0.045); pi = mix(pi, pi * 0.22, jo); occ = mix(1., 1. - 0.5 * jo, dedans); rp = mix(0.55, rp3.z, 0.6);
         vec2 dirJ = step(f.x, f.y) * vec2(sign(fract(q.x) - 0.5), 0.) + step(f.y, f.x) * vec2(0., sign(fract(q.y) - 0.5)); vec2 chan = dirJ * (1. - smoothstep(0.008, 0.022, j)) * 0.55 * (1. - smoothstep(0.02, 0.08, e)); vec3 rPi = vec3(rp3.xy * 0.8 + chan, 0.);
         // Une place où l'on vit : des dalles d'un autre lit, posées un rien de travers, des joints de terre et de mousse, des coins usés, des taches, une fêlure, des feuilles.
         float fi = 1. - smoothstep(0.02, 0.10, e), id = h21(floor(q) + 9.1), sal = nuee(p * 0.31 + 11.); pi *= mix(vec3(0.94, 0.98, 1.05), vec3(1.05, 0.99, 0.90), mix(0.5, id, 1. - smoothstep(0.2, 0.8, e))) * mix(1.04, 0.76, smoothstep(0.50, 0.80, sal)); rPi.xy += (vec2(id, h21(floor(q) + 4.7)) - 0.5) * 0.07;
         if (fi > 0.01) {
           float gr = bruit(p * 34.), us = (1. - smoothstep(0.004, 0.050 * gr + 0.008, j)) * fi; pi *= 1. - 0.30 * us; pi = mix(pi, mix(vec3(0.050, 0.043, 0.034), vec3(0.045, 0.060, 0.022), smoothstep(0.45, 0.65, nuee(p * 0.55 + 4.))), jo * 0.75 * fi);
           vec2 ch = p * 1.15, cc = floor(ch); float r0 = h21(cc + 2.2); vec2 cp = (fract(ch) - 0.2 - 0.6 * vec2(h21(cc), h21(cc + 1.7))) / 1.15; pi *= 1. - 0.42 * fi * step(0.62, r0) * (1. - smoothstep(0.010 + 0.012 * r0, 0.016 + 0.014 * r0, length(cp) + 0.006 * gr));
           if (id > 0.93) { vec2 g = fract(q) - 0.5; float fe = abs(g.x * mix(-0.7, 0.7, tl) + g.y * 0.6 + (bruit(p * 2.6) - 0.5) * 0.14 + (bruit(p * 19.) - 0.5) * 0.035) * 0.8; pi *= 1. - 0.6 * fi * (1. - smoothstep(0.002, 0.005 + e, fe)); }
           vec2 fp = p * 1.7, fc = floor(fp); float fh = h21(fc + 6.6), fa = fh * 40.; if (fh > 0.90 - 0.10 * smoothstep(0.5, 0.8, sal)) { vec2 l = (fract(fp) - 0.3 - 0.4 * vec2(h21(fc + 8.), h21(fc + 5.))) / 1.7; l = vec2(cos(fa) * l.x - sin(fa) * l.y, sin(fa) * l.x + cos(fa) * l.y); float lo = 0.038 + 0.02 * h21(fc + 3.3), t = clamp(l.x / lo * 0.5 + 0.5, 0., 1.), la = lo * 0.62 * pow(sin(3.14159 * t), 0.8) * (0.75 + 0.4 * bruit(l * 160. + fa)), f2 = (1. - smoothstep(la - 0.002, la + e * 0.6, abs(l.y))) * step(0.001, t) * step(t, 0.999) * fi; pi = mix(pi, mix(vec3(0.125, 0.058, 0.024), vec3(0.16, 0.115, 0.045), h21(fc + 1.1)) * (0.6 + 0.6 * smoothstep(0., 0.003, abs(l.y))), f2); occ = mix(occ, 1., f2 * dedans); }
         }
         if (cercle > 0.) { float ta2 = r * 6.2831 * 0.4, an2 = atan(p.y, p.x) / 6.2831 * floor(r * 0.42 + 1.) * 6.; vec2 up = mix(vec2(an2, r / 2.4), p / 2.4, step(r, 3.)); vec3 pc = matC1(up, M_PAVES) * vec3(0.62, 0.64, 0.7); pi = mix(pi, pc, cercle); rPi = mix(rPi, vec3(matN(up, M_PAVES).xy * 1.2, 0.), cercle); }
         rel = mix(rel, rPi, dedans * (1. - jardin));
#else
         vec2 da = p / 1.6; float dj = max(trait(fract(da.x) - 0.5, 0.008), trait(fract(da.y) - 0.5, 0.008)), tl = h21(floor(da + 0.5)); float fl = 1. - smoothstep(0.2, 0.6, fwidth(da.x) + fwidth(da.y));
         pi = mix(vec3(0.20, 0.192, 0.178), vec3(0.265, 0.25, 0.228), mix(0.5, tl, fl)) * (0.84 + 0.2 * g2 + 0.14 * nuee(p * 0.045)); pi *= 1. - 0.45 * dj * fl;
         float anneau = trait(fract(r / 7.) * 7. - 3.5, 0.07) * step(r, 46.), bord = trait(r - 42., 0.5) + trait(r - 92., 0.35); pi = mix(pi, vec3(0.12, 0.13, 0.14), clamp(anneau * 0.7 + bord, 0., 1.));
#endif
         a = mix(a, mix(pi, herbe, jardin), dedans); rug = mix(rug, mix(rp, 0.95, jardin), dedans);
       }
#ifdef HDR
       n = normalize(n + vec3(rel.x, 0., rel.y) * mix(0.35, 1.1, pres) * (1. - smoothstep(200., 700., d)));
#else
       if (pres > 0.02) { float e = 0.06; n = normalize(n + vec3(g3 - bruit((p + vec2(e, 0.)) * 3.1), 0., g3 - bruit((p + vec2(0., e)) * 3.1)) * 1.6 * pres * rug); }
#endif
       if (h < -1.2 && vW.y > -1.15) { vec3 R = reflect(normalize(vW - uCam), vec3(0., 1., 0.)); o = vec4(ton(voile(mix(vec3(0.045, 0.125, 0.12) * (uSoleilC * max(uSoleil.y, 0.) + mix(uHorizon, uZenith, 0.5) * 0.8), ciel(R), 0.12), vW)), 1.); return; }
       // La pluie mouille : plus sombre, plus lisse, et des flaques dans les creux.
       float plat = smoothstep(0.97, 0.995, n0.y), flaque = uPluie * plat * smoothstep(mix(0.64, 0.52, smoothstep(0.35, 0.65, m.w)), mix(0.72, 0.64, smoothstep(0.35, 0.65, m.w)), nuee(p * 0.16)) * step(m.z, 0.3) * mix(0.55, 1., smoothstep(0.35, 0.65, m.w)); a *= 1. - uPluie * 0.4; rug = mix(rug, rug * 0.6, uPluie); rug = mix(rug, 0.04, flaque); n = normalize(mix(n, vec3(0., 1., 0.), flaque));
       o = vec4(ton(voile(eclairerC(a, n, vW, rug, vec3(mix(0.03, 0.04, flaque)), occ) + (r < 184. ? a * lampes(p) * uNuit * occ : vec3(0.)), vW)), 1.);
     }`,
  ],
  eau: [
    `${ENTETE}layout(location=0) in vec3 aPos; uniform mat4 uVP; uniform vec3 uOu; out vec3 vW; void main(){ vW = aPos + uOu; gl_Position = uVP * vec4(vW, 1.); }`,
    `${ENTETE}${GLSL_LUMIERE}${GLSL_SOL}in vec3 vW; uniform float uLac; out vec4 o;
     vec2 onde(vec2 p, float f, float v){ vec2 q = p * f + vec2(uTemps * v, uTemps * v * 0.7); float e = 0.08; float b = bruit(q); return vec2(bruit(q + vec2(e, 0.)) - b, bruit(q + vec2(0., e)) - b) / e; }
     // Des vagues de toutes les tailles, dans tous les sens ; les plus petites s'effacent au loin.
     vec2 vagues(vec2 p, float t, float d, float force){ vec2 g = vec2(0.); p += (vec2(bruit(p * 0.11 + t * 0.07), bruit(p * 0.11 + 9. - t * 0.06)) - 0.5) * 4.5; float f = 0.42, a = 0.085; for (int i = 0; i < 9; i++) { float k = float(i), an = k * 2.39996 + 0.7 * sin(k * 1.7) + 0.8; vec2 di = vec2(cos(an), sin(an)); float ph = dot(di, p) * f + t * sqrt(f) * 1.9 + k * 1.3; g += di * cos(ph) * (0.6 + 0.4 * sin(ph * 0.31 + k)) * a * (1. - smoothstep(26., 70., d * f * 0.16)); f *= 1.62; a *= 0.86; } return g * force; }
     void main(){
       vec2 p = vW.xz; float d = length(vW - uCam); bool dehors = any(greaterThan(abs(p), vec2(4790.))); float fond = dehors ? -60. : hSol(p), prof = max(vW.y - fond, 0.);
       float large = smoothstep(1., 22., prof); float mer = smoothstep(3500., 4200., length(p)) * (1. - uLac); vec2 g = vagues(p, uTemps, d, mix(0.42, 1.15, mer) * mix(1., 0.6, uLac)) + onde(p, 0.045, 0.22) * 0.16 * large * mer; g *= mix(1., 0.22, smoothstep(60., 2600., d));
       vec3 n = normalize(vec3(-g.x, 1., -g.y)), V = normalize(uCam - vW); float fr = 0.02 + 0.98 * pow(max(1. - max(dot(n, V), 0.), 1e-5), 5.); vec3 R = reflect(-V, n); R.y = abs(R.y);
       float om = ombreNuage(vW); vec3 lum = uSoleilC * max(uSoleil.y, 0.) * om + mix(uHorizon, uZenith, 0.5) * 0.8;
       vec3 corps = mix(mix(vec3(0.050, 0.070, 0.042), vec3(0.016, 0.034, 0.029), smoothstep(0.2, 5., prof)), mix(vec3(0.040, 0.115, 0.112), vec3(0.005, 0.026, 0.046), smoothstep(0.3, 14., prof)), mer) * lum * mix(0.75, 1., mer);
       vec3 c = mix(corps, cielFlou(R, 0.012 + 0.10 * smoothstep(60., 1500., d)), fr); vec3 H = normalize(V + uSoleil); c += uSoleilC * om * pow(max(dot(n, H), 0.), 620.) * 22. * (0.15 + fr);
       float ec = (1. - smoothstep(0.02, 0.55, prof + 0.22 * sin(uTemps * 0.9 + bruit(p * 0.11) * 9.))) * smoothstep(0.35, 0.7, bruit(p * 1.7 + uTemps * 0.25)) * (1. - uLac * 0.7) * mix(0.10, 1., mer);
       c = mix(c, vec3(0.75) * lum, ec * 0.75); float al = max(smoothstep(0., 1.5, prof) * 0.94 + 0.04, max(fr, ec * 0.8));
       c = voile(c, vW); o = vec4(ton(c), 1.) * al;
     }`,
  ],
  // Les arbres : un tronc et des cartes de rameaux (des feuilles photographiées) ; de loin, une image de l'arbre entier, prise ici même
  // au chargement sous huit angles (cuisson). aPart : 0 l'écorce, 2 les feuilles, 3 les aiguilles, 4 l'image de loin.
  arbres: [
    `${ENTETE}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aPart; layout(location=3) in vec4 aOu; layout(location=4) in vec4 aGenre;
     uniform mat4 uVP; uniform float uTemps, uConique; uniform vec2 uLigne; uniform vec3 uCime; uniform vec3 uCam; out vec3 vW; out vec3 vN; out vec3 vL; out vec2 vUv; out vec3 vC; flat out float vPart; flat out float vG; flat out vec3 vDroite;
     void main(){ float c = cos(aGenre.x), s = sin(aGenre.x); vPart = aPart; vG = aGenre.y; vL = aPos; vUv = aNor.xy; vDroite = vec3(1., 0., 0.);
       if (aPart > 3.5) {
         vec3 v = uCam - aOu.xyz; v.y = 0.; vec3 f = normalize(v + vec3(1e-4, 0., 0.)), r = vec3(f.z, 0., -f.x); float a = atan(f.x, f.z) - aGenre.x, k = floor(mod(a / 6.2831853 * 8. + 0.5, 8.));
         vec3 w = aOu.xyz + (r * aPos.x * aGenre.z + vec3(0., aPos.y, 0.)) * aOu.w; vUv = vec2((k + clamp(aNor.x, 0.015, 0.985)) / 8., (clamp(aNor.y, 0.015, 0.965) + uLigne.x) * uLigne.y); vDroite = r; vN = f; vC = vec3(0.); vW = w; gl_Position = uVP * vec4(w, 1.); return;
       }
       vec3 p = vec3(c * aPos.x + s * aPos.z, aPos.y, -s * aPos.x + c * aPos.z) * vec3(aGenre.z, 1., aGenre.z), w = aOu.xyz + p * aOu.w;
       float v = sin(uTemps * 1.1 + aOu.x * 0.07 + aOu.z * 0.05) * 0.012 + sin(uTemps * 2.7 + aOu.x) * 0.005; w.xz += v * p.y * p.y * aOu.w * 0.12; if (aPart > 1.5) w += vec3(sin(uTemps * 2.3 + aPos.x * 5. + aOu.x), sin(uTemps * 3.1 + aPos.z * 6.), cos(uTemps * 2.6 + aPos.y * 5.)) * 0.012 * aNor.y * aOu.w;
       vec3 no = aPart > 1.5 ? (uConique > 0.5 ? vec3(aPos.x, 0.35 + length(aPos.xz) * 0.4, aPos.z) : (aPos - vec3(0., uCime.x - uCime.z * 0.3, 0.)) / uCime.yzy) : aNor; vN = normalize(vec3(c * no.x + s * no.z, no.y, -s * no.x + c * no.z)); vC = uConique > 0.5 ? vec3(length(aPos.xz) / max(0.18, (5. - aPos.y) * 0.29), aPos.y / 5., 0.) : vec3(length((aPos - vec3(0., uCime.x, 0.)) / uCime.yzy), aPos.y / 5., 0.);
       vec2 bo = clamp(aNor.xy, 0.03, 0.97); vUv = aPart > 2.5 ? bo * 0.5 : vec2((bo.x + step(0.5, aNor.z)) * 0.5, 0.5 + bo.y * 0.5);   // jamais jusqu'au bord : le rameau voisin déborderait
       vW = w; gl_Position = uVP * vec4(w, 1.); }`,
    `${ENTETE}${GLSL_LUMIERE}in vec3 vW; in vec3 vN; in vec3 vL; in vec2 vUv; in vec3 vC; flat in float vPart; flat in float vG; flat in vec3 vDroite; uniform float uSapin, uCuire, uBlanche; uniform vec3 uEcorce, uTeinteF; uniform vec4 uFleur; uniform vec3 uDroiteCuisson; uniform sampler2D uRameaux, uRameauxN; layout(location=0) out vec4 o; layout(location=1) out vec4 o2;
     void main(){
       if (uOmbreOk < -0.5 && vPart < 0.5) { o = vec4(0.); return; }
       vec3 V = normalize(uCam - vW), n = normalize(vN); float d = length(uCam - vW), al = 1., occ = 1., rug = 0.9, face = 1.; vec3 a, fin = n;
       if (vPart < 0.5) {
#ifdef HDR
         vec2 u = vec2(atan(vL.z, vL.x) * 0.32, vL.y * 0.55); a = textureLod(uMatC, vec3(u, M_ECORCE), clamp(log2(d * 0.12), 0., 8.)).rgb * vec3(0.8, 0.74, 0.68); a *= uEcorce; vec3 r = matN(u, M_ECORCE); if (uBlanche > 0.5) { float tr = bruit(vec2(atan(vL.z, vL.x) * 2.2 + 7., vL.y * 11.)), bas = smoothstep(0.9, 0.1, vL.y); a = mix(vec3(0.56, 0.545, 0.50) * (0.82 + 0.3 * bruit(vL.xy * 24.)), vec3(0.045, 0.04, 0.038), clamp(smoothstep(0.66, 0.78, tr) + bas * smoothstep(0.35, 0.7, bruit(vec2(atan(vL.z, vL.x) * 3., vL.y * 5.))), 0., 1.)); r.xy *= 0.3; } fin = normalize(n + (cross(vec3(0., 1., 0.), n) * r.x + vec3(0., r.y, 0.)) * 0.9);
#else
         a = vec3(0.085, 0.06, 0.04) * (0.6 + 0.7 * bruit(vL.xy * vec2(27., 4.5)));
#endif
         a = mix(a, vec3(0.05, 0.065, 0.025), smoothstep(0.55, 0.8, bruit(vL.xz * 6. + vL.y * 2.)) * (1. - smoothstep(0.2, 1.2, vL.y)) * 0.7); occ = 0.55 + 0.45 * smoothstep(2.6, 0.8, vL.y);
       } else {
         vec4 t = texture(uRameaux, vUv), r = texture(uRameauxN, vUv); al = t.a * (1. + max(0., textureQueryLodX(vUv)) * 0.22); vec3 q = r.xyz * 2. - 1.;
         if (uOmbreOk < -0.5) { if (al < 0.5) discard; o = vec4(0.); return; }
         if (vPart > 3.5) { fin = normalize(vDroite * q.x + vec3(0., q.y, 0.) + n * q.z); a = t.rgb; occ = 0.5 + 0.5 * vL.y / 5.; }
         else {
           vec3 dx = dFdx(vW), dy = dFdy(vW); vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 gn = normalize(cross(dx, dy)), T = normalize(dx * uy.y - dy * ux.y + 1e-6), B = normalize(-dx * uy.x + dy * ux.x + 1e-6); if (dot(gn, V) < 0.) gn = -gn; if (uCuire < 0.5) face = smoothstep(0.06, 0.2, dot(gn, V));   // un rameau vu par la tranche s'efface, sinon il fait un trait
           fin = normalize(mix(T * q.x + B * q.y + gn * q.z, n, 0.34)); a = t.rgb; occ = mix(0.22, 1., smoothstep(0.35, 1.02, vC.x)) * mix(0.7, 1., vC.y);
           float l = dot(a, vec3(0.3, 0.6, 0.1)); a = uSapin > 0.5 ? a * vec3(0.95, 1.05, 0.9) * 0.9 : mix(vec3(l), a, 0.92) * vec3(0.66, 0.9, 0.62) * 1.05; a *= uTeinteF; if (uFleur.a > 0.) { float h = bruit(vUv * 60. + vL.xz * 3.); a = mix(a, uFleur.rgb * (0.30 + l * 6.5) * (0.80 + 0.40 * h), 0.90 + 0.08 * h); }
         }
         rug = 0.62;
       }
#ifdef A2C
       if (vPart > 1.5 && uCuire < 0.5) { al = clamp((al - 0.5) / max(fwidth(al), 1e-3) + 0.5, 0., 1.) * face; if (al < 0.3) discard; }
#else
       if (vPart > 1.5 && al < 0.5) discard;
#endif
       if (uCuire > 0.5) { if (al < 0.5) discard; o = vec4(a * mix(0.55, 1., occ), 1.); o2 = vec4(normalize(vec3(dot(fin, uDroiteCuisson), fin.y, dot(fin, uSoleil))) * 0.5 + 0.5, 1.); return; }
       a *= (0.66 + 0.40 * vG) * (uSapin > 0.5 ? 1. : 0.92); if (uFleur.a < 0.01) a.r *= 1. + (vG - 0.5) * 0.34; else if (vPart > 0.5) a *= 1.15; a = mix(vec3(dot(a, vec3(0.3, 0.6, 0.1))), a, 0.86);
       if (vPart < 0.5) { o = vec4(ton(voile(eclairerC(a, fin, vW, rug, vec3(0.03), occ), vW)), 1.); return; }
       // Les feuilles laissent passer la lumière : face au soleil, elles s'allument.
       float om = ombre(vW + V * 0.15, n), nl = dot(fin, uSoleil), tr = pow(max(dot(-V, uSoleil), 0.), 4.); vec3 jaune = uFleur.a > 0. ? a * vec3(1.2, 1., 0.9) : a * vec3(1.25, 1.35, 0.5);
       vec3 c = a * uSoleilC * max(nl * 0.75 + 0.2, 0.) * om * mix(0.5, 1., occ) + jaune * uSoleilC * (max(-nl, 0.) * 0.42 + tr * 0.75) * om * occ + a * ambiance(normalize(fin + vec3(0., 0.4, 0.))) * occ * 1.05; vec3 H = normalize(V + uSoleil); c += uSoleilC * om * pow(max(dot(fin, H), 0.), 28.) * 0.035 * occ;
       o = vec4(ton(voile(c, vW)), al);
     }`,
  ],
  herbe: [
    `${ENTETE}${GLSL_BRUIT}${GLSL_SOL}${GLSL_MASQUE}${GLSL_PLACE}uniform mat4 uVP; uniform vec3 uCamH; uniform vec2 uCentre; uniform float uTemps; uniform float uCote; out vec3 vW; out float vH; out float vT; out vec3 vN;   // quatre brins courbes par touffe, de cinq points chacun
     const float PAS = 0.125;
     void main(){
       int nb = int(uCote); vec2 ce = vec2(float(gl_InstanceID % nb), float(gl_InstanceID / nb)) - uCote * 0.5 + floor(uCentre / PAS); float r = h21(ce * 0.137 + 3.1), r2 = h21(ce * 0.071 + 8.2); vec2 p = (ce + vec2(r, r2)) * PAS;
       float d = length(p - uCamH.xz), bord = (1. - smoothstep(uCote * PAS * 0.5, uCote * PAS * 0.80, d)) * (1. - smoothstep(uCote * PAS * 0.42, uCote * PAS * 0.49, length(p - uCentre))); vec4 m = matSol(p); float y = hSol(p), l = length(p); vec2 nn = m.xy * 2. - 1.;
       bool jardin = l < 181. && pelouse(p) > 0.5; float ok = bord * step(m.w, 0.3) * (1. - nuTerre(p)) * smoothstep(-0.25, 0.7, y + (r2 - 0.5) * 0.9) * step(y, 320.) * (jardin ? 1. : step(181., l)) * (l > 3000. ? smoothstep(2.5, 4., y) : 1.) * smoothstep(0.75, 0.9, sqrt(max(0., 1. - dot(nn, nn)))); if (jardin) ok = bord;
       const int S[9] = int[9](0, 1, 2, 2, 1, 3, 2, 3, 4); int f = gl_VertexID / 9, k = S[gl_VertexID % 9], e = k / 2; float h = k == 4 ? 1. : float(e) * 0.5, cot = k == 4 ? 0. : k % 2 == 0 ? -1. : 1.;
       float rf = fract(r * 7.3 + float(f) * 0.37), a = r * 6.28 + float(f) * 2.1 + rf, haut = (0.07 + 0.26 * r2 * smoothstep(0.25, 0.7, nuee(p * 0.09 + 4.)) + 0.12 * rf) * ok * (jardin ? 0.4 : 1.); vec2 dir = vec2(cos(a), sin(a)), q = p + dir * (0.02 + 0.10 * fract(rf * 5.1));
       float v = (sin(uTemps * 1.5 + p.x * 0.35 + p.y * 0.22) * 0.5 + 0.5) * 0.09 + sin(uTemps * 4.1 + r * 30.) * 0.015, large = 0.0026 * (1. - h * 0.4) * (1. + d * 0.26); vec2 pli = dir * (0.35 * haut * h * h) + vec2(0.8, 0.6) * v * h * h * haut * 4.;
       vW = vec3(q.x - dir.y * large * cot + pli.x, y + haut * h * (1. - 0.12 * h), q.y + dir.x * large * cot + pli.y); vH = h; vT = rf; vN = normalize(vec3(dir.x * 0.45 * cot + nn.x, 1., dir.y * 0.45 * cot + nn.y)); gl_Position = ok < 0.02 ? vec4(2., 2., 2., 1.) : uVP * vec4(vW, 1.);
     }`,
    `${ENTETE}${GLSL_LUMIERE}${GLSL_HERBE}${GLSL_PLACE}in vec3 vW; in float vH; in float vT; in vec3 vN; out vec4 o;
     void main(){ vec3 a = teinteHerbe(vW.xz) * mix(0.62, 1.35, vH) * (0.7 + 0.6 * vT); a = mix(a, vec3(0.19, 0.16, 0.08), step(0.9, vT) * vH * 0.6); vec4 fl = fleurs(vW.xz); a = mix(a, fl.rgb, step(1. - 0.16 * fl.a, fract(vT * 7.7)) * smoothstep(0.62, 0.72, vH)); vec3 n = normalize(vN), V = normalize(uCam - vW); float om = ombre(vW, vec3(0., 1., 0.)), tr = pow(max(dot(-V, uSoleil), 0.), 4.);
       vec3 c = a * (uSoleilC * (max(dot(n, uSoleil), 0.) * 0.95 + 0.10 + tr * vH * 1.1) * om + ambiance(vec3(0., 1., 0.)) * mix(0.6, 1., vH)); vec3 H = normalize(V + uSoleil); c += uSoleilC * om * pow(max(dot(n, H), 0.), 40.) * 0.05 * vH; if (uNuit > 0.01 && dot(vW.xz, vW.xz) < 33856.) c += a * lampes(vW.xz) * uNuit * mix(0.5, 1., vH); o = vec4(ton(voile(c, vW)), 1.); }`,
  ],
  // Les touffes : hautes herbes dans les prés, fougères et buissons sous les arbres (deux cartes croisées).
  touffes: [
    `${ENTETE}${GLSL_BRUIT}${GLSL_SOL}${GLSL_MASQUE}uniform mat4 uVP; uniform vec3 uCamH; uniform vec2 uCentre; uniform float uTemps; uniform float uCote; out vec3 vW; out vec2 vUv; out float vT; flat out float vK;
     void main(){
       int nb = int(uCote); vec2 ce = vec2(float(gl_InstanceID % nb), float(gl_InstanceID / nb)) - uCote * 0.5 + floor(uCentre / 0.62); float r = h21(ce * 0.117 + 1.7), r2 = h21(ce * 0.083 + 5.2); vec2 p = (ce + vec2(r, r2)) * 0.62;
       float d = length(p - uCamH.xz); vec4 m = matSol(p); float y = hSol(p), l = length(p), bois = smoothstep(0.12, 0.35, m.z); vec2 nn = m.xy * 2. - 1.;
       float ok = (1. - smoothstep(uCote * 0.34, uCote * 0.50, d)) * (1. - smoothstep(uCote * 0.26, uCote * 0.305, length(p - uCentre))) * step(m.w, 0.25) * (1. - nuTerre(p)) * step(0.15 + r * 0.9, y) * step(y, 300.) * step(184., l) * (l > 2950. ? step(4., y) : 1.) * step(0.45, dot(vec2(1.), vec2(1.)) - dot(nn, nn)); float fourre = nuee(p * 0.06 + 13.); ok *= step(mix(0.16, 0.66, bois) - (fourre - 0.5) * 1.8, r2);
       vK = bois > 0.4 ? (r < 0.6 ? 2. : 3.) : (r < 0.5 ? 0. : 1.); if (bois <= 0.4 && r2 > 0.996) vK = 3.; vec2 c = vec2[6](vec2(0.), vec2(1., 0.), vec2(1.), vec2(0.), vec2(1.), vec2(0., 1.))[gl_VertexID % 6]; float a = r * 6.28 + float(gl_VertexID / 6) * 1.5708, t = (vK < 1.5 ? 0.22 + 0.62 * r * smoothstep(0.35, 0.7, fourre) + 0.1 * r2 : vK < 2.5 ? 1.0 + 0.5 * r : 1.1 + 0.9 * r) * ok;
       vec2 dir = vec2(cos(a), sin(a)); float v = sin(uTemps * 1.5 + p.x * 0.35 + p.y * 0.22) * 0.05 * c.y * t; vW = vec3(p.x + dir.x * (c.x - 0.5) * t * 1.25 + v, y - 0.03 + c.y * t, p.y + dir.y * (c.x - 0.5) * t * 1.25 + v); vUv = c; vT = r2; gl_Position = ok < 0.02 ? vec4(2., 2., 2., 1.) : uVP * vec4(vW, 1.);
     }`,
    `${ENTETE}${GLSL_LUMIERE}${GLSL_HERBE}in vec3 vW; in vec2 vUv; in float vT; flat in float vK; uniform sampler2D uRameaux, uRameauxN; out vec4 o;
     void main(){ vec2 u = vec2(0.5 + (vUv.x + mod(vK, 2.)) * 0.25, (vK > 1.5 ? 0.25 : 0.) + clamp(vUv.y, 0.004, 0.996) * 0.25); vec4 t = texture(uRameaux, u); float al = t.a * (1. + max(0., textureQueryLodX(u)) * 0.25);
#ifdef A2C
       al = clamp((al - 0.45) / max(fwidth(al), 1e-3) + 0.5, 0., 1.); if (al < 0.02) discard;
#else
       if (al < 0.45) discard;
#endif
       if (uOmbreOk < -0.5) { o = vec4(0.); return; } float l = dot(t.rgb, vec3(0.33)); vec3 a = vK < 1.5 ? teinteHerbe(vW.xz) * (0.35 + l * 11.) * mix(0.6, 1.2, vUv.y) : t.rgb * vec3(0.62, 0.95, 0.55) * mix(0.5, 1.1, vUv.y); vec3 V = normalize(uCam - vW), n = normalize(vec3((vUv.x - 0.5) * 0.8, 1., 0.3)); float om = ombre(vW, vec3(0., 1., 0.)), tr = pow(max(dot(-V, uSoleil), 0.), 4.);
       o = vec4(ton(voile(a * (uSoleilC * (max(dot(n, uSoleil), 0.) * 0.92 + 0.10 + tr * 0.8) * om + ambiance(vec3(0., 1., 0.)) * mix(0.55, 1., vUv.y)), vW)), al); }`,
  ],
  pluie: [
    `${ENTETE}${GLSL_BRUIT}uniform mat4 uVP; uniform vec3 uCamH; uniform float uTemps; uniform float uNeige; out float vA;
     void main(){ float i = float(gl_VertexID / 2); vec3 r = vec3(h21(vec2(i, 1.3)), h21(vec2(i, 7.7)), h21(vec2(i, 4.1))); float v = mix(22., 2.2, uNeige); vec3 p = r * 40.; p.y -= uTemps * v * (0.8 + 0.4 * r.x); p.x += uNeige * sin(uTemps + i) * 0.8;
       p = mod(p - uCamH, 40.) - 20. + uCamH; if (gl_VertexID % 2 == 1) p.y += mix(0.75, 0.05, uNeige); vA = 1. - smoothstep(8., 20., length(p - uCamH)); gl_Position = uVP * vec4(p, 1.); }`,
    `${ENTETE}in float vA; uniform vec3 uTeinte; out vec4 o; void main(){ o = vec4(uTeinte * vA * 0.35, vA * 0.2); }`,
  ],
  routes: [
    `${ENTETE}layout(location=0) in vec3 aPos; layout(location=1) in vec3 aUv; uniform mat4 uVP; uniform vec3 uCamH; out vec3 vW; out vec3 vUv; void main(){ vW = aPos; vW.y += 0.03 + length(aPos - uCamH) * 0.0016; vUv = aUv; gl_Position = uVP * vec4(vW, 1.); }`,
    `${ENTETE}${GLSL_LUMIERE}in vec3 vW; in vec3 vUv; out vec4 o;   // vUv : le long (m), en travers (−1 à 1), la matière (0 route, 1 place, 2 parc, 3 pont, 4 chantier)
     void main(){
       float g = bruit(vW.xz * 2.2), x = abs(vUv.y), w = fwidth(vUv.y) + 1e-4, occ = 1.; vec3 a = vec3(0.052, 0.054, 0.058) * (0.8 + 0.4 * g), n = vec3(0., 1., 0.), rel = vec3(0.); float rug = 0.85; vec2 p = vW.xz;
       if (vUv.z < 0.5 || (vUv.z > 2.5 && vUv.z < 3.5)) {
#ifdef HDR
         vec3 t = matC(p / 4., M_GOUDRON); a = t * 0.72; rel = matN(p / 4., M_GOUDRON); rug = clamp(rel.z * 0.95, 0.45, 1.); float ornieres = exp(-pow((x - 0.45) * 7., 2.)); a *= 1. - 0.22 * ornieres; rug -= 0.08 * ornieres; float rap = smoothstep(0.62, 0.66, nuee(p * 0.07 + 3.)); a = mix(a, a * 0.62, rap);
#endif
         float use = smoothstep(0.30, 0.62, bruit(p * 5.) * 0.5 + bruit(p * 17.) * 0.5 + 0.12), ax = (1. - smoothstep(0.016, 0.016 + w, x)) * step(0.5, fract(vUv.x / 9.)), bo = 1. - smoothstep(0.014, 0.014 + w, abs(x - 0.86)); a = mix(a, vec3(0.55, 0.54, 0.5), max(ax, bo) * (0.45 + 0.45 * use));
         if (vUv.z > 2.5) { a = mix(a, vec3(0.42, 0.42, 0.40), smoothstep(0.9, 0.92, x)); }
         else { float bord = smoothstep(0.93 + 0.05 * bruit(p * 3.) , 1., x); if (bord > 0.6 && h21(floor(p * 22.)) < (bord - 0.6) * 2.2) discard; a = mix(a, vec3(0.13, 0.115, 0.08) * (0.7 + 0.6 * g), bord * 0.8); }
       } else if (vUv.z < 1.5) { float r = length(p - vUv.xy);
#ifdef HDR
         vec2 q = p / 1.2; q.x += 0.5 * mod(floor(q.y), 2.); vec2 f = 0.5 - abs(fract(q) - 0.5); float e = fwidth(q.x) + fwidth(q.y), jo = (1. - smoothstep(0.006, 0.012 + e, min(f.x, f.y))) * (1. - smoothstep(0.2, 0.7, e)); a = matC1(p / 3.4 + floor(q) * 0.37, M_PIERRE) * (0.85 + 0.3 * h21(floor(q))) * 0.95; rel = matN(p / 3.4 + floor(q) * 0.37, M_PIERRE); a *= 1. - 0.75 * jo; float ce = 1. - smoothstep(0.35, 0.36 + fwidth(r), abs(fract(r / 6.) * 6. - 3.)); a = mix(a, matC1(p / 2.4, M_PAVES) * 0.7, ce); rug = 0.6;
#else
         a = mix(vec3(0.36, 0.35, 0.33), vec3(0.45, 0.43, 0.4), h21(floor(p / 1.5))) * (0.88 + 0.16 * g); a = mix(a, vec3(0.14), 1. - smoothstep(0.1, 0.1 + fwidth(r), abs(fract(r / 5.) * 5. - 2.5))); rug = 0.55;
#endif
       } else if (vUv.z < 2.5) { float r = length(p - vUv.xy), al = min(abs(fract(r / 16.) * 16. - 8.), min(abs(vW.x - vUv.x), abs(vW.z - vUv.y))); vec3 ch = vec3(0.3, 0.26, 0.19), he = vec3(0.07, 0.11, 0.028) * (0.8 + 0.4 * g);
#ifdef HDR
         ch = matC(p / 2., M_GRAVIER) * vec3(0.72, 0.66, 0.54); he = matC(p / 3.2, M_HERBE) * vec3(0.62, 0.95, 0.45); rel = mix(matN(p / 2., M_GRAVIER), matN(p / 3.2, M_HERBE), smoothstep(1.2, 1.3, al));
#endif
         a = mix(ch, he, smoothstep(1.2 + 0.1 * g, 1.25 + 0.1 * g + fwidth(al) * 1.5, al)); rug = 0.95; }
       else { a = vec3(0.2, 0.15, 0.1) * (0.7 + 0.6 * nuee(p * 0.5)); rug = 1.;
#ifdef HDR
         a = matC(p / 3.5, M_SABLE) * 0.9; rel = matN(p / 3.5, M_SABLE);
#endif
       }
       n = normalize(n + vec3(rel.x, 0., rel.y) * 0.9); float flaque = uPluie * smoothstep(0.5, 0.6, nuee(p * 0.2 + 5.)); a *= 1. - uPluie * 0.45; rug = mix(mix(rug, rug * 0.5, uPluie), 0.04, flaque); n = normalize(mix(n, vec3(0., 1., 0.), flaque)); o = vec4(ton(voile(eclairerC(a, n, vW, rug, vec3(0.04), occ), vW)), 1.);
     }`,
  ],
};

// ——— Le temps qu'il fait, le même pour tous (ms du Relais) ———
export const JOURNEE_MS = 4 * 3_600_000;
// L'heure du Monde, de 0 à 24 : trois heures de jour, une heure de nuit.
export function heureDuMonde(ms) {
  const u = (((ms % JOURNEE_MS) + JOURNEE_MS) % JOURNEE_MS) / JOURNEE_MS;
  return u < 0.75 ? 5 + (u / 0.75) * 16 : (21 + ((u - 0.75) / 0.25) * 8) % 24;
}
const TEMPS_MS = 20 * 60_000;
const couvertDe = (k) => { const r = hasard(Math.floor(k / 7), k % 7, 99); return r < 560 ? 0.05 : r < 780 ? 0.35 : r < 900 ? 0.7 : 1; };
export function meteo(ms) { const k = Math.floor(ms / TEMPS_MS), u = (ms % TEMPS_MS) / TEMPS_MS, t = Math.max(0, (u - 0.8) / 0.2), c = couvertDe(k) * (1 - t) + couvertDe(k + 1) * t; return { couvert: c, pluie: Math.max(0, (c - 0.75) / 0.25) }; }
const melange = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const doux = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function lumiereDe(heure, couvert, pluie) {
  const a = ((heure - 13) / 24) * 2 * Math.PI, haut = Math.cos(a) * 0.86 + 0.16, s = [-Math.sin(a) * 0.9, haut, 0.42], l = Math.hypot(...s), soleil = s.map((v) => v / l);
  const jour = doux(-0.1, 0.16, soleil[1]), bas = jour * (1 - doux(0.06, 0.42, soleil[1])), nuit = 1 - jour, gris = couvert;
  let zenith = melange([0.007, 0.013, 0.032], [0.085, 0.2, 0.5], jour), horizon = melange([0.022, 0.032, 0.056], [0.46, 0.6, 0.76], jour);
  horizon = melange(horizon, [0.95, 0.46, 0.2], bas * 0.62); zenith = melange(zenith, [0.16, 0.17, 0.36], bas * 0.5);
  zenith = melange(zenith, melange([0.008, 0.01, 0.014], [0.34, 0.37, 0.41], jour), gris * 0.85); horizon = melange(horizon, melange([0.012, 0.014, 0.018], [0.5, 0.53, 0.56], jour), gris * 0.85);
  // La nuit, la lune éclaire à la place du soleil.
  const direct = soleil[1] > -0.06 ? soleil : [-soleil[0], Math.abs(soleil[1]) * 0.6 + 0.4, -soleil[2]], n = Math.hypot(...direct);
  const couleur = soleil[1] > -0.06 ? melange([3.5, 3.25, 2.9], [3.1, 1.35, 0.5], bas).map((v) => v * doux(-0.06, 0.12, soleil[1]) * (1 - gris * 0.86)) : [0.11, 0.14, 0.2].map((v) => v * doux(-0.06, -0.2, soleil[1]) * (1 - gris * 0.8));
  return { soleil: direct.map((v) => v / n), couleur, zenith, horizon, nuit, couvert, pluie, voile: 0.00013 + gris * 0.00012 + pluie * 0.00045 };
}


// programme([vs, fs]) vient de monde.js. Rend l'objet paysage : avancer(), lumiere(Q), solide(), eau(), pluie()…
// rendu et matieres (rendu.js) : absents, le Monde garde l'ancien éclairage.
export function creerPaysage(gl, programme, { qualite = 2, rendu = null, matieres = null, sans = new Set(), leger = false } = {}) {
  const P = Object.fromEntries(Object.entries(SOURCES).map(([n, s]) => [n, programme(s)]));
  const tableau = (donnees, attributs, foulee, usage = gl.STATIC_DRAW) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(donnees), usage);
    let o = 0; attributs.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, foulee * 4, o * 4); o += n; }); gl.bindVertexArray(null);
    return { vao, b, n: donnees.length / foulee };
  };
  creerAlea(gl); const vide = gl.createVertexArray();
  const tuiles = new Map(); let dernierArbres = null;
  // ——— La grande place : des pelouses en arc, coupées d'allées ; la pierre autour de chaque bâtiment et jusqu'à sa porte ———
  const texPlace = gl.createTexture(), N_PLACE = 1024, COTE_PLACE = 368; let arbresPlace = [], clePlace = null; const villesParTuile = new Map();
  gl.bindTexture(gl.TEXTURE_2D, texPlace); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  // terrains : [{ x, z, r }] (ce qui est bâti sur la place, et la pierre qu'il lui faut autour).
  function poserPlace(terrains, lampes = [], fleurs = []) {
    const cle = JSON.stringify([terrains, lampes, fleurs].map((l) => l.map((t) => [Math.round(t.x ?? t[0]), Math.round(t.z ?? t[2]), t.r ?? 0]))); if (cle === clePlace) return; clePlace = cle;
    const c = document.createElement('canvas'); c.width = c.height = N_PLACE; const g = c.getContext('2d', { willReadFrequently: true }), e = N_PLACE / COTE_PLACE; g.translate(N_PLACE / 2, N_PLACE / 2); g.scale(e, e); g.lineCap = 'round';
    const rond = (x, z, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, z, r, 0, 6.2832); g.fill(); }, trait = (a, b, l) => { g.lineWidth = l; g.strokeStyle = '#000'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
    g.fillStyle = '#000'; g.fillRect(-200, -200, 400, 400); rond(0, 0, 171, '#fff'); rond(0, 0, 97, '#000'); rond(0, 0, 87, '#fff'); rond(0, 0, 52, '#000');
    g.strokeStyle = '#000'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 134, 0, 6.2832); g.stroke();   // l'allée du milieu
    for (let k = 0; k < 12; k += 1) { const a = (k / 12) * 6.2832, l = k % 3 ? 5 : 9; trait([Math.cos(a) * 46, Math.sin(a) * 46], [Math.cos(a) * 178, Math.sin(a) * 178], l); }
    for (const t of terrains) { rond(t.x, t.z, t.r, '#000'); const d = Math.hypot(t.x, t.z) || 1, vers = d > 92 ? 92 : 47; trait([t.x, t.z], [(t.x / d) * vers, (t.z / d) * vers], 6); }
    const px = g.getImageData(0, 0, N_PLACE, N_PLACE).data, r8 = new Uint8Array(N_PLACE * N_PLACE); for (let o = 0; o < r8.length; o += 1) r8[o] = px[o * 4];
    const deux = new Uint8Array(r8.length * 2); for (let o = 0; o < r8.length; o += 1) deux[o * 2] = r8[o];
    for (const [lx, , lz] of lampes) { const i0 = Math.round((lx + COTE_PLACE / 2) * e), j0 = Math.round((lz + COTE_PLACE / 2) * e), R = Math.ceil(13 * e); for (let j = Math.max(0, j0 - R); j <= Math.min(N_PLACE - 1, j0 + R); j += 1) for (let i = Math.max(0, i0 - R); i <= Math.min(N_PLACE - 1, i0 + R); i += 1) { const d = Math.hypot(i - i0, j - j0) / e, f = Math.max(0, 1 - d / 13), o = (j * N_PLACE + i) * 2 + 1; deux[o] = Math.min(255, deux[o] + 255 * Math.pow(f * f / (1 + d * d * 0.05), 0.625)); } }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texPlace); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, N_PLACE, N_PLACE, 0, gl.RG, gl.UNSIGNED_BYTE, deux); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const vert = (x, z) => { const i = Math.round((x + COTE_PLACE / 2) * e), j = Math.round((z + COTE_PLACE / 2) * e); return r8[j * N_PLACE + i] > 128; }, large = (x, z, m) => [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].every(([a, b]) => vert(x + a, z + b));
    // Des rangées d'arbres le long des allées, chacun un peu différent, toujours les mêmes.
    arbresPlace = fleurs.map(([x, z, e, nom], k) => [x, hauteur(x, z) - 0.12, z, e, hasard(k, 6, 81) / 163, hasard(k, 6, 82) / 1023, 0.9 + hasard(k, 6, 83) / 3400, NUMERO_ESPECE[nom]]); for (const [rayon, pas, especesDuCercle] of [[70, 13, ['cerisier', 'chene']], [103, 10, ['chene', 'bouleau', 'chene']], [127, 11, ['erable', 'chene']], [141, 11, ['chene', 'cerisier', 'bouleau', 'pin']], [165, 9, ['peuplier', 'chene', 'erable']]]) { const n = Math.floor((6.2832 * rayon) / pas); for (let k = 0; k < n; k += 1) { const al = (q) => hasard(k, rayon, q) / 1023, a = (k / n) * 6.2832, d = rayon + (al(71) - 0.5) * 1.2, x = Math.cos(a) * d, z = Math.sin(a) * d; if (al(72) < 0.12 || !large(x, z, 2.2)) continue; { const e = NUMERO_ESPECE[especesDuCercle[Math.floor(k / 4) % especesDuCercle.length]]; arbresPlace.push([x, hauteur(x, z) - 0.12, z, (1.5 + al(73) * 0.7) * ([3, 5].includes(e) ? (e === 3 ? 1.35 : 0.85) : 1), al(74) * 6.28, al(75), 0.9 + al(76) * 0.3, e]); } } }
    tuiles.clear(); dernierArbres = null; version += 1;
  }
  // ——— Le relief : d'abord grossier (32 m), puis fin (8 m) ———
  const texHaut = gl.createTexture(), texMat = gl.createTexture();
  let relief = { n: 2, pas: 9600, demi: 4800, hauteurs: new Float32Array(4), matiere: new Uint8Array(16).fill(128) }, base = null, tampons = [], version = 0;
  function poserRelief() {
    gl.bindTexture(gl.TEXTURE_2D, texHaut); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, relief.n, relief.n, 0, gl.RED, gl.FLOAT, relief.hauteurs);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    poserMatiere();
  }
  function poserMatiere() {
    if (base) relief.matiere.set(base);
    // Les quartiers et les ouvrages se tamponnent dans la matière : ni herbe ni arbre n'y pousse (ou, au contraire, une forêt).
    for (const t of tampons) {
      const i0 = Math.max(0, Math.floor((t.x0 + relief.demi) / relief.pas)), i1 = Math.min(relief.n - 1, Math.ceil((t.x1 + relief.demi) / relief.pas)), j0 = Math.max(0, Math.floor((t.z0 + relief.demi) / relief.pas)), j1 = Math.min(relief.n - 1, Math.ceil((t.z1 + relief.demi) / relief.pas));
      for (let j = j0; j <= j1; j += 1) for (let i = i0; i <= i1; i += 1) { const x = i * relief.pas - relief.demi, z = j * relief.pas - relief.demi, o = (j * relief.n + i) * 4; if (!t.dans(x, z)) continue; if (t.foret != null) relief.matiere[o + 2] = t.foret; if (t.bati != null) { relief.matiere[o + 3] = t.bati; if (t.bati > 80) relief.matiere[o + 2] = 0; } }
    }
    gl.bindTexture(gl.TEXTURE_2D, texMat); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, relief.n, relief.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, relief.matiere); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    tuiles.clear(); dernierArbres = null; version += 1;
  }
  const ecouteurs = [];
  const recevoir = (g) => { relief = g; base = g.matiere.slice(); poserRelief(); for (const f of ecouteurs) f(g); };
  const parTranches = async () => { const { grille } = await import('./ouvrier-relief.js'); recevoir(grille(32)); await new Promise((ok) => { setTimeout(ok, 50); }); recevoir(grille(8)); };
  try { const o = new Worker('/pays/ouvrier-relief.js', { type: 'module' }); o.onmessage = (e) => { recevoir(e.data); if (e.data.pas === 8) o.terminate(); }; o.onerror = () => { o.terminate(); parTranches(); }; } catch { parTranches(); }
  function hauteur(x, z) {
    const g = (v) => Math.max(0, Math.min(relief.n - 1.001, (v + relief.demi) / relief.pas)), a = g(x), b = g(z), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, o = j * relief.n + i, H = relief.hauteurs;
    return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + relief.n] * (1 - u) + H[o + relief.n + 1] * u) * v;
  }
  const matiereEn = (x, z, c) => relief.matiere[(Math.max(0, Math.min(relief.n - 1, Math.round((z + relief.demi) / relief.pas))) * relief.n + Math.max(0, Math.min(relief.n - 1, Math.round((x + relief.demi) / relief.pas)))) * 4 + c];

  // Le terrain : six grilles emboîtées autour de la caméra, de 8 m à 256 m par case.
  const N = 64, grilleSol = (() => { const p = [], i = []; for (let z = -N; z <= N; z += 1) for (let x = -N; x <= N; x += 1) p.push(x, z); const l = 2 * N + 1; for (let z = 0; z < 2 * N; z += 1) for (let x = 0; x < 2 * N; x += 1) { const a = z * l + x; i.push(a, a + l, a + 1, a + 1, a + l, a + l + 1); }
    const t = tableau(p, [2], 2); gl.bindVertexArray(t.vao); const e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(i), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao: t.vao, n: i.length }; })();
  const MER = 60_000, mer = tableau([-MER, 0, -MER, MER, 0, MER, MER, 0, -MER, -MER, 0, -MER, -MER, 0, MER, MER, 0, MER], [3], 3);
  const lacs = LACS.map((l) => { const s = [], x = l.x / 10, z = l.z / 10, p = (k) => { const a = (k / 72) * 6.2832; let r = l.r; for (let i = 0; i < 3; i += 1) r = rayonLac(l, Math.round(l.x + Math.cos(a) * r), Math.round(l.z + Math.sin(a) * r)); r = r / 10 + 4; return [x + Math.cos(a) * r, 0, z + Math.sin(a) * r]; }; for (let k = 0; k < 72; k += 1) s.push(x, 0, z, ...p(k + 1), ...p(k)); return { ...tableau(s, [3], 3), y: l.niveau / 100 - 0.25 }; });
  const especes = ESPECES.flatMap((e) => e.mailles).map((m) => { const t = tableau(m, [3, 3, 1], 7); gl.bindVertexArray(t.vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (const [loc, off] of [[3, 0], [4, 16]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(loc, 1); } gl.bindVertexArray(null); return { ...t, inst: b, m: 0 }; });
  // Pour l'ombre d'un arbre proche : sa place, mais le maillage moyen (cinq fois moins de feuilles ; au sol, on ne voit pas la différence).
  const ombresArbres = ESPECES.map((_, sp) => { const g = especes[sp * 3 + 1], i = especes[sp * 3], vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.b); for (const [loc, n, off] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 28, off); } gl.bindBuffer(gl.ARRAY_BUFFER, i.inst); for (const [loc, off] of [[3, 0], [4, 16]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(loc, 1); } gl.bindVertexArray(null); return { vao, n: g.n }; });
  // Les arbres, par tuiles de 96 m, gardées en mémoire ; toujours les mêmes.
  const TUILE = 96, PAS_ARBRE = 8;
  function tuile(i, j) {
    const k = `${i},${j}`; let t = tuiles.get(k);
    if (t) return t;
    t = ESPECES.map(() => []);
    for (let a = 0; a < TUILE / PAS_ARBRE; a += 1) for (let b = 0; b < TUILE / PAS_ARBRE; b += 1) {
      const gi = i * 12 + a, gj = j * 12 + b, x = (gi + hasard(gi, gj, 61) / 1024) * PAS_ARBRE, z = (gj + hasard(gi, gj, 62) / 1024) * PAS_ARBRE, d = matiereEn(x, z, 2);
      if (d === 0 || hasard(gi, gj, 63) / 4 > d * 0.86) continue;
      const h = hauteur(x, z); if (h < -0.3) continue;
      const r = hasard(gi, gj, 64) / 1023, e = especeEn(gi, gj, h), E = ESPECES[e].taille;
      if (e && hasard(gi, gj, 94) < 170) { const bx = x + 2.2, bz = z + 1.6; t[8].push(bx, hauteur(bx, bz) - 0.1, bz, 0.55 + r * 0.5, r * 5, r, 1.1, 0); }   // un buisson à son pied, parfois
      t[e].push(x, h - 0.15, z, E[0] + r * E[1], r * 6.28, hasard(gi, gj, 66) / 1023, 0.85 + (hasard(gi, gj, 67) / 1023) * 0.35, 0);
    }
    for (const a of villesParTuile.get(`${i},${j}`) ?? []) t[a[7]].push(...a);
    for (const a of arbresPlace) if (Math.floor(a[0] / TUILE) === i && Math.floor(a[2] / TUILE) === j) t[a[7]].push(...a);
    if (tuiles.size > 9000) tuiles.clear();
    tuiles.set(k, t); return t;
  }
  // Les troncs autour d'un point (solides.js) : { x, z, y, r, h }, gardés tant qu'on reste dans la même case de 12 m.
  let cleTroncs = '', listeTroncs = [];
  function troncs(x, z) {
    const k = `${Math.floor(x / 12)},${Math.floor(z / 12)},${version}`; if (k === cleTroncs) return listeTroncs;
    cleTroncs = k; listeTroncs = []; const vues = new Set(), X = (Math.floor(x / 12) + 0.5) * 12, Z = (Math.floor(z / 12) + 0.5) * 12;
    for (const a of [-14, 14]) for (const b of [-14, 14]) { const i = Math.floor((X + a) / TUILE), j = Math.floor((Z + b) / TUILE), q = `${i},${j}`; if (vues.has(q)) continue; vues.add(q); tuile(i, j).forEach((l, e) => { for (let o = 0; o < l.length; o += 8) if (Math.abs(l[o] - X) < 14 && Math.abs(l[o + 2] - Z) < 14) listeTroncs.push({ x: l[o], z: l[o + 2], y: l[o + 1], r: l[o + 3] * ESPECES[e].tronc, h: l[o + 3] * (e === 8 ? 0.6 : 2) }); }); }
    return listeTroncs;
  }
  function majArbres(c, y) {
    const cle = `${Math.floor(c[0] / 12)},${Math.floor(c[2] / 12)},${qualite},${version},${y > 500 ? 2 : y > 120 ? 1 : 0},${images ? 1 : 0}`;
    if (cle === dernierArbres) return;
    dernierArbres = cle;
    const pres = y > 120 ? 0 : (leger ? [0, 9, 14] : [14, 22, 30])[qualite], moyen = (leger ? [22, 34, 50] : [60, 85, 115])[qualite], loin = y > 500 ? (qualite === 2 ? 3000 : 1500) : (leger ? [600, 900, 1400] : [700, 1400, 2600])[qualite], listes = especes.map(() => []), R = Math.ceil(loin / TUILE), ci = Math.floor(c[0] / TUILE), cj = Math.floor(c[2] / TUILE);
    for (let i = -R; i <= R; i += 1) for (let j = -R; j <= R; j += 1) {
      const d = Math.hypot(i, j) * TUILE; if (d > loin) continue;
      const t = tuile(ci + i, cj + j), saut = d > 1500 ? 2 : 1;   // très loin, un arbre sur deux, plus gros
      for (let e = 0; e < t.length; e += 1) for (let o = 0; o < t[e].length; o += 8 * saut) { if (e === 8 && d > 420) break; const v = t[e].slice(o, o + 8), q = Math.hypot(v[0] - c[0], v[2] - c[2]); if (saut > 1) v[3] *= 1.3; listes[e * 3 + (q < pres ? 0 : q < moyen || !images ? 1 : 2)].push(v); }
    }
    listes.forEach((l, e) => { const f = new Float32Array(l.length * 8); l.forEach((v, i) => f.set(v, i * 8)); gl.bindBuffer(gl.ARRAY_BUFFER, especes[e].inst); gl.bufferData(gl.ARRAY_BUFFER, f, gl.DYNAMIC_DRAW); especes[e].m = l.length; });
  }
  // ——— Les ombres : une carte de profondeur autour de ce qu'on regarde ———
  let TAILLE_OMBRE = 0, tourOmbre = 0, cleOmbre = null; const texOmbre = [gl.createTexture(), gl.createTexture()], texVide = gl.createTexture(), fbo = [gl.createFramebuffer(), gl.createFramebuffer()];   // 0 : tout autour ; 1 : tout près, très fine
  const reglerOmbre = (t, n, cadre) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (cadre) { gl.bindFramebuffer(gl.FRAMEBUFFER, cadre); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); } };
  reglerOmbre(texVide, 1, null);
  const etat = { L: lumiereDe(13, 0, 0), vpo: new Float32Array(16), vpp: new Float32Array(16), ombreOk: false, passeOmbre: false, salles: new Float32Array(16), tour: new Float32Array(12), lustres: new Float32Array(28), oeil: [0, 0, 0], temps: 0 };
  // Pose les réglages communs d'un programme : la lumière, la caméra, l'ombre et le sol. Les textures 4 à 6 leur sont réservées.
  function lumiere(Q, vp) {
    const u = Q.u, L = etat.L; gl.useProgram(Q.p);
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uCam, etat.oeil); gl.uniform3fv(u.uCamH, etat.oeil); gl.uniform1f(u.uTemps, etat.temps);
    gl.uniform3fv(u.uSoleil, L.soleil); gl.uniform3fv(u.uSoleilC, L.couleur); gl.uniform3fv(u.uZenith, L.zenith); gl.uniform3fv(u.uHorizon, L.horizon);
    gl.uniform1f(u.uNuit, L.nuit); gl.uniform1f(u.uCouvert, L.couvert); gl.uniform1f(u.uPluie, L.pluie); gl.uniform1f(u.uVoile, L.voile); gl.uniformMatrix4fv(u.uVPO, false, etat.vpo); gl.uniformMatrix4fv(u.uVPP, false, etat.vpp); gl.uniform1f(u.uOmbreOk, etat.passeOmbre ? -1 : etat.ombreOk ? 1 : 0); gl.uniform4fv(u['uSalles[0]'], etat.salles); gl.uniform1i(u.uAlea, 16); gl.uniform4fv(u['uTour[0]'], etat.tour); if (u['uLustres[0]']) gl.uniform4fv(u['uLustres[0]'], etat.lustres);
    const vues = etat.ombreOk && !etat.passeOmbre; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, vues ? texOmbre[0] : texVide); gl.uniform1i(u.uOmbres, 4); gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, vues ? texOmbre[1] : texVide); gl.uniform1i(u.uOmbresP, 11);
    if (matieres) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D_ARRAY, matieres.couleur); gl.uniform1i(u.uMatC, 7); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D_ARRAY, matieres.relief); gl.uniform1i(u.uMatN, 8); } if (rendu) rendu.poserCiel(u);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texHaut); gl.uniform1i(u.uHaut, 5); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, texMat); gl.uniform1i(u.uMatiere, 6); gl.uniform2f(u.uGrille, relief.pas, relief.n); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texPlace); gl.uniform1i(u.uPlace, 3); gl.activeTexture(gl.TEXTURE0);
    return u;
  }
  const poserRameaux = (u, c, n) => { gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, c); gl.uniform1i(u.uRameaux, 12); gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D, n); gl.uniform1i(u.uRameauxN, 13); gl.activeTexture(gl.TEXTURE0); };
  const reglerEspece = (u, sp) => { const e = ESPECES[sp]; gl.uniform1f(u.uSapin, e.aiguilles); gl.uniform1f(u.uConique, e.conique); gl.uniform2f(u.uLigne, sp, 1 / ESPECES.length); gl.uniform3fv(u.uCime, e.cime); gl.uniform3fv(u.uEcorce, e.ecorce); gl.uniform1f(u.uBlanche, e.blanche); gl.uniform3fv(u.uTeinteF, e.teinte); gl.uniform4fv(u.uFleur, e.fleur); };
  // Les images de loin : chaque espèce, photographiée sous huit angles dès que les rameaux sont là.
  let images = null;
  function cuire() {
    const C = qualite === 2 ? 256 : 128, W = C * 8, H = C * ESPECES.length, f = gl.createFramebuffer(), t = [0, 1].map(() => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, W, H);   // quatre tailles : plus petites, une espèce déborderait sur l’autre
      return x; }), prof = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, prof); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, f); t.forEach((x, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, x, 0)); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, prof); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, W, H); gl.clearBufferfv(gl.COLOR, 0, [0.03, 0.05, 0.015, 0]); gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.6, 0.9, 1]); gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1, 0); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    for (let sp = 0; sp < ESPECES.length; sp += 1) for (let k = 0; k < 8; k += 1) { const e = sp * 3;
      const a = (k / 8) * 6.2831853, c = Math.cos(a), q = Math.sin(a), L = COTE_IMAGE / 2, vue = new Float32Array([c / L, 0, -q / 20, 0, 0, 1 / L, 0, 0, -q / L, 0, -c / 20, 0, 0, -(L - 0.2) / L, 0, 1]);   // vue de face, depuis l'angle a
      const inst = new Float32Array([0, 0, 0, 1, 0, 0.5, 1, 0]); gl.bindVertexArray(especes[e].vao); gl.bindBuffer(gl.ARRAY_BUFFER, especes[e].inst); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.DYNAMIC_DRAW);
      const u = lumiere(P.arbres, vue); gl.viewport(k * C, sp * C, C, C); reglerEspece(u, sp); gl.uniform1f(u.uTemps, 0); gl.uniform1f(u.uOmbreOk, 0); gl.uniform1f(u.uCuire, 1); gl.uniform3f(u.uCam, q * 60, 2.5, c * 60); gl.uniform3f(u.uSoleil, q, 0, c); gl.uniform3f(u.uDroiteCuisson, c, 0, -q); poserRameaux(u, matieres.rameaux, matieres.rameauxN); gl.drawArraysInstanced(gl.TRIANGLES, 0, especes[e].n, 1);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteRenderbuffer(prof); for (const x of t) { gl.bindTexture(gl.TEXTURE_2D, x); gl.generateMipmap(gl.TEXTURE_2D); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v); }
    images = t; dernierArbres = null;
  }
  // niveaux : ceux qu'on dessine (0 près, 1 moyen, 2 l'image de loin).
  function arbres(vp, niveaux = [0, 1, 2]) {
    if (!matieres?.rameaux || sans.has('arbres')) return;
    const u = lumiere(P.arbres, vp), doux = rendu && !etat.passeOmbre; gl.uniform1f(u.uCuire, 0); if (doux) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    for (const n of niveaux) { if (n === 2 && !images) continue; poserRameaux(u, ...(n === 2 ? images : [matieres.rameaux, matieres.rameauxN])); for (let sp = 0; sp < ESPECES.length; sp += 1) { const e = especes[sp * 3 + n]; if (!e.m) continue; reglerEspece(u, sp); const g = n === 0 && etat.passeOmbre ? ombresArbres[sp] : e; gl.bindVertexArray(g.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, g.n, e.m); } }
    if (doux) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  // Le masque des routes autour de la caméra (GLSL_MASQUE), refait quand on s'en éloigne de 12 m.
  const COTE_MASQUE = 192, N_MASQUE = 1024; let masque = null, cleMasque = '';
  function majMasque() {
    const o = etat.oeil, c = [Math.round(o[0] / 12) * 12, Math.round(o[2] / 12) * 12], k = `${c}|${version}`; if (k === cleMasque || !rubans) return; cleMasque = k;
    if (!masque) { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, N_MASQUE, N_MASQUE); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v); masque = { t, f }; }
    const avant = gl.getParameter(gl.FRAMEBUFFER_BINDING), cadre = gl.getParameter(gl.VIEWPORT); masque.c = c; gl.useProgram(P.masque.p); gl.bindFramebuffer(gl.FRAMEBUFFER, masque.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, masque.t, 0); gl.viewport(0, 0, N_MASQUE, N_MASQUE); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.uniform3f(P.masque.u.uMasqueOu, c[0], c[1], COTE_MASQUE); gl.bindVertexArray(rubans.vao); gl.drawArrays(gl.TRIANGLES, 0, rubans.n); gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, avant); gl.viewport(...cadre);
  }
  const poserMasque = (u) => { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, masque?.t ?? texMat); gl.uniform1i(u.uMasque, 14); gl.uniform3f(u.uMasqueOu, masque?.c[0] ?? 1e7, masque?.c[1] ?? 1e7, COTE_MASQUE); gl.activeTexture(gl.TEXTURE0); };
  // dessiner(vp) : ce qui porte une ombre (les bâtiments, les corps), dessiné depuis le soleil. Deux cartes : large, puis toute proche.
  function passeOmbres(foyer, portee, dessiner, pied = foyer) {
    etat.ombreOk = false;
    if (sans.has('ombres') || qualite === 0 || etat.L.couleur[0] + etat.L.couleur[1] < 0.12) return;
    const n = qualite === 2 ? 2048 : 1024; const neuve = `${n}|${etat.L.soleil.map((v) => v.toFixed(2))}|${images ? 1 : 0}`; if (n !== TAILLE_OMBRE) { texOmbre.forEach((x, k) => reglerOmbre(x, n, fbo[k])); TAILLE_OMBRE = n; }
    const z = etat.L.soleil, hx = Math.hypot(z[0], z[2]) || 1, x = [z[2] / hx, 0, -z[0] / hx], y = [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]]; etat.passeOmbre = true;
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(0.6, 2);
    tourOmbre += 1; const loinFrais = cleOmbre && tourOmbre % (leger ? 12 : 4) !== 0 && Math.abs(portee - cleOmbre[3]) < 1 && Math.hypot(foyer[0] - cleOmbre[0], foyer[1] - cleOmbre[1], foyer[2] - cleOmbre[2]) < portee * 0.04 && neuve === cleOmbre[4]; if (!loinFrais) cleOmbre = [...foyer, portee, neuve];
    [[foyer, portee], [pied, Math.min(portee * 0.5, 24 + portee * 0.02)]].forEach(([f, r], k) => {
      if (k === 0 ? loinFrais : leger && loinFrais && tourOmbre % 3 !== 0) return;   // au téléphone, l'ombre proche se redessine une image sur trois
      const dot = (a) => a[0] * f[0] + a[1] * f[1] + a[2] * f[2], t = (2 * r) / n, cx = Math.round(dot(x) / t) * t, cy = Math.round(dot(y) / t) * t, cz = dot(z), E = 1 / r, F = 1 / (r * 2 + 500);   // calée sur un texel : l'ombre ne tremble pas
      const vp = new Float32Array([x[0] * E, y[0] * E, -z[0] * F, 0, x[1] * E, y[1] * E, -z[1] * F, 0, x[2] * E, y[2] * E, -z[2] * F, 0, -cx * E, -cy * E, cz * F, 1]); etat[k ? 'vpp' : 'vpo'] = vp;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[k]); gl.viewport(0, 0, n, n); gl.clear(gl.DEPTH_BUFFER_BIT); dessiner(vp, k); if (r < 700) arbres(vp, k ? [0] : [0, 1]);
    });
    etat.passeOmbre = false; gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); etat.ombreOk = true;
  }
  // ——— Les ouvrages des citoyens et les ponts : des rubans posés sur le sol ———
  let rubans = null;
  function poserOuvrages(travaux, quartiers) {
    const s = [], bande = (pts, l, m) => { let long = 0; for (let k = 0; k + 1 < pts.length; k += 1) { const [a, b] = [pts[k], pts[k + 1]], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, nx = (-dz / L) * l, nz = (dx / L) * l, v = (p, c, u) => s.push(p[0] + nx * c, p[1], p[2] + nz * c, u, c, m); v(a, -1, long); v(a, 1, long); v(b, 1, long + L); v(a, -1, long); v(b, 1, long + L); v(b, -1, long + L); long += L; } };
    const disque = (x, z, r, m) => { const y = (a, b) => hauteur(a, b), na = 48, nr = Math.max(2, Math.ceil(r / 8)), p = (i, j) => { const a = (i / na) * 6.2832, q = (j / nr) * r, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; return [X, y(X, Z), Z, x, z, m]; }; for (let j = 0; j < nr; j += 1) for (let i = 0; i < na; i += 1) for (const [a, b] of [[0, 0], [1, 1], [0, 1], [0, 0], [1, 0], [1, 1]]) s.push(...p(i + a, j + b)); };
    const pont = (p) => { const L = p.axe === 'z' ? (p.z1 - p.z0) / 10 : (p.x1 - p.x0) / 10, pts = []; for (let k = 0; k <= 16; k += 1) { const u = k / 16 - 0.5, y = 0.15 + (1 - 4 * u * u) * 2.2; pts.push(p.axe === 'z' ? [p.x / 10, y, p.z / 10 + u * L] : [p.x / 10 + u * L, y, p.z / 10]); } bande(pts, 6, 3); };
    for (const p of [...PONTS, ...travaux.filter((t) => t.emprise).map((t) => t.emprise)]) pont(p);
    tampons = quartiers.map((q) => ({ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, dans: (x, z) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1, bati: 255 }));
    const rond = (t, r, o) => tampons.push({ x0: t.x / 10 - r, x1: t.x / 10 + r, z0: t.z / 10 - r, z1: t.z / 10 + r, dans: (x, z) => Math.hypot(x - t.x / 10, z - t.z / 10) <= r, ...o });
    for (const t of travaux) {
      const fini = t.etat === 'fini', x = t.x / 10, z = t.z / 10;
      if (t.x2 != null) {
        const X = t.x2 / 10, Z = t.z2 / 10, L = Math.hypot(X - x, Z - z), n = Math.ceil(L / 6), faits = fini ? n : Math.floor((n * t.journees.faites) / t.journees.demandees), pts = []; for (let k = 0; k <= n; k += 1) { const a = x + ((X - x) * k) / n, b = z + ((Z - z) * k) / n; pts.push([a, hauteur(a, b), b]); }
        if (t.genre === 'route') { bande(pts.slice(0, faits + 1), 4, 0); bande(pts.slice(faits), 4, 4); }
        tampons.push({ x0: Math.min(x, X) - 10, x1: Math.max(x, X) + 10, z0: Math.min(z, Z) - 10, z1: Math.max(z, Z) + 10, foret: 0, bati: 70, dans: (a, b) => { const u = Math.max(0, Math.min(1, ((a - x) * (X - x) + (b - z) * (Z - z)) / (L * L))); return Math.hypot(a - x - (X - x) * u, b - z - (Z - z) * u) < 9; } });
      } else if (t.genre === 'place') { disque(x, z, t.taille, fini ? 1 : 4); rond(t, t.taille, { bati: 255 }); } else if (t.genre === 'parc') { disque(x, z, t.taille, fini ? 2 : 4); rond(t, t.taille, { foret: fini ? 60 : 0, bati: 55 }); } else if (t.genre === 'foret') rond(t, t.taille, { foret: Math.round(250 * (fini ? 1 : t.journees.faites / t.journees.demandees)) });
      else if (t.genre === 'monument') { disque(x, z, 14, fini ? 1 : 4); rond(t, 16, { bati: 255 }); } else if (t.genre === 'pont' && !fini) disque(x, z, 10, 4);
    }
    if (rubans) { gl.deleteVertexArray(rubans.vao); gl.deleteBuffer(rubans.b); }
    rubans = tableau(s, [3, 3], 6); poserMatiere();
  }
  poserRelief();

  return {
    P, etat, lumiere, hauteur, troncs, passeOmbres, poserOuvrages, poserPlace, planterVilles: (l) => { villesParTuile.clear(); for (const a of l.map(([x, y, z, e, nom = 'chene'], k) => [x, y - 0.1, z, e, hasard(k, 5, 81) / 163, hasard(k, 5, 82) / 1023, 0.9 + hasard(k, 5, 83) / 3400, NUMERO_ESPECE[nom]])) { const c = `${Math.floor(a[0] / TUILE)},${Math.floor(a[2] / TUILE)}`; if (!villesParTuile.has(c)) villesParTuile.set(c, []); villesParTuile.get(c).push(a); } tuiles.clear(); dernierArbres = null; version += 1; }, quandRelief: (f) => ecouteurs.push(f), relief: () => relief, matiereEn,
    qualite: () => qualite, reglerQualite: (q) => { qualite = q; dernierArbres = null; },
    avancer(oeil, temps, L, dt = 0.016) { etat.oeil = oeil; etat.temps = temps; etat.L = L; if (rendu) rendu.ciel(L, oeil, temps, dt); if (matieres?.rameaux && !images) cuire(); majArbres(oeil, oeil[1] - hauteur(oeil[0], oeil[2])); },
    ciel(cam, tan, aspect, vp) { const u = lumiere(P.ciel, vp); gl.uniform3fv(u.uR, cam.x); gl.uniform3fv(u.uU, cam.y); gl.uniform3fv(u.uF, cam.z.map((v) => -v)); gl.bindVertexArray(vide); gl.uniform2f(u.uTan, tan * aspect, tan); gl.drawArrays(gl.TRIANGLES, 0, 3); },
    solide(vp, avant = [0, 0, 0]) {
      majMasque(); const la = Math.hypot(avant[0], avant[2]) || 1, devant = (d, h) => { const k = d * Math.min(1, la * 1.3) / la; return [avant[0] * k, avant[2] * k]; };   // ce qu'on ne voit pas derrière soi n'est pas dessiné
      const o = etat.oeil; let u = lumiere(P.sol, vp); gl.bindVertexArray(grilleSol.vao); let creux = [0, 0, -1, -1];
      const depart = Math.max(0, Math.min(3, Math.floor(Math.log2(Math.max(1, (o[1] - hauteur(o[0], o[2])) / 420)))));
      for (let k = depart; k < 6; k += 1) { const pas = 8 << k, c = [Math.round(o[0] / (2 * pas)) * 2 * pas, Math.round(o[2] / (2 * pas)) * 2 * pas]; gl.uniform4f(u.uNiveau, c[0], c[1], pas, N); gl.uniform4f(u.uCreux, ...creux); gl.drawElements(gl.TRIANGLES, grilleSol.n, gl.UNSIGNED_SHORT, 0); creux = [c[0], c[1], N * pas, N * pas]; }
      if (rubans?.n) { lumiere(P.routes, vp); gl.bindVertexArray(rubans.vao); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); gl.drawArrays(gl.TRIANGLES, 0, rubans.n); gl.disable(gl.POLYGON_OFFSET_FILL); }
      arbres(vp); const dessus = o[1] - hauteur(o[0], o[2]);
      if (qualite && dessus < 30 && !sans.has('herbe')) { const c = leger ? 64 : qualite === 2 ? 176 : 100, av = devant(c * 0.125 * 0.34, dessus); u = lumiere(P.herbe, vp); poserMasque(u); gl.uniform2f(u.uCentre, o[0] + av[0], o[2] + av[1]); gl.uniform1f(u.uCote, c); gl.bindVertexArray(vide); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, c * c); }
      if (qualite && dessus < 60 && matieres?.rameaux && !sans.has('touffes')) { const c = leger ? 48 : qualite === 2 ? 138 : 84, av = devant(c * 0.62 * 0.2, dessus); u = lumiere(P.touffes, vp); poserMasque(u); gl.uniform2f(u.uCentre, o[0] + av[0], o[2] + av[1]); poserRameaux(u, matieres.rameaux, matieres.rameauxN); gl.uniform1f(u.uCote, c); gl.bindVertexArray(vide); if (rendu) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.drawArraysInstanced(gl.TRIANGLES, 0, 12, c * c); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); }
    },
    // L'eau se mélange à ce qui est dessous (transparente au bord) : après tout ce qui est solide.
    eau(vp) { const u = lumiere(P.eau, vp); gl.uniform1f(u.uLac, 0); gl.uniform3f(u.uOu, etat.oeil[0], -1.2, etat.oeil[2]); gl.bindVertexArray(mer.vao); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.uniform1f(u.uLac, 1); for (const l of lacs) { gl.uniform3f(u.uOu, 0, l.y, 0); gl.bindVertexArray(l.vao); gl.drawArrays(gl.TRIANGLES, 0, l.n); } },
    pluie(vp) { const k = etat.L.pluie; if (k < 0.05 || qualite === 0) return; const u = lumiere(P.pluie, vp); gl.uniform1f(u.uNeige, etat.oeil[1] > 330 ? 1 : 0); gl.uniform3fv(u.uTeinte, etat.L.horizon.map((v) => v + 0.05)); gl.bindVertexArray(vide); gl.drawArrays(gl.LINES, 0, Math.round((leger ? 2200 : 6000) * k) * 2); },
  };
}
