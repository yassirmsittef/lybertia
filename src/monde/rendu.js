// L'image du Monde (D67) : on dessine en lumière réelle (haute dynamique), puis on « développe » comme une photo. WebGL 2 sans
// bibliothèque.
//   · la scène va dans une image flottante, lissée quatre fois ; puis : ombres de contact (dans les coins, sous les objets), halo des
//     lumières fortes, œil qui s'habitue (comme un appareil photo), courbe de film (AgX), et un grain très fin ;
//   · le ciel est un panorama calculé : la diffusion de l'air (Rayleigh, Mie, ozone) et des nuages en volume. Il se refait par petits
//     morceaux, une bande par image : il ne coûte presque rien, et il sert aussi aux reflets du verre et de l'eau, et à la brume ;
//   · les matières sont des photographies (Poly Haven, CC0 : src/monde/matieres/), chargées après coup : en attendant, leur teinte.
// Là où le navigateur ne sait pas dessiner en flottant, rend null : le Monde garde son ancien rendu.
export const GLSL_BRUIT = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float bruit(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
float nuee(vec2 p){ float s = 0., a = 0.5; for (int i = 0; i < 5; i++) { s += a * bruit(p); p = p * 2.03 + 17.7; a *= 0.5; } return s; }
`;
// Le même bruit, lu dans une petite texture au lieu d'être calculé : quatre fois moins cher, pour tout ce qui couvre l'écran.
export const GLSL_BRUIT_TEX = `uniform highp sampler2D uAlea;
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float bruit(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return textureLod(uAlea, (i + f + 0.5) / 256., 0.).r; }
// LEGER : le même Monde, dessiné à moindre frais pour la carte graphique d'un téléphone.
#ifdef LEGER
float nuee(vec2 p){ return 0.54 * bruit(p) + 0.27 * bruit(p * 2.03 + 17.7) + 0.135 * bruit(p * 4.12 + 53.6); }
#else
float nuee(vec2 p){ float s = 0., a = 0.5; for (int i = 0; i < 5; i++) { s += a * bruit(p); p = p * 2.03 + 17.7; a *= 0.5; } return s; }
#endif
`;
export function creerAlea(gl) {
  const d = new Uint16Array(65536), enDemi = (v) => { const f = new Float32Array([v]), b = new Uint32Array(f.buffer)[0], e = ((b >>> 23) & 255) - 112; return e <= 0 ? 0 : (e << 10) | ((b >>> 13) & 1023); };
  for (let k = 0; k < d.length; k += 1) { let h = Math.imul(k + 1, 374761393); h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); d[k] = enDemi(((h ^ (h >>> 16)) >>> 0) / 4294967296); }
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE16); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 256, 256, 0, gl.RED, gl.HALF_FLOAT, d);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.activeTexture(gl.TEXTURE0); return t;   // elle reste posée sur l'unité 16, que rien d'autre n'emploie
}

const ENTETE = '#version 300 es\nprecision highp float; precision highp int;\n';
const PLEIN = `${ENTETE}out vec2 vUv; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

// ——— Les matières : l'ordre est celui des couches ; [nom, teinte moyenne (linéaire), taille d'un carreau (m)] ———
export const MATIERES = Object.freeze([['herbe', [0.11, 0.1, 0.05], 3.2], ['goudron', [0.07, 0.075, 0.07], 4], ['pierre', [0.3, 0.29, 0.26], 3.4], ['paves', [0.2, 0.2, 0.17], 2.4], ['gravier', [0.42, 0.42, 0.39], 2], ['sable', [0.22, 0.18, 0.11], 3.5], ['falaise', [0.6, 0.38, 0.2], 9], ['beton', [0.13, 0.13, 0.11], 3], ['metal', [0.08, 0.07, 0.05], 3], ['bois', [0.36, 0.28, 0.17], 2.2], ['brique', [0.16, 0.08, 0.06], 1.6], ['dalles', [0.2, 0.16, 0.12], 2.2], ['ecorce', [0.16, 0.14, 0.11], 1]]);
export const GLSL_MATIERES = `
uniform mediump sampler2DArray uMatC, uMatN;
#define M_HERBE 0.
#define M_GOUDRON 1.
#define M_PIERRE 2.
#define M_PAVES 3.
#define M_GRAVIER 4.
#define M_SABLE 5.
#define M_FALAISE 6.
#define M_BETON 7.
#define M_METAL 8.
#define M_BOIS 9.
#define M_BRIQUE 10.
#define M_DALLES 11.
#define M_ECORCE 12.
// Une matière posée à plat : sa couleur, son relief (xy) et sa rugosité (z). Deux échelles mêlées : le motif ne se répète pas.
#ifdef LEGER
vec3 matC(vec2 p, float l){ return mix(texture(uMatC, vec3(p, l)).rgb, texture(uMatC, vec3(mat2(0.62, -0.34, 0.34, 0.62) * p * 0.41 + 0.37, l)).rgb, 0.5); }
#else
vec3 matC(vec2 p, float l){ vec3 a = texture(uMatC, vec3(p, l)).rgb, b = texture(uMatC, vec3(mat2(0.62, -0.34, 0.34, 0.62) * p * 0.41 + 0.37, l)).rgb; return mix(a, b, 0.35 + 0.3 * smoothstep(0.35, 0.65, bruit(p * 0.6))); }
#endif
vec3 matC1(vec2 p, float l){ return texture(uMatC, vec3(p, l)).rgb; }
vec3 matN(vec2 p, float l){ vec3 t = texture(uMatN, vec3(p, l)).rgb; return vec3(t.xy * 2. - 1., t.z); }
// Le même relief, pris deux fois dans deux sens : aucun carreau ne se répète (les prés vus de haut).
#ifdef LEGER
#define matNN matN
#else
vec3 matNN(vec2 p, float l){ const mat2 R = mat2(0.62, -0.34, 0.34, 0.62); vec3 a = matN(p, l), b = matN(R * p * 0.41 + 0.37, l); b.xy = b.xy * R * 1.41; return mix(a, b, 0.5); }
#endif
// Sur une paroi quelconque : les trois côtés, selon la normale.
#ifdef LEGER
// Un seul côté, celui que la paroi regarde le plus.
vec3 matC3(vec3 w, vec3 n, float l, float e){ vec3 b = abs(n); return texture(uMatC, vec3((b.x > b.y && b.x > b.z ? w.zy : b.y > b.z ? w.xz : w.xy) * e, l)).rgb; }
vec4 matN3(vec3 w, vec3 n, float l, float e, float k){ vec3 b = abs(n); int c = b.x > b.y && b.x > b.z ? 0 : b.y > b.z ? 1 : 2; vec3 t = matN((c == 0 ? w.zy : c == 1 ? w.xz : w.xy) * e, l); return vec4(normalize(n + k * (c == 0 ? vec3(0., t.y, t.x) : c == 1 ? vec3(t.x, 0., t.y) : vec3(t.x, t.y, 0.))), t.z); }
#else
vec3 matC3(vec3 w, vec3 n, float l, float e){ vec3 b = pow(abs(n), vec3(4.)); b /= b.x + b.y + b.z; return matC(w.zy * e, l) * b.x + matC(w.xz * e, l) * b.y + matC(w.xy * e, l) * b.z; }
vec4 matN3(vec3 w, vec3 n, float l, float e, float k){ vec3 b = pow(abs(n), vec3(4.)); b /= b.x + b.y + b.z; vec3 x = matN(w.zy * e, l), y = matN(w.xz * e, l), z = matN(w.xy * e, l);
  return vec4(normalize(n + k * (vec3(0., x.y, x.x) * b.x + vec3(y.x, 0., y.y) * b.y + vec3(z.x, z.y, 0.) * b.z)), x.z * b.x + y.z * b.y + z.z * b.z); }
#endif
`;
export function creerMatieres(gl, { taille = 1024, base = '/pays/matieres/', pret = () => {}, finesse = 8 } = {}) {
  const tex = (donnees, srgb) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, 1, 1, MATIERES.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(donnees)); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; };
  const etat = { couleur: tex(MATIERES.flatMap(([, c]) => [...c.map((v) => Math.round(255 * v ** 0.4545)), 255]), true), relief: tex(MATIERES.flatMap(() => [128, 128, 220, 255]), false), rameaux: null, rameauxN: null, pretes: false };
  const image = async (nom, sens = 'from-image') => { const r = await fetch(`${base}${nom}.webp`); if (!r.ok) throw new Error(`${nom} : ${r.status}`); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: sens }); };
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const regler = (cible) => { gl.generateMipmap(cible); gl.texParameteri(cible, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(cible, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (aniso) gl.texParameterf(cible, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(finesse, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); };
  // Les rameaux d'abord (les arbres en ont besoin), puis les matières, l'une après l'autre : la page ne se fige pas.
  (async () => {
    const simple = async (nom, srgb) => { const i = await image(nom, 'flipY'), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, i); regler(gl.TEXTURE_2D); i.close(); return t; };
    const [a, b] = [await simple('rameaux', true), await simple('rameaux-n', false)]; etat.rameaux = a; etat.rameauxN = b; pret('rameaux');
    const niveaux = Math.log2(taille) + 1, neuve = (srgb) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, niveaux, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, taille, taille, MATIERES.length); return t; };
    const c = neuve(true), n = neuve(false);
    for (let k = 0; k < MATIERES.length; k += 1) for (const [t, s] of [[c, ''], [n, '-nr']]) { let i = await image(MATIERES[k][0] + s); if (i.width !== taille) { const j = await createImageBitmap(i, { resizeWidth: taille, resizeHeight: taille, resizeQuality: 'high' }); i.close(); i = j; } gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, taille, taille, 1, gl.RGBA, gl.UNSIGNED_BYTE, i); i.close(); }
    for (const t of [c, n]) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); regler(gl.TEXTURE_2D_ARRAY); }
    etat.couleur = c; etat.relief = n; etat.pretes = true; pret('matieres');
  })().catch((e) => console.warn(`Matières non chargées : ${e.message}. Le Monde garde leurs teintes.`));
  return etat;
}

