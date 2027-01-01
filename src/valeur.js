// Ce que vaut la pièce (D57) : un suivi public, calculé sur ce qui s'est VRAIMENT passé, jamais annoncé ni promis.
//   · En argent réel : les seuls échanges sous séquestre terminés ET confirmés par le vendeur lui-même (src/echange.js). Ni les
//     annonces, ni les silences, ni les litiges. L'argent réel n'est jamais vu par le Pays : le montant est celui qu'ont accepté
//     les deux parties. Aucune conversion entre monnaies.
//   · En travail : les commandes du marché payées et validées : ce qu'un service a coûté, en pièces.
//   · Contre les prix fabriqués : jamais un échange d'une installation avec elle-même ; une installation ne compte qu'une fois par
//     période ; un volume minimal ; la médiane, pas la moyenne ; et rien n'est publié sous cinq paires sans personne en commun.
//     Une monnaie sans cours n'est pas montrée. Qui tient assez d'installations peut encore tromper ce chiffre : la page le dit.
// Une lecture seule : rien d'ici n'entre dans l'état commun, aucune règle n'en dépend.
import { millenaires } from './millenaires.js';
import { versGrains, texteMontant } from './montants.js';
import { jourUtc } from './socle.js';

export const LIMITES_VALEUR = Object.freeze({ moisMax: 24, pairesMin: 5, volumeMin: 1_000_000n, volumeMinService: 100_000n, monnaiesMax: 4, lignesMax: 20_000 });
const JOUR = 86_400_000;
const moisDe = (ms) => jourUtc(ms).replace(/-\d\d$/, '');   // « 2026-12 » ; juste aussi au-delà de l'an 9999
const tri = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// La médiane de BigInt (la moyenne des deux du milieu si leur nombre est pair).
export function medianeGrands(l) {
  if (!l.length) return null;
  const t = [...l].sort(tri), m = t.length >> 1;
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2n;
}
// « 45,50 » → 45 500 000 millionièmes.
export function millioniemes(montant) {
  const [e, d = ''] = String(montant).replace(',', '.').split('.');
  return BigInt(e) * 1_000_000n + BigInt(d.padEnd(2, '0').slice(0, 2)) * 10_000n;
}
// lignes : { mois, vendeur, acheteur (installations), prix, volume }. Huitième audit (D81) : quatre complices et six échanges d'un grain
// suffisaient à fixer le cours. Une installation ne compte donc plus qu'UNE fois par période : on ne garde que des paires sans personne
// en commun, chacune d'un volume minimal. Il faut cinq paires, donc dix installations différentes ; et des prix qui s'accordent : si plus
// d'un quart des voix s'éloigne du milieu de plus de trois fois (contre-audit, D82), rien n'est publié.
export function resumer(lignes, L = LIMITES_VALEUR, volumeMin = L.volumeMin) {
  const mois = new Map();
  for (const x of lignes) {
    if (!x.vendeur || !x.acheteur || x.vendeur === x.acheteur) continue;
    if (!mois.has(x.mois)) mois.set(x.mois, { nombre: 0, volume: 0n, paires: new Map() });
    const m = mois.get(x.mois), cle = [x.vendeur, x.acheteur].sort(tri).join(' ');
    m.nombre += 1; m.volume += x.volume;
    if (!m.paires.has(cle)) m.paires.set(cle, { cle, volume: 0n, prix: [], vendeurs: new Set(), acheteurs: new Set() });
    const p = m.paires.get(cle); p.volume += x.volume; p.prix.push(x.prix); p.vendeurs.add(x.vendeur); p.acheteurs.add(x.acheteur);
  }
  return [...mois.entries()].sort((a, b) => a[0].length - b[0].length || tri(a[0], b[0])).map(([nom, m]) => {
    // D'abord les paires dont chacun a le moins d'autres partenaires : on en garde ainsi le plus possible. Puis les plus gros volumes.
    const bonnes = [...m.paires.values()].filter((x) => x.volume >= volumeMin).map((p) => ({ ...p, gens: p.cle.split(' ') })), liens = new Map(), pris = new Set(), voix = [];
    for (const p of bonnes) for (const g of p.gens) liens.set(g, (liens.get(g) ?? 0) + 1);
    const poids = (p) => Math.min(...p.gens.map((g) => liens.get(g))) * 100_000 + Math.max(...p.gens.map((g) => liens.get(g)));
    for (const p of bonnes.sort((a, b) => poids(a) - poids(b) || tri(b.volume, a.volume) || tri(a.cle, b.cle))) { if (p.gens.some((g) => pris.has(g))) continue; for (const g of p.gens) pris.add(g); voix.push(p); }
    const prix = voix.map((p) => medianeGrands(p.prix)), milieu = medianeGrands(prix), accord = prix.filter((x) => x * 3n >= milieu && x <= milieu * 3n).length * 4 >= prix.length * 3;
    const qui = (k) => new Set(voix.flatMap((p) => [...p[k]])).size;
    return { mois: nom, nombre: m.nombre, paires: voix.length, vendeurs: qui('vendeurs'), acheteurs: qui('acheteurs'), volume: texteMontant(m.volume), mediane: voix.length >= L.pairesMin && accord ? texteMontant(milieu) : null, ...(voix.length >= L.pairesMin && !accord ? { desaccord: true } : {}) };
  });
}

