// Le permis d'entrée (src/permis.js) : un faux pays d'essai (« UTO », Utopie) avec son autorité racine, son certificat de
// signature de documents, et des passeports d'essai dont la puce est signée comme une vraie (CMS, objet de sécurité OACI).
// Tout est fabriqué ici avec openssl ; sans openssl, le test est passé. Aucune donnée réelle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lireMrz, verifierPuce } from '../src/permis.js';
import { creerRelais } from '../src/relais.js';
import { envelopper, nouvellesCles } from '../src/signature.js';

const openssl = (() => { try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const d = mkdtempSync(join(tmpdir(), 'permis-'));
const ssl = (...a) => execFileSync('openssl', a, { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] });

// ——— Écrire du DER, juste ce qu'il faut ———
const longueur = (n) => (n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]));
const tlv = (tag, ...contenu) => { const c = Buffer.concat(contenu); return Buffer.concat([Buffer.from(Array.isArray(tag) ? tag : [tag]), longueur(c.length), c]); };
const SEQ = (...c) => tlv(0x30, ...c), INT = (n) => tlv(0x02, Buffer.from([n])), OCT = (b) => tlv(0x04, b);
const SHA256 = tlv(0x06, Buffer.from('608648016503040201', 'hex'));

// ——— La bande lisible, avec ses chiffres de contrôle ———
const val = (c) => (c === '<' ? 0 : /[0-9]/.test(c) ? Number(c) : c.charCodeAt(0) - 55);
const ctl = (t) => String([...t].reduce((s, c, i) => s + val(c) * [7, 3, 1][i % 3], 0) % 10);
function mrz({ nom = 'MARTIN<<CAMILLE', numero = 'X12345678', naissance = '900115', expiration = '320101', pays = 'UTO' }) {
  const l1 = `P<${pays}${nom}`.padEnd(44, '<');
  const debut = `${numero}${ctl(numero)}${pays}${naissance}${ctl(naissance)}F${expiration}${ctl(expiration)}`;
  const opt = '<'.repeat(14);
  const l2 = `${debut}${opt}${ctl(opt)}`;
  return l1 + l2 + ctl(l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, 43));
}
const dg1De = (m) => tlv(0x61, tlv([0x5f, 0x1f], Buffer.from(m, 'latin1')));

// ——— Le pays d'essai : son autorité racine (CSCA) et son certificat de signature (DS) ———
function pays(nom) {
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${nom}-csca.key`);
  ssl('req', '-x509', '-new', '-key', `${nom}-csca.key`, '-days', '3650', '-subj', `/C=UT/CN=CSCA ${nom}`, '-out', `${nom}-csca.pem`, '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign');
  ssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${nom}-ds.key`);
  ssl('req', '-new', '-key', `${nom}-ds.key`, '-subj', `/C=UT/CN=DS ${nom}`, '-out', `${nom}-ds.csr`);
  writeFileSync(join(d, 'ds.ext'), 'keyUsage=critical,digitalSignature\n');
  ssl('x509', '-req', '-in', `${nom}-ds.csr`, '-CA', `${nom}-csca.pem`, '-CAkey', `${nom}-csca.key`, '-CAcreateserial', '-days', '3650', '-extfile', 'ds.ext', '-out', `${nom}-ds.pem`);
  return { nom, csca: new X509Certificate(readFileSync(join(d, `${nom}-csca.pem`))) };
}
// Un passeport d'essai : le DG1, l'objet de sécurité (empreinte du DG1), signé en CMS par le certificat du pays.
let numeroFichier = 0;
function passeport(p, champs = {}, { dg1Remis = null } = {}) {
  const dg1 = dg1De(mrz(champs));
  const lds = SEQ(INT(0), SEQ(SHA256), SEQ(SEQ(INT(1), OCT(createHash('sha256').update(dg1).digest())), SEQ(INT(2), OCT(createHash('sha256').update('visage').digest()))));
  numeroFichier += 1;
  writeFileSync(join(d, `lds${numeroFichier}.der`), lds);
  ssl('cms', '-sign', '-binary', '-nodetach', '-nosmimecap', '-econtent_type', '2.23.136.1.1.1', '-md', 'sha256', '-signer', `${p.nom}-ds.pem`, '-inkey', `${p.nom}-ds.key`, '-in', `lds${numeroFichier}.der`, '-outform', 'DER', '-out', `sod${numeroFichier}.der`);
  const sod = tlv(0x77, readFileSync(join(d, `sod${numeroFichier}.der`)));
  return { sod: sod.toString('base64'), dg1: (dg1Remis || dg1).toString('base64') };
}

const maintenant = new Date(Date.now() + 60_000);   // les certificats d'essai naissent à l'instant
const SECRET = 'secret-d-essai';

test('la bande lisible : passeport et carte, chiffres de contrôle', () => {
  const m = lireMrz(mrz({}));
  assert.deepEqual([m.pays, m.numero, m.naissance, m.expiration], ['UTO', 'X12345678', '900115', '320101']);
  assert.throws(() => lireMrz(mrz({}).replace('X12345678', 'X12345679')), /contrôle du numéro/);
});

