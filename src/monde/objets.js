// Les objets du Monde (D69) : les véhicules et le mobilier, sculptés par outils/matieres/objets.py et rangés dans un seul fichier.
//   · un seul programme : la matière est dans chaque sommet (peinture, gomme, chrome, verre, bois…), les détails fins dans le nuancier ;
//   · les véhicules se dessinent pièce par pièce (une caisse, des roues qui tournent et braquent, une hélice) ;
//   · le mobilier se dessine par paquets, près de soi seulement ; loin, une version légère.
import { GLSL_LUMIERE } from '/pays/paysage.js';

const ENTETE = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2DShadow; precision highp sampler2DArray;\n';
const NUANCIER = [`${ENTETE}layout(location=0) in vec3 aPos; layout(location=1) in uvec2 aMat; layout(location=2) in vec3 aNor; layout(location=3) in float aAo; layout(location=4) in vec4 aOu; layout(location=5) in vec4 aTeinte;
uniform mat4 uVP, uModele; uniform float uEch; out vec3 vW; out vec3 vN; out vec3 vL; out vec3 vNl; out float vAo; flat out int vM; flat out vec3 vT;
void main(){ vec3 p = aPos * uEch, n = aNor; if (dot(n, n) < 0.05) n = vec3(0., 1., 0.); vL = p; vNl = n; float c = cos(aOu.w), s = sin(aOu.w), e = aTeinte.w; p *= e; p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) + aOu.xyz; n = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
  vec4 w = uModele * vec4(p, 1.); vW = w.xyz; vN = mat3(uModele) * n; vAo = aAo; vM = int(aMat.x); vT = aTeinte.rgb; gl_Position = uVP * w; }`,
`${ENTETE}#define DEDANS\n${GLSL_LUMIERE}in vec3 vW; in vec3 vN; in vec3 vL; in vec3 vNl; in float vAo; flat in int vM; flat in vec3 vT; uniform int uObjet; uniform vec4 uJoints[3]; uniform float uVerre, uFeux, uVoile2; uniform sampler2D uEcran; out vec4 o;
float fil(float x, float e){ float w = fwidth(x) + 1e-5; return 1. - smoothstep(e, e + w, abs(x)); }
void main(){
  if (uOmbreOk < -0.5) { o = vec4(0.); return; }
  vec3 V = normalize(uCam - vW), n = dot(vN, vN) < 1e-6 ? V : normalize(vN); bool envers = !gl_FrontFacing; if (envers) n = -n; float ao = vAo, rug = 0.6; vec3 a = vec3(0.5), f0 = vec3(0.04), lu = vec3(0.); float vernis = 0.;
  if (uVerre > 0.5) {   // les vitres, après tout le reste : ce qui se reflète, et un voile de teinte
    vec3 R = reflect(-V, n); float nv = abs(dot(n, V)), fr = 0.06 + 0.94 * pow(max(1. - nv, 1e-5), 5.); vec3 c = (R.y > 0. ? cielFlou(R, 0.02) : cielLoin(vec3(R.x, 0.02, R.z)) * 0.4) * fr + uSoleilC * ombre(vW, n) * pow(max(dot(n, normalize(V + uSoleil)), 0.), 900.) * 14. * fr; float al = mix(uVoile2, 1., fr);
    o = vec4(ton(voile(c / max(al, 1e-3), vW)) * al, al); return;
  }
  if (vM == 0 || vM == 21) {   // la peinture : des paillettes sous un vernis, et les joints des portes
    a = vM == 0 ? pow(vT, vec3(2.2)) : vec3(0.02, 0.06, 0.13); if (vM == 0) { float lp = dot(a, vec3(0.2126, 0.7152, 0.0722)); a = mix(vec3(lp), a, 0.80) * mix(0.80, 0.42, smoothstep(0.05, 0.6, lp)); f0 = mix(vec3(0.05), a * 0.9 + 0.03, 0.55); }   // une laque métallisée, plus profonde que la couleur choisie
    rug = 0.36; vernis = 1.;
    if (uObjet == 1 && !envers) {
      float x = abs(vL.x), y = vL.y, z = vL.z, cote = step(0.55, abs(vNl.x)), j = 0.; const float E = 0.0022;
      float bas = step(0.30, y) * step(y, 0.985), arc = length(vec2(y - 0.335, z + 1.28)) - 0.455;
      j = max(j, fil(z - 0.70 + max(0., 0.52 - y) * 0.35, E) * bas * cote); j = max(j, fil(z + 0.435, E) * bas * cote); j = max(j, (y > 0.62 ? fil(z + 1.16 + (y - 0.62) * 0.55, E) : fil(arc, E) * step(-1.28, z)) * bas * cote);
      j = max(j, fil(y - 0.30, E) * step(-1.0, z) * step(z, 0.75) * cote);
      float capot = 0.735 - max(0., z - 1.25) * 0.10; j = max(j, fil(x - capot, E) * step(0.84, z) * step(z, 1.93) * step(0.6, y) * (1. - cote)); j = max(j, fil(z - 1.93 + x * x * 0.16, E) * step(x, capot) * step(0.5, vNl.y)); j = max(j, fil(y - 0.70, E) * step(1.95, z) * 0.);
      j = max(j, fil(x - 0.665, E) * step(z, -1.80) * step(0.50, y) * step(y, 0.985)); j = max(j, fil(y - 0.50, E) * step(z, -1.95) * step(x, 0.665)); j = max(j, fil(length(vec2(z + 1.50, y - 0.86)) - 0.085, E) * cote * step(0., vL.x));
      a *= 1. - 0.93 * j; vernis *= 1. - j; ao *= 1. - 0.6 * j;
    }
    if (uObjet == 6 && !envers) {   // les autres voitures : leurs joints viennent de leur fiche (portes ; bas, haut, capot ; coffre)
      float x = abs(vL.x), y = vL.y, z = vL.z, cote = step(0.5, abs(vNl.x)), j = 0.; const float E = 0.0022; float bande = step(uJoints[1].x, y) * step(y, uJoints[1].y) * cote;
      for (int k = 0; k < 4; k++) { float p = uJoints[0][k]; if (p > 900.) break; j = max(j, fil(z - p + (k == 0 ? max(0., uJoints[1].x + 0.22 - y) * 0.35 : 0.), E) * bande); }
      float za = uJoints[0].x, zb = uJoints[0].z < 900. ? uJoints[0].z : uJoints[0].y; j = max(j, fil(y - uJoints[1].x, E) * step(zb, z) * step(z, za) * cote);
      j = max(j, fil(x - uJoints[1].z, E) * step(uJoints[1].w, z) * step(z, uJoints[2].x) * (1. - cote) * step(0.3, vNl.y)); j = max(j, fil(z - uJoints[2].x + x * x * 0.14, E) * step(x, uJoints[1].z) * step(0.45, vNl.y));
      if (uJoints[2].y < 900.) { j = max(j, fil(x - uJoints[2].y, E) * step(z, uJoints[2].w) * step(uJoints[2].z, y) * step(y, uJoints[1].y)); j = max(j, fil(y - uJoints[2].z, E) * step(z, uJoints[2].w - 0.15) * step(x, uJoints[2].y)); j = max(j, fil(length(vec2(z - uJoints[2].w - 0.35, y - uJoints[1].y + 0.13)) - 0.08, E) * cote * step(0., vL.x)); }
      a *= 1. - 0.93 * j; vernis *= 1. - j; ao *= 1. - 0.6 * j;
    }
    if (uObjet == 2) { float ru = fil(fract(vL.x / 0.42) - 0.5, 0.004) * step(0.6, abs(vL.x)) + fil(fract(vL.z / 0.55) - 0.5, 0.004) * step(abs(vL.x), 0.6); a *= 1. - 0.5 * min(ru, 1.); }
  } else if (vM == 1) { a = vec3(0.018) * (0.8 + 0.5 * bruit(vL.zy * 60.)); rug = 0.86; f0 = vec3(0.03); }
  else if (vM == 2) { a = vec3(0.02); rug = 0.12; f0 = vec3(0.78, 0.79, 0.80); }
  else if (vM == 4) { a = vec3(0.5); rug = 0.1; vernis = 1.; lu = vec3(1., 0.95, 0.86) * (0.35 + uFeux * 9.); }
  else if (vM == 5) { a = vec3(0.30, 0.006, 0.004); rug = 0.2; vernis = 1.; lu = vec3(1., 0.02, 0.01) * (0.10 + uFeux * 2.4); }
  else if (vM == 6) { vec2 q = abs(vNl.y) > 0.5 ? vL.xz : vL.xy; float g = bruit(q * 210.) * 0.5 + bruit(q * 90.) * 0.5; a = vec3(0.085, 0.043, 0.022) * (0.75 + 0.45 * g); rug = 0.52 + 0.12 * g; }
  else if (vM == 7) { a = vec3(0.028); rug = 0.62; }
  else if (vM == 8) { vec3 q = vL * 1.1; vec3 b = matC3(q.zxy, vNl.zxy, M_BOIS, 0.9); a = b * vec3(0.86, 0.68, 0.48); rug = 0.45; vernis = 0.15; }
  else if (vM == 9) { a = vec3(0.74, 0.74, 0.72); rug = 0.34; vernis = 0.7; if (uObjet == 2) { float ru = fil(fract(abs(vL.x) / 0.44) - 0.5, 0.003) * step(0.75, abs(vL.x)) * step(0.4, abs(vNl.y)) + fil(fract(vL.z / 0.62) - 0.5, 0.0025) * step(abs(vL.x), 0.75); a *= 1. - 0.45 * min(ru, 1.); } }
  else if (vM == 10) { a = vec3(0.012); rug = 0.9; }
  else if (vM == 11) { a = vec3(0.06); rug = 0.30; f0 = vec3(0.48, 0.49, 0.51); }
  else if (vM == 12 && uObjet == 7) { a = vec3(0.004); rug = 0.10; lu = vT.r > 0.02 ? pow(texture(uEcran, vec2(vL.x / 1.41 + 0.5, 0.5 - (vL.y - 1.05) / 0.80)).rgb, vec3(2.2)) * 1.1 : vec3(0.); }   // la télévision : ce que dessine monde.js, ou rien si elle est éteinte
  else if (vM == 12) { a = vec3(0.01); rug = 0.12; vec2 q = fract(vL.xy * vec2(7., 9.)); float l = step(0.25, q.y) * step(q.y, 0.5) * step(q.x, 0.3 + 0.6 * h21(floor(vL.xy * vec2(7., 9.)))); lu = mix(vec3(0.02, 0.05, 0.09), vec3(0.25, 0.45, 0.6), l) * 0.55; }
  else if (vM == 13) { a = vec3(0.5, 0.16, 0.01); rug = 0.2; vernis = 1.; }
  else if (vM == 14) { vec2 q = (abs(vNl.y) > 0.5 ? vL.xz : abs(vNl.x) > 0.5 ? vL.zy : vL.xy) * 2100.; float net = 1. - smoothstep(0.4, 1.6, max(fwidth(q.x), fwidth(q.y))), t = 0.5 + 0.5 * sin(q.x + 1.2 * sin(q.y * 0.5)) * sin(q.y); a = pow(vT, vec3(2.2)) * mix(0.92, 0.66 + 0.52 * t, net) * (0.84 + 0.20 * bruit(q * 0.004) + 0.12 * bruit(q * 0.05)); n = normalize(n + (vec3(bruit(q * 0.05), bruit(q * 0.05 + 7.), bruit(q * 0.05 + 13.)) - 0.5) * 0.10); rug = 0.95; f0 = vec3(0.03); float rasant = pow(max(1. - max(dot(n, V), 0.), 1e-5), 3.); a += (a * 0.6 + 0.015) * rasant; }   // une toile de 3 mm, son duvet de côté
  else if (vM == 15) { a = vec3(0.032, 0.036, 0.037) * (0.85 + 0.3 * bruit(vL.xy * 40.)); rug = 0.46; f0 = vec3(0.06); }
  else if (vM == 16) { a = vec3(0.8); rug = 0.4; lu = vec3(1., 0.72, 0.42) * mix(0.25, 14., smoothstep(0.15, 0.7, uNuit)); if (profTour(vW) > 0.) lu = vec3(1., 0.80, 0.58) * mix(0.01, 1.5, uTour[2].w); }
  else if (vM == 17) { a = matC3(vL, vNl, M_PIERRE, 0.5) * vec3(0.95, 0.92, 0.86); rug = 0.75; }
  else if (vM == 18) { a = vec3(0.62); rug = 0.4; if (uObjet == 1 && abs(vL.x) < 0.2 && vL.z < -1.8) { vec2 q = vec2(vL.x / 0.2 * 3.5, (vL.y - 0.50) / 0.07); float k = floor(q.x), l = h21(vec2(k, 3.)); vec2 f = vec2(fract(q.x), q.y); a *= 1. - 0.95 * step(0.18, f.x) * step(f.x, 0.82) * step(0., f.y) * step(f.y, 1.) * step(0.45, max(step(f.x, 0.36), max(step(0.64, f.x) * step(l, 0.6), max(step(0.82, f.y), step(f.y, 0.18) + step(abs(f.y - 0.5), 0.1) * step(0.4, l))))); } }
  else if (vM == 19) { a = vec3(0.35, 0.018, 0.012); rug = 0.5; }
  else if (vM == 20) { a = mix(vec3(0.03, 0.075, 0.012), vec3(0.08, 0.14, 0.03), h21(floor(vL.xz * 23.))); rug = 0.7; n = normalize(n + vec3(0., 1., 0.)); }
  else if (vM == 22) { a = vec3(0.60, 0.565, 0.50); rug = 0.72; vec2 q = vL.xz * 130.; if (uObjet == 2) a *= 0.9 + 0.1 * bruit(q); }
  else if (vM == 24) {   // un tableau : des aplats et des gestes, jamais deux fois le même
    float g = fract(dot(vT, vec3(7.1, 13.7, 29.3)) * 9.7); vec2 q = vL.xy * vec2(1.5, 2.1); vec3 c1 = 0.5 + 0.45 * cos(6.28 * (g + vec3(0.02, 0.18, 0.42))), c2 = 0.5 + 0.45 * cos(6.28 * (g * 1.7 + vec3(0.5, 0.42, 0.28))), c3 = 0.5 + 0.45 * cos(6.28 * (g * 2.9 + vec3(0.1, 0.5, 0.75))); float w = nuee(q * 1.6 + g * 40.);
    float h = q.y + 0.35 * (nuee(vec2(q.x * 1.3 + g * 9., 2.)) - 0.5); a = mix(c1, c2, smoothstep(-0.12, 0.10, h + 0.3 * (w - 0.5))); a = mix(a, c3, smoothstep(0.02, 0., length(q - vec2(0.5 - g, 0.25)) - 0.16 - 0.12 * fract(g * 5.)) * 0.9); a = mix(a, vec3(0.05), smoothstep(0.55, 0.62, nuee(q * vec2(2., 9.) + g * 70.)) * 0.5); a = pow(clamp(a, 0., 1.), vec3(2.2)) * (0.75 + 0.35 * bruit(vL.xy * 160.)); rug = 0.7; }
  else if (vM == 25) {   // un tapis : un champ, une bordure, un motif
    vec2 q = vL.xz, l = vec2(1.5, 1.0) - abs(q); float bo = min(l.x, l.y); vec3 t = pow(vT, vec3(2.2)); float m = step(0.5, fract((abs(q.x) + abs(q.y)) * 2.2)) * step(0.22, bo); a = mix(t, t * 0.45 + 0.02, m * 0.6); a = mix(a, vec3(0.42, 0.37, 0.29), step(0.10, bo) * step(bo, 0.14) + step(0.18, bo) * step(bo, 0.20)); a *= 0.72 + 0.5 * bruit(q * 260.); rug = 1.; f0 = vec3(0.02); }
  else if (vM == 26) {   // un tableau blanc où l'on a écrit
    a = vec3(0.80); rug = 0.16; vec2 q = vL.xy * vec2(9., 11.); float li = floor(q.y), f = fract(q.y) - 0.5, t = h21(vec2(li, 4.)); float e = abs(f - 0.22 * sin(q.x * 14. + 9. * bruit(vec2(q.x * 3., li))) * (0.5 + 0.5 * bruit(vec2(q.x * 7., li + 9.)))); float mot = step(0.28, bruit(vec2(q.x * 2.1, li * 3.7))) * step(-7.4, q.x) * step(q.x, -7.4 + 7. + 5. * t); a = mix(a, t < 0.25 ? vec3(0.4, 0.02, 0.02) : t < 0.55 ? vec3(0.02, 0.05, 0.3) : vec3(0.03), (1. - smoothstep(0.02, 0.07, e)) * mot * step(0.35, h21(vec2(li, 9.)))); }
  else if (vM == 27) { a = vec3(0.02, 0.3, 0.05); rug = 0.3; lu = vec3(0.05, 1.2, 0.25) * 1.5; }
  else { a = vec3(0.055); rug = 0.40; f0 = vec3(0.58, 0.59, 0.60); }
  if (envers && vM == 20) { a = a * vec3(1.25, 1.2, 0.8); }   // le revers d'une feuille : plus clair, la lumière passe
  else if (envers) { a = vec3(0.02); vernis = 0.; f0 = vec3(0.03); rug = 0.9; ao *= 0.6; }
  float mouille = uPluie * 0.5; rug *= 1. - mouille * 0.5;
  vec3 c = eclairerC(a * mix(1., 0.75, mouille), n, vW, rug, f0, ao);
  if (vernis > 0.01) { vec3 R = reflect(-V, n), H = normalize(V + uSoleil); float nv = max(dot(n, V), 0.), fr = (0.04 + 0.96 * pow(max(1. - nv, 1e-5), 5.)) * vernis; vec3 ci = R.y > 0. ? cielFlou(R, 0.03) : mix(cielLoin(vec3(R.x, 0.02, R.z)) * 0.5, (uSoleilC * max(uSoleil.y, 0.) + uHorizon) * 0.10, min(-R.y * 4., 1.)); c = c * (1. - fr * 0.6) + ci * fr * ao + uSoleilC * ombre(vW, n) * pow(max(dot(n, H), 0.), 1800.) * 30. * fr; }
  o = vec4(ton(voile(c + lu, vW)), 1.);
}`];