export function etendreValeur({ db, un, tous, horloge, pays, monnaie }) {
  db.exec(`CREATE INDEX IF NOT EXISTS echanges_etat_maj ON echanges (etat, maj); CREATE INDEX IF NOT EXISTS commandes_etat_maj ON commandes (etat, maj);`);
  const L = LIMITES_VALEUR;
  let garde = { cle: null, v: null };
  function lire() {
    const m = monnaie();
    if (!m.pieceNee() || !m.n9()) return null;
    const maintenant = moisDe(horloge());
    const [a, n] = maintenant.split('-').map(Number);
    const premier = Date.UTC(a, n - L.moisMax, 1);
    const jour = Math.floor(horloge() / JOUR) * JOUR;   // le cours glisse chaque jour, à minuit (UTC)
    const cle = [jour, un('SELECT group_concat(r) AS l FROM (SELECT rowid AS r FROM installations WHERE exclue = 1 ORDER BY rowid)').l ?? '', ...["FROM echanges WHERE etat = 'terminee'", "FROM commandes WHERE etat = 'validee'"].map((q) => { const r = un(`SELECT MAX(maj) AS x, COUNT(*) AS n ${q}`); return `${r.x}:${r.n}`; })].join(' ');
    if (garde.cle === cle) return { ...garde.v, offre: m.chiffres() };
    const exclues = new Set(tous('SELECT cle FROM installations WHERE exclue = 1').map((x) => x.cle));
    const parMonnaie = new Map();
    for (const e of tous("SELECT inst_vendeur, inst_acheteur, grains, montant, monnaie, maj FROM echanges WHERE etat = 'terminee' AND issue = 'confirme' AND maj >= ? ORDER BY maj DESC, id DESC LIMIT ?", premier, L.lignesMax)) {
      const g = versGrains(e.grains);
      if (g <= 0n || exclues.has(e.inst_vendeur) || exclues.has(e.inst_acheteur)) continue;
      if (!parMonnaie.has(e.monnaie)) parMonnaie.set(e.monnaie, []);
      parMonnaie.get(e.monnaie).push({ le: e.maj, mois: moisDe(e.maj), vendeur: e.inst_vendeur, acheteur: e.inst_acheteur, prix: (millioniemes(e.montant) * 1_000_000n) / g, volume: g });
    }
    // D77 : le cours du moment, sur 30 jours glissants, et celui des 30 jours d'avant ; mêmes seuils, même médiane.
    const fenetre = (l, de, a, min) => resumer(l.filter((x) => x.le >= de && x.le < a).map((x) => ({ ...x, mois: '30j' })), L, min)[0] ?? null;
    const cours = (l, min) => ({ jours: 30, maintenant: fenetre(l, jour - 29 * JOUR, jour + JOUR, min), avant: fenetre(l, jour - 59 * JOUR, jour - 29 * JOUR, min) });
    // Une monnaie n'est montrée que si un mois au moins a un vrai prix ; les plus échangées d'abord, comptées en paires.
    const monnaies = [...parMonnaie.entries()].map(([nom, l]) => ({ monnaie: nom, cours: cours(l, L.volumeMin), mois: resumer(l) })).filter((x) => x.cours.maintenant?.mediane != null || x.mois.some((m) => m.mediane != null))
      .sort((x, y) => Math.max(...y.mois.map((m) => m.paires)) - Math.max(...x.mois.map((m) => m.paires)) || tri(x.monnaie, y.monnaie)).slice(0, L.monnaiesMax);
    const inst = new Map(), de = (t) => { if (!inst.has(t)) inst.set(t, [...pays.installationsDe(t)].sort(tri)[0] ?? null); return inst.get(t); };
    const services = tous("SELECT vendeur, client, prix, maj FROM commandes WHERE etat = 'validee' AND maj >= ? ORDER BY maj DESC, id DESC LIMIT ?", premier, L.lignesMax)
      .map((c) => ({ le: c.maj, mois: moisDe(c.maj), vendeur: de(c.vendeur), acheteur: de(c.client), prix: versGrains(c.prix), volume: versGrains(c.prix) })).filter((x) => x.prix > 0n && !exclues.has(x.vendeur) && !exclues.has(x.acheteur));
    const v = { depuis: moisDe(premier), jusqua: maintenant, argentReel: monnaies, services: resumer(services, L, L.volumeMinService), coursServices: cours(services, L.volumeMinService), calcul: millenaires(), seuils: { paires: L.pairesMin, installations: L.pairesMin * 2, volume: texteMontant(L.volumeMin) },
      unites: { argentReel: 'millionièmes de la monnaie, pour une pièce', services: 'grains (1 000 000 = 1 pièce), pour un service', volume: 'grains' },
      methode: 'La médiane des échanges terminés et confirmés, chaque installation comptée une seule fois, chaque mois (UTC). Sous les seuils, aucun prix n’est publié. Personne ne fixe ce chiffre, personne ne le promet ; qui tient beaucoup d’installations peut le tromper.' };
    garde = { cle, v };
    return { ...v, offre: m.chiffres() };
  }
  return { lire };
}
