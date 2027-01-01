// Les phrases du site public qui se traduisent (D59) : chaque page est rendue en anglais, puis « traduite » avec un
// dictionnaire ; ce qui manque est la liste des phrases. Un petit pays d'essai en mémoire, et toutes les situations qui changent
// une page : réseau d'essai ou réel, fondateur parti, échange allumé ou éteint, boîte ouverte, porte tierce, réglages vides…
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerRelais } from '../src/relais.js';
import { PAGES, corpsVerdict, creerSite, pageIntrouvable, pageReponse, phrasesSansTraduction, reglagesSite } from '../src/site.js';
import { servirRelais } from '../src/serveur.js';
import { identiteDepuisGraine } from '../src/signature-pq.js';
import { infoPorte } from '../src/porte.js';
import { declarer } from '../src/boite.js';
import { corpsCommande } from '../src/site-vente.js';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const mois = [['2031-01', '900000'], ['2031-02', null]].map(([nom, mediane]) => ({ mois: nom, nombre: 7, paires: 5, vendeurs: 4, acheteurs: 4, volume: '9000000', mediane }));
const VALEURS = { depuis: '2030-12', jusqua: '2031-02', argentReel: [{ monnaie: 'CHF', mois }], services: mois, seuils: { paires: 5, vendeurs: 3, acheteurs: 3 }, offre: { offre: '1000000000000000', tresor: '990000000000000', sequestre: '9000000000000', circulation: '1000000000000' } };
// D90 : la lecture de la pièce que montre « Ce que vaut la pièce » : les pièces oubliées, la plus grande famille de parrainage, et
// les plafonds, avec le compte brut (qu'une lecture peut donner ou non).
const PIECE = { silence: { misDeCote: '0', aRendre: '0' }, concentration: { installations: 9, plusRiches: 1, pourMille: 300, plusGrandeFamille: { racine: 'r', identites: 3, pourMille: 125 } },
  plafonds: { circuleCitoyens: '1000000000000', achatMois: '1000000000', detention: '10000000000', ensemble: '200000000000', ensembleTenu: '800000000', ensembleBrut: '900000000', garantie: '50000000' } };