// ——— Le ciel en panorama : en largeur, le tour d'horizon ; en hauteur, la racine de l'élévation (l'horizon est le plus fin) ———
export const GLSL_PANORAMA = `
uniform mediump sampler2D uPanoA, uPanoB; uniform float uPanoM; uniform highp sampler2D uIrr; uniform ivec2 uIrrQ;
vec2 uvPano(vec3 d){ return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, 0.004 + 0.992 * sqrt(clamp(asin(clamp(d.y, 0., 1.)) * 0.63661977, 0., 1.))); }
vec3 panorama(vec3 d, float lod){ vec2 u = uvPano(d); return mix(textureLod(uPanoA, u, lod).rgb, textureLod(uPanoB, u, lod).rgb, uPanoM); }
// La lumière que reçoit une surface de tout le ciel, selon sa normale : six directions, calculées une fois par ciel.
vec3 irr(int k){ return mix(texelFetch(uIrr, ivec2(k, uIrrQ.x), 0).rgb, texelFetch(uIrr, ivec2(k, uIrrQ.y), 0).rgb, uPanoM); }
vec3 irradiance(vec3 n){ vec3 q = n * n; return irr(n.x > 0. ? 0 : 1) * q.x + irr(n.y > 0. ? 2 : 3) * q.y + irr(n.z > 0. ? 4 : 5) * q.z; }
`;
const CIEL = [PLEIN, `${ENTETE}${GLSL_BRUIT}precision highp sampler3D;
in vec2 vUv; uniform vec3 uSoleil, uSoleilC, uZenith, uHorizon, uOu; uniform float uTemps, uCouvert, uNuit, uPluie; uniform sampler3D uBruit3; out vec4 o;
const float RT = 6360e3, RA = 6420e3; const vec3 BR = vec3(5.8e-6, 13.5e-6, 33.1e-6), BO = vec3(0.65e-6, 1.88e-6, 0.085e-6); const float BM = 5e-6;
float sortie(vec3 p, vec3 d, float r){ float b = dot(p, d), c = dot(p, p) - r * r; return -b + sqrt(max(b * b - c, 0.)); }
vec3 profondeur(vec3 p, vec3 d){ float L = sortie(p, d, RA), s = L / 6.; vec3 t = vec3(0.); for (int i = 0; i < 6; i++) { float h = length(p + d * s * (float(i) + 0.5)) - RT; if (h < 0.) return vec3(1e3); t += vec3(exp(-h / 8e3), exp(-h / 1200.), max(0., 1. - abs(h - 25e3) / 15e3)) * s; } return t; }
vec3 eteint(vec3 t){ return exp(-(BR * t.x + BM * 1.1 * t.y + BO * t.z)); }
vec3 air(vec3 d, vec3 s){
  vec3 p = vec3(0., RT + 300., 0.); float L = sortie(p, d, RA), pas = L / 20.; vec3 t = vec3(0.), r = vec3(0.), m = vec3(0.); float mu = dot(d, s);
  for (int i = 0; i < 20; i++) { vec3 q = p + d * pas * (float(i) + 0.5); float h = length(q) - RT; vec3 k = vec3(exp(-h / 8e3), exp(-h / 1200.), max(0., 1. - abs(h - 25e3) / 15e3)) * pas; t += k; vec3 a = eteint(t + profondeur(q, s)); r += a * k.x; m += a * k.y; }
  float g = 0.78; vec3 simple = r * BR * 0.0597 * (1. + mu * mu) + m * BM * 0.0796 * (1. - g * g) / pow(1. + g * g - 2. * g * mu, 1.5);
  return simple + (r * BR * vec3(1.15, 1.05, 1.) + m * BM) * 0.034;   // les rebonds suivants, en gros
}
// Les nuages : la même carte que leurs ombres au sol (ombreNuage, paysage.js), gonflée en volume par un bruit en trois dimensions.
const float BAS = 950., HAUT = 1950.;
// Chaque couche tourne, et la carte est tordue : le quadrillage du bruit ne se voit plus dans la forme des nuages.
float masse(vec2 p){ const mat2 R = mat2(0.8, 0.6, -0.6, 0.8); p += (vec2(bruit(p * 0.9 + 3.1), bruit(R * p * 0.9 + 41.7)) - 0.5) * 1.1; float s = 0., a = 0.5; for (int i = 0; i < 3; i++) { s += a * bruit(p); p = R * p * 2.03 + 17.7; a *= 0.5; } return s + 0.0625; }
float forme(vec3 p, bool fin){
  float h = (p.y - BAS) / (HAUT - BAS); if (h < 0. || h > 1.) return 0.;
  // Le cumulus : une base plate, un sommet d'autant plus haut qu'on est loin du bord, et des bourgeons sur toute la peau.
  float e = clamp((masse(p.xz * 0.0011 + uTemps * 0.0022) - 0.60 + uCouvert * 0.42) / 0.24, 0., 1.); if (e <= 0.) return 0.; e = clamp(e + (texture(uBruit3, p * vec3(0.0017, 0.0021, 0.0017)).r - 0.55) * 0.75 * smoothstep(0., 0.12, e), 0., 1.);
  float haut = 0.14 + 0.86 * sqrt(e) * (0.45 + 0.55 * e), profil = smoothstep(0., 0.07, h) * (1. - smoothstep(haut * 0.35, haut, h)) * smoothstep(0., 0.3, e);
  vec3 q = p * vec3(0.00085, 0.0011, 0.00085) + vec3(uTemps * 0.00002, 0., 0.); float b = texture(uBruit3, q).r * 0.58 + texture(uBruit3, q.zxy * 2.3 + 0.3).r * 0.27 + texture(uBruit3, q.yzx * 5.1 + 0.7).r * 0.15;
  float k = profil * 0.96, d = clamp((b - (1. - k)) / max(k, 0.06), 0., 1.); if (fin && d > 0. && d < 0.6) d = clamp(d - (1. - texture(uBruit3, q * 11.).r) * 0.46 * (1. - d), 0., 1.); return clamp(d * 2.1, 0., 1.);
}
void main(){
  float az = (vUv.x - 0.5) * 6.2831853, v = clamp((vUv.y - 0.004) / 0.992, 0., 1.), el = v * v * 1.5707963; vec3 d = vec3(cos(az) * cos(el), sin(el), sin(az) * cos(el)), s = uSoleil; float jour = 1. - uNuit;
  vec3 c = air(normalize(d + vec3(0., 0.004, 0.)), s) * 15. * jour; float lc = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, lc * vec3(1.02, 0.99, 1.04), 0.55 * (1. - smoothstep(0., 0.45, v)) * smoothstep(0.08, 0.35, uSoleil.y)); float gris = uCouvert * 0.8; c = mix(c, vec3(dot(c, vec3(0.25, 0.5, 0.25))) * vec3(0.92, 0.98, 1.06) * (1. - uPluie * 0.35), gris * 0.75);
  c += mix(vec3(0.010, 0.014, 0.024), vec3(0.0035, 0.0055, 0.014), sqrt(v)) * uNuit; if (uNuit > 0.5) c += vec3(0.05, 0.06, 0.08) * pow(max(dot(d, s), 0.), 60.) * uNuit;
  if (d.y > 0.012) {
    float t0 = (BAS - uOu.y) / d.y, t1 = min((HAUT - uOu.y) / d.y, t0 + 9000.); t0 = max(t0, 0.);
    if (t1 > t0 && t0 < 45000.) {
      const int N = 56; float pas = (t1 - t0) / float(N), t = t0 + pas * h21(gl_FragCoord.xy), T = 1.; vec3 L = vec3(0.); float mu = dot(d, s), hg = mix(0.0796 * (1. - 0.49) / pow(1.49 - 1.4 * mu, 1.5), 0.0796 * (1. - 0.04) / pow(1.04 + 0.4 * mu, 1.5), 0.45) * 12.566; vec2 vent = vec2(0.);
      vec3 ambH = uZenith * 0.9 + uHorizon * 0.5, ambB = uHorizon * 0.42 + uZenith * 0.12;
      for (int i = 0; i < N && T > 0.015; i++) {
        vec3 p = vec3(uOu.x, uOu.y, uOu.z) + d * t; float k = forme(p, true);
        if (k > 0.004) {
          float om = 0.; for (int j = 1; j <= 5; j++) om += forme(p + s * float(j * j) * 34., false) * float(2 * j - 1) * 34.;
          float h = (p.y - BAS) / (HAUT - BAS), be = exp(-om * 0.011) * 0.75 + exp(-om * 0.0026) * 0.25, po = 1. - 0.55 * exp(-k * 7.); vec3 lu = uSoleilC * mix(1.15, 0.45, uNuit) * be * po * hg + mix(ambB, ambH, h) * mix(0.75, 0.45, uNuit);
          float a = 1. - exp(-k * pas * 0.028); L += T * a * lu; T *= 1. - a;
        }
        t += pas;
      }
      float loin = exp(-t0 * 0.00007) * smoothstep(0.012, 0.06, d.y); c = mix(c, c * T + L, loin);
    }
  }
  o = vec4(max(c, vec3(0.)), 1.);
}`];
const APRES = {
  irr: [PLEIN, `${ENTETE}${GLSL_BRUIT}uniform sampler2D uSrc; out vec4 o;
void main(){ int k = int(gl_FragCoord.x); vec3 n = k == 0 ? vec3(1., 0., 0.) : k == 1 ? vec3(-1., 0., 0.) : k == 2 ? vec3(0., 1., 0.) : k == 3 ? vec3(0., -1., 0.) : k == 4 ? vec3(0., 0., 1.) : vec3(0., 0., -1.), s = vec3(0.); float w = 0.;
  for (int i = 0; i < 32; i++) for (int j = 0; j < 10; j++) { float a = (float(i) + 0.5) / 32. * 6.2831853, y = (float(j) + 0.5) / 10., r = sqrt(1. - y * y); vec3 d = vec3(cos(a) * r, y, sin(a) * r); float c = max(dot(n, d), 0.); w += max(d.y, 0.); s += min(textureLod(uSrc, vec2(a * 0.15915494 + (a > 3.14159265 ? -1. : 0.) + 0.5, 0.004 + 0.992 * sqrt(asin(y) * 0.63661977)), 4.).rgb, vec3(6.)) * c; }
  s /= w; o = vec4(mix(vec3(dot(s, vec3(0.2126, 0.7152, 0.0722))), s, 0.78), 1.); }`],
  ao: [PLEIN, `${ENTETE}${GLSL_BRUIT}in vec2 vUv; uniform highp sampler2D uProf; uniform vec4 uCamP; uniform vec2 uPas; out vec4 o;   // uCamP : près, loin, tan(x), tan(y)
float z(vec2 u){ float d = textureLod(uProf, u, 0.).r * 2. - 1.; return 2. * uCamP.x * uCamP.y / (uCamP.y + uCamP.x - d * (uCamP.y - uCamP.x)); }
vec3 pos(vec2 u){ float k = z(u); return vec3((u * 2. - 1.) * uCamP.zw * k, -k); }
void main(){
  vec3 p = pos(vUv); if (-p.z > 260.) { o = vec4(1.); return; }
  vec3 dx = pos(vUv + vec2(uPas.x, 0.)) - p, gx = p - pos(vUv - vec2(uPas.x, 0.)), dy = pos(vUv + vec2(0., uPas.y)) - p, gy = p - pos(vUv - vec2(0., uPas.y));
  vec3 n = normalize(cross(abs(dx.z) < abs(gx.z) ? dx : gx, abs(dy.z) < abs(gy.z) ? dy : gy)); float a = h21(gl_FragCoord.xy) * 6.2832, s = 0.;
  for (int i = 0; i < 10; i++) {
    float k = float(i), r = (i < 5 ? 0.35 : 2.2) * sqrt((mod(k, 5.) + 0.6) / 5.), f = a + k * 2.39996; vec2 u = vUv + vec2(cos(f), sin(f)) * min(r / -p.z, 0.16) / uCamP.zw * 0.5; vec3 v = pos(u) - p; float l = length(v) + 1e-4;
    s += max(dot(n, v / l) - 0.06 - 0.002 * -p.z, 0.) * (1. - smoothstep(r * 0.6, r * 2.2, l)) * (i < 5 ? 1.15 : 0.95);
  }
  o = vec4(mix(clamp(1. - s / 5., 0., 1.), 1., smoothstep(120., 260., -p.z)));
}`],
  flou: [PLEIN, `${ENTETE}in vec2 vUv; uniform sampler2D uSrc; uniform highp sampler2D uProf; uniform vec2 uPas, uCamQ; out vec4 o;
float z(vec2 u){ float d = textureLod(uProf, u, 0.).r * 2. - 1.; return 2. * uCamQ.x * uCamQ.y / (uCamQ.y + uCamQ.x - d * (uCamQ.y - uCamQ.x)); }
void main(){ float c = z(vUv), s = 0., w = 0.; for (int x = -1; x <= 2; x++) for (int y = -1; y <= 2; y++) { vec2 u = vUv + (vec2(float(x), float(y)) - 0.5) * uPas; float k = exp(-abs(z(u) - c) / (0.05 * c + 0.02)); s += texture(uSrc, u).r * k; w += k; } o = vec4(s / w); }`],
  descendre: [PLEIN, `${ENTETE}in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uPas; uniform float uPremier; out vec4 o;
vec3 p(vec2 u){ vec3 c = min(texture(uSrc, u).rgb, vec3(60.)); return c; }
void main(){ vec2 d = uPas; vec3 a = p(vUv + d * vec2(-1., -1.)), b = p(vUv + d * vec2(1., -1.)), c = p(vUv + d * vec2(-1., 1.)), e = p(vUv + d * vec2(1., 1.)), m = p(vUv);
  if (uPremier > 0.5) { float wa = 1. / (1. + dot(a, vec3(0.3))), wb = 1. / (1. + dot(b, vec3(0.3))), wc = 1. / (1. + dot(c, vec3(0.3))), we = 1. / (1. + dot(e, vec3(0.3))); o = vec4((a * wa + b * wb + c * wc + e * we) / (wa + wb + wc + we), 1.); } else o = vec4((a + b + c + e) * 0.125 + m * 0.5, 1.); }`],
  monter: [PLEIN, `${ENTETE}in vec2 vUv; uniform sampler2D uSrc; uniform vec2 uPas; uniform float uForce; out vec4 o;
void main(){ vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uSrc, vUv + vec2(float(x), float(y)) * uPas).rgb * float((2 - abs(x)) * (2 - abs(y))); o = vec4(s / 16. * uForce, 1.); }`],
  oeil: [PLEIN, `${ENTETE}uniform sampler2D uSrc, uAvant; uniform float uVite, uNuit; out vec4 o;   // la lumière moyenne de l'image, suivie avec un temps de retard
void main(){ float s = 0., w = 0.; for (int x = 0; x < 8; x++) for (int y = 0; y < 8; y++) { vec2 u = (vec2(float(x), float(y)) + 0.5) / 8.; float k = 1. - 0.7 * length(u - 0.5); s += log(dot(texture(uSrc, u).rgb, vec3(0.2126, 0.7152, 0.0722)) + 1e-4) * k; w += k; }
  float l = exp(s / w), a = texture(uAvant, vec2(0.5)).r; o = vec4(a > 0. ? mix(a, l, uVite) : l); }`],
  masque: [PLEIN, `${ENTETE}in vec2 vUv; uniform highp sampler2D uProf; out vec4 o; void main(){ o = vec4(vec3(step(textureLod(uProf, vUv, 0.).r, 0.999999)), 1.); }`],
  final: [PLEIN, `${ENTETE}${GLSL_BRUIT}in vec2 vUv; uniform sampler2D uScene, uHalo, uAo, uOeil; uniform float uTemps, uNuit, uGrain; out vec4 o;
vec3 agx(vec3 c){
  const mat3 M = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  c = clamp((log2(max(M * c, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = pow(max(c, 0.), vec3(1.34)); l = pow(max(l, 0.), 1.34); c = l + (c - l) * 1.30;
  const mat3 I = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  return clamp(I * c, 0., 1.);
}
void main(){
  vec3 c = texture(uScene, vUv).rgb; float ao = texture(uAo, vUv).r, l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= mix(pow(vec3(ao), vec3(1.25, 1.35, 1.5)), vec3(1.), smoothstep(1.5, 5., l));
  c = mix(c, texture(uHalo, vUv).rgb, 0.045); float m = texture(uOeil, vec2(0.5)).r, ex = clamp(0.19 / max(m, 1e-4), 0.6, mix(1.8, 5.5, uNuit)); c *= mix(1., ex, 0.72) * mix(1.22, 1.35, uNuit);
  vec2 v = vUv - 0.5; c *= 1. - dot(v, v) * 0.42; c = agx(c); c += (h21(gl_FragCoord.xy + fract(uTemps) * 91.7) - 0.5) * uGrain; o = vec4(c, 1.);
}`],
};

