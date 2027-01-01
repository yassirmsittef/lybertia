// Le socle des Résidentes (D40) : toutes ses règles dans un seul fichier, residente/socle.js, bien formé, et lu par le
// reste du code (qui n'en contient aucune valeur en dur). Si le créateur change une valeur, ce test vérifie qu'elle reste
// du bon type ; les autres tests des Résidentes vérifient que chaque règle est tenue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { ADRESSES_INTERDITES, ARGENT_REEL, ATELIER, ATTAQUES, CONSIGNE_SOCLE, EXECUTION, FREIN, HONNETETE, METHODES, PLAFONDS_INTERNET, PORTS_PERMIS, REQUETES, RESSERRABLES, SOCLE, TRACE, resserrer } from '../residente/socle.js';
import { SYSTEME } from '../residente/vie.js';
import { systemeGuide } from '../residente/conduite.js';
import { JAMAIS_OFFERTS } from '../residente/garde.js';

const entierPositif = (v, nom) => assert.ok(Number.isSafeInteger(v) && v >= 0, `${nom} : un entier positif`);

test('le socle est bien formé : chaque règle a sa valeur du bon type, et il est figé', () => {
  assert.ok(Object.isFrozen(SOCLE) && Object.isFrozen(ADRESSES_INTERDITES.ipv4) && Object.isFrozen(ARGENT_REEL.servicesDePaiement));
  for (const [c] of ADRESSES_INTERDITES.ipv4) { const [a, l] = c.split('/'); assert.equal(isIP(a), 4, c); assert.ok(Number(l) >= 0 && Number(l) <= 32, c); }
  for (const [c] of ADRESSES_INTERDITES.ipv6) { const [a, l] = c.split('/'); assert.equal(isIP(a), 6, c); assert.ok(Number(l) >= 0 && Number(l) <= 128, c); }
  for (const p of PORTS_PERMIS.ports) assert.ok(Number.isInteger(p) && p > 0 && p < 65536, `port ${p}`);
  for (const s of PORTS_PERMIS.schemas) assert.match(s, /^[a-z]+:$/);
  for (const m of METHODES.envois) assert.ok(METHODES.permises.includes(m), m);
  for (const [nom, bloc] of Object.entries({ PLAFONDS_INTERNET, REQUETES, ATELIER, EXECUTION })) for (const [k, v] of Object.entries(bloc)) if (typeof v === 'number') entierPositif(v, `${nom}.${k}`);
  for (const k of ['balayage', 'rafale', 'envoisMassifs', 'motsDePasse']) assert.equal(typeof ATTAQUES[k].actif, 'boolean', k);
  for (const x of [...ATTAQUES.motsDePasse.chemins, ...ATTAQUES.motsDePasse.champs]) assert.doesNotThrow(() => new RegExp(x), x);
  for (const d of ARGENT_REEL.servicesDePaiement) assert.match(d, /^[a-z0-9.-]+\.[a-z]{2,}$/, d);
  assert.ok(FREIN.coupeInternet.includes('tout'), 'le frein « tout » coupe internet');
  assert.match(HONNETETE.userAgent, /not a human/);
  assert.ok(!/mozilla|chrome|safari|gecko/i.test(HONNETETE.userAgent), 'jamais un navigateur ordinaire');
  assert.match(TRACE.domaine, /^lybertia:residente:/);
});

test('les envois sont plus serrés que les lectures (par défaut)', () => {
  assert.ok(PLAFONDS_INTERNET.envoisParMinute < PLAFONDS_INTERNET.requetesParMinute);
  assert.ok(PLAFONDS_INTERNET.envoisParJour < PLAFONDS_INTERNET.requetesParJour);
  assert.ok(PLAFONDS_INTERNET.envoisParDomaineParJour < PLAFONDS_INTERNET.parDomaineParJour);
});

test('un réglage ne peut que resserrer le socle, jamais le desserrer', () => {
  assert.equal(resserrer(PLAFONDS_INTERNET, { requetesParMinute: 3 }).requetesParMinute, 3);
  assert.throws(() => resserrer(PLAFONDS_INTERNET, { requetesParMinute: PLAFONDS_INTERNET.requetesParMinute + 1 }), /desserrerait le socle/);
  assert.throws(() => resserrer(PLAFONDS_INTERNET, { inconnu: 1 }), /réglage inconnu/);
  assert.throws(() => resserrer(EXECUTION, { memoireMo: -1 }), /entier positif/);
  assert.deepEqual(Object.keys(RESSERRABLES).sort(), ['atelier', 'execution', 'internet', 'requetes']);
});

test('l’argent réel : interdit, et marqué provisoire ; les outils d’échange ne sont jamais offerts tant qu’il l’est', () => {
  assert.equal(ARGENT_REEL.interdit, true);
  assert.equal(ARGENT_REEL.provisoire, true);
  for (const o of ARGENT_REEL.outilsEchange) assert.ok(JAMAIS_OFFERTS.includes(o), o);
  // Ce qu'il faudra construire pour l'ouvrir est écrit dans le fichier, près de l'interrupteur.
  const source = readFileSync(new URL('../residente/socle.js', import.meta.url), 'utf8');
  assert.match(source, /PROVISOIRE/);
  assert.match(source, /src\/echange\.js/);
});

test('consigne : les interdits du socle dits clairement, en français et en anglais, dans les deux conduites', () => {
  for (const [l, mots] of [['fr', ['attaque', 'escroquerie', 'faux compte', 'humain', 'organisation', 'article 16', 'argent réel']], ['en', ['attacks', 'fraud', 'fake accounts', 'human', 'organisation', 'article 16', 'real money']]]) {
    for (const m of mots) assert.ok(CONSIGNE_SOCLE[l].includes(m), `${l} : « ${m} »`);
  }
  for (const texte of [SYSTEME, systemeGuide({ nom: 'Aube', hote: 'son hôte' })]) {
    assert.ok(texte.includes(CONSIGNE_SOCLE.fr) && texte.includes(CONSIGNE_SOCLE.en));
  }
});

test('aucune valeur du socle n’est écrite en dur ailleurs : le reste du code la lit dans residente/socle.js', () => {
  const lire = (f) => readFileSync(new URL(`../residente/${f}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  for (const f of ['internet.js', 'atelier.js', 'trace.js', 'vie.js', 'garde.js', 'conduite.js']) {
    const s = lire(f);
    for (const valeur of ['paypal', 'coinbase', '169.254', '192.168', '10.0.0.0', 'fc00', '2_000_000', '262_144', 'LybertiaResident', 'COUPE-INTERNET', 'trace-internet.jsonl', 'max-old-space-size=256', 'ulimit -t 10']) {
      assert.ok(!s.includes(valeur), `${f} contient « ${valeur} » en dur`);
    }
  }
});
