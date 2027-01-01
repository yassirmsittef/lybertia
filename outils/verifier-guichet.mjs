// Vérifier le guichet et le Monde qu'une porte sert (P30) : chaque fichier que les navigateurs reçoivent d'elle (les pages,
// les scripts, les dictionnaires des langues) est comparé, octet pour octet, à celui d'une version signée de Lybertia. La page
// du guichet vient du serveur : un hébergeur ou une porte malhonnête pourrait la changer pour voler une phrase tapée dedans
// (D53). Cet outil le voit, pour ce que la porte lui sert, au moment où il la lit.
// Checking the front desk and the World a door serves (P30): each file browsers receive from it is compared, byte for byte,
// with the one of a signed Lybertia release, as two common browsers would ask for it.
//
//   node outils/verifier-guichet.mjs <adresse de la porte> lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifiant>:<empreinte> [--derniere lybertia-derniere.json] [--tout]
//
// Dans l'ordre :
//   1. la version, comme outils/verifier-version.mjs : la clé du créateur (prise à une source indépendante), ses deux
//      signatures, l'empreinte de l'archive. Une version qui n'est pas authentique : rien n'est comparé ;
//   2. la liste des fichiers servis, que CETTE version déclare dans src/fichiers-servis.json (le guichet, le Monde, l'atelier, les
//      dictionnaires des langues ; avec --tout, aussi les photos, les modèles et les polices) : la même que lit son serveur, et que
//      couvre la signature de la version (elle est dans l'archive). Puis ce qu'ils doivent contenir (lu dans l'archive), leur type
//      (déclaré dans la même liste) et la politique de sécurité de leurs pages (CSP_MONDE, lue dans son src/serveur.js). Rien de
//      l'archive n'est lancé : elle n'est que lue. Une version sans cette liste, ou dont le src/serveur.js lit par son nom un fichier
//      qu'elle ne déclare pas : rien n'est comparé ;
//   3. chaque adresse, demandée à la porte comme la demanderaient deux navigateurs courants (Safari sur un iPhone, puis
//      Chrome sur un ordinateur, avec un cookie de langue comme un visiteur qui revient) : chaque fichier à son adresse, et
//      chaque page aussi avec « ?lang=<langue> » pour chaque langue de l'interface (le lien du portail). Sans suivre de
//      redirection, sans jamais lire plus que la taille signée. Pour chaque réponse : le contenu, le type, la politique de
//      sécurité, et aucun en-tête qui ferait faire autre chose au navigateur (Refresh, Link, Set-Cookie, Clear-Site-Data,
//      Service-Worker-Allowed…). Il dit « identique », ou la liste de ce qui diffère.
// Ce que ça ne prouve pas : c'est un signal d'alarme, pas une preuve. Une porte peut servir autre chose à un autre visiteur
// (elle peut encore reconnaître l'outil à son adresse IP, à l'ordre de ses demandes, à HTTP/1.1 au lieu de HTTP/2), ou plus
// tard ; et un service worker posé par une autre page de la même adresse (le site, le portail) peut servir un autre guichet
// aux navigateurs qui y sont passés. Relancez-le de temps en temps, et depuis d'autres endroits ; un miroir peut le lancer
// chaque jour. Une installation qui ne tourne pas sur cette version signée (le dépôt du créateur, par exemple : la copie
// publique nettoie certains textes) montre des différences, à raison.
// Rend 0 si tout est identique, 1 sinon. Il n'écrit rien.
// D29 : il parle la langue du système, comme outils/verifier-version.mjs (PAYS_LANGUE=fr|en, sinon LC_ALL, LC_MESSAGES, LANG).
import { createHash } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { Agent as AgentHttp, request as requeteHttp } from 'node:http';
import { Agent as AgentHttps, request as requeteHttps } from 'node:https';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as zlib from 'node:zlib';
import { langueSysteme, lireCommande, lireFichier, montrer, verifier } from './verifier-version.mjs';

const textes = (langue) => (fr, en) => (langue === 'en' ? en : fr);
const sha256 = (o) => createHash('sha256').update(o).digest('hex');
// Une erreur dans les deux langues : le rapport prend la sienne.
const erreur = (fr, en) => Object.assign(new Error(fr), { en });
export const TEMPS_MS = 20_000, EN_MEME_TEMPS = 6, ESSAIS_429 = 2;

