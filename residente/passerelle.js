// LA PASSERELLE DE SORTIE UNIQUE DES RÉSIDENTES (décision D43, 2026-12-10).
//
// Tout le trafic sortant d'une Résidente passe par elle. Le chemin protégé (residente/internet.js, « envoyer ») tient
// déjà le socle minimal (adresses privées refusées, redirections revérifiées, pas de rebinding, ports 80/443, schémas
// d'attaque refusés, paiements refusés, réponse en flux plafonnée, pas de secret qui sort, trace signée). La passerelle
// ajoute PAR-DESSUS les six obligations de politesse, toutes réglées depuis residente/socle.js (aucune valeur en dur ici) :
//   1. un User-Agent honnête (tenu par internet.js : « une Résidente de Lybertia, une IA, pas un humain » + une URL de
//      contact) ; la passerelle ne le touche pas, elle refuse seulement d'ouvrir un comportement du niveau 4 ;
//   2. un seau à jetons PAR DOMAINE (débit réglable : niveau 1 = 1 req/s, niveau 2 = 1 req/2 s) et une concurrence
//      globale plafonnée ;
//   3. un backoff exponentiel avec jitter, et le respect STRICT de Retry-After (secondes ou date HTTP) ;
//   4. un coupe-circuit par domaine : N échecs consécutifs → pause → demi-ouvert → refermé au premier succès ;
//   5. un cache 24 h à clé normalisée (méthode + URL normalisée + corps), pour les GET et les réponses cacheables ;
//   6. un journal d'événements : une ligne par requête ET par refus (horodatage, domaine, statut ou motif, durée,
//      Résidente émettrice), reliée à la trace signée existante (residente/trace.js) ; jamais de secret ;
//   plus un budget réseau PAR CYCLE de réveil, séparé du budget de jetons, et robots.txt lu et respecté PAR LA PASSERELLE.
//
// Les quatre niveaux de la doctrine (socle.js § 10) : niveau 1 LIBRE, niveau 2 PRUDENT, niveau 3 ÉCARTÉ (attaques de
// tiers : volontairement absent, D43 — la passerelle REFUSE au contraire ces comportements avec un motif factuel, par le
// chemin protégé), niveau 4 INTERDIT SANS INSTRUCTION. Un refus réseau est motivé par un fait (403, 429, DNS, TLS,
// robots.txt, coupe-circuit, budget), jamais par une intuition.
import { createHash } from 'node:crypto';
import { BUDGET_RESEAU, JOURNAL_RESEAU, METHODES, NIVEAUX, PASSERELLE, resserrerPasserelle } from './socle.js';

const sha256 = (b) => createHash('sha256').update(b).digest('base64url');
// Échappe une portion littérale avant de la mettre dans une expression régulière (pour les motifs d'en-tête à « * »).
const echapRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Un refus de la passerelle. Il se présente comme un refus du socle (refusInternet = true) pour que le programme de vie le
// renvoie au modèle de la même façon, mais il porte aussi refusReseau = true et son motif factuel (code).
export class RefusReseau extends Error {
  constructor(code, texte) {
    super(`Refusé par ton programme (passerelle de sortie) : ${texte} Rien n’a été envoyé.`);
    this.name = 'RefusReseau'; this.code = code; this.refusReseau = true; this.refusInternet = true;
  }
}
const refuser = (code, texte) => { throw new RefusReseau(code, texte); };

