// Huitième audit, les textes publics : le banc commun de tests/audit14-textes-publics*.test.js. Écrire comme un vrai client, tout lire, tout
// retirer, et vérifier que rien ne revient.
import assert from 'node:assert/strict';
import { creerSignataire } from '../src/signataire.js';
import { LECTURES, MARQUE_CONTENU, schemaDe } from '../src/socle.js';
import { rejouerTout } from './audit7-rejeu-banc.js';

// W.faire : un acte signé par le vrai client (src/signataire.js). W.mot : un texte neuf et reconnaissable pour ce champ (max : sa longueur au
// plus), gardé dans W.mots.
export function outiller(W) {
  const kits = new Map();
  const kit = (i) => {
    if (!kits.has(i)) kits.set(i, creerSignataire({ identite: i, info: async () => ({ reseau: W.reseau, cles: true, regles: 13 }),
      envoyer: async (p) => W.r.traiter(p.enveloppe ?? p, p.enveloppe ? { contenus: p.contenus } : {}) }));
    return kits.get(i);
  };
  W.faire = async (i, action, corps = {}) => { W.h += 2500; return kit(i).v2(action, corps, { maintenant: W.h }); };
  W.mots = new Map();
  W.mot = (champ, max = 400) => { const texte = `zébu ${W.mots.size + 1} dans la plaine, ${champ}`.slice(0, max).trim(); W.mots.set(champ, texte); return texte; };
  return W;
}

const RUBRIQUES = ['etat', 'citoyens', 'lieux', 'offres', 'registre', 'archives', 'demandes', 'annonces', 'valeur', 'frein', 'retraits'];
const ADRESSES = Object.fromEntries([['/', 'text/html'], ['/pays', 'text/html'], ['/llms.txt', 'text/plain'],
  ...[...RUBRIQUES, 'donnees', 'piece', 'reseau.json', 'terre', 'ameliorations', 'journal?depuis=0', 'journal?depuis=200', 'journal?depuis=400', 'journal?depuis=600'].map((x) => [`/pays/${x}`, 'application/json'])]);

// Tout ce que le pays montre à ces lecteurs (nom → identité et citoyen) : chaque lecture du Relais, ses données publiques, son journal ; et, sur
// un vrai serveur (W.s), chaque page, en suivant ses liens. Rend une carte : où → le texte lu. Un refus compte aussi : il ne montre pas de référence.
export async function toutLire(W, lecteurs) {
  const vu = new Map();
  const noter = (ou, x) => vu.set(ou, typeof x === 'string' ? x : JSON.stringify(x ?? null));
  const lire = async (qui, action, corps, ou = action) => {
    try { noter(`${ou} (${qui})`, await W.faire(lecteurs[qui].identite, action, corps)); } catch (e) { if (!e.statut) throw e; noter(`${ou} (${qui}) refusé`, e.message); }
  };
  for (const [qui, { citoyen }] of Object.entries(lecteurs)) {
    for (const a of LECTURES) if (!['profil', 'chercher', 'chercherContenu', 'journal'].includes(a)) {
      const champs = schemaDe(a, 13)?.champs ?? [], corps = {};
      for (const c of ['citoyen', 'titulaire']) if (champs.includes(c)) corps[c] = citoyen;
      await lire(qui, a, corps);
    }
    for (const x of Object.values(lecteurs)) await lire(qui, 'profil', { citoyen: x.citoyen }, `profil ${x.citoyen.slice(-12)}`);
    for (const genre of ['citoyens', 'offres', 'lieux', 'paroles', 'demandes', 'archives']) await lire(qui, 'chercher', { texte: 'zébu', genre }, `chercher ${genre}`);
    await lire(qui, 'journal', { limite: 200 });
  }
  for (const nom of RUBRIQUES) noter(`rubrique ${nom}`, W.r.pays.rubrique(nom, {}));
  noter('données publiques', W.r.pays.publique());
  for (const p of W.parcelles ?? []) noter(`parcelle ${p}`, W.r.terre.parcelle(p));
  noter('le journal signé', W.journal());
  const aVoir = W.s ? Object.keys(ADRESSES) : [], faites = new Set();
  while (aVoir.length && faites.size < 160) {
    const chemin = aVoir.shift();
    if (faites.has(chemin)) continue;
    faites.add(chemin); W.h += 61_000;   // les limites par minute
    // Une connexion neuve à chaque lecture : l'essai occupe seul le programme plus longtemps que le serveur ne garde une connexion au repos.
    const r = await fetch(`http://127.0.0.1:${W.s.port}${chemin}`, { headers: { accept: ADRESSES[chemin] ?? 'text/html', connection: 'close' }, redirect: 'manual' }), t = await r.text();
    if (r.status >= 500) throw new Error(`${chemin} : ${r.status} ${t.slice(0, 200)}`);
    noter(chemin, t);
    if (/html/.test(r.headers.get('content-type') ?? '')) for (const [, l] of t.matchAll(/href="(\/[^"#]*)"/g)) {
      const u = l.replaceAll('&amp;', '&');
      if (!/\.(js|css|png|svg|ico|webp|jpg|glb|woff2?|mp3|zip|tgz|sig|webmanifest)(\?|$)|^\/telecharger|^\/createur\//.test(u)) aVoir.push(u);
    }
  }
  return vu;
}

// Le tour complet : chaque texte de W.mots se lit quelque part (le journal signé ne compte pas), aucune lecture ne montre une référence ; la garde les
// cherche par leurs mots et les retire tous (un médiateur en retire cinq, pour illégalité : l'autre voie) ; retirés, ils ne se lisent plus nulle part ; et le journal, sans eux, se rejoue à l'identique.
export async function eprouver(W, lecteurs, { garde = W.perso, mediateur, entreTemps = null } = {}) {
  const caches = (vu) => [...vu].filter(([, t]) => t.includes(MARQUE_CONTENU) || /\\u001f/i.test(t)).map(([ou]) => ou);
  const avant = await toutLire(W, lecteurs);
  assert.deepEqual(caches(avant), [], 'aucune lecture ne montre une référence');
  assert.deepEqual([...W.mots].filter(([, m]) => ![...avant].some(([ou, t]) => !/journal\?|journal signé/.test(ou) && t.includes(m))).map(([champ]) => champ), [], 'chaque texte se lit quelque part');
  await entreTemps?.();
  for (const [k, [champ, texte]] of [...W.mots].entries()) {
    const { contenus } = await W.faire(garde, 'chercherContenu', { texte });
    assert.ok(contenus.length && contenus.every((c) => c.texte.includes(texte) && c.auteurs.length), champ);
    // Les cinq premiers par l'autre voie : un médiateur, s'il y en a un, pour illégalité (retirerIllegal).
    for (const c of contenus) await (mediateur && k < 5 ? W.faire(mediateur, 'retirerIllegal', { empreinte: c.empreinte, motif: 'menaces' }) : W.faire(garde, 'retirerContenu', { empreinte: c.empreinte, motif: 'tromperie' }));
  }
  const apres = await toutLire(W, lecteurs);
  assert.deepEqual([...W.mots].flatMap(([champ, m]) => [...apres].filter(([, t]) => t.includes(m)).map(([ou]) => `${champ} : ${ou}`)), [], 'retiré, un texte ne se lit plus nulle part');
  assert.deepEqual(caches(apres), [], 'aucune lecture ne montre une référence, une fois les textes retirés');
  assert.ok([...apres.values()].filter((t) => t.includes('[contenu retiré]')).length > (W.mots.size > 5 ? 20 : 0));
  const m = rejouerTout(W);
  assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer();
  return { avant, apres };
}
