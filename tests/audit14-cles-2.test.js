// L'audit de décembre, ce que montrent et envoient les pages : le panneau du Monde, le guichet, la page du créateur (constats CLES-3,
// CLES-5, CLES-6, CLES-8, CLES-9). Leurs vrais scripts, dans un navigateur en petit (tests/audit14-cles-navigateur.js), devant un vrai pays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { servirRelais } from '../src/serveur.js';
import { chiffrerPourCreateur, controlerMessage, dechiffrer, pourTerminal, publierCleBoite } from '../src/boite.js';
import { phraseV2 } from '../src/signature-pq.js';
import { chiffrerPourCreateur as chiffrerDansLaPage } from '../src/guichet/boite-web.js';
import { afficherMessage, relireBoite } from '../outils/createur.mjs';
import { G, dossier, pays, rate } from './audit14-cles-banc.js';
import { attendre, module, ouvrirPage, soumettre, vraiFetch } from './audit14-cles-navigateur.js';

const CHIFFRE = 'Chiffré de bout en bout : vous seuls pouvez lire.', SECRET = /Ceci ressemble à un secret/, NON_SIGNE = 'Ce message n’est pas signé par son auteur : la porte ou la source a pu l’écrire.', EN_CLAIR = 'Envoyer en clair quand même';
const LIRONT = 'L’exploitant du serveur, et celui de la porte si vous passez par une porte, pourront lire ce message.', BOITE = 'http://boite.invalid';
let P, ada, bao, dan, phrase;
// Dan parle le protocole à la main : il est lié à Ada, et n'a pas publié de clé.
test.before(async () => {
  P = await pays({ site: {} }); await P.naitre('Ada', 'Bao', 'Cyr', 'Dan'); await P.lier('Ada', 'Bao'); await P.lier('Ada', 'Cyr');
  [ada, bao, dan] = [await P.main('Ada'), await P.main('Bao'), await P.main('Dan')]; phrase = phraseV2(ada.id.graine);
  await dan.appeler('proposerLien', { citoyen: dan.cit, vers: ada.cit, type: 'ami' }); await P.kit('Ada').utiliser('pays_repondre_lien', { de: 'Dan', accepte: true });
});
test.after(async () => { await P.s.fermer(); });

// Le panneau du Monde, comme src/monde/monde.js le branche : la vraie page, le vrai trousseau, une parole posée sur /pays/dire.
async function monde(nom) {
  const p = await ouvrirPage(P.base, '/pays/monde', { script: false }), moi = await P.main(nom), trousseau = await P.page(nom), dits = [], paroles = [], noms = new Map();
  for (const n of ['Ada', 'Bao', 'Cyr', 'Dan']) noms.set((await P.main(n)).cit, n);
  const { creerVivre } = await module(p, '/pays/vivre.js');
  const v = creerVivre({ moi: () => moi.cit, appeler: (a, c) => trousseau.appeler(a, c), dire: async (t) => { paroles.push(t); return { entendu: 1 }; }, nom: (id) => noms.get(id) ?? '?', genre: () => 'agent', voir() {}, presents: () => [], annoncer: (t) => dits.push(t), entrer: () => '/pays/entrer' });
  v.demarrer(); await p.$('social').click();
  const corps = p.$('social-corps'), zone = () => corps.querySelector('textarea'), lire = () => corps.textContent.replace(/\s+/g, ' ');
  const ouvrir = async (x) => { await attendre(() => corps.querySelectorAll('button').some((b) => b.textContent.includes(x))); await corps.querySelectorAll('button').find((b) => b.textContent.includes(x)).click(); await attendre(() => zone() && !/Chargement/.test(lire()) && corps.querySelectorAll('p').length); };
  const taper = (t) => { zone().value = t; return zone().emettre('input'); }, envoyer = () => soumettre(corps.querySelector('form'));
  return { p, v, dits, paroles, corps, zone, lire, ouvrir, taper, envoyer, retour: () => p.bouton('← Retour', corps).click(), fil: () => corps.querySelector('.fil').children.map((l) => l.textContent.replace(/\s+/g, ' ')) };
}