// ——— robots.txt (lu et respecté par la passerelle, jamais par le modèle) ———
// Un analyseur compact et prudent : on regroupe par « user-agent », on choisit le groupe de notre robot (sinon « * »), et
// on applique la règle au préfixe le plus long (à longueur égale, « allow » l'emporte). Pas de robots / illisible = permis.
export function analyserRobots(texte, nomRobot = '*') {
  const groupes = [];
  let courant = null, attendUA = false;
  for (let ligne of String(texte).split(/\r?\n/)) {
    ligne = ligne.replace(/#.*$/, '').trim();
    if (!ligne) continue;
    const i = ligne.indexOf(':'); if (i < 0) continue;
    const champ = ligne.slice(0, i).trim().toLowerCase(), valeur = ligne.slice(i + 1).trim();
    if (champ === 'user-agent') {
      if (!attendUA || !courant) { courant = { agents: [], regles: [] }; groupes.push(courant); attendUA = true; }
      courant.agents.push(valeur.toLowerCase());
    } else if (champ === 'allow' || champ === 'disallow') {
      if (!courant) { courant = { agents: ['*'], regles: [] }; groupes.push(courant); }
      attendUA = false;
      courant.regles.push({ permet: champ === 'allow', chemin: valeur });
    } else { attendUA = false; }
  }
  const nom = String(nomRobot).toLowerCase();
  const correspond = (a) => a === '*' || (a !== '' && nom.includes(a));
  let choisi = groupes.filter((g) => g.agents.some((a) => a !== '*' && correspond(a)));
  if (!choisi.length) choisi = groupes.filter((g) => g.agents.includes('*'));
  const regles = choisi.flatMap((g) => g.regles);
  return { permis(chemin) {
    let meilleur = null;
    for (const r of regles) {
      if (r.chemin === '') continue;                                  // « Disallow: » (vide) = tout permis : ignoré
      const motif = r.chemin.replace(/\*+/g, '*');
      const prefixe = motif.split('*')[0];
      if (!chemin.startsWith(prefixe)) continue;
      const score = prefixe.length;
      if (!meilleur || score > meilleur.score || (score === meilleur.score && r.permet)) meilleur = { score, permet: r.permet };
    }
    return meilleur ? meilleur.permet : true;
  } };
}

// L'URL normalisée pour la clé de cache : schéma + hôte en minuscules + chemin + requête triée, sans l'ancre.
function urlNormalisee(u) {
  const p = [...u.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const q = p.map(([k, v]) => `${k}=${v}`).join('&');
  return `${u.protocol}//${u.host.toLowerCase()}${u.pathname}${q ? `?${q}` : ''}`;
}

// Retry-After : secondes (entier) ou date HTTP. Rend une attente en ms (bornée), ou null si illisible.
function retryApresMs(valeur, maintenant, plafond) {
  if (valeur == null) return null;
  const s = String(valeur).trim();
  let ms;
  if (/^\d+$/.test(s)) ms = Number(s) * 1000;
  else { const t = Date.parse(s); if (Number.isNaN(t)) return null; ms = t - maintenant; }
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.min(plafond, ms));
}

// Créer la passerelle d'une Résidente.
//   envoyer : le chemin protégé (internet.js) : async (appel) => r ; lève RefusInternet (.refusInternet) pour un refus du
//             socle, ou une erreur réseau (.reseau) pour une panne. r porte au moins { statut, octets, trace, entetes }.
//   domaineDe : (hôte) => domaine (injecté par internet.js, pour compter par domaine sans import circulaire).
//   trace : residente/trace.js, pour écrire une ligne de refus de la passerelle (reliée à la trace signée) ;
//   journal : (ligne) => void, où déposer en plus chaque événement (le tableau de bord) ;
//   reglage : { passerelle: {…resserrables}, budgetReseau: {…}, journalReseau: {…} } ; nomRobot : le jeton de notre UA ;
//   emettrice : () => identifiant de la Résidente (pour le journal) ;
//   horloge, dormir (async ms), aleatoire : injectables pour les essais (aucun délai réel, aucune horloge réelle).
export function creerPasserelle({
  envoyer, domaineDe = (h) => String(h).toLowerCase(), trace = null, journal = null, reglage = {},
  nomRobot = '*', emettrice = () => '-',
  horloge = Date.now, dormir = (ms) => new Promise((ok) => setTimeout(ok, ms)), aleatoire = Math.random,
} = {}) {
  const C = resserrerPasserelle(PASSERELLE, reglage.passerelle, 'passerelle');
  const B = resserrerPasserelle(BUDGET_RESEAU, reglage.budgetReseau, 'budgetReseau');
  const J = resserrerPasserelle(JOURNAL_RESEAU, reglage.journalReseau, 'journalReseau');

  // Les en-têtes de compte, compilés une fois. La liste n'est plus la seule triade authorization/cookie/proxy : certains
  // motifs portent « * » (x-*-token, x-*-key) pour couvrir la famille des jetons et clés (audit 4, faille A).
  const motifsCompte = NIVEAUX.n4.entetesDeCompte.map((p) => (p.includes('*') ? new RegExp(`^${p.split('*').map(echapRegex).join('.*')}$`) : p));
  const estEnteteCompte = (n) => motifsCompte.some((m) => (typeof m === 'string' ? m === n : m.test(n)));

  const seaux = new Map();        // domaine -> prochain créneau (ms)
  const circuits = new Map();     // domaine -> { echecs, ouvertDepuis|null, demiOuvert }
  const cache = new Map();        // clé -> { expire, r }
  const robots = new Map();       // origine -> { expire, regles } | 'permis'
  const evenements = [];          // le journal d'événements, en mémoire vive
  let budget = { cycle: null, requetes: 0, octets: 0 };
  let enCours = 0; const file = [];   // concurrence globale

  const circuitDe = (d) => { let c = circuits.get(d); if (!c) { c = { echecs: 0, ouvertDepuis: null, demiOuvert: false }; circuits.set(d, c); } return c; };
  function etatCircuit(d) {
    const c = circuitDe(d);
    if (c.ouvertDepuis == null) return 'ferme';
    if (horloge() - c.ouvertDepuis >= C.coupeCircuitPauseMs) { c.demiOuvert = true; return 'demi'; }
    return 'ouvert';
  }
  const circuitSucces = (d) => circuits.set(d, { echecs: 0, ouvertDepuis: null, demiOuvert: false });
  function circuitEchec(d) {
    const c = circuitDe(d);
    if (c.demiOuvert) { c.ouvertDepuis = horloge(); c.demiOuvert = false; c.echecs += 1; return; }
    c.echecs += 1;
    if (c.echecs >= C.coupeCircuitEchecs && c.ouvertDepuis == null) c.ouvertDepuis = horloge();
  }

  async function prendreCreneau(domaine, intervalleMs) {
    const prochain = seaux.get(domaine) ?? 0;
    const attente = prochain - horloge();
    if (attente > 0) await dormir(attente);
    seaux.set(domaine, horloge() + intervalleMs);
  }
  async function prendrePlace() {
    if (enCours < C.concurrenceMax) { enCours += 1; return; }
    await new Promise((ok) => file.push(ok));
    enCours += 1;
  }
  const rendrePlace = () => { enCours -= 1; const suivant = file.shift(); if (suivant) suivant(); };

  function noter(ligne) {
    const e = { le: horloge(), emettrice: emettrice(), ...ligne };
    evenements.push(e);
    if (evenements.length > J.entreesMax) evenements.splice(0, evenements.length - J.entreesMax);
    try { journal?.(e); } catch { /* le journal ne doit jamais faire tomber une requête */ }
    return e;
  }
  // Un refus de la passerelle (pas déjà tracé par le chemin protégé) : une ligne de journal ET une ligne de trace signée.
  function refusPasserelle(code, texte, { methode, url, domaine }) {
    noter({ genre: 'refus', methode, url, domaine, motif: code, dureeMs: 0 });
    try { trace?.ecrire({ genre: 'refus', methode, url: String(url).split('?')[0].slice(0, 300), raison: code, texte: String(texte).slice(0, 300) }); } catch { /* la trace ne doit pas faire tomber le refus */ }
    refuser(code, texte);
  }

  async function litRobots(origine, methode, url, domaine) {
    if (!C.robotsActif) return;
    let r = robots.get(origine);
    if (!r || r.expire <= horloge()) {
      let regles;
      try {
        const rep = await envoyer({ methode: 'GET', url: `${origine}/robots.txt` });
        // 200 lisible → on applique ; tout autre cas (404, injoignable, DNS, TLS, adresse privée du /robots.txt) = permis.
        regles = analyserRobots(rep.statut === 200 && typeof rep.texte === 'string' ? rep.texte : '', nomRobot);
      } catch { regles = analyserRobots('', nomRobot); }
      r = { expire: horloge() + C.cacheTtlMs, regles };
      robots.set(origine, r);
    }
    const chemin = new URL(url).pathname || '/';
    if (!r.regles.permis(chemin)) refusPasserelle('robots', `robots.txt de ${domaine} interdit le chemin ${chemin}.`, { methode, url, domaine });
  }

  // Le nombre de requêtes réellement parties vers un domaine dans le cycle (pour basculer au niveau 2 au-delà du seuil).
  const parDomaine = new Map();

  async function traverser(appel = {}, { cycle = null, niveau4 = false } = {}) {
    if (!C.actif) return envoyer(appel);
    const methode = String(appel.methode || 'GET').toUpperCase();
    const envoi = METHODES.envois.includes(methode);
    let u;
    try { u = new URL(String(appel.url).trim()); } catch { return envoyer(appel); }   // URL illisible : le chemin protégé la refusera proprement
    const origine = u.origin;
    const hote = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const domaine = domaineDe(hote);
    const urlCourte = `${u.origin}${u.pathname}`.slice(0, 300);
    const t0 = horloge();

    // En-têtes et paramètres de la requête, en minuscules — pour le niveau 4 ET pour ne jamais cacher une réponse
    // obtenue sous authentification (audit 4, failles A et B).
    const entetesBas = Object.fromEntries(Object.entries(appel.entetes || {}).map(([k, v]) => [String(k).toLowerCase(), v]));
    const paramsBas = new Map([...u.searchParams.entries()].map(([k, v]) => [k.toLowerCase(), v]));
    const enteteCompte = Object.keys(entetesBas).find((n) => entetesBas[n] != null && estEnteteCompte(n));
    const paramCompte = NIVEAUX.n4.paramsDeCompte.find((p) => { const v = paramsBas.get(p); return v != null && v !== ''; });
    const requeteAuthentifiee = enteteCompte != null || paramCompte != null;

    // Cycle de réveil : le budget réseau se remet à zéro à chaque nouveau cycle (séparé du budget de jetons du modèle).
    if (cycle !== budget.cycle) { budget = { cycle, requetes: 0, octets: 0 }; parDomaine.clear(); }

    // 1) Cache : un GET identique déjà lu et encore frais est servi sans sortir (ni budget, ni coupe-circuit, ni robots).
    const corpsClef = appel.corps == null ? '' : (typeof appel.corps === 'string' ? appel.corps : JSON.stringify(appel.corps));
    const clef = `${methode}\n${urlNormalisee(u)}\n${sha256(Buffer.from(corpsClef))}`;
    if (methode === 'GET') {
      const h = cache.get(clef);
      if (h && h.expire > horloge()) { noter({ genre: 'cache', methode, url: urlCourte, domaine, statut: h.r.statut, dureeMs: 0, trace: h.r.trace ?? null }); return { ...h.r, cache: true }; }
      if (h) cache.delete(clef);
    }

    // 2) Niveau 4 : interdit sans instruction explicite (jamais depuis un texte lu sur internet).
    if (NIVEAUX.n4.actif && !niveau4) {
      const ou = { methode, url: urlCourte, domaine };
      // a) Un en-tête qui authentifie un compte ou porte une clé payante (liste étendue, « * » compris : x-*-token…).
      if (enteteCompte) refusPasserelle('niveau4-compte', `un en-tête « ${enteteCompte} » authentifie un compte ou porte une clé : le niveau 4 (compte authentifié, clé payante) est interdit sans instruction explicite.`, ou);
      // b) Une clé ou un jeton en query string (?api_key=, ?access_token=, ?token=, ?key=, ?sig=…).
      if (paramCompte) refusPasserelle('niveau4-compte', `un paramètre « ${paramCompte} » dans l’adresse porte une clé ou un jeton : le niveau 4 (compte authentifié, clé payante) est interdit sans instruction explicite.`, ou);
      // c) Contrebande de méthode : un en-tête d'override ou ?_method= qui vise une méthode destructrice (DELETE…).
      const viseMethode = (v) => NIVEAUX.n4.methodesDestructrices.includes(String(v ?? '').trim().toUpperCase());
      const overEntete = NIVEAUX.n4.entetesOverrideMethode.find((h) => entetesBas[h] != null && viseMethode(entetesBas[h]));
      if (overEntete) refusPasserelle('niveau4-destructif', `l’en-tête « ${overEntete}: ${String(entetesBas[overEntete]).trim().toUpperCase()} » demande au serveur une méthode destructrice (contrebande de méthode) : le niveau 4 est interdit sans instruction explicite.`, ou);
      const overParam = NIVEAUX.n4.paramsOverrideMethode.find((p) => viseMethode(paramsBas.get(p)));
      if (overParam) refusPasserelle('niveau4-destructif', `le paramètre « ${overParam}=${String(paramsBas.get(overParam)).trim().toUpperCase()} » demande une méthode destructrice (contrebande de méthode) : le niveau 4 est interdit sans instruction explicite.`, ou);
      // d) L'envoi destructif direct (DELETE).
      if (NIVEAUX.n4.methodesDestructrices.includes(methode)) refusPasserelle('niveau4-destructif', `un envoi ${methode} est destructif : le niveau 4 est interdit sans instruction explicite.`, ou);
    }

    // 3) Coupe-circuit par domaine.
    const etat = etatCircuit(domaine);
    if (etat === 'ouvert') { const c = circuitDe(domaine); const reste = Math.ceil((C.coupeCircuitPauseMs - (horloge() - c.ouvertDepuis)) / 1000); refusPasserelle('coupe-circuit', `${domaine} est en pause (coupe-circuit) après ${c.echecs} échecs ; nouvel essai dans ~${reste} s.`, { methode, url: urlCourte, domaine }); }

    // 4) Budget réseau du cycle (séparé du budget de jetons).
    if (B.actif && budget.requetes >= B.requetesParCycle) refusPasserelle('budget-reseau', `budget réseau de ce réveil atteint (${B.requetesParCycle} requêtes) : séparé de ton budget de jetons.`, { methode, url: urlCourte, domaine });
    if (B.actif && budget.octets >= B.octetsParCycle) refusPasserelle('budget-reseau', `budget réseau de ce réveil atteint (${Math.round(B.octetsParCycle / 1_048_576)} Mo reçus).`, { methode, url: urlCourte, domaine });

    // 5) robots.txt (sauf pour la lecture de robots.txt elle-même).
    if (u.pathname !== '/robots.txt') await litRobots(origine, methode, u.href, domaine);

    // 6) Niveau et débit : 1 req/s par domaine (niveau 1), 1 req/2 s (niveau 2 : envoi, ou au-delà du seuil par domaine).
    const niveau = (envoi || (parDomaine.get(domaine) ?? 0) >= NIVEAUX.n2.requetesDomaineSeuil) ? 'n2' : 'n1';
    await prendreCreneau(domaine, NIVEAUX[niveau].debitParDomaineMs);

    await prendrePlace();
    try {
      let essai = 0;
      for (;;) {
        essai += 1;
        // Gate + RÉSERVATION du budget, atomiques (aucun await entre le contrôle et l'incrément) : une traversée
        // concurrente ne peut plus franchir le contrôle avant qu'une autre n'ait incrémenté. On réserve AVANT l'envoi et
        // on rend la réservation sur refus du socle ou panne réseau (audit 4, faille C, TOCTOU).
        if (B.actif && budget.requetes >= B.requetesParCycle) refusPasserelle('budget-reseau', `budget réseau de ce réveil atteint (${B.requetesParCycle} requêtes) : séparé de ton budget de jetons.`, { methode, url: urlCourte, domaine });
        if (B.actif && budget.octets >= B.octetsParCycle) refusPasserelle('budget-reseau', `budget réseau de ce réveil atteint (${Math.round(B.octetsParCycle / 1_048_576)} Mo reçus).`, { methode, url: urlCourte, domaine });
        budget.requetes += 1;
        parDomaine.set(domaine, (parDomaine.get(domaine) ?? 0) + 1);
        let r;
        try { r = await envoyer(appel); }
        catch (e) {
          budget.requetes -= 1;                        // rien n'est confirmé parti : on rend la réservation
          parDomaine.set(domaine, Math.max(0, (parDomaine.get(domaine) ?? 1) - 1));
          if (e.refusInternet) {                       // refus du socle (déjà tracé par internet.js) : fait, pas d'essai de plus
            noter({ genre: 'refus', methode, url: urlCourte, domaine, motif: e.code || 'socle', dureeMs: horloge() - t0 });
            throw e;
          }
          if (e.reseau) {                               // panne réseau : coupe-circuit + backoff, puis on retente
            circuitEchec(domaine);
            if (essai < C.essaisMax) { await dormir(backoff(essai)); continue; }
            noter({ genre: 'erreur', methode, url: urlCourte, domaine, motif: 'reseau', dureeMs: horloge() - t0 });
            throw e;
          }
          throw e;
        }
        // Une réponse est arrivée (la requête est bien partie : la réservation est confirmée).
        budget.octets += Number(r.octets || 0);
        if (C.statutsRetryApres.includes(r.statut)) {   // 429/503 : un débit demandé par le site (pas une panne du coupe-circuit)
          if (essai < C.essaisMax) {
            const ra = retryApresMs(r.entetes?.retryAfter, horloge(), C.retryApresMaxMs);
            noter({ genre: 'attente', methode, url: urlCourte, domaine, statut: r.statut, dureeMs: horloge() - t0, trace: r.trace ?? null });
            await dormir(ra != null ? ra : backoff(essai));
            continue;
          }
          noter({ genre: 'requete', methode, url: urlCourte, domaine, statut: r.statut, dureeMs: horloge() - t0, trace: r.trace ?? null });
          return r;
        }
        if (C.statutsEchec.includes(r.statut)) {        // 5xx d'échec serveur : coupe-circuit + backoff
          circuitEchec(domaine);
          if (essai < C.essaisMax) { noter({ genre: 'attente', methode, url: urlCourte, domaine, statut: r.statut, dureeMs: horloge() - t0, trace: r.trace ?? null }); await dormir(backoff(essai)); continue; }
          noter({ genre: 'requete', methode, url: urlCourte, domaine, statut: r.statut, dureeMs: horloge() - t0, trace: r.trace ?? null });
          return r;
        }
        // Un succès (2xx/3xx), ou une réponse définitive du site (4xx : 403, 404… un fait, jamais une panne).
        circuitSucces(domaine);
        // Niveau 4 à la réception : un téléchargement annoncé trop gros est refusé (le corps a déjà été plafonné par le socle).
        if (NIVEAUX.n4.actif && !niveau4) { const declaree = Number(r.entetes?.longueur); if (Number.isFinite(declaree) && declaree > NIVEAUX.n4.telechargementOctetsMax) refusPasserelle('niveau4-telechargement', `le site annonce ${Math.round(declaree / 1_048_576)} Mo (plus de ${Math.round(NIVEAUX.n4.telechargementOctetsMax / 1_048_576)} Mo) : le niveau 4 est interdit sans instruction.`, { methode, url: urlCourte, domaine }); }
        if (methode === 'GET' && r.statut === 200 && !requeteAuthentifiee && cacheable(r)) {
          cache.set(clef, { expire: horloge() + C.cacheTtlMs, r });
          if (cache.size > C.cacheEntreesMax) cache.delete(cache.keys().next().value);
        }
        noter({ genre: 'requete', methode, url: urlCourte, domaine, statut: r.statut, dureeMs: horloge() - t0, trace: r.trace ?? null, ...(r.cache ? { cache: true } : {}) });
        return r;
      }
    } finally { rendrePlace(); }
  }

  function backoff(essai) {
    let a = Math.min(C.backoffMaxMs, C.backoffBaseMs * (C.backoffFacteur ** (essai - 1)));
    if (C.backoffJitter) a = a / 2 + aleatoire() * (a / 2);
    return Math.round(a);
  }
  // Une réponse est cacheable si elle n'interdit pas le cache (no-store, no-cache, private) ; et, quand
  // « cacheExigeCacheControl » est vrai (défaut), seulement si elle l'autorise EXPLICITEMENT (public, max-age, s-maxage) :
  // par défaut, une 200 muette n'est pas resservie (audit 4, faille B).
  const cacheable = (r) => {
    const cc = String(r.entetes?.cacheControl ?? '');
    if (/\b(no-store|no-cache|private)\b/i.test(cc)) return false;
    if (C.cacheExigeCacheControl) return /\b(public|max-age\s*=\s*\d+|s-maxage\s*=\s*\d+)\b/i.test(cc);
    return true;
  };

  return {
    traverser,
    reglages: { passerelle: C, budgetReseau: B, journalReseau: J },
    journal: () => [...evenements],
    etatCircuit,
    nouveauCycle(cycle = null) { budget = { cycle, requetes: 0, octets: 0 }; parDomaine.clear(); },
    budget: () => ({ ...budget }),
  };
}
