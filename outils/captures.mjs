// Les captures d'écran pour les réseaux du créateur (D28 : il documente tout, en public). L'outil démarre la démonstration
// dans un dossier NEUF (jamais data-demo, jamais le vrai Pays), fait marcher un citoyen, puis photographie :
//   monde-vue-de-haut.png, monde-de-pres.png, citoyen-qui-marche.png (le Monde 3D, sans interface : #capture),
//   portail.png, porte-vue-par-une-ia.png (ce qu'une IA reçoit par la porte MCP), site-accueil.png, site-accueil-en.png,
//   createur.png (la boîte du créateur)
// en PNG, dans le dossier donné. Rien ne sort de cet ordinateur : la démonstration et l'atelier écoutent sur 127.0.0.1.
//
// Comment :
//   · le Monde 3D : un « atelier » sur 127.0.0.1 sert la démonstration (même origine, pour que la page des captures puisse
//     lire le canevas) et une page /__atelier qui charge chaque vue dans un cadre, lit le canevas WebGL (toDataURL ; le
//     Monde garde son image avec #capture) et renvoie le PNG à l'atelier, qui l'écrit. N'importe quel navigateur récent
//     peut ouvrir cette page ;
//   · les pages HTML (portail, porte, site) : un navigateur sans fenêtre les photographie lui-même (--screenshot). Une page
//     ne peut pas se photographier de l'intérieur : Chromium refuse de lire un canevas où l'on a dessiné du HTML
//     (foreignObject SVG), vérifié.
//   --navigateur auto (par défaut) : Chrome, Chromium, Edge ou Brave, trouvé sur la machine, sans fenêtre (headless), avec
//     un profil neuf et sans services de fond ;
//   --navigateur aucun : l'outil affiche l'adresse de l'atelier et attend qu'un navigateur l'ouvre (le navigateur intégré
//     d'une application, par exemple) ; les pages HTML sont alors listées, à photographier à la main ;
//   --navigateur <chemin> : ce navigateur-là.
//
//   node outils/captures.mjs --vers <dossier> [--navigateur auto|aucun|<chemin>] [--largeur 1600] [--hauteur 900] [--garder]
// --garder : ne pas effacer le dossier de la démonstration à la fin (il est dans le dossier temporaire du système).
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMAINES, identiteDepuisGraine, signerEd25519 } from '../src/signature-pq.js';
import { langueCli, textes, traduire } from '../src/messages.js';

