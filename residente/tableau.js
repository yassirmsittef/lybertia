// Le tableau de bord d'une Résidente : ce qu'elle a fait et son budget, en LECTURE SEULE, sur 127.0.0.1 seulement.
// Il ne montre jamais un secret (ni sa clé, ni ses notes chiffrées, ni ses pensées) : seulement son journal de vie (ses
// actes, déjà publics dans le Pays pour la plupart), son budget et son prochain réveil. Aucune action : on ne peut rien
// lui ordonner d'ici (principe 1 : personne derrière ses décisions). L'arrêt de l'hôte reste un fichier (ARRET), posé à
// la main, hors de ce tableau.
// Une panne du moteur s'y voit (2026-12-10) : une alerte en haut (« le moteur n'a pas répondu », combien de réveils de
// suite, la dernière raison), et les lignes « Panne du moteur » du journal ; un nom par défaut est dit comme tel. Les
// preuves aussi : une exécution gardée (son dossier, les empreintes de son code et de sa sortie), une page lue, et les
// preuves auxquelles une parole est reliée.
//   GET /           la page (sans JavaScript, rafraîchie toutes les 30 secondes)
//   GET /etat.json  la même chose en JSON
// Toute autre méthode : 405. Un en-tête Host qui n'est pas cette machine : 421 (contre le détournement par DNS).
import { createServer } from 'node:http';

const HOTES = new Set(['127.0.0.1', '[::1]', 'localhost']);
const echapper = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const date = (t) => (t ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) : '—');

const LIBELLES = { naissance: 'Naissance', reveil: 'Réveil', acte: 'Acte', lecture: 'Lecture', refus: 'Refus', sommeil: 'Sommeil', recu: 'Reçu de réveil', alerte: 'Alerte', erreur: 'Erreur',
  panne: 'Panne du moteur', reprise: 'Reprise du moteur', atelier: 'Atelier', internet: 'Internet', diagnostic: 'Diagnostic' };
