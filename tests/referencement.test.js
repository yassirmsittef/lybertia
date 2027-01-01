// D131 : ce que les moteurs de recherche et les réseaux lisent du site. Chaque page a une seule adresse de référence, ses autres
// langues, une image et des données structurées tirées de ce qu'elle montre ; le plan du site ne cite que des pages qui répondent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { servirRelais } from '../src/serveur.js';
import { PAGES, DOCUMENTS } from '../src/site.js';
import { nouvelles, referencer, robotsTxt } from '../src/referencement.js';

const OFFICIELLE = 'https://pays.exemple';
const dossier = () => mkdtempSync(join(tmpdir(), 'referencement-'));
const un = (t, motif) => { const l = [...t.matchAll(new RegExp(motif, 'g'))]; assert.equal(l.length, 1, `${motif} : ${l.length} fois`); return l[0][1]; };
const json = (t) => [...t.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const ouvrir = (site = {}, options = {}) => servirRelais({ port: 0, dossier: dossier(), site: { createurNom: 'Nom Public', domaine: 'pays.exemple', ...site }, ...options });
const lecteur = (s) => async (p) => { const r = await fetch(`http://127.0.0.1:${s.port}${p}`, { redirect: 'manual' }); return { statut: r.status, type: r.headers.get('content-type'), texte: await r.text() }; };

test('D131 : /robots.txt nomme le plan du site ; chaque adresse du plan répond 200, une seule fois, et se donne elle-même pour référence', async () => {
  const s = await ouvrir(), lire = lecteur(s);
  try {
    const robots = await lire('/robots.txt');
    assert.equal(robots.texte, `User-agent: *\nAllow: /\n\nSitemap: ${OFFICIELLE}/sitemap.xml\n`);
    const plan = await lire('/sitemap.xml');
    assert.match(plan.type, /^application\/xml/);
    const adresses = [...plan.texte.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.ok(adresses.length > 200, `${adresses.length} adresses`);
    assert.equal(new Set(adresses).size, adresses.length, 'aucune adresse en double');
    for (const a of adresses) {
      assert.ok(a.startsWith(`${OFFICIELLE}/`), a);
      const r = await lire(a.slice(OFFICIELLE.length));
      assert.equal(r.statut, 200, a);
      assert.ok(!r.texte.includes('name="robots" content="noindex"'), `${a} : au plan, donc trouvable`);
      const c = /<link rel="canonical" href="([^"]+)">/.exec(r.texte)?.[1];
      if (c || (r.type.startsWith('text/html') && !/\/pays\//.test(a))) assert.equal(c, a, `${a} : sa référence`);
      // Aucune phrase du site ne reste en anglais sur une page d'une autre langue.
      assert.ok(!r.texte.includes('<span lang="en" dir="ltr">') || /\/(decisions|build|transparen)/.test(a) || /^\/en\b/.test(a.slice(OFFICIELLE.length)), `${a} : une phrase sans traduction`);
      if (r.type.startsWith('text/html')) assert.ok(un(r.texte, '<meta name="description" content="([^"]*)"').length > 8, `${a} : une description`);
    }
    for (const [nom, l] of Object.entries(PAGES)) if (nom !== 'acheter') for (const x of Object.values(l)) assert.ok(adresses.includes(OFFICIELLE + x), `${x} est au plan`);
    for (const l of Object.values(DOCUMENTS)) for (const x of [l.fr, l.en]) assert.ok(adresses.includes(OFFICIELLE + x), `${x} est au plan`);
    assert.ok(!adresses.some((a) => a.endsWith(PAGES.acheter.fr) || a.endsWith(PAGES.acheter.en)), 'la vente fermée n’est pas au plan');
  } finally { await s.fermer(); }
});

test('D131 : les langues se citent toutes entre elles, l’anglais est donné par défaut, et l’image de partage existe', async () => {
  const s = await ouvrir(), lire = lecteur(s);
  try {
    for (const nom of ['accueil', 'questions', 'telecharger', 'monde']) {
      const attendues = Object.entries(PAGES[nom]).map(([l, a]) => `${l} ${OFFICIELLE}${a}`).concat(`x-default ${OFFICIELLE}${nom === 'accueil' ? '/' : PAGES[nom].en}`).sort();
      for (const a of Object.values(PAGES[nom])) {
        const { texte } = await lire(a);
        assert.deepEqual([...texte.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => `${m[1]} ${m[2]}`).sort(), attendues, a);
        for (const p of ['type', 'site_name', 'title', 'description', 'url', 'locale', 'image']) assert.ok(un(texte, `<meta property="og:${p}" content="([^"]*)">`), `${a} : og:${p}`);
      }
    }
    const { texte } = await lire('/');
    const image = un(texte, '<meta property="og:image" content="([^"]*)">');
    const r = await fetch(`http://127.0.0.1:${s.port}${image.slice(OFFICIELLE.length)}`);
    assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
    const octets = Buffer.from(await r.arrayBuffer());
    assert.equal(octets.subarray(0, 3).toString('hex'), 'ffd8ff'); assert.ok(!octets.includes('Exif'), 'aucune métadonnée');
  } finally { await s.fermer(); }
});

test('D131 : les données structurées se lisent, disent une communauté en ligne, et ne contiennent que ce que la page montre', async () => {
  const s = await ouvrir({ reseaux: { youtube: 'https://youtube.example/@exemple' } }), lire = lecteur(s);
  try {
    const [accueil] = json((await lire('/en')).texte);
    const [org, site] = accueil['@graph'];
    assert.equal(org['@type'], 'Organization'); assert.equal(site['@type'], 'WebSite');
    assert.match(org.description, /online community/); assert.equal(org.founder.name, 'Nom Public');
    assert.deepEqual(org.founder.sameAs, ['https://youtube.example/@exemple']);
    assert.ok(!JSON.stringify(accueil).match(/"Country"|"GovernmentOrganization"|"Product"|"Offer"/), 'ni pays, ni gouvernement, ni vente');
    for (const a of Object.values(PAGES.questions)) {
      const { texte } = await lire(a), [faq] = json(texte);
      assert.equal(faq['@type'], 'FAQPage'); assert.equal(faq.mainEntity.length, 7, a);
      for (const q of faq.mainEntity) { assert.ok(q.name.length > 3 && q.acceptedAnswer.text.length > 10, `${a} : ${q.name}`); assert.ok(!/<|&amp;|\{0\}/.test(q.name + q.acceptedAnswer.text), a); }
    }
    assert.equal(json((await lire('/telecharger')).texte).length, 0, 'aucune version signée : rien à décrire');
  } finally { await s.fermer(); }
});

test('D131 : une page introuvable, une réponse et la vente fermée ne se laissent pas indexer', async () => {
  const s = await ouvrir(), lire = lecteur(s);
  try {
    for (const [p, statut] of [['/nexiste-pas', 404], ['/en/nothing-here', 404], [PAGES.acheter.fr, null], [PAGES.acheter.en, null]]) {
      const r = await lire(p);
      if (statut) assert.equal(r.statut, statut, p);
      if (r.type?.startsWith('text/html') && r.statut !== 302) { assert.ok(r.texte.includes('<meta name="robots" content="noindex">'), p); assert.ok(!r.texte.includes('rel="canonical"'), p); }
    }
  } finally { await s.fermer(); }
});

test('D131 : sur une porte tierce, la référence est la page de la source, jamais la copie', async () => {
  const source = await ouvrir({ domaine: '' }), officielle = `http://127.0.0.1:${source.port}`;
  let porte = null;
  try {
    porte = await ouvrir({ domaine: 'porte.exemple' }, { porteVers: officielle });
    const lire = lecteur(porte), { texte } = await lire('/en/questions');
    assert.equal(un(texte, '<link rel="canonical" href="([^"]+)">'), `${officielle}/en/questions`);
    assert.ok(!texte.includes('https://porte.exemple/en/questions'));
    assert.match((await lire('/robots.txt')).texte, new RegExp(`Sitemap: ${officielle}/sitemap\\.xml`));
  } finally { await porte?.fermer(); await source.fermer(); }
});

test('D131 : aucun texte ne referme une balise, ni dans la page ni dans les nouvelles', () => {
  const html = '<head><title>a &lt;/script&gt;&lt;b&gt; "c"</title><meta name="description" content="d &quot;e&quot; &lt;f&gt;"><link rel="alternate" type="text/plain" title="llms.txt"></head>';
  const r = referencer(html, { base: OFFICIELLE, page: 'accueil', lien: { fr: '/', en: '/en' }, langue: 'en', nom: 'N</script><img src=x>', createurNom: 'C</script>' });
  assert.equal((r.match(/<\/script>/g) ?? []).length, 1); assert.ok(!r.includes('<img')); assert.equal(json(r)[0]['@graph'][0].name, 'N</script><img src=x>');
  assert.ok(r.includes('content="d &quot;e&quot; &lt;f&gt;"'));
  const v = referencer(html, { base: OFFICIELLE, page: 'telecharger', lien: { fr: '/telecharger', en: '/en/download' }, langue: 'fr', nom: 'N', version: { version: '1.2.3', le: 0, node: '24.24.0', archive: { fichier: 'n-1.2.3.tar.gz' } } });
  assert.equal(json(v)[0].softwareVersion, '1.2.3'); assert.equal(json(v)[0].offers.price, '0');
  const f = nouvelles({ base: OFFICIELLE, nom: 'N', declarations: [{ numero: 2, langue: 'fr', le: 2000, contenu: { titre: '</title><x>', texte: 'a & b\u0000' } }, { numero: 1, langue: 'en', le: 1000, contenu: { titre: 't', texte: 'u' } }], versions: [] });
  assert.ok(!f.includes('<x>') && f.includes('&lt;/title&gt;&lt;x&gt;') && f.includes('a &amp; b<') && f.indexOf('declarations/2') < f.indexOf('declarations/1'));
  assert.equal(robotsTxt(null), 'User-agent: *\nAllow: /\n');
});

test('D131 : le module du référencement reste pur (il n’importe rien)', () => {
  assert.ok(!/^import /m.test(readFileSync(new URL('../src/referencement.js', import.meta.url), 'utf8')));
});
