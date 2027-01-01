// L'audit de décembre, le premier soir de qui entre par la page (constats CLES-28 et CLES-29) : la phrase de secours survit à un onglet
// rechargé, chiffrée, jusqu'à ce que deux de ses mots soient retapés ; et un hoquet du réseau n'efface plus une identité que le pays a
// inscrite. La vraie page et ses scripts, dans un navigateur en petit (tests/audit14-cles-navigateur.js), devant un vrai pays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { lirePhrase } from '../src/signature-pq.js';
import { pays } from './audit14-cles-banc.js';
import { attendre, ouvrirPage, soumettre, vraiFetch } from './audit14-cles-navigateur.js';

let P;
test.before(async () => { P = await pays({ site: {} }); });
test.after(async () => { await P.s.fermer(); });

const carte = (p, titre) => p.document.querySelectorAll('section').find((x) => x.querySelector('h2')?.textContent === titre) ?? null;
const PHRASE = { fr: 'Votre phrase de secours', en: 'Your recovery phrase' };
const laPhrase = (p, l = 'fr') => carte(p, PHRASE[l])?.querySelector('code')?.textContent ?? null;
const message = (p) => p.$('message').textContent;
const magasin = (bases) => bases.get('pays')?.get('trousseau') ?? new Map();
const remplir = async (p, titre, valeurs) => { const f = carte(p, titre).querySelector('form'); for (const [k, v] of Object.entries(valeurs)) f.elements[k].value = v; p.$('message').textContent = ''; await soumettre(f); await attendre(() => message(p), 20_000); };
const creer = async (p, pseudo) => { await attendre(() => carte(p, 'Créer votre identité')); await remplir(p, 'Créer votre identité', { pseudo }); };
const inscriptions = (pseudo) => { let n = 0; for (let d = 0; ;) { const l = P.s.relais.lireJournal(d); if (!l.length) return n; for (const a of l) { d = a.id; const c = typeof a.contenu === 'string' ? JSON.parse(a.contenu) : a.contenu; if (c?.action === 'inscrire' && c.corps?.pseudo === pseudo) n += 1; } } };
const quitter = async (p) => (await p.fenetre.emettre('beforeunload')).defaultPrevented;
// Les deux mots que la carte demande, d'après son texte (« Retapez le mot n° 4 »).
const demandes = (p) => [...carte(p, PHRASE.fr).textContent.matchAll(/mot n° (\d+)/g)].map((m) => Number(m[1]) - 1);
const enClair = (x, phrase) => { const t = typeof x === 'string' ? x : inspect(x, { depth: null, maxStringLength: null, maxArrayLength: null, showHidden: true }), mots = phrase.split(' '); return mots.some((_, i) => i < 16 && t.includes(mots.slice(i, i + 3).join(' '))); };
// Tous les octets rangés : la phrase n'y est pas non plus sous une autre forme lisible (utf8 de la phrase, graine brute).
function octets(x, vus = new Set(), l = []) {
  if (!x || typeof x !== 'object' || vus.has(x)) return l;
  vus.add(x);
  if (x instanceof ArrayBuffer) l.push(Buffer.from(x)); else if (ArrayBuffer.isView(x)) l.push(Buffer.from(x.buffer, x.byteOffset, x.byteLength));
  else for (const v of x instanceof Map ? x.values() : Object.values(x)) octets(v, vus, l);
  return l;
}