export function lireObjets(tampon) {
  const v = new DataView(tampon), t = new TextDecoder(); if (t.decode(new Uint8Array(tampon, 0, 10)) !== 'PAYSOBJET1') throw new Error('Ce fichier n’est pas celui des objets.');
  const n = v.getUint32(10, true), e = JSON.parse(t.decode(new Uint8Array(tampon, 14, n))); return { ...e, octets: new Uint8Array(tampon, 14 + n) };
}
const fois = (a, b) => { const r = new Float32Array(16); for (let i = 0; i < 4; i += 1) for (let j = 0; j < 4; j += 1) r[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3]; return r; };
const IDENTITE = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const tourne = (axe, a, t = [0, 0, 0]) => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array(axe === 'x' ? [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, ...t, 1] : axe === 'y' ? [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, ...t, 1] : [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, ...t, 1]); };
// Où est le sol d'un véhicule dans le Monde : sa place, son cap, sa pente, son échelle.
export function poserVehicule([x, y, z], angle, [tangage, roulis], e = 1) { const m = fois(fois(tourne('y', angle, [x, y, z]), tourne('x', tangage)), tourne('z', roulis)); for (let k = 0; k < 12; k += 1) if (k % 4 !== 3) m[k] *= e; return m; }
export { PLACES } from '/pays/places.js';

