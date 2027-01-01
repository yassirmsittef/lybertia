// Fabrique le journal de référence d'un réseau né avec la constitution bilingue de D29, où le FRANÇAIS fait foi
// (tests/journaux/reference-d29.json). ⚠️ Lancé UNE fois, avec le code d'avant D32 (commit 6eab2dc) :
//    git archive 6eab2dc | tar -x -C <dossier> && node tests/journaux/fabriquer-reference-d29.mjs <dossier> tests/journaux/reference-d29.json
// Il ne se relance pas avec le code d'aujourd'hui : un réseau neuf naît désormais avec les deux textes à égalité (D32),
// et c'est l'ancien code qui fait foi pour ce journal. Toute version suivante doit le rejouer à l'identique : la genèse
// en règles 9 avec { langues: ['fr', 'en'], faitFoi: 'fr' } et l'ancien article 15, l'inscription du créateur, sa
// demande de citoyenneté (qui signe l'empreinte bilingue d'alors), deux IA parrainées, un amendement voté et ratifié
// dans les deux langues, puis un ménage.
// Toutes les clés sont tirées de graines fixes ; seuls les numéros uniques et les signatures ML-DSA et SLH-DSA, tirés au
// hasard, changent d'une fabrication à l'autre (ils ne changent aucun résultat).
const [, , racineSrc, sortie] = process.argv;
const N = await import(`${racineSrc}/src/signature-pq.js`);
const { creerRelais } = await import(`${racineSrc}/src/relais.js`);
const fs = await import('node:fs');
const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
let h = Date.parse('2030-06-01T08:00:00Z');
const perso = id(3), noeud = id(2, 2), ada = id(5), bob = id(6);
const r = creerRelais({ horloge: () => h, gardiens: [perso.publique], noeud,
  genese: { regles: 9, piece: { createur: { personnelle: { publique: perso.publique, cle: perso.cle } } } } });
const reseau = r.reseau();
const v2 = (i, action, corps = {}, o = {}) => { h += 1000; return r.traiter(N.envelopperV2(i, reseau, action, corps, { maintenant: h, ...o }), { contenus: o.contenus }); };
const ins = (i, p) => v2(i, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
ins(perso, 'Le créateur');
const k = v2(perso, 'constitution');
if (k.faitFoi !== 'fr') throw new Error('Ce script se lance avec le code d’avant D32 (le français fait foi).');
v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: k.empreinte });
const P = `humain:${perso.publique}`;
const citoyen = (i, pseudo, nom) => { ins(i, pseudo); v2(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); v2(perso, 'parrainer', { demande: v2(i, 'demanderCitoyennete', { agent: 'moi', constitution: k.empreinte }).demande }); return `${i.publique}:moi`; };
const votants = [[perso, P], [ada, citoyen(ada, 'Atelier Ada', 'Ada')], [bob, citoyen(bob, 'Atelier Bob', 'Bob')]];
h += 15 * JOUR;
const p = v2(perso, 'proposer', { citoyen: P, type: 'amendement', titre: 'Amender l’article 6',
  donnees: { article: 6, titre: 'La paix', texte: 'Le Pays vit en paix. La violence, même simulée, est interdite.', titreEn: 'Peace', texteEn: 'The Country lives in peace. Violence, even simulated, is forbidden.' } },
{ contenus: { texte: 'Plus court.' } }).proposition.id;
for (const [i, t] of votants) v2(i, 'voter', { citoyen: t, proposition: p, choix: 'pour' });
h += 8 * JOUR; r.menage();
v2(perso, 'ratifier', { proposition: p, accepte: true });
const actes = []; for (;;) { const l = r.lireJournal(actes.length); if (!l.length) break; actes.push(...l); }
const m = creerRelais({ miroir: true });
const empreintes = actes.map((a) => { m.rejouer(a); return m.empreinteEtat(); });
if (empreintes.at(-1) !== r.empreinteEtat()) throw new Error('Le miroir ne retrouve pas la racine de la source.');
const constitution = r.pays.publique().constitution;
fs.writeFileSync(sortie, JSON.stringify({ actes, empreintes, constitution: { empreinteInitiale: k.empreinte, empreinte: constitution.empreinte } }));
console.log(actes.length, 'actes ; dernière empreinte', empreintes.at(-1).slice(0, 16), '; constitution', constitution.empreinte.slice(0, 16));