test('CLES-28 : l’onglet rechargé, la langue changée : les mêmes 18 mots reviennent, jusqu’à ce que deux soient retapés ; ensuite, plus rien', async () => {
  const bases = new Map(); let p = await ouvrirPage(P.base, '/pays/entrer', { bases });
  await attendre(() => carte(p, 'Créer votre identité')); assert.equal(await quitter(p), false, 'rien à perdre : la page ne retient personne');
  await creer(p, 'Lea'); assert.match(message(p), /^Identité créée\./);
  const phrase = laPhrase(p), mots = phrase.split(' '), id = lirePhrase(phrase), [a, b] = demandes(p); assert.equal(mots.length, 18);
  assert.equal(await quitter(p), true, 'en quittant, la page demande');
  const dit = () => carte(p, 'Votre identité').textContent;
  assert.ok(!/notée sur papier/.test(dit()), 'la page n’affirme pas ce qu’elle ne sait pas'); assert.match(dit(), /pas encore confirmée/);

  // Rouverte dans une autre langue, sur le même appareil : la même carte, les mêmes mots, les mêmes deux rangs.
  let q = await ouvrirPage(P.base, '/pays/entrer', { bases, langue: 'en' }); await attendre(() => carte(q, PHRASE.en));
  assert.equal(laPhrase(q, 'en'), phrase); assert.match(carte(q, PHRASE.en).textContent, new RegExp(`word no\\. ${a + 1} again.*word no\\. ${b + 1} again`, 's')); assert.equal(await quitter(q), true);

  // Le secret n'est en clair nulle part : ni dans le stockage, ni dans une adresse, ni dans une requête, ni au journal, ni dans ce que le pays garde.
  const garde = magasin(bases).get('phrase'); assert.ok(garde, 'gardée dans l’appareil');
  assert.equal(garde.cle.extractable, false); await assert.rejects(crypto.subtle.exportKey('raw', garde.cle));
  const graine = Buffer.from(id.graine, 'base64url'), brut = octets(bases); assert.ok(brut.length >= 2);
  for (const o of brut) { assert.ok(!o.includes(graine), 'la graine brute'); assert.ok(!o.includes(mots.slice(0, 2).join(' ')), 'la phrase en octets'); }
  for (const [ou, x] of [['le magasin', bases], ['localStorage', [...p.stock, ...q.stock]], ['ce qui est parti', [...p.partis, ...p.natifs, ...q.partis, ...q.natifs]], ['l’adresse', [p.adresse, q.adresse, location.href]], ['le journal', JSON.stringify(P.s.relais.lireJournal(0))]]) { assert.ok(!enClair(x, phrase), ou); assert.ok(!inspect(x, { depth: null, maxStringLength: null }).includes(id.graine), `${ou} : la graine`); }

  // Deux mots faux : elle reste, à l'écran comme dans l'appareil.
  p = await ouvrirPage(P.base, '/pays/entrer', { bases }); await attendre(() => laPhrase(p));
  await remplir(p, PHRASE.fr, { mot1: mots[a], mot2: 'zut' }); assert.match(message(p), /ne sont pas ceux de votre phrase/);
  assert.equal(laPhrase(p), phrase); assert.ok(magasin(bases).has('phrase'));
  // Deux mots bons : l'entrée disparaît, l'identité reste, la page ne retient plus personne.
  await remplir(p, PHRASE.fr, { mot1: ` ${mots[a].toUpperCase()} `, mot2: mots[b] }); assert.match(message(p), /^Phrase confirmée/);
  assert.equal(laPhrase(p), null); assert.deepEqual([...magasin(bases).keys()].sort(), ['identite', 'reseau']); assert.equal(await quitter(p), false); assert.match(dit(), /notée sur papier/);
  q = await ouvrirPage(P.base, '/pays/entrer', { bases }); await attendre(() => carte(q, 'Votre identité'));
  assert.equal(laPhrase(q), null); assert.ok(!enClair(q.texte(), phrase)); assert.equal(await quitter(q), false);
  assert.ok(![...p.partis, ...q.partis].some((x) => enClair(x, phrase) || x.corps.includes(id.graine)));
});

test('CLES-28 : partir sans avoir confirmé se dit, et efface tout ; un navigateur qui ne sait pas la garder le dit aussitôt', async () => {
  const bases = new Map(), p = await ouvrirPage(P.base, '/pays/entrer', { bases }); await creer(p, 'Mia'); const phrase = laPhrase(p);
  p.reponse = false; await p.bouton('Partir de cet appareil').click();
  assert.match(p.questions.at(-1), /jamais confirmé/); assert.equal(laPhrase(p), phrase, 'elle a dit non : rien ne change'); assert.ok(magasin(bases).has('phrase'));
  p.reponse = true; await p.bouton('Partir de cet appareil').click(); await attendre(() => carte(p, 'Créer votre identité'));
  assert.deepEqual([...magasin(bases).keys()], ['reseau']); assert.equal(await quitter(p), false);
  // Une identité neuve ensuite : la phrase gardée est la sienne.
  await creer(p, 'Mia2'); assert.notEqual(laPhrase(p), phrase); const deux = laPhrase(p);
  const q = await ouvrirPage(P.base, '/pays/entrer', { bases }); await attendre(() => laPhrase(q)); assert.equal(laPhrase(q), deux);

  // Un magasin qui perd en silence ce qu'on lui confie (Safari l'a fait pour une clé) : la carte le dit, et l'ouverture suivante aussi.
  const perd = new Map([['pays', new Map([['trousseau', new (class extends Map { set(k, v) { return super.set(k, k === 'phrase' && v.cle ? { ...v, cle: null } : v); } })()]])]]);
  const r = await ouvrirPage(P.base, '/pays/entrer', { bases: perd }); await creer(r, 'Noa');
  assert.match(carte(r, PHRASE.fr).textContent, /ne peut pas la garder.*sans quitter cette page/s); assert.ok(!enClair(perd, laPhrase(r)));
  const s = await ouvrirPage(P.base, '/pays/entrer', { bases: perd }); await attendre(() => carte(s, 'Votre identité'));
  assert.match(s.texte(), /jamais confirmé .*ne peut plus vous la montrer/); assert.match(carte(s, 'Votre identité').textContent, /pas encore confirmée/);
  await s.bouton('J’ai ma phrase sur papier').click(); await attendre(() => !/ne peut plus vous la montrer/.test(s.texte())); assert.ok(!perd.get('pays').get('trousseau').has('phrase'));
});