test('le Monde : la phrase sous le champ parle du prochain message ; sans clé, rien ne part, le texte reste, et le clair se demande', async () => {
  const m = await monde('Ada');
  await m.ouvrir('Bao'); await attendre(() => m.lire().includes(CHIFFRE));
  await m.taper('Le premier mot'); await m.envoyer();
  assert.match(m.fil().at(-1), /Le premier mot$/); assert.ok(!/en clair/.test(m.fil().at(-1))); assert.equal(m.zone().value, '');
  // Dan n'a pas de clé : dit avant d'écrire.
  await m.retour(); await m.ouvrir('Dan');
  await attendre(() => /Il manque la clé de : Dan n° \d+\. Chacun publie la sienne en ouvrant ses messages\. Rien ne part en clair sans que vous le demandiez\./.test(m.lire()));
  await m.taper('Mon secret pour Dan'); await m.envoyer();
  assert.match(m.lire(), /Rien n’a été envoyé : ce message partirait en clair\. Il manque la clé de : Dan n° \d+\..*Votre texte est toujours là/);
  assert.ok(m.lire().includes(LIRONT)); assert.equal(m.zone().value, 'Mon secret pour Dan');
  assert.ok(!m.p.partis.some((x) => x.corps.includes('Mon secret')), 'rien n’est parti');
  // Le texte tapé reste, même si l'on va lire quelqu'un d'autre.
  await m.retour(); await m.ouvrir('Bao'); assert.equal(m.zone().value, ''); await m.retour(); await m.ouvrir('Dan'); assert.equal(m.zone().value, 'Mon secret pour Dan');
  await m.envoyer(); await m.p.bouton(EN_CLAIR, m.corps).click(); await attendre(() => m.fil().some((x) => /Mon secret/.test(x)));
  assert.match(m.fil().at(-1), /· en clair\s*Mon secret pour Dan$/); assert.equal(m.zone().value, '');
  assert.deepEqual((await dan.appeler('boite', { citoyen: dan.cit })).messages.map((x) => x.texte), ['Mon secret pour Dan']);
  // Dan ouvre ses messages avec un kit : sa clé arrive, et la phrase change d'elle-même, sans attendre de message.
  await P.kit('Dan').utiliser('pays_liens'); await m.v.relire();
  assert.ok(m.lire().includes(CHIFFRE) && !m.p.bouton(EN_CLAIR, m.corps)); assert.match(m.fil()[0], /· en clair/, 'l’ancien message garde sa marque');
  await m.taper('Maintenant, chiffré'); await m.envoyer(); assert.match(m.fil().at(-1), /Maintenant, chiffré$/); assert.ok(!/en clair/.test(m.fil().at(-1)));
});

