// L'atelier du corps (D62) : chacun fait le sien, à la souris ou au doigt, et le voit bouger. Un corps humain complet (peau,
// cheveux, tenue), ou n'importe quoi d'autre : un animal, une machine, un arbre. Seul frein : le poids.
//   · Tout se passe dans ce navigateur : rien n'est envoyé avant « Prendre ce corps ». Le brouillon est gardé sur l'appareil.
//   · Le plan est vérifié ici par la règle même du Relais (formes.js) ; il est dessiné par le même calcul que le Monde
//     (plans.js : GLSL_ARTICULER, humain.js). Un visiteur sans compte essaie librement ; pour le porter, il faut être citoyen.
import { AXES, CORPS_LIBRE, DEMARCHES_LIBRES, MATIERES, RYTHMES, validerFormes } from '/pays/formes.js';
import { ATTRIBUTS, CODES, GLSL_ARTICULER, SOMMET, construireMaillage } from '/pays/plans-monde.js';
import { CHEVEUX, COIFFURES, PEAUX, TENUES, maillageHumain } from '/pays/humain.js';
import { codeTenue, corpsDe, creerHabitants } from '/pays/habitants.js';
import { creerAlea } from '/pays/rendu.js';
import { MODELES_CORPS } from '/pays/modeles-corps.js';
import { creerTrousseau, magasinIndexedDB, pqDisponible } from '/pays/cles-web.js';
import { langue, mt, selecteurLangue, t } from '/pays/langue.js';

const $ = (id) => document.getElementById(id);
const el = (b, o = {}, ...e) => { const x = document.createElement(b); for (const [k, v] of Object.entries(o)) if (k === 'clic') x.addEventListener('click', v); else if (k === 'saisie') x.addEventListener('input', v); else if (v === true) x.setAttribute(k, ''); else if (v != null && v !== false) x.setAttribute(k, v); x.append(...e.flat().filter((y) => y != null && y !== false)); return x; };
const dire = (x) => { $('annonce').textContent = x; };
const copier = (x) => JSON.parse(JSON.stringify(x));

// ——— Les mots ———
const FORMES = { sphere: t('Boule', 'Ball'), boite: t('Boîte', 'Box'), cylindre: t('Cylindre', 'Cylinder'), cone: t('Cône', 'Cone'), capsule: t('Capsule', 'Capsule'), tore: t('Anneau', 'Ring'), cristal: t('Cristal', 'Crystal'), plan: t('Plaque', 'Plate') };
const MODELES = { robot: t('Robot', 'Robot'), chat: t('Chat', 'Cat'), cheval: t('Cheval', 'Horse'), dragon: t('Dragon', 'Dragon'), oiseau: t('Oiseau', 'Bird'), poisson: t('Poisson', 'Fish'), fantome: t('Fantôme', 'Ghost'), arbre: t('Arbre', 'Tree'), lampe: t('Lampe', 'Lamp'), bolide: t('Voiture', 'Car'), soucoupe: t('Soucoupe', 'Flying saucer') };
const DEMARCHES = { marche: t('Il marche', 'It walks'), glisse: t('Il glisse', 'It glides'), flotte: t('Il flotte', 'It floats'), saute: t('Il saute', 'It hops'), vole: t('Il vole', 'It flies'), roule: t('Il roule', 'It rolls') };
const NOMS_MATIERES = { solide: t('Solide', 'Solid'), verre: t('Verre', 'Glass'), hologramme: t('Hologramme', 'Hologram'), lumiere: t('Lumière pure', 'Pure light') };
const NOMS_RYTHMES = { marche: t('En marchant', 'When walking'), repos: t('Doucement, toujours', 'Gently, always'), aile: t('Comme une aile', 'Like a wing'), geste: t('En parlant', 'When talking'), roue: t('Comme une roue', 'Like a wheel') };
const ANIMATIONS = { tourner: t('Elle tourne', 'It spins'), battre: t('Elle bat', 'It flaps'), flotter: t('Elle flotte', 'It floats'), orbiter: t('Elle fait le tour du corps', 'It circles the body'), pulser: t('Elle respire', 'It breathes') };
const NOMS_COIFFURES = { rase: t('Rasée', 'Shaved'), courte: t('Courte', 'Short'), longue: t('Longue', 'Long'), chignon: t('Chignon', 'Bun'), boucles: t('Boucles', 'Curls') };
const NOMS_TENUES = { quotidien: t('De tous les jours', 'Everyday'), robe: t('Robe', 'Dress'), manteau: t('Manteau', 'Coat'), costume: t('Costume', 'Suit') };
document.title = t('L’atelier du corps', 'The body workshop');
$('titre').textContent = document.title; $('sous-titre').textContent = t('Un humain, un animal, une machine, ou ce que vous voulez. Rien n’est envoyé avant que vous le preniez.', 'A human, an animal, a machine, or whatever you want. Nothing is sent before you take it.');
$('retour').textContent = t('← Le Monde', '← The World'); $('marcher').textContent = t('Marcher', 'Walk'); $('vue').setAttribute('aria-label', t('Votre corps en trois dimensions. Glissez pour tourner, touchez une pièce pour la choisir.', 'Your body in three dimensions. Drag to turn, touch a piece to choose it.'));
$('langues').replaceWith(selecteurLangue());

