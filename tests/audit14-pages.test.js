// Huitième audit, les pages : ce que quelqu'un écrit au guichet survit quand la page se redessine (src/guichet/saisies.js).
// Un petit arbre d'éléments remplace le navigateur : seulement ce que le module lit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { enCours, entame, poserCartes } from '../src/guichet/saisies.js';

class E {
  constructor(nom, attributs = {}, ...enfants) {
    this.tagName = nom.toUpperCase(); this.id = ''; this.dataset = {}; this.children = []; this.parent = null; this.recus = []; this.quitte = 0;
    if (nom === 'input') { this.type = 'text'; this.checked = false; this.defaultChecked = false; }
    if (nom === 'textarea') this.type = 'textarea';
    if (nom === 'details') this.open = false;
    Object.assign(this, attributs);
    if (['input', 'textarea'].includes(nom)) { this.value ??= ''; this.defaultValue = this.value; this.defaultChecked = this.checked; }
    for (const e of enfants.flat()) if (typeof e === 'string') this.texte = (this.texte ?? '') + e; else { this.children.push(e); e.parent = this; }
  }
  get textContent() { return (this.texte ?? '') + this.children.map((c) => c.textContent).join(''); }
  get firstElementChild() { return this.children[0] ?? null; }
  get nextElementSibling() { const l = this.parent.children; return l[l.indexOf(this) + 1] ?? null; }
  tous() { return this.children.flatMap((c) => [c, ...c.tous()]); }
  est(s) { return s === 'button[type=submit]' ? this.tagName === 'BUTTON' && this.type === 'submit' : this.tagName === s.toUpperCase(); }
  querySelectorAll(s) { const l = s.split(',').map((x) => x.trim()); return this.tous().filter((e) => l.some((x) => e.est(x))); }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  closest(s) { for (let e = this; e; e = e.parent) if (e.est(s)) return e; return null; }
  contains(e) { return e === this || this.tous().includes(e); }
  remove() { this.quitte += 1; this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  insertBefore(e, ici) { if (e.parent) e.remove(); this.children.splice(ici ? this.children.indexOf(ici) : this.children.length, 0, e); e.parent = this; }
  dispatchEvent(e) { this.recus.push(e.type); return true; }
}
const e = (nom, attributs, ...enfants) => new E(nom, attributs, ...enfants);
const champ = (name, value = '') => e('input', { name, value });
const envoi = (texte) => e('button', { type: 'submit' }, texte);
const choix = (name, ...valeurs) => { const s = e('select', { name, type: 'select-one', multiple: false }); s.options = valeurs.map((v, i) => ({ value: v, defaultSelected: i === 0 })); s.selectedIndex = 0; return s; };
const votes = (n) => e('section', {}, e('h2', {}, 'Les votes'), e('p', {}, `${n} votes`), e('form', {}, champ('titre'), champ('texte'), envoi('Proposer')), e('form', {}, champ('mot'), envoi('Chercher')));
const marche = (n) => e('section', {}, e('h2', {}, 'Le marché'), e('p', {}, `${n} offres`));
const payer = () => e('section', {}, e('h2', {}, 'Payer'), e('form', {}, champ('vers'), envoi('Payer')));

test('un champ est entamé quand il a changé depuis que la page l’a posé', () => {
  const t = champ('a', 'départ'); assert.equal(entame(t), false); t.value = 'autre'; assert.equal(entame(t), true); t.value = 'départ'; assert.equal(entame(t), false);
  const c = e('input', { name: 'c', type: 'checkbox', checked: true }); assert.equal(entame(c), false); c.checked = false; assert.equal(entame(c), true);
  const s = choix('s', 'x', 'y'); assert.equal(entame(s), false); s.selectedIndex = 1; assert.equal(entame(s), true);
  const b = envoi('Envoyer'); assert.equal(entame(b), false);
  const f = champ('f'); f.value = 'un message'; f.dataset.garde = 'brouillons'; assert.equal(entame(f), false, 'ce texte est déjà gardé ailleurs');
});

test('la carte où l’on écrit reste, sans jamais quitter la page ; les autres se mettent à jour ; elle dit qu’il y a du nouveau', () => {
  const page = e('main', {}, marche(1), votes(1), payer()), carte = page.children[1], tape = carte.querySelectorAll('input');
  tape[0].value = 'Une école'; tape[1].value = 'Pour tous.';
  const nouveaux = [];
  const n = poserCartes(page, [e('p', {}, 'résumé'), marche(2), votes(2), e('section', {}, e('h2', {}, 'La terre')), payer()], { nouveau: (v) => nouveaux.push(v) });
  assert.equal(n, 1); assert.deepEqual(nouveaux, [carte]);
  assert.equal(carte.quitte, 0, 'elle garde le curseur');
  assert.deepEqual(page.children.map((c) => c.querySelector('h2')?.textContent ?? 'p'), ['p', 'Le marché', 'Les votes', 'La terre', 'Payer']);
  assert.equal(page.children[2], carte); assert.equal(tape[0].value, 'Une école');
  assert.match(page.children[1].textContent, /2 offres/);
  // Rien d'entamé, mais le curseur est dans un champ : elle reste aussi. Vidée, et le curseur ailleurs : elle se refait.
  const p = page.children[4], vers = p.querySelector('input');
  poserCartes(page, [votes(3), payer()], { actif: vers }); assert.equal(page.children[1], p);
  tape[0].value = ''; tape[1].value = '';
  poserCartes(page, [votes(4), payer()]);
  assert.notEqual(page.children[0], carte); assert.match(page.children[0].textContent, /4 votes/); assert.notEqual(page.children[1], p);
});

test('après un geste, sa carte se refait : le formulaire envoyé est vide, les autres gardent leur texte', () => {
  const page = e('main', {}, votes(1), payer()), [proposer, chercher] = page.children[0].querySelectorAll('form');
  proposer.children[0].value = 'Une école'; chercher.children[0].value = 'pont';
  page.children[1].querySelector('input').value = 'essai1abc';
  poserCartes(page, [votes(2), payer()], { fini: proposer.querySelector('button[type=submit]') });
  const [p2, c2] = page.children[0].querySelectorAll('form');
  assert.match(page.children[0].textContent, /2 votes/);
  assert.equal(p2.children[0].value, ''); assert.equal(c2.children[0].value, 'pont'); assert.deepEqual(c2.children[0].recus, ['input']);
  assert.equal(page.children[1].querySelector('input').value, 'essai1abc', 'l’autre carte n’a pas bougé');
});

test('dans une liste, un texte ne passe jamais à une autre ligne ; un autre citoyen ne garde rien', () => {
  const ligne = (n) => e('li', {}, `commande ${n}`, e('form', {}, champ('livraison'), envoi('Livrer')));
  const carte = (...n) => e('section', {}, e('h2', {}, 'Le marché'), e('button', { type: 'button' }, 'Retirer'), n.map(ligne));
  const page = e('main', {}, carte(12)), bouton = page.children[0].children[1];
  page.children[0].querySelector('input').value = 'Voici le travail de la 12.';
  poserCartes(page, [carte(13)], { fini: bouton });
  assert.equal(page.children[0].querySelector('input').value, '');
  page.children[0].querySelector('input').value = 'encore';
  assert.equal(enCours(page.children[0]), true);
  poserCartes(page, [carte(13)], { tout: true });
  assert.equal(page.children[0].querySelector('input').value, '');
});

test('un passage déplié le reste', () => {
  const carte = (n) => e('section', {}, e('h2', {}, 'Devenir citoyen'), e('p', {}, String(n)), e('details', {}, e('summary', {}, 'Lire la constitution')), e('details', {}, e('summary', {}, 'Plus')));
  const page = e('main', {}, carte(1));
  page.children[0].querySelectorAll('details')[0].open = true;
  poserCartes(page, [carte(2)]);
  assert.match(page.children[0].textContent, /2/);
  assert.deepEqual(page.children[0].querySelectorAll('details').map((d) => d.open), [true, false]);
});

test('le guichet s’en sert partout : aucune carte ne se refait sans dire quel geste l’a voulu', () => {
  const g = readFileSync(new URL('../src/guichet/guichet.js', import.meta.url), 'utf8');
  assert.match(g, /poserCartes\(page, blocs\.filter\(Boolean\)/);
  assert.match(g, /enfants\.flat\(Infinity\)/, 'une liste dans une liste reste des champs, pas « [object HTMLLabelElement] »');
  assert.equal([...g.matchAll(/await charger\(true\);/g)].length, 1, 'seule l’ouverture de la page');
});

test('une adresse qui n’existe pas : une page pour un navigateur, dans sa langue ; du JSON pour un programme ; un signe dans l’onglet', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path'), { servirRelais } = await import('../src/serveur.js');
  const dossier = mkdtempSync(join(tmpdir(), 'audit14-pages-')), s = await servirRelais({ port: 0, dossier, genese: null });
  try {
    const lire = async (chemin, tete = {}) => { const r = await fetch(`http://127.0.0.1:${s.port}${chemin}`, { headers: tete }); return { r, texte: await r.text() }; };
    const page = await lire('/nulle-part?x=<b>', { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'fr' });
    assert.equal(page.r.status, 404); assert.match(page.r.headers.get('content-type'), /text\/html/);
    assert.match(page.texte, /Cette page n’existe pas/); assert.match(page.texte, /<html lang="fr"/); assert.doesNotMatch(page.texte, /nulle-part|x=/);
    const en = await lire('/nowhere', { Accept: 'text/html', 'Accept-Language': 'en' });
    assert.equal(en.r.status, 404); assert.match(en.texte, /This page does not exist/); assert.match(en.texte, /href="\/en"/);
    for (const chemin of ['/nulle-part', '/api/rien']) { const j = await lire(chemin, { Accept: chemin === '/api/rien' ? 'text/html' : '*/*' }); assert.equal(j.r.status, 404); assert.deepEqual(JSON.parse(j.texte), { erreur: 'Introuvable.' }); }
    assert.match((await lire('/robots.txt')).texte, /^User-agent: \*\nAllow: \/\n\nSitemap: http:\/\/127\.0\.0\.1:\d+\/sitemap\.xml\n$/);   // D131
    const icone = await lire('/images/icone.webp'); assert.equal(icone.r.status, 200); assert.equal(icone.r.headers.get('content-type'), 'image/webp');
    for (const chemin of ['/', '/pays', '/pays/entrer', '/pays/monde', '/pays/atelier', '/pays/vue-ia']) assert.match((await lire(chemin, { Accept: 'text/html', 'Accept-Language': 'fr' })).texte, /<link rel="icon" href="\/images\/icone\.webp"/, chemin);
    assert.equal((await lire('/pays/saisies.js')).r.status, 200);
  } finally { await s.fermer?.(); rmSync(dossier, { recursive: true, force: true }); }
});
