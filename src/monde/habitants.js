// Les habitants du Monde (D67) : deux corps humains sculptés (Human Base Meshes, Blender Studio, CC0), habillés, coiffés et articulés
// par outils/matieres/habitants.py, dans un seul fichier (src/monde/matieres/habitants.bin). Le même module sert au Monde et à
// l'atelier du corps. Sans le fichier (pas encore chargé), humain.js garde l'ancienne silhouette.
//   · quinze os : les hanches, les genoux, les chevilles, les épaules, les coudes… Chaque sommet suit un ou deux os ;
//   · la démarche, le repos, la parole et la position assise sont calculés dans le nuancier : rien à envoyer ;
//   · la peau, les yeux, les tissus et les cheveux ont chacun leur matière ; les couleurs sont celles que le citoyen a choisies.
import { GLSL_LUMIERE } from './paysage.js';

const ENTETE = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2DShadow; precision mediump sampler2DArray;\n';
// Comment on est assis : 0 debout, 1 dans un siège, 2 sur une selle (on pédale). La hauteur des hanches au-dessus du véhicule (m).
export const ASSISES = Object.freeze({ voiture: [1, 0.53], avion: [1, 1.03], bateau: [1, 0.82], velo: [2, 1.0] });
// Où se tient la main droite (D70), depuis le siège : à droite, en haut, devant. Les volants sont tous à la même place du siège ; chaque guidon a la sienne.
export const PRISES = Object.freeze({ genoux: [0.115, 0.085, 0.36], volant: [0.178, 0.37, 0.56], bateau: [0.178, 0.26, 0.54], avion: [0.12, 0.22, 0.46], velo: [0.265, 0.016, 0.553], 'velo-ville': [0.26, 0.082, 0.395], vtt: [0.315, -0.029, 0.60], moto: [0.32, 0.165, 0.615], scooter: [0.295, 0.24, 0.60] });
const PAUME = 0.085;   // du poignet au creux de la main
// Les angles d'un bras pour que sa main arrive sur la prise : [épaule, coude, écart]. pivots : ceux du fichier (15 × x, y, z) ; penche : le buste.
export function bras(pivots, penche, prise) {
  const P = (k) => [pivots[k * 3], pivots[k * 3 + 1], pivots[k * 3 + 2]], B = P(1), S = P(12), E = P(13), W = P(14), l = Math.hypot(W[1] - E[1], W[2] - E[2]) || 1, H = [W[0], W[1] + ((W[1] - E[1]) / l) * PAUME, W[2] + ((W[2] - E[2]) / l) * PAUME];
  const y = prise[1] + pivots[10] - B[1], z = prise[2] - B[2], c = Math.cos(penche), s = Math.sin(penche), t = [prise[0] - S[0], c * y + s * z + B[1] - S[1], -s * y + c * z + B[2] - S[2]];
  const plie = (e) => { const a = H[1] - E[1], b = H[2] - E[2], k = Math.cos(e), n = Math.sin(e); return [H[0] - S[0], E[1] - S[1] + k * a + n * b, E[2] - S[2] - n * a + k * b]; };
  const loin = Math.hypot(...t); let e0 = 0.05, e1 = 2.4; for (let k = 0; k < 24; k += 1) { const m = (e0 + e1) / 2; if (Math.hypot(...plie(m)) > loin) e0 = m; else e1 = m; }
  const v = plie(e0), d = Math.hypot(...v) / loin, ro = Math.hypot(v[1], v[2]), tz = Math.max(-ro, Math.min(ro, t[2] * d)), ep = Math.asin(tz / ro) - Math.atan2(v[2], -v[1]), y1 = -Math.sqrt(Math.max(0, ro * ro - tz * tz)), bas = t[1] <= 0;
  const epaule = bas ? ep : Math.PI - Math.asin(tz / ro) - Math.atan2(v[2], -v[1]), yy = bas ? y1 : -y1; return [epaule, e0, Math.atan2(t[1], t[0]) - Math.atan2(yy, v[0])];
}
// Trois angles dans un seul nombre de la texture d'état (la case du geste, inutile à qui est assis).
export const coderBras = ([s, e, a]) => { const q = (v, m) => Math.max(0, Math.min(m, Math.round(v * 64))); return q(s + 1, 255) + 256 * q(e, 255) + 65_536 * q(a + 1, 127); };
// Le corps qu'on reçoit tant qu'on ne l'a pas choisi : 0 ou 1. La robe et les cheveux longs vont au second ; sinon, l'identifiant.
export const corpsDe = (h, coiffure, tenue, carrure) => (carrure === 'large' ? 0 : carrure === 'fine' ? 1 : tenue === 1 || coiffure === 2 || coiffure === 3 ? 1 : (h >>> 17) & 1);
// Le sixième texel de l'état : la tenue, + 10 pour une IA, + 20 ou 40 pour l'assise.
export const codeTenue = (tenue, ia, assise = 0) => tenue + (ia ? 10 : 0) + assise * 20;