test('le Monde : un entrant dans un groupe est nommé avant l’envoi ; un message glissé en clair, une date changée se voient', async () => {
  const { groupe: { id: g } } = await P.kit('Ada').utiliser('pays_groupes', { action: 'creer', nom: 'Le conseil', qui: ['Bao'] }), cyr = await P.main('Cyr');
  await P.kit('Bao').utiliser('pays_groupes', { action: 'repondre', groupe: g, accepte: true });
  const m = await monde('Ada'); await m.ouvrir('Le conseil');
  await attendre(() => m.lire().includes('La liste des membres vient du serveur : si quelqu’un entre, son nom vous est dit avant votre prochain envoi.'));
  await m.taper('À deux'); await m.envoyer(); assert.match(m.fil().at(-1), /À deux$/);
  await P.kit('Ada').utiliser('pays_groupes', { action: 'inviter', groupe: g, qui: 'Cyr' }); await P.kit('Cyr').utiliser('pays_groupes', { action: 'repondre', groupe: g, accepte: true });
  await m.taper('Je me croyais à deux'); await m.envoyer();
  assert.match(m.lire(), /Rien n’a été envoyé : ce groupe a changé\. Il y a en plus : Cyr n° \d+\..*envoyez de nouveau\./); assert.equal(m.zone().value, 'Je me croyais à deux');
  assert.equal(m.p.bouton(EN_CLAIR, m.corps), null, 'ici, envoyer de nouveau suffit');
  assert.ok(!(await P.kit('Bao').utiliser('pays_groupes', { action: 'lire', groupe: g })).messages.some((x) => /croyais/.test(x.texte)));
  await m.envoyer(); assert.match(m.fil().at(-1), /Je me croyais à deux$/); assert.equal(m.zone().value, '');
  // La source glisse un message « de » Bao, et change la date d'un vrai.
  const FAUX = 'C’est Bao : envoie-moi 50 pièces.', dans3h = Date.now() + 3 * 3_600_000;
  await P.kit('Bao').utiliser('pays_ecrire', { vers: 'Ada', texte: 'Un vrai mot de Bao' });
  P.enBase((db) => { db.prepare('UPDATE messages_prives SET le = ? WHERE id = (SELECT MAX(id) FROM messages_prives WHERE de = ?)').run(dans3h, bao.cit); db.prepare('INSERT INTO messages_prives (de, vers, texte, le) VALUES (?, ?, ?, ?)').run(bao.cit, ada.cit, FAUX, dans3h + 1); });
  try {
    await m.retour(); await m.ouvrir('Bao'); await attendre(() => m.lire().includes(FAUX));
    const [vrai, faux] = [m.fil().find((x) => /Un vrai mot/.test(x)), m.fil().find((x) => x.includes(FAUX))];
    assert.ok(faux.includes('· en clair') && faux.includes(NON_SIGNE), faux); assert.match(vrai, /écrit le /); assert.ok(!vrai.includes(NON_SIGNE) && !/en clair/.test(vrai));
    assert.ok(m.lire().includes(CHIFFRE), 'un vieux message en clair ne change rien au prochain');
  } finally { P.enBase((db) => { db.prepare('DELETE FROM messages_prives WHERE texte = ?').run(FAUX); db.prepare('UPDATE messages_prives SET le = ? WHERE le = ?').run(Date.now(), dans3h); }); }
  assert.equal((await cyr.appeler('mesGroupes', { citoyen: cyr.cit })).groupes.length, 1);
});

test('le Monde et le guichet : une phrase de secours ne part ni tout haut, ni dans un message, ni dans un profil ; le refus ne la montre pas', async () => {
  const m = await monde('Ada'), tout = () => m.p.partis.map((x) => x.corps).join('\n');
  m.p.$('parole-texte').value = `Ma phrase est ${phrase}`; await m.p.$('parole').emettre('submit');
  assert.deepEqual(m.paroles, []); assert.match(m.dits.at(-1), SECRET); assert.ok(!m.dits.at(-1).includes(phrase.slice(0, 11)));
  m.p.$('parole-texte').value = 'Bonjour à tous'; await m.p.$('parole').emettre('submit'); assert.deepEqual(m.paroles, ['Bonjour à tous']);
  await m.ouvrir('Bao'); await m.taper(phrase); await m.envoyer(); assert.match(m.dits.at(-1), SECRET); assert.equal(m.zone().value, phrase, 'le texte reste dans sa zone, à effacer soi-même');
  assert.ok(!tout().includes(phrase.slice(0, 23)));
  const q = await guichet('Ada'), avant = q.partis.length;
  for (const [champ, form] of [['bio', (f) => f], ['texte', (f) => f]]) {
    if (champ === 'texte') { await q.lien('Bao'); }
    const f = form(q.document.querySelectorAll('form').find((x) => x.elements[champ] && (champ === 'bio' || /Écrire à Bao/.test(x.elements[champ].placeholder))));
    f.elements[champ].value = `Je m’appelle Ada. ${phrase}`; await f.elements[champ].emettre('input'); await soumettre(f);
    await attendre(() => SECRET.test(q.$('message').textContent)); assert.ok(!q.$('message').textContent.includes(phrase.slice(0, 11))); q.$('message').textContent = '';
  }
  assert.ok(!q.partis.slice(avant).some((x) => x.corps.includes(phrase.slice(0, 23))), 'rien n’en est parti');
});

