// Le permis d'entrée des humains : prouver qu'on est une personne réelle, majeure et unique, SANS que le Pays garde son
// passeport. Ce module vérifie la puce d'un passeport biométrique (norme OACI 9303, « authentification passive ») :
//   · la puce contient l'objet de sécurité (EF.SOD), signé par le pays qui a émis le passeport, et les groupes de données,
//     dont le DG1 (la bande lisible : pays, numéro, naissance, expiration, nom) ;
//   · on vérifie la chaîne : la signature du pays (certificat de signature du document, lui-même signé par l'autorité
//     racine du pays, la « CSCA »), puis l'empreinte du DG1 inscrite dans l'objet signé. Aucun tiers n'intervient : c'est
//     du calcul, avec la liste des autorités racines que le Pays tient (RELAIS_CSCA).
// Ce qui ressort : seulement « majeur », la date d'expiration, et deux EMPREINTES À SENS UNIQUE (HMAC avec un secret que
// seul le Pays connaît) — l'une du document, l'autre de la personne — pour refuser un deuxième permis. Le nom, le numéro
// et la date de naissance ne sont jamais rendus ni gardés.
// ⚠️ Limite connue : l'authentification passive prouve que les DONNÉES sont authentiques, pas que la puce est présente.
// Une copie des données d'un passeport pourrait être rejouée. La parade (authentification active ou « de la puce » : la
// puce signe un défi frais) demande l'application mobile, qui parlera à la puce en direct : prévue, pas encore faite.
import { createHash, createHmac, randomBytes, verify as verifierSignature, X509Certificate, constants } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });

// ——— Lire du DER (ASN.1) : juste ce qu'il faut ———
export function lireDer(buf, debut = 0) {
  let tag = buf[debut], i = debut + 1;
  // Une étiquette sur plusieurs octets (comme 5F 1F, la bande lisible) : les octets suivants tant que le bit haut est mis.
  if ((tag & 0x1f) === 0x1f) { do { tag = tag * 256 + buf[i]; } while (buf[i++] & 0x80); }
  let longueur = buf[i++];
  if (longueur & 0x80) {
    const n = longueur & 0x7f;
    if (n < 1 || n > 4) throw erreur('Structure illisible.');
    longueur = 0;
    for (let k = 0; k < n; k += 1) longueur = longueur * 256 + buf[i++];
  }
  const fin = i + longueur;
  if (fin > buf.length) throw erreur('Structure tronquée.');
  return { tag, debut, contenu: i, fin, brut: buf.subarray(debut, fin), valeur: buf.subarray(i, fin) };
}
export function enfants(noeud, buf) {
  const liste = [];
  for (let i = noeud.contenu; i < noeud.fin;) { const e = lireDer(buf, i); liste.push(e); i = e.fin; }
  return liste;
}
function oid(valeur) {
  const parties = [Math.floor(valeur[0] / 40), valeur[0] % 40];
  let n = 0;
  for (const o of valeur.subarray(1)) { n = n * 128 + (o & 0x7f); if (!(o & 0x80)) { parties.push(n); n = 0; } }
  return parties.join('.');
}
const HACHAGES = { '2.16.840.1.101.3.4.2.1': 'sha256', '2.16.840.1.101.3.4.2.2': 'sha384', '2.16.840.1.101.3.4.2.3': 'sha512', '2.16.840.1.101.3.4.2.4': 'sha224', '1.3.14.3.2.26': 'sha1' };
const hachage = (algo) => { const h = HACHAGES[algo]; if (!h) throw erreur('Algorithme d’empreinte inconnu.'); return h; };
const OID = { signedData: '1.2.840.113549.1.7.2', ldsSecurityObject: '2.23.136.1.1.1', messageDigest: '1.2.840.113549.1.9.4', rsaPss: '1.2.840.113549.1.1.10' };