const SOMMETS = `${ENTETE}layout(location=0) in vec3 aP; layout(location=1) in vec2 aZ; layout(location=2) in vec3 aN; layout(location=3) in float aIndex; layout(location=4) in float aAo; layout(location=5) in vec2 aOs; layout(location=6) in vec4 aM; layout(location=7) in float aBord;
uniform mat4 uVP; uniform highp sampler2D uEtat; uniform float uTemps; uniform vec3 uCam; uniform vec3 uPiv[15]; uniform float uSeul;
out vec3 vN; out vec3 vNl; out vec3 vW; out vec3 vL; out vec3 vT; out vec4 vM; out float vAo; out float vBord; flat out vec3 vC; flat out vec3 vPeau; flat out vec3 vPoil; flat out vec4 vQ; flat out float vZ; flat out vec2 vMode; out float vManche; flat out float vMien; flat out float vGeste;   // vQ : tenue, IA, hasard, fondu
mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
float gH, gPh, gM, gG, gA, gPas, gP, gQ; bool gMien = false; vec3 gBras; float gE = 0., gK = 0., gT = 0., gFl = 0., gSx = 0., gHaut = 0.;   // une expression (saluer, danser…) : laquelle, son poids (elle vient et s'en va en douceur), sa mesure, les genoux, le côté, la hauteur | hanche, phase, marche, geste, assise, pas ; assis : épaule, coude, écart
// Les bras d'une expression : épaule, coude, écart, et la rotation du bras sur lui-même (c'est elle qui amène la main où il faut). Les angles viennent de
// la direction voulue du bras et de l'avant-bras (saluer : le coude à hauteur d'épaule, l'avant-bras levé ; applaudir : les mains devant la poitrine).
void brasExpression(float c, inout vec4 b, inout float ro){
  if (gE < 2.5) { if (c > 0.) { b = vec4(0.42, 1.72 + 0.36 * sin(uTemps * 8.4), 1.12, 1.18); ro = 0.5; } }
  else if (gE < 3.5) { float h = smoothstep(0.15, 0.75, sin(gT * 0.125)), o = sin(gT + (c > 0. ? 0. : 3.14159)), d = cos(gT * 2. - 0.5); b = mix(vec4(0.34 + 0.44 * o, 1.42 + 0.26 * d, 0.36 + 0.06 * o, -0.20), vec4(2.42 + 0.16 * o, 0.80 + 0.30 * d, -0.56, -0.60), h); }
  else if (gE < 4.5) { if (c > 0.) b = mix(vec4(0.22, 1.49, 0.16, -0.10), vec4(0.95, 2.24, 0.60, 0.10), smoothstep(-0.1, 0.8, sin(uTemps * 1.5))); }
  else if (gE < 11.5) { float q = pow(0.5 + 0.5 * cos(uTemps * 14.5), 1.6); b = mix(vec4(0.58, 1.50, 0.20, -0.52), vec4(0.62, 1.50, 0.03, -1.02), q); }
  else if (gE < 12.5) b = c > 0. ? vec4(0.15, 1.61, 0.26, -0.81) : vec4(-0.22, 0.30, 0.16, 0.);
  else if (gE < 13.5) { if (c > 0.) b = vec4(1.56 + 0.03 * sin(uTemps * 2.2), 0.06, 0.06, 0.); }
  else b = vec4(2.72 + 0.10 * sin(gT + c), 0.42 + 0.30 * sin(gT * 2. + c * 0.6), -0.46, -0.50);
}
// Un membre : c = −1 à gauche, 1 à droite. Positif : vers l'avant.
float leve(float c){ return gE < 3.5 ? pow(max(0., -c * sin(gT)), 2.) : 0.; }   // danser : le pied sans appui se lève
float hanche0(float c){ float f = gPas + (c > 0. ? 3.14159 : 0.); if (gP > 6.5 && gP < 7.5 && c > 0.) return mix(0.05, 1.50, sin(3.14159 * gQ)); if (gP > 8.5) return 0.50 * sin(3.14159 * gQ) * (c > 0. ? 1. : 0.6); if (gP > 4.5) return c > 0. ? -0.16 : 0.34; if (gA > 1.5) return 0.95 + 0.42 * sin(uTemps * 5. * gM + gPh + (c > 0. ? 3.14159 : 0.)); if (gA > 0.5) return 1.42; return gM * (0.40 * sin(f) + 0.05) + (1. - gM) * (c > 0. ? 0.015 : 0.045); }
float genou0(float c){ float f = gPas + (c > 0. ? 3.14159 : 0.); if (gP > 6.5 && gP < 7.5 && c > 0.) return 0.12 + 1.35 * max(0., sin(6.28318 * gQ)); if (gP > 8.5) return 1.15 * sin(3.14159 * gQ) * (c > 0. ? 1. : 0.7); if (gP > 4.5) return 0.30 + 0.05 * sin(uTemps * 5.3 + gPh); if (gA > 1.5) return 1.15 + 0.42 * sin(uTemps * 5. * gM + gPh + (c > 0. ? 3.14159 : 0.) + 0.5); if (gA > 0.5) return 1.30; return gM * (0.10 + 0.95 * pow(max(0., cos(f + 0.25)), 1.6)) + (1. - gM) * (c > 0. ? 0.02 : 0.07); }
float hanche(float c){ float h = hanche0(c); return gFl > 0. ? mix(h, gFl + 0.40 * leve(c), gK) : h; }
float genou(float c){ float g = genou0(c); return gFl > 0. ? mix(g, 2. * gFl + 0.78 * leve(c), gK) : g; }
void os(int b, inout vec3 p, inout vec3 n){
  float c = (b >= 6 && b <= 8) || b >= 12 ? 1. : -1.; int k = c > 0. ? 3 : 0; mat3 r;
  if (b >= 3 && b <= 8) {
    int q = b - 3 - k; float h = hanche(c), g = genou(c), f = gPas + (c > 0. ? 3.14159 : 0.);
    if (q == 2) { r = rx((h - g) * (gA > 0.5 ? 0.2 : 0.75) + gM * 0.38 * pow(max(0., -sin(f - 0.5)), 3.)); p = uPiv[5 + k] + r * (p - uPiv[5 + k]); n = r * n; }
    if (q >= 1) { r = rx(g); p = uPiv[4 + k] + r * (p - uPiv[4 + k]); n = r * n; }
    r = rz(-gSx / 0.88) * rx(-h) * rz(gA > 0.5 && gA < 1.5 ? c * 0.10 : 0.); p = uPiv[3 + k] + r * (p - uPiv[3 + k]); n = r * n; return;
  }
  if (b >= 9) {
    int q = b - 9 - k; float f = gPas + (c > 0. ? 3.14159 : 0.), e = 0.14 + gM * (0.24 - 0.16 * sin(f)), s = -gM * 0.36 * sin(f) + 0.02 * sin(uTemps * 0.8 + gPh), ec = 0.02;
    if (gA > 0.5) { s = gBras.x; e = gBras.y; ec = gBras.z; }
    else if (c > 0.) { s = mix(s, 0.62 + 0.16 * sin(uTemps * 2.9 + gPh), gG); e = mix(e, 1.35 + 0.28 * sin(uTemps * 3.7 + gPh), gG); ec += 0.14 * gG; } else { s = mix(s, 0.28 + 0.10 * sin(uTemps * 2.3 + gPh), gG * 0.8); e = mix(e, 1.05 + 0.22 * sin(uTemps * 3.1 + gPh + 2.), gG * 0.8); }
    float ax = 0., ro = 0.; if (gK > 0.) { vec4 x = vec4(s, e, ec, 0.); brasExpression(c, x, ro); s = mix(s, x.x, gK); e = mix(e, x.y, gK); ec = mix(ec, x.z, gK); ax = x.w * gK; ro *= gK; }
    if (gP > 1.5) {
      if (gP > 8.5) { float k = sin(3.14159 * gQ); s = 0.95 * k; e = 0.14 + 0.5 * k; ec = 0.55 * k; }
      else if (gP > 7.5) { s = 0.45; e = 0.9; ec = 0.25 * sin(3.14159 * gQ); }
      else if (gP > 4.5) { float k = gP > 5.5 && gP < 6.5 && c > 0. ? sin(3.14159 * gQ) : 0.; s = mix(1.02, 1.52, k); e = mix(2.05, 0.10, k); ec = mix(-0.10, -0.16, k); if (gMien) { s = mix(1.18, 1.52, k); e = mix(1.28, 0.12, k); ec = mix(-0.14, -0.26, k); } }
    }
    // Le poing : passé les jointures (8 cm du poignet), les doigts s'enroulent vers la paume et se serrent ; le pouce se couche dessus.
    if (q == 2 && gP > 4.5 && gP < 8.5) {
      vec3 m = p - uPiv[11 + k]; float th = min((-m.y - 0.080) / 0.021, 4.2), x = m.x * c;
      if (th > 0.) { float h = 0.021 + x - 0.012; m.z = mix(m.z, 0.002 + (m.z - 0.002) * 0.66, smoothstep(0., 1.6, th)); m.y = -0.080 - h * sin(th); x = -0.009 + h * cos(th); n = rz(-c * th) * n; }
      else { float u = max(0., m.z - 0.040); m.z -= 0.80 * u; x -= 0.55 * u; m.y -= 0.50 * u; }
      m.x = c * x; p = uPiv[11 + k] + m;
    }
    if (q == 2 && gA < 0.5) { r = rx(-0.10 - 0.25 * gG) * ry(-c * ro); p = uPiv[11 + k] + r * (p - uPiv[11 + k]); n = r * n; }
    if (q >= 1) { r = rx(-e) * ry(-c * ro); p = uPiv[10 + k] + r * (p - uPiv[10 + k]); n = r * n; }
    r = rz(c * ec) * rx(-s) * ry(c * ax); p = uPiv[9 + k] + r * (p - uPiv[9 + k]); n = r * n;
  }
  if (b == 2) { r = ry(0.22 * sin(uTemps * 0.37 + gPh * 1.7) * (1. - gM * 0.7) - gM * 0.05 * sin(gPas)) * rx(0.03 * sin(uTemps * 0.5 + gPh) + 0.05 * gG * sin(uTemps * 3.3 + gPh)); if (gK > 0.) { vec3 t = gE < 2.5 ? vec3(0.02, 0., 0.09) : gE < 3.5 ? vec3(0.13 * gFl * 2.5, -0.20 * sin(gT), 0.10 * sin(gT)) : gE < 4.5 ? vec3(-0.12 * smoothstep(-0.1, 0.8, sin(uTemps * 1.5)), 0., 0.) : gE < 11.5 ? vec3(0.03 * sin(uTemps * 3.1), 0., 0.05 * sin(uTemps * 1.7)) : gE < 12.5 ? vec3(0.34, 0., 0.) : gE < 13.5 ? vec3(0., -0.06, 0.) : vec3(-0.22, 0., 0.08 * sin(gT)); r = ry(t.y * gK) * rz(t.z * gK) * rx(t.x * gK) * r; }
    p = uPiv[2] + r * (p - uPiv[2]); n = r * n; }
  if (b == 1 || b == 2 || b >= 9) { float re = sin(uTemps * 1.5 + gPh); r = ry(gP > 5.5 && gP < 6.5 ? 0.55 * sin(3.14159 * gQ) : gA > 0.5 ? 0. : -gM * 0.10 * sin(gPas)) * rx((gP > 8.5 ? 0. : gP > 7.5 ? -0.42 : gP > 6.5 ? -0.30 : gP > 5.5 ? 0.16 : 0.) * sin(3.14159 * gQ)) * rx(gA > 1.5 ? 0.62 : gA > 0.5 ? -0.12 : 0.02 + gM * 0.05 + re * 0.006) * rz((1. - gM) * 0.012 * sin(uTemps * 0.42 + gPh)); if (gK > 0.) { vec3 t = gE < 2.5 ? vec3(0., 0.05, 0.04) : gE < 3.5 ? vec3(0.05 + 0.10 * gFl, 0.24 * sin(gT), -0.10 * sin(gT)) : gE < 4.5 ? vec3(0.) : gE < 11.5 ? vec3(0.05 + 0.015 * cos(uTemps * 14.5), 0., 0.) : gE < 12.5 ? vec3(0.74, 0., 0.) : gE < 13.5 ? vec3(0.03, 0.16, 0.) : vec3(-0.07, 0., 0.05 * sin(gT)); r = ry(t.y * gK) * rx(t.x * gK) * rz(t.z * gK) * r; }
    p = uPiv[1] + r * (p - uPiv[1]); n = r * n; if (b == 1) p += n * 0.0022 * re * smoothstep(uPiv[1].y, uPiv[9].y, aP.y * 2.4); }
}
void main(){
  int i = int(aIndex + 0.5); ivec2 b = ivec2((i % 64) * 6, i / 64); vec4 t0 = texelFetch(uEtat, b, 0), t1 = texelFetch(uEtat, b + ivec2(1, 0), 0), t2 = texelFetch(uEtat, b + ivec2(2, 0), 0), t3 = texelFetch(uEtat, b + ivec2(3, 0), 0), t4 = texelFetch(uEtat, b + ivec2(4, 0), 0), t5 = texelFetch(uEtat, b + ivec2(5, 0), 0);
  int z = int(aZ.x + 0.5), co = int(t4.w + 0.5), te = int(mod(t5.w, 10.) + 0.5); bool ia = mod(floor(t5.w / 10. + 0.01), 2.) > 0.5; gA = floor(t5.w / 20. + 0.01); gM = t2.x; gPh = t2.y; gG = t2.z; if (gA > 0.5) { int q = int(gG + 0.5); gBras = vec3(float(q & 255) / 64. - 1., float((q >> 8) & 255) / 64., float(q >> 16) / 64. - 1.); gG = 0.; } bool couche = gA > 2.5; gP = 0.; if (couche) { gA = 0.; gM = 0.; } gQ = 0.; if (gG > 1.5) { gP = floor(gG + 0.001); gQ = clamp(gG - gP, 0., 1.); gG = 0.; } if ((gP > 1.5 && gP < 4.5) || gP > 10.5) {   // une expression : 2 saluer, 3 danser, 4 boire, 11 applaudir, 12 s'incliner, 13 montrer, 14 fêter
    gE = gP; gK = smoothstep(0., 0.97, gQ); gP = 0.; gQ = 0.; gM *= 1. - gK;
    if (gE > 2.5 && gE < 3.5) { gT = uTemps * 5.65; gFl = 0.15 + 0.17 * (0.5 - 0.5 * cos(gT * 2.)); gSx = 0.075 * sin(gT) * gK; }   // 108 temps par minute, et tout le monde danse en mesure
    else if (gE > 13.5) { gT = uTemps * 7.4 + gPh; float o = sin(gT); gFl = 0.06 + 0.34 * pow(max(0., -o), 1.5); gHaut = 0.17 * max(0., o); }
  } gPas = uTemps * 6.6 + t2.y; float s = t1.w;
  bool cache = (z == 3 && co != 1) || (z == 4 && co != 2) || (z == 5 && co != 3) || (z == 6 && co != 4) || (z == 10 && !ia) || (z == 11 && te != 1) || (z == 16 && te != 1) || (z == 12 && te != 2) || (z == 0 && te == 2) || (z == 2 && te == 1);
  // À la première personne, en me battant : mes avant-bras et mes poings seulement, un peu en avant et plus bas que l'œil.
  gMien = t2.w < 0. && uSeul > 0.5; vMien = gMien ? 1. : 0.; vGeste = gK;
  vL = aP * 2.4; vec3 p = vL, n = aN, p2 = vL, n2 = aN; int o0 = int(aOs.x + 0.5), o1 = int(aOs.y + 0.5); float w = aZ.y / 255.;
  if (!cache) { os(o0, p, n); if (w < 0.995) { os(o1, p2, n2); p = mix(p2, p, w); n = mix(n2, n, w); } }
  if (couche) { p = vec3(p.x, p.z, 0.92 - p.y); n = vec3(n.x, n.z, -n.y); } else if (gK > 0.) { p.x += gSx; p.y += gK * (gHaut - 0.88 * (1. - cos(gFl))); if (gE > 2.5 && gE < 3.5) { mat3 r = ry(0.45 * gK * sin(gT * 0.25)); p = r * p; n = r * n; } }
  // Se battre : on danse un peu sur ses appuis, on avance dans son coup, on recule sous celui de l'autre ; tomber (9), se relever (10).
  if (gP > 8.5) { float u = gP > 9.5 ? 1. - gQ : gQ, th = 1.5708 * (gP > 9.5 ? u * u * (3. - 2. * u) : u * u * (1.6 - 0.6 * u)), ct = cos(th), st = sin(th); p = vec3(p.x, p.y * ct + p.z * st + 0.13 * st, p.z * ct - p.y * st + 0.92 * st); n = vec3(n.x, n.y * ct + n.z * st, n.z * ct - n.y * st); }
  else if (gP > 4.5) { float k = sin(3.14159 * gQ); p.z += gP > 7.5 ? -0.13 * k : gP > 5.5 ? 0.17 * k : 0.02 * sin(uTemps * 2.6 + gPh); p.y -= 0.035 + (gP < 5.5 ? 0.012 * sin(uTemps * 5.3 + gPh) : 0.); }
  if (gMien) { p.z += 0.08; p.y -= 0.03; }
  float y = 0., ba = couche ? 0. : gA > 0.5 ? -uPiv[3].y : -0.88 * (1. - cos(0.40 * sin(gPas))) * gM + gM * 0.012; y = ba;
  float c = cos(t0.w), q = sin(t0.w); vec3 m = vec3(t0.x, y * s + t3.w, t0.z) + s * vec3(c * p.x + q * p.z, p.y, -q * p.x + c * p.z); vN = normalize(vec3(c * n.x + q * n.z, n.y, -q * n.x + c * n.z)); vNl = aN; vW = m;
  vec3 tl = z == 3 ? normalize(vec3(vL.x, 0.15, vL.z) + 1e-4) : vec3(0., -1., 0.); vT = normalize(vec3(c * tl.x + q * tl.z, tl.y, -q * tl.x + c * tl.z));
  vManche = (o0 >= 9 ? w : 0.) + (o1 >= 9 ? 1. - w : 0.); vM = aM; vAo = aAo; vBord = aBord; vZ = float(z); vC = t1.rgb; vPeau = t4.rgb; vPoil = t5.rgb; vMode = vec2(t0.y, abs(t2.w)); vQ = vec4(float(te), ia ? 1. : 0., fract(t2.y * 7.31), t2.w < 0. ? 1. : smoothstep(0.55, 1.1, length(vec3(t0.x, 1.5 * s + t3.w, t0.z) - uCam)));
  gl_Position = cache ? vec4(2., 2., 2., 1.) : uVP * vec4(m, 1.);
}`;
const FRAGMENTS = `${ENTETE}#define DEDANS\n${GLSL_LUMIERE}
in vec3 vN; in vec3 vNl; in vec3 vW; in vec3 vL; in vec3 vT; in vec4 vM; in float vAo; in float vBord; flat in vec3 vC; flat in vec3 vPeau; flat in vec3 vPoil; flat in vec4 vQ; flat in float vZ; flat in vec2 vMode; in float vManche; flat in float vMien; flat in float vGeste; uniform float uSolide, uTaille; uniform highp vec3 uPiv[15]; out vec4 o;
// Les plis d'un vêtement : en travers au coude et au genou, en biais à la taille et sous le bras, et l'étoffe qui tombe. Une hauteur, en mètres.
float plis(vec3 p, int z){ float x = abs(p.x), m = 0.0, g = bruit(p.xy * vec2(9., 5.) + p.z * 6.);
  float an = atan(p.z - 0.01, p.x) * 1.3;
  if (z == 2) { float ge = exp(-pow((p.y - uPiv[4].y) / 0.085, 2.)), ch = smoothstep(0.24, 0.08, p.y), en = exp(-pow((p.y - uPiv[3].y + 0.05) / 0.07, 2.)); m += ge * 0.006 * bruit(vec2(an * 2. + p.z * 9., p.y * 62. + g * 3.)) + ch * 0.010 * bruit(vec2(p.z * 10. + x * 6., p.y * 48. + g * 4.)) + en * 0.005 * bruit(vec2((p.y * 2.2 + x * 3.2) * 18., x * 7. + g * 2.)); }
  else {
    float co = exp(-pow((p.y - uPiv[13].y) / 0.075, 2.)), po = smoothstep(0.12, 0.02, p.y - uPiv[14].y), ma = smoothstep(0.35, 0.95, vManche); m += ma * (co * 0.008 + po * 0.006 + 0.0018) * bruit(vec2(p.z * 11. + p.x * 5., p.y * 54. + g * 5.));
    float ta = exp(-pow((p.y / uTaille - 0.625) / 0.055, 2.)) * (z == 11 ? 0. : 1.), ai = exp(-pow((x - uPiv[12].x) / 0.07, 2.)) * smoothstep(0.60, 0.74, p.y / uTaille); m += (1. - ma) * (ta * 0.008 * bruit(vec2(p.x * 8. + p.z * 8., p.y * 46. + g * 5. + x * 10.)) + ai * 0.007 * bruit(vec2((p.y + x * 0.9) * 30., p.z * 9. + g * 2.))) + 0.0035 * g;
  }
  return m; }
// La normale d'une hauteur, par les dérivées de l'écran (Mikkelsen).
vec3 relief(vec3 n, float h, float f){ vec3 dx = dFdx(vW), dy = dFdy(vW), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - f * g); }
float b3(vec3 p){ vec3 k = abs(vNl) + 0.001; k /= k.x + k.y + k.z; return bruit(p.zy) * k.x + bruit(p.xz) * k.y + bruit(p.xy) * k.z; }
void main(){
  int z = int(vZ + 0.5), te = int(vQ.x + 0.5); vec3 V = normalize(uCam - vW), n = normalize(vN); float d = length(uCam - vW), pres = 1. - smoothstep(4., 14., d), al = 1.; if (dot(n, V) < 0.) n = -n;
  if (vMien > 0.5 && (vManche < 0.98 || vL.y > uPiv[13].y + 0.12)) discard;
  if (uSolide > 0.5 && vQ.w < 0.999 && h21(floor(gl_FragCoord.xy)) > vQ.w) discard;
  vec3 poil = pow(vPoil, vec3(2.2)), c = pow(vC, vec3(2.2)), a, f0 = vec3(0.04); float occ = mix(0.35, 1., vAo), rug = 0.85, k = vL.y / uTaille;
  if (z >= 3 && z <= 6) {   // les cheveux : des mèches, un reflet qui les suit, un bord qui s'effile
    float an = z == 4 && vM.w > 0.001 ? atan(vL.x, vL.z) : atan(vL.x, vL.z + 0.02), le = z == 4 ? vL.y * 9. : length(vL - vec3(0., uTaille * 0.95, 0.)) * 16., m1 = bruit(vec2(an * 46., le * 0.8)), m2 = bruit(vec2(an * 150., le * 1.6)); if (z == 6) { m1 = b3(vL * 90.); m2 = b3(vL * 260.); }
    al = min(smoothstep(0., 0.55, vM.x + (m2 - 0.5) * 0.75 * (1. - vM.x)), vM.w > 0.72 ? 1. - smoothstep(0.86, 0.99, vM.w + (m1 - 0.5) * 0.28) : 1.); if (z == 3 || z == 5 || z == 6) al = vM.x >= 0.999 ? (vM.w > 0.72 ? 1. - smoothstep(0.80, 0.97, vM.w + (m1 - 0.5) * 0.2) : 1.) : al; if (al < 0.5 && uOmbreOk < -0.5) discard;
    if (uOmbreOk < -0.5) { o = vec4(0.); return; } 
#ifdef A2C
    if (al < 0.03) discard;
#else
    if (al < 0.5) discard; al = 1.;
#endif
    vec3 T = normalize(vT + (m1 - 0.5) * 0.5 * n + 1e-4); T = normalize(T - n * dot(T, n)); if (z == 6) T = normalize(cross(n, vec3(m1 - 0.5, m2 - 0.5, 0.6))); n = normalize(n + cross(T, n) * (m1 - 0.5) * 1.1 * mix(0.4, 1., pres)); a = poil * mix(0.45, 1.35, m1 * 0.6 + m2 * 0.4); occ *= mix(0.55, 1., m1);
    float om = ombre(vW, n), nl = max(dot(n, uSoleil) * 0.7 + 0.3, 0.); vec3 H = normalize(V + uSoleil); float th = dot(T, H), s1 = pow(sqrt(max(0., 1. - th * th)), 90.), s2 = pow(sqrt(max(0., 1. - pow(th + 0.12, 2.))), 22.); vec3 r = a * (uSoleilC * nl * om + ambiance(n) * occ) + uSoleilC * om * max(dot(n, uSoleil) + 0.25, 0.) * (s1 * 0.10 + s2 * 0.22 * (poil + 0.04)) + cielFlou(reflect(-V, n), 0.55) * 0.02 * occ;
    o = vec4(ton(voile(r, vW)), al) * vec4(vec3(1.), 1.); return;
  }
  if (z == 16 && k > 0.345) discard;   // la cuisse, sous la jupe : elle ne la traverse pas
  if (z == 0 && te == 1 && k < 0.612 && vManche < 0.5) discard;   // le bas du corsage, sous la jupe
  if (z == 2 && k > (te == 2 ? 0.43 : 0.508 + 0.022 * vGeste)) discard;   // le haut du pantalon, sous le pull, la veste ou le manteau, ne se voit pas (et ne les traverse pas)
  if (uOmbreOk < -0.5) { o = vec4(0.); return; }
  if (z == 10) { o = vec4(ton(voile(c * 2.2 + 0.35, vW)), 1.); return; }
  if (abs(vMode.x - 1.) > 0.5) {   // un hologramme ou du verre : on voit au travers
    float fr = pow(1. - max(dot(n, V), 0.), 2.5); vec3 q = vMode.x < 0.5 ? c * (0.35 + fr * 1.8) * vMode.y * (0.9 + 0.1 * sin(vW.y * 90. - uTemps * 2.)) + eclairer(c * 0.5, n, vW, 0.4, 0.06) * 0.5 : cielFlou(reflect(-V, n), 0.05) * (0.06 + 0.94 * fr) + c * 0.08; float t = vMode.x < 0.5 ? clamp(0.55 + fr * 0.45, 0., 1.) : clamp(0.16 + fr * 0.8, 0., 1.); o = vec4(ton(voile(q, vW)) * t, t) * vQ.w; return;
  }
  if (z == 1 || z == 16) {   // la peau : chaude là où la lumière passe au travers, des pores de près, les lèvres, les sourcils
    a = pow(vPeau, vec3(2.2)); a *= mix(1., 0.47, smoothstep(0.10, 0.6, dot(a, vec3(0.33)))); float lum = dot(a, vec3(0.33)), p1 = b3(vL * 620.), p2 = b3(vL * 95.); a *= 0.90 + 0.14 * p2 + 0.06 * p1 * pres; a = mix(vec3(lum), a, mix(0.70, 0.86, smoothstep(0.05, 0.28, lum))); a *= mix(vec3(1.), vec3(1.08, 0.84, 0.81), vM.z * 0.5); a = mix(a, a * vec3(0.94, 0.56, 0.56) + vec3(0.012, 0., 0.), vM.x * 0.85);
    float poils = smoothstep(0.35, 0.65, bruit(vec2(vL.x * 900., vL.y * 260. + abs(vL.x) * 500.))); a = mix(a, a * vec3(0.66, 0.66, 0.68), vM.w * (0.28 + 0.4 * p1) * 0.75); a = mix(a, poil * 0.55 + 0.004, clamp(vM.y * mix(1., 0.55 + 0.75 * poils, pres), 0., 0.96));
    n = normalize(n + (vec3(p1, b3(vL.zxy * 620.), b3(vL.yzx * 620.)) - 0.5) * 0.10 * pres); rug = mix(0.46, 0.30, vM.x) + 0.10 * p2; f0 = vec3(0.028); float om = ombre(vW, n), nl = dot(n, uSoleil), sss = clamp((nl + 0.40) / 1.40, 0., 1.) - max(nl, 0.);
    vec3 r = eclairerC(a, n, vW, rug, f0, occ) + a * vec3(0.92, 0.46, 0.34) * uSoleilC * sss * mix(0.25, 1., om) * mix(0.25, 0.7, smoothstep(0.05, 0.35, lum)); o = vec4(ton(voile(r, vW)), 1.); return;
  }
  if (z == 8) {   // l'œil : le blanc, l'iris et ses fibres, la pupille, et l'humidité qui brille
    vec2 u = (vM.xy - 0.5) * 2.2; float r = length(u), an = atan(u.y, u.x), fib = bruit(vec2(an * 14., r * 5.)), h = vQ.z; vec3 iris = h < 0.45 ? vec3(0.10, 0.045, 0.016) : h < 0.62 ? vec3(0.17, 0.10, 0.03) : h < 0.78 ? vec3(0.09, 0.13, 0.06) : h < 0.92 ? vec3(0.08, 0.16, 0.26) : vec3(0.18, 0.21, 0.23);
    a = mix(vec3(0.44, 0.415, 0.39), vec3(0.36, 0.23, 0.21), smoothstep(0.6, 1., r) * 0.7); if (vM.z > 0.5) { iris *= mix(0.55, 1.6, fib) * mix(1.35, 0.6, smoothstep(0.22, 0.46, r)); a = mix(a, iris, 1. - smoothstep(0.455, 0.485, r)); a = mix(a, vec3(0.02), (1. - smoothstep(0.02, 0.05, abs(r - 0.47))) * 0.65); a = mix(a, vec3(0.002), 1. - smoothstep(0.185, 0.21, r)); }
    float paup = smoothstep(0.55, 0.05, u.y); a *= mix(0.45, 1., paup); o = vec4(ton(voile(eclairerC(a, n, vW, 0.09, vec3(0.03), occ * mix(0.25, 0.8, paup)), vW)), 1.); return;
  }
  if (z == 7) { bool sem = vL.y < 0.021; bool basket = te == 0; a = basket ? mix(vec3(0.50, 0.49, 0.47), c * 0.6 + 0.02, step(0.55, vQ.z)) : vec3(0.022, 0.018, 0.016); if (sem) a = basket ? vec3(0.55) : vec3(0.012); float couture = basket ? smoothstep(0.004, 0.002, abs(fract(vL.y * 24.) - 0.5) * 0.04) : 0.; rug = basket ? 0.72 : 0.34; n = normalize(n + (b3(vL * 300.) - 0.5) * 0.12); occ *= mix(0.45, 1., smoothstep(0., 0.05, vL.y)); o = vec4(ton(voile(eclairerC(a, n, vW, rug, f0, occ), vW)), 1.); return; }
  // Les tissus : la maille ou la toile de près, les coutures, et le duvet qui prend la lumière de côté.
  // Une teinture, pas une lampe : la couleur choisie, un peu rabattue, comme de la laine ou du coton. Un pull sur trois est chiné.
  float lc = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(lc), c, 0.74) * mix(0.92, 0.70, smoothstep(0.15, 0.7, max(c.r, max(c.g, c.b)))); if (te == 0 && z == 0 && vQ.z > 0.66) c = mix(c, vec3(lc * 0.6 + 0.10), 0.55 * smoothstep(0.35, 0.65, b3(vL * 330.)));
  float av = step(0.15, vNl.z), gros = b3(vL * 26.), duvet = b3(vL * 210.); vec2 fil = vec2(abs(vNl.x) > 0.7 ? vL.z : vL.x, vL.y) * (z == 12 ? 1500. : te == 0 && z == 0 ? 1650. : 3400.); float net = 1. - smoothstep(0.35, 1.5, max(fwidth(fil.x), fwidth(fil.y))), toile = mix(0.5, 0.5 + 0.5 * sin(fil.x + (z == 0 && te == 0 ? 1.4 * sin(fil.y * 0.5) : 0.)) * sin(fil.y), net); toile = mix(toile, duvet, 0.35); vec3 bo = vec3(cos(fil.x) * sin(fil.y), sin(fil.x) * cos(fil.y), 0.) * 0.20 * net;
  if (z == 12) { a = c * 0.55; toile = mix(toile, b3(vL * 420.), 0.5); a *= 0.78 + 0.40 * toile; rug = 1.; float ou = abs(vL.x - 0.035); if (av > 0.5 && k < 0.80) { a *= 1. - 0.65 * (1. - smoothstep(0.0015, 0.005, ou)); for (int i = 0; i < 4; i++) for (float s = -1.; s < 2.; s += 2.) { float r = length(vec2(vL.x - s * 0.062, k * uTaille - uTaille * (0.74 - float(i) * 0.062))); a = mix(a, vec3(0.012, 0.010, 0.009), 1. - smoothstep(0.0105, 0.0125, r)); } } if (vBord < 0.5) a *= 0.8; }
  else if (z == 2) { if (te == 3) { a = vec3(0.020, 0.022, 0.028); rug = 0.8; a *= 0.9 + 0.2 * toile; } else { a = mix(vec3(0.030, 0.042, 0.072), c * 0.28 + 0.006, 0.35); float us = smoothstep(0.35, 0.75, gros) * smoothstep(0.62, 0.30, k); a = mix(a, a * 2.1 + 0.012, us * 0.5); a *= 0.78 + 0.44 * toile; float co = abs(abs(vL.x) - 0.5 * 0.0 - 0.005); if (k < 0.075) a *= 0.8; rug = 0.92; } }
  else if (z == 11) { a = c; a *= 0.92 + 0.12 * toile; rug = 0.62; if (k > 0.605) a *= 0.35; }
  else {
    a = c; rug = 0.9;
    if (te == 3) {   // le costume : la chemise et la cravate dans l'échancrure, le revers, deux boutons
      a = vec3(0.020, 0.022, 0.028) * (0.9 + 0.2 * toile); rug = 0.78; float y = k - 0.66, vv = max(y, 0.) * 0.42, x = abs(vL.x) / uTaille;
      if (av > 0.5) { if (y > 0. && x < vv) { a = vec3(0.62, 0.63, 0.65); rug = 0.7; float cr = 0.0105 + 0.010 * smoothstep(0.16, 0., y); if (k > 0.812) cr = 0.012; if (x < cr) { a = c * 0.7 * (0.8 + 0.4 * step(0.5, fract((vL.x + vL.y) * 60.))); rug = 0.45; } a *= mix(0.45, 1., smoothstep(0., 0.012, vv - x)); } else { float rv = abs(x - vv - 0.026 * smoothstep(0., 0.05, y) * smoothstep(0.17, 0.10, y)); if (y > 0.) a *= 1. - 0.45 * (1. - smoothstep(0.0006, 0.0016, rv)); if (y <= 0.) { a *= 1. - 0.6 * (1. - smoothstep(0.0006, 0.002, abs(vL.x / uTaille - 0.004))); for (int i = 0; i < 2; i++) { float r = length(vec2(vL.x / uTaille - 0.010, k - 0.648 + float(i) * 0.05)); a = mix(a, vec3(0.006), 1. - smoothstep(0.0055, 0.0065, r)); } } } }
    } else if (te == 1) { a *= 0.92 + 0.12 * toile; rug = 0.62; if (k < 0.625 && abs(vL.x) < 0.105 * uTaille) a *= 0.35; }
    else { float cote = sin(vL.x * 900. + vL.z * 900.); a *= 0.80 + 0.38 * toile; bo *= 1.6; if (vBord < 0.95 && k > 0.8) { a *= 0.86 + 0.10 * cote; } if (k < 0.545) a *= 0.84 + 0.12 * cote * pres; }
  }
  // Le col de la chemise, tout autour du cou.
  if (z == 0 && te == 3 && k > 0.79 && vBord < 0.62) { a = vec3(0.60, 0.61, 0.63) * (0.92 + 0.10 * toile) * mix(0.55, 1., smoothstep(0.62, 0.50, vBord)); rug = 0.75; }
  float de = 1. - smoothstep(9., 26., d); if (de > 0.) { float h = plis(vL, z); n = relief(n, h, de * (te == 3 || z == 12 ? 0.8 : 1.)); occ *= mix(1., 0.72 + 0.28 * smoothstep(0.001, 0.006, h), de); }
  n = normalize(n + (vec3(duvet, b3(vL.zxy * 210.), b3(vL.yzx * 210.)) - 0.5) * 0.16 * pres + bo * 0.5); float nv = max(dot(n, V), 0.); vec3 r = eclairerC(a, n, vW, rug, vec3(0.03), occ) + (a * 0.5 + 0.02) * pow(max(1. - nv, 1e-5), 4.) * ambiance(n) * 0.8 * (z == 11 ? 0.4 : 1.);
  o = vec4(ton(voile(r, vW)), 1.);
}`;

