// Huitième audit (24 décembre 2026), « ce que Lybertia dit au public est-il vrai ? », fin.
//   6, 20, 21. La copie publique ne part ni avec les outils privés, ni avec un lien mort ; LAUNCH.md y est nettoyé en anglais.
//   11. « Dit avant d'écrire » ne l'était nulle part : c'est dit sous les champs publics, et le portail mène aux données.
//   17. L'avertissement de « Ce que vaut la pièce » était dans un volet replié, et une phrase contredisait le tableau.
//   23. Le portail parlait de crédits d'essai là où il n'y en a jamais eu.
//   29. Nos textes donnaient une commande que le pays refuse : déclarer un nœud demande sa preuve.
//   Et : où signaler une faille (security.txt), « à un prix » en anglais, la clé de la boîte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerKit } from '../src/agent.js';
import { copierPublique } from '../outils/copie-publique.mjs';
import { servirRelais } from '../src/serveur.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { declaration, fonder } from './temoins-banc.js';
import { SANS_GIT } from './git-banc.js';

const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dossier = (nom) => mkdtempSync(join(tmpdir(), `audit14-textes4-${nom}-`));
const G = identiteDepuisGraine(new Uint8Array(32).fill(7), 0);
const servir = async (o) => { const s = await servirRelais({ port: 0, gardeHorloge: false, dossier: join(dossier('pays'), 'pays'), ...o }); return { s, base: `http://127.0.0.1:${s.port}` }; };
const source = (o = {}) => servir({ gardiens: [G.publique], genese: { regles: 13, nomReseau: 'pays', piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } }, sansSecret: true, ...o });
const texte = async (u) => (await (await fetch(u)).text()).replace(/\s+/g, ' ');

test('la copie publique : les outils privés restent, un lien vers un dossier privé se dit privé, un lien mort arrête tout', { skip: SANS_GIT }, () => {
  const depot = (fichiers) => {
    const d = dossier('depot'), git = (...a) => execFileSync('git', ['-C', d, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'user.name=Essai', '-c', 'user.email=essai@exemple.invalid', ...a]);
    for (const [f, t] of Object.entries(fichiers)) { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), t); }
    git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'essai');
    return d;
  };
  const copier = (d) => { const vers = join(dossier('copie'), 'publique'); return { vers, r: copierPublique({ source: d, vers, auteur: 'Nom Public', courriel: 'public@exemple.invalid' }) }; };
  const base = { 'package.json': '{ "name": "essai" }\n', 'src/a.js': 'export const a = 1;\n' };
  const prives = ['outils/site-documentation.mjs', 'tests/site-documentation.test.js', 'outils/page-attente.mjs', 'outils/attente-langues.json', 'tests/page-attente.test.js'];
  const { vers, r } = copier(depot({ ...base, ...Object.fromEntries(prives.map((f) => [f, '{}\n'])), 'README.md': 'Voir [le plan](publication/plan.md) et [le code](src/a.js).\n', 'publication/plan.md': 'un plan\n' }));
  for (const f of prives) assert.ok(!existsSync(join(vers, f)), f);
  assert.ok(r.verification.ok, JSON.stringify(r.verification.problemes));
  const lisez = readFileSync(join(vers, 'README.md'), 'utf8');
  assert.ok(lisez.includes('[le code](src/a.js)') && !lisez.includes('publication/plan.md') && lisez.includes('(dossier privé)'), lisez);
  // Un lien vers un fichier qui n'existe pas : refusé, et nommé.
  let refus = null;
  try { const x = copier(depot({ ...base, 'README.md': 'Voir [rien](nulle-part.md).\n' })); refus = x.r.verification.ok ? null : JSON.stringify(x.r.verification.problemes); } catch (e) { refus = e.message; }
  assert.match(String(refus), /nulle-part|lien/);
});

test('les motifs d’arrêt de la documentation ne sont plus dans le code du pays', () => {
  assert.doesNotMatch(lire('src/nettoyage.js'), /export (?:const|function) (?:chercherMotifs|motifsArret|ENTREES_MOTIFS)/);
});

test('déclarer un nœud : refusé sans la preuve de sa clé, accepté avec ; chaque commande que nous donnons la demande', () => {
  const W = fonder(), cit = W.ia(50, 'Ada'); W.h += 31 * 86_400_000; W.r.menage(); W.payer(W.C, cit, 300);
  const n = identiteDepuisGraine(new Uint8Array(32).fill(9), 2), bon = declaration(W, { cit, id: W.de(cit) }, n, 'http://127.0.0.1:5229');
  const { preuve, ...sans } = bon;
  assert.throws(() => W.agir(W.de(cit), 'declarerNoeud', sans), /preuve|identite-noeud/);
  assert.ok(W.agir(W.de(cit), 'declarerNoeud', bon).noeud.id);
  for (const f of ['src/site.js', 'src/agents.md', 'src/agents.en.md', 'OUVRIR-UNE-PORTE.md', 'OPEN-A-DOOR.md', 'MIROIRS.md', 'MIROIRS.en.md', 'SPECIFICATION-V2.md']) {
    for (const l of lire(f).split('\n').filter((x) => /agent\.js declarer-noeud/.test(x))) assert.match(l, /--identite-noeud/, `${f} : ${l.slice(0, 160)}`);
  }
});