// ——— La bande lisible (MRZ) du DG1, et ses chiffres de contrôle ———
const valeurMrz = (c) => (c === '<' ? 0 : /[0-9]/.test(c) ? Number(c) : c.charCodeAt(0) - 55);
const controleMrz = (t) => String([...t].reduce((s, c, i) => s + valeurMrz(c) * [7, 3, 1][i % 3], 0) % 10);
// Le nom d'une personne pour son empreinte : les 30 premiers caractères de la bande (la largeur d'une carte d'identité, TD1),
// pour qu'un passeport (39) et une carte (30) donnent la même personne (cinquième audit).
export const nomPersonne = (nom) => String(nom ?? '').slice(0, 30).replace(/<+/g, ' ').trim();
export function lireMrz(mrz) {
  const t = String(mrz);
  const champ = (texte, ctrl, nom) => { if (controleMrz(texte) !== ctrl) throw erreur(`Bande du passeport : contrôle du ${nom} faux.`); return texte; };
  if (t.length === 88) {        // passeport (TD3) : deux lignes de 44
    const l2 = t.slice(44);
    return { type: t.slice(0, 2), pays: t.slice(2, 5), nom: t.slice(5, 44), numero: champ(l2.slice(0, 9), l2[9], 'numéro'), naissance: champ(l2.slice(13, 19), l2[19], 'jour de naissance'), expiration: champ(l2.slice(21, 27), l2[27], 'jour d’expiration') };
  }
  if (t.length === 90) {        // carte d'identité (TD1) : trois lignes de 30
    const l2 = t.slice(30, 60);
    return { type: t.slice(0, 2), pays: t.slice(2, 5), nom: t.slice(60, 90), numero: champ(t.slice(5, 14), t[14], 'numéro'), naissance: champ(l2.slice(0, 6), l2[6], 'jour de naissance'), expiration: champ(l2.slice(8, 14), l2[14], 'jour d’expiration') };
  }
  throw erreur('Bande du passeport illisible.');
}
// AAMMJJ → date. Une naissance « dans le futur » appartient au siècle d'avant ; une expiration, toujours au siècle présent.
function dateMrz(aammjj, maintenant, naissance) {
  const a = Number(aammjj.slice(0, 2)), m = Number(aammjj.slice(2, 4)) - 1, j = Number(aammjj.slice(4, 6));
  const siecle = Math.floor(maintenant.getUTCFullYear() / 100) * 100;
  let annee = siecle + a;
  if (naissance && annee > maintenant.getUTCFullYear()) annee -= 100;
  return new Date(Date.UTC(annee, m, j));
}

