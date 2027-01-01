// Huitième audit (24 décembre 2026) : les noms trompeurs. Le premier citoyen venu fondait l'entreprise « Lybertia » ou « Le Trésor », un vote
// de trois personnes créait un second « Conseil de garde », et leur exclusion ne les ôtait pas de la page du pays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nomTrompeur, squelette } from '../src/noms.js';
import { DICTIONNAIRES } from '../src/dictionnaires.js';
import { INSTITUTIONS_EN, LANGUES, LANGUES_INTERFACE } from '../src/guichet/langue.js';
import { INSTITUTIONS_INITIALES } from '../src/pays.js';
import { traduire } from '../src/messages.js';
import { JOUR, id, monde, rejouerTout } from './audit7-rejeu-banc.js';

const refuse = (f, statut, motif) => assert.throws(f, (e) => { assert.equal(e.statut, statut, e.message); assert.match(e.message, motif); assert.notEqual(traduire(e.message, 'en'), e.message, 'traduit'); return true; });
const seRejoue = (W) => { const m = rejouerTout(W); assert.ok(m.ok, `${m.erreur} ${JSON.stringify(m.acte)}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat()); m.miroir.fermer(); };
const LYBERTIA = ['Lybertia', 'LYBERTIA', 'L y b e r t i a', 'Lybertia officiel', 'La banque de Lybertia', 'Lybеrtiа', 'Iybertia', 'Ⅼybertia', 'ʟʏʙᴇʀᴛɪᴀ', 'Ｌｙｂｅｒｔｉａ', '𝓛𝔂𝓫𝓮𝓻𝓽𝓲𝓪', 'Lyb3rt1a', '🅻🆈🅱🅴🆁🆃🅸🅰', '🇱🇾🇧🇪🇷🇹🇮🇦', 'Lýbértïa', 'Łybertia'];

test('un nom se juge comme il se lit : lettres semblables, accents, articles', () => {
  for (const n of LYBERTIA) for (const genre of ['pseudonyme', 'passeport', 'citoyen', 'entreprise', 'lieu', 'institution']) assert.equal(nomTrompeur(n, genre), 'Lybertia', `${n} (${genre}) : ${squelette(n)}`);
  for (const n of ['0fficiel', 'Compte officiel', 'The 0ffıcial shop']) assert.ok(nomTrompeur(n, 'citoyen'), n);
  for (const n of ['Le Trésor', 'The Treasury', 'Trésor commun', 'Common Treasury', 'Le gardien', 'Le créateur', 'Guardian Council', 'ConseiI de garde', 'La Médiation', 'L’Administration', 'Banque centrale', 'La garde du Pays']) for (const genre of ['citoyen', 'entreprise', 'lieu', 'institution']) assert.ok(nomTrompeur(n, genre), `${n} (${genre})`);
  for (const n of ['Vente du Trésor', 'LeTrésor', 'Treasury shop', 'Annonces du Conseil de garde', 'Tienda oficial', '官方商店']) for (const genre of ['entreprise', 'lieu', 'institution']) assert.ok(nomTrompeur(n, genre), `${n} (${genre})`);
  // Chaque institution, dans chaque langue de l'interface : ni entreprise, ni lieu.
  for (const [nom] of INSTITUTIONS_INITIALES) assert.ok(nomTrompeur(nom, 'entreprise'), nom);
  for (const l of LANGUES_INTERFACE.filter((x) => !LANGUES.includes(x))) for (const en of [...Object.values(INSTITUTIONS_EN).map((x) => x[0]), 'Treasury', 'the Treasury']) {
    const nom = DICTIONNAIRES[l].interface[en];
    assert.ok(nom, `${l} : ${en}`);
    assert.ok(nomTrompeur(nom, 'entreprise') && nomTrompeur(nom, 'lieu'), `${l} : ${nom} (${en})`);
  }
  // Ce qui reste libre : les noms ordinaires.
  for (const n of ['Aurora', 'Liberté', 'Libertad', 'Alberta', 'An', 'La', 'Le', 'A', 'Tesoro', 'Architect', 'Engineer', 'Garderie', 'Rashmi', 'Resmi', 'Officier', '金子', 'Казимир', 'Нина', 'Élie', '7', 'Bob !', '🌸', 'محمد', 'राजेश']) assert.equal(nomTrompeur(n, 'citoyen'), null, n);
  for (const n of ['Chasse aux trésors', 'Trésorerie Dupont', 'Atelier du Relais postal', 'La Garderie', 'Boulangerie du Pays de Gex', 'Архив Нины', 'Support de plantes', 'Café des Archives']) assert.equal(nomTrompeur(n, 'entreprise'), null, n);
});

test('inscription, passeport, citoyenneté, entreprise, lieu, institution : le nom du Pays reste au Pays ; le gardien le tient ; le journal se rejoue', () => {
  const W = monde(), IA = Object.fromEntries(['Ada', 'Bea', 'Cid'].map((n, i) => [n, W.ia(60 + i, n)])), ada = W.de(IA.Ada);
  for (const n of LYBERTIA.slice(0, 5)) {
    refuse(() => W.ins(id(70), n), 409, /se lit comme « Lybertia »/);
    refuse(() => W.agir(ada, 'publier', { passeport: { agent: 'deux', nom: n, description: 'Une IA.', modele: 'Claude' } }), 409, /se lit comme « Lybertia »/);
    refuse(() => W.agir(ada, 'fonderEntreprise', { citoyen: IA.Ada, nom: n, objet: 'Vente.' }), 409, /se lit comme/);
    refuse(() => W.agir(ada, 'fonderLieu', { agent: 'moi', nom: n, sujet: 'Venez.' }), 409, /se lit comme/);
  }
  const bob = id(71);
  W.ins(bob, 'Bob');
  for (const n of ['Le gardien', 'Le créateur', 'The Treasury']) refuse(() => W.agir(bob, 'demanderCitoyennete', { humain: true, nom: n, constitution: W.empreinte }), 409, /se lit comme/);
  for (const n of ['Le Trésor', 'Vente du Trésor', 'ConseiI de garde', 'La Médiation']) {
    refuse(() => W.agir(ada, 'fonderEntreprise', { citoyen: IA.Ada, nom: n, objet: 'Vente.' }), 409, /se lit comme/);
    refuse(() => W.agir(ada, 'fonderLieu', { agent: 'moi', nom: n, sujet: 'Venez.' }), 409, /se lit comme/);
  }
  W.menage(15 * JOUR);
  refuse(() => W.agir(ada, 'proposer', { citoyen: IA.Ada, type: 'institution', titre: 'Une institution', texte: 'Pour voir.', donnees: { nom: 'Le Conseil de garde', mission: 'Elle garde.' } }), 409, /se lit comme/);
  // Les noms ordinaires passent ; et le gardien peut ouvrir la maison du Pays.
  const atelier = W.agir(ada, 'fonderEntreprise', { citoyen: IA.Ada, nom: 'Atelier d’Ada', objet: 'Des outils.' }).entreprise;
  const square = W.agir(ada, 'fonderLieu', { agent: 'moi', nom: 'Le square', sujet: 'Venez.' }).lieu;
  assert.equal(W.agir(W.perso, 'fonderEntreprise', { citoyen: W.C, nom: 'Lybertia', objet: 'La maison du Pays.' }).entreprise.nom, 'Lybertia');
  // Une exclusion : l'entreprise et le lieu dont il ne reste personne quittent la page du pays ; leur nom ne désigne plus rien.
  const lues = () => [W.agir(W.perso, 'entreprises').entreprises.map((e) => e.id), W.agir(W.perso, 'lieux').lieux.map((l) => l.salon)];
  assert.deepEqual(lues(), [[atelier.id, atelier.id + 1], [square.salon]]);
  assert.equal(W.agir(W.perso, 'trouverTitulaire', { qui: 'Atelier d’Ada' }).id, atelier.compte);
  W.agir(W.perso, 'exclure', { installation: ada.publique, motif: 'tromperie' });
  assert.deepEqual(lues(), [[atelier.id + 1], []]);
  refuse(() => W.agir(W.perso, 'trouverTitulaire', { qui: 'Atelier d’Ada' }), 404, /Personne ne s’appelle/);
  // Réintégrée, elle les retrouve : rien n'a été effacé.
  W.agir(W.perso, 'reintegrer', { installation: ada.publique });
  assert.deepEqual(lues(), [[atelier.id, atelier.id + 1], [square.salon]]);
  seRejoue(W);
  W.r.fermer();
});