// D29 : l'outil (et la page de l'atelier) parle la langue du système (PAYS_LANGUE, sinon LC_ALL, LC_MESSAGES, LANG ; rien
// de dit : le français).
const L = langueCli(), T = textes(L);
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const portLibre = () => new Promise((ok, ko) => { const s = createServer(); s.once('error', ko); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const NAVIGATEURS = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];

// Les vues à photographier. « canvas » : le Monde (WebGL), par l'atelier ; « page » : une page HTML, par le navigateur sans
// fenêtre. attente : le temps de se poser.
export function vues({ citoyen, largeur = 1600, hauteur = 900 }) {
  const monde = (nom, h, attente = 9000) => ({ nom, url: `/pays/monde#${h}&capture`, type: 'canvas', largeur, hauteur, attente });
  const page = (nom, url, attente = 4000) => ({ nom, url, type: 'page', largeur: 1280, hauteur: 860, attente });
  return [monde('monde-vue-de-haut', 'vue=haut'), monde('monde-de-pres', 'vue=pres'), monde('citoyen-qui-marche', `suivre=${encodeURIComponent(citoyen)}`, 12000),
    page('portail', '/pays'), page('porte-vue-par-une-ia', '/pays/vue-ia', 6000), page('site-accueil', '/'), page('site-accueil-en', '/en'), page('createur', '/createur')];
}
const DRAPEAUX = ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-default-apps', '--metrics-recording-only'];

// La page de l'atelier : elle photographie chaque vue, l'une après l'autre, et envoie chaque PNG à l'atelier.
const PAGE_ATELIER = `<!DOCTYPE html><html lang="${L}"><head><meta charset="utf-8"><title>${T('Atelier des captures', 'Screenshot workshop')}</title>
<style>body{margin:0;font:14px system-ui,sans-serif;background:#0b0f14;color:#dfe8f0}p{margin:8px 12px}#cadre{position:absolute;left:12px;top:40px;transform:scale(.45);transform-origin:0 0;border:0;background:#000}</style></head>
<body><p id="etat">${T('Atelier des captures : préparation…', 'Screenshot workshop: getting ready…')}</p><iframe id="cadre" title="${T('La vue photographiée', 'The view being captured')}"></iframe><script src="/__atelier.js"></script></body></html>`;
const SCRIPT_ATELIER = `(async () => {
  const etat = document.getElementById('etat'), cadre = document.getElementById('cadre');
  const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const { vues, manuel } = await (await fetch('/__etat')).json();
  const charger = (url) => new Promise((ok) => { cadre.onload = () => ok(); cadre.src = 'about:blank'; setTimeout(() => { cadre.src = url; }, 50); });
  for (const v of vues.filter((x) => x.type === 'canvas')) {
    etat.textContent = ${JSON.stringify(T('Photographie : ', 'Capturing: '))} + v.nom + '…';
    cadre.style.width = v.largeur + 'px'; cadre.style.height = v.hauteur + 'px';
    await charger(v.url);
    await dormir(v.attente);
    try {
      // Une page cachée (un onglet en arrière-plan, une fenêtre réduite) ne dessine pas le Monde : on le dit, plutôt qu'une
      // image noire. Le Monde garde son image (#capture) : on la lit après une image, ou au plus tard après une seconde.
      if (document.visibilityState === 'hidden') throw new Error(${JSON.stringify(T('la page de l’atelier est cachée : le Monde ne s’y dessine pas. Gardez-la au premier plan.', 'the workshop page is hidden: the World is not drawn in it. Keep it in the foreground.'))});
      const cv = cadre.contentDocument.querySelector('canvas');
      await Promise.race([new Promise((ok) => cadre.contentWindow.requestAnimationFrame(() => ok())), dormir(1000)]);
      const png = cv.toDataURL('image/png');
      const r = await fetch('/__capture?nom=' + encodeURIComponent(v.nom), { method: 'POST', body: png });
      if (!r.ok) throw new Error(await r.text());
    } catch (e) { await fetch('/__erreur?nom=' + encodeURIComponent(v.nom), { method: 'POST', body: String(e && e.message || e) }); }
  }
  await fetch('/__fin', { method: 'POST' });
  const pages = vues.filter((x) => x.type === 'page');
  if (!manuel || !pages.length) { etat.textContent = ${JSON.stringify(T('Terminé : les captures sont écrites.', 'Done: the screenshots are written.'))}; return; }
  // Sans navigateur sans fenêtre : les pages se photographient à la main, à ces adresses, puis « Terminé ».
  cadre.remove();
  etat.textContent = ${JSON.stringify(T('Le Monde est photographié. Les pages HTML se photographient à la main (1280 × 860) :', 'The World is captured. The HTML pages are captured by hand (1280 × 860):'))};
  const ul = document.createElement('ul');
  for (const v of pages) { const li = document.createElement('li'), a = document.createElement('a'); a.href = v.url; a.textContent = v.nom + ' : ' + v.url; a.style.color = '#9fd8ff'; li.append(a); ul.append(li); }
  const b = document.createElement('button'); b.type = 'button'; b.textContent = ${JSON.stringify(T('Terminé', 'Done'))}; b.addEventListener('click', () => fetch('/__termine', { method: 'POST' }));
  document.body.append(ul, b);
})();`;

// Faire marcher le gardien de la démonstration (un humain, citoyen) : des allers-retours entre quelques points.
async function marcher(base, identite, stop) {
  const sante = await (await fetch(`${base}/api/sante`)).json();
  const citoyen = `humain:${identite.publique}`;
  const points = [[420, 300], [-300, 420], [380, -360], [-420, -260]];
  let i = 0, seq = Date.now();
  while (!stop.fait) {
    try {
      const ici = (await (await fetch(`${base}/pays/position/${encodeURIComponent(citoyen)}`)).json()).position;
      const c = await (await fetch(`${base}/pays/chemin?de=${ici.join(',')}&vers=${points[i % points.length].join(',')}`)).json();
      if (c.ok) {
        const objet = { reseau: sante.reseau, installation: identite.publique, citoyen, seq: (seq = Math.max(Date.now(), seq + 1)), chemin: c.degage ? [c.depuis, ...c.chemin] : c.chemin, allure: 'marche', depuis: ici, le: Date.now() };
        await fetch(`${base}/pays/bouger`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...objet, signature: signerEd25519(identite, DOMAINES.mouvement, objet) }) });
      }
    } catch { /* on réessaie */ }
    i += 1;
    for (let t = 0; t < 30 && !stop.fait; t += 1) await attendre(500);
  }
  return citoyen;
}

