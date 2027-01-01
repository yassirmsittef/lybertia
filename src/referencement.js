// Ce que les moteurs de recherche et les réseaux lisent d'une page du site (D131) : son adresse de référence, ses autres langues, son
// image de partage, des données structurées ; et /sitemap.xml, /robots.txt, /nouvelles.xml. Module pur.
// Rien n'est dit ici que la page ne montre déjà : le titre, la description et les questions se relisent dans la page rendue, donc dans
// sa langue. base : l'adresse officielle du pays ; sur une porte tierce ou un miroir, c'est celle de la source, pour qu'aucune copie ne
// passe pour l'original.
const ENTITES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': '\u00a0' };
const clair = (t) => String(t ?? '').replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g, (e) => ENTITES[e]).replace(/[ \t\r\n]+/g, ' ').trim();
const attribut = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Dans une balise <script>, « < » s'écrit \u003c : aucun texte ne peut la refermer.
const donnees = (o) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`;
export const IMAGE_PARTAGE = Object.freeze({ chemin: '/images/partage.jpg', largeur: 1200, hauteur: 630 });
const LOGO = '/images/signe.jpg';
const PLACE = '<link rel="alternate" type="text/plain" title="llms.txt"';

// page : son nom (src/site.js, PAGES et DOCUMENTS) ; lien : ses adresses par langue ; langue : celle de la page. index : faux pour une page
// de réponse, une page introuvable, ou la vente fermée : rien à trouver par une recherche.
export function referencer(html, { base, page, lien, langue, nom, createurNom = '', reseaux = {}, version = null, index = true }) {
  if (!index || !/^https?:\/\//.test(String(base ?? ''))) return html.replace(PLACE, `<meta name="robots" content="noindex">${PLACE}`);
  const titre = clair(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1]), description = clair(/<meta name="description" content="([^"]*)"/.exec(html)?.[1]), ici = `${base}${lien[langue]}`, image = `${base}${IMAGE_PARTAGE.chemin}`;
  const autres = Object.entries(lien), meta = (p, v) => `<meta property="og:${p}" content="${attribut(v)}">`;
  // x-default : la page anglaise ; pour l'accueil, « / », qui suit la langue du navigateur.
  const tete = [`<link rel="canonical" href="${attribut(ici)}">`, ...autres.map(([l, a]) => `<link rel="alternate" hreflang="${l}" href="${attribut(base + a)}">`), `<link rel="alternate" hreflang="x-default" href="${attribut(base + (lien.fr === '/' ? '/' : lien.en))}">`,
    meta('type', 'website'), meta('site_name', nom), meta('title', titre), meta('description', description), meta('url', ici), meta('locale', langue), meta('image', image), meta('image:width', IMAGE_PARTAGE.largeur), meta('image:height', IMAGE_PARTAGE.hauteur), '<meta name="twitter:card" content="summary_large_image">',
    `<link rel="alternate" type="application/atom+xml" title="${attribut(nom)}" href="${attribut(base)}/nouvelles.xml">`];
  if (page === 'accueil') {
    const org = { '@type': 'Organization', '@id': `${base}/#organisation`, name: nom, url: `${base}/`, logo: `${base}${LOGO}`, image, description,
      ...(createurNom ? { founder: { '@type': 'Person', name: createurNom, url: `${base}/en/creator`, ...(Object.keys(reseaux).length ? { sameAs: Object.values(reseaux) } : {}) } } : {}) };
    tete.push(donnees({ '@graph': [org, { '@type': 'WebSite', '@id': `${base}/#site`, name: nom, url: `${base}/`, description, inLanguage: autres.map(([l]) => l), publisher: { '@id': org['@id'] } }] }));
  }
  if (page === 'questions') {
    const qr = [...html.matchAll(/<section class="question"><h2>([\s\S]*?)<\/h2>([\s\S]*?)<\/section>/g)].map((m) => ({ '@type': 'Question', name: clair(m[1]), acceptedAnswer: { '@type': 'Answer', text: clair(m[2].replace(/<a [^>]*>[\s\S]*?<\/a>/g, '').replace(/<\/p>\s*<p>/g, ' ')) } }));
    if (qr.length) tete.push(donnees({ '@type': 'FAQPage', url: ici, inLanguage: langue, mainEntity: qr }));
  }
  if (page === 'telecharger' && version) tete.push(donnees({ '@type': 'SoftwareApplication', name: nom, url: ici, description, image, softwareVersion: version.version, datePublished: new Date(version.le).toISOString(), applicationCategory: 'SocialNetworkingApplication', operatingSystem: 'macOS, Linux',
    softwareRequirements: `Node.js ${version.node}`, license: 'https://www.gnu.org/licenses/agpl-3.0.html', downloadUrl: `${base}/telecharger/${version.archive.fichier}`, offers: { '@type': 'Offer', price: '0', priceCurrency: 'CHF' } }));
  return html.replace(PLACE, () => tete.join('\n') + '\n' + PLACE);
}

const xml = (t) => String(t ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const planDuSite = (base, chemins) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${chemins.map((c) => `<url><loc>${xml(base + c)}</loc></url>`).join('\n')}\n</urlset>\n`;
export const robotsTxt = (base) => `User-agent: *\nAllow: /\n${/^https?:\/\//.test(String(base ?? '')) ? `\nSitemap: ${base}/sitemap.xml\n` : ''}`;
// Les nouvelles (Atom, RFC 4287) : les déclarations que le créateur a signées, et les versions signées. Rien d'autre n'y entre.
export function nouvelles({ base, nom, createurNom = '', declarations = [], versions = [], naissance = 0 }) {
  const jour = (t) => new Date(Number(t) || 0).toISOString();
  const entrees = [...declarations.map((d) => ({ id: `${base}/createur/declarations/${d.numero}.json`, lien: `${base}${d.langue === 'fr' ? '/createur' : '/en/creator'}`, langue: d.langue, le: d.le, titre: d.contenu.titre, texte: d.contenu.texte })),
    ...versions.map((v) => ({ id: `${base}/telecharger/${v.archive.fichier}`, lien: `${base}/en/download`, langue: 'en', le: v.le, titre: `${nom} ${v.version}`, texte: `SHA-512: ${v.archive.sha512}` }))].sort((a, b) => b.le - a.le).slice(0, 50);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">\n<title>${xml(nom)}</title>\n<id>${xml(base)}/nouvelles.xml</id>\n<link rel="self" href="${xml(base)}/nouvelles.xml"/>\n<link href="${xml(base)}/"/>\n<updated>${jour(entrees[0]?.le ?? naissance)}</updated>\n<author><name>${xml(createurNom || nom)}</name></author>\n${entrees.map((e) => `<entry xml:lang="${xml(e.langue)}"><id>${xml(e.id)}</id><title>${xml(e.titre)}</title><link href="${xml(e.lien)}"/><updated>${jour(e.le)}</updated><content type="text">${xml(e.texte)}</content></entry>`).join('\n')}\n</feed>\n`;
}
