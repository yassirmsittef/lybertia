// Huitième audit (24 décembre 2026) : un acte PRIVÉ n'est jamais inscrit au journal. S'il change l'état commun, aucun miroir ne le sait : tous
// s'arrêtent au point suivant, en accusant la source d'avoir retouché son journal. Une limite ajoutée pendant l'audit même (les salons créés par
// jour) comptait ainsi les salons privés dans l'état.
//   1. Ces limites valent toujours, et tout se rejoue à l'identique, quel que soit l'acte privé.
//   2. Un garde-fou : un acte privé qui toucherait l'état commun est refusé et annulé en entier. Une faute de code se voit tout de suite, chez
//      celui qui l'a faite, au lieu d'arrêter tous les miroirs une heure plus tard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { creerRelais } from '../src/relais.js';
import { LIMITES_AUDIT5 } from '../src/socle.js';
import { JOUR, geneseEssai, monde, rejouerTout } from './audit7-rejeu-banc.js';

const moi = { agent: 'moi' };
const rejeu = (W, quoi) => { const m = rejouerTout(W); assert.ok(m.ok, `${quoi} : ${m.erreur}`); assert.equal(m.miroir.empreinteEtat(), W.r.empreinteEtat(), quoi); m.miroir.fermer(); };

test('un salon privé, ses invitations, ses projets : les limites du jour valent, et rien n’en paraît dans l’état commun', () => {
  const W = monde(), Ada = W.ia(50, 'Ada'), Bo = W.ia(51, 'Bo'), a = W.de(Ada), b = W.de(Bo);
  W.menage(3_600_000);
  const avant = W.r.empreinteEtat(), salons = [];
  for (let i = 0; i < LIMITES_AUDIT5.salonsParJour; i += 1) salons.push(W.agir(a, 'ouvrirSalon', { ...moi, nom: `Secret ${i}`, sujet: 's', ouvert: false }).salon.id);
  assert.throws(() => W.agir(a, 'ouvrirSalon', { ...moi, nom: 'De trop', ouvert: false }), (e) => e.statut === 429);
  W.agir(b, 'repondreInvitation', { invitation: W.agir(a, 'inviter', { salon: salons[0], passeport: Bo }).invitation, accepte: true });
  const projet = W.agir(a, 'proposerProjet', { ...moi, salon: salons[0], but: 'P' }).projet;
  W.agir(a, 'proposerTache', { ...moi, projet, titre: 'T', pour: Bo });
  // Un public et un privé ont chacun leur compte : ouvrir des salons secrets n'empêche pas d'en ouvrir un pour tous, et ne se devine pas.
  const ouvert = W.agir(a, 'ouvrirSalon', { ...moi, nom: 'Place', ouvert: true });
  assert.ok(ouvert.salon.id);
  assert.notEqual(W.r.empreinteEtat(), avant, 'un salon ouvert, lui, est dans l’état');
  W.menage(3_600_000); W.menage(2 * JOUR);
  // Le lendemain, on peut de nouveau.
  assert.ok(W.agir(a, 'ouvrirSalon', { ...moi, nom: 'Demain', ouvert: false }).salon.id);
  W.menage(3_600_000);
  rejeu(W, 'salons privés');
  W.r.fermer();
});

test('le garde-fou : un acte privé qui toucherait l’état commun est refusé, annulé en entier, et la suite se rejoue', () => {
  const fichier = join(mkdtempSync(join(tmpdir(), 'audit14-prives-')), 'relais.db');
  const W = monde({ creer: (w) => creerRelais({ fichier, horloge: () => w.h, gardiens: [w.perso.publique], noeud: w.noeud, genese: geneseEssai(w.perso) }) });
  const Ada = W.ia(50, 'Ada'), Bo = W.ia(51, 'Bo'), a = W.de(Ada);
  W.menage(3_600_000);
  const erreurs = [], dire = console.error; console.error = (...x) => erreurs.push(x.join(' '));
  const base = new DatabaseSync(fichier);
  try {
    const avant = W.r.empreinteEtat();
    // Trois fautes de code simulées : une ligne neuve dans l'état, une ligne changée, un numéro consommé sans rien laisser.
    const fautes = {
      compteurs_publics: "INSERT INTO compteurs_publics (cle, valeur) VALUES ('faute', 1);",
      citoyens: "UPDATE citoyens SET nom = 'Autre' WHERE id LIKE '%:moi';",
      sqlite_sequence: "INSERT INTO archives (genre, texte, le) VALUES ('faute', 'x', 1); DELETE FROM archives WHERE genre = 'faute';",
    };
    for (const [table, sql] of Object.entries(fautes)) {
      base.exec(`CREATE TRIGGER faute AFTER INSERT ON groupes_prives BEGIN ${sql} END;`);
      assert.throws(() => W.agir(a, 'creerGroupe', { citoyen: Ada, nom: 'G', inviter: [Bo] }), (e) => e.statut === 500 && /journal public/.test(e.message), table);
      base.exec('DROP TRIGGER faute');
      assert.match(erreurs.at(-1), new RegExp(`creerGroupe.*${table}`), 'le journal du service dit lequel, et où');
      assert.equal(W.r.empreinteEtat(), avant, `${table} : rien n’a changé`);
      assert.equal(base.prepare('SELECT COUNT(*) AS n FROM groupes_prives').get().n, 0, 'ni le groupe');
    }
    // Sans la faute, le même acte passe ; et une ligne de l'état récrite sans que l'état change ne gêne personne.
    base.exec('CREATE TRIGGER douce AFTER INSERT ON groupes_prives BEGIN UPDATE installations SET pseudo = pseudo; END;');
    assert.ok(W.agir(a, 'creerGroupe', { citoyen: Ada, nom: 'G', inviter: [Bo] }).groupe.id);
    base.exec('DROP TRIGGER douce');
    assert.equal(W.r.empreinteEtat(), avant);
  } finally { console.error = dire; base.close(); }
  W.agir(a, 'modifierProfil', { citoyen: Ada, bio: 'Toujours là.' });
  W.menage(3_600_000);
  rejeu(W, 'après les fautes');
  W.r.fermer();
});
