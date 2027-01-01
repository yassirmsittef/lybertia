// Le veilleur du Pays (SPECIFICATION-V2.md, § R3) : il lit la fiche d'un nœud (/.well-known/pays-noeud.json) SANS se laisser
// conduire là où il ne doit pas aller. Local, hors des actes : ce qu'il voit n'entre au journal que par une attestation
// signée de celui qui l'a lu (attesterNoeud).
//   · https seulement, aucune redirection, 64 Ko et 5 secondes au plus ;
//   · le nom est résolu D'ABORD, et la lecture est refusée si UNE SEULE des adresses obtenues est interdite (boucle locale,
//     réseau privé, lien local, multidiffusion, préfixes de traduction et de tunnel qui cachent une adresse IPv4 interdite…) ;
//   · on se connecte ensuite à l'adresse vérifiée (option « lookup ») : un second DNS ne peut pas en donner une autre ;
//   · un nœud non prouvé est essayé 3 fois (1 min, 1 h, 24 h), puis plus jamais.
// essaiLocal : pour les réseaux d'essai seulement (tests, démo), http://127.0.0.1:<port> est permis, et rien d'autre.
// Audit de décembre (S6) : refuser(ip) refuse aussi des adresses PUBLIQUES (celles de la maison : src/serveur.js) ; et la
// veille ne rend qu'une catégorie d'erreur (categorieErreur), jamais le message brut, qui sondait le réseau local.
import { BlockList, isIP } from 'node:net';
import { lookup as dnsLookup } from 'node:dns/promises';
import { request as requeteHttps } from 'node:https';
import { request as requeteHttp } from 'node:http';
import { createHash } from 'node:crypto';
import { b64url } from './canonique.js';
import { ADRESSE_LOCALE, verifierAdresseNoeud, verifierFiche } from './reseau.js';

export const LIMITES_VEILLEUR = Object.freeze({ octets: 64 * 1024, delaiMs: 5000, essais: Object.freeze([60_000, 3_600_000, 86_400_000]) });
const erreur = (m, statut = 400) => Object.assign(new Error(m), { statut });

// ——— Les adresses interdites ———
const INTERDITES = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4], ['255.255.255.255', 32]]) INTERDITES.addSubnet(a, n, 'ipv4');
// ⚠️ ::/96 et ::ffff:0:0/96 ne sont PAS mis dans la BlockList : elle compare aussi les adresses IPv4 aux règles IPv6
// « mappées » (::ffff:a.b.c.d), et refuserait alors tout l'Internet IPv4. On les teste à la main (adresseInterdite).
for (const [a, n] of [['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2002::', 16], ['2001::', 32], ['100::', 64], ['2001:db8::', 32]]) INTERDITES.addSubnet(a, n, 'ipv6');
// Les 8 groupes de 16 bits d'une adresse IPv6 (forme développée).
function groupes(ip) {
  let a = String(ip).toLowerCase().replace(/%.*$/, '');
  if (a.includes('.')) { const i = a.lastIndexOf(':'), v4 = a.slice(i + 1).split('.').map(Number); a = `${a.slice(0, i + 1)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`; }
  const [g, d = null] = a.split('::');
  const gauche = g ? g.split(':') : [], droite = d === null ? [] : d ? d.split(':') : [];
  const tout = d === null ? gauche : [...gauche, ...Array(8 - gauche.length - droite.length).fill('0'), ...droite];
  return tout.map((x) => parseInt(x || '0', 16));
}
const ipv4De = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
// Les adresses IPv4 qu'une adresse IPv6 peut cacher (traduction 64:ff9b::/96 et /48, 6to4 2002::/16, Teredo 2001::/32,
// compatibilité ::/96 et ::ffff:0:0/96) : chacune est testée aussi.
export function ipv4Cachees(ip) {
  if (isIP(ip) !== 6) return [];
  const g = groupes(ip), r = [];
  const zeros = (de, a) => g.slice(de, a).every((x) => x === 0);
  if (zeros(0, 5) && (g[5] === 0 || g[5] === 0xffff)) r.push(ipv4De(g[6], g[7]));          // ::a.b.c.d, ::ffff:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) r.push(ipv4De(g[6], g[7]));        // 64:ff9b::a.b.c.d (RFC 6052)
  if (g[0] === 0x2002) r.push(ipv4De(g[1], g[2]));                      // 6to4 : 2002:AABB:CCDD::
  if (g[0] === 0x2001 && g[1] === 0) r.push(ipv4De(g[6] ^ 0xffff, g[7] ^ 0xffff));   // Teredo : le client, inversé
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) r.push(ipv4De(g[3], g[4]));    // 64:ff9b:1::/48 (RFC 8215)
  return [...new Set(r)];
}
// Une adresse IP est-elle interdite au veilleur ? (une adresse illisible l'est aussi)
export function adresseInterdite(ip) {
  const v = isIP(String(ip ?? ''));
  if (!v) return true;
  if (INTERDITES.check(ip, v === 6 ? 'ipv6' : 'ipv4')) return true;
  if (v === 6) { const g = groupes(ip); if (g.slice(0, 6).every((x) => x === 0)) return true; }   // ::/96 (dont :: et ::1)
  return ipv4Cachees(ip).some((x) => INTERDITES.check(x, 'ipv4'));
}