// Un bruit en trois dimensions qui se raccorde (64³) : des boules serrées (Worley) et un bruit doux, pour des nuages bourgeonnants.
function bruit3(n = 64) {
  const r = new Uint8Array(n * n * n), al = (x, y, z, k) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }, f = new Float32Array(n * n * n);
  for (const [c, poids] of [[4, 0.55], [8, 0.28], [16, 0.17]]) {
    const pts = []; for (let z = 0; z < c; z += 1) for (let y = 0; y < c; y += 1) for (let x = 0; x < c; x += 1) pts.push([al(x, y, z, 1), al(x, y, z, 2), al(x, y, z, 3)]);
    for (let z = 0, o = 0; z < n; z += 1) for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1, o += 1) {
      const X = (x / n) * c, Y = (y / n) * c, Z = (z / n) * c, i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z); let m = 9;
      for (let a = -1; a <= 1; a += 1) for (let b = -1; b <= 1; b += 1) for (let e = -1; e <= 1; e += 1) { const p = pts[((k + e + c) % c) * c * c + ((j + b + c) % c) * c + ((i + a + c) % c)], dx = i + a + p[0] - X, dy = j + b + p[1] - Y, dz = k + e + p[2] - Z, d = dx * dx + dy * dy + dz * dz; if (d < m) m = d; }
      f[o] += (1 - Math.min(1, Math.sqrt(m))) * poids;
    }
  }
  for (let o = 0; o < r.length; o += 1) r[o] = Math.max(0, Math.min(255, f[o] * 330 - 10)); return r;
}