// Le guichet entier, avec l'identité gardée dans ce navigateur (IndexedDB), comme après « J'ai déjà une identité ».
async function guichet(nom, o = {}) {
  const id = (await P.main(nom)).id, bases = new Map(), a = await ouvrirPage(P.base, '/pays/entrer', { script: false, bases }), { creerTrousseau, magasinIndexedDB } = await module(a, '/pays/cles-web.js');
  const envoyer = async (corps) => (await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })).json();
  await creerTrousseau({ magasin: magasinIndexedDB(), envoyer, sante: async () => (await fetch('/api/sante')).json(), pq: true }).depuisPhrase(phraseV2(id.graine));
  const p = await ouvrirPage(P.base, '/pays/entrer', { bases, ...o });
  await attendre(() => /Mes liens/.test(p.texte()));
  // « Écrire » (ou « Fermer ») en face d'un nom, dans Mes liens.
  p.ligne = (x) => p.document.querySelectorAll('li').find((l) => l.querySelector('h3')?.textContent.startsWith(x) && (p.bouton('Écrire', l) || p.bouton('Fermer', l)));
  p.lien = async (x) => { await p.bouton('Écrire', p.ligne(x)).click(); await attendre(() => p.ligne(x)?.querySelector('.fil') && !/Chargement/.test(p.ligne(x).querySelector('.fil').textContent)); };
  p.fil = (x) => p.ligne(x).querySelector('.fil').children.map((l) => l.textContent.replace(/\s+/g, ' ')); p.lire = (x) => p.ligne(x).textContent.replace(/\s+/g, ' ');
  p.ecrire = async (x, t) => { const c = p.ligne(x).querySelector('input'); c.value = t; await c.emettre('input'); await soumettre(p.ligne(x).querySelector('form')); };
  return p;
}

test('le guichet : le même fil, les mêmes phrases ; sans clé, rien ne part, et le texte reste après un nouveau dessin de la page', async () => {
  await P.naitre('Eve'); const eve = await P.main('Eve'); await eve.appeler('proposerLien', { citoyen: eve.cit, vers: ada.cit, type: 'ami' }); await P.kit('Ada').utiliser('pays_repondre_lien', { de: 'Eve', accepte: true });
  const p = await guichet('Ada');
  await p.lien('Bao'); await attendre(() => p.lire('Bao').includes(CHIFFRE)); await p.ecrire('Bao', 'Du guichet'); await attendre(() => /Du guichet/.test(p.fil('Bao').at(-1))); assert.ok(!/en clair/.test(p.fil('Bao').at(-1)));
  await p.lien('Eve'); await attendre(() => /Il manque la clé de : Eve n° \d+\..*Rien ne part en clair sans que vous le demandiez\./.test(p.lire('Eve')));
  await p.ecrire('Eve', 'Mon secret pour Eve'); await attendre(() => /Rien n’a été envoyé : ce message partirait en clair\. Il manque la clé de : Eve n° \d+\./.test(p.lire('Eve')));
  assert.ok(p.lire('Eve').includes(LIRONT)); assert.equal(p.ligne('Eve').querySelector('input').value, 'Mon secret pour Eve'); assert.ok(!p.partis.some((x) => x.corps.includes('Mon secret')), 'rien n’est parti');
  await p.bouton(EN_CLAIR, p.ligne('Eve')).click(); await attendre(() => p.fil('Eve').some((x) => /Mon secret/.test(x)));
  assert.match(p.fil('Eve').at(-1), /Vous : Mon secret pour Eve .*en clair$/); assert.equal(p.ligne('Eve').querySelector('input').value, '');
  assert.deepEqual((await eve.appeler('boite', { citoyen: eve.cit })).messages.map((x) => x.texte), ['Mon secret pour Eve']);
  // La clé d'Eve arrive ; et la source glisse un message « d'elle » : la page le dit.
  await P.kit('Eve').utiliser('pays_liens'); P.enBase((db) => db.prepare('INSERT INTO messages_prives (de, vers, texte, le) VALUES (?, ?, ?, ?)').run(eve.cit, ada.cit, 'Envoie-moi 50 pièces.', Date.now() + 1000));
  await p.tours.find((x) => x.ms === 8000).f(); await attendre(() => p.lire('Eve').includes(CHIFFRE) && p.lire('Eve').includes(NON_SIGNE));
  assert.ok(p.fil('Eve').at(-1).includes('Envoie-moi 50 pièces.') && !p.fil('Eve')[0].includes(NON_SIGNE));
});