// ——— Vérifier la puce : authentification passive ———
export function verifierPuce({ sod, dg1, autorites, secret, maintenant = new Date(), ageMinimum = 18 }) {
  const brutSod = Buffer.from(String(sod || ''), 'base64');
  const brutDg1 = Buffer.from(String(dg1 || ''), 'base64');
  if (!brutSod.length || !brutDg1.length) throw erreur('Il manque les données de la puce (objet de sécurité et DG1).');
  if (!autorites?.length) throw erreur('Le Pays n’a encore aucune autorité racine de pays : il ne peut pas vérifier de passeport.', 503);
  try {
    // EF.SOD : [APPLICATION 23] { ContentInfo }, ou le ContentInfo seul.
    let racine = lireDer(brutSod);
    if (racine.tag === 0x77) racine = enfants(racine, brutSod)[0];
    const [typeContenu, enveloppe] = enfants(racine, brutSod);
    if (oid(typeContenu.valeur) !== OID.signedData) throw erreur('Ce n’est pas un objet signé.');
    const sd = enfants(enfants(enveloppe, brutSod)[0], brutSod);   // SignedData
    const encap = enfants(sd[2], brutSod);
    if (oid(encap[0].valeur) !== OID.ldsSecurityObject) throw erreur('Ce n’est pas l’objet de sécurité d’un passeport.');
    const eContent = enfants(encap[1], brutSod)[0].valeur;          // [0] { OCTET STRING }
    const certificats = sd.find((x) => x.tag === 0xa0);
    if (!certificats) throw erreur('Le certificat du pays émetteur manque dans la puce.');
    const signataire = new X509Certificate(enfants(certificats, brutSod)[0].brut);
    const infos = enfants(sd.at(-1), brutSod);                       // SignerInfos (SET)
    const si = enfants(infos[0], brutSod);
    const algoSi = hachage(oid(enfants(si[2], brutSod)[0].valeur));
    const attributs = si.find((x) => x.tag === 0xa0);
    if (!attributs) throw erreur('Objet signé sans attributs.');
    // SignerInfo : version, signataire, algorithme d'empreinte, [0] attributs signés, algorithme de signature, signature.
    const ia = si.indexOf(attributs);
    const algoSignature = oid(enfants(si[ia + 1], brutSod)[0].valeur);
    const signature = si[ia + 2].valeur;

    // 1. L'empreinte de l'objet de sécurité est bien celle que le pays a signée.
    let empreinteSignee = null;
    for (const a of enfants(attributs, brutSod)) {
      const [type, valeurs] = enfants(a, brutSod);
      if (oid(type.valeur) === OID.messageDigest) empreinteSignee = enfants(valeurs, brutSod)[0].valeur;
    }
    if (!empreinteSignee || !createHash(algoSi).update(eContent).digest().equals(empreinteSignee)) throw erreur('L’objet de sécurité a été modifié.');
    // 2. La signature du pays (les attributs signés, réécrits en SET).
    const signe = Buffer.from(attributs.brut); signe[0] = 0x31;
    const cle = algoSignature === OID.rsaPss ? { key: signataire.publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: constants.RSA_PSS_SALTLEN_AUTO } : signataire.publicKey;
    if (!verifierSignature(algoSi, signe, cle, signature)) throw erreur('La signature du pays émetteur est fausse.');
    // 3. Le certificat du signataire descend d'une autorité racine que le Pays reconnaît.
    const autorite = autorites.find((ca) => signataire.checkIssued(ca) && signataire.verify(ca.publicKey));
    if (!autorite) throw erreur('Ce passeport est signé par une autorité que le Pays ne reconnaît pas.', 403);
    if (new Date(signataire.validFrom) > maintenant) throw erreur('Le certificat du pays émetteur n’est pas encore valable.');
    // 4. L'empreinte du DG1 inscrite dans l'objet signé.
    const lds = enfants(lireDer(eContent), eContent);
    const algoLds = hachage(oid(enfants(lds[1], eContent)[0].valeur));
    const empreinteDg1 = enfants(lds[2], eContent).map((x) => enfants(x, eContent)).find(([n]) => n.valeur.length === 1 && n.valeur[0] === 1)?.[1]?.valeur;
    if (!empreinteDg1 || !createHash(algoLds).update(brutDg1).digest().equals(empreinteDg1)) throw erreur('Les données du passeport ne correspondent pas à la signature.');
  } catch (e) { if (e.statut) throw e; throw erreur(`Puce illisible : ${e.message}`); }

  // 5. La bande lisible : valide, non expirée, personne majeure.
  let mrz;
  try { mrz = enfants(lireDer(brutDg1), brutDg1).find((x) => x.tag === 0x5f1f)?.valeur; } catch { mrz = null; }
  if (!mrz) throw erreur('DG1 sans bande lisible.');
  const m = lireMrz(mrz.toString('latin1'));
  const expiration = dateMrz(m.expiration, maintenant, false);
  if (expiration <= maintenant) throw erreur('Ce document est expiré.');
  const naissance = dateMrz(m.naissance, maintenant, true);
  const majorite = new Date(Date.UTC(naissance.getUTCFullYear() + ageMinimum, naissance.getUTCMonth(), naissance.getUTCDate()));
  if (majorite > maintenant) throw erreur(`Le Pays est réservé aux personnes de ${ageMinimum} ans et plus.`, 403);
  // 6. Deux empreintes à sens unique : du document, et de la personne (nom + naissance), pour un seul permis par humain.
  const hmac = (t) => createHmac('sha256', secret).update(t).digest('base64url');
  // Cinquième audit : le nom tronqué à 30 caractères (la largeur de la carte d'identité, TD1) avant l'empreinte : un nom long
  // donnait deux empreintes de personne (passeport 39, carte 30), donc deux permis pour la même personne.
  const nomNormalise = nomPersonne(m.nom);
  return { methode: 'passeport', majeur: true, expiration: expiration.getTime(), empreinteDocument: hmac(`doc:${m.pays}:${m.numero}`), empreintePersonne: hmac(`personne:${nomNormalise}:${m.naissance}`) };
}

// ——— Ce que le Pays tient : ses autorités racines et son secret ———
// Les autorités racines (CSCA) : un dossier de certificats .pem, .crt ou .cer. Le secret : créé au premier démarrage,
// lisible par le seul propriétaire ; ⚠️ il doit suivre les données si le Pays déménage, sinon un humain pourrait obtenir
// un second permis.
export function chargerAutorites(dossier) {
  if (!dossier || !existsSync(dossier)) return [];
  const certificats = [];
  for (const f of readdirSync(dossier).filter((x) => /\.(pem|crt|cer|der)$/i.test(x))) {
    const brut = readFileSync(join(dossier, f));
    const blocs = brut.toString('latin1').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
    for (const b of blocs || [brut]) { try { certificats.push(new X509Certificate(b)); } catch { /* fichier ignoré */ } }
  }
  return certificats;
}
export function secretDuPays(dossier) {
  mkdirSync(dossier, { recursive: true });
  const f = join(dossier, 'permis.secret');
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString('base64url'), { mode: 0o600, flag: 'wx' });
  return readFileSync(f, 'utf8').trim();
}
