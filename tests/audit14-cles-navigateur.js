// Un navigateur en petit, pour essayer nos pages sans navigateur (tests/audit14-cles*.test.js) : un DOM réduit à ce qu'elles emploient,
// IndexedDB en mémoire, et l'envoi d'un formulaire comme un navigateur le ferait. Les pages et leurs scripts sont les vrais : la page vient
// du serveur de l'essai, ses scripts sont lus à leurs adresses servies (src/fichiers-servis.json). Une page à la fois : ce sont des globales.
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { FICHIERS_SERVIS } from '../src/fichiers-servis.js';

export const vraiFetch = globalThis.fetch;   // pour l'essai lui-même : celui de la page porte ses pannes
const RACINE = new URL('../', import.meta.url), vraiTour = globalThis.setInterval;
// Le serveur de l'essai vit dans le même processus : ses minuteries et ses requêtes à lui restent les vraies.
const vraiDigest = globalThis.crypto.subtle.digest;
const duServeur = () => { const l = new Error().stack.split('\n').slice(1).find((x) => !x.includes('audit14-cles-navigateur.js')) ?? ''; return l.includes('/src/') && !/[?&]page=\d+/.test(l); };
const SERVIS = new Map([...FICHIERS_SERVIS.guichet, FICHIERS_SERVIS.monde.script, ...FICHIERS_SERVIS.monde.modules]);
// Chaque page a ses propres modules (« ?page=n » suit tous ses imports), comme dans un vrai navigateur.
registerHooks({ resolve(x, contexte, suite) {
  const n = /[?&]page=(\d+)/.exec(x)?.[1] ?? /[?&]page=(\d+)/.exec(contexte.parentURL ?? '')?.[1], nu = x.replace(/[?&]page=\d+$/, '');
  if (!n || !(nu.startsWith('/') || nu.startsWith('.'))) return suite(x, contexte);
  const u = SERVIS.has(nu) ? new URL(SERVIS.get(nu), RACINE) : new URL(nu, contexte.parentURL);
  return { url: `${u.origin === 'null' ? `file://${u.pathname}` : u.href.split('?')[0]}?page=${n}`, shortCircuit: true, format: 'module' };
} });

// ——— Un DOM en petit ———
const choix = (s) => s.split(',').map((x) => x.trim().split(/\s+/).map((m) => ({ balise: /^[a-z][a-z0-9]*/i.exec(m)?.[0].toUpperCase() ?? null, reste: [...m.matchAll(/#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]|:(checked)/g)] })));
const convient = (e, m) => (!m.balise || e.tagName === m.balise) && m.reste.every(([, id, classe, attribut, valeur, coche]) => (id ? e.id === id : classe ? e.className.split(/\s+/).includes(classe) : attribut ? e.attributs.has(attribut) && (valeur === undefined || e.attributs.get(attribut) === valeur) : coche ? e.checked : true));
class Texte { constructor(t) { this.nodeType = 3; this.textContent = String(t); this.parent = null; } remove() { this.parent?.ote(this); } }
export class Element {
  constructor(nom) { Object.assign(this, { nodeType: 1, tagName: nom.toUpperCase(), attributs: new Map(), childNodes: [], parent: null, ecoute: {}, dataset: {}, style: { setProperty() {} }, scrollTop: 0, scrollHeight: 0, saisie: undefined }); }
  setAttribute(k, v) { this.attributs.set(k, String(v)); if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v); }
  getAttribute(k) { return this.attributs.get(k) ?? null; }
  removeAttribute(k) { this.attributs.delete(k); }
  ote(x) { this.childNodes = this.childNodes.filter((y) => y !== x); x.parent = null; }
  append(...l) { for (const x of l) { const n = x?.nodeType ? x : new Texte(x); n.parent?.ote(n); n.parent = this; this.childNodes.push(n); } }
  replaceChildren(...l) { for (const x of this.childNodes) x.parent = null; this.childNodes = []; this.append(...l); }
  before(...l) { const p = this.parent; for (const x of l) { const n = x?.nodeType ? x : new Texte(x); n.parent?.ote(n); n.parent = p; p.childNodes.splice(p.childNodes.indexOf(this), 0, n); } }
  insertBefore(x, ref) { if (ref) ref.before(x); else this.append(x); return x; }
  replaceWith(...l) { const p = this.parent; this.before(...l); p.ote(this); }
  remove() { this.parent?.ote(this); }
  get parentElement() { return this.parent; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get nextElementSibling() { const l = this.parent?.children ?? []; return l[l.indexOf(this) + 1] ?? null; }
  get children() { return this.childNodes.filter((x) => x.nodeType === 1); }
  contains(x) { for (let y = x; y; y = y.parent) if (y === this) return true; return false; }
  get textContent() { return this.childNodes.map((x) => x.textContent).join(''); }
  set textContent(t) { this.replaceChildren(...(String(t ?? '') ? [String(t)] : [])); }
  tous() { return this.children.flatMap((x) => [x, ...x.tous()]); }
  querySelectorAll(s) { const l = choix(s); return this.tous().filter((e) => l.some((m) => { if (!convient(e, m.at(-1))) return false; let i = m.length - 2; for (let y = e.parent; y && i >= 0; y = y.parent) if (y.tagName && convient(y, m[i])) i -= 1; return i < 0; })); }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  closest(s) { const l = choix(s); for (let y = this; y; y = y.parent) if (y.tagName && l.some((m) => m.length === 1 && convient(y, m[0]))) return y; return null; }
  dispatchEvent(e) { this.emettre(e.type); return true; }
  addEventListener(n, f) { (this.ecoute[n] ??= []).push(f); }
  // Un événement : rend ce qui a été annulé, et la fin de ce que les écouteurs ont lancé (pour l'attendre).
  async emettre(n, plus = {}) { const e = { type: n, target: this, currentTarget: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...plus }; await Promise.all((this.ecoute[n] ?? []).map((f) => f(e))); return e; }
  get classList() { const l = () => this.className.split(/\s+/).filter(Boolean), mettre = (x) => { this.className = x.join(' '); }; return { contains: (c) => l().includes(c), add: (...c) => mettre([...new Set([...l(), ...c])]), remove: (...c) => mettre(l().filter((x) => !c.includes(x))), toggle: (c, f = !l().includes(c)) => { mettre(f ? [...new Set([...l(), c])] : l().filter((x) => x !== c)); return f; } }; }
  get className() { return this.attributs.get('class') ?? ''; }
  set className(v) { this.setAttribute('class', v); }
  get value() {
    if (this.saisie !== undefined) return this.saisie;
    if (this.tagName === 'TEXTAREA') return this.textContent;
    if (this.tagName === 'OPTION') return this.attributs.get('value') ?? this.textContent;
    if (this.tagName === 'SELECT') { const o = this.querySelectorAll('option'); return (o.find((x) => x.selected) ?? o[0])?.value ?? ''; }
    return this.attributs.get('value') ?? '';
  }
  set value(v) { this.saisie = String(v ?? ''); }
  // Ce que le champ valait au départ (src/guichet/saisies.js y voit si quelque chose est entamé).
  get defaultValue() { return this.tagName === 'TEXTAREA' ? this.textContent : this.attributs.get('value') ?? ''; }
  get options() { return this.querySelectorAll('option'); }
  get defaultSelected() { return this.attributs.has('selected'); }
  get selectedIndex() { return this.options.findIndex((x) => x.value === this.value); }
  get defaultChecked() { return this.attributs.has('checked'); }
  get checked() { return this.coche ?? this.attributs.has('checked'); }
  set checked(v) { this.coche = Boolean(v); }
  get elements() { const l = this.querySelectorAll('input,textarea,select,button'); return new Proxy(l, { get: (a, k) => (k in a ? a[k] : a.find((x) => x.getAttribute('name') === k || x.id === k)) }); }
  reset() { for (const x of this.querySelectorAll('input,textarea,select')) { x.saisie = undefined; x.coche = undefined; } }
  focus() { globalThis.document.activeElement = this; }
  blur() { globalThis.document.activeElement = globalThis.document.body; }
  // form.submit() : part tel quel, sans l'événement « submit ». Ce que le navigateur enverrait : envoiNatif.
  submit() { return envoiNatif(this); }
  async click() { if (this.disabled) return; await this.emettre('click'); const f = this.tagName === 'BUTTON' && (this.getAttribute('type') ?? 'submit') === 'submit' ? this.formulaire() : null; if (f) await soumettre(f); }
  formulaire() { for (let y = this.parent; y; y = y.parent) if (y.tagName === 'FORM') return y; return null; }
}
for (const a of ['disabled', 'hidden', 'required', 'selected']) Object.defineProperty(Element.prototype, a, { get() { return this.attributs.has(a); }, set(v) { if (v) this.attributs.set(a, ''); else this.attributs.delete(a); } });
for (const a of ['id', 'name', 'type', 'href', 'lang', 'dir', 'title', 'method', 'action', 'placeholder']) Object.defineProperty(Element.prototype, a, { get() { return this.attributs.get(a) ?? ''; }, set(v) { this.attributs.set(a, String(v)); } });

// Un formulaire envoyé par le navigateur lui-même (sans script, ou form.submit()) : ce qu'il poste, noté dans « natifs ».
let ici = null;
const champs = (f) => f.querySelectorAll('input,textarea,select').filter((x) => x.name && !x.disabled && (x.type !== 'radio' || x.checked)).map((x) => [x.name, x.value]);
async function envoiNatif(f) {
  const methode = (f.getAttribute('method') ?? 'get').toLowerCase();
  if (methode === 'dialog') return null;   // hors d'une boîte de dialogue : rien ne part, rien ne se passe
  const corps = new URLSearchParams(champs(f)).toString(), adresse = new URL(f.getAttribute('action') || ici.adresse, ici.adresse);
  ici.natifs.push({ methode, adresse: adresse.pathname, corps });
  if (methode !== 'post') return null;
  return vraiFetch(adresse, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: corps }).catch(() => null);
}
// Envoyer un formulaire comme une personne : un bouton éteint n'envoie rien (ni la touche Entrée) ; sinon « submit », puis l'envoi natif s'il n'est pas annulé.
export async function soumettre(f) {
  const b = f.querySelectorAll('button').find((x) => (x.getAttribute('type') ?? 'submit') === 'submit');
  if (b?.disabled) return { eteint: true };
  const e = await f.emettre('submit');
  return e.defaultPrevented ? { page: true } : { natif: await envoiNatif(f) };
}

// ——— La page servie : son HTML devient des éléments ———
const VIDES = new Set(['meta', 'link', 'input', 'br', 'img', 'hr', 'source']);
const clair = (t) => t.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, x) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' })[x]);
// script : le navigateur permet-il les scripts ? (oui : ce qu'il y a dans <noscript> n'est pas dans la page)
export function lireHtml(html, { script = true } = {}) {
  const racine = new Element('document'), pile = [racine];
  let t = html.replace(/<!--[\s\S]*?-->|<!doctype[^>]*>/gi, '');
  if (script) t = t.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '');
  for (const m of t.matchAll(/<(script|style)([^>]*)>([\s\S]*?)<\/\1>|<(\/?)([a-z][a-z0-9-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|([^<]+)/gi)) {
    const haut = pile.at(-1), poser = (nom, attributs) => { const e = new Element(nom); for (const a of (attributs ?? '').matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) e.setAttribute(a[1].toLowerCase(), clair(a[2] ?? a[3] ?? a[4] ?? '')); haut.append(e); return e; };
    if (m[1]) poser(m[1], m[2]).textContent = m[3];
    else if (m[7] !== undefined) haut.append(clair(m[7]));
    else if (m[4]) { const i = pile.findLastIndex((e) => e.tagName === m[5].toUpperCase()); if (i > 0) pile.length = i; }
    else { const e = poser(m[5], m[6]); if (!VIDES.has(m[5].toLowerCase())) pile.push(e); }
  }
  return racine;
}

// ——— Le navigateur ———
// IndexedDB en mémoire : ce que src/guichet/cles-web.js et src/monde/monde.js en emploient. bases : gardé d'une page à l'autre (même appareil).
const indexedDbEn = (bases) => ({ open(nom) {
  const r = {};
  setTimeout(() => {
    const neuve = !bases.has(nom); if (neuve) bases.set(nom, new Map());
    const magasins = bases.get(nom);
    r.result = { close() {}, createObjectStore: (n) => { magasins.set(n, new Map()); }, transaction: (n) => {
      const m = magasins.get(n), x = { objectStore: () => ({ get: (k) => ({ result: m.get(k) }), put: (v, k) => { m.set(k, v); return {}; }, delete: (k) => { m.delete(k); return {}; } }) };
      setTimeout(() => x.oncomplete?.(), 0); return x;
    } };
    if (neuve) r.onupgradeneeded?.();
    r.onsuccess?.();
  }, 0);
  return r;
} });
class Formulaire { constructor(f) { this.l = champs(f); } entries() { return this.l; } [Symbol.iterator]() { return this.l[Symbol.iterator](); } }
let numero = 0;
// Ouvrir une page du serveur « base ». langue : celle qu'on a choisie ; script : permis ou non ; bases : la mémoire de l'appareil ; surFetch(url,
// options) : une réponse à la place du réseau (ou rien). Rend le document, ce qui est parti (partis : { adresse, corps } ; natifs : les
// formulaires envoyés par le navigateur), dire() : le message de la page, tours : les minuteries (setInterval), jamais lancées d'elles-mêmes.
export async function ouvrirPage(base, chemin, { langue = 'fr', script = true, bases = new Map(), surFetch = null, html = null } = {}) {
  const adresse = new URL(chemin, base), stock = new Map([['pays-langue', langue]]);
  const doc = lireHtml(html ?? await (await vraiFetch(adresse)).text(), { script });
  const p = { adresse: adresse.href, partis: [], natifs: [], tours: [], bases, stock, n: (numero += 1) };
  ici = p;
  const corps = doc.querySelector('body') ?? doc;
  const document = Object.assign(doc, { body: corps, documentElement: doc.querySelector('html') ?? doc, activeElement: corps, hidden: false, cookie: '', createElement: (n) => new Element(n), createTextNode: (t) => new Texte(t), getElementById: (id) => doc.tous().find((x) => x.id === id) ?? null });
  const mettre = (o) => { for (const [k, v] of Object.entries(o)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  mettre({ document, location: { href: adresse.href, origin: adresse.origin, pathname: adresse.pathname, search: adresse.search, hash: adresse.hash, reload() { p.rechargee = true; }, replace(x) { p.partiVers = x; } },
    localStorage: { getItem: (k) => stock.get(k) ?? null, setItem: (k, v) => { stock.set(k, String(v)); }, removeItem: (k) => { stock.delete(k); } }, indexedDB: indexedDbEn(bases), FormData: Formulaire, confirm: (t) => { (p.questions ??= []).push(t); return p.reponse ?? true; },
    setInterval: (f, ms, ...x) => { if (duServeur()) return vraiTour(f, ms, ...x); p.tours.push({ f, ms }); return p.tours.length; }, requestAnimationFrame: () => 0,
    fetch: async (u, o = {}) => { if (duServeur()) return vraiFetch(u, o); const x = new URL(String(u), adresse); if (o.body !== undefined) p.partis.push({ adresse: x.pathname, corps: String(o.body) }); return (await surFetch?.(x, o)) ?? vraiFetch(x, o); } });
  // Ce que la page écoute sur la fenêtre (« beforeunload »…) : p.fenetre.emettre('beforeunload') dit si elle demande avant de partir.
  p.fenetre = new Element('window'); mettre({ window: globalThis, addEventListener: (n, f) => p.fenetre.addEventListener(n, f), removeEventListener: (n, f) => { p.fenetre.ecoute[n] = (p.fenetre.ecoute[n] ?? []).filter((x) => x !== f); } });
  // Le même SHA-256, sans passer 65 000 fois par la file de WebCrypto (la preuve de travail d'un message au créateur) : une seconde au lieu de dix.
  globalThis.crypto.subtle.digest = function digest(a, d) { return a === 'SHA-256' ? Promise.resolve(Uint8Array.from(createHash('sha256').update(new Uint8Array(d.buffer ?? d, d.byteOffset ?? 0, d.byteLength)).digest()).buffer) : vraiDigest.call(this, a, d); };
  p.document = document; p.$ = (id) => document.getElementById(id); p.texte = () => corps.textContent.replace(/\s+/g, ' ');
  p.bouton = (nom, dans = corps) => dans.querySelectorAll('button').find((b) => b.textContent.trim() === nom) ?? null;
  p.modules = {};
  if (script) for (const s of doc.querySelectorAll('script')) { const src = s.getAttribute('src'); if (s.getAttribute('type') === 'module' && src && SERVIS.has(src)) p.modules[src] = await import(`${src}?page=${p.n}`); }
  return p;
}
// Un module servi, dans la page ouverte en dernier (pour une page dont on n'ouvre qu'un morceau, comme le panneau du Monde).
export const module = (p, adresse) => import(`${adresse}?page=${p.n}`);
// 45 s au plus : sur une machine très chargée, une page met plus de huit secondes à s'afficher ; sinon, on n'attend que le nécessaire.
export const attendre = async (f, ms = 45_000) => { for (const fin = Date.now() + ms; Date.now() < fin;) { const r = await f(); if (r) return r; await new Promise((ok) => setTimeout(ok, 15)); } throw new Error(`rien au bout de ${ms} ms : ${f}`); };