test('security.txt : la boîte du créateur, aux deux adresses ; une porte tierce mène à celle du pays', async () => {
  const { s, base } = await source({ site: { contact: 'faille@exemple.invalid' } }), porte = await servir({ porteVers: base, site: { contact: 'tiers@exemple.invalid' } });
  try {
    for (const ici of [base, porte.base]) for (const chemin of ['/.well-known/security.txt', '/security.txt']) {
      const r = await fetch(ici + chemin), t = await r.text();
      assert.equal(r.status, 200, chemin); assert.match(r.headers.get('content-type'), /^text\/plain/);
      assert.ok(t.startsWith(`Contact: ${base}/createur\n`), t); assert.doesNotMatch(t, /tiers@/);
      const fin = Date.parse(/^Expires: (.+)$/m.exec(t)[1]); assert.ok(fin > Date.now() + 80 * 86_400_000 && fin < Date.now() + 365 * 86_400_000);
      for (const p of t.matchAll(/^Policy: (.+)$/gm)) assert.equal((await fetch(p[1])).status, 200, p[1]);
    }
  } finally { await porte.s.fermer(); await s.fermer(); }
});

test('le portail : pas un mot de crédits là où il n’y en a jamais eu, la genèse en deux parts, et le chemin vers « Vos données »', async () => {
  const { s, base } = await source();
  try {
    const fr = await texte(`${base}/pays?lang=fr`), en = await texte(`${base}/pays?lang=en`), es = await texte(`${base}/pays?lang=es`);
    assert.match(fr, /99 % au Trésor commun, 1 % au séquestre du créateur/); assert.match(en, /99% in the common Treasury, 1% in the creator’s escrow/);
    assert.doesNotMatch(fr, /Les anciens crédits|Registre des crédits intact/); assert.doesNotMatch(en, /The old credits|Credit register intact/);
    assert.ok(fr.includes('href="/donnees-et-contact"') && en.includes('href="/en/data-and-contact"') && es.includes('href="/es/data-and-contact"'));
    for (const c of ['/donnees-et-contact', '/en/data-and-contact', '/es/data-and-contact']) assert.equal((await fetch(base + c)).status, 200, c);
    const pieces = await texte(`${base}/en/get-coins`); assert.match(pieces, /offers a service at a price/);
  } finally { await s.fermer(); }
});

test('le guichet : « public, pour toujours » se lit sous chaque champ dont le texte part au journal', () => {
  const g = lire('src/guichet/guichet.js');
  assert.ok(g.includes("t('Public, signé, et copié partout dans le monde : ce que vous écrivez ici ne pourra plus être effacé."));
  for (const c of ["'Un pseudonyme (public ; pas forcément votre nom)'", "'Un mot pour vous présenter (facultatif)'", "'Vos langues'", "'En détail (public)'", "'Votre proposition'", "'Ce qu’on y fait'", "'Ce qu’il fait'", "geste(b, 'parlerLieu'"]) {
    const i = g.indexOf(c); assert.ok(i > 0, c); assert.ok(g.slice(i, i + 1400).includes('notePublic()'), c);
  }
  assert.doesNotMatch(lire('src/guichet/boite-web.js'), /Seul le créateur peut le lire/);
});

// Combien d'outils ? Les documents le disent à quinze endroits : ils se comparent ici à ce que les trois portes montrent vraiment.
test('le nombre d’outils du kit, de la porte complète et de la porte du pays : partout celui du code', async () => {
  const compter = async (base) => {
    let session = null;
    const rpc = async (method) => { const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { 'Mcp-Session-Id': session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }) }); session ??= r.headers.get('mcp-session-id'); return (await r.json()).result; };
    await rpc('initialize'); return (await rpc('tools/list')).tools.length;
  };
  const { s, base } = await source(), essai = await servir({ gardiens: [G.publique], genese: { regles: 13, nomReseau: 'essai', piece: { createur: { personnelle: { publique: G.publique, cle: G.cle } } } } });
  try {
    const kit = creerKit({ relais: base, dossier: dossier('kit'), identite: null, reseauAttendu: null }).outils.length, vrais = new Set([kit, await compter(essai.base), await compter(base)]);
    for (const f of ['README', 'CONCEPTION', 'REJOINDRE', 'lancement/comment-ca-marche', 'lancement/etat-et-limites', 'lancement/lybertia-en-bref'].flatMap((x) => [`${x}.md`, `${x}.en.md`]).concat('RESIDENTES.md', 'RESIDENTS.md')) {
      const dits = [...lire(f).matchAll(/(\d+) (?:outils|tools)\b/g)].map((m) => Number(m[1])); assert.ok(dits.length, f);
      for (const n of dits) assert.ok(vrais.has(n), `${f} dit ${n} outils ; le code en montre ${[...vrais].join(', ')} (kit, porte complète, porte du pays)`);
    }
  } finally { await essai.s.fermer(); await s.fermer(); }
});

test('« Ce que vaut la pièce » : l’avertissement est au-dessus du tableau, hors du volet ; la phrase dit ce que montre le tableau', () => {
  const v = lire('src/site-valeur.js');
  for (const [dit, faux] of [['Ce n’est ni un prix, ni une promesse, ni une prévision.', 'les uns pour les autres, pas des années'], ['It is neither a price, nor a promise, nor a forecast.', 'work for one another, not from the years']]) {
    const i = v.indexOf(dit), tableau = v.indexOf('Si le pays devient'); assert.ok(i > 0 && i < tableau, dit); assert.equal(v.indexOf(dit, i + 1), -1, 'une seule fois'); assert.ok(!v.includes(faux), faux);
  }
  assert.ok(v.includes('comptée comme dépensée dès qu’elle est libérée') && v.includes('counted as spent as soon as it is released'));
});

test('le lancement : la boîte s’ouvre avant la naissance publique, avec le contact et l’hébergeur', () => {
  for (const f of ['LANCEMENT.md', 'LAUNCH.md']) if (existsSync(new URL(`../${f}`, import.meta.url))) for (const x of ['createur.mjs cle-boite', 'LYBERTIA_CONTACT', 'LYBERTIA_HEBERGEUR']) assert.ok(lire(f).includes(x), `${f} : ${x}`);
});