test('la puce d’un passeport : vraie, modifiée, pays inconnu, expirée, mineur', { skip: !openssl && 'openssl absent' }, () => {
  const uto = pays('uto'), autre = pays('autre');
  const ok = verifierPuce({ ...passeport(uto), autorites: [uto.csca], secret: SECRET, maintenant });
  assert.equal(ok.majeur, true);
  assert.deepEqual(Object.keys(ok).sort(), ['empreinteDocument', 'empreintePersonne', 'expiration', 'majeur', 'methode']);
  assert.ok(!JSON.stringify(ok).includes('MARTIN') && !JSON.stringify(ok).includes('X12345678') && !JSON.stringify(ok).includes('900115'));
  // Le même passeport donne les mêmes empreintes ; un autre secret, d'autres empreintes (rien de devinable).
  assert.equal(verifierPuce({ ...passeport(uto), autorites: [uto.csca], secret: SECRET, maintenant }).empreinteDocument, ok.empreinteDocument);
  assert.notEqual(verifierPuce({ ...passeport(uto), autorites: [uto.csca], secret: 'autre', maintenant }).empreinteDocument, ok.empreinteDocument);
  // Un DG1 remplacé (un autre nom, une autre naissance) : l'empreinte signée ne correspond plus.
  const triche = passeport(uto, {}, { dg1Remis: dg1De(mrz({ naissance: '100115' })) });
  assert.throws(() => verifierPuce({ ...triche, autorites: [uto.csca], secret: SECRET, maintenant }), /ne correspondent pas/);
  // Un passeport d'un pays que le Pays ne reconnaît pas.
  assert.throws(() => verifierPuce({ ...passeport(autre), autorites: [uto.csca], secret: SECRET, maintenant }), /ne reconnaît pas/);
  // Un objet de sécurité retouché après signature.
  const p = passeport(uto); const b = Buffer.from(p.sod, 'base64'); const ici = b.indexOf(createHash('sha256').update('visage').digest()); assert.ok(ici > 0); b[ici] ^= 1;
  assert.throws(() => verifierPuce({ sod: b.toString('base64'), dg1: p.dg1, autorites: [uto.csca], secret: SECRET, maintenant }));
  assert.throws(() => verifierPuce({ ...passeport(uto, { expiration: '251231' }), autorites: [uto.csca], secret: SECRET, maintenant }), /expiré/);
  assert.throws(() => verifierPuce({ ...passeport(uto, { naissance: '100115' }), autorites: [uto.csca], secret: SECRET, maintenant }), /18 ans/);
  assert.throws(() => verifierPuce({ ...passeport(uto), autorites: [], secret: SECRET, maintenant }), /aucune autorité/);
});

test('dans le Pays : un humain, un permis ; la citoyenneté suit le permis, pas un parrain ; rien de personnel n’est gardé', { skip: !openssl && 'openssl absent' }, () => {
  const uto = pays('pays');
  let heure = maintenant.getTime();
  const gardien = nouvellesCles(), camille = nouvellesCles(), double = nouvellesCles(), agentIa = nouvellesCles();
  const relais = creerRelais({ horloge: () => heure, gardiens: [gardien.publique], permis: { autorites: [uto.csca], secret: SECRET, obligatoire: true } });
  const faire = (k, a, c = {}) => { heure += 1000; return relais.traiter(envelopper(k, a, c, heure)); };
  for (const [k, p] of [[gardien, 'Gardien'], [camille, 'Camille'], [double, 'Double'], [agentIa, 'Une IA']]) faire(k, 'inscrire', { pseudo: p });
  const { empreinte } = faire(camille, 'constitution');
  faire(gardien, 'demanderCitoyennete', { humain: true, nom: 'Le fondateur', constitution: empreinte });
  // Camille demande sa citoyenneté : elle attend le permis, et personne ne peut la parrainer à la place.
  const dem = faire(camille, 'demanderCitoyennete', { humain: true, nom: 'Camille', constitution: empreinte });
  assert.match(dem.suite, /passeport/);
  faire(agentIa, 'publier', { passeport: { agent: 'moi', nom: 'Une IA', description: 'x' } });
  faire(agentIa, 'demanderCitoyennete', { agent: 'moi', constitution: empreinte });
  faire(gardien, 'parrainer', { demande: faire(gardien, 'demandesCitoyennete').demandes.find((q) => q.genre === 'agent').id });
  assert.throws(() => faire(agentIa, 'parrainer', { demande: dem.demande, parrain: `${agentIa.publique}:moi` }), /permis/);
  // Le passeport : le permis, et la citoyenneté avec.
  const r = faire(camille, 'demanderPermis', { methode: 'passeport', ...passeport(uto) });
  assert.equal(r.permis.valable, true);
  assert.equal(r.citoyen.nom, 'Camille');
  assert.equal(r.citoyen.solde, 100);
  // Le même passeport sous une autre identité : refusé ; la même personne avec un autre passeport (autre numéro) aussi.
  assert.throws(() => faire(double, 'demanderPermis', passeport(uto)), /déjà un permis/);
  assert.throws(() => faire(double, 'demanderPermis', passeport(uto, { numero: 'Y98765432' })), /déjà un permis/);
  // Une autre personne passe.
  assert.equal(faire(double, 'demanderPermis', passeport(uto, { nom: 'DURAND<<LEO', numero: 'Z11111111' })).permis.valable, true);
  assert.equal(faire(double, 'monPermis').permis.methode, 'passeport');
  // Ce que le Pays montre et garde : aucun nom, aucun numéro, aucune date de naissance.
  const pub = JSON.stringify(relais.pays.publique());
  for (const secret of ['MARTIN', 'X12345678', 'DURAND', 'Z11111111', '900115']) assert.ok(!pub.includes(secret), secret);
  assert.equal(relais.pays.publique().etat.permis, 2);
});