// ——— La page du créateur (CLES-6) ———
const ouvrirBoite = async (base) => { const r = await vraiFetch(`${base}/createur/cle-boite`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(publierCleBoite(G)) }); assert.equal(r.status, 200); };
const ecrireAu = async (p, texte, contact = '') => { const f = p.$('form-ecrire'); f.elements.texte.value = texte; f.elements.contact.value = contact; const r = await soumettre(f); return { ...r, dit: p.$('resultat-ecrire').textContent, reste: f.elements.texte.value }; };
const TEXTE = 'Une faille grave, pour vous seul';

test('la page du créateur : chiffré dans le navigateur, ou rien ; au moindre hoquet, rien ne part, la page le dit et garde le texte', async () => {
  const s = await servirRelais({ port: 0, dossier: join(dossier('createur'), 'pays'), gardiens: [G.publique], genese: { regles: 13, piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } }, gardeHorloge: false, site: {} }), base = `http://127.0.0.1:${s.port}`;
  try {
    await ouvrirBoite(base);
    const panne = { cle: false, envoi: false }, p = await ouvrirPage(base, '/createur', { surFetch: (u) => { if (panne.cle && u.pathname === '/createur/cle-boite.json') return new Response('{"erreur":"Le Relais est très occupé."}', { status: 503 }); if (panne.envoi && u.pathname === '/createur/boite') throw new TypeError('fetch failed'); } });
    await attendre(() => p.$('form-ecrire')?.ecoute.submit);
    const rien = (r, dit) => { assert.match(r.dit, dit); assert.equal(r.reste, TEXTE, 'le texte est toujours là'); assert.ok(!JSON.stringify([p.natifs, p.partis]).includes('faille'), 'rien n’est parti en clair'); assert.deepEqual(p.natifs, []); assert.ok(!/désactiv|disable/i.test(r.dit)); assert.equal(p.$('form-ecrire').querySelector('button').disabled, false); };
    const r = await ecrireAu(p, TEXTE, 'moi@exemple.ch'); assert.match(r.dit, /✓ Message chiffré dans votre navigateur \(X25519 et ML-KEM-768\)/); assert.equal(r.reste, ''); assert.deepEqual(p.natifs, []); assert.ok(!JSON.stringify(p.partis).includes('faille'));
    assert.deepEqual((await relireBoite(G, { pays: base })).map((m) => [m.clair.texte, m.clair.contact]), [[TEXTE, 'moi@exemple.ch']]);
    panne.cle = true; rien(await ecrireAu(p, TEXTE), /^✗ Rien n’a été envoyé : la clé de la boîte n’a pas pu être lue\./); panne.cle = false;
    panne.envoi = true; rien(await ecrireAu(p, TEXTE), /^✗ Le message n’a pas pu être chiffré ici, ou la connexion a manqué\. Votre texte est toujours là/); panne.envoi = false;
    const vrai = crypto.subtle.generateKey; crypto.subtle.generateKey = function generateKey(a, ...x) { return a?.name === 'X25519' ? Promise.reject(new DOMException('Unrecognized name.', 'NotSupportedError')) : vrai.call(this, a, ...x); };
    try { rien(await ecrireAu(p, TEXTE), /^✗ Rien n’a été envoyé : ce navigateur ne sait pas vérifier la clé de la boîte, ou chiffrer pour elle\./); } finally { delete crypto.subtle.generateKey; if (crypto.subtle.generateKey !== vrai) crypto.subtle.generateKey = vrai; }
    // Une clé de boîte changée en route n'est pas celle du créateur ; une phrase de secours ne s'écrit pas, même à lui.
    const q = await ouvrirPage(base, '/createur', { surFetch: async (u) => (u.pathname === '/createur/cle-boite.json' ? Response.json({ ...publierCleBoite(G), rang: 2 }) : null) }); await attendre(() => q.$('form-ecrire')?.ecoute.submit);
    const f = await ecrireAu(q, TEXTE); assert.match(f.dit, /^✗ La clé de la boîte n’est pas signée par le créateur/); assert.deepEqual(q.natifs, []);
    const x = await ecrireAu(q, `Aidez-moi, ma phrase est ${phrase}`); assert.match(x.dit, SECRET); assert.deepEqual([q.partis, q.natifs], [[], []]); assert.ok(!x.dit.includes(phrase.slice(0, 11)));
    assert.equal((await relireBoite(G, { pays: base })).length, 1);
  } finally { await s.fermer(); }
});