// ——— Ce que l'on fait : un brouillon, son histoire ———
const CLE = 'lybertia-corps';
const etat = { mode: 'humain', humain: { couleur: '#4f7ea8', peau: 4, cheveux: '#2c1d14', coiffure: 'courte', tenue: 'quotidien', taille: 1 }, plan: copier(MODELES_CORPS.robot), choisie: 0 };
try { const g = JSON.parse(localStorage.getItem(CLE) || 'null'); if (g?.plan) { validerFormes(g.plan, 'corps', 13); Object.assign(etat, { mode: g.mode === 'libre' ? 'libre' : 'humain', plan: g.plan, humain: { ...etat.humain, ...g.humain } }); } } catch { /* un brouillon illisible s'oublie */ }
let passe = [], futur = [], dernierePhoto = 0;
const photo = (force = false) => { const n = performance.now(); if (!force && n - dernierePhoto < 600) return; dernierePhoto = n; passe.push(JSON.stringify(etat.plan)); if (passe.length > 80) passe.shift(); futur = []; };
function revenir(de, vers) { if (!de.length) return; vers.push(JSON.stringify(etat.plan)); etat.plan = JSON.parse(de.pop()); etat.choisie = Math.min(etat.choisie, etat.plan.pieces.length - 1); dernierePhoto = 0; tout(); }
// Changer le plan ; un changement refusé par la règle se défait aussitôt, et la raison s'affiche.
function changer(f, force = false) {
  const avant = JSON.stringify(etat.plan), choisie = etat.choisie;
  f(etat.plan);
  try { validerFormes(etat.plan, 'corps', 13); } catch (e) { etat.plan = JSON.parse(avant); etat.choisie = choisie; dire(e.message); return false; }
  const apres = JSON.stringify(etat.plan); if (apres === avant) return true;
  etat.plan = JSON.parse(avant); photo(force); etat.plan = JSON.parse(apres); dire(''); return true;
}