// ——— L'archive : un tar ustar compressé en gzip (outils/publier-version.mjs) ———
// Rend Map(chemin → octets), sans le dossier de tête (« lybertia-<version>/ »). Les en-têtes pax (« x ») et les noms longs de GNU
// (« L ») sont compris ; les liens et les dossiers sont ignorés.
export function lireArchive(gz) {
  const t = zlib.gunzipSync(gz), brut = new Map();
  const champ = (h, a, b) => { const s = h.subarray(a, b), z = s.indexOf(0); return (z >= 0 ? s.subarray(0, z) : s).toString('utf8'); };
  let nomLong = null;
  for (let i = 0; i + 512 <= t.length;) {
    const h = t.subarray(i, i + 512);
    if (h.every((x) => x === 0)) break;
    let somme = 0;
    for (let k = 0; k < 512; k += 1) somme += k >= 148 && k < 156 ? 32 : h[k];
    if (somme !== parseInt(champ(h, 148, 156).trim() || '-1', 8)) throw erreur('Archive abîmée (somme de contrôle d’un en-tête).', 'Damaged archive (checksum of a header).');
    const taille = parseInt(champ(h, 124, 136).trim() || '0', 8), type = String.fromCharCode(h[156] || 48), prefixe = champ(h, 345, 500);
    const contenu = t.subarray(i + 512, i + 512 + taille);
    i += 512 + Math.ceil(taille / 512) * 512;
    if (type === 'L') { nomLong = contenu.toString('utf8').replace(/\0+$/, ''); continue; }
    if (type === 'x') { const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(contenu.toString('utf8')); nomLong = m ? m[1] : nomLong; continue; }
    const chemin = nomLong ?? (prefixe ? `${prefixe}/${champ(h, 0, 100)}` : champ(h, 0, 100));
    nomLong = null;
    if (type === '0' || type === '7') brut.set(chemin, Buffer.from(contenu));
  }
  // Le dossier de tête : celui de src/serveur.js.
  const serveur = [...brut.keys()].find((c) => /(^|\/)src\/serveur\.js$/.test(c));
  if (!serveur) throw erreur('Cette archive n’a pas de src/serveur.js : ce n’est pas une version de Lybertia.', 'This archive has no src/serveur.js: it is not a Lybertia release.');
  const tete = serveur.slice(0, -'src/serveur.js'.length), fichiers = new Map();
  for (const [c, o] of brut) if (c.startsWith(tete)) fichiers.set(c.slice(tete.length), o);
  return fichiers;
}