export function creerRendu(gl, programme, { haute = true } = {}) {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  gl.getExtension('OES_texture_float_linear');
  const P = Object.fromEntries(Object.entries(APRES).map(([n, s]) => [n, programme(s)])), PC = programme(CIEL), vide = gl.createVertexArray();
  const texture = (w, h, interne = gl.RGBA16F, format = gl.RGBA, type = gl.HALF_FLOAT, filtre = gl.LINEAR) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, interne, w, h, 0, format, type, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filtre], [gl.TEXTURE_MAG_FILTER, filtre], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const cible = (t, w, h, prof = null) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (prof) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, prof, 0); return { f, t, w, h, prof }; };
  let T = null, L = 0, H = 0, oeilN = 0, avant = 0; const yeux = [0, 1].map(() => cible(texture(1, 1), 1, 1)); for (const y of yeux) { gl.bindFramebuffer(gl.FRAMEBUFFER, y.f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  const ms = Math.min(haute ? 4 : 2, gl.getParameter(gl.MAX_SAMPLES));
  // Au téléphone, une lumière réelle sur 32 bits au lieu de 64 : moitié moins à écrire et à relire pour chaque point.
  const petit = !haute && Boolean(gl.getExtension('EXT_color_buffer_float')) && (() => {   // essayé pour de vrai : un téléphone qui le refuse garde l'autre
    const f = gl.createFramebuffer(), b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, gl.R11F_G11F_B10F, 4, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, b);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteRenderbuffer(b); return ok;
  })(), F16 = petit ? [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT] : [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT];
  function tailler(w, h) {
    if (w === L && h === H) return; if (T) { for (const c of [T.scene, T.ao, T.ao2, ...T.halo]) { gl.deleteFramebuffer(c.f); gl.deleteTexture(c.t); if (c.prof) gl.deleteTexture(c.prof); } gl.deleteFramebuffer(T.lisse); gl.deleteRenderbuffer(T.rc); gl.deleteRenderbuffer(T.rp); }
    L = w; H = h; const prof = texture(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST), scene = cible(texture(w, h, ...F16), w, h, prof), w2 = Math.max(1, w >> 1), h2 = Math.max(1, h >> 1), r8 = () => texture(w2, h2, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
    const lisse = gl.createFramebuffer(), rc = gl.createRenderbuffer(), rp = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rc); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, F16[0], w, h); gl.bindRenderbuffer(gl.RENDERBUFFER, rp); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lisse); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rp);
    const halo = []; for (let k = 1, a = w2, b = h2; k <= 6 && a > 4 && b > 4; k += 1, a >>= 1, b >>= 1) halo.push(cible(texture(a, b, ...F16), a, b)); T = { scene, lisse, rc, rp, ao: cible(r8(), w2, h2), ao2: cible(r8(), w2, h2), halo }; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  const passe = (Q, c, entrees, regler = () => {}) => { gl.useProgram(Q.p); gl.bindFramebuffer(gl.FRAMEBUFFER, c?.f ?? null); gl.viewport(0, 0, c?.w ?? L, c?.h ?? H); Object.entries(entrees).forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(Q.u[n], i); }); regler(Q.u); gl.bindVertexArray(vide); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  // ——— Le panorama du ciel ———
  const PW = haute ? 2048 : 1024, PH = haute ? 640 : 320, BANDES = 80; const panos = [0, 1, 2].map(() => { const t = texture(PW, PH); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return cible(t, PW, PH); });
  const tb = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, tb); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 64, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, bruit3()); gl.generateMipmap(gl.TEXTURE_3D); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const irr = (() => { const t = texture(6, 3, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST); return cible(t, 6, 3); })();
  const pano = { a: 0, b: 0, faire: 1, bande: 0, melange: 1, fige: null, pret: false };   // a : l'ancien, b : le neuf (affichés) ; faire : celui qu'on peint
  function peindre(lu, n) {
    const f = pano.fige, u = PC.u, c = panos[pano.faire], h = Math.ceil(PH / BANDES); gl.useProgram(PC.p); gl.bindFramebuffer(gl.FRAMEBUFFER, c.f); gl.viewport(0, 0, PW, PH); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, pano.bande * h, PW, h * n); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, tb); gl.uniform1i(u.uBruit3, 0); gl.uniform3fv(u.uSoleil, f.L.soleil); gl.uniform3fv(u.uSoleilC, f.L.couleur); gl.uniform3fv(u.uZenith, f.L.zenith); gl.uniform3fv(u.uHorizon, f.L.horizon); gl.uniform3f(u.uOu, f.oeil[0], Math.min(600, Math.max(2, f.oeil[1])), f.oeil[2]);
    gl.uniform1f(u.uTemps, f.temps); gl.uniform1f(u.uCouvert, f.L.couvert); gl.uniform1f(u.uNuit, f.L.nuit); gl.uniform1f(u.uPluie, f.L.pluie); gl.bindVertexArray(vide); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); pano.bande += n;
    if (pano.bande >= BANDES) { gl.bindTexture(gl.TEXTURE_2D, c.t); gl.generateMipmap(gl.TEXTURE_2D); passe(P.irr, { f: irr.f, w: 6, h: 3 }, { uSrc: c.t }, () => { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, pano.faire, 6, 1); }); gl.disable(gl.SCISSOR_TEST); pano.a = pano.b; pano.b = pano.faire; pano.faire = [0, 1, 2].find((k) => k !== pano.a && k !== pano.b); pano.bande = 0; pano.melange = pano.pret ? 0 : 1; pano.pret = true; pano.fige = null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function ciel(lu, oeil, temps, dt) {
    const saut = pano.pret && pano.dernier && (Math.hypot(...lu.soleil.map((v, i) => v - pano.dernier.soleil[i])) > 0.12 || Math.abs(lu.couvert - pano.dernier.couvert) > 0.25);
    if (!pano.pret || saut) { pano.bande = 0; pano.pret = false; pano.fige = { L: lu, oeil: [...oeil], temps }; pano.dernier = lu; peindre(lu, BANDES); pano.a = pano.b; pano.melange = 1; return; }   // l'heure change d'un coup : tout le ciel, tout de suite
    pano.melange = Math.min(1, pano.melange + dt / 0.9);
    if (pano.bande === 0 && pano.melange < 1) return;
    pano.fige ??= { L: lu, oeil: [...oeil], temps }; pano.dernier = pano.fige.L; peindre(lu, 1);
  }
  return {
    P, tailler, ciel, ms, petit,
    // Les textures communes d'un programme qui se sert du panorama (unités 9 et 10).
    poserCiel(u) { gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, panos[pano.a].t); gl.uniform1i(u.uPanoA, 9); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, panos[pano.b].t); gl.uniform1i(u.uPanoB, 10); gl.uniform1f(u.uPanoM, pano.melange); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, irr.t); gl.uniform1i(u.uIrr, 15); gl.uniform2i(u.uIrrQ, pano.a, pano.b); gl.activeTexture(gl.TEXTURE0); },
    commencer(w, h) { tailler(w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, T.lisse); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); },
    finir({ pres, loin, tanX, tanY, temps, nuit, grain = 0.012, contact = true, masque = false }) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.lisse); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.f); gl.blitFramebuffer(0, 0, L, H, 0, 0, L, H, contact || masque ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false);
      if (contact) { passe(P.ao, T.ao, { uProf: T.scene.prof }, (u) => { gl.uniform4f(u.uCamP, pres, loin, tanX, tanY); gl.uniform2f(u.uPas, 2 / L, 2 / H); }); passe(P.flou, T.ao2, { uSrc: T.ao.t, uProf: T.scene.prof }, (u) => { gl.uniform2f(u.uPas, 2 / L, 2 / H); gl.uniform2f(u.uCamQ, pres, loin); }); } else { gl.bindFramebuffer(gl.FRAMEBUFFER, T.ao2.f); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      let s = T.scene; T.halo.forEach((c, k) => { passe(P.descendre, c, { uSrc: s.t }, (u) => { gl.uniform2f(u.uPas, 1 / s.w, 1 / s.h); gl.uniform1f(u.uPremier, k ? 0 : 1); }); s = c; });
      const maintenant = performance.now(), dt = Math.min(0.5, (maintenant - avant) / 1000); avant = maintenant; const y = yeux[oeilN], z = yeux[1 - oeilN]; passe(P.oeil, z, { uSrc: T.halo.at(-1).t, uAvant: y.t }, (u) => gl.uniform1f(u.uVite, 1 - Math.exp(-dt * 1.6))); oeilN = 1 - oeilN;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let k = T.halo.length - 1; k > 0; k -= 1) passe(P.monter, T.halo[k - 1], { uSrc: T.halo[k].t }, (u) => { gl.uniform2f(u.uPas, 1 / T.halo[k].w, 1 / T.halo[k].h); gl.uniform1f(u.uForce, 0.85); }); gl.disable(gl.BLEND);
      passe(P.final, null, { uScene: T.scene.t, uHalo: T.halo[0].t, uAo: T.ao2.t, uOeil: z.t }, (u) => { gl.uniform1f(u.uTemps, temps); gl.uniform1f(u.uNuit, nuit); gl.uniform1f(u.uGrain, grain); });
      if (masque) passe(P.masque, null, { uProf: T.scene.prof });   // la découpe du ciel, pour les photos du site gl.activeTexture(gl.TEXTURE0); gl.depthMask(true);
    },
  };
}