// ——— Lire une fiche ———
// adresse : celle déclarée du nœud (https://nom.domaine). resoudre(nom) → [{ address, family }] (par défaut, le DNS).
// cles : les clés du nœud (pour vérifier la signature de la fiche), ou null. Rend { fiche, ip, empreinte } : empreinte =
// SHA-512 (base64url) des octets reçus, à porter dans l'attestation (fiche_h).
// pour (règles 13, D45) : l'installation qui atteste ; la fiche porte alors sa lecture signée par le nœud (fiche.lecture).
export async function lireFiche(adresse, { essaiLocal = false, resoudre = (nom) => dnsLookup(nom, { all: true, verbatim: true }), cles = null, refuser = () => false, pour = null } = {}) {
  const a = verifierAdresseNoeud(adresse, { locales: essaiLocal });
  if (pour != null && !/^[A-Za-z0-9_-]{43}$/.test(String(pour))) throw erreur('« pour » : la clé de l’installation qui atteste (43 caractères base64url).');
  const url = new URL(`${a}/.well-known/pays-noeud.json${pour != null ? `?pour=${pour}` : ''}`);
  const local = essaiLocal && ADRESSE_LOCALE.test(a);
  let ip;
  if (local) ip = '127.0.0.1';
  else {
    if (url.protocol !== 'https:' || (url.port && url.port !== '443')) throw erreur('Le veilleur ne lit qu’en https, sur le port 443.');
    const adresses = await resoudre(url.hostname);
    if (!Array.isArray(adresses) || !adresses.length) throw erreur('Ce nom ne se résout pas.', 404);
    for (const x of adresses) if (adresseInterdite(x.address) || refuser(x.address)) throw Object.assign(erreur(`Adresse refusée : ${url.hostname} donne ${x.address}, une adresse privée, locale ou réservée${adresseInterdite(x.address) ? '' : ' (une adresse de la maison)'}.`, 403), { categorie: 'adresse refusée' });
    ip = adresses[0].address;
  }
  const octets = await new Promise((ok, ko) => {
    const options = { method: 'GET', headers: { Accept: 'application/json', 'User-Agent': 'pays-veilleur/1' }, timeout: LIMITES_VEILLEUR.delaiMs,
      ...(local ? {} : { lookup: (_n, o, rappel) => (o?.all ? rappel(null, [{ address: ip, family: isIP(ip) }]) : rappel(null, ip, isIP(ip))), servername: url.hostname }) };
    const req = (local ? requeteHttp : requeteHttps)(url, options, (res) => {
      if (res.statusCode !== 200) { res.resume(); return ko(erreur(`La fiche répond ${res.statusCode}${res.statusCode >= 300 && res.statusCode < 400 ? ' (le veilleur ne suit aucune redirection)' : ''}.`, 502)); }
      const morceaux = [];
      let taille = 0;
      res.on('data', (m) => { taille += m.length; if (taille > LIMITES_VEILLEUR.octets) { req.destroy(); ko(erreur('Fiche trop grande (64 Ko au plus).', 413)); } else morceaux.push(m); });
      res.on('end', () => ok(Buffer.concat(morceaux)));
      res.on('error', ko);
    });
    req.on('timeout', () => req.destroy(erreur('Le nœud ne répond pas en 5 secondes.', 504)));
    req.on('error', ko);
    req.end();
  });
  let fiche;
  try { fiche = JSON.parse(octets.toString('utf8')); } catch { throw erreur('Fiche illisible (JSON attendu).', 502); }
  if (!fiche || typeof fiche !== 'object' || fiche.but !== 'pays-noeud') throw erreur('Ce n’est pas une fiche de nœud du Pays.', 502);
  if (fiche.adresse !== a) throw erreur('La fiche annonce une autre adresse que celle déclarée.', 409);
  if (cles && !verifierFiche(fiche, cles)) throw erreur('La fiche n’est pas signée par la clé déclarée du nœud.', 409);
  return { fiche, ip, empreinte: b64url(createHash('sha512').update(octets).digest()) };
}

// Ce que la veille publie d'une erreur : une catégorie, sans adresse, port ni message de la pile réseau.
export function categorieErreur(e) {
  if (e?.categorie) return e.categorie;
  const code = String(e?.code ?? ''), s = Number(e?.statut);
  if (['ENOTFOUND', 'EAI_AGAIN', 'ENODATA'].includes(code) || s === 404) return 'nom introuvable';
  if (/^ERR_TLS|CERT|SSL/.test(code) || /certificate|SSL|TLS/i.test(String(e?.message ?? ''))) return 'certificat refusé';
  if (s === 504 || ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE'].includes(code)) return 'nœud injoignable';
  if (s === 403) return 'adresse refusée';
  if (s === 502 || s === 413 || s === 409) return 'fiche refusée';
  return 'erreur';
}

// ——— La veille : un nœud non prouvé est essayé 3 fois (1 min, 1 h, 24 h), puis plus jamais ———
// En mémoire (ce n'est pas l'état du Pays) : { noeud → { essais, prochain, vu } }.
export function creerVeille({ horloge = () => Date.now(), lire = lireFiche } = {}) {
  const suivi = new Map();
  return {
    // noeuds : [{ id, adresse, etat }] ; rend ce qui a été lu (ou l'erreur) pour ceux dont l'heure est venue.
    async tour(noeuds, options = {}) {
      const vus = [];
      for (const n of noeuds) {
        if (n.etat !== 'declare') { suivi.delete(n.id); continue; }
        const s = suivi.get(n.id) ?? { essais: 0, prochain: horloge() + LIMITES_VEILLEUR.essais[0] };
        suivi.set(n.id, s);
        if (s.essais >= LIMITES_VEILLEUR.essais.length || horloge() < s.prochain) continue;
        s.essais += 1;
        s.prochain = horloge() + (LIMITES_VEILLEUR.essais[s.essais] ?? Infinity);
        try { const r = await lire(n.adresse, options); s.vu = r; vus.push({ noeud: n.id, ...r }); } catch (e) { vus.push({ noeud: n.id, erreur: categorieErreur(e) }); }
      }
      return vus;
    },
    etat: (id) => suivi.get(id) ?? null,
  };
}