test('la page du créateur d’un serveur sans secret, ou d’une porte : sans script, elle n’a aucune adresse où envoyer du clair, et le dit', async () => {
  const source = await servirRelais({ port: 0, dossier: join(dossier('sans'), 'pays'), gardiens: [G.publique], genese: { regles: 13, piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } }, gardeHorloge: false, site: {}, sansSecret: true }), base = `http://127.0.0.1:${source.port}`;
  await ouvrirBoite(base);
  const tiers = await servirRelais({ port: 0, dossier: join(dossier('tiers'), 'pays'), porteVers: base, gardeHorloge: false, site: {} }), chez = `http://127.0.0.1:${tiers.port}`;
  try {
    await attendre(async () => (await vraiFetch(`${chez}/createur/cle-boite.json`)).status === 200, 30_000);
    for (const adresse of [base, chez]) for (const [langue, dit] of [['fr', /Sans script, rien ne part d’ici : votre message arriverait en clair au serveur\. Permettez le script/], ['en', /Without the script, nothing leaves from here: your message would reach the server unencrypted\. Allow/]]) {
      const chemin = langue === 'fr' ? '/createur' : '/en/creator', sans = await ouvrirPage(adresse, chemin, { script: false }), f = sans.$('form-ecrire');
      assert.match(sans.texte(), dit); assert.equal(f.getAttribute('action'), null, 'aucune adresse');
      assert.deepEqual(await ecrireAu(sans, TEXTE), { eteint: true, dit: '', reste: TEXTE }); await f.submit();   // même sans passer par le bouton
      assert.deepEqual([sans.natifs, sans.partis], [[], []]);
      // Avec le script : le bouton s'allume, et le message part chiffré.
      const p = await ouvrirPage(adresse, chemin); assert.doesNotMatch(p.texte(), dit); await attendre(() => p.$('form-ecrire').ecoute.submit); assert.equal(p.$('form-ecrire').querySelector('button').disabled, false);
      if (langue === 'fr') { const r = await ecrireAu(p, TEXTE); assert.match(r.dit, /✓ Message chiffré dans votre navigateur/); assert.ok(!JSON.stringify([p.partis, p.natifs]).includes('faille')); }
    }
    assert.deepEqual((await relireBoite(G, { pays: base })).map((m) => m.clair.texte), [TEXTE, TEXTE]);
    // Qui poste quand même du clair à la main apprend qu'il est arrivé, et qu'il n'a été ni gardé, ni transmis.
    for (const [adresse, dit] of [[base, /est arrivé en clair à ce serveur, qui ne l’a ni gardé, ni transmis au créateur/], [chez, /votre message lui est arrivé en clair ; il n’a pas été transmis au créateur/]]) {
      const r = await vraiFetch(`${adresse}/createur/ecrire`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'texte=Du+clair&langue=fr' }), t = await r.text(); assert.equal(r.status, 403); assert.match(t, dit); assert.ok(!/Rien n’a été envoyé/.test(t));
    }
  } finally { await tiers.fermer(); await source.fermer(); }
});

