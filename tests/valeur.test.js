// D57 : ce que vaut la pièce (src/valeur.js, src/site-valeur.js), et D58 : la page « Vos données et le contact ».
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { installerFonctionsMontants } from '../src/montants.js';
import { etendreValeur, medianeGrands, millioniemes, resumer } from '../src/valeur.js';
import { PAGES, reglagesSite } from '../src/site.js';
import { courbe, decimal, pageDonnees, pageValeur } from '../src/site-valeur.js';
import { servirRelais } from '../src/serveur.js';
import { TEXTE_REEL } from '../src/socle.js';

test('les calculs : montants, médiane, chaque installation une seule fois, rien sous les seuils', () => {
  assert.deepEqual(['45', '45,5', '45.50', '0,01'].map(millioniemes), [45_000_000n, 45_500_000n, 45_500_000n, 10_000n]);
  assert.equal(medianeGrands([5n, 1n, 9n]), 5n); assert.equal(medianeGrands([1n, 3n]), 2n); assert.equal(medianeGrands([]), null);
  assert.deepEqual([decimal(12n, 'fr'), decimal(1_250_000n, 'fr'), decimal(1_250_000n, 'en')], ['0,000012', '1,25', '1.25']);
  assert.deepEqual([decimal(1_949_061n, 'fr'), decimal(0n, 'fr'), decimal(999_960_000n, 'en'), decimal(123_456_789_000_000n, 'en')], ['1,949', '0', '1,000', '123,456,789']);
  const L = (v, a, prix) => ({ mois: '2031-01', vendeur: v, acheteur: a, prix, volume: 2_000_000n });
  // Deux complices font mille échanges à un prix fou : une seule voix, et même pas de prix.
  const fous = Array.from({ length: 1000 }, (_, i) => (i % 2 ? L('x', 'y', 999_000_000n) : L('y', 'x', 999_000_000n)));
  assert.deepEqual([resumer(fous)[0].paires, resumer(fous)[0].mediane], [1, null]);
  const vrais = [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h'], ['i', 'j']].map(([v, a]) => L(v, a, 2_000_000n));
  assert.equal(resumer([...fous, ...vrais])[0].mediane, '2000000', 'le prix fou ne déplace pas la médiane');
  assert.deepEqual(resumer([L('a', 'a', 5n)]), [], 'jamais un échange avec soi-même');
  // Huitième audit : cinq personnes qui tournent en rond, ou quatre complices et des échanges d'un grain, ne font pas un prix.
  const rond = [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e'], ['e', 'a']].map(([v, a]) => L(v, a, 2_000_000n)); assert.deepEqual([resumer(rond)[0].paires, resumer(rond)[0].mediane], [2, null]);
  assert.equal(resumer(vrais.map((x) => ({ ...x, volume: 1n })))[0].mediane, null);
  // Cinq paires, mais un seul vendeur : pas de prix.
  assert.equal(resumer(['b', 'c', 'd', 'e', 'f'].map((a) => L('a', a, 1n)))[0].mediane, null);
});

// Une base d'essai : les seules tables que lit le suivi.
function base() {
  const db = new DatabaseSync(':memory:');
  installerFonctionsMontants(db);
  db.exec(`CREATE TABLE echanges (id INTEGER PRIMARY KEY, inst_vendeur TEXT, inst_acheteur TEXT, grains TEXT, montant TEXT, monnaie TEXT, etat TEXT, issue TEXT, maj INTEGER);
    CREATE TABLE commandes (id INTEGER PRIMARY KEY, vendeur TEXT, client TEXT, prix TEXT, etat TEXT, maj INTEGER); CREATE TABLE installations (cle TEXT PRIMARY KEY, exclue INTEGER);`);
  const t = Date.parse('2031-03-10T12:00:00Z');
  const v = etendreValeur({ db, un: (q, ...a) => db.prepare(q).get(...a), tous: (q, ...a) => db.prepare(q).all(...a), horloge: () => t, pays: { installationsDe: (x) => [x] },
    monnaie: () => ({ pieceNee: () => true, n9: () => true, chiffres: () => ({ offre: '1000000000000000', tresor: '990000000000000', sequestre: '9000000000000', circulation: '1000000000000' }) }) });
  const ech = (a, b, pieces, montant, o = {}) => db.prepare('INSERT INTO echanges (inst_vendeur, inst_acheteur, grains, montant, monnaie, etat, issue, maj) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(a, b, String(pieces * 1_000_000), montant, o.monnaie ?? 'CHF', o.etat ?? 'terminee', o.issue ?? 'confirme', o.maj ?? t);
  return { db, v, ech, t };
}

test('le prix en argent réel ne vient que des échanges terminés et confirmés par le vendeur ; les exclus n’y comptent pas', () => {
  const { db, v, ech } = base();
  assert.deepEqual(v.lire().argentReel, [], 'aucun échange : aucun prix');
  for (const [a, b] of [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h'], ['i', 'j']]) ech(a, b, 100, '50');
  for (const [a, b] of [['x', 'y'], ['x', 'z'], ['y', 'z']]) ech(a, b, 5, '1', { monnaie: 'ARNAQUE' });
  for (const o of [{ issue: 'silence' }, { issue: 'mediation:liberer' }, { etat: 'rendue' }, { etat: 'prise', issue: null }]) ech('a', 'c', 1, '9999', o);
  const r = v.lire().argentReel;
  assert.equal(r.length, 1); assert.deepEqual([r[0].monnaie, r[0].mois[0].nombre, r[0].mois[0].mediane], ['CHF', 5, '500000']);   // 0,50 CHF
  db.prepare('INSERT INTO installations VALUES (?, 1)').run('a');
  assert.deepEqual(v.lire().argentReel, [], 'une exclusion retire le prix tout de suite, sans attendre un autre échange');
});

test('la page : « Pas de prix » sans échange ; une courbe, son tableau et ses bulles quand il y en a ; FR et EN', () => {
  const { v, ech, t } = base(), c = (l, valeurs) => ({ l, nom: 'Lybertia', valeur: TEXTE_REEL, d: {}, valeurs });
  assert.match(pageValeur(c('fr', v.lire()), PAGES).corps, /Pas de prix/); assert.match(pageValeur(c('en', v.lire()), PAGES).corps, /No price/);
  assert.match(pageValeur(c('fr', null), PAGES).corps, /Pas de prix/);
  for (const maj of [t - 62 * 86_400_000, t]) for (const [a, b] of [['a', 'b'], ['c', 'd'], ['e', 'f'], ['g', 'h'], ['i', 'j']]) ech(a, b, 100, '50', { maj });
  const p = pageValeur(c('fr', v.lire()), PAGES).corps;
  assert.match(p, /0,5 CHF/); assert.match(p, /<svg [^>]*role="img"/); assert.match(p, /<title>[^<]*0,5 CHF/);
  // Un mois sans prix coupe la ligne : deux morceaux, jamais un trait qui inventerait un prix entre les deux.
  assert.equal(courbe({ mois: v.lire().argentReel[0].mois, de: v.lire().depuis, a: v.lire().jusqua, unite: 'CHF', titre: 't', l: 'fr' }).match(/<polyline/g).length, 2);
});

test('servi par le Relais : /pays/valeur, /valeur, les données et le contact, liés au pied de chaque page', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'valeur-'));
  const s = await servirRelais({ port: 0, dossier, genese: null, site: { createurNom: 'Une personne', contact: 'contact@exemple.ch', hebergeur: 'Un hébergeur, en Suisse' } });
  const b = `http://127.0.0.1:${s.port}`;
  try {
    for (const [chemin, motif] of [['/valeur', /Ce que vaut la pièce/], ['/en/value', /What the coin is worth/], ['/donnees-et-contact', /Ce journal ne s’efface pas/], ['/en/data-and-contact', /This log cannot be erased/]]) {
      const r = await fetch(b + chemin), t = await r.text();
      assert.equal(r.status, 200, chemin); assert.match(t, motif); assert.match(t, /donnees-et-contact|data-and-contact/);
    }
    const d = await (await fetch(`${b}/donnees-et-contact`)).text();
    assert.match(d, /mailto:contact@exemple\.ch/); assert.match(d, /Une personne fait fonctionner/); assert.match(d, /Un hébergeur, en Suisse/);
    assert.equal((await fetch(`${b}/pays/valeur`)).status, 404, 'sans pièce, aucun suivi');
  } finally { await s.fermer(); rmSync(dossier, { recursive: true, force: true }); }
});

test('le contact : une adresse ou un lien https, rien d’autre ; sans réglage, la page le dit', () => {
  assert.equal(reglagesSite({}, { contact: 'a@b.ch' }).contact, 'a@b.ch'); assert.equal(reglagesSite({ LYBERTIA_CONTACT: 'https://exemple.ch/x' }).contact, 'https://exemple.ch/x');
  for (const faux of ['javascript:alert(1)', '"><script>', 'a@b.ch?x=1', '']) assert.equal(reglagesSite({}, { contact: faux }).contact, null);
  assert.match(pageDonnees({ l: 'fr', nom: 'Lybertia', createurNom: '', contact: null, hebergeur: '' }, PAGES).corps, /pas encore réglé/);
});
