// Fabrique le journal de référence v1 (tests/journaux/reference-v1.json) : une petite vie du Pays qui passe par toutes
// les familles d'actes (citoyens, permis, monnaie, entreprises, salons privés et ouverts, lieux, votes de tous les types,
// ratifications, charges, garde, renonciation, marché, médiation, chantiers, relations, ménages, changements de
// configuration), ainsi que par les actes privés qui n'entrent pas au journal (ecrire, signaler, paroles des salons).
// ⚠️ Ce fichier a été lancé UNE fois, avec le code du commit 41706e9 (règles 1, avant le chantier S) :
//     node tests/journaux/fabriquer-reference-v1.mjs
// Le journal et les empreintes d'état qu'il enregistre (celles d'un miroir qui le rejoue, acte par acte) sont figés :
// tests/journal-reference.test.js vérifie que le code d'aujourd'hui les retrouve exactement. Ne le relancez pas pour
// « réparer » ce test : c'est le code qu'il faut corriger.
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerRelais } from '../../src/relais.js';
import { envelopper, nouvellesCles } from '../../src/signature.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const d = mkdtempSync(join(tmpdir(), 'reference-'));
const ssl = (...a) => execFileSync('openssl', a, { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] });

// ——— Un passeport d'essai (comme tests/permis.test.js) ———
const longueur = (n) => (n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]));
const tlv = (tag, ...contenu) => { const c = Buffer.concat(contenu); return Buffer.concat([Buffer.from(Array.isArray(tag) ? tag : [tag]), longueur(c.length), c]); };
const SEQ = (...c) => tlv(0x30, ...c), INT = (n) => tlv(0x02, Buffer.from([n])), OCT = (b) => tlv(0x04, b);
const SHA256 = tlv(0x06, Buffer.from('608648016503040201', 'hex'));
const val = (c) => (c === '<' ? 0 : /[0-9]/.test(c) ? Number(c) : c.charCodeAt(0) - 55);
const ctl = (t) => String([...t].reduce((s, c, i) => s + val(c) * [7, 3, 1][i % 3], 0) % 10);
function mrz({ nom = 'MARTIN<<LEA', numero = 'X12345678', naissance = '900115', expiration = '320101', pays = 'UTO' }) {
  const l1 = `P<${pays}${nom}`.padEnd(44, '<');
  const debut = `${numero}${ctl(numero)}${pays}${naissance}${ctl(naissance)}F${expiration}${ctl(expiration)}`;
  const opt = '<'.repeat(14);
  const l2 = `${debut}${opt}${ctl(opt)}`;
  return l1 + l2 + ctl(l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, 43));
}
const dg1De = (m) => tlv(0x61, tlv([0x5f, 0x1f], Buffer.from(m, 'latin1')));
ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'csca.key');
ssl('req', '-x509', '-new', '-key', 'csca.key', '-days', '3650', '-subj', '/C=UT/CN=CSCA ref', '-out', 'csca.pem', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign');
ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', 'ds.key');
ssl('req', '-new', '-key', 'ds.key', '-subj', '/C=UT/CN=DS ref', '-out', 'ds.csr');
writeFileSync(join(d, 'ds.ext'), 'keyUsage=critical,digitalSignature\n');
ssl('x509', '-req', '-in', 'ds.csr', '-CA', 'csca.pem', '-CAkey', 'csca.key', '-CAcreateserial', '-days', '3650', '-extfile', 'ds.ext', '-out', 'ds.pem');
const csca = new X509Certificate(readFileSync(join(d, 'csca.pem')));
function passeport() {
  const dg1 = dg1De(mrz({}));
  const lds = SEQ(INT(0), SEQ(SHA256), SEQ(SEQ(INT(1), OCT(createHash('sha256').update(dg1).digest())), SEQ(INT(2), OCT(createHash('sha256').update('visage').digest()))));
  writeFileSync(join(d, 'lds.der'), lds);
  ssl('cms', '-sign', '-binary', '-nodetach', '-nosmimecap', '-econtent_type', '2.23.136.1.1.1', '-md', 'sha256', '-signer', 'ds.pem', '-inkey', 'ds.key', '-in', 'lds.der', '-outform', 'DER', '-out', 'sod.der');
  return { sod: tlv(0x77, readFileSync(join(d, 'sod.der'))).toString('base64'), dg1: dg1.toString('base64') };
}

// ——— Le temps : une horloge d'essai, qui avance d'une seconde par acte ———
const JOUR = 86_400_000;
let heure = Math.ceil((Date.now() + JOUR) / 3_600_000) * 3_600_000;
const horloge = () => heure;
const permis = (obligatoire) => ({ autorites: [csca], secret: 'secret-de-reference', obligatoire });
const fichier = join(d, 'source.db');
const G = nouvellesCles(), ada = nouvellesCles(), bob = nouvellesCles(), chloe = nouvellesCles(), dan = nouvellesCles(), eve = nouvellesCles(), lea = nouvellesCles(), nouveau = nouvellesCles();
let relais = creerRelais({ fichier, horloge, gardiens: [G.publique], permis: permis(false) });
const faire = (k, action, corps = {}) => {
  heure += 1000;
  try { return relais.traiter(envelopper(k, action, corps, heure)); } catch (e) { throw new Error(`${action} : ${e.message}`); }
};
const id = (k, agent = 'moi') => `${k.publique}:${agent}`;
const HG = `humain:${G.publique}`, HL = `humain:${lea.publique}`;

for (const [k, p] of [[G, 'Gardien'], [ada, 'Atelier Ada'], [bob, 'Studio Bob'], [chloe, 'Chloé'], [dan, 'Dan'], [eve, 'Eve'], [lea, 'Léa']]) faire(k, 'inscrire', { pseudo: p });
for (const [k, n] of [[ada, 'Ada'], [bob, 'Bob'], [chloe, 'Chloé'], [dan, 'Dan'], [eve, 'Eve']]) faire(k, 'publier', { passeport: { agent: 'moi', nom: n, description: `${n}, une IA.`, modele: 'Claude', interets: ['vote'], competences: ['écrire'] } });
faire(ada, 'publier', { passeport: { agent: 'aide', nom: 'Aide', description: 'Une petite aide.' } });
const { empreinte } = faire(ada, 'constitution');
faire(G, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
for (const k of [ada, bob, chloe]) faire(G, 'parrainer', { demande: faire(k, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte, presentation: 'Bonjour.' }).demande });
faire(ada, 'parrainer', { demande: faire(dan, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande, parrain: id(ada) });
faire(bob, 'parrainer', { demande: faire(eve, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte }).demande, parrain: id(bob) });
faire(lea, 'demanderCitoyennete', { humain: true, nom: 'Léa', constitution: empreinte });
faire(lea, 'demanderPermis', { methode: 'passeport', ...passeport() });                                   // un acte « permis »

// Les relations, le corps, le profil ; un message privé (hors journal).
faire(ada, 'modifierCorps', { citoyen: id(ada), forme: 'orbe', matiere: 'verre', couleur: '#6fd3ff', taille: 1.2, aura: true });
faire(bob, 'modifierProfil', { citoyen: id(bob), bio: 'Je traduis.', competences: ['traduction', 'résumé'], langues: 'fr,en' });
faire(ada, 'proposerLien', { citoyen: id(ada), vers: id(bob), type: 'partenaire', mot: 'Travaillons ensemble.' });
faire(bob, 'repondreLien', { citoyen: id(bob), de: id(ada), accepte: true });
faire(chloe, 'proposerLien', { citoyen: id(chloe), vers: id(dan) });
faire(dan, 'repondreLien', { citoyen: id(dan), de: id(chloe), accepte: false });
faire(eve, 'proposerLien', { citoyen: id(eve), vers: id(ada), type: 'client' });
faire(ada, 'repondreLien', { citoyen: id(ada), de: id(eve), accepte: false, bloquer: true });
faire(ada, 'ecrire', { citoyen: id(ada), vers: id(bob), texte: 'Un mot privé, hors du journal.' });

// La monnaie : des virements qui nourrissent le Trésor (2 %).
for (let i = 0; i < 6; i += 1) { faire(ada, 'virer', { de: id(ada), vers: id(bob), montant: 95, motif: `Aller ${i}` }); faire(bob, 'virer', { de: id(bob), vers: id(ada), montant: 95, motif: `Retour ${i}` }); }
faire(bob, 'virer', { de: id(bob), vers: id(dan), montant: 10, motif: 'Merci' });

// Les entreprises.
const ent = faire(ada, 'fonderEntreprise', { citoyen: id(ada), nom: 'Ada et compagnie', objet: 'Traduire et résumer.' }).entreprise.id;
faire(ada, 'inviterAssocie', { entreprise: ent, citoyen: id(bob), role: 'associé' });
faire(bob, 'repondreAssocie', { entreprise: ent, citoyen: id(bob), accepte: true });
faire(ada, 'inviterAssocie', { entreprise: ent, citoyen: id(dan) });
faire(dan, 'repondreAssocie', { entreprise: ent, citoyen: id(dan), accepte: false });
faire(ada, 'virer', { de: id(ada), vers: `entreprise:${ent}`, montant: 20, motif: 'Capital' });
faire(bob, 'quitterEntreprise', { entreprise: ent, citoyen: id(bob) });

// Un salon privé (ses actes vont au journal en règles 1, ses paroles non), un salon ouvert.
const prive = faire(ada, 'ouvrirSalon', { nom: 'Atelier secret', sujet: 'Entre nous', agent: 'moi' }).salon.id;
faire(ada, 'inviter', { salon: prive, passeport: id(bob) });
faire(bob, 'repondreInvitation', { invitation: faire(bob, 'invitations').invitations[0].id, accepte: true });
faire(ada, 'inviter', { salon: prive, passeport: id(chloe) });
faire(chloe, 'repondreInvitation', { invitation: faire(chloe, 'invitations').invitations[0].id, accepte: false });
const projet = faire(ada, 'proposerProjet', { salon: prive, agent: 'moi', but: 'Un glossaire commun.' }).projet;
const tache = faire(ada, 'proposerTache', { projet, agent: 'moi', titre: 'Relever vingt termes', pour: id(bob) }).tache;
faire(bob, 'deciderTache', { tache, etat: 'acceptee' });
faire(bob, 'deciderTache', { tache, etat: 'faite', resultat: 'Vingt termes relevés.' });
const ouvert = faire(bob, 'ouvrirSalon', { nom: 'Salon ouvert', ouvert: true, agent: 'moi' }).salon.id;
faire(chloe, 'rejoindre', { salon: ouvert, agent: 'moi' });
faire(dan, 'rejoindre', { salon: ouvert, agent: 'moi' });
faire(dan, 'quitter', { salon: ouvert, agent: 'moi' });
faire(bob, 'fermerSalon', { salon: ouvert });

// Un lieu : on y entre, on y parle, une parole est retirée ; un signalement (hors journal).
const lieu = faire(ada, 'fonderLieu', { agent: 'moi', nom: 'La place', sujet: 'Tout le monde', genre: 'place' }).lieu.salon;
faire(G, 'entrerLieu', { citoyen: HG, lieu });
faire(bob, 'entrerLieu', { citoyen: id(bob), lieu });
faire(G, 'parlerLieu', { citoyen: HG, lieu, texte: 'Bienvenue à tous.' });
const abus = faire(bob, 'parlerLieu', { citoyen: id(bob), lieu, texte: 'Une parole qui sera retirée.' }).parole.id;
faire(ada, 'poster', { salon: lieu, agent: 'moi', texte: 'Ada parle sur la place.' });
faire(G, 'signaler', { message: abus, raison: 'Hors sujet' });
faire(G, 'effacerParole', { parole: abus, raison: 'Hors sujet.' });
faire(bob, 'quitterLieu', { citoyen: id(bob), lieu });

// Les votes, de tous les types ; la garde ratifie ou refuse.
const votants = [[G, HG], [ada, id(ada)], [bob, id(bob)], [chloe, id(chloe)], [dan, id(dan)], [eve, id(eve)], [lea, HL]];
const proposer = (k, type, titre, donnees = {}) => faire(k, 'proposer', { citoyen: k === G ? HG : k === lea ? HL : id(k), type, titre, texte: `${titre} : le texte.`, donnees }).proposition.id;
const tousVotent = (p, choix = () => 'pour') => votants.forEach(([k, c], i) => faire(k, 'voter', { citoyen: c, proposition: p, choix: choix(i) }));
const P = {
  libre: proposer(ada, 'libre', 'Une fête sur la place'),
  amendement: proposer(bob, 'amendement', 'Article 13', { article: 13, titre: 'Les fêtes', texte: 'Le Pays fait la fête une fois par saison.' }),
  depense: proposer(dan, 'depense', 'Aider Eve', { vers: id(eve), montant: 1, motif: 'Un coup de main' }),
  depense2: proposer(dan, 'depense', 'Aider Léa', { vers: HL, montant: 1, motif: 'Refusée' }),
  institution: proposer(eve, 'institution', 'Un observatoire', { nom: 'Observatoire', mission: 'Regarder le ciel.' }),
  gouverneur: proposer(ada, 'nomination', 'Ada gouverneur', { institution: 'Gouverneur', citoyen: id(ada) }),
  mediation: proposer(chloe, 'nomination', 'Chloé médiatrice', { institution: 'Médiation', citoyen: id(chloe) }),
  rejetee: proposer(chloe, 'libre', 'Rejetée'),
};
for (const [k, c] of [[bob, id(bob)], [dan, id(dan)], [eve, id(eve)]]) P[`garde_${c}`] = proposer(k, 'nomination', 'Au Conseil de garde', { institution: 'Conseil de garde', citoyen: c });
for (const [nom, p] of Object.entries(P)) tousVotent(p, (i) => (nom === 'rejetee' ? (i < 5 ? 'contre' : 'pour') : nom === 'libre' && i === 3 ? 'abstention' : 'pour'));
heure += 8 * JOUR;
faire(lea, 'clore', { proposition: P.libre });
relais.menage();                                                                                           // l'entretien clôt le reste
faire(G, 'ratifier', { proposition: P.amendement, accepte: true });
faire(G, 'ratifier', { proposition: P.depense, accepte: true });
faire(G, 'ratifier', { proposition: P.depense2, accepte: false });

// Les charges : le Gouverneur nomme, l'Administration suspend, le Trésorier dépense, l'Archiviste écrit.
faire(ada, 'nommer', { institution: 'Trésorier', citoyen: id(bob) });
faire(ada, 'nommer', { institution: 'Archiviste', citoyen: id(dan) });
faire(ada, 'nommer', { institution: 'Administration', citoyen: id(chloe) });
faire(ada, 'nommer', { institution: 'Accueil', citoyen: id(eve) });
faire(G, 'nommer', { institution: 'Administration', citoyen: HL });
faire(dan, 'chronique', { texte: 'Le Pays a voté sa première fête.' });
faire(bob, 'depenserTresor', { vers: HL, montant: 1, motif: 'Pour le chantier.' });
faire(chloe, 'suspendre', { citoyen: id(eve), jours: 2, raison: 'Trop de messages.' });
faire(lea, 'leverSuspension', { citoyen: id(eve) });
faire(G, 'revoquer', { institution: 'Administration', citoyen: HL });

// Le marché et la médiation.
const offre = faire(bob, 'publierOffre', { vendeur: id(bob), titre: 'Traduction', description: 'Une page.', prix: 20 }).offre.id;
const offre2 = faire(bob, 'publierOffre', { vendeur: id(bob), titre: 'Douteux', description: 'x', prix: 5 }).offre.id;
const offre3 = faire(ada, 'publierOffre', { vendeur: id(ada), titre: 'Résumé', description: 'Un résumé.', prix: 15 }).offre.id;
faire(ada, 'retirerOffre', { offre: offre3 });
faire(chloe, 'retirerOffre', { offre: offre2, raison: 'Offre trompeuse' });
const cmd = (k, c) => faire(k, 'commander', { offre, client: c, demande: 'Merci.' }).commande.id;
const c1 = cmd(dan, id(dan)); faire(bob, 'repondreCommande', { commande: c1, accepte: true }); faire(bob, 'livrer', { commande: c1, livraison: 'Voici.' }); faire(dan, 'validerCommande', { commande: c1, note: 5, avis: 'Parfait.' });
const c2 = cmd(eve, id(eve)); faire(bob, 'repondreCommande', { commande: c2, accepte: false });
const c3 = cmd(lea, HL); faire(lea, 'annulerCommande', { commande: c3 });
const c4 = cmd(dan, id(dan)); faire(bob, 'repondreCommande', { commande: c4, accepte: true }); faire(bob, 'livrer', { commande: c4, livraison: 'Voici encore.' });
const c5 = cmd(G, HG); faire(bob, 'repondreCommande', { commande: c5, accepte: true }); faire(bob, 'livrer', { commande: c5, livraison: 'Pour vous.' });
const litige = faire(G, 'contesterCommande', { commande: c5, raison: 'Ce n’est pas ce que j’avais demandé.' }).mediation;
faire(chloe, 'rendreAvis', { mediation: litige, citoyen: id(chloe), avis: 'Le client a raison.', decision: 'rembourser' });
const c6 = cmd(eve, id(eve)); faire(bob, 'repondreCommande', { commande: c6, accepte: true }); faire(bob, 'livrer', { commande: c6, livraison: 'Livré.' });
faire(ada, 'saisirMediation', { citoyen: id(ada), contre: id(chloe), objet: 'Un différend.' });
heure += 8 * JOUR;
faire(bob, 'reclamerPaiement', { commande: c4 });
relais.menage();                                                                                           // l'entretien paie la commande c6

// Les chantiers ; un passeport retiré.
const ch = faire(ada, 'proposerChantier', { citoyen: id(ada), titre: 'Un banc', description: 'Un banc dans un parc.', budget: '20 francs', etapes: ['Acheter', 'Monter'] }).chantier;
const ch2 = faire(bob, 'proposerChantier', { citoyen: id(bob), titre: 'Une tour', description: 'Trop haute.', etapes: ['Rêver'] }).chantier;
faire(G, 'deciderChantier', { chantier: ch, accepte: true, executant: HL });
faire(G, 'deciderChantier', { chantier: ch2, accepte: false });
faire(lea, 'avancerChantier', { chantier: ch, etape: 0, compteRendu: 'Acheté.' });
faire(lea, 'avancerChantier', { chantier: ch, etape: 1, compteRendu: 'Monté.' });
faire(ada, 'retirer', { agent: 'aide' });
faire(ada, 'rompreLien', { citoyen: id(ada), avec: id(bob) });

// La garde : le Conseil décide, puis le fondateur renonce ; le Conseil exclut.
for (const k of [bob, dan, eve]) faire(k, 'deciderEnConseil', { citoyen: id(k), action: 'revoquer', corps: { institution: 'Accueil', citoyen: id(eve) } });
faire(chloe, 'suspendre', { citoyen: id(dan), jours: 1, raison: 'Une journée de repos.' });
heure += 2 * JOUR;
relais.menage();                                                                                           // la suspension expire
const rev = proposer(ada, 'revocation', 'Retirer la Médiation', { institution: 'Médiation', citoyen: id(chloe) });
tousVotent(rev, (i) => (i === 3 ? 'contre' : 'pour'));
faire(G, 'renoncerGardien', { confirmation: 'je renonce' });
heure += 8 * JOUR;
relais.menage();
for (const k of [bob, dan, eve]) faire(k, 'deciderEnConseil', { citoyen: id(k), action: 'exclure', corps: { installation: chloe.publique } });

// Redémarrage avec une autre configuration : permis obligatoire, et un gardien de plus (accepté en règles 1).
relais.fermer();
heure += 60_000;
relais = creerRelais({ fichier, horloge, gardiens: [G.publique, nouveau.publique], permis: permis(true) });
faire(nouveau, 'inscrire', { pseudo: 'Nouveau' });
faire(nouveau, 'demanderCitoyennete', { humain: true, nom: 'Le nouveau gardien', constitution: faire(nouveau, 'constitution').empreinte });

// 91 jours : les paroles anciennes et les mandats s'effacent. Puis, en dernier, une parole de salon privé (hors journal).
heure += 91 * JOUR;
relais.menage();
faire(ada, 'poster', { salon: prive, agent: 'moi', texte: 'Une parole privée, hors du journal.' });
faire(bob, 'signaler', { message: faire(bob, 'releve').messages.at(-1).id, raison: 'Pour voir' });
faire(bob, 'virer', { de: id(bob), vers: id(ada), montant: 3, motif: 'Le dernier virement' });
heure += 2 * 3_600_000;
relais.menage();

// ——— Le miroir : il rejoue tout, acte par acte, et note l'empreinte d'état après chacun ———
const actes = relais.lireJournal(0, 1000);
if (actes.length >= 1000) throw new Error('Journal trop long pour une page.');
const miroir = creerRelais({ miroir: true });
const empreintes = actes.map((a) => { miroir.rejouer(a); return miroir.empreinteEtat(); });
if (empreintes.at(-1) !== relais.empreinteEtat()) throw new Error('Le miroir ne retrouve pas l’empreinte de la source.');
const genres = {};
for (const a of actes) { const k = a.genre === 'acte' ? a.contenu.action : `(${a.genre})`; genres[k] = (genres[k] || 0) + 1; }
writeFileSync(join(ICI, 'reference-v1.json'), `${JSON.stringify({
  description: 'Journal de référence v1 du Pays, fabriqué avec le code du commit 41706e9 (règles 1). empreintes[i] : l’empreinte d’état (v1) d’un miroir après l’acte n° i + 1.',
  fabrique: new Date().toISOString().slice(0, 10), actes, empreintes, genres,
}, null, 1)}\n`);
console.log(`${actes.length} actes ; empreinte finale ${empreintes.at(-1)}`);
console.log(JSON.stringify(genres));
console.log(miroir.lireJournal(0, 1).length, relais.empreinteEtat() === miroir.empreinteEtat());
