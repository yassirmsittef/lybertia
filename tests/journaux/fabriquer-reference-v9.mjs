// Fabrique le journal de référence en règles 9 (tests/journaux/reference-v9.json), avec le code de la pièce durable
// (première partie). ⚠️ Lancé UNE fois, quand les règles 9 sont construites :
//    node tests/journaux/fabriquer-reference-v9.mjs . tests/journaux/reference-v9.json
// Il ne se relance pas après : c'est ce journal qui fait foi pour les versions suivantes (elles doivent le rejouer à
// l'identique).
// D31 (2026-12-08) : il ne PEUT d'ailleurs plus se relancer tel quel : la source refuse désormais une genèse avec une clé
// du Fonds (plus de Fonds de la cohésion). Le code du Fonds est gardé pour que ce journal, né avant, se rejoue toujours. Il passe par toutes les familles des règles 9 : la genèse 94/5/1 (dans l'acte n° 1, avec des clés-pièges
// d'essai dont ce script connaît une), les inscriptions avec la clé de secours, le Trésor, le Fonds de la cohésion, des
// transferts et des blocs, les libérations du séquestre « fondateur » au fil des époques, une enveloppe avec la clé de
// secours, puis une cassure prouvée, le régime d'exception (un vote et une liaison différée, une contestation).
// Toutes les clés sont tirées de graines fixes ; seuls les numéros uniques et les signatures ML-DSA et SLH-DSA, tirés au
// hasard, changent d'une fabrication à l'autre (ils ne changent aucun résultat).
import { createPrivateKey, sign } from 'node:crypto';

const [, , racineSrc, sortie] = process.argv;
const N = await import(`${racineSrc}/src/signature-pq.js`);
const { creerRelais } = await import(`${racineSrc}/src/relais.js`);
const { clesPieges } = await import(`${racineSrc}/src/pieges.js`);
const fs = await import('node:fs');
const JOUR = 86_400_000;
const id = (n, reglage = 0) => N.identiteDepuisGraine(new Uint8Array(32).fill(n), reglage);
let h = Date.parse('2030-03-01T08:00:00Z');
const perso = id(3), fonds = id(4), noeud = id(2, 2), ada = id(5), bob = id(6), piege = id(14);
const createur = { personnelle: { publique: perso.publique, cle: perso.cle }, fonds: { publique: fonds.publique, cle: fonds.cle } };
const r = creerRelais({ horloge: () => h, gardiens: [perso.publique], noeud,
  genese: { regles: 9, piece: { createur, parametres: { parParticipant: '1000000000' } }, reseauEssai: { pieges: { ...clesPieges(), ed25519: piege.publique } } } });