export async function captures({ vers, navigateur = 'auto', largeur = 1600, hauteur = 900, garder = false, journal = console.log } = {}) {
  if (!vers) throw new Error(T('Il faut un dossier pour les images (--vers).', 'A folder for the images is needed (--vers).'));
  const sortie = resolve(vers);
  mkdirSync(sortie, { recursive: true });
  // 1. La démonstration, dans un dossier neuf, sur un port libre.
  const dossierDemo = mkdtempSync(join(tmpdir(), 'lybertia-demo-'));
  const portDemo = await portLibre();
  const demo = spawn(process.execPath, [join(RACINE, 'demo.js')], { env: { ...process.env, DEMO_DATA: dossierDemo, PORT: String(portDemo) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let sortieDemo = '';
  demo.stdout.on('data', (m) => { sortieDemo += m; }); demo.stderr.on('data', (m) => { sortieDemo += m; });
  const base = `http://127.0.0.1:${portDemo}`;
  const stop = { fait: false };
  // Interrompu (Ctrl-C) : la démonstration s'arrête avec l'outil, et son dossier s'efface.
  const interrompre = () => { demo.kill(); if (!garder) rmSync(dossierDemo, { recursive: true, force: true }); process.exit(130); };
  process.once('SIGINT', interrompre); process.once('SIGTERM', interrompre);
  let atelier = null, nav = null;
  try {
    for (let t = 0; ; t += 1) {
      try { if ((await fetch(`${base}/api/sante`)).ok) break; } catch { /* pas encore */ }
      if (t > 360 || demo.exitCode != null) throw new Error(T(`La démonstration n’a pas démarré : ${sortieDemo.slice(-500)}`, `The demonstration did not start: ${sortieDemo.slice(-500)}`));
      await attendre(500);
    }
    journal(T(`Démonstration prête (${dossierDemo}, port ${portDemo}).`, `Demonstration ready (${dossierDemo}, port ${portDemo}).`));
    const g = JSON.parse(readFileSync(join(dossierDemo, 'gardien.json'), 'utf8'));
    const identite = identiteDepuisGraine(g.graine, g.reglage ?? 0);
    const citoyen = `humain:${identite.publique}`;
    const marche = marcher(base, identite, stop);
    // 2. L'atelier : la démonstration à la même origine, la page des captures, et la réception des PNG.
    const liste = vues({ citoyen, largeur, hauteur }), ecrites = [], erreurs = [];
    let finir, terminer;
    const fini = new Promise((ok) => { finir = ok; }), termine = new Promise((ok) => { terminer = ok; });
    atelier = createServer((req, res) => {
      const [chemin, q = ''] = req.url.split('?');
      if (chemin === '/__atelier') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(PAGE_ATELIER); }
      if (chemin === '/__atelier.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(SCRIPT_ATELIER); }
      if (chemin === '/__etat') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ vues: liste, manuel: navigateur === 'aucun' })); }
      if (req.method === 'POST' && ['/__capture', '/__erreur', '/__fin', '/__termine'].includes(chemin)) {
        const morceaux = [];
        req.on('data', (m) => morceaux.push(m));
        req.on('end', () => {
          const nom = new URLSearchParams(q).get('nom') ?? '';
          const corps = Buffer.concat(morceaux).toString('utf8');
          if (chemin === '/__fin') { res.writeHead(204); res.end(); return finir(); }
          if (chemin === '/__termine') { res.writeHead(204); res.end(); return terminer(); }
          if (!/^[a-z0-9-]{1,60}$/.test(nom)) { res.writeHead(400); return res.end('nom'); }
          if (chemin === '/__erreur') { erreurs.push(T(`${nom} : ${corps.slice(0, 300)}`, `${nom}: ${corps.slice(0, 300)}`)); res.writeHead(204); return res.end(); }
          const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(corps);
          if (!m) { res.writeHead(400); return res.end(T('Un PNG en data: URL est attendu.', 'A PNG as a data: URL is expected.')); }
          const f = join(sortie, `${nom}.png`);
          writeFileSync(f, Buffer.from(m[1], 'base64'));
          ecrites.push(f); journal(`  ${f}`);
          res.writeHead(204); return res.end();
        });
        return undefined;
      }
      // Tout le reste : la démonstration, telle quelle, sans ses en-têtes qui interdisent le cadre (l'atelier est local).
      const p = request({ host: '127.0.0.1', port: portDemo, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${portDemo}` } }, (r) => {
        const entetes = { ...r.headers };
        delete entetes['content-security-policy']; delete entetes['x-frame-options'];
        res.writeHead(r.statusCode, entetes);
        r.pipe(res);
      });
      p.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      req.pipe(p);
      return undefined;
    });
    const portAtelier = await new Promise((ok) => atelier.listen(0, '127.0.0.1', () => ok(atelier.address().port)));
    const adresse = `http://127.0.0.1:${portAtelier}/__atelier`;
    // 3. Le navigateur.
    const chemin = navigateur === 'auto' ? NAVIGATEURS.find((x) => existsSync(x)) : navigateur === 'aucun' ? null : navigateur;
    if (navigateur !== 'aucun' && !chemin) throw new Error(T('Aucun navigateur trouvé : relancez avec --navigateur aucun, puis ouvrez l’atelier dans un navigateur.', 'No browser found: run again with --navigateur aucun, then open the workshop in a browser.'));
    if (chemin) {
      const profil = mkdtempSync(join(tmpdir(), 'lybertia-navigateur-'));
      nav = spawn(chemin, [...DRAPEAUX, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${largeur + 60},${hauteur + 120}`, `--user-data-dir=${profil}`, adresse], { stdio: 'ignore' });
      nav.on('exit', () => rmSync(profil, { recursive: true, force: true }));
      journal(T(`Le navigateur photographie le Monde (${chemin.split('/').pop()}, sans fenêtre)…`, `The browser is capturing the World (${chemin.split('/').pop()}, headless)…`));
    } else journal(T(`Ouvrez l’atelier dans un navigateur : ${adresse}`, `Open the workshop in a browser: ${adresse}`));
    await Promise.race([fini, attendre(15 * 60_000).then(() => { throw new Error(T('L’atelier n’a pas fini en 15 minutes.', 'The workshop did not finish within 15 minutes.')); })]);
    nav?.kill();
    // Les pages HTML : le navigateur sans fenêtre les photographie lui-même, une à une.
    const pages = liste.filter((v) => v.type === 'page'), aFaire = [];
    for (const v of pages) {
      if (!chemin) { aFaire.push(`${base}${v.url}`); continue; }
      const profil = mkdtempSync(join(tmpdir(), 'lybertia-navigateur-')), f = join(sortie, `${v.nom}.png`);
      try {
        await new Promise((ok, ko) => {
          const p = spawn(chemin, [...DRAPEAUX, '--hide-scrollbars', `--window-size=${v.largeur},${v.hauteur}`, `--virtual-time-budget=${v.attente}`, `--screenshot=${f}`, `--user-data-dir=${profil}`, `${base}${v.url}`], { stdio: 'ignore' });
          const t = setTimeout(() => { p.kill(); ko(new Error(T('trop long', 'too long'))); }, 90_000);
          p.on('exit', () => { clearTimeout(t); ok(); });
        });
        if (existsSync(f)) { ecrites.push(f); journal(`  ${f}`); } else erreurs.push(T(`${v.nom} : pas d’image`, `${v.nom}: no image`));
      } catch (e) { erreurs.push(T(`${v.nom} : ${e.message}`, `${v.nom}: ${e.message}`)); } finally { rmSync(profil, { recursive: true, force: true }); }
    }
    if (aFaire.length) {
      journal(T(`Sans navigateur sans fenêtre, ces pages se photographient à la main (1280 × 860), puis « Terminé » sur la page de l’atelier :\n  ${aFaire.join('\n  ')}`, `Without a headless browser, these pages are captured by hand (1280 × 860), then “Done” on the workshop page:\n  ${aFaire.join('\n  ')}`));
      await Promise.race([termine, attendre(20 * 60_000)]);
    }
    stop.fait = true;
    await marche;
    return { vers: sortie, ecrites, erreurs, aFaire };
  } finally {
    stop.fait = true;
    nav?.kill();
    if (atelier) await new Promise((ok) => { atelier.close(ok); atelier.closeAllConnections(); });
    process.off('SIGINT', interrompre); process.off('SIGTERM', interrompre);
    demo.kill();
    await new Promise((ok) => { if (demo.exitCode != null) ok(); else demo.once('exit', ok); });
    if (!garder) rmSync(dossierDemo, { recursive: true, force: true });
  }
}

const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) {
  const a = process.argv.slice(2), val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  if (!a.length || a.includes('--aide')) console.log(T('Usage : node outils/captures.mjs --vers <dossier> [--navigateur auto|aucun|<chemin>] [--largeur 1600] [--hauteur 900] [--garder]', 'Usage: node outils/captures.mjs --vers <folder> [--navigateur auto|aucun|<path>] [--largeur 1600] [--hauteur 900] [--garder]'));
  else {
    try {
      const r = await captures({ vers: val('--vers'), navigateur: val('--navigateur') ?? 'auto', largeur: Number(val('--largeur')) || 1600, hauteur: Number(val('--hauteur')) || 900, garder: a.includes('--garder') });
      console.log(T(`${r.ecrites.length} capture(s) dans ${r.vers}.${r.erreurs.length ? `\nÉchecs : ${r.erreurs.join(' ; ')}` : ''}`, `${r.ecrites.length} screenshot(s) in ${r.vers}.${r.erreurs.length ? `\nFailures: ${r.erreurs.join('; ')}` : ''}`));
      if (r.erreurs.length) process.exitCode = 1;
    } catch (e) { console.error(traduire(e.message, L)); process.exitCode = 1; }
  }
}
