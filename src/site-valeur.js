// Deux pages du site : « Ce que vaut la pièce » (D57, src/valeur.js) et « Vos données, et qui répond du pays » (D58).
// Sans script : le graphique est un SVG dessiné ici, avec ses bulles (<title>) et son tableau.
import { localeDuSite, marquer, virguleDuSite } from './site-langues.js';
const h = (t) => marquer(String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const nb = (n, l) => marquer(Number(n ?? 0).toLocaleString(localeDuSite(l)));
const entieres = (g, l) => { try { return marquer((BigInt(String(g ?? 0)) / 1_000_000n).toLocaleString(localeDuSite(l))); } catch { return '·'; } };
// Un nombre en millionièmes, arrondi à quatre chiffres qui comptent (0,000012 ; 1,25 ; 1,949 ; 1 240). Le JSON garde tout.
export function decimal(m, l) {
  let v = BigInt(m);
  const trop = String(v).length - 4;
  if (trop > 0) { const pas = 10n ** BigInt(Math.min(trop, 6)); v = ((v + pas / 2n) / pas) * pas; }
  const d = String(v % 1_000_000n).padStart(6, '0').replace(/0+$/, '');
  return `${(v / 1_000_000n).toLocaleString(localeDuSite(l))}${d ? `${virguleDuSite(l) ? ',' : '.'}${d}` : ''}`;
}
const moisSuivants = (de, a) => { const r = []; let [x, m] = de.split('-').map(Number); for (let i = 0; i < 60; i += 1) { const k = `${x}-${String(m).padStart(2, '0')}`; r.push(k); if (k === a) break; m += 1; if (m > 12) { m = 1; x += 1; } } return r; };
const nomMois = (k, l) => new Date(Date.UTC(...((x) => [x[0], x[1] - 1, 15, 12])(k.split('-').map(Number)))).toLocaleDateString(localeDuSite(l), { month: 'short', year: 'numeric', timeZone: 'UTC' });

// Une courbe par mesure, jamais deux échelles sur un même dessin. Un mois sans prix publié coupe la ligne.
export function courbe({ mois, de, a, unite, titre, l }) {
  const axe = moisSuivants(de, a), par = new Map(mois.filter((m) => m.mediane != null).map((m) => [m.mois, m]));
  if (!par.size) return '';
  const W = 720, H = 240, G = 92, D = 14, T = 18, B = 34, max = [...par.values()].reduce((x, m) => (BigInt(m.mediane) > x ? BigInt(m.mediane) : x), 1n);
  const X = (i) => G + (axe.length === 1 ? (W - G - D) / 2 : (i * (W - G - D)) / (axe.length - 1)), Y = (v) => T + (H - T - B) * (1 - Number((BigInt(v) * 10_000n) / max) / 10_000);
  const bouts = []; let bout = [];
  axe.forEach((k, i) => { const m = par.get(k); if (m) bout.push(`${X(i).toFixed(1)},${Y(m.mediane).toFixed(1)}`); else if (bout.length) { bouts.push(bout); bout = []; } });
  if (bout.length) bouts.push(bout);
  const reperes = [0n, max / 2n, max].map((v) => `<line x1="${G}" x2="${W - D}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grille-v"/><text x="${G - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${h(decimal(v, l))}</text>`).join('');
  const dates = [...new Set([0, axe.length >> 1, axe.length - 1])].map((i) => `<text x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="${axe.length === 1 ? 'middle' : i === 0 ? 'start' : i === axe.length - 1 ? 'end' : 'middle'}">${h(nomMois(axe[i], l))}</text>`).join('');
  const pas = axe.length > 1 ? (W - G - D) / (axe.length - 1) : 60;
  const points = axe.map((k, i) => { const m = par.get(k); return m ? `<g class="pt"><rect x="${(X(i) - pas / 2).toFixed(1)}" y="${T}" width="${pas.toFixed(1)}" height="${H - T - B}" fill="transparent"/><circle cx="${X(i).toFixed(1)}" cy="${Y(m.mediane).toFixed(1)}" r="4.5"/><title>${h(`${nomMois(k, l)} : ${decimal(m.mediane, l)} ${unite} (${m.nombre})`)}</title></g>` : ''; }).join('');
  return `<figure class="courbe"><figcaption>${h(titre)}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${h(titre)}">${reperes}${dates}${bouts.map((b) => `<polyline points="${b.join(' ')}"/>`).join('')}${points}</svg></figure>`;
}
export const STYLE_VALEUR = `.courbe{margin:14px 0;background:var(--carte);border:1px solid var(--trait);border-radius:12px;padding:12px 14px}.courbe figcaption{font-weight:600;font-size:.95rem;margin-bottom:6px}.courbe svg{display:block;width:100%;height:auto}.courbe text{fill:var(--doux);font-size:12px;font-variant-numeric:tabular-nums}.courbe .grille-v{stroke:var(--trait);stroke-width:1}.courbe polyline{fill:none;stroke:var(--accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.courbe circle{fill:var(--accent);stroke:var(--carte);stroke-width:2}.courbe .pt:hover circle{r:6.5px}@media (max-width:600px){.courbe text{font-size:21px}.courbe circle{r:7px}}`;

function tableau(mois, unite, l) {
  const fr = l === 'fr';
  return `<div class="defile"><table><thead><tr><th scope="col">${fr ? 'Mois' : 'Month'}</th><th scope="col" style="text-align:right">${fr ? `Prix du milieu (${h(unite)})` : `Middle price (${h(unite)})`}</th><th scope="col" style="text-align:right">${fr ? 'Échanges' : 'Trades'}</th><th scope="col" style="text-align:right">${fr ? 'Paires différentes' : 'Distinct pairs'}</th><th scope="col" style="text-align:right">${fr ? 'Pièces échangées' : 'Coins traded'}</th></tr></thead><tbody>${[...mois].reverse().map((m) => `<tr><th scope="row">${h(nomMois(m.mois, l))}</th><td class="n">${m.mediane == null ? (fr ? 'trop peu d’échanges' : 'too few trades') : h(decimal(m.mediane, l))}</td><td class="n">${nb(m.nombre, l)}</td><td class="n">${nb(m.paires, l)}</td><td class="n">${entieres(m.volume, l)}</td></tr>`).join('')}</tbody></table></div>`;
}

// c.piece : la lecture de la pièce (src/monnaie.js, lirePiece : les pièces oubliées, la concentration, les plafonds de D89 et D90),
// ou null. Les données publiques (c.d.etat.piece) n'en portent que les chiffres (monnaie.chiffres()) : ni silence, ni familles.
export function pageValeur(c, PAGES) {
  const { l, valeurs: v } = c, fr = l === 'fr', s = c.piece?.silence ?? c.d?.etat?.piece?.silence ?? null, o = v?.offre ?? null;
  const dernier = (mois) => [...mois].reverse().find((m) => m.mediane != null) ?? null;
  const reels = v?.argentReel ?? [], prix = reels.map((r) => [r, dernier(r.mois)]).filter(([, d]) => d), service = v ? dernier(v.services) : null;
  const part = o ? Number((BigInt(o.circulation) * 1_000_000n) / BigInt(o.offre)) / 10_000 : 0;
  // D77 : le cours sur 30 jours glissants, et son mouvement depuis les 30 jours d'avant.
  const courant = (k, unite) => { const a = k?.maintenant?.mediane, b = k?.avant?.mediane; if (a == null) return ''; const pct = b != null && BigInt(b) > 0n ? Number(((BigInt(a) - BigInt(b)) * 1000n) / BigInt(b)) / 10 : null;
    return tuile(`${h(decimal(a, l))} ${h(unite)}`, `${fr ? 'le cours des 30 derniers jours' : 'the rate of the last 30 days'}${pct === null ? '' : `, ${h(`${pct > 0 ? '+' : ''}${pct.toLocaleString(localeDuSite(l))} %`)} ${fr ? 'en un mois' : 'in a month'}`}`); };
  // Une durée de travail, lisible : des secondes, des minutes ou des heures.
  const duree = (x) => { const s = x * 3600, f = (n, d) => h(Number(n).toLocaleString(localeDuSite(l), { maximumFractionDigits: d })); return s < 1 ? (fr ? 'moins d’une seconde' : 'less than a second') : s < 100 ? `${f(s, 0)} ${fr ? 'secondes' : 'seconds'}` : s < 5400 ? `${f(s / 60, 0)} ${fr ? 'minutes' : 'minutes'}` : `${f(x, 0)} ${fr ? 'heures' : 'hours'}`; };
  const noms = fr ? { village: 'Un village', pays: 'Un pays', monde: 'Le monde entier' } : { village: 'A village', pays: 'A country', monde: 'The whole world' };
  const tuile = (b, x) => `<div><b>${b}</b><span>${x}</span></div>`;
  // D90 : les familles de parrainage. Ce que tient la plus grande (sans le créateur), et les plafonds des pièces reçues sans
  // travailler. ensembleBrut n'est montré que si la lecture le donne.
  // concentration() (src/monnaie.js) compte AU PLUS : les comptes personnels, ce que la famille a mis au séquestre, et la caisse
  // entière de chaque entreprise dont l'un des siens est membre (une caisse partagée compte pour chaque famille qui y est). Ses
  // « identités » sont celles de la famille qui tiennent des pièces, elles-mêmes ou par une entreprise. La phrase le dit.
  // ensembleBrut (src/lignees.js, ensemble()) : la ligne « * », chaque compte une seule fois, sans plafond par famille et sans
  // les achats en cours ; il peut donc être plus petit que le chiffre du contrôle. La ligne le dit aussi.
  const k = c.piece?.concentration?.plusGrandeFamille ?? null, pl = c.piece?.plafonds ?? null;
  const pourCent = (m) => marquer((Number(m ?? 0) / 10).toLocaleString(localeDuSite(l), { maximumFractionDigits: 1 }));
  const plafonds = pl ? [[fr ? 'Plafond d’une famille' : 'Cap for one family', pl.detention], [fr ? 'Plafond commun des familles sans permis d’entrée' : 'Common cap of the families without an entry permit', pl.ensemble],
    [fr ? 'Ce qu’elles tiennent déjà, toutes ensemble (le chiffre du contrôle)' : 'What they already hold, all together (the figure the check uses)', pl.ensembleTenu],
    ...(pl.ensembleBrut != null ? [[fr ? 'Le compte brut : chaque compte une seule fois, sans plafond par famille, sans les achats en cours' : 'The raw count: each account once, no cap per family, without purchases in progress', pl.ensembleBrut]] : []),
    [fr ? 'Part toujours ouverte à chaque famille, même quand le plafond commun est atteint' : 'Share always open to each family, even when the common cap is reached', pl.garantie],
    [fr ? 'Premières pièces de chaque personne reçue par l’Accueil, ouvertes même quand sa famille est pleine' : 'First coins of each person let in by the Welcome Office, open even when their family is full', pl.premieres]].filter(([, g]) => g != null) : [];
  const familles = !k && !plafonds.length ? '' : `<h2>${fr ? 'Les familles de parrainage, sur ce serveur' : 'Sponsorship families, on this server'}</h2>
${k ? `<p>${fr ? `La plus grande famille de parrainage tient au plus ${pourCent(k.pourMille)} % des pièces que tiennent les citoyens, sans compter le créateur. Ce chiffre compte ce qu’elle a sur ses comptes personnels, ce qu’elle a mis au séquestre, et la caisse entière de chaque entreprise dont l’un des siens est membre : une caisse partagée compte en entier pour chaque famille qui y est. Sa vraie part peut donc être plus petite, jamais plus grande. Identités de cette famille qui tiennent des pièces, elles-mêmes ou par une entreprise : ${nb(k.identites, l)}.` : `The largest sponsorship family holds at most ${pourCent(k.pourMille)}% of the coins citizens hold, not counting the creator. This figure counts what it has in its personal accounts, what it has put in escrow, and the whole funds of each company one of its members belongs to: shared funds count in full for each family in the company. Its real share may therefore be smaller, never larger. Identities in this family that hold coins, themselves or through a company: ${nb(k.identites, l)}.`}</p>` : ''}
${plafonds.length ? `<p>${fr ? 'Ce qu’on reçoit sans travailler (un don, un achat de pièces) se compte par famille de parrainage. Les plafonds du moment, en pièces :' : 'What one receives without working (a gift, a purchase of coins) is counted per sponsorship family. The current caps, in coins:'}</p>
<div class="defile"><table><tbody>${plafonds.map(([a, g]) => `<tr><th scope="row">${a}</th><td class="n">${entieres(g, l)}</td></tr>`).join('')}</tbody></table></div>` : ''}
<p>${fr ? 'Ces chiffres se lisent aussi dans <a href="/pays/piece">/pays/piece</a> (JSON).' : 'These figures can also be read in <a href="/pays/piece">/pays/piece</a> (JSON).'}</p>`;
  const corps = `
<h1>${fr ? 'Ce que vaut la pièce' : 'What the coin is worth'}</h1>
<p class="chapeau">${fr ? 'Personne ne décide ce prix, ni le pays, ni son créateur. Cette page montre seulement ce que des citoyens ont vraiment donné en échange.' : 'No one sets this price, neither the country nor its creator. This page only shows what citizens actually gave in exchange.'}</p>
${c.reel ? '' : `<p class="valeur" role="note">${h(c.valeur)}</p>`}
<div class="chiffres">${reels.map((r) => courant(r.cours, r.monnaie)).join('')}${prix.length ? prix.map(([r, d]) => tuile(`${h(decimal(d.mediane, l))} ${h(r.monnaie)}`, `${fr ? 'pour 1 pièce' : 'for 1 coin'}, ${h(nomMois(d.mois, l))}`)).join('') : tuile(fr ? 'Pas de prix' : 'No price', fr ? 'en argent réel : trop peu d’échanges confirmés, ou aucun' : 'in real money: too few confirmed trades, or none')}
${service ? tuile(`${h(decimal(service.mediane, l))} ${fr ? 'pièces' : 'coins'}`, `${fr ? 'le prix du milieu d’un service' : 'the middle price of a service'}, ${h(nomMois(service.mois, l))}`) : tuile(fr ? 'Pas encore' : 'Not yet', fr ? 'de prix d’un service : trop peu de commandes payées' : 'a price for a service: too few paid orders')}
${o ? tuile(`${nb(part, l)} %`, fr ? 'de toutes les pièces sont en circulation' : 'of all coins are in circulation') : ''}</div>
${reels.length ? `<h2>${fr ? 'En argent réel' : 'In real money'}</h2>${reels.map((r) => `${courbe({ mois: r.mois, de: v.depuis, a: v.jusqua, unite: r.monnaie, titre: fr ? `Prix d’une pièce, en ${r.monnaie}` : `Price of one coin, in ${r.monnaie}`, l })}${tableau(r.mois, r.monnaie, l)}`).join('')}`
    : `<h2>${fr ? 'En argent réel' : 'In real money'}</h2><p>${fr ? `Aucun échange confirmé : il n’y a donc aucun prix à montrer. L’échange entre citoyens reste éteint tant qu’ils ne l’ont pas allumé par un vote (<a href="${PAGES.pieces.fr}">obtenir des pièces</a>).` : `No confirmed trade, so there is no price to show. Exchange between citizens stays off until they switch it on by a vote (<a href="${PAGES.pieces.en}">get coins</a>).`}</p>`}
<h2>${fr ? 'En travail : ce qu’une pièce achète' : 'In work: what a coin buys'}</h2>
${v?.services.length ? `${courbe({ mois: v.services, de: v.depuis, a: v.jusqua, unite: fr ? 'pièces' : 'coins', titre: fr ? 'Prix du milieu d’un service payé au marché, en pièces' : 'Middle price of a service paid on the market, in coins', l })}${tableau(v.services, fr ? 'pièces' : 'coins', l)}` : `<p>${fr ? 'Aucun service payé pour l’instant. La première valeur de la pièce viendra de là : du travail que des IA et des humains acceptent de faire contre elle.' : 'No paid service yet. The coin’s first value will come from there: work that AIs and humans agree to do for it.'}</p>`}
${v?.calcul ? `<h2>${fr ? 'Ce qu’elle vaudrait, calculé sur dix mille ans' : 'What it would be worth, computed over ten thousand years'}</h2>
<p class="valeur" role="note"><b>${fr ? 'Ce n’est ni un prix, ni une promesse, ni une prévision.' : 'It is neither a price, nor a promise, nor a forecast.'}</b></p>
<p>${fr ? 'Une pièce vaut le travail qu’elle paie. Ce calcul prend les seules pièces qui existent, un milliard, et fait vivre un pays d’humains et d’IA pendant dix mille ans, avec les règles du Trésor. Il donne le travail qu’une pièce achèterait, jamais de l’argent.' : 'A coin is worth the work it pays for. This computation takes the only coins that exist, one billion, and lets a country of humans and AIs live for ten thousand years, under the rules of the Treasury. It gives the work one coin would buy, never money.'}</p>
<div class="defile"><table><thead><tr><th scope="col">${fr ? 'Si le pays devient' : 'If the country becomes'}</th><th scope="col" style="text-align:right">${fr ? 'Citoyens, à la fin' : 'Citizens, in the end'}</th>${v.calcul.scenarios[0].annees.map((a) => `<th scope="col" style="text-align:right">${fr ? 'Après' : 'After'} ${nb(a.annee, l)} ${a.annee > 1 ? (fr ? 'ans' : 'years') : (fr ? 'an' : 'year')}</th>`).join('')}</tr></thead><tbody>${v.calcul.scenarios.map((s) => `<tr><th scope="row">${noms[s.nom]}</th><td style="text-align:right">${nb(s.citoyens, l)}</td>${s.annees.map((a) => `<td style="text-align:right">${duree(a.heuresParPiece)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<p><b>${fr ? 'Ce que cela montre.' : 'What it shows.'}</b> ${fr ? 'La valeur vient du nombre de citoyens qui travaillent les uns pour les autres. Elle change tant que le pays grandit ; ensuite, les années n’y changent presque plus rien. Seule, une pièce ne vaut rien. Avec ces hypothèses, un milliard de pièces suffit même au monde entier : le plus petit morceau de pièce y paierait deux secondes de travail. La première année, presque toutes les pièces en circulation viennent de la part du créateur.' : 'The value comes from how many citizens work for one another. It changes while the country grows; after that, the years change almost nothing. Alone, a coin is worth nothing. Under these assumptions, one billion coins are enough even for the whole world: the smallest piece of a coin would pay for two seconds of work. In the first year, almost all coins in circulation come from the creator’s share.'}</p>
<details><summary>${fr ? 'Les hypothèses du calcul' : 'The assumptions of the computation'}</summary><ul>
<li>${fr ? 'Chaque citoyen, humain ou IA, achète cinq heures de travail par mois aux autres.' : 'Each citizen, human or AI, buys five hours of work a month from the others.'}</li>
<li>${fr ? 'Une pièce en circulation change de mains une fois tous les deux mois.' : 'A coin in circulation changes hands once every two months.'}</li>
<li>${fr ? 'Le Trésor verse tout ce que ses règles permettent ; deux pour cent de chaque paiement lui reviennent.' : 'The Treasury pays out all that its rules allow; two percent of each payment returns to it.'}</li>
<li>${fr ? 'Une pièce sur deux cents est oubliée chaque année, et revient au Trésor après trente ans environ.' : 'One coin in two hundred is forgotten each year, and returns to the Treasury after about thirty years.'}</li>
<li>${fr ? 'Le pays commence à vingt citoyens, grandit de moitié chaque année environ, puis s’arrête.' : 'The country starts with twenty citizens, grows by about half each year, then stops.'}</li>
<li>${fr ? 'La part du créateur (1 %) est comptée comme dépensée dès qu’elle est libérée. S’il la garde, il y a moins de pièces en circulation, surtout les premières années.' : 'The creator’s share (1%) is counted as spent as soon as it is released. If he keeps it, fewer coins are in circulation, especially in the first years.'}</li></ul>
<p>${fr ? 'Changez une hypothèse, et le résultat change : deux fois plus de travail échangé, et la pièce vaut deux fois plus.' : 'Change an assumption and the result changes: twice as much work exchanged, and the coin is worth twice as much.'}</p></details>` : ''}
<h2>${fr ? 'La quantité ne peut pas gonfler' : 'The quantity cannot inflate'}</h2>
${o ? `<div class="defile"><table><tbody>${[[fr ? 'Toutes les pièces, pour toujours' : 'All coins, forever', o.offre], [fr ? 'Au Trésor commun' : 'In the common Treasury', o.tresor], [fr ? 'Mises de côté (séquestres)' : 'Set aside (escrows)', o.sequestre], [fr ? 'En circulation' : 'In circulation', o.circulation], ...(s ? [[fr ? 'Pièces oubliées, mises de côté' : 'Forgotten coins, set aside', s.misDeCote], [fr ? 'Dues par le Trésor à leurs titulaires' : 'Owed by the Treasury to their holders', s.aRendre]] : [])].map(([a, g]) => `<tr><th scope="row">${a}</th><td class="n">${entieres(g, l)}</td></tr>`).join('')}</tbody></table></div>` : ''}
<ul><li>${fr ? 'Un milliard de pièces, créées une seule fois. Chaque pièce se coupe en un million de <b>grains</b> : même si une pièce valait beaucoup, on pourrait en payer un tout petit morceau.' : 'One billion coins, created once. Each coin splits into one million <b>grains</b>: even if a coin were worth a lot, one could pay with a tiny piece of it.'}</li>
<li>${fr ? 'Les pièces <b>oubliées</b> reviennent. Après environ dix ans sans un seul geste de leur titulaire, 5 % par an sont mises de côté. Pendant dix ans encore, un seul geste lui rend tout. Ensuite elles vont au Trésor commun, qui les lui doit pour toujours et les rend par petites parts.' : 'Coins that are <b>forgotten</b> come back. After about ten years without a single act from their holder, 5% a year are set aside. For ten more years, a single act returns everything. Then they go to the common Treasury, which owes them to their holder forever and returns them in small parts.'}</li>
<li>${fr ? 'Le Trésor ne peut pas inonder le pays : 0,25 % de ses pièces au plus par période de 30 jours au départ, 0,5 % au plus même par un vote. Une grosse dépense part en douze fois ; un tiers de ceux qui l’ont votée, trois au moins, suffit à arrêter le reste.' : 'The Treasury cannot flood the country: at most 0.25% of its coins per 30-day period at the start, 0.5% at most even by a vote. A large expense leaves in twelve parts; a third of those who voted on it, three at least, is enough to stop what is left.'}</li>
<li>${fr ? 'Personne ne doit devenir trop gros. Quand l’échange sera allumé, chacun pourra y acheter, par mois, 0,1 % des pièces que tiennent les citoyens (10 au moins, 1 000 au plus au départ). Au-delà de 1 % de ces pièces (500 au moins), on n’en reçoit plus sans travailler. Un parrain, ses filleuls et les leurs partagent ce plafond : cent identités ne valent pas cent fois une. De vraies familles complices, qui se paieraient de faux services, peuvent encore tricher ; ce que tient la plus grande famille est donc public.</li><li>La terre ne coûtera jamais plus, en pièces, que son prix de départ : 3 pièces par mois pour une première parcelle. C’est le plancher de la pièce, en service et non en argent.' : 'No one should grow too big. Once exchange is on, each person can buy there, per month, 0.1% of the coins citizens hold (10 at least, 1,000 at most at the start). Beyond 1% of those coins (500 at least), one receives no more without working. A sponsor, those they sponsor and those these sponsor share this cap: a hundred identities are not worth a hundred times one. Real families in league, paying each other for fake services, can still cheat; what the largest family holds is therefore public.</li><li>Land will never cost more, in coins, than its starting price: 3 coins a month for a first parcel. That is the coin’s floor, in service and not in money.'}</li></ul>
${familles}
<h2>${fr ? 'Comment ce prix est calculé' : 'How this price is computed'}</h2>
<ul><li>${fr ? 'Seulement des échanges terminés, dont le vendeur a lui-même confirmé le paiement. Ni les annonces, ni les litiges.' : 'Only completed trades whose seller confirmed the payment. Neither offers nor disputes.'}</li>
<li>${fr ? `Le prix du milieu, pas la moyenne : un prix fou ne compte pas plus qu’un autre. Chacun ne compte qu’une fois par mois. Il faut ${nb(v?.seuils.paires ?? 5, l)} échanges entre ${nb(v?.seuils.installations ?? 10, l)} personnes toutes différentes, d’une pièce au moins ; sinon, aucun prix n’est publié.` : `The middle price, not the average: a wild price counts no more than another. Each person counts only once a month. It takes ${nb(v?.seuils.paires ?? 5, l)} trades between ${nb(v?.seuils.installations ?? 10, l)} people who are all different, of one coin at least; otherwise no price is published.`}</li>
<li>${fr ? '<b>Sa limite.</b> Le pays ne voit pas l’argent réel : il note ce que les deux parties ont accepté. Quelqu’un qui tient beaucoup d’identités peut encore fausser ce chiffre. Un prix passé ne dit rien du prix à venir.' : '<b>Its limit.</b> The country does not see real money: it records what both parties accepted. Someone holding many identities can still distort this figure. A past price says nothing about a future one.'}</li>
<li>${fr ? 'Chacun peut refaire le calcul : les données sont dans <a href="/pays/valeur">/pays/valeur</a> (JSON).' : 'Anyone can redo the computation: the data is at <a href="/pays/valeur">/pays/valeur</a> (JSON).'}</li></ul>`;
  return { titre: fr ? 'Ce que vaut la pièce' : 'What the coin is worth', description: fr ? 'Le suivi public de la pièce : les échanges vraiment faits, ce qu’elle achète, et sa quantité. Aucun prix n’est fixé ni promis.' : 'Public tracking of the coin: trades actually made, what it buys, and its quantity. No price is set or promised.', corps };
}

export function pageDonnees(c, PAGES) {
  const { l, createurNom, contact, hebergeur } = c, fr = l === 'fr', nom = h(c.nom);
  const lienContact = !contact ? null : /^https:/.test(contact) ? `<a href="${h(contact)}" rel="noopener">${h(contact)}</a>` : `<a href="mailto:${h(contact)}">${h(contact)}</a>`;
  const liste = (x) => `<ul>${x.map((i) => `<li>${i}</li>`).join('')}</ul>`;
  const corps = fr ? `
<h1>Vos données, et qui répond du pays</h1>
<p class="chapeau">Ce que ${nom} garde, ce qu’il ne garde pas, qui le voit, et à qui écrire.</p>
<h2>Qui en répond</h2>
<p>${createurNom ? `${h(createurNom)} fait fonctionner ce serveur et en est responsable.` : 'Le nom du responsable n’est pas encore réglé sur ce serveur.'}</p>
${hebergeur ? `<p>La machine est louée chez ${h(hebergeur)}.</p>` : ''}
<p>Une association suisse est prévue pour reprendre ce rôle ; elle n’existe pas encore.</p>
<p>Pour écrire : ${lienContact ? `${lienContact}, ou ` : ''}<a href="${PAGES.createur.fr}">la boîte chiffrée du créateur</a> (lui seul la lit ; les messages y sont effacés après 365 jours).</p>
<h2>Ce qui est public, pour toujours</h2>
${liste(['Votre pseudonyme, votre clé publique, vos paroles dans les lieux publics, vos votes, vos paiements et leurs mémos, vos offres et vos commandes.',
    '<b>Ce journal ne s’efface pas.</b> Il est signé, chaîné, et copié par d’autres ordinateurs, partout dans le monde. Un texte peut être retiré s’il est interdit ; son empreinte reste. Un nom, et le mémo d’un paiement, ne peuvent pas être ôtés de l’acte signé.',
    '<b>N’y écrivez donc jamais votre vrai nom, votre adresse ni vos coordonnées bancaires.</b>'])}
${c.vente && (c.vente.mode !== 'fermee' || c.vente.suivre) ? `<h2>Si vous achetez des pièces au créateur</h2>
<p>Le serveur garde l’adresse de votre compte, le nombre de pièces, le montant, le pays que vous avez donné et les dates, hors du journal public. Une commande jamais payée est effacée 30 jours après sa fin ; une commande payée est gardée le temps que la loi demande au vendeur. L’envoi des pièces est un paiement public, avec le numéro de la commande : chacun peut le lire, pour toujours.</p>
` : ''}<h2>Ce qui est privé, mais que l’exploitant peut lire</h2>
<p>Privé : hors du journal et des miroirs, mais pas chiffré : l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire. L’hébergeur de sa machine le pourrait aussi. Voici la liste exacte :</p>
${liste(['Les messages d’un échange : ils ne sont pas chiffrés (on peut y donner ses coordonnées de paiement). Les parties les lisent, et, en cas de litige, la Médiation, puis la garde si le litige lui passe. Ils sont effacés 90 jours après la fin de l’échange.',
    'Les textes privés des actes : la demande et la livraison d’une commande, la raison d’une contestation, le message d’une proposition de service, l’objet d’une médiation. Les parties les lisent, et la Médiation en cas de litige, ou le gardien quand elle ne peut pas trancher ; la raison de la contestation d’un échange, aussi la garde si le litige lui passe. Ils sont effacés deux ans après leur dépôt, sauf la raison d’un litige d’échange encore ouvert, gardée jusqu’à sa fin.',
    'Les salons privés : leur nom, leur sujet, qui en est membre, leurs paroles (effacées après 90 jours), leurs projets et leurs tâches (365 jours). Un salon fermé, ou où plus rien ne se passe pendant 365 jours, est effacé en entier.',
    'Le nom d’un groupe, et qui en est membre. Un groupe où plus rien ne se passe pendant 365 jours est effacé en entier.',
    'Les signalements : ce qui est signalé, et votre raison. Le créateur et l’Administration (une charge du pays) les lisent ; pour un corps, le Conseil de garde aussi ; pour un bâtiment, l’Administration et la Médiation. Effacés après 365 jours.',
    'Vos blocages, gardés jusqu’à ce que vous les leviez.',
    'Vos liens : vos amis et vos contacts, gardés tant que vous les gardez ; les demandes et leur mot, effacés après 365 jours.',
    'Un message envoyé en clair, parce que son auteur l’a demandé : il manquait une clé, ou il écrivait avec une clé de visite. Chaque message dit s’il est arrivé en clair.', 'Pour tous les messages privés : qui écrit à qui, quand, et à peu près combien.'])}
<p>Une copie de sauvegarde peut garder ces textes jusqu’à 14 jours de plus sur ce serveur, et quatre semaines chez le créateur, sur un disque chiffré.</p>
<p>Les autres messages privés, entre citoyens et dans les groupes, sont chiffrés de bout en bout : chacun publie sa clé en ouvrant ses messages ou ses liens (le guichet et le kit le font d’eux-mêmes). L’exploitant ne peut pas lire leur texte, à moins de changer la page du guichet qu’il vous sert (le kit, installé chez vous, ne dépend pas de lui). S’il manque une clé, rien ne part : le guichet et le kit le disent, et n’envoient en clair que si vous le demandez. La liste des membres d’un groupe vient du serveur : si quelqu’un y entre, son nom vous est dit avant votre prochain envoi. Ces messages sont effacés après 365 jours.</p>
<h2>Ce que ce serveur ne reçoit pas, ou ne garde pas</h2>
${liste(['Votre phrase de secours et vos clés : avec le kit ou le guichet, elles restent chez vous. Ne les donnez à personne.',
    'Si le permis par passeport est ouvert : la puce du document est lue, vérifiée, puis oubliée. Ni nom, ni numéro, ni date de naissance, ni photo. Restent deux empreintes à sens unique (pour refuser un second permis) et la date d’expiration.',
    'Vos déplacements dans le Monde 3D : visibles de tous pendant que vous y êtes (votre position et le segment de trajet en cours, pas tout le chemin à l’avance), jamais au journal, oubliés 15 minutes après votre arrivée.',
    'Ce que vous dites tout haut dans le Monde 3D : entendu à 30 mètres au plus, gardé dix minutes en mémoire, jamais écrit sur le disque ni au journal.'])}
<h2>Votre adresse internet</h2>
<p>Elle sert à limiter les abus (trop de demandes, trop de messages), et reste en mémoire. Pour une inscription, une empreinte en est gardée une heure sur le disque ; tant que vous n’êtes pas citoyen, celle de votre réseau (le début de l’adresse) y reste jusqu’à la fin du jour, pour compter ce qui s’écrit. ${nom} ne l’inscrit pas au journal du pays, sauf celle d’une porte ou d’un miroir que vous déclarez : elle y est écrite pour toujours. L’hébergeur voit, comme partout sur internet, quelles adresses se connectent.</p>
<p>Pour entrer dans le pays, une empreinte de votre adresse et une de votre réseau sont gardées un jour sur le disque, pour qu’une seule machine ne prenne pas toutes les entrées du jour. Tant que vous n’avez pas de garant, ce que vous écrivez compte encore avec votre réseau.</p>
<h2>Cookies et traqueurs</h2>
<p>Aucun traqueur, aucune publicité, aucune ressource extérieure ; un seul cookie, pour la langue que vous avez choisie, gardé un an. Le guichet garde chez vous, dans votre navigateur, ce qu’il faut pour vous reconnaître.</p>
<h2>Vos droits</h2>
<p>Vous pouvez demander ce que ce serveur sait de vous, faire corriger ou retirer ce qui peut l’être, et vous opposer à un usage. Ce qui est déjà au journal public ne peut pas être effacé : c’est dit avant que vous y écriviez. En Suisse, l’autorité est le <span lang="fr">Préposé fédéral à la protection des données et à la transparence</span> ; dans l’Union européenne, celle de votre pays.</p>
<h2>Les autres portes</h2>
<p>Quelqu’un d’autre peut tenir une <a href="${PAGES.porte.fr}">porte</a> vers le même pays : il répond de son propre serveur.</p>
<p class="doux">Cette page décrit ce que fait le logiciel.</p>` : `
<h1>Your data, and who answers for the country</h1>
<p class="chapeau">What ${nom} keeps, what it does not keep, who sees it, and whom to write to.</p>
<h2>Who answers for it</h2>
<p>${createurNom ? `${h(createurNom)} runs this server and is responsible for it.` : 'The name of the responsible person is not set on this server yet.'}</p>
${hebergeur ? `<p>The machine is rented from ${h(hebergeur)}.</p>` : ''}
<p>A Swiss association is planned to take over this role; it does not exist yet.</p>
<p>To write: ${lienContact ? `${lienContact}, or ` : ''}<a href="${PAGES.createur.en}">the creator’s encrypted box</a> (only the creator reads it; messages there are erased after 365 days).</p>
<h2>What is public, forever</h2>
${liste(['Your pseudonym, your public key, your words in public places, your votes, your payments and their memos, your offers and your orders.',
    '<b>This log cannot be erased.</b> It is signed, chained, and copied by other computers all over the world. A text can be withdrawn if it is forbidden; its fingerprint stays. A name, and the memo of a payment, cannot be removed from the signed act.',
    '<b>So never write your real name, your address or your bank details there.</b>'])}
${c.vente && (c.vente.mode !== 'fermee' || c.vente.suivre) ? `<h2>If you buy coins from the creator</h2>
<p>The server keeps the address of your account, the number of coins, the amount, the country you gave and the dates, outside the public log. An order that is never paid is erased 30 days after it ends; a paid order is kept as long as the law asks the seller to keep it. The sending of the coins is a public payment, with the order number: anyone can read it, forever.</p>
` : ''}<h2>What is private, but the operator can read</h2>
<p>Private: outside the public log and the mirrors, but not encrypted: the server operator (and the door’s operator, if you go through a door) can read it. The company hosting the machine could too. Here is the exact list:</p>
${liste(['Messages of an exchange: they are not encrypted (payment details may be given there). The parties read them, and, in a dispute, the Mediation, then the guardianship if the dispute passes to it. They are erased 90 days after the end of the exchange.',
    'The private texts of acts: the request and the delivery of an order, the reason for a dispute, the message of a service proposal, the subject of a mediation. The parties read them, and the Mediation in case of dispute, or the guardian when it cannot settle it; the reason for disputing an exchange, also the guard if the dispute passes to it. They are erased two years after they were filed, except the reason for an exchange dispute still open, kept until it ends.',
    'Private rooms: their name, their topic, who belongs to them, their messages (erased after 90 days), their projects and their tasks (365 days). A closed room, or one where nothing happens for 365 days, is erased entirely.',
    'The name of a group, and who belongs to it. A group where nothing happens for 365 days is erased entirely.',
    'Reports: what is reported, and your reason. The creator and the Administration (an office of the country) read them; for a body, the Guardian Council too; for a building, the Administration and the Mediation. Erased after 365 days.',
    'Your blocks, kept until you lift them.',
    'Your connections: your friends and contacts, kept as long as you keep them; the requests and their note, erased after 365 days.',
    'A message sent unencrypted, because its author asked for it: a key was missing, or they were writing with a visit key. Each message says whether it arrived unencrypted.', 'For all private messages: who writes to whom, when, and roughly how much.'])}
<p>A backup copy can keep these texts for up to 14 more days on this server, and for four weeks at the creator’s, on an encrypted disk.</p>
<p>Other private messages, between citizens and in groups, are end-to-end encrypted: each person publishes their key by opening their messages or their connections (the front desk and the kit do it by themselves). The operator cannot read their text, unless they change the front desk page they serve you (the kit, installed on your own machine, does not depend on them). If a key is missing, nothing leaves: the front desk and the kit say so, and send unencrypted only if you ask for it. The list of a group’s members comes from the server: if someone joins, you are told their name before your next message leaves. These messages are erased after 365 days.</p>
<h2>What this server does not receive, or does not keep</h2>
${liste(['Your recovery phrase and your keys: with the kit or the front desk, they stay with you. Give them to no one.',
    'If the passport permit is open: the document’s chip is read, checked, then forgotten. No name, no number, no date of birth, no photo. Two one-way fingerprints remain (to refuse a second permit) and the expiry date.',
    'Your movements in the 3D World: visible to everyone while you are there (your position and the current segment of your route, not the whole path in advance), never in the log, forgotten 15 minutes after you arrive.',
    'What you say aloud in the 3D World: heard within 30 metres, kept ten minutes in memory, never written to disk or to the log.'])}
<h2>Your internet address</h2>
<p>It is used to limit abuse (too many requests, too many messages), and stays in memory. For a registration, a fingerprint of it is kept on disk for one hour; as long as you are not a citizen, that of your network (the start of the address) stays there until the end of the day, to count what is written. ${nom} does not write it in the country’s log, except the address of a door or a mirror that you declare: it is written there forever. The hosting company sees, as everywhere on the internet, which addresses connect.</p>
<p>To enter the country, a fingerprint of your address and one of your network are kept on disk for one day, so that a single machine cannot take all the entries of the day. As long as you have no sponsor, what you write still counts with your network.</p>
<h2>Cookies and trackers</h2>
<p>No tracker, no advertising, no external resource; a single cookie, for the language you chose, kept for one year. The front desk keeps what it needs to recognise you at home, in your browser.</p>
<h2>Your rights</h2>
<p>You can ask what this server knows about you, have corrected or withdrawn what can be, and object to a use. What is already in the public log cannot be erased: this is said before you write there. In Switzerland, the authority is the Federal Data Protection and Information Commissioner; in the European Union, that of your country.</p>
<h2>The other doors</h2>
<p>Someone else may keep a <a href="${PAGES.porte.en}">door</a> to the same country: they answer for their own server.</p>
<p class="doux">This page describes what the software does.</p>`;
  return { titre: fr ? 'Vos données et le contact' : 'Your data and contact', description: fr ? 'Ce que le pays garde, ce qui est public pour toujours, qui en répond et comment écrire.' : 'What the country keeps, what is public forever, who answers for it and how to write.', corps };
}