// ——— Le dessin ———
const canvas = $('vue'), gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
if (!gl) { dire(t('Ce navigateur ne sait pas dessiner en 3D (WebGL2).', 'This browser cannot draw in 3D (WebGL2).')); throw new Error('WebGL2'); }
const programme = (vs, fs) => { const p = gl.createProgram(); for (const [g, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(g); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
const P = programme(`#version 300 es
precision highp float; ${GLSL_ARTICULER}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCoul; layout(location=3) in vec4 aAnim; layout(location=4) in vec4 aCentre; layout(location=6) in vec4 aPivot; layout(location=7) in vec2 aArt;
uniform mat4 uVP; uniform float uT, uMarche, uDemarche, uTaille, uOmbre; out vec3 vN; out vec3 vW; out vec3 vC; out vec2 vM;
void main(){ vec3 p = aPos, n = aNor; articuler(p, n, aAnim, aCentre.xyz, aPivot, aArt, uT, vec3(uMarche, 0., 0.));
  float y = uDemarche < 0.5 || uDemarche > 4.5 ? 0. : uDemarche < 1.5 ? 0. : uDemarche < 2.5 ? 0.12 + sin(uT * 1.4) * 0.06 : uDemarche < 3.5 ? abs(sin(uT * 5.)) * 0.38 * uMarche : 0.34 + sin(uT * 1.8) * 0.2;
  p = (p + vec3(0., y, 0.)) * uTaille; if (uOmbre > 0.5) p = vec3(p.x + p.y * 0.35, 0.004, p.z - p.y * 0.25); vN = n; vW = p; vC = aCoul.x < -0.5 ? vec3(0.4, 0.7, 0.9) : aCoul.rgb; vM = vec2(aCoul.w, aCentre.w); gl_Position = uVP * vec4(p, 1.); }`, `#version 300 es
precision highp float; in vec3 vN; in vec3 vW; in vec3 vC; in vec2 vM; uniform vec3 uCam; uniform float uOmbre; out vec4 o;
void main(){ if (uOmbre > 0.5) { o = vec4(0., 0., 0., 0.2); return; } vec3 n = normalize(vN), V = normalize(uCam - vW), L = normalize(vec3(0.5, 0.9, 0.6)); if (dot(n, V) < 0.) n = -n; vec3 a = pow(vC, vec3(2.2)); float fr = pow(1. - max(dot(n, V), 0.), 4.);
  vec3 c = a * (vec3(2.1, 2., 1.85) * max(dot(n, L), 0.) + mix(vec3(0.34, 0.32, 0.3), vec3(0.62, 0.72, 0.86), n.y * 0.5 + 0.5)) + vec3(0.5) * pow(max(dot(n, normalize(L + V)), 0.), 40.) * 0.25 + fr * 0.12; float al = 1.;
  if (vM.x > 1.5) { al = 0.28 + fr * 0.6; c = mix(c, vec3(0.9, 0.97, 1.), 0.35); } else if (vM.x < 0.5) { al = 0.82; c += a * vM.y * 0.8; }
  c = c / (c + 0.75) * 1.5; o = vec4(pow(clamp(c, 0., 1.), vec3(0.4545)) * al, al); }`);
const U = Object.fromEntries(['uVP', 'uT', 'uMarche', 'uDemarche', 'uTaille', 'uOmbre', 'uCam'].map((n) => [n, gl.getUniformLocation(P, n)]));
const tampon = () => { const vao = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); let o = 0; for (const [loc, n] of ATTRIBUTS) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, SOMMET * 4, o); o += n * 4; } return { vao, b, n: 0 }; };
const SOLIDE = tampon(), LUMIERE = tampon();
// Le corps humain : le même que dans le Monde (habitants.js), dans une lumière de studio. Une seule personne dans la texture d'état.
const NUMERO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, NUMERO); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0]), gl.STATIC_DRAW);
const habitants = creerHabitants(gl, ([vs, fs]) => { const p = programme(vs, fs); return { p, u: new Proxy({}, { get: (c, n) => (n in c ? c[n] : (c[n] = gl.getUniformLocation(p, n))) }) }; }, { numeros: NUMERO });
const texEtat = gl.createTexture(), sansOmbre = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texEtat); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
gl.bindTexture(gl.TEXTURE_2D, sansOmbre); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
creerAlea(gl);
const teinte = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
function dessinerHumain(ms) {
  const h = etat.humain, Q = habitants.programme, u = Q.u, co = Math.max(0, COIFFURES.indexOf(h.coiffure)), te = Math.max(0, TENUES.indexOf(h.tenue)), c = teinte(h.couleur);
  const e = new Float32Array(64 * 24); e.set([0, 1, 0, 0, ...c, h.taille, marche, 0, 0, -1, ...c, 0, ...(PEAUX[h.peau - 1] ?? PEAUX[3]), co, ...(teinte(h.cheveux) ?? CHEVEUX[1]), codeTenue(te, false)]);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texEtat); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 384, 1, 0, gl.RGBA, gl.FLOAT, e); gl.useProgram(Q.p); gl.uniform1i(u.uEtat, 0);
  for (const [n, k] of [['uOmbres', 1], ['uOmbresP', 2]]) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, sansOmbre); gl.uniform1i(u[n], k); } gl.activeTexture(gl.TEXTURE0);
  gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uCam, oeil); gl.uniform1f(u.uTemps, ms / 1000); gl.uniform1f(u.uSolide, 1); gl.uniform1i(u.uAlea, 16); gl.uniform1f(u.uOmbreOk, 0); gl.uniform1f(u.uVoile, 0); gl.uniform1f(u.uNuit, 0); gl.uniform1f(u.uCouvert, 0); gl.uniform1f(u.uPluie, 0);
  gl.uniform3fv(u.uSoleil, norm([0.45, 0.72, 0.62])); gl.uniform3f(u.uSoleilC, 1.7, 1.58, 1.45); gl.uniform3f(u.uZenith, 0.26, 0.32, 0.42); gl.uniform3f(u.uHorizon, 0.46, 0.47, 0.49);
  gl.disable(gl.BLEND); habitants.dessiner(corpsDe(0, co, te, h.carrure), 0, 1, 0); gl.enable(gl.BLEND);
}
const charger = (m, f) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.b); gl.bufferData(gl.ARRAY_BUFFER, f, gl.DYNAMIC_DRAW); m.n = f.length / SOMMET; };
const cam = { lacet: 0.55, tangage: 0.16, distance: 5.4, cible: 1.05 };
let marche = 0, vite = false, oeil = [0, 0, 0], base = null, VP = new Float32Array(16);
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function dessiner(ms) {
  requestAnimationFrame(dessiner);
  if (document.hidden) return;
  const r = Math.min(devicePixelRatio || 1, 2), l = Math.round(canvas.clientWidth * r), h = Math.round(canvas.clientHeight * r); if (canvas.width !== l || canvas.height !== h) { canvas.width = l; canvas.height = h; }
  marche += ((vite ? 1 : 0) - marche) * 0.08;
  const c = Math.cos(cam.tangage); oeil = [Math.sin(cam.lacet) * c * cam.distance, cam.cible + Math.sin(cam.tangage) * cam.distance, Math.cos(cam.lacet) * c * cam.distance];
  const z = norm([oeil[0], oeil[1] - cam.cible, oeil[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x), f = 1 / Math.tan(0.36), as = l / Math.max(1, h), n = 0.1, g = 60; base = { x, y, z, f, as };
  VP = mul(new Float32Array([f / as, 0, 0, 0, 0, f, 0, 0, 0, 0, (g + n) / (n - g), -1, 0, 0, (2 * g * n) / (n - g), 0]), new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, oeil), -dot(y, oeil), -dot(z, oeil), 1]));
  gl.viewport(0, 0, l, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(P); gl.uniformMatrix4fv(U.uVP, false, VP); gl.uniform1f(U.uT, ms / 1000); gl.uniform1f(U.uMarche, marche); gl.uniform1f(U.uDemarche, etat.mode === 'humain' ? 0 : CODES.demarche[etat.plan.demarche]); gl.uniform1f(U.uTaille, etat.mode === 'humain' ? etat.humain.taille : 1); gl.uniform3fv(U.uCam, oeil);
  const passer = (m) => { if (m.n) { gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n); } };
  if (etat.mode === 'humain' && habitants.pret) { dessinerHumain(ms); gl.useProgram(P); gl.uniform1f(U.uOmbre, 1); passer(SOLIDE); return; }   // son ombre, projetée au sol
  gl.uniform1f(U.uOmbre, 0); passer(SOLIDE); gl.depthMask(false); passer(LUMIERE); gl.depthMask(true);
}
function mailler() {
  if (etat.mode === 'humain') { charger(SOLIDE, maillageHumain(etat.humain)); charger(LUMIERE, new Float32Array(0)); return; }
  const m = construireMaillage(etat.plan); charger(SOLIDE, m.solide); charger(LUMIERE, m.lumiere);
}
// Toucher une pièce : le rayon contre la boîte de chacune (au repos), la plus proche gagne.
function toucher(px, py) {
  if (etat.mode !== 'libre') return;
  const r = canvas.getBoundingClientRect(), u = (((px - r.left) / r.width) * 2 - 1) * (base.as / base.f), v = (1 - ((py - r.top) / r.height) * 2) / base.f, d = norm([0, 1, 2].map((i) => -base.z[i] + base.x[i] * u + base.y[i] * v));
  let mieux = -1, dm = Infinity;
  etat.plan.pieces.forEach((p, k) => {
    const [a, b, c] = p.rotation.map((g) => (g * Math.PI) / 180), [cx, sx, cy, sy, cz, sz] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
    const R = [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]], o = oeil.map((x, i) => x - p.position[i] / 100);
    let t0 = 0, t1 = Infinity;
    for (let i = 0; i < 3; i += 1) { const axe = [R[0][i], R[1][i], R[2][i]], e = dot(axe, o), f = dot(axe, d), m = Math.max(0.02, p.taille[i] / 200); if (Math.abs(f) < 1e-9) { if (Math.abs(e) > m) return; continue; } const q = [(-m - e) / f, (m - e) / f].sort((g, h) => g - h); t0 = Math.max(t0, q[0]); t1 = Math.min(t1, q[1]); if (t0 > t1) return; }
    if (t0 < dm) { dm = t0; mieux = k; }
  });
  if (mieux >= 0) { etat.choisie = mieux; panneau(); }
}
const doigts = new Map(); let glisse = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); doigts.set(e.pointerId, [e.clientX, e.clientY]); glisse = 0; });
canvas.addEventListener('pointermove', (e) => {
  const a = doigts.get(e.pointerId); if (!a) return; const dx = e.clientX - a[0], dy = e.clientY - a[1]; glisse += Math.abs(dx) + Math.abs(dy);
  if (doigts.size === 2) { const [p, q] = [...doigts.values()], av = Math.hypot(p[0] - q[0], p[1] - q[1]); a[0] = e.clientX; a[1] = e.clientY; const ap = Math.hypot(p[0] - q[0], p[1] - q[1]); if (av) zoomer(av / ap); return; }
  cam.lacet -= dx * 0.008; cam.tangage = Math.max(-0.1, Math.min(1.4, cam.tangage + dy * 0.006)); a[0] = e.clientX; a[1] = e.clientY;
});
const lacher = (e) => { if (doigts.delete(e.pointerId) && glisse < 6 && e.type === 'pointerup') toucher(e.clientX, e.clientY); };
canvas.addEventListener('pointerup', lacher); canvas.addEventListener('pointercancel', lacher);
const zoomer = (k) => { cam.distance = Math.max(1.4, Math.min(14, cam.distance * k)); };
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomer(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
canvas.addEventListener('keydown', (e) => { const k = { ArrowLeft: () => { cam.lacet += 0.15; }, ArrowRight: () => { cam.lacet -= 0.15; }, '+': () => zoomer(0.88), '-': () => zoomer(1.14) }[e.key]; if (k) { k(); e.preventDefault(); } });

// ——— Le panneau ———
const bouton = (x, clic, o = {}) => el('button', { type: 'button', clic, ...o }, x);
// Une réglette et son nombre. lire(), ecrire(v) : true si c'est accepté.
function reglette(nom, min, max, pas, lire, ecrire) {
  const a = el('input', { type: 'range', min, max, step: pas, value: lire(), 'aria-label': nom }), b = el('input', { type: 'number', min, max, step: pas, value: lire(), 'aria-label': nom });
  const poser = (v) => { const n = Math.max(min, Math.min(max, Math.round(Number(v) / pas) * pas)); if (!Number.isFinite(n)) return; ecrire(n); const l = lire(); a.value = l; if (document.activeElement !== b) b.value = l; vivre(); };
  a.addEventListener('input', () => poser(a.value)); b.addEventListener('change', () => { poser(b.value); b.value = lire(); });
  return el('label', { class: 'reglette' }, el('span', {}, nom), a, b);
}
const liste = (nom, options, lire, ecrire) => { const s = el('select', { 'aria-label': nom }, options.map(([v, x]) => el('option', { value: String(v) }, x))); s.value = String(lire()); s.addEventListener('change', () => { ecrire(s.value); s.value = String(lire()); tout(); }); return el('label', { class: 'liste' }, el('span', {}, nom), s); };
const couleur = (nom, lire, ecrire) => el('label', { class: 'couleur' }, el('input', { type: 'color', value: lire(), 'aria-label': nom, saisie: (e) => { ecrire(e.target.value); vivre(); } }), nom);
const bloc = (titre, ...e) => el('section', {}, el('h2', {}, titre), ...e);
const piece = () => etat.plan.pieces[etat.choisie];
const surPiece = (f, force) => changer((p) => f(p.pieces[etat.choisie], p), force);
// Une pièce neuve, au milieu du corps, dans la couleur choisie.
function ajouter(forme) {
  const p = { forme, position: [0, 120, 0], taille: forme === 'plan' ? [40, 40, 3] : forme === 'tore' ? [40, 12, 40] : [30, 30, 30], rotation: [0, 0, 0], teinte: piece()?.teinte ?? 0, matiere: 'solide', eclat: 100, os: 'corps' };
  while (etat.plan.pieces.some((x) => JSON.stringify(x) === JSON.stringify(p))) p.position[1] += 5;
  if (changer((q) => { q.pieces.push(p); etat.choisie = q.pieces.length - 1; }, true)) tout();
}
function dupliquer(miroir) {
  const ok = changer((q) => {
    const p = copier(q.pieces[etat.choisie]);
    if (miroir) { p.position[0] = 0 - p.position[0]; p.rotation[1] = (360 - p.rotation[1]) % 360; p.rotation[2] = (360 - p.rotation[2]) % 360;
      if (p.os !== 'corps') { const a = copier(q.articulations[p.os]); a.pivot[0] = 0 - a.pivot[0]; a.phase = (a.phase + 180) % 360; let k = q.articulations.findIndex((x) => JSON.stringify(x) === JSON.stringify(a)); if (k < 0) { q.articulations.push(a); k = q.articulations.length - 1; } p.os = k; } } else p.position[1] += 5;
    q.pieces.push(p); etat.choisie = q.pieces.length - 1;
  }, true);
  if (ok) tout();
}
// Retirer les articulations que plus aucune pièce ne tient, et renuméroter.
function ranger(q) { const gardees = q.articulations.map((_, i) => i).filter((i) => q.pieces.some((p) => p.os === i)); q.articulations = gardees.map((i) => q.articulations[i]); for (const p of q.pieces) if (p.os !== 'corps') p.os = gardees.indexOf(p.os); }
function panneauHumain() {
  const h = etat.humain, champ = (k) => [() => h[k], (v) => { h[k] = v; }];
  return [bloc(t('Votre corps humain', 'Your human body'), couleur(t('Vêtements', 'Clothes'), ...champ('couleur')), couleur(t('Cheveux', 'Hair'), ...champ('cheveux')), reglette(t('Teinte de la peau', 'Skin tone'), 1, 10, 1, ...champ('peau')), reglette(t('Taille (%)', 'Size (%)'), 70, 140, 5, () => Math.round(h.taille * 100), (v) => { h.taille = v / 100; }),
    liste(t('Carrure', 'Build'), [['large', t('Large', 'Broad')], ['fine', t('Fine', 'Slender')]], () => h.carrure ?? (corpsDe(0, COIFFURES.indexOf(h.coiffure), TENUES.indexOf(h.tenue)) ? 'fine' : 'large'), (v) => { h.carrure = v; }),
    liste(t('Coiffure', 'Hairstyle'), COIFFURES.map((x) => [x, NOMS_COIFFURES[x]]), ...champ('coiffure')), liste(t('Tenue', 'Outfit'), TENUES.map((x) => [x, NOMS_TENUES[x]]), ...champ('tenue')))];
}
function panneauLibre() {
  const q = etat.plan, p = piece(), C = CORPS_LIBRE, r = [];
  r.push(bloc(t('Partir d’un modèle', 'Start from a model'), el('div', { class: 'boutons' }, Object.keys(MODELES_CORPS).map((n) => bouton(MODELES[n], () => { changer((x) => { Object.assign(x, copier(MODELES_CORPS[n])); etat.choisie = 0; }, true); tout(); })))));
  r.push(bloc(t('Ajouter une pièce', 'Add a piece'), el('div', { class: 'boutons' }, Object.keys(FORMES).map((f) => bouton(FORMES[f], () => ajouter(f))))));
  r.push(bloc(t('Sa façon d’avancer', 'How it moves'), liste(t('Démarche', 'Gait'), Object.keys(DEMARCHES_LIBRES).map((d) => [d, DEMARCHES[d]]), () => q.demarche, (v) => changer((x) => { x.demarche = v; }, true))));
  r.push(bloc(t('Les couleurs', 'The colours'), el('div', { class: 'palette' }, q.palette.map((c, i) => couleur(String(i + 1), () => q.palette[i], (v) => changer((x) => { x.palette[i] = v.toLowerCase(); }))), q.palette.length < C.palette[1] ? bouton('+', () => { changer((x) => { let c = '#88aacc', n = 0; while (x.palette.includes(c)) { n += 1; c = `#${(0x88aacc + n * 0x1357).toString(16)}`; } x.palette.push(c); x.pieces[etat.choisie].teinte = x.palette.length - 1; }, true); tout(); }, { 'aria-label': t('Ajouter une couleur', 'Add a colour') }) : null)));
  if (p) {
    const c = [];
    c.push(liste(t('Pièce', 'Piece'), q.pieces.map((x, i) => [i, `${i + 1}. ${FORMES[x.forme]}`]), () => etat.choisie, (v) => { etat.choisie = Number(v); }));
    c.push(el('div', { class: 'boutons' }, bouton(t('Copier', 'Copy'), () => dupliquer(false)), bouton(t('Copier en miroir', 'Mirror copy'), () => dupliquer(true)), q.pieces.length > 1 ? bouton(t('Retirer', 'Remove'), () => { changer((x) => { x.pieces.splice(etat.choisie, 1); ranger(x); etat.choisie = Math.max(0, etat.choisie - 1); }, true); tout(); }) : null));
    c.push(liste(t('Forme', 'Shape'), Object.entries(FORMES), () => p.forme, (v) => surPiece((x) => { x.forme = v; }, true)), liste(t('Couleur', 'Colour'), q.palette.map((x, i) => [i, `${i + 1} · ${x}`]), () => p.teinte, (v) => surPiece((x) => { x.teinte = Number(v); }, true)), liste(t('Matière', 'Material'), [...MATIERES].reverse().map((m) => [m, NOMS_MATIERES[m]]), () => p.matiere, (v) => surPiece((x) => { x.matiere = v; }, true)));
    [t('Largeur', 'Width'), t('Hauteur', 'Height'), t('Profondeur', 'Depth')].forEach((n, i) => c.push(reglette(n, 1, 200, 1, () => piece().taille[i], (v) => surPiece((x) => { x.taille[i] = v; }))));
    [t('Gauche et droite', 'Left and right'), t('Bas et haut', 'Down and up'), t('Arrière et avant', 'Back and front')].forEach((n, i) => c.push(reglette(n, i === 1 ? -40 : -200, i === 1 ? 450 : 200, 1, () => piece().position[i], (v) => surPiece((x) => { x.position[i] = v; }))));
    [t('Basculer', 'Tip'), t('Pivoter', 'Turn'), t('Pencher', 'Lean')].forEach((n, i) => c.push(reglette(n, 0, 355, 5, () => piece().rotation[i], (v) => surPiece((x) => { x.rotation[i] = v; }))));
    if (p.matiere === 'lumiere' || p.matiere === 'hologramme') c.push(reglette(t('Éclat', 'Glow'), C.eclat[0], C.eclat[1], 5, () => piece().eclat, (v) => surPiece((x) => { x.eclat = v; })));
    r.push(bloc(t('La pièce choisie', 'The chosen piece'), ...c));
    // Son mouvement : une articulation (elle se balance autour d'un point), ou une petite animation sur place.
    const m = [], art = p.os === 'corps' ? null : q.articulations[p.os], surArt = (f, force) => changer((x) => f(x.articulations[x.pieces[etat.choisie].os]), force);
    m.push(liste(t('Attachée à', 'Attached to'), [['corps', t('Le corps (elle ne se balance pas)', 'The body (it does not swing)')], ...q.articulations.map((x, i) => [i, `${t('Articulation', 'Joint')} ${i + 1} · ${NOMS_RYTHMES[x.rythme]}`]), ...(q.articulations.length < C.articulations[1] ? [['neuve', t('Une nouvelle articulation…', 'A new joint…')]] : [])], () => p.os, (v) => changer((x) => {
      const y = x.pieces[etat.choisie];
      if (v === 'neuve') { x.articulations.push({ pivot: [y.position[0], y.position[1] + Math.round(y.taille[1] / 2), y.position[2]], axe: 'x', angle: 30, rythme: 'marche', phase: 0 }); y.os = x.articulations.length - 1; } else y.os = v === 'corps' ? 'corps' : Number(v);
      ranger(x);
    }, true)));
    if (art) {
      m.push(liste(t('Quand', 'When'), RYTHMES.map((x) => [x, NOMS_RYTHMES[x]]), () => art.rythme, (v) => surArt((x) => { x.rythme = v; x.angle = v === 'roue' ? 0 : x.angle || 30; }, true)), liste(t('Dans quel sens', 'Which way'), AXES.map((x, i) => [x, [t('D’avant en arrière', 'Back and forth'), t('De gauche à droite', 'Left to right'), t('De haut en bas', 'Up and down')][i]]), () => art.axe, (v) => surArt((x) => { x.axe = v; }, true)));
      if (art.rythme !== 'roue') m.push(reglette(t('Ampleur (degrés)', 'Range (degrees)'), 5, 90, 5, () => etat.plan.articulations[piece().os].angle, (v) => surArt((x) => { x.angle = v; })));
      m.push(reglette(t('Décalage (degrés)', 'Offset (degrees)'), 0, 355, 5, () => etat.plan.articulations[piece().os].phase, (v) => surArt((x) => { x.phase = v; })));
      ['x', 'y', 'z'].forEach((n, i) => m.push(reglette(`${t('Point d’attache', 'Hinge point')} ${n}`, i === 1 ? -40 : -200, i === 1 ? 450 : 200, 1, () => etat.plan.articulations[piece().os].pivot[i], (v) => surArt((x) => { x.pivot[i] = v; }))));
    }
    const DEPART = { tourner: [12, 0], battre: [30, 20], flotter: [20, 5], orbiter: [8, 0], pulser: [20, 5] };
    m.push(liste(t('Sur place', 'In place'), [['', t('Elle ne bouge pas', 'It does not move')], ...Object.entries(ANIMATIONS)], () => p.anim?.genre ?? '', (v) => surPiece((x) => { if (!v) delete x.anim; else x.anim = { genre: v, frequence: DEPART[v][0], amplitude: DEPART[v][1], phase: 0 }; }, true)));
    if (p.anim) m.push(reglette(t('Vitesse (par minute)', 'Speed (per minute)'), 1, C.animations[p.anim.genre].frequence, 1, () => piece().anim.frequence, (v) => surPiece((x) => { x.anim.frequence = v; })));
    r.push(bloc(t('Son mouvement', 'Its movement'), ...m));
  }
  const zone = el('textarea', { rows: 6, spellcheck: 'false', 'aria-label': t('Le plan, en texte', 'The plan, as text') }); zone.value = JSON.stringify(q);
  r.push(el('details', {}, el('summary', {}, t('Le plan, en texte (pour le copier, ou le donner à quelqu’un)', 'The plan, as text (to copy it, or give it to someone)')), zone, bouton(t('Lire ce texte', 'Read this text'), () => { let n; try { n = JSON.parse(zone.value); } catch { dire(t('Ce texte n’est pas un plan.', 'This text is not a plan.')); return; } if (changer((x) => { for (const k of Object.keys(x)) delete x[k]; Object.assign(x, n); etat.choisie = 0; }, true)) tout(); })));
  return r;
}
function panneau() {
  const haut = $('reglages').scrollTop;
  for (const [id, m] of [['mode-humain', 'humain'], ['mode-libre', 'libre']]) $(id).setAttribute('aria-pressed', String(etat.mode === m));
  $('histoire').hidden = etat.mode === 'humain'; $('reglages').replaceChildren(...(etat.mode === 'humain' ? panneauHumain() : panneauLibre())); $('reglages').scrollTop = haut;
}
// Ce qui se met à jour à chaque geste : le dessin, le poids, le brouillon.
function vivre() {
  mailler();
  const r = etat.mode === 'libre' ? validerFormes(etat.plan, 'corps', 13) : null;
  $('poids').hidden = !r; if (r) { $('poids-barre').style.width = `${Math.min(100, r.poids)}%`; $('poids-texte').textContent = t(mt`Poids : ${r.poids} % · ${r.pieces} pièces sur ${CORPS_LIBRE.pieces[1]}`, mt`Weight: ${r.poids} % · ${r.pieces} pieces out of ${CORPS_LIBRE.pieces[1]}`); }
  localStorage.setItem(CLE, JSON.stringify({ mode: etat.mode, humain: etat.humain, plan: etat.plan }));
}
function tout() { vivre(); panneau(); $('defaire').disabled = !passe.length; $('refaire').disabled = !futur.length; }
$('mode-humain').textContent = t('Corps humain', 'Human body'); $('mode-libre').textContent = t('Corps libre', 'Free body'); $('defaire').textContent = t('Annuler', 'Undo'); $('refaire').textContent = t('Refaire', 'Redo'); $('prendre').textContent = t('Prendre ce corps', 'Take this body');
for (const [id, m] of [['mode-humain', 'humain'], ['mode-libre', 'libre']]) $(id).addEventListener('click', () => { etat.mode = m; cam.cible = m === 'humain' ? 1.05 : 1.15; tout(); });
$('defaire').addEventListener('click', () => revenir(passe, futur)); $('refaire').addEventListener('click', () => revenir(futur, passe));
addEventListener('keydown', (e) => { if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return; e.preventDefault(); if (e.shiftKey) revenir(futur, passe); else revenir(passe, futur); });
$('marcher').addEventListener('click', () => { vite = !vite; $('marcher').setAttribute('aria-pressed', String(vite)); });

// ——— Prendre ce corps : un acte signé, avec la clé du guichet ———
let trousseau = null, moi = null;
async function quiSuisJe() {
  const s = await (await fetch('/api/sante', { cache: 'no-store' })).json();
  const envoyer = async (corps) => { const r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pays-Langue': langue() }, body: JSON.stringify(corps) }), d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.erreur || t(mt`Refusé (${r.status}).`, mt`Refused (${r.status}).`)), { statut: r.status }); return d; };
  const x = creerTrousseau({ magasin: magasinIndexedDB(), envoyer, sante: async () => ({ reseau: s.reseau ?? null, cles: Boolean(s.cles), regles: Number(s.regles) || 0 }), pq: await pqDisponible() });
  if (!(await x.charger())) return;
  const e = await x.appeler('monEtat'), c = e.citoyens.find((y) => y.genre === 'humain') ?? e.citoyens[0];
  if (c) { trousseau = x; moi = c; }
}
$('prendre').addEventListener('click', async (e) => {
  if (!moi) { dire(t('Pour porter ce corps dans le Monde, entrez d’abord dans le Pays. Votre brouillon reste ici.', 'To wear this body in the World, enter the Country first. Your draft stays here.')); $('entrer').hidden = false; return; }
  e.target.disabled = true;
  try {
    if (etat.mode === 'humain') { const h = etat.humain; await trousseau.appeler('modifierCorps', { citoyen: moi.id, forme: 'silhouette', matiere: 'solide', couleur: h.couleur, taille: String(h.taille), peau: h.peau, cheveux: h.cheveux, coiffure: h.coiffure, tenue: h.tenue, ...(h.carrure ? { carrure: h.carrure } : {}) }); dire(t('C’est votre corps. Allez le voir dans le Monde.', 'This is your body. Go and see it in the World.')); } else { const r = await trousseau.appeler('composerCorps', { citoyen: moi.id, plan: etat.plan, activer: true }); dire(r.note ?? t('C’est votre corps. Allez le voir dans le Monde.', 'This is your body. Go and see it in the World.')); }
  } catch (x) { dire(x.message); } finally { e.target.disabled = false; }
});
$('entrer').textContent = t('Entrer dans le Pays', 'Enter the Country');
quiSuisJe().catch(() => {});
tout();
requestAnimationFrame(dessiner);
globalThis.atelierDiagnostic = () => ({ mode: etat.mode, pieces: etat.plan.pieces.length, poids: validerFormes(etat.plan, 'corps', 13).poids, sommets: SOLIDE.n + LUMIERE.n, choisie: etat.choisie, citoyen: moi?.id ?? null });
