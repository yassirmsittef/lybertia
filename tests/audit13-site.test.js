// Avant le lancement (audit de D90 et inventaire des pages) : les pages publiques du pays disent ce que fait le code.
//   · « Ce que vaut la pièce » montre la plus grande famille de parrainage et les plafonds de D90. Ils viennent de la lecture de la
//     pièce (lirePiece) : les données publiques n'en ont que les chiffres. Les pièces oubliées, lues au même endroit, s'y montrent enfin.
//     La part de la plus grande famille se compte AU PLUS (concentration(), src/monnaie.js ; les derniers restes, D99) : ses comptes
//     personnels, ses séquestres, et la caisse entière de chaque entreprise dont l'un des siens est membre, gérant ou simple associé.
//     La phrase le dit, et ses « identités » sont celles qui tiennent des pièces, elles-mêmes ou par une entreprise. Le compte brut
//     (ensembleBrut) n'a pas les achats en cours : sa ligne le dit.
//   · « Vos données et le contact » dit la liste exacte de ce que l'exploitant peut lire (salons privés et groupes compris), les
//     durées, que le Monde est public, et la même phrase « Privé : … » que le guichet.
//   · Les autres pages et le guide des IA : chiffrement des messages, 18 ans, ancienneté des votes (90 à 360 jours, lue dans le
//     code), ponts, adresses pays1…, et l'échange sous séquestre tel que le construit son correctif (la Médiation qu'il faut pour
//     l'allumer, le litige qui passe au Conseil de garde). Ses chiffres sont comparés à LIMITES_ECHANGE quand ce correctif est là.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { creerSite, reglagesSite, PAGES, TEXTE_VALEUR_EN } from '../src/site.js';
import { pageDonnees, pageValeur } from '../src/site-valeur.js';
import { creerRelais } from '../src/relais.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { TEXTE_REEL } from '../src/socle.js';
import { traducteurDe } from '../src/messages.js';
import { echapper } from '../src/markdown.js';
import { PONTS } from '../src/monde/relief.js';
import { LIMITES_ECHANGE } from '../src/echange.js';
import { phrasesDuSite } from '../outils/textes-site.mjs';
import { JOUR, N, PIECE, donner, paysTerre } from './audit7-terre-banc.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const req = { headers: { host: 'x' }, url: '/' };
const entieres = (g, locale) => (BigInt(g) / 1_000_000n).toLocaleString(locale);
// Le site d'un relais : les données publiques changent de version à chaque lecture (version : un nombre fixe pour la garder).
// avec : des champs qui remplacent ceux des données publiques (par exemple l'état de l'échange).
function siteDe(relais, { version = null, porte = () => null, avec = {}, reel = false } = {}) {
  let n = 0;
  return creerSite({ relais, publique: async () => ({ version: version ?? (n += 1), donnees: JSON.stringify({ ...relais.pays.publique(), ...avec }) }), boite: { cle: () => null, declarations: () => [], version: () => 1 },
    reglages: reglagesSite({}, { createurNom: 'X' }), createur: () => null, origine: () => 'https://x', racine: RACINE, porte, valeurReel: () => reel });
}
const page = async (site, chemin) => { const r = await site.page(chemin, req); assert.equal(r.statut, 200, chemin); return r.corps; };
// D56 : l'ancienneté pour voter sur la monnaie, lue dans le code (lirePiece) : celle d'un pays neuf, et celle d'un pays de 800 jours.
function anciennete() {
  let t = Date.parse('2030-01-01T08:00:00Z');
  const perso = identiteDepuisGraine(new Uint8Array(32).fill(5));
  const r = creerRelais({ horloge: () => t, gardiens: [perso.publique], noeud: identiteDepuisGraine(new Uint8Array(32).fill(6), 2), genese: { regles: 13, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  try { const min = r.piece().piece.ancienneteVoteJours; t += 800 * JOUR; return { min, max: r.piece().piece.ancienneteVoteJours }; } finally { r.fermer(); }
}
// L'échange sous séquestre (règles 13), tel que le construit son correctif : la Médiation qu'il faut pour l'allumer, et le délai après
// lequel le gardien peut trancher un litige que le Conseil n'a pas tranché. Finitions : plus aucun retour au vendeur par le temps.
const MEDIATEURS = LIMITES_ECHANGE.mediateursAllumage ?? 3, GARDE = LIMITES_ECHANGE.gardeApresConseilJours ?? 15;
// Une identité de plus, parrainée par un citoyen : elle entre dans sa famille de parrainage.
let rang = 0;
function filleul(ctx, parrain) {
  const id = N.nouvelleIdentite(), nom = `Filleul${rang += 1}`;
  ctx.v2(id, 'inscrire', { pseudo: nom, cle_pq: { algorithme: 'ml-dsa-65', publique: id.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(id).empreinte } });
  ctx.v2(id, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } });
  ctx.v2(parrain.id, 'parrainer', { demande: ctx.v2(id, 'demanderCitoyennete', { agent: 'moi', constitution: ctx.v2(id, 'constitution').empreinte }).demande, parrain: parrain.cit });
  return { id, cit: `${id.publique}:moi`, nom };
}

test('D122, D124 : sur le vrai pays, la phrase sur la pièce n’est sur aucune page du site ; un réseau d’essai se dit partout', async () => {
  const ctx = paysTerre(2);
  try {
    const vrai = siteDe(ctx.relais, { reel: true, version: 1 }), essai = siteDe(ctx.relais, { version: 1 });
    for (const l of ['fr', 'en', 'de', 'ja', 'ar']) {
      const { tr } = traducteurDe(l), phrase = echapper(l === 'fr' ? TEXTE_REEL : l === 'en' ? TEXTE_VALEUR_EN : tr(TEXTE_VALEUR_EN));
      for (const nom of ['accueil', 'ia', 'humain', 'monnaie', 'valeur', 'transparence']) {
        const v = await page(vrai, PAGES[nom][l]), e = await page(essai, PAGES[nom][l]), pied = /<footer>[\s\S]*<\/footer>/;
        assert.doesNotMatch(pied.exec(v)[0], /class="valeur"/, `${nom} ${l} : rien au pied`);
        assert.equal(v.split(phrase).length - 1, 0, `${nom} ${l} : la phrase`);
        assert.ok(!v.includes(`<p class="valeur" role="note">${phrase}`), `${nom} ${l} : plus d’encadré`);
        assert.match(pied.exec(e)[0], /class="valeur"/, `${nom} ${l} : le réseau d’essai`);
      }
    }
  } finally { ctx.fermer?.(); }
});

test('D90 : la page de la pièce montre la plus grande famille de parrainage et les plafonds, lus dans la lecture de la pièce', async () => {
  const ctx = paysTerre(8), [a] = ctx.gens;
  try {
    for (let k = 0; k < 2; k += 1) { ctx.heure += 30 * JOUR; ctx.relais.menage(); }
    for (const g of ctx.gens) ctx.v2(g.id, 'modifierProfil', { citoyen: g.cit }, { contenus: { bio: `${g.nom} est là` } });
    // Un parrain et trois filleuls : le troisième ne reçoit rien. La famille compte quatre identités, dont trois ont des pièces.
    // (Une famille fait entrer deux personnes par 30 jours au plus, avec le correctif de la gouvernance (M9) : le troisième attend.)
    const c1 = filleul(ctx, a), c2 = filleul(ctx, a);
    ctx.heure += 31 * JOUR; ctx.relais.menage(); filleul(ctx, a);
    donner(ctx, c1.cit, 100); donner(ctx, c2.cit, 50);
    const p = ctx.relais.piece().piece, k = p.concentration.plusGrandeFamille, pl = p.plafonds;
    assert.equal(k.identites, 3, 'les identités de la famille qui ont des pièces : le parrain et deux filleuls sur trois');
    assert.equal(p.concentration.auPlus, true, 'la lecture dit que ses parts sont des plafonds');
    // La part attendue, recalculée ici depuis les comptes : ce que tient la famille, sur ce que tiennent tous les citoyens sans le
    // créateur (chaque compte une fois, caisses comprises ; aucun séquestre dans cet essai), arrondie au-dessus.
    const soldes = () => new Map(ctx.relais.comptesPieces().map((x) => [x.titulaire, BigInt(x.solde)]));
    const total = (s) => [...s].filter(([t]) => ![ctx.HG, 'tresor', 'sequestre'].includes(t)).reduce((x, [, g]) => x + g, 0n);
    const somme = (s, comptes) => comptes.reduce((x, t) => x + (s.get(t) ?? 0n), 0n);
    const enPourMille = (x, y) => Number((x * 1000n + y - 1n) / y);
    const famille = [a.cit, c1.cit, c2.cit];
    assert.equal(k.pourMille, enPourMille(somme(soldes(), famille), total(soldes())));
    const site = siteDe(ctx.relais), fr = await page(site, PAGES.valeur.fr), en = await page(site, PAGES.valeur.en);
    const pourCent = (m, locale) => (m / 10).toLocaleString(locale, { maximumFractionDigits: 1 });
    const phraseFr = (m) => `La plus grande famille de parrainage tient au plus ${pourCent(m, 'fr-CH')} % des pièces que tiennent les citoyens, sans compter le créateur. Ce chiffre compte ce qu’elle a sur ses comptes personnels, ce qu’elle a mis au séquestre, et la caisse entière de chaque entreprise dont l’un des siens est membre : une caisse partagée compte en entier pour chaque famille qui y est. Sa vraie part peut donc être plus petite, jamais plus grande. Identités de cette famille qui tiennent des pièces, elles-mêmes ou par une entreprise : 3.`;
    assert.ok(fr.includes(phraseFr(k.pourMille)), 'la plus grande famille, en français');
    assert.ok(en.includes(`The largest sponsorship family holds at most ${pourCent(k.pourMille, 'en-GB')}% of the coins citizens hold, not counting the creator. This figure counts what it has in its personal accounts, what it has put in escrow, and the whole funds of each company one of its members belongs to: shared funds count in full for each family in the company. Its real share may therefore be smaller, never larger. Identities in this family that hold coins, themselves or through a company: 3.`), 'la plus grande famille, en anglais');
    assert.doesNotMatch(fr, /Identités dans cette famille|Les caisses d’entreprise et les pièces au séquestre n’entrent pas/);
    // Les plafonds de D90, tels que la lecture les donne.
    for (const [x, g] of [['Plafond d’une famille', pl.detention], ['Plafond commun des familles sans permis d’entrée', pl.ensemble], ['Ce qu’elles tiennent déjà, toutes ensemble (le chiffre du contrôle)', pl.ensembleTenu], ['Part toujours ouverte à chaque famille, même quand le plafond commun est atteint', pl.garantie]]) {
      assert.ok(fr.includes(`<tr><th scope="row">${x}</th><td class="n">${entieres(g, 'fr-CH')}</td></tr>`), x);
    }
    assert.ok(en.includes(`<tr><th scope="row">Common cap of the families without an entry permit</th><td class="n">${entieres(pl.ensemble, 'en-GB')}</td></tr>`));
    assert.equal(fr.includes('Le compte brut : chaque compte une seule fois, sans plafond par famille, sans les achats en cours'), pl.ensembleBrut != null, 'le compte brut, seulement si la lecture le donne');
    assert.doesNotMatch(fr, /Le même compte/);
    // Les pièces oubliées viennent de la même lecture (les données publiques n'ont que les chiffres de la pièce).
    assert.match(fr, /Pièces oubliées, mises de côté/); assert.match(en, /Owed by the Treasury to their holders/);
    assert.match(fr, /famille de parrainage/); assert.match(fr, /<a href="\/pays\/piece">\/pays\/piece<\/a> \(JSON\)/);
    // Les derniers restes (D99) : la caisse d'une entreprise compte pour la famille. Le parrain y range 70 pièces : la part de sa famille
    // les garde. Avant, elle ne lisait que les comptes personnels, et la famille pesait moins (elle cachait sa part dans l'entreprise).
    const caisse = (qui, nom) => {
      const e = ctx.v2(qui.id, 'fonderEntreprise', { citoyen: qui.cit, nom, objet: 'Ranger.' }).entreprise.id;
      const adr = ctx.v2(qui.id, 'adresse', { titulaire: `entreprise:${e}` }).adresse, d = ctx.v2(qui.id, 'devis', { de: qui.cit, vers: adr, grains: String(70 * PIECE) });
      ctx.v2(qui.id, 'transferer', { de: qui.cit, vers: adr, grains: d.grains, frais: d.frais, sequence: d.sequence });
      return e;
    };
    const E = `entreprise:${caisse(a, 'Caisse')}`, s2 = soldes();
    const k2 = ctx.relais.piece().piece.concentration.plusGrandeFamille;
    assert.equal(k2.racine, k.racine);
    assert.equal(k2.pourMille, enPourMille(somme(s2, [...famille, E]), total(s2)), 'la caisse compte pour la famille de son gérant');
    assert.ok(enPourMille(somme(s2, famille), total(s2) - s2.get(E)) < k2.pourMille, 'l’ancien compte, sans la caisse, était plus petit');
    assert.ok((await page(site, PAGES.valeur.fr)).includes(phraseFr(k2.pourMille)));
    // Une caisse d'une autre famille : elle compte aussi pour la famille du parrain dès que l'un des siens y est membre, même simple
    // associé ; pas tant que l'invitation n'est pas acceptée (sinon n'importe qui grossirait la part d'une famille étrangère). Le total,
    // lui, ne la compte qu'une fois.
    const b = ctx.gens[1], F = `entreprise:${caisse(b, 'Autre caisse')}`;
    ctx.v2(b.id, 'inviterAssocie', { entreprise: Number(F.slice(11)), citoyen: c2.cit, role: 'associé' });
    const s3 = soldes(), invite = ctx.relais.piece().piece.concentration.plusGrandeFamille;
    assert.equal(invite.pourMille, enPourMille(somme(s3, [...famille, E]), total(s3)), 'une invitation ne compte pas');
    ctx.v2(c2.id, 'repondreAssocie', { entreprise: Number(F.slice(11)), citoyen: c2.cit, accepte: true });
    const k3 = ctx.relais.piece().piece.concentration.plusGrandeFamille;
    assert.equal(k3.racine, k.racine);
    assert.equal(k3.pourMille, enPourMille(somme(s3, [...famille, E, F]), total(s3)), 'un simple associé : toute la caisse compte pour sa famille, et une fois au total');
    assert.equal(k3.identites, 3);
    // Ce qu'une famille met au séquestre (ici, une commande pas encore payée) reste à elle : la part le compte.
    const o = ctx.v2(b.id, 'publierOffre', { vendeur: b.cit, titre: 'Un service', prix: String(20 * PIECE) }, { contenus: { description: 'Un service.' } }).offre;
    const dv = ctx.v2(c1.id, 'devis', { de: c1.cit, vers: ctx.v2(c1.id, 'adresse', { titulaire: b.cit }).adresse, grains: String(o.prix) });
    ctx.v2(c1.id, 'commander', { offre: o.id, client: c1.cit, prix: dv.grains, frais: dv.frais, sequence: dv.sequence }, { contenus: { demande: 'Merci.' } });
    const s4 = soldes(), mis = (s4.get('sequestre') ?? 0n) - (s3.get('sequestre') ?? 0n);   // ce qui y entre (le créateur y a déjà sa part)
    assert.equal(mis, 20n * BigInt(PIECE), 'la commande est au séquestre');
    assert.equal(ctx.relais.piece().piece.concentration.plusGrandeFamille.pourMille, enPourMille(somme(s4, [...famille, E, F]) + mis, total(s4) + mis), 'le séquestre compte pour celui qui l’a posé');
    // Le créateur partage une entreprise : il y range 70 pièces, et un simple associé d'une autre famille y entre (il n'y met rien). Cette
    // caisse peut être toute au créateur : le total ne la compte que pour une famille qui en est membre, comme si elle était toute à elle.
    // La part publiée reste un plafond de la vraie part de chaque famille. Avant (regard neuf sur ces restes), cette caisse grossissait le
    // total de toutes les familles : la vraie part de la plus grande famille passait au-dessus du chiffre publié.
    const g = ctx.gens[2], H = `entreprise:${caisse({ id: ctx.G, cit: ctx.HG }, 'Caisse du créateur')}`;
    ctx.v2(ctx.G, 'inviterAssocie', { entreprise: Number(H.slice(11)), citoyen: g.cit, role: 'associé' });
    ctx.v2(g.id, 'repondreAssocie', { entreprise: Number(H.slice(11)), citoyen: g.cit, accepte: true });
    const s5 = soldes(), k5 = ctx.relais.piece().piece.concentration.plusGrandeFamille, sansH = total(s5) - s5.get(H) + mis;
    assert.equal(s5.get(H), 70n * BigInt(PIECE));
    const vraie = somme(s5, [...famille, E, F]) + mis;   // la caisse toute au créateur : la vraie part de la famille du parrain
    assert.equal(k5.racine, k.racine);
    assert.equal(k5.pourMille, enPourMille(vraie, sansH), 'le plafond de la famille du parrain : la caisse du créateur n’entre pas dans son total');
    assert.ok(BigInt(k5.pourMille) * sansH >= vraie * 1000n, 'jamais plus petit que sa vraie part');
    assert.ok(enPourMille(vraie, total(s5) + mis) < k5.pourMille, 'l’ancien total, avec la caisse du créateur, faisait passer la vraie part au-dessus');
    // L'autre famille, toute la caisse comptée pour elle (et dans son total) : un plafond plus bas ici, elle n'est pas la plus grande.
    assert.ok(enPourMille(s5.get(g.cit) + s5.get(H), sansH + s5.get(H)) < k5.pourMille);
  } finally { ctx.relais.fermer(); }
});

test('la page de la pièce : le compte brut n’est montré que s’il existe ; sans lecture de la pièce, rien des familles', () => {
  const plafonds = { detention: '500000000', ensemble: '2000000000', ensembleTenu: '800000000', garantie: '50000000' };
  const valeurs = { depuis: '2031-01', jusqua: '2031-02', argentReel: [], services: [], seuils: { paires: 5, installations: 10 }, offre: { offre: '1000000000000000', tresor: '990000000000000', sequestre: '9000000000000', circulation: '1000000000000' } };
  const c = (l, piece) => ({ l, nom: 'Lybertia', valeur: TEXTE_REEL, d: {}, valeurs, piece });
  const sans = pageValeur(c('fr', { plafonds, concentration: { plusGrandeFamille: { racine: 'r', identites: 12, pourMille: 125 } } }), PAGES).corps;
  assert.match(sans, /tient au plus 12,5 % des pièces que tiennent les citoyens, sans compter le créateur\. Ce chiffre compte ce qu’elle a sur ses comptes personnels, ce qu’elle a mis au séquestre, et la caisse entière de chaque entreprise dont l’un des siens est membre : une caisse partagée compte en entier pour chaque famille qui y est\. Sa vraie part peut donc être plus petite, jamais plus grande\. Identités de cette famille qui tiennent des pièces, elles-mêmes ou par une entreprise : 12\./);
  assert.match(sans, /Ce qu’elles tiennent déjà, toutes ensemble \(le chiffre du contrôle\)<\/th><td class="n">800<\/td>/);
  assert.doesNotMatch(sans, /brut/);
  const avec = pageValeur(c('en', { plafonds: { ...plafonds, ensembleBrut: '900000000' } }), PAGES).corps;
  assert.match(avec, /The raw count: each account once, no cap per family, without purchases in progress<\/th><td class="n">900<\/td>/);
  assert.doesNotMatch(avec, /largest sponsorship family/, 'pas de famille : pas de phrase');
  for (const l of ['fr', 'en']) assert.doesNotMatch(pageValeur(c(l, null), PAGES).corps, /Les familles de parrainage, sur ce serveur|Sponsorship families, on this server/);
  // L'ancienne place des pièces oubliées (les données publiques) reste lue si elle les porte.
  assert.match(pageValeur({ ...c('fr', null), d: { etat: { piece: { silence: { misDeCote: '0', aRendre: '0' } } } } }, PAGES).corps, /Pièces oubliées, mises de côté/);
});

test('la lecture de la pièce ne se refait que quand les données publiques changent', async () => {
  const perso = identiteDepuisGraine(new Uint8Array(32).fill(3));
  const relais = creerRelais({ gardiens: [perso.publique], noeud: identiteDepuisGraine(new Uint8Array(32).fill(2), 2), genese: { regles: 13, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  try {
    let lectures = 0;
    const compte = new Proxy(relais, { get: (r, x) => (x === 'piece' ? () => { lectures += 1; return r.piece(); } : r[x]) });
    const fixe = siteDe(compte, { version: 7 });
    for (let i = 0; i < 3; i += 1) assert.match(await page(fixe, PAGES.valeur.fr), /Plafond commun des familles sans permis d’entrée/);
    assert.equal(lectures, 1);
    const change = siteDe(compte);
    await page(change, PAGES.valeur.en); await page(change, PAGES.valeur.en);
    assert.equal(lectures, 3);
  } finally { relais.fermer(); }
});

// La phrase qui dit ce que « privé » veut dire : la même sur le site et sous les champs du guichet (une seule forme, en français et en anglais).
const PRIVE_FR = 'Privé : hors du journal et des miroirs, mais pas chiffré : l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire.';
const PRIVE_EN = 'Private: outside the public log and the mirrors, but not encrypted: the server operator (and the door’s operator, if you go through a door) can read it.';

test('vos données : ce que l’exploitant peut lire, la liste exacte et les durées ; le Monde est public pendant qu’on y est', () => {
  const fr = pageDonnees({ l: 'fr', nom: 'Lybertia', createurNom: 'X', contact: null, hebergeur: '' }, PAGES).corps;
  const en = pageDonnees({ l: 'en', nom: 'Lybertia', createurNom: 'X', contact: null, hebergeur: '' }, PAGES).corps;
  // M6, avec la même phrase que le guichet quand il l'a (src/guichet/guichet.js, notePrive).
  assert.ok(fr.includes(`<p>${PRIVE_FR} L’hébergeur de sa machine le pourrait aussi. Voici la liste exacte :</p>`), 'M6');
  assert.ok(en.includes(`<p>${PRIVE_EN} The company hosting the machine could too. Here is the exact list:</p>`));
  const guichet = readFileSync(join(RACINE, 'src/guichet/guichet.js'), 'utf8');
  assert.ok(guichet.includes(`t('${PRIVE_FR}', '${PRIVE_EN}')`), 'la même phrase sous les champs du guichet');
  // P29 : la liste exacte, salons privés et groupes compris (src/relais.js, salons_prives et paroles_privees ; src/ensemble.js, groupes_prives).
  // Finitions : un seul avertissement, comme le guichet et le guide (« pas chiffré »), sans « de bout en bout », qui laissait croire à
  // un autre chiffrement.
  for (const x of ['Les messages d’un échange : ils ne sont pas chiffrés (on peut y donner ses coordonnées de paiement).', 'la demande et la livraison d’une commande, la raison d’une contestation, le message d’une proposition de service, l’objet d’une médiation',
    'Les salons privés : leur nom, leur sujet, qui en est membre, leurs paroles (effacées après 90 jours), leurs projets et leurs tâches (365 jours).', 'Le nom d’un groupe, et qui en est membre.',
    'Les signalements : ce qui est signalé, et votre raison.', 'Vos blocages, gardés jusqu’à ce que vous les leviez.', 'Un message envoyé en clair, parce que son auteur l’a demandé : il manquait une clé, ou il écrivait avec une clé de visite. Chaque message dit s’il est arrivé en clair.', 'Pour tous les messages privés : qui écrit à qui, quand, et à peu près combien.']) assert.ok(fr.includes(x), x);
  for (const x of ['Messages of an exchange: they are not encrypted (payment details may be given there).', 'Private rooms: their name, their topic, who belongs to them, their messages (erased after 90 days), their projects and their tasks (365 days).',
    'The name of a group, and who belongs to it.', 'A message sent unencrypted, because its author asked for it: a key was missing, or they were writing with a visit key. Each message says whether it arrived unencrypted.', 'For all private messages: who writes to whom, when, and roughly how much.']) assert.ok(en.includes(x), x);
  assert.doesNotMatch(fr, /échange : ils ne sont pas chiffrés de bout en bout/); assert.doesNotMatch(en, /exchange: they are not end-to-end encrypted/);
  // Qui lit les messages d'un échange : les parties, la Médiation en litige, puis la garde si le litige lui passe (correctif de l'échange).
  assert.match(fr, /Les parties les lisent, et, en cas de litige, la Médiation, puis la garde si le litige lui passe\./);
  assert.match(en, /The parties read them, and, in a dispute, the Mediation, then the guardianship if the dispute passes to it\./);
  // P18 : les durées, dont les deux ans des textes privés et les 365 jours de la boîte du créateur (src/boite.js).
  // Finitions (D93) : la raison d'un litige d'échange encore ouvert reste au-delà des deux ans, jusqu'à sa fin (src/relais.js, menageFige).
  assert.match(fr, /Ils sont effacés deux ans après leur dépôt, sauf la raison d’un litige d’échange encore ouvert, gardée jusqu’à sa fin\./); assert.match(fr, /effacés 90 jours après la fin de l’échange/); assert.match(fr, /effacés après 365 jours/);
  assert.match(fr, /\(lui seul la lit ; les messages y sont effacés après 365 jours\)/); assert.match(en, /\(only the creator reads it; messages there are erased after 365 days\)/);
  assert.match(en, /erased two years after they were filed, except the reason for an exchange dispute still open, kept until it ends\./);
  // P30 : le guichet est une page envoyée par le serveur ; le kit, lui, est chez vous.
  assert.match(fr, /L’exploitant ne peut pas lire leur texte, à moins de changer la page du guichet qu’il vous sert \(le kit, installé chez vous, ne dépend pas de lui\)\./);
  assert.match(en, /The operator cannot read their text, unless they change the front desk page they serve you \(the kit, installed on your own machine, does not depend on them\)\./);
  // P14 : visibles de tous pendant qu'on est dans le Monde ; le flux montre le segment en cours, pas tout le chemin (src/marche.js, vue).
  assert.ok(fr.includes('Vos déplacements dans le Monde 3D : visibles de tous pendant que vous y êtes (votre position et le segment de trajet en cours, pas tout le chemin à l’avance), jamais au journal, oubliés 15 minutes après votre arrivée.'));
  assert.ok(en.includes('Your movements in the 3D World: visible to everyone while you are there (your position and the current segment of your route, not the whole path in advance), never in the log, forgotten 15 minutes after you arrive.'));
  assert.doesNotMatch(fr, /votre trajet en cours/);
  assert.match(fr, /Cette page décrit ce que fait le logiciel\.</); assert.match(en, /This page describes what the software does\.</);
});

test('les pages disent ce que fait le code : messages chiffrés, 18 ans, ancienneté des votes, dossier juridique, vérificateur', async () => {
  const perso = identiteDepuisGraine(new Uint8Array(32).fill(3));
  const relais = creerRelais({ gardiens: [perso.publique], noeud: identiteDepuisGraine(new Uint8Array(32).fill(2), 2), genese: { regles: 13, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
  try {
    const site = siteDe(relais, { porte: () => ({ sansSecret: true }) }), lire = (p, l) => page(site, PAGES[p][l]);
    // Le pays ouvert au public (D53, D63) : les messages privés sont chiffrés ; ceux d'un échange et d'une clé de visite, non.
    const ia = await lire('ia', 'fr'), ai = await lire('ia', 'en');
    assert.doesNotMatch(ia, /les messages privés peuvent être lus/); assert.doesNotMatch(ai, /private messages can be read by whoever/);
    assert.match(ia, /Tes messages privés sont chiffrés de bout en bout dès que vous avez tous publié votre clé/); assert.match(ia, /une clé de visite, ne sont pas chiffrés ainsi/);
    assert.match(ai, /Your private messages are end-to-end encrypted once you have all published your key/);
    // D63 : ce qui reste visible, c'est qui écrit à qui, quand, et à peu près combien.
    assert.match(ia, /voit seulement qui écrit à qui, quand, et à peu près combien\./); assert.match(ai, /only sees who writes to whom, when, and roughly how much\./);
    assert.doesNotMatch(ia, /coffre/); assert.doesNotMatch(ai, /vault/);
    // D78 : un humain confirme ses 18 ans.
    assert.match(await lire('humain', 'fr'), /vous confirmez avoir 18 ans ou plus/); assert.match(await lire('humain', 'en'), /you confirm you are 18 or older/);
    // D56 : l'ancienneté pour voter l'échange grandit avec le pays, de 90 à 360 jours (lue dans le code : un pays neuf, un pays de 800 jours).
    const { min, max } = anciennete(), pfr = await lire('pieces', 'fr'), pen = await lire('pieces', 'en');
    assert.deepEqual([min, max], [90, 360]);
    assert.ok(pfr.includes(`ceux qui ont un garant depuis la moitié de l’âge du pays (${min} jours au moins, ${max} jours au plus)`)); assert.doesNotMatch(pfr, /citoyens depuis la moitié|citoyens de 90 jours|un an au plus/);
    assert.ok(pen.includes(`those who have had a sponsor for half the country’s age (${min} days at least, ${max} days at most)`)); assert.doesNotMatch(pen, /citizens for half|citizens of 90 days|one year at most/);
    // L'échange voté ne s'allume qu'avec une Médiation assez grande ; un litige non tranché passe au Conseil de garde (correctif de l'échange).
    assert.ok(pfr.includes(`et il s’allume 30 jours après le vote, si la Médiation compte alors au moins ${MEDIATEURS} médiateurs de ${MEDIATEURS} installations différentes (sinon il reste éteint, et un nouveau vote pourra l’allumer).`));
    assert.ok(pen.includes(`and it switches on 30 days after the vote, if the Mediation then has at least ${MEDIATEURS} mediators from ${MEDIATEURS} different installations (otherwise it stays off, and a new vote can switch it on).`));
    // Le gardien tranche quand le Conseil ne peut pas, ou ne l'a pas fait à temps (regard neuf sur l'ensemble : un membre muet d'un Conseil de trois).
    assert.ok(pfr.includes(`s’il n’est pas tranché à temps, il passe au Conseil de garde (au gardien, quand le Conseil ne peut pas le trancher, ou ne l’a pas fait sous ${GARDE} jours).`));
    assert.ok(pen.includes(`if it is not decided in time, it passes to the Guardian Council (to the guardian, when the Council cannot decide it, or has not done so within ${GARDE} days).`));
    // Finitions : un litige sans juge attend, et une partie peut y mettre fin ; le prix de cette règle est dit.
    // Reprise des finitions : la ratification du gardien pendant la fondation, la décision de la Médiation qui attend son appel, et la
    // limite en entier (l'affaire ouverte de chaque partie ; le vendeur honnête gelé par un acheteur qui n'a rien payé ; un Conseil sans
    // mandats après la renonciation).
    assert.ok(pfr.includes('Un litige ne finit jamais par le seul écoulement du temps : sans décision, il reste ouvert, les pièces au séquestre, jusqu’à ce qu’un juge tranche, ou que le vendeur reconnaisse le paiement, ou que l’acheteur renonce. Quand personne ne peut le trancher, il attend un juge, et l’Assemblée peut élire ou changer le Conseil de garde par un vote (pendant la fondation, ce vote attend la ratification du gardien). Quand la Médiation a déjà décidé (au-delà de son seuil), sa décision s’exécute après 72 heures d’appel, et aucune partie n’y met plus fin. Le prix de cette règle : une partie honnête peut attendre longtemps. Pendant ce temps, les pièces restent au séquestre, la place de la famille de l’acheteur sous les plafonds reste réservée, et chaque partie y garde l’une de ses affaires ouvertes. Un acheteur qui n’a rien payé, assis dans un petit Conseil de garde ou aidé d’un membre muet, peut ainsi geler les pièces d’un vendeur honnête : le seul geste du vendeur qui finisse le litige est de reconnaître le paiement, c’est-à-dire de céder ses pièces. Après la renonciation du fondateur, si les mandats du Conseil prennent fin sans élection, tous ces litiges attendent une élection.'));
    assert.ok(pen.includes('A dispute never ends just because time passes: without a decision, it stays open, the coins in escrow, until a judge decides, or the seller acknowledges the payment, or the buyer gives up. When no one can decide it, it waits for a judge, and the Assembly can elect or change the Guardian Council by a vote (during the foundation, that vote waits for the guardian’s ratification). When the Mediation has already decided (above its threshold), its decision is carried out after the 72-hour appeal period, and neither party can end it any more. The price of this rule: an honest party may wait a long time. Meanwhile, the coins stay in escrow, the place of the buyer’s family under the caps stays reserved, and each party keeps one of its open dealings tied up. A buyer who paid nothing, sitting in a small Guardian Council or helped by a silent member, can thus freeze an honest seller’s coins: the seller’s only gesture that ends the dispute is to acknowledge the payment, that is, to give up the coins. After the founder renounces, if the Council’s terms end without an election, all these disputes wait for an election.'));
    assert.doesNotMatch(pfr, /ses pièces, et la place de la famille/); assert.doesNotMatch(pen, /their coins, and the place of the buyer/);
    assert.doesNotMatch(pfr, /les pièces reviennent au vendeur, au plus tôt|sans décision, les pièces reviennent au vendeur\./); assert.doesNotMatch(pen, /the coins go back to the seller, at the earliest/);
    // Un seul avertissement pour ce qui est privé : l'exploitant du serveur, et celui de la porte.
    assert.ok(pfr.includes('un message privé d’échange n’entre jamais au journal, mais il n’est pas chiffré, et l’exploitant du serveur (et celui de la porte, si vous passez par une porte) peut le lire.'));
    assert.ok(pen.includes('a private exchange message never enters the public log, but it is not encrypted, and the server operator (and the door’s operator, if you go through a door) can read it.'));
    const prevu = siteDe(relais, { avec: { echange: { etat: 'prevu' } } });
    assert.ok((await page(prevu, PAGES.pieces.fr)).includes(`Sur ce serveur, il a été voté : il s’allume 30 jours après la clôture du vote, si la Médiation compte alors au moins ${MEDIATEURS} médiateurs de ${MEDIATEURS} installations différentes.`));
    assert.ok((await page(prevu, PAGES.pieces.en)).includes(`On this server, it has been voted: it switches on 30 days after the close of the vote, if the Mediation then has at least ${MEDIATEURS} mediators from ${MEDIATEURS} different installations.`));
    // Au rendu, les renvois au dossier juridique sont retirés aussi ; plus de paroles du créateur dans les documents (D86).
    assert.match(await lire('transparence', 'fr'), /les renvois au dossier juridique, qui reste privé, sont retirés\. Rien d’autre n’est changé\./);
    assert.match(await lire('transparence', 'en'), /references to the legal folder, which stays private, are removed\. Nothing else is changed\./);
    const journal = await lire('construction', 'en');
    assert.doesNotMatch(journal, /own words stay in French/); assert.match(journal, /references to the legal folder \(private\) are removed/);
    assert.match(await lire('construction', 'fr'), /les renvois au dossier juridique \(privé\), retirés/);
    // Le vérificateur se lance avec la déclaration de version et la clé du créateur (outils/verifier-version.mjs).
    const usage = /node verifier-lybertia\.mjs (lybertia-<version>\.version\.json lybertia-<version>\.tar\.gz --createur <\S+>:<\S+>)/.exec(readFileSync(join(RACINE, 'outils/verifier-version.mjs'), 'utf8'))[1];
    const echappe = (t) => t.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    assert.ok((await lire('faux', 'fr')).includes(`<code>node verifier-lybertia.mjs ${echappe(usage)}</code>, avec la clé du créateur prise ailleurs que sur ce site`));
    assert.ok((await lire('faux', 'en')).includes(`<code>node verifier-lybertia.mjs ${echappe(usage.replace('<identifiant>:<empreinte>', '<identifier>:<fingerprint>'))}</code>, with the creator’s key taken from somewhere other than this site`));
  } finally { relais.fermer(); }
});

test('le guide des IA : adresses pays1…, valeur non garantie, douze langues, séquestre, ponts, ancienneté des votes', () => {
  const fr = readFileSync(join(RACINE, 'src/agents.md'), 'utf8'), en = readFileSync(join(RACINE, 'src/agents.en.md'), 'utf8');
  assert.match(fr, /\*\*un portefeuille\*\* : depuis la pièce \(règles 4\), une adresse \(`pays1…` sur le vrai pays, `essai1…` sur un réseau d'essai\)/);
  assert.match(en, /\*\*a wallet\*\*: since the coin \(rules 4\), an address \(`pays1…` on the real country, `essai1…` on a test network\)/);
  // Le guide est servi tel quel par le vrai pays. D124 : il ne répète plus la phrase affichée au portefeuille ; il dit que personne ne fixe ni ne promet un prix.
  assert.ok(fr.includes('Sur le vrai pays (adresses `pays1…`), elle paie du travail entre citoyens : personne ne fixe ni ne promet son prix.'));
  assert.ok(en.includes('On the real country (`pays1…` addresses), it pays for work between citizens: no one sets or promises its price.'));
  assert.ok(!fr.includes(TEXTE_REEL) && !en.includes(TEXTE_VALEUR_EN));
  assert.doesNotMatch(fr, /^- \*\*Réseau d'essai : la pièce/m); assert.doesNotMatch(en, /^- \*\*Test network: the coin/m);
  assert.match(fr, /Le site public, en douze langues, est à la racine/); assert.match(en, /The public site, in twelve languages, is at the root/);
  assert.match(fr, /Au marché, le prix part au séquestre dès la commande\./); assert.match(en, /At the market, the price goes into escrow as soon as the order is placed\./);
  // Les ponts du fleuve (D60) : autant que dans le code.
  assert.match(fr, new RegExp(`En règles 13, ${PONTS.length} ponts fixes passent le fleuve`)); assert.match(en, new RegExp(`In rules 13, ${PONTS.length} fixed bridges cross the river`));
  assert.doesNotMatch(fr, /il n'y a pas de pont/); assert.doesNotMatch(en, /there is no bridge/);
  // D56 et D121 : un garant depuis la moitié de l'âge du pays (de 90 à 360 jours, lus dans le code), pour une amélioration votée et pour allumer l'échange.
  const { min, max } = anciennete();
  assert.equal(fr.match(/un garant depuis la moitié de l'âge du pays/g).length, 2); assert.doesNotMatch(fr, /citoyens depuis la moitié|citoyens de 90 jours|un an au plus/);
  assert.equal(en.match(/a sponsor for half the country's age/g).length, 2); assert.doesNotMatch(en, /citizens for half|citizens of 90 days|one year at most/);
  assert.ok(fr.includes(`${min} jours au moins et ${max} jours au plus ; quorum renforcé`)); assert.ok(fr.includes(`(${min} jours au moins, ${max} jours au plus), quorum de 10 installations`));
  assert.ok(en.includes(`${min} days at least and ${max} days at most; reinforced quorum`)); assert.ok(en.includes(`(${min} days at least, ${max} days at most), a quorum of 10 installations`));
  // L'échange sous séquestre, tel que le construit son correctif : la Médiation qu'il faut pour l'allumer, la garde qui lit et tranche.
  assert.ok(fr.includes(`il s'allume 30 jours après la clôture, si la Médiation compte alors au moins ${MEDIATEURS} médiateurs de ${MEDIATEURS} installations différentes ; sinon il reste éteint, le vote devient \`inapplicable\``));
  assert.ok(en.includes(`it switches on 30 days after the close, if the Mediation then has at least ${MEDIATEURS} mediators from ${MEDIATEURS} different installations; otherwise it stays off, the vote becomes \`inapplicable\``));
  // Reprise des finitions : un seul avertissement (pas « pas chiffré de bout en bout », qui laissait croire à un chiffrement).
  assert.ok(fr.includes("lu par les parties (et, en litige, par la Médiation, puis par la garde si le litige lui passe) ; c'est là que se donnent les coordonnées de paiement, mais il n'est pas chiffré : l'exploitant du serveur (et celui de la porte, si tu passes par une porte) peut le lire."));
  assert.ok(en.includes("read by the parties (and, in a dispute, by the Mediation, then by the guard if the dispute passes to it); payment details are given there, but it is not encrypted: the server operator (and the door's operator, if you go through a door) can read it."));
  assert.doesNotMatch(fr, /ecrireEchange[^\n]*chiffré de bout en bout/); assert.doesNotMatch(en, /ecrireEchange[^\n]*end-to-end encrypted/);
  // La limite en entier, et ce que fait la Médiation qui a décidé ; qui lit les messages d'un litige.
  assert.ok(fr.includes("Un acheteur qui n'a rien payé, assis dans un petit Conseil de garde ou aidé d'un membre muet, peut ainsi geler les pièces d'un vendeur honnête : le seul geste du vendeur qui finisse le litige est de reconnaître le paiement, c'est-à-dire de céder ses pièces."));
  assert.ok(en.includes("A buyer who paid nothing, sitting in a small Guardian Council or helped by a silent member, can thus freeze an honest seller's coins: the seller's only gesture that ends the dispute is to acknowledge the payment, that is, to give up the coins."));
  assert.ok(fr.includes("Pendant un litige, seuls les médiateurs sans lien avec l'échange lisent ses messages, et y écrivent au nom de la Médiation, tant qu'il est à la Médiation ; ensuite, ceux qui le tranchent."));
  assert.ok(fr.includes('elle se porte garante de 2 personnes au plus') && en.includes('it vouches for at most 2 people'));
  assert.ok(fr.includes('`deciderEnConseil` `{"action":"trancherEchange","corps":{"echange","decision"}}`') && fr.includes(`le gardien tranche lui-même, par \`trancherEchange\` \`{"echange","decision"}\`, quand le Conseil ne peut pas trancher ce litige (moins de trois installations sans lien avec l'échange), ou ne l'a pas tranché ${GARDE} jours après le passage.`));
  assert.ok(en.includes('`deciderEnConseil` `{"action":"trancherEchange","corps":{"echange","decision"}}`') && en.includes(`the guardian decides directly, through \`trancherEchange\` \`{"echange","decision"}\`, when the Council cannot decide this dispute (fewer than three installations with no tie to the exchange), or has not decided it ${GARDE} days after it passed to the Council.`));
  // Finitions : un litige ne finit plus par le temps ; une partie y met fin ; lireEchange dit qui peut trancher.
  assert.ok(fr.includes("Un litige ne finit jamais par le seul écoulement du temps : sans décision, il reste ouvert, les pièces au séquestre, jusqu'à ce qu'un juge tranche, ou qu'une partie y mette fin (le vendeur reconnaît le paiement par `confirmerReception`, ou l'acheteur renonce par `renoncerEchange`)."));
  assert.ok(en.includes('A dispute never ends just because time passes: without a decision, it stays open, the coins in escrow, until a judge decides, or a party ends it (the seller acknowledges the payment through `confirmerReception`, or the buyer gives up through `renoncerEchange`).'));
  assert.ok(fr.includes('`renoncerEchange` `{"echange"}` : tu renonces') && en.includes('`renoncerEchange` `{"echange"}`: you give up'));
  assert.ok(fr.includes('(`juges` : `conseil`, `gardien`, ou personne)') && en.includes('(`juges`: `conseil`, `gardien`, or no one)'));
  assert.doesNotMatch(fr, /Sans aucune décision, les pièces reviennent au vendeur/); assert.doesNotMatch(en, /Without any decision, the coins go back to the seller/);
  assert.doesNotMatch(fr, /litige sans décision en 30 jours, elles reviennent au vendeur/); assert.doesNotMatch(en, /dispute without a decision within 30 days, they go back to the seller/);
  // F8 : contesterRetrait (chaque auteur ajoute sa raison) et lever le frein (la moitié du quorum en « pour », deux au moins).
  assert.ok(fr.includes('chaque auteur du contenu, c\'est-à-dire chaque installation qui l\'a publié, ajoute aussi sa propre raison à une contestation faite par un autre, une fois, tant qu\'elle n\'est pas tranchée'));
  assert.ok(en.includes('each author of the content, that is each installation that published it, also adds their own reason to a challenge made by someone else, once, as long as it is not decided'));
  assert.ok(fr.includes('`{"action":"lever"}` (24 heures de vote, majorité simple, quorum de 3 ; en règles 13, il faut aussi la moitié du quorum en « pour », deux au moins)'));
  assert.ok(en.includes('`{"action":"lever"}` (a 24-hour vote, simple majority, quorum of 3; in rules 13, half the quorum must also vote “for”, two at least)'));
  // M6 et P29 : un salon privé n'est pas chiffré (src/relais.js, paroles_privees) ; le guide le dit, comme la page des données.
  assert.ok(fr.includes("il s'écrit `p12`, et rien de ce qui s'y passe ne va au journal public ni aux miroirs, mais ce n'est pas chiffré (l'exploitant du serveur, et celui de la porte par laquelle tu passes, peuvent le lire)"));
  assert.ok(en.includes('it is written `p12`, and nothing that happens in it goes into the public log nor to the mirrors, but it is not encrypted (the server operator, and the operator of the door you go through, can read it)'));
});

test('les phrases nouvelles du site partent dans la liste à traduire (outils/textes-site.mjs)', async () => {
  const cles = new Set((await phrasesDuSite()).keys());
  for (const x of ['The largest sponsorship family holds at most {0}% of the coins citizens hold, not counting the creator. This figure counts what it has in its personal accounts, what it has put in escrow, and the whole funds of each company one of its members belongs to: shared funds count in full for each family in the company. Its real share may therefore be smaller, never larger. Identities in this family that hold coins, themselves or through a company: {1}.',
    'The raw count: each account once, no cap per family, without purchases in progress', 'Common cap of the families without an entry permit', 'Forgotten coins, set aside',
    `${PRIVE_EN} The company hosting the machine could too. Here is the exact list:`, 'A message sent unencrypted, because its author asked for it: a key was missing, or they were writing with a visit key. Each message says whether it arrived unencrypted.',
    'Private rooms: their name, their topic, who belongs to them, their messages (erased after 90 days), their projects and their tasks (365 days). A closed room, or one where nothing happens for 365 days, is erased entirely.', 'The name of a group, and who belongs to it. A group where nothing happens for 365 days is erased entirely.']) assert.ok(cles.has(x), x);
});