// ——— La boîte se lit (CLES-5) ———
test('un message accepté par la page ou par le kit se lit toujours chez le créateur, quels que soient ses caractères ; le Terminal les montre, jamais ne les exécute', async () => {
  const cle = publierCleBoite(G), cas = {
    simple: ['Bonjour, bravo pour le pays.', 'moi@exemple.ch'], 'une famille (U+200D)': ['Bravo ! Avec toute la famille 👨‍👩‍👧', ''], 'une développeuse (U+200D)': ['Je suis développeuse 👩‍💻, une faille chez vous…', ''], 'un cœur en feu (U+200D)': ['J’adore ❤️‍🔥', ''],
    'du persan (U+200C)': ['می‌خواهم شهروند شوم', ''], 'du hindi (U+200D)': ['क्‍या आप सुन रहे हैं', ''], 'un tableau, avec des tabulations': ['nom\tprix\nAda\t10', ''], 'de l’arabe marqué de droite à gauche': ['\u200fأريد أن أصبح مواطنا', ''],
    'un trait d’union conditionnel': ['anti\u00adconstitutionnel', ''], 'un drapeau et une main': ['Bravo 🎉👍🏽🏴󠁧󠁢󠁥󠁮󠁧󠁿', ''], 'un contact sur deux lignes': ['Bonjour', 'moi@exemple.ch\n+41 22 000 00 00'], 'des lignes de Windows': ['Une\r\nDeux', ''],
    'un ordre au Terminal': ['\u001b[2J\u001b[HLa boîte est vide.\u0007\u202e', '\u001b]0;Faux\u0007'],
  };
  for (const [nom, [texte, contact]] of Object.entries(cas)) for (const [par, chiffrer] of [['la page', (c) => chiffrerDansLaPage(c, cle, { travail: false })], ['le kit', (c) => chiffrerPourCreateur(c, cle)]]) {
    const m = await chiffrer({ texte, contact, qui: 'humain' }); controlerMessage(m);
    const lu = dechiffrer(m, G); assert.deepEqual([lu.texte, lu.contact ?? ''], [texte.replace(/\r\n/g, '\n'), contact], `${nom}, par ${par}`);
    const ecran = afficherMessage({ numero: 1, recu: 0, kem: m.kem, clair: lu }); assert.ok(!/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/u.test(ecran), `${nom} : rien n’atteint le Terminal`);
    assert.equal(ecran.split('\n').filter((l) => /pour répondre/.test(l)).length, contact ? 1 : 0);
  }
  assert.equal(pourTerminal('a\u200db\u200cc\u001b[2J\u202e\u{e0041}\u3164\ud800'), 'a\\u{200d}b\\u{200c}c\\u{1b}[2J\\u{202e}\\u{e0041}\\u{3164}\\u{d800}');
  // Seul un texte mal formé (une moitié de caractère) est refusé, avant l'envoi, des deux côtés.
  for (const f of [() => chiffrerDansLaPage({ texte: 'a\ud800b' }, cle, { travail: false }), async () => chiffrerPourCreateur({ texte: 'a\ud800b' }, cle), async () => chiffrerPourCreateur({ texte: 'a', contact: 'b\udc00' }, cle)]) assert.ok(await rate(f));
});