const FICHIERS = ['/pays/matieres/objets.bin', '/pays/matieres/vehicules.bin', '/pays/matieres/interieurs.bin'];   // l'essentiel d'abord ; l'intérieur des tours au premier passage près d'une porte
export function creerObjets(gl, programme) {
  const Q = programme(NUANCIER), etat = { pret: false, programme: Q, poids: 0, dessiner() {}, mobilier() {}, vehicule() {}, fiches: {} }, u = Q.u; let M = null, decor = [], dedans = [], cleDecor = '', paquets = []; const charges = new Map();
  const instances = gl.createBuffer(), VIDE = new Float32Array(8);
  const charger = (k) => { if (!charges.has(k)) charges.set(k, fetch(FICHIERS[k]).then(async (r) => {
    if (!r.ok) throw new Error(`réponse ${r.status}`); const f = lireObjets(await r.arrayBuffer()); M ??= {};
    for (const [nom, niveaux] of Object.entries(f.mailles)) M[nom] = niveaux.map((m) => {
      const fabriquer = (paquet) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 12, 0); gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_BYTE, 12, 6); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.BYTE, true, 12, 8); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.UNSIGNED_BYTE, true, 12, 11); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); if (paquet) for (const k of [4, 5]) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); } gl.bindVertexArray(null); return vao; };
      const long = m.s[1] > 65_535, b = gl.createBuffer(), i = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, f.octets.subarray(m.s[0], m.s[0] + m.s[1] * 12), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, f.octets.subarray(m.i[0], m.i[0] + (m.i[1] + m.i[2]) * (long ? 4 : 2)), gl.STATIC_DRAW);
      return { e: m.e, n: m.i[1], verre: m.i[2], type: long ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, pas: long ? 4 : 2, seul: fabriquer(false), paquet: fabriquer(true) };
    });
    Object.assign(etat.fiches, f.fiches); if (etat.fiches.berline) etat.fiches.taxi = { ...etat.fiches.berline, pieces: [...etat.fiches.berline.pieces, ['lumineux', [0, 1.44, -0.45]]] }; etat.poids += f.octets.length; cleDecor = ''; if (!k) etat.pret = true;
  }).catch((e) => { charges.delete(k); console.warn(`objets : ${e.message}`); })); return charges.get(k); };
  charger(0).then(() => charger(1)); etat.preparerInterieurs = () => charger(2); etat.a = (nom) => Boolean(M?.[nom] || (etat.fiches[nom] && M?.[etat.fiches[nom].pieces[0][0]]));
  const OBJETS = { voiture: 1, avion: 2, bateau: 3, velo: 4, canape: 5, citadine: 6, suv: 6, berline: 6, sportive: 6, fourgon: 6, pickup: 6, television: 7 };
  const reglerObjet = (nom) => { gl.uniform1i(u.uObjet, OBJETS[nom] ?? 0); const j = etat.fiches[nom]?.joints; if (j) gl.uniform4fv(u['uJoints[0]'], j.flat()); };
  const ouvrir = (lumiere, vp, verre, feux = 0) => { lumiere(Q, vp); gl.uniform1f(u.uVerre, verre ? 1 : 0); gl.uniform1f(u.uFeux, feux); gl.uniform1f(u.uVoile2, 0.16); gl.uniform1i(u.uEcran, 17); gl.uniformMatrix4fv(u.uModele, false, IDENTITE); };
  const peindre = (nom, niveau, modele, teinte, verre) => { const m = M[nom]?.[niveau]; if (!m) return 0; const n = verre ? m.verre : m.n; if (!n) return 0; gl.uniformMatrix4fv(u.uModele, false, modele); gl.uniform1f(u.uEch, m.e); reglerObjet(nom); gl.bindVertexArray(m.seul); gl.vertexAttrib4f(4, 0, 0, 0, 0); gl.vertexAttrib4f(5, ...teinte, 1); gl.drawElements(gl.TRIANGLES, n, m.type, verre ? m.n * m.pas : 0); return 1; };
  // Un véhicule : sa matrice (poserVehicule), sa teinte ; ce qui bouge : { roue (rad), braquage (rad), helice (rad), loin }.
  etat.ouvrir = ouvrir;
  etat.vehicule = (nom, modele, teinte, { roue = 0, braquage = 0, helice = 0, loin = false } = {}, verre = false) => {
    const f = etat.fiches[nom], n = loin ? 1 : 0; let appels = 0; if (!f) return 0;
    for (const [piece, ou] of f.pieces) appels += peindre(piece, n, ou ? fois(modele, tourne('y', 0, ou)) : modele, teinte, verre);
    for (const [x, y, z, sens, dirige, e = 1] of f.roues ?? []) { let m = fois(modele, tourne('y', (dirige ? braquage : 0) + (sens < 0 ? Math.PI : 0), [x, y, z])); m = fois(m, tourne('x', (roue * sens) / e)); if (e !== 1) for (let k = 0; k < 12; k += 1) if (k % 4 !== 3) m[k] *= e; appels += peindre(f.roue, n, m, teinte, verre); }
    if (f.helice) appels += peindre(f.helice[0], n, fois(modele, tourne('z', helice, f.helice.slice(1))), teinte, verre);
    if (f.pedalier) appels += peindre(f.pedalier[0], n, fois(modele, tourne('x', roue * 0.42, f.pedalier.slice(1))), teinte, verre);
    return appels;
  };
  // decor : [{ objet, x, y, z, rot, ech, teinte }] ; on garde ce qui est près de l'œil, en deux finesses.
  etat.meubler = (liste) => { decor = liste; cleDecor = ''; }; etat.retrier = () => { cleDecor = ''; };
  etat.meublerDedans = (liste) => { dedans = liste; cleDecor = ''; };   // ce qui est dans la tour où l'on se trouve
  const PORTEES = { grue: 1600, echafaudage: 220, lampadaire: 260, entree: 200, edicule: 420, clim: 320, gardecorps: 130, voiture: 170, mat: 900, etagere: 120, jardiniere: 110, abribus: 240, kiosque: 260, bus: 320, 'lampadaire-moderne': 260, 'lampadaire-globe': 240, 'feu-tricolore': 200, terrasse: 130, rocher: 220, fontaine: 300, battant: 120, moto: 110, scooter: 110, 'velo-ville': 90, vtt: 90, velo: 90, borne: 80, haie: 80, chaise: 70, canape: 90, bureau: 90, luminaire: 110 };
  // Les petites ombres que personne ne remarque ; les paquets d'ombre sont à part : moins de triangles, et tout près seulement.
  const SANS_OMBRE = new Set(['gardecorps', 'clim', 'edicule', 'luminaire', 'roue', 'roue-b', 'roue-c', 'dalle-led', 'tapis', 'grappe', 'tableau']), VOITURES = new Set(['voiture', 'citadine', 'suv', 'berline', 'sportive', 'fourgon', 'pickup', 'taxi', 'bus']);
  // Ce qui glisse (portes, cabine) : x, y, z sont sa place au repos, et « suit » rend de combien il en est parti ; elle est réécrite à chaque image dans le
  // paquet déjà rangé, sans rien trier : le mouvement est continu et ne coûte presque rien.
  let mobiles = []; const TROIS = new Float32Array(3);
  etat.glisser = () => {
    let lie = false; for (const q of mobiles) { const p = q.d.suit(), x = q.x + p[0], y = q.y + p[1], z = q.z + p[2]; if (x === q.vu[0] && y === q.vu[1] && z === q.vu[2]) continue; if (!lie) { lie = true; gl.bindBuffer(gl.ARRAY_BUFFER, instances); } q.vu = [x, y, z]; TROIS.set(q.vu); gl.bufferSubData(gl.ARRAY_BUFFER, q.o * 32, TROIS); }
  };
  etat.mobiles = () => mobiles.map((q) => [q.d.objet, ...q.vu]);
  etat.trier = (oeil, qualite, enTour = 0) => {
    if (!M) return; const cle = `${Math.round(oeil[0] / 4)},${Math.round(oeil[1] / 4)},${Math.round(oeil[2] / 4)},${qualite},${enTour},${decor.length},${dedans.length}`; if (cle === cleDecor) return; cleDecor = cle;
    const p = new Map(), kd = qualite === 2 ? 1 : 0.5, kr = enTour ? kd * (enTour > 1 ? 0.5 : 0.65) : kd; let rang = 0; for (const d of dedans.length ? [...decor, ...dedans] : decor) { if (d.absent) { rang += 1; continue; } const k = rang < decor.length ? kr : kd, kf = rang < decor.length ? kr : kd * 0.55; rang += 1;   // d'une tour, la rue se voit derrière une vitre ou de haut : moins fine ; les meubles, finement de près seulement
      const ici = d.suit?.() ?? [0, 0, 0], l = Math.hypot(d.x + ici[0] - oeil[0], d.y + ici[1] - oeil[1], d.z + ici[2] - oeil[2]); if (l > (PORTEES[d.objet] ?? (VOITURES.has(d.objet) ? 170 : 110)) * k) continue; if (!M[d.objet] && !etat.fiches[d.objet] && d.objet !== 'entree') { charger(2); continue; } const n = l < (VOITURES.has(d.objet) ? 14 : 12) * kf || (d.objet === 'comptoir' && l < 24) ? 0 : l < (VOITURES.has(d.objet) ? 32 : 45) * kf ? 1 : 2, ranger = (o) => { for (const q of [`${o.objet}|${n}|0`, ...(l < 70 * k && !SANS_OMBRE.has(o.objet) ? [`${o.objet}|${Math.max(1, n)}|1`] : [])]) { if (!p.has(q)) p.set(q, []); p.get(q).push(o); } };
      if (d.objet === 'entree') { const c = Math.cos(d.rot), s = Math.sin(d.rot); for (const q of [1, -1]) { const x = q * 0.765; ranger({ objet: 'battant', suit: () => { const e = q * 1.3 * (d.ouvert ?? 0); return [c * e, 0, -s * e]; }, x: d.x + c * x + s * 0.02, y: d.y, z: d.z - s * x + c * 0.02, rot: d.rot + (q < 0 ? Math.PI : 0), ech: d.ech }); } }
      const fi = etat.fiches[d.objet]; if (!fi) ranger(d); else for (const [piece, ou] of fi.pieces) ranger(ou ? { ...d, objet: piece, x: d.x + Math.sin(d.rot) * ou[2], y: d.y + ou[1], z: d.z + Math.cos(d.rot) * ou[2] } : { ...d, objet: piece });
      const f = etat.fiches[d.objet]; if (f) { const c = Math.cos(d.rot), s = Math.sin(d.rot); for (const [x, y, z, sens, , er = 1] of f.roues) ranger({ objet: f.roue, x: d.x + c * x + s * z, y: d.y + y, z: d.z - s * x + c * z, rot: d.rot + (sens < 0 ? Math.PI : 0), ech: d.ech * er }); } }
    paquets = []; mobiles = []; let o = 0; const total = [...p.values()].reduce((a, l) => a + l.length, 0), f = new Float32Array(total * 8);
    for (const [q, l] of p) { const [nom, n, ombre] = q.split('|'); if (!M[nom]) continue; paquets.push([nom, Number(n), o, l.length, ombre === '1']); for (const d of l) { const s = d.suit?.() ?? [0, 0, 0], vu = [d.x + s[0], d.y + s[1], d.z + s[2]]; if (d.suit) mobiles.push({ d, o, x: d.x, y: d.y, z: d.z, vu }); f.set([...vu, d.rot ?? 0, ...(d.teinte ?? [0.7, 0.68, 0.62]), d.ech ?? 1], o * 8); o += 1; } }
    gl.bindBuffer(gl.ARRAY_BUFFER, instances); gl.bufferData(gl.ARRAY_BUFFER, total ? f : VIDE, gl.DYNAMIC_DRAW);
  };
  etat.mobilier = (verre = false, ombres = false) => {
    let appels = 0; if (!M) return 0; gl.uniformMatrix4fv(u.uModele, false, IDENTITE);   // sinon le repère du dernier véhicule
    for (const [nom, n, o, combien, ombre] of paquets) { if (ombre !== ombres) continue; const m = M[nom][n], q = verre ? m.verre : m.n; if (!q) continue; gl.uniform1f(u.uEch, m.e); reglerObjet(nom); gl.bindVertexArray(m.paquet); gl.bindBuffer(gl.ARRAY_BUFFER, instances); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, o * 32); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, o * 32 + 16); gl.drawElementsInstanced(gl.TRIANGLES, q, m.type, verre ? m.n * m.pas : 0, combien); appels += 1; }
    return appels;
  };
  return etat;
}