// Lit le fichier des habitants : { corps: [{ taille, pivots, oeil, pres, loin }], octets }. Pur : un test s'en sert dans Node.
export function lireHabitants(tampon) {
  const v = new DataView(tampon), t = new TextDecoder(); if (t.decode(new Uint8Array(tampon, 0, 10)) !== 'PAYSCORPS1') throw new Error('Ce fichier n’est pas celui des habitants.');
  const n = v.getUint32(10, true), e = JSON.parse(t.decode(new Uint8Array(tampon, 14, n))); return { ...e, octets: new Uint8Array(tampon, 14 + n) };
}
export function creerHabitants(gl, programme, { numeros, url = '/pays/matieres/habitants.bin', pret = () => {} } = {}) {
  const Q = programme([SOMMETS, FRAGMENTS]), etat = { pret: false, corps: [], programme: Q };
  fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`réponse ${r.status}`); const h = lireHabitants(await r.arrayBuffer());
    etat.corps = h.corps.map((c) => ({ taille: c.taille, pivots: new Float32Array(c.pivots.flat()), niveaux: [c.pres, c.loin].map((m) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, h.octets.subarray(m.sommets[0], m.sommets[0] + m.sommets[1] * h.pas), gl.STATIC_DRAW);
      for (const [loc, k, type, norme, o] of [[0, 3, gl.SHORT, true, 0], [1, 2, gl.UNSIGNED_BYTE, false, 6], [2, 3, gl.BYTE, true, 8], [4, 1, gl.UNSIGNED_BYTE, true, 11], [5, 2, gl.UNSIGNED_BYTE, false, 12], [6, 4, gl.UNSIGNED_BYTE, true, 14], [7, 1, gl.UNSIGNED_BYTE, true, 18]]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, type, norme, h.pas, o); }
      gl.bindBuffer(gl.ARRAY_BUFFER, numeros); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 4, 0); gl.vertexAttribDivisor(3, 1);
      const i = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, h.octets.subarray(m.indices[0], m.indices[0] + m.indices[1] * m.indices[2]), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: m.indices[1], type: m.indices[2] === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT };
    }) })); etat.pret = true; pret();
  }).catch((e) => console.warn(`Habitants non chargés : ${e.message}. Les silhouettes d’avant.`));
  // Dessine un groupe : le corps (0 ou 1), le niveau (0 près, 1 loin), combien, et où commencent ses numéros. Le programme et la
  // lumière sont déjà posés.
  etat.seul = false;   // à la première personne : mon corps sans ma tête
  etat.dessiner = (corps, niveau, combien, decalage) => { const c = etat.corps[corps], m = c.niveaux[niveau]; gl.uniform1f(Q.u.uSeul, etat.seul ? 1 : 0); gl.uniform3fv(Q.u['uPiv[0]'], c.pivots); gl.uniform1f(Q.u.uTaille, c.taille); gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, numeros); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 4, decalage * 4); gl.drawElementsInstanced(gl.TRIANGLES, m.n, m.type, 0, combien); };
  return etat;
}
