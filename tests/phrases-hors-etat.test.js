// D118 : une phrase affichée peut changer (celle qui dit que le créateur ne vend pas de pièces changera, le jour où sa vente ouvrira) ;
// l'histoire du pays, non. Avant, deux phrases d'affichage entraient dans l'état : celle de la pièce, gravée dans l'archive de la
// naissance, et la réponse d'une décision du Conseil de garde. En changer une empêchait de rejouer le journal, dès l'acte n° 1 sur le
// vrai pays. Ici, une copie du code où TOUTES les phrases affichées sont changées rejoue le journal de référence, puis la naissance d'un
// pays au nom réel, et doit retrouver chaque racine. Aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as N from '../src/signature-pq.js';
import { creerRelais } from '../src/relais.js';
import { journalComplet } from './audit7-terre-banc.js';
import { refonder } from '../outils/refonder.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
// Des tables de phrases qui n'en sont pas : TEXTES_COURTS porte des limites.
const PAS_DES_PHRASES = ['TEXTES_COURTS'];

async function codeAuxPhrasesChangees(dossier) {
  cpSync(join(RACINE, 'src'), join(dossier, 'src'), { recursive: true });
  cpSync(join(RACINE, 'package.json'), join(dossier, 'package.json'));
  const changees = [];
  for (const f of readdirSync(join(dossier, 'src')).filter((x) => x.endsWith('.js'))) {
    const chemin = join(dossier, 'src', f), avant = readFileSync(chemin, 'utf8');
    let t = avant.replace(/^export const (TEXTES_\w+) = Object\.freeze\(\{/gm, (x, nom) => (PAS_DES_PHRASES.includes(nom) ? x : (changees.push(nom), `export const ${nom} = autrement({`)));
    t = t.replace(/^export const TEXTE_REEL = "/m, () => { changees.push('TEXTE_REEL'); return 'export const TEXTE_REEL = "Autrement. '; });
    if (t === avant) continue;
    writeFileSync(chemin, `${t}\nfunction autrement(o) { return Object.freeze(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? \`Autrement. \${v}\` : v]))); }\n`);
  }
  const m = await import(pathToFileURL(join(dossier, 'src/relais.js')).href), s = await import(pathToFileURL(join(dossier, 'src/socle.js')).href);
  return { creerRelais: m.creerRelais, socle: s, changees };
}

test('toutes les phrases affichées changent : le journal de référence et la naissance du vrai pays se rejouent à l’identique', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'phrases-'));
  try {
    const autre = await codeAuxPhrasesChangees(dossier);
    for (const nom of ['TEXTE_REEL', 'TEXTES_ECHANGE', 'TEXTES_FREIN', 'TEXTES_RETRAITS', 'TEXTES_PIECE', 'TEXTES_TERRE', 'TEXTES_RESEAU']) assert.ok(autre.changees.includes(nom), nom);
    assert.match(autre.socle.TEXTE_REEL, /^Autrement\. /);

    const R = JSON.parse(readFileSync(join(RACINE, 'tests/journaux/reference-v13.json'), 'utf8')), m = autre.creerRelais({ miroir: true });
    try {
      R.actes.forEach((a, i) => { m.rejouer(a); assert.equal(m.empreinteEtat(), R.empreintes[i], `acte n° ${a.id} (${a.contenu?.action ?? a.genre})`); });
    } finally { m.fermer(); }

    // Un pays au nom réel (clés jetables) : la phrase de la pièce y est celle du vrai pays, gravée dans l'archive de sa naissance.
    const vrai = join(dossier, 'pays'), perso = N.identiteDepuisGraine(Buffer.alloc(32, 7).toString('base64url'), 2), h = Date.parse('2031-01-01T08:00:00Z');
    await refonder({ dossier: vrai, nom: 'Le Pays d’essai', createur: { personnelle: `${perso.publique}:${perso.cle}` }, horloge: () => h });
    const noeud = N.identiteDepuisGraine(JSON.parse(readFileSync(join(vrai, 'noeud.json'), 'utf8')).graine, 2);
    const source = creerRelais({ fichier: join(vrai, 'relais.db'), horloge: () => h, gardiens: [perso.publique], noeud });
    const ici = creerRelais({ miroir: true }), la = autre.creerRelais({ miroir: true });
    try {
      assert.match(source.reseau(), /^pays-/);
      for (const a of journalComplet(source)) { ici.rejouer(a); la.rejouer(a); assert.equal(la.empreinteEtat(), ici.empreinteEtat(), `naissance, acte n° ${a.id}`); }
      assert.equal(la.empreinteEtat(), source.empreinteEtat());
      assert.match(la.texteValeur(), /^Autrement\. /);   // affichée autrement, gravée pareil
    } finally { source.fermer(); ici.fermer(); la.fermer(); }
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});