const court = (x) => `${echapper(String(x ?? '').slice(0, 12))}…`;
// Une preuve, en une ligne : ce qui a été lu ou calculé, et ses empreintes (SHA-256 en base64url, les 12 premiers signes).
export function textePreuve(p) {
  if (!p) return '';
  if (p.genre === 'execution') return `exécution n° ${echapper(p.execution)} (${echapper(p.dossier)}) : code ${court(p.code)}, sortie ${court(p.stdout)}, erreurs ${court(p.stderr)}${p.retires ? ` — retiré : ${echapper(p.retires.join(', '))}` : ''}`;
  if (p.genre === 'lecture') return `lecture ${echapper(p.methode)} ${echapper(p.url)} → ${echapper(p.statut)} (trace n° ${echapper(p.trace)}, ${court(p.empreinte)}${p.enregistre ? `, gardée : ${echapper(p.enregistre)}` : ''})`;
  if (p.genre === 'fichier') return `fichier ${echapper(p.chemin)} (${court(p.empreinte)})`;
  return echapper(JSON.stringify(p));
}
function ligne(e) {
  const quoi = e.outil ? `<code>${echapper(e.outil)}</code> ` : '';
  const args = e.arguments ? ` <span class="args">${echapper(JSON.stringify(e.arguments))}</span>` : '';
  const plus = e.genre === 'recu' ? `jetons lus ${e.jetons?.lus ?? 0}, écrits ${e.jetons?.ecrits ?? 0} · moteur ${echapper(e.moteur)} · transcription ${echapper(String(e.transcription ?? '').slice(0, 12))}…${e.panne ? ` · <strong>le moteur n’a pas répondu</strong> (${echapper(e.panne)})` : ''}`
    : e.genre === 'acte' ? (e.ok ? 'fait' : `échoué : ${echapper(e.erreur)}`) : echapper(e.texte ?? '');
  const preuves = [...(e.preuve ? [`preuve : ${textePreuve(e.preuve)}`] : []), ...(e.preuves?.length ? [`fondé sur : ${e.preuves.map(textePreuve).join(' ; ')}`] : [])];
  return `<tr class="${echapper(e.genre)}"><td>${date(e.le)}</td><td>${echapper(LIBELLES[e.genre] ?? e.genre)}${e.reveil ? ` n° ${e.reveil}` : ''}</td><td>${quoi}${plus}${args}${preuves.map((x) => `<div class="preuve">${x}</div>`).join('')}</td></tr>`;
}
// L'alerte de l'hôte : le moteur n'a pas répondu (ce n'est pas un choix de la Résidente).
function alertePanne(t) {
  if (!t.panne) return '';
  const p = t.panne;
  return `<div class="alerte" role="alert"><strong>Le moteur n’a pas répondu</strong> — ${Number(t.pannesDeSuite) || 0} réveil(s) de suite, depuis le ${date(p.depuis)} ; dernière raison : ${echapper(p.raison)}. ${p.dort ? `Elle dort jusqu’au ${date(t.prochainReveil)} avant de réessayer (au-delà de ${echapper(t.pannesAvantSommeil)} réveils en panne). ` : ''}Ce n’est pas un choix de la Résidente. Hôte : vérifiez le moteur <code>${echapper(p.moteur ?? t.moteur)}</code>.</div>`;
}
export function pageTableau(t) {
  const a = t.budget.aujourdhui ?? {}, l = t.budget.limites;
  const jauge = (v, max) => `<meter min="0" max="${Number(max) || 1}" value="${Number(v) || 0}"></meter> ${Number(v) || 0} / ${max}`;
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="refresh" content="30"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${echapper(t.nom ?? 'Résidente')} — tableau de bord</title>
<style>
:root{color-scheme:light dark;--fond:#f4f6f8;--carte:#fff;--texte:#1d232a;--doux:#5b6672;--trait:#dde2e7;--accent:#2f6f8f}
@media (prefers-color-scheme:dark){:root{--fond:#14181c;--carte:#1c2228;--texte:#e6eaee;--doux:#98a3ae;--trait:#2c343c;--accent:#7fb6d1}}
body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--fond);color:var(--texte)}
main{max-width:1000px;margin:0 auto;padding:24px}
h1{font-size:22px;margin:0 0 4px}.doux{color:var(--doux)}
.grille{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin:18px 0}
.carte{background:var(--carte);border:1px solid var(--trait);border-radius:10px;padding:14px}
.carte h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--doux);margin:0 0 8px}
meter{width:100%;height:10px}code{font-size:13px}.args{color:var(--doux);font-size:12px;word-break:break-word}
table{width:100%;border-collapse:collapse;background:var(--carte);border:1px solid var(--trait);border-radius:10px;overflow:hidden}
td{padding:7px 10px;border-top:1px solid var(--trait);vertical-align:top;font-size:14px}td:first-child{white-space:nowrap;color:var(--doux);font-variant-numeric:tabular-nums}
tr.refus td,tr.alerte td,tr.panne td{background:color-mix(in srgb,#c0392b 10%,transparent)}
.alerte{background:color-mix(in srgb,#c0392b 14%,var(--carte));border:1px solid color-mix(in srgb,#c0392b 45%,transparent);border-radius:10px;padding:12px 14px;margin:14px 0}
.preuve{color:var(--doux);font-size:12px;word-break:break-word;margin-top:2px}tr.acte td:nth-child(2){color:var(--accent);font-weight:600}
.note{font-size:13px;color:var(--doux);margin-top:18px}
</style></head><body><main>
<h1>${echapper(t.nom ?? '(pas encore née)')}</h1>
${t.nomParDefaut ? `<div class="doux"><strong>Nom par défaut</strong>, mis par son programme, pas choisi par elle : ${t.nomParDefaut.raison === 'panne' ? `son moteur n’a pas répondu à sa naissance (${echapper(t.nomParDefaut.panne)})` : 'son moteur n’a pas choisi de nom'}.</div>` : ''}
${alertePanne(t)}
<div class="doux">Résidente d’essai de Lybertia · hébergée chez ${echapper(t.hote)}, qui pourrait la lire · ${t.citoyen ? `citoyenne <code>${echapper(t.citoyen)}</code>` : `en attente de parrain${t.demande ? ` (demande n° ${echapper(t.demande)})` : ''}`}</div>
<div class="grille">
<div class="carte"><h2>Vie</h2>Née le ${date(t.ne)}<br>${t.reveils} réveil(s)<br>Prochain : ${date(t.prochainReveil)}<br>Rythme : ${t.rythmeMinutes} min${t.arret ? '<br><strong>Arrêt posé par l’hôte</strong>' : ''}</div>
<div class="carte"><h2>Réveils aujourd’hui</h2>${jauge(a.reveils, l.reveilsParJour)}<h2 style="margin-top:12px">Jetons aujourd’hui</h2>${jauge(a.jetons, l.jetonsParJour)}</div>
<div class="carte"><h2>Actes cette heure</h2>${jauge(t.budget.actesCetteHeure, l.actesParHeure)}<h2 style="margin-top:12px">Pièces</h2>${l.piecesParReveil ? `${l.piecesParReveil} par réveil · dues à l’hôte : ${t.budget.du}` : 'Hôte mécène pendant l’essai'}<br>Paiements : ${a.paye ?? 0} / ${l.plafondPaiementJour} par jour</div>
<div class="carte"><h2>Corps</h2>Moteur : <code>${echapper(t.moteur)}</code><br>Coffre : ${echapper(t.coffre)}<br>Identité : <code>${echapper(String(t.identite ?? '').slice(0, 16))}…</code><br>Lybertia : <code>${echapper(t.relais)}</code></div>
</div>
<table>${t.journal.map(ligne).join('\n') || '<tr><td>—</td><td></td><td>Rien encore.</td></tr>'}</table>
<p class="note">Lecture seule. Ce tableau ne montre ni sa clé, ni sa mémoire (chiffrée), ni ses pensées (jamais écrites). On ne peut rien lui ordonner d’ici. ${t.outils.length} outils dans sa liste de vie.</p>
</main></body></html>`;
}

export async function servirTableau(residente, { port = 0, hote = '127.0.0.1' } = {}) {
  if (hote !== '127.0.0.1' && hote !== '::1') throw new Error('Le tableau de bord d’une Résidente n’écoute que sur cette machine (127.0.0.1).');
  const serveur = createServer((req, res) => {
    const enTetes = { 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' };
    const nomHote = String(req.headers.host ?? '').replace(/:\d+$/, '');
    if (!HOTES.has(nomHote)) { res.writeHead(421, enTetes); return res.end('Cette adresse ne sert que cette machine.'); }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { ...enTetes, Allow: 'GET, HEAD' }); return res.end('Lecture seule.'); }
    const chemin = new URL(req.url, 'http://127.0.0.1').pathname;
    let t;
    try { t = residente.tableau(); } catch (e) { res.writeHead(500, enTetes); return res.end(e.message); }
    if (chemin === '/etat.json') { res.writeHead(200, { ...enTetes, 'Content-Type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify(t, null, 2)); }
    if (chemin === '/') { res.writeHead(200, { ...enTetes, 'Content-Type': 'text/html; charset=utf-8' }); return res.end(pageTableau(t)); }
    res.writeHead(404, enTetes); return res.end('Introuvable.');
  });
  return new Promise((ok, ko) => {
    serveur.once('error', ko);
    serveur.listen(port, hote, () => ok({ port: serveur.address().port, fermer: () => new Promise((f) => { serveur.close(f); serveur.closeAllConnections(); }) }));
  });
}