// ——— Ce que la porte sert aux navigateurs, d'après la liste que déclare la version (src/fichiers-servis.json) ———
// Le type attendu, selon l'extension du fichier source : celui que déclare la version (src/fichiers-servis.json, « types »), avec lequel
// son serveur sert chacun (regard neuf sur ces restes : il n'est plus écrit deux fois) ; et ce qu'un navigateur demande pour lui.
const extension = (c) => /\.([a-z0-9]+)$/.exec(c)?.[1] ?? '';
// Rend [{ adresse, chemin, octets, type, page, destination, securite }] (octets : ce que la porte doit servir ; page : une page
// HTML, aussi demandée avec « ?lang= » ; destination : ce que le navigateur en fait, pour le demander comme lui ; securite :
// la porte doit l'envoyer avec la politique de sécurité des pages). Les derniers restes (D99) : la liste vient de
// src/fichiers-servis.json, que la version déclare et que son serveur lit (le guichet, le Monde, l'atelier et leurs modules, les
// dictionnaires des langues, servis comme src/dictionnaires.js les sert : l'interface et la constitution). Avant, l'outil la
// retrouvait dans le texte de src/serveur.js. Garde-fou : si ce src/serveur.js lit encore par son nom un fichier que la liste ne
// déclare pas, l'outil lève une erreur : il ne dit jamais « identique » sans l'avoir lu.
export function fichiersServis(fichiers, { tout = false } = {}) {
  let liste = null;
  try { liste = JSON.parse(fichiers.get('src/fichiers-servis.json')?.toString('utf8') ?? 'null'); } catch { liste = null; }
  const paire = (x) => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string');
  if (!liste || !Array.isArray(liste.guichet) || !liste.guichet.every(paire) || !liste.monde || !['page', 'script', 'atelier'].every((k) => paire(liste.monde[k])) || !Array.isArray(liste.monde.modules) || !liste.monde.modules.every(paire)
    || !liste.types || typeof liste.types !== 'object' || !Object.values(liste.types).every((t) => typeof t === 'string')) {
    throw erreur('cette version ne déclare pas ses fichiers servis (src/fichiers-servis.json) : prenez l’outil de cette version.', 'this release does not declare its served files (src/fichiers-servis.json): use the tool of this release.');
  }
  const serveur = fichiers.get('src/serveur.js')?.toString('utf8') ?? '', l = new Map();
  const garder = (adresse, chemin, octets = fichiers.get(chemin), securite = true) => {
    const ext = extension(chemin), page = ext === 'html';
    l.set(adresse, { adresse, chemin, octets: octets ?? null, type: Object.hasOwn(liste.types, ext) ? liste.types[ext] : null, page, securite, destination: page || ext === 'md' ? 'document' : ext === 'js' ? 'script' : ext === 'woff2' ? 'font' : adresse.startsWith('/images/') ? 'image' : 'empty' });
  };
  for (const [adresse, chemin] of [...liste.guichet, liste.monde.page, liste.monde.script, liste.monde.atelier, ...liste.monde.modules]) garder(adresse, chemin);
  // Chaque fichier que le serveur lit par son nom doit être déclaré : sinon, il servirait un fichier hors de la comparaison sans rien dire.
  // Regard neuf sur ces restes : les écritures connues sont cherchées, readFileSync(join(RACINE, '…')), lireServi('…') (celle du serveur
  // depuis D99), garderFichiers('…'), et tout chemin « src/… » écrit en clair. Reprise finale : aussi new URL('…', import.meta.url), un
  // chemin relatif à src/serveur.js (« ../src/guichet/x.js », « ./guichet/x.js »). Un chemin fait de morceaux (`src/${x}.js`) ne se situe
  // pas : il est refusé aussi. Seul src/serveur.js est lu, et seulement ces écritures : c'est un signal d'alarme, pas une preuve.
  const situes = new Set([...l.values()].map((f) => f.chemin));
  for (const g of Array.isArray(liste.gardes) ? liste.gardes : []) situes.add(String(g.dossier));
  const relatif = (c) => (c.includes('${') ? c : posix.normalize(posix.join('src', c)));
  const lus = [...[...serveur.matchAll(/(?:readFileSync\(\s*join\(\s*RACINE\s*,|lireServi\(|garderFichiers\()\s*(['"`])((?:(?!\1)[^\n])*)\1/g)].map((m) => m[2]),
    ...[...serveur.matchAll(/(['"`])(src\/(?:(?!\1)[^\s])*)\1/g)].map((m) => m[2]),
    ...[...serveur.matchAll(/new\s+URL\(\s*(['"`])((?:(?!\1)[^\n])*)\1\s*,\s*import\.meta\.url\s*\)/g)].map((m) => relatif(m[2]))];
  const inconnus = [...new Set(lus)].filter((c) => !situes.has(c)).sort();
  if (inconnus.length) throw erreur(`ce src/serveur.js sert des fichiers que cet outil ne sait pas situer (${inconnus.join(', ')}) : prenez l’outil de cette version.`, `this src/serveur.js serves files this tool cannot place (${inconnus.join(', ')}): use the tool of this release.`);
  if (liste.langues && typeof liste.langues.prefixe === 'string' && typeof liste.langues.dossier === 'string') {
    for (const [c, o] of fichiers) {
      if (!c.startsWith(`${liste.langues.dossier}/`)) continue;
      const m = /^([a-z]{2})\.json$/.exec(c.slice(liste.langues.dossier.length + 1));
      if (!m) continue;
      let d = null;
      try { d = JSON.parse(o.toString('utf8')); } catch { d = null; }
      garder(`${liste.langues.prefixe}${m[1]}.json`, c, d ? Buffer.from(JSON.stringify({ interface: d.interface ?? {}, constitution: d.constitution ?? {} })) : null);
    }
  }
  if (tout) {
    for (const g of Array.isArray(liste.gardes) ? liste.gardes : []) {
      const re = new RegExp(String(g.motif));
      for (const c of fichiers.keys()) { const nom = c.slice(String(g.dossier).length + 1); if (c.startsWith(`${g.dossier}/`) && !nom.includes('/') && re.test(nom)) garder(`${g.prefixe}${nom}`, c, undefined, false); }
    }
  }
  // Un script lancé en ouvrier (« new Worker('/adresse') ») : le navigateur le demande comme tel.
  for (const f of l.values()) if (f.destination === 'script' && f.octets) for (const m of f.octets.toString('utf8').matchAll(/new (?:Shared)?Worker\(\s*['"](\/[^'"]+)['"]/g)) { const o = l.get(m[1]); if (o) o.destination = 'worker'; }
  return [...l.values()].sort((a, b) => (a.adresse < b.adresse ? -1 : a.adresse > b.adresse ? 1 : 0));
}
// Les langues de l'interface de la version : le français, l'anglais, et celles de ses dictionnaires.
export const languesDe = (fichiers) => ['fr', 'en', ...[...fichiers.keys()].map((c) => /^src\/langues\/([a-z]{2})\.json$/.exec(c)?.[1]).filter(Boolean).sort()];
// La politique de sécurité des pages et des scripts (CSP_MONDE), « nosniff » et « no-referrer », lus dans le src/serveur.js de la version.
export function securiteDe(fichiers) {
  const s = fichiers.get('src/serveur.js')?.toString('utf8') ?? '', m = /const CSP_MONDE = (?:"([^"\n]+)"|'([^'\n]+)');/.exec(s);
  return { csp: m ? m[1] ?? m[2] : null, nosniff: /'X-Content-Type-Options': 'nosniff'/.test(s), sansReferent: /'Referrer-Policy': 'no-referrer'/.test(s) };
}

// ——— Demander comme un navigateur ———
// Deux navigateurs courants. Une porte qui reconnaissait l'outil à son « User-Agent: node » ne le peut plus ; elle le peut
// encore autrement (voir l'en-tête de ce fichier).
const CH = { 'sec-ch-ua': '"Google Chrome";v="143", "Chromium";v="143", "Not A(Brand";v="24"', 'sec-ch-ua-mobile': '?0', 'sec-ch-ua-platform': '"Windows"' };
export const NAVIGATEURS = Object.freeze([
  Object.freeze({ cle: 'safari', fr: 'Safari, iPhone', en: 'Safari, iPhone', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1', encodages: 'gzip, deflate, br', cookie: false }),
  Object.freeze({ cle: 'chrome', fr: 'Chrome, ordinateur', en: 'Chrome, computer', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', encodages: `gzip, deflate, br${typeof zlib.zstdDecompressSync === 'function' ? ', zstd' : ''}`, cookie: true }),
]);
const REGIONS = { fr: 'FR', en: 'US', de: 'DE', es: 'ES', it: 'IT', pt: 'BR', ru: 'RU', zh: 'CN', ja: 'JP', hi: 'IN', ar: 'SA', id: 'ID' };
const langues = (l) => (REGIONS[l] ? `${l}-${REGIONS[l]},${l};q=0.9${l === 'en' ? '' : ',en;q=0.8'}` : `${l},en;q=0.8`);
// Les en-têtes, dans l'ordre où ce navigateur les envoie, pour une destination (document, script, worker, empty, font, image).
export function entetesDe(nav, destination, { langue = 'fr', depuisLien = false } = {}) {
  const site = destination === 'document' && !depuisLien ? 'none' : 'same-origin', mode = destination === 'document' ? 'navigate' : destination === 'image' ? 'no-cors' : destination === 'worker' ? 'same-origin' : 'cors';
  const accept = destination === 'document' ? (nav.cle === 'chrome' ? 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')
    : destination === 'image' ? (nav.cle === 'chrome' ? 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8' : 'image/webp,image/avif,image/jxl,image/heic,image/heic-sequence,video/*;q=0.8,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5') : '*/*';
  const cookie = nav.cookie ? { Cookie: `pays_langue=${langue}` } : {};
  if (nav.cle === 'chrome') {
    return { Connection: 'keep-alive', ...CH, ...(destination === 'document' ? { 'Upgrade-Insecure-Requests': '1' } : {}), 'User-Agent': nav.ua, Accept: accept, 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': mode,
      ...(destination === 'document' ? { 'Sec-Fetch-User': '?1' } : {}), 'Sec-Fetch-Dest': destination, 'Accept-Encoding': nav.encodages, 'Accept-Language': langues(langue), ...cookie, ...(destination === 'document' ? { Priority: 'u=0, i' } : {}) };
  }
  return { 'Sec-Fetch-Dest': destination, 'User-Agent': nav.ua, Accept: accept, 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': mode, 'Accept-Language': langues(langue), ...(destination === 'document' ? { Priority: 'u=0, i' } : {}), 'Accept-Encoding': nav.encodages, ...cookie, Connection: 'keep-alive' };
}
// Les en-têtes qu'une porte n'a pas à ajouter : chacun fait faire autre chose au navigateur (aller ailleurs, charger un autre
// script, garder un cookie qui la ferait reconnaître, effacer les clés gardées, élargir un service worker, précharger une page).
export const ENTETES_INTERDITS = Object.freeze(['refresh', 'link', 'set-cookie', 'clear-site-data', 'service-worker-allowed', 'speculation-rules', 'supports-loading-mode', 'location']);
// La taille compressée au-delà de laquelle un fichier ne peut plus être celui qui est signé (l'incompressible y tient).
const borneCompressee = (n) => n + Math.ceil(n / 16) + 1024;
// GET, sans suivre de redirection, sans cookie gardé ; jamais plus de « max » octets lus. Rend { statut, entetes, corps, coupe }.
export function demanderHttp(adresse, { entetes = {}, max = Infinity, temps = TEMPS_MS, agents = null } = {}) {
  return new Promise((ok, ko) => {
    const u = new URL(adresse), https = u.protocol === 'https:', morceaux = [];
    let n = 0, fini = false, coupe = false, minuteur = null;
    const finir = (f) => { if (fini) return; fini = true; clearTimeout(minuteur); f(); };
    const req = (https ? requeteHttps : requeteHttp)(u, { method: 'GET', headers: entetes, agent: agents?.[https ? 'https' : 'http'] ?? false }, (res) => {
      res.on('data', (m) => {
        if (coupe) return;
        if (n + m.length > max) { morceaux.push(m.subarray(0, max - n)); n = max; coupe = true; res.destroy(); finir(() => ok({ statut: res.statusCode, entetes: res.headers, corps: Buffer.concat(morceaux), coupe })); return; }
        morceaux.push(m); n += m.length;
      });
      res.on('end', () => finir(() => ok({ statut: res.statusCode, entetes: res.headers, corps: Buffer.concat(morceaux), coupe })));
      res.on('error', (e) => finir(() => ko(e)));
      res.on('close', () => finir(() => (res.complete ? ok({ statut: res.statusCode, entetes: res.headers, corps: Buffer.concat(morceaux), coupe }) : ko(erreur('réponse coupée', 'response cut off')))));
    });
    minuteur = setTimeout(() => req.destroy(erreur(`pas de réponse en ${Math.round(temps / 1000)} s`, `no answer within ${Math.round(temps / 1000)} s`)), temps);
    req.on('error', (e) => finir(() => ko(e)));
    req.end();
  });
}
// Le corps tel que le navigateur le lit : décompressé, sans jamais dépasser « max » octets. Rend { octets } ou { plusLong } ou
// { illisible }.
function decoder(encodage, corps, max) {
  const e = String(encodage ?? '').trim().toLowerCase(), borne = { maxOutputLength: max + 1 };
  try {
    const o = !e || e === 'identity' ? corps : e === 'gzip' || e === 'x-gzip' ? zlib.gunzipSync(corps, borne) : e === 'br' ? zlib.brotliDecompressSync(corps, borne)
      : e === 'deflate' ? (() => { try { return zlib.inflateSync(corps, borne); } catch (x) { if (x?.code === 'ERR_BUFFER_TOO_LARGE') throw x; return zlib.inflateRawSync(corps, borne); } })()
        : e === 'zstd' && typeof zlib.zstdDecompressSync === 'function' ? zlib.zstdDecompressSync(corps, borne) : null;
    if (!o) return { illisible: e };
    return o.length > max ? { plusLong: true } : { octets: o };
  } catch (x) { return x?.code === 'ERR_BUFFER_TOO_LARGE' || x instanceof RangeError ? { plusLong: true } : { illisible: e }; }
}
const normaliser = (t) => String(t ?? '').toLowerCase().replace(/\s+/g, '');

// L'adresse d'une porte : son origine (http ou https, sans chemin).
export function lireAdresse(x) {
  const t = String(x ?? '').trim().replace(/\/+$/, '');
  let u;
  try { u = new URL(t); } catch { return null; }
  return /^https?:$/.test(u.protocol) && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash && !t.endsWith('#') && !t.endsWith('?') ? u.origin : null;
}
const attendreMs = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

// Rend { ok, version, courte, porte, compares, adresses, navigateurs, differences: [{ adresse, raison, navigateurs }], raisons,
// notes, avertissements } (navigateurs : leurs clés, « safari » et « chrome » ; le rapport les nomme). ok : la version est authentique ET chaque adresse a servi, aux deux navigateurs, le fichier signé,
// sans en-tête de trop. compares : les fichiers ; adresses : les adresses lues (les pages aussi avec « ?lang= »).
// demander : demanderHttp (les essais l'espionnent) ; attendre : la pause après un « 429 » (trop de demandes).
export async function verifierGuichet({ porte, declaration, archive, createur, derniere = null, tout = false, demander = demanderHttp, attendre = attendreMs, maintenant = Date.now(), langue = 'fr' }) {
  const T = textes(langue), origine = lireAdresse(porte), vide = { compares: 0, adresses: 0, differences: [], notes: [], avertissements: [] };
  if (!origine) return { ...vide, ok: false, porte, raisons: [T('L’adresse de la porte : « https://… » (son origine seule, sans chemin).', 'The door’s address: “https://…” (its origin only, without a path).')] };
  const v = verifier({ declaration, archive, createur, derniere, maintenant, langue });
  const base = { porte: origine, version: v.version, courte: v.courte ?? null, notes: v.notes ?? [], avertissements: v.avertissements ?? [] };
  if (!v.ok) return { ...vide, ...base, ok: false, raisons: [T('La version n’est pas authentique : rien n’a été comparé.', 'The release is not authentic: nothing was compared.'), ...v.raisons] };
  let fichiers, servis;
  try { fichiers = lireArchive(archive); } catch (e) { return { ...vide, ...base, ok: false, raisons: [T(`Archive illisible : ${e.message}`, `Unreadable archive: ${e.en ?? e.message}`)] }; }
  try { servis = fichiersServis(fichiers, { tout }); } catch (e) { return { ...vide, ...base, ok: false, raisons: [T(`Rien n’a été comparé : ${e.message}`, `Nothing was compared: ${e.en ?? e.message}`)] }; }
  if (!servis.some((f) => f.adresse === '/pays/entrer')) return { ...vide, ...base, ok: false, raisons: [T('Cette version ne dit pas où est servi le guichet (/pays/entrer) : rien n’a été comparé.', 'This release does not say where the front desk is served (/pays/entrer): nothing was compared.')] };
  const securite = securiteDe(fichiers);
  if (!securite.csp) return { ...vide, ...base, ok: false, raisons: [T('Cette version ne dit pas la politique de sécurité de ses pages (CSP_MONDE) : rien n’a été comparé.', 'This release does not state the security policy of its pages (CSP_MONDE): nothing was compared.')] };
  // Ce qu'on demande : chaque fichier à son adresse ; chaque page aussi avec « ?lang= », pour chaque langue de l'interface.
  // Les photos, les modèles et les polices (--tout) ne sont demandés qu'une fois : ce ne sont pas des programmes.
  const demandes = [];
  for (const f of servis) {
    demandes.push({ f, adresse: f.adresse, langue: 'fr', lourd: !f.securite });
    if (f.page) for (const l of languesDe(fichiers)) demandes.push({ f, adresse: `${f.adresse}?lang=${l}`, langue: l, lien: true });
  }
  const problemes = new Map(), noter = (adresse, raison, nav) => { const k = `${adresse}\0${raison}`; if (!problemes.has(k)) problemes.set(k, { adresse, raison, navigateurs: [] }); problemes.get(k).navigateurs.push(nav.cle); };
  const lireUne = async (d, nav, agents) => {
    const { f } = d, noterIci = (raison) => noter(d.adresse, raison, nav);
    if (!f.octets) { noterIci(T(`absent de l’archive (${f.chemin})`, `missing from the archive (${f.chemin})`)); return; }
    let r;
    for (let essai = 0; ; essai += 1) {
      try { r = await demander(`${origine}${d.adresse}`, { entetes: entetesDe(nav, f.destination, { langue: d.langue, depuisLien: d.lien }), max: borneCompressee(f.octets.length), temps: TEMPS_MS, agents }); }
      catch (e) { noterIci(T(`injoignable (${e.message})`, `unreachable (${e.en ?? e.message})`)); return; }
      if (r.statut !== 429 || essai >= ESSAIS_429) break;
      const apres = Number(r.entetes?.['retry-after']);
      await attendre(Number.isFinite(apres) && apres >= 0 && apres <= 300 ? apres * 1000 : 61_000);
    }
    if (r.statut !== 200) {
      const vers = r.entetes?.location === undefined ? '' : montrer(r.entetes.location, 200);
      noterIci(r.statut >= 300 && r.statut < 400 ? T(`redirigé (HTTP ${r.statut}${vers ? ` vers ${vers}` : ''})`, `redirected (HTTP ${r.statut}${vers ? ` to ${vers}` : ''})`) : r.statut === 404 ? T('absent (HTTP 404)', 'missing (HTTP 404)') : T(`erreur (HTTP ${r.statut})`, `error (HTTP ${r.statut})`));
      return;
    }
    // Les en-têtes : aucun de trop ; la politique de sécurité et le type de la version.
    const e = r.entetes ?? {}, trop = ENTETES_INTERDITS.filter((x) => e[x] !== undefined);
    if (trop.length) noterIci(T(`en-tête qui fait faire autre chose au navigateur : ${trop.map((x) => `${x}: ${[].concat(e[x]).join(' | ').slice(0, 120)}`).join(' ; ')}`, `header that makes the browser do something else: ${trop.map((x) => `${x}: ${[].concat(e[x]).join(' | ').slice(0, 120)}`).join('; ')}`));
    if (f.securite && e['content-security-policy'] !== securite.csp) noterIci(T(`politique de sécurité différente (servie « ${String(e['content-security-policy'] ?? 'aucune').slice(0, 200)} »)`, `different security policy (served “${String(e['content-security-policy'] ?? 'none').slice(0, 200)}”)`));
    if (f.type && normaliser(e['content-type']) !== normaliser(f.type)) noterIci(T(`type différent (servi « ${String(e['content-type'] ?? 'aucun').slice(0, 80)} », signé « ${f.type} »)`, `different type (served “${String(e['content-type'] ?? 'none').slice(0, 80)}”, signed “${f.type}”)`));
    if (f.securite && securite.nosniff && normaliser(e['x-content-type-options']) !== 'nosniff') noterIci(T('sans « X-Content-Type-Options: nosniff »', 'without “X-Content-Type-Options: nosniff”'));
    // Audit de décembre : sans cet en-tête, le navigateur dit de quelle page il vient, ce que cet outil ne fait pas : la porte reconnaissait un vrai
    // visiteur, et ne changeait le guichet que pour lui.
    if (f.securite && securite.sansReferent && normaliser(e['referrer-policy']) !== 'no-referrer') noterIci(T('sans « Referrer-Policy: no-referrer » (la porte peut reconnaître un vrai visiteur, et ne changer la page que pour lui)', 'without “Referrer-Policy: no-referrer” (the door can recognise a real visitor, and change the page only for them)'));
    // Le contenu, décompressé comme le ferait le navigateur, jamais plus que la taille signée (plus un octet).
    const lu = r.coupe ? { plusLong: true } : decoder(e['content-encoding'], r.corps, f.octets.length);
    if (lu.plusLong) noterIci(T('contenu différent (plus long que le fichier signé)', 'different content (longer than the signed file)'));
    else if (lu.illisible !== undefined) noterIci(T(`contenu illisible (encodage « ${lu.illisible} »)`, `unreadable content (encoding “${lu.illisible}”)`));
    else if (!lu.octets.equals(f.octets)) noterIci(T(`contenu différent (SHA-256 servi ${sha256(lu.octets).slice(0, 16)}…, signé ${sha256(f.octets).slice(0, 16)}…)`, `different content (SHA-256 served ${sha256(lu.octets).slice(0, 16)}…, signed ${sha256(f.octets).slice(0, 16)}…)`));
  };
  for (const nav of NAVIGATEURS) {
    // Comme un navigateur : six connexions gardées ouvertes, au plus.
    const agents = { http: new AgentHttp({ keepAlive: true, maxSockets: EN_MEME_TEMPS }), https: new AgentHttps({ keepAlive: true, maxSockets: EN_MEME_TEMPS }) };
    try {
      const liste = demandes.filter((d) => !d.lourd || nav === NAVIGATEURS[0]);
      for (let i = 0; i < liste.length; i += EN_MEME_TEMPS) await Promise.all(liste.slice(i, i + EN_MEME_TEMPS).map((d) => lireUne(d, nav, agents)));
    } finally { agents.http.destroy(); agents.https.destroy(); }
  }
  const differences = [...problemes.values()].sort((a, b) => (a.adresse < b.adresse ? -1 : a.adresse > b.adresse ? 1 : a.raison < b.raison ? -1 : a.raison > b.raison ? 1 : 0));
  return { ...base, ok: differences.length === 0, compares: servis.length, adresses: demandes.length, navigateurs: NAVIGATEURS.map((n) => n.cle), differences, raisons: [] };
}

// Le rapport, ligne par ligne, dans la langue de la machine. Huitième audit (LENTEURS-1) : une raison recopie des en-têtes de la porte
// (Location, Content-Type…) ; chaque ligne passe donc par « montrer » : une commande de terminal s'y voit, elle n'agit pas.
export const rapport = (r, langue = 'fr') => lignesRapport(r, langue).map((x) => { const marge = /^ */.exec(x)[0]; return marge + montrer(x.slice(marge.length), 1500); });
function lignesRapport(r, langue) {
  const T = textes(langue), l = [], tous = r.navigateurs ?? [], nom = (cle) => { const n = NAVIGATEURS.find((x) => x.cle === cle); return n ? T(n.fr, n.en) : cle; };
  const alarme = T('  · Pour ce que la porte a servi à cet outil, maintenant : elle peut servir autre chose à d’autres (selon leur adresse, un cookie, l’heure), et un service worker posé par une autre page de cette adresse peut servir un autre guichet. C’est un signal d’alarme, pas une preuve.',
    '  · For what the door served this tool, now: it may serve something else to others (depending on their address, a cookie, the time), and a service worker set by another page of this address may serve another front desk. This is an alarm signal, not a proof.');
  if (r.ok) {
    l.push(T(`✓ Identique : les ${r.compares} fichiers du guichet et du Monde servis par ${r.porte} (${r.adresses} adresses, demandées comme ${tous.map(nom).join(' puis ')}) sont ceux de Lybertia ${r.version}, signée par la clé du créateur (${r.courte}).`,
      `✓ Identical: the ${r.compares} files of the front desk and the World served by ${r.porte} (${r.adresses} addresses, asked for as ${tous.map(nom).join(' then ')}) are those of Lybertia ${r.version}, signed by the creator’s key (${r.courte}).`));
    l.push(alarme);
  } else if (r.differences?.length) {
    const n = new Set(r.differences.map((d) => d.adresse)).size;
    l.push(T(`✗ Différent : ${n} des ${r.adresses} adresses lues sur ${r.porte} ne serv${n > 1 ? 'ent' : ''} pas exactement Lybertia ${r.version}. N’y tapez pas votre phrase de secours.`,
      `✗ Different: ${n} of the ${r.adresses} addresses read on ${r.porte} ${n > 1 ? 'do' : 'does'} not serve exactly Lybertia ${r.version}. Do not type your recovery phrase there.`));
    for (const d of r.differences) l.push(`  - ${d.adresse}${d.navigateurs.length < tous.length ? ` (${d.navigateurs.map(nom).join(', ')})` : ''}${T(' : ', ': ')}${d.raison}`);
    l.push(alarme);
  } else {
    l.push(T('✗ Rien n’a été comparé.', '✗ Nothing was compared.'));
    for (const x of r.raisons ?? []) l.push(`  - ${x}`);
  }
  for (const x of r.notes ?? []) l.push(`  · ${x}`);
  for (const x of r.avertissements ?? []) l.push(`  ⚠ ${x}`);
  return l;
}

// (le chemin réel : un dossier temporaire peut passer par un lien symbolique, /var et /private/var sur un Mac)
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && lance()) {
  const L = langueSysteme(), T = textes(L);
  // LENTEURS-12 : une porte et une version à la fois, et aucun mot ignoré sans le dire.
  const a = process.argv.slice(2);
  let c = {}, refus = null;
  try {
    c = lireCommande(a.filter((x) => x !== '--tout')); const autre = c.autres.find((x) => !/^https?:\/\//.test(x));
    if (autre !== undefined) throw Object.assign(new Error(`un mot inconnu (« ${montrer(autre, 120)} »)`), { en: `an unknown word (“${montrer(autre, 120)}”)` });
    if (c.autres.length > 1) throw Object.assign(new Error('une porte à la fois'), { en: 'one door at a time' });
  } catch (e) { refus = T(`✗ La commande ne se lit pas : ${e.message}. Rien n’est vérifié.`, `✗ The command cannot be read: ${e.en}. Nothing is checked.`); }
  const { declarationF, archiveF } = c, porte = c.autres?.[0], createur = c.createur ?? process.env.LYBERTIA_CLE_CREATEUR;
  if (refus) { console.log(refus); process.exitCode = 1; }
  else if (!porte || !declarationF || !archiveF || !createur) {
    console.log(T('Usage : node outils/verifier-guichet.mjs <adresse de la porte> lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifiant>:<empreinte> [--derniere lybertia-derniere.json] [--tout]\n(la clé du créateur, prise à une source indépendante : ses déclarations signées, ses réseaux)',
      'Usage: node outils/verifier-guichet.mjs <door address> lybertia-<version>.version.json lybertia-<version>.tar.gz --createur <identifier>:<fingerprint> [--derniere lybertia-derniere.json] [--tout]\n(the creator’s key, taken from an independent source: his signed statements, his networks)'));
    process.exitCode = 1;
  } else {
    const derniereF = c.derniereF ?? join(dirname(declarationF), 'lybertia-derniere.json');
    let r;
    try {
      let derniere = null;
      try { derniere = existsSync(derniereF) ? lireFichier(derniereF) : null; } catch { derniere = { illisible: true }; }
      r = await verifierGuichet({ porte, declaration: lireFichier(declarationF), archive: lireFichier(archiveF, { json: false }), createur, derniere, tout: a.includes('--tout'), langue: L });
    } catch (e) { r = { ok: false, differences: [], raisons: [T(`Lecture impossible : ${e.message}`, `Cannot read: ${e.en ?? e.message}`)] }; }
    for (const x of rapport(r, L)) console.log(x);
    // La liste peut être longue (la porte écrit une partie de chaque ligne) : le verdict revient à la fin.
    if (r.differences?.length) console.log(T('✗ Ce que cette porte sert n’est pas la version signée : n’y tapez pas votre phrase de secours.', '✗ What this door serves is not the signed release: do not type your recovery phrase there.'));
    if (!r.ok) process.exitCode = 1;
  }
}