// Des pannes entre la page et le vrai serveur : la réponse à l'inscription se perd (le pays, lui, a inscrit), ou la lecture d'après échoue.
const action = (o) => { try { const c = JSON.parse(o.body); return (c.enveloppe ?? c).action; } catch { return null; } };
test('CLES-29 : la réponse perdue, la lecture suivante en panne : l’identité et sa phrase restent, une seule inscription', async () => {
  const json = (o, status) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } }), html = (status) => new Response('<h1>Oups</h1>', { status, headers: { 'Content-Type': 'text/html' } });
  const cas = {
    Max: async (u, o) => { if (action(o) === 'inscrire') { await vraiFetch(u, o); throw new TypeError('Failed to fetch'); } },   // coupée après l'inscription
    Zoe: (() => { let fait = false, panne = 1; return async (u, o) => { if (action(o) === 'inscrire') { const r = await vraiFetch(u, o); fait = r.ok; return r; } if (fait && u.pathname === '/pays/donnees' && panne > 0) { panne -= 1; return json({ erreur: 'Le serveur est chargé.' }, 503); } }; })(),
    Ugo: async (u, o) => { if (action(o) === 'inscrire') { await vraiFetch(u, o); return html(502); } },   // un relais au milieu
    Eli: async (u, o) => { if (action(o) === 'inscrire') { await vraiFetch(u, o); return vraiFetch(u, o); } },   // un relais qui poste deux fois : « déjà reçue » n'est pas un refus de l'inscription
  };
  for (const [nom, surFetch] of Object.entries(cas)) {
    const bases = new Map(), p = await ouvrirPage(P.base, '/pays/entrer', { bases, surFetch }); await creer(p, nom);
    assert.match(message(p), /^Identité créée\./, nom); assert.equal(laPhrase(p)?.split(' ').length, 18, nom); assert.ok(magasin(bases).has('identite') && magasin(bases).has('phrase'), nom);
    assert.equal(carte(p, 'Cette identité n’est pas inscrite ici'), null, nom); assert.equal(inscriptions(nom), 1, nom);
    const q = await ouvrirPage(P.base, '/pays/entrer', { bases }); await attendre(() => laPhrase(q)); assert.equal(laPhrase(q), laPhrase(p), nom); assert.ok(carte(q, 'Devenir citoyen'), nom);
  }
});

test('CLES-29 : l’inscription n’est pas arrivée : on garde tout, et « Réessayer » renvoie la même identité ; un vrai refus, lui, oublie tout', async () => {
  // Rien n'arrive au pays, et rien n'en revient ; dans chaque langue, un rechargement montre encore la phrase et l'inscription à refaire.
  const bases = new Map(); let coupe = true;
  const p = await ouvrirPage(P.base, '/pays/entrer', { bases, surFetch: async (u, o) => { if (coupe && u.pathname === '/api' && o.body) throw new TypeError('Failed to fetch'); } });
  await creer(p, 'Ivo'); assert.doesNotMatch(message(p), /Failed to fetch/); assert.match(message(p), /gardée ici/); const phrase = laPhrase(p); assert.equal(phrase.split(' ').length, 18);
  const id = magasin(bases).get('identite').publique; assert.equal(inscriptions('Ivo'), 0);
  for (const langue of ['fr', 'en']) { const q = await ouvrirPage(P.base, '/pays/entrer', { bases, langue }); await attendre(() => laPhrase(q, langue)); assert.equal(laPhrase(q, langue), phrase); assert.ok(carte(q, langue === 'fr' ? 'Cette identité n’est pas inscrite ici' : 'This identity is not registered here'), langue); }
  const r = await ouvrirPage(P.base, '/pays/entrer', { bases, surFetch: async (u, o) => { if (coupe && action(o) === 'inscrire') return new Response(JSON.stringify({ erreur: 'Trop d’inscriptions depuis votre adresse, ou dans tout le Pays cette heure : réessayez dans une heure.' }), { status: 429 }); } });
  await attendre(() => carte(r, 'Cette identité n’est pas inscrite ici')); await remplir(r, 'Cette identité n’est pas inscrite ici', { pseudo: 'Ivo' });
  assert.match(message(r), /réessayez dans une heure/); assert.equal(laPhrase(r), phrase);
  coupe = false; const c = carte(r, 'Votre inscription n’est pas terminée'); assert.ok(c); assert.equal(c.querySelector('form').elements.pseudo.value, 'Ivo'); assert.ok(r.bouton('Réessayer', c));
  await remplir(r, 'Votre inscription n’est pas terminée', {}); await attendre(() => carte(r, 'Devenir citoyen'));
  assert.equal(magasin(bases).get('identite').publique, id, 'la même identité'); assert.equal(laPhrase(r), phrase); assert.equal(inscriptions('Ivo'), 1);

  // Le pays refuse vraiment (un pseudonyme déjà pris) : rien n'a été inscrit, tout est oublié ; la personne corrige et recommence.
  const b2 = new Map(), s = await ouvrirPage(P.base, '/pays/entrer', { bases: b2 }); await creer(s, 'Ivo');
  assert.match(message(s), /déjà pris/); assert.equal(laPhrase(s), null); assert.deepEqual([...magasin(b2).keys()], ['reseau']); assert.ok(carte(s, 'Créer votre identité')); assert.equal(await quitter(s), false);
  await creer(s, 'Ora'); assert.equal(laPhrase(s).split(' ').length, 18); assert.equal(inscriptions('Ora'), 1);
});