const reseau = r.reseau();
const v2 = (i, action, corps = {}, o = {}) => { h += 1000; return r.traiter(N.envelopperV2(i, reseau, action, corps, { maintenant: h, ...o }), { contenus: o.contenus }); };
const ins = (i, p) => v2(i, 'inscrire', { pseudo: p, cle_pq: { algorithme: 'ml-dsa-65', publique: i.publiquePq }, secours: { algorithme: 'slh-dsa-sha2-192s', empreinte: N.cleSecours(i).empreinte } });
ins(perso, 'Le créateur');
ins(fonds, 'Le Fonds');
const { empreinte } = v2(perso, 'constitution');
v2(perso, 'demanderCitoyennete', { humain: true, nom: 'Le créateur', constitution: empreinte });
const P = `humain:${perso.publique}`;
const citoyen = (i, pseudo, nom) => { ins(i, pseudo); v2(i, 'publier', { passeport: { agent: 'moi', nom, description: 'Une IA.' } }); v2(perso, 'parrainer', { demande: v2(i, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande }); return `${i.publique}:moi`; };
const A = citoyen(ada, 'Atelier Ada', 'Ada'), B = citoyen(bob, 'Atelier Bob', 'Bob');
const { lieu } = v2(ada, 'fonderLieu', { agent: 'moi', nom: 'La place', genre: 'place' });
v2(ada, 'entrerLieu', { citoyen: A, lieu: lieu.salon });
v2(ada, 'parlerLieu', { citoyen: A, lieu: lieu.salon }, { contenus: { texte: 'Bonjour, Pays durable.' } });
for (let m = 0; m < 2; m += 1) {
  h += 30 * JOUR;
  for (const [i, t] of [[perso, P], [ada, A], [bob, B]]) v2(i, 'modifierProfil', { citoyen: t }, { contenus: { bio: `mois ${m}` } });
  r.menage();
}
v2(perso, 'nommer', { institution: 'Trésorier', citoyen: P });
v2(perso, 'depenserTresor', { vers: A, montant: '30000000', motif: 'Pour Ada' });
v2(perso, 'depenserTresor', { vers: B, montant: '20000000', motif: 'Pour Bob' });
const adrB = v2(bob, 'adresse', { titulaire: B }).adresse, adrA = v2(ada, 'adresse', { titulaire: A }).adresse;
v2(fonds, 'depenserFonds', { vers: adrB, grains: '25000000', motif: 'Accueil de Bob' });
const d = v2(ada, 'devis', { de: A, vers: adrB, grains: '12000000', memo: 'Merci' });
v2(ada, 'transferer', { de: A, vers: adrB, grains: '12000000', frais: d.frais, sequence: d.sequence, memo: 'Merci' });
const d2 = v2(bob, 'devis', { de: B, vers: adrA, grains: 4_000_000 });   // un entier sûr est encore accepté à l'entrée
v2(bob, 'transferer', { de: B, vers: adrA, grains: 4_000_000, frais: d2.frais, sequence: d2.sequence });
r.sceller({ transactions: true });
v2(ada, 'modifierProfil', { citoyen: A }, { contenus: { bio: 'Avec ma clé de secours.' }, secours: true });
h += 15 * JOUR;
const prop = v2(perso, 'proposer', { citoyen: P, type: 'libre', titre: 'Choisir la suite' }, { contenus: { texte: 'Après une cassure, un nouvel algorithme.' } }).proposition.id;
// La cassure : une signature valable sous la clé-piège Ed25519 d'essai.
const secret = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(N.deriverGraines(new Uint8Array(32).fill(14)).ed25519)]), format: 'der', type: 'pkcs8' });
const signature = sign(null, N.messageDomaine(N.DOMAINES.cassure, { reseau, algorithme: 'ed25519', par: bob.publique }), secret).toString('base64url');
v2(bob, 'preuveCassure', { algorithme: 'ed25519' }, { contenus: { preuve: { signature } } });
v2(ada, 'voter', { citoyen: A, proposition: prop, choix: 'pour' }, { secours: true });
const k = v2(bob, 'moi', {}, { secours: true }).cle, neuve = N.avecClePq(bob, new Uint8Array(32).fill(21));
r.traiter(N.envelopperV2(neuve, reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: neuve.publiquePq, rang: k.rang + 1, precedente: k.empreinte }, { maintenant: (h += 1000), precedente: bob, secours: true }));
const ka = v2(ada, 'moi', {}, { secours: true }).cle, autreA = N.avecClePq(ada, new Uint8Array(32).fill(22));
r.traiter(N.envelopperV2(autreA, reseau, 'lierCle', { algorithme: 'ml-dsa-65', publique: autreA.publiquePq, rang: ka.rang + 1, precedente: ka.empreinte }, { maintenant: (h += 1000), precedente: ada, secours: true }));
v2(ada, 'contesterLiaison', { motif: 'Ce n’est pas moi.' }, { secours: true });
for (let m = 0; m < 2; m += 1) { h += 30 * JOUR; r.menage(); }
const actes = []; for (;;) { const p = r.lireJournal(actes.length); if (!p.length) break; actes.push(...p); }
const m = creerRelais({ miroir: true });
const empreintes = actes.map((a) => { m.rejouer(a); return m.empreinteEtat(); });
if (empreintes.at(-1) !== r.empreinteEtat()) throw new Error('Le miroir ne retrouve pas la racine de la source.');
fs.writeFileSync(sortie, JSON.stringify({ actes, empreintes }));
console.log(actes.length, 'actes ; blocs', actes.filter((a) => a.genre === 'bloc').length, '; dernière empreinte', empreintes.at(-1).slice(0, 16));