// D118 : la vente du créateur, dans tous ses états, et une commande à chaque moment de sa vie.
const VENTE = { mode: 'essai', prix: 100, devise: 'CHF', minimum: 5, maximum: 100, total: 1000, reste: 900, pays: ['CH'], conditions: { version: '1', fr: '1', en: '1' }, avis: null };
const VENTES = [VENTE, { ...VENTE, reste: 0 }, { ...VENTE, mode: 'ouverte', avis: { de: '1', date: '2027-02-10' } }, { mode: 'fermee', suivre: true }];
const COMMANDE = { numero: 'V-00000000', suivi: '0'.repeat(16), adresse: '1', pieces: 5, prix: 100, montant: 500, devise: 'CHF', essai: false, le: 1, payerAvant: 1, payeLe: 1, livrerAvant: 1, finiLe: 1, txid: '1', conditions: '1', paiement: null };
const COMMANDES = [...['attente', 'payee', 'livree', 'expiree', 'annulee', 'remboursee'].map((etat) => ({ ...COMMANDE, etat })), { ...COMMANDE, etat: 'attente', paiement: { beneficiaire: '1', iban: '1' } }, { ...COMMANDE, etat: 'attente', essai: true }];
// langue : celle du dictionnaire essayé (src/langues/<langue>.json) ; null : toutes les phrases.
export async function phrasesDuSite(langue = null) {
  const r = new Map(), l = langue ?? 'es';
  const perso = identiteDepuisGraine(new Uint8Array(32).fill(3)), createur = { personnelle: { publique: perso.publique, cle: perso.cle } };
  const relais = creerRelais({ gardiens: [perso.publique], noeud: identiteDepuisGraine(new Uint8Array(32).fill(2), 2), genese: { regles: 13, piece: { createur } } });
  const base = JSON.parse(JSON.stringify(relais.pays.publique()));
  let page = '';
  const noter = (x) => { if (!r.has(x)) r.set(x, new Set()); r.get(x).add(page); };
  const declaration = (n) => ({ numero: n, le: 1, langue: 'fr', contenu: { titre: 'T', texte: 'X' } });
  const declaree = declarer(perso, { numero: 1, langue: 'fr', titre: 'T', texte: 'X' });
  const reglages = (x) => reglagesSite({}, x);
  const tout = { createurNom: 'X', contact: 'a@b.ch', hebergeur: 'Y', depot: 'https://exemple.ch/depot', reseaux: { youtube: 'https://exemple.ch/x' } };
  const version = { version: '1.0', le: 1, node: '24', fichier: 'lybertia.tar.gz', archive: 'lybertia.tar.gz', taille: 1, sha512: 'ab'.repeat(64), empreinte: 'ab'.repeat(32), regles: 13, notes: '', verificateur: { fichier: 'v.mjs', sha512: 'ab'.repeat(64) } };
  const avec = (f) => { const d = structuredClone(base); f?.(d); return d; };
  const situations = [
    { site: tout, boite: true }, { site: {}, permis: true }, { site: { createurNom: 'X' }, reel: true, d: (d) => { d.etat.fondateurPresent = false; d.etat.conseilDeGarde = 5; } },
    ...['eteint', 'prevu', 'actif', 'suspendu'].map((etat) => ({ site: { contact: 'a@b.ch' }, d: (d) => { d.echange = { ...(d.echange ?? {}), etat }; } })),
    { site: { hebergeur: 'Y' }, d: (d) => { d.echange = null; d.etat.piece = null; d.constitution = { empreinte: d.constitution.empreinte, articles: d.constitution.articles.map(({ en: _, ...a }) => a) }; } },
    { site: tout, sansSecret: true, valeurs: VALEURS, versions: [version] }, { site: tout, d: (d) => { d.constitution.faitFoi = 'fr'; } }, { site: tout, d: (d) => { d.constitution.faitFoi = 'en'; } },
    ...[true, false, null].map((accord) => ({ site: tout, tiers: 'https://exemple.ch', accord, portes: [{ adresse: 'https://p.ch', etat: 'prouve', cle: 'k'.repeat(43) }] })),
    ...VENTES.map((vente) => ({ site: tout, vente })),
  ];
  const req = { headers: { host: 'x' }, url: '/' };
  phrasesSansTraduction.observer = noter; phrasesSansTraduction.dico = langue === null ? {} : null;
  try {
    for (const s of situations) {
      const site = creerSite({ vente: () => s.vente ?? { mode: 'fermee' }, relais: s.valeurs ? { dernierActe: () => relais.dernierActe(), lireJournal: (...a) => relais.lireJournal(...a), pays: { rubrique: () => s.valeurs }, piece: () => ({ piece: PIECE }) } : relais, racine: RACINE, reglages: reglages(s.site), origine: () => 'https://x',
        publique: async () => ({ version: Math.random(), donnees: JSON.stringify(avec(s.d)) }), createur: () => (s.site.createurNom ? { publique: perso.publique, cle: perso.cle } : null),
        boite: { cle: () => (s.boite ? {} : null), declarations: () => (s.boite ? [declaree] : []), version: () => 1 }, valeurReel: () => Boolean(s.reel), permisOuvert: () => Boolean(s.permis),
        porte: () => infoPorte({ relais, source: s.tiers ?? '', origine: 'https://x', sansSecret: Boolean(s.sansSecret), miroir: s.tiers ? { accord: s.accord } : null }), portes: () => s.portes ?? [], versions: () => ({ versions: s.versions ?? [], fichiers: new Map() }) });
      for (const p of Object.values(PAGES).filter((x) => x[l])) { page = p.en; await site.page(p[l], req); }
      const c = { ...(await site.contexte('en', req)), langue_: l };
      page = '/en/creator';
      pageReponse(c, pageIntrouvable(false));
      for (const verdict of ['authentique', 'imposteur', 'alteree', 'illisible']) pageReponse(c, { titre: 'Check', corps: () => corpsVerdict({ verdict, raison: '', declaration: declaration(1) }, 'en') });
    }
    page = '/en/buy-coins';
    const c = { ...(await creerSite({ relais, racine: RACINE, reglages: reglages(tout), origine: () => 'https://x', publique: async () => ({ version: 1, donnees: JSON.stringify(base) }), createur: () => null, boite: { cle: () => null, declarations: () => [], version: () => 1 } }).contexte('en', req)), langue_: l };
    for (const x of COMMANDES) pageReponse({ ...c, neuve: true }, { titre: 'Your order', corps: () => corpsCommande({ ...c, neuve: true }, x, null, PAGES) }, 'acheter');
    pageReponse(c, { titre: 'Your order', corps: () => corpsCommande(c, null, { texte: '1' }, PAGES) }, 'acheter');
    // Les réponses aux formulaires sans script, par un vrai serveur.
    for (const [options, corps] of [[{}, ['texte=Bonjour', 'texte=']], [{ sansSecret: true }, ['texte=Bonjour']]]) {
      const dossier = mkdtempSync(join(tmpdir(), 'textes-site-'));
      const { publierCleBoite } = await import('../src/boite.js');
      const s = await servirRelais({ port: 0, dossier, genese: null, site: { cleCreateur: `${perso.publique}:${perso.cle}` }, ...options });
      try { if (!s.boite.cle()) s.boite.publierCle(publierCleBoite(perso), s.createur()); for (const x of corps) await (await fetch(`http://127.0.0.1:${s.port}/createur/ecrire`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `langue=${l}&qui=humain&${x}` })).text(); } finally { await s.fermer(); rmSync(dossier, { recursive: true, force: true }); }
    }
  } finally { phrasesSansTraduction.observer = null; phrasesSansTraduction.dico = null; relais.fermer(); }
  return r;
}
const lance = () => { try { return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } }; if (process.argv[1] && lance()) console.log(JSON.stringify([...(await phrasesDuSite())].map(([k, p]) => [k, [...p]]), null, 1));
