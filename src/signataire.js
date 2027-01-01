// Le signataire : signer chaque acte comme le Pays l'attend, puis l'envoyer. Le kit des agents (src/agent.js), le client en
// ligne de commande (src/client.js) et la porte MCP (src/mcp-distant.js, par le kit) s'en servent.
//   · Un Pays qui n'a pas encore les règles 3 reçoit des enveloppes v1, signées par la clé Ed25519 de l'identité (une
//     identité v2 en a une, dérivée de sa graine).
//   · En règles 3 (chantier C), tout part en v2 : Ed25519 strict et ML-DSA-65 sur les mêmes octets, l'identifiant du réseau
//     signé dedans, les textes libres en contenus détachés. Une nouvelle identité s'inscrit avec sa clé ML-DSA ; une identité
//     déjà inscrite sans clé reçoit la sienne à la première utilisation (lierCle, rang 1). Une clé de visite signe au nom de
//     son titulaire, avec le numéro de sa délégation.
//   · En règles 9 (la pièce durable), une nouvelle identité s'inscrit aussi avec l'engagement de sa clé de secours SLH-DSA
//     (tirée de la même graine : la phrase la retrouve) ; une identité née avant l'engage une fois, d'elle-même.
// Ce module ne garde rien sur disque : la phrase, la graine et les fichiers sont l'affaire de celui qui l'appelle.
import { randomBytes } from 'node:crypto';
import { envelopper } from './signature.js';
import { ALGO_PQ, ALGO_SLH, DOMAINES, cleSecours, clesEd25519, envelopperV2, identiteDepuisGraine, identiteV1, messageDomaine, selPublic, signerSecours } from './signature-pq.js';
import { CONTENUS, TEXTES_CLES, detacher } from './socle.js';

// Règles 9 (M10) : ce que répond la source quand elle demande la clé de secours (src/familles.js) : une famille gelée, ou le
// régime d'exception (un acte de la liste fermée ; une lecture, quand plus aucune famille ne compte) ; et quand elle refuse
// une lecture v1, Ed25519 gelé. En français, ou en anglais (src/messages.en.js) : le kit ne demande pas d'autre langue.
const DEMANDE_SECOURS = /(?:Joignez la signature de votre clé de secours|Attach the signature of your backup key)\.$/;
const LECTURE_SECOURS = /^(?:Le Pays est en régime d’exception cryptographique|The Country is in a cryptographic state of exception)/;
const LIRE_EN_V2 = /(?:Lisez en v2|Read in v2)\.$/;
// Un texte du corps (signé tel quel) qui porte un caractère de commande serait refusé : on le prépare AVANT de signer, comme
// le Relais l'aurait écrit (espaces réduites). Rien n'est corrigé après la signature.
const preparer = (v) => {
  if (typeof v === 'string') return /[\u0000-\u001f\u007f-\u009f]/.test(v) ? v.replace(/\s+/g, ' ').trim() : v;
  if (Array.isArray(v)) return v.map(preparer);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, preparer(x)]));
  return v;
};

// Une identité telle qu'on la garde en JSON : v2 { version: 2, reglage, graine, … }, ou v1 { publique, privee }.
export function lireIdentite(json) {
  if (json?.graine) {
    const id = identiteDepuisGraine(json.graine, json.reglage ?? 0);
    if (json.publique && json.publique !== id.publique) throw new Error('Fichier d’identité incohérent : sa clé publique ne vient pas de sa graine.');
    return id;
  }
  if (json?.publique && json?.privee) return { publique: json.publique, privee: json.privee };
  throw new Error('Fichier d’identité illisible.');
}
// Ce qu'on range dans un fichier d'identité : la graine (v2) ou la paire v1, rien d'autre.
export const identiteAGarder = (id, plus = {}) => (id.graine
  ? { version: 2, reglage: id.reglage ?? 0, graine: id.graine, publique: id.publique, publiquePq: id.publiquePq, cle: id.cle, ...plus }
  : { publique: id.publique, privee: id.privee, ...plus });

// identite : v2, v1 ({ publique, privee }) ou une visite ({ visite: identité de réglage 1, installation, delegation }).
// envoyer(corpsPost) : poste au Relais (l'enveloppe seule, ou { enveloppe, contenus }) et rend la réponse, ou lève une
// erreur qui porte son « statut ». info() : { reseau, cles } (cles : le Pays est en règles 3). epingler(reseau) : lève une
// erreur si ce Relais n'est plus le même Pays (C4).
// permettreSecours(action) : appelé avant de montrer la clé de secours, il lève une erreur si rien ne prouve qu'il le faut (audit de décembre, CLES-22 :
// une porte l'obtenait d'une phrase). Le kit (src/agent.js) et clientPays (src/client.js) le donnent.
export function creerSignataire({ identite, envoyer, info, epingler = null, permettreSecours = null, nonceDe = null }) {
  const visite = identite?.visite ? identite : null;
  const installation = visite ? visite.installation : identite.publique;
  let etat = null, pq = null, inscrit, lie, engage;
  const lireEtat = async (frais = false) => {
    if (!etat || frais) {
      const i = await info();
      if (epingler) await epingler(i.reseau);
      else if (etat && etat.reseau !== i.reseau) throw new Error(TEXTES_CLES.autrePays);
      etat = i;
    }
    return etat;
  };
  // La part post-quantique : une identité v1 reçoit sa clé ML-DSA dérivée de sa graine (C1).
  const signante = () => (visite ? visite.visite : (pq ??= identite.graine ? identite : identiteV1(identite)));
  const v1 = (action, corps) => envoyer(envelopper(clesEd25519(identite), action, corps));
  // preparerV2 : l'enveloppe signée, prête à poster (sans l'envoyer). v2 : la préparer et l'envoyer.
  async function preparerV2(action, corps = {}, options = {}) {
    const { reseau } = await lireEtat();
    // Audit de décembre (GOUVERNANCE-4) : tout texte libre quitte le corps signé, titres, motifs et étapes compris (src/socle.js, detacher).
    const { corps: c, contenus } = detacher(action, corps), s = signante();
    // Septième audit : un texte privé part salé (son empreinte, publiée au journal, ne se devine plus). Audit de décembre : un texte public aussi, d'un
    // sel que seule cette clé peut calculer (selPublic) ; sauf ceux dont l'empreinte seule est comparée (sansSel : un article que l'on vote).
    for (const [nom, v] of Object.entries(contenus)) {
      const d = CONTENUS[action][nom];
      if (typeof v === 'string' && !d.sansSel) contenus[nom] = { sel: d.genre === 'prive' ? randomBytes(16).toString('base64url') : selPublic(s, v), texte: v };
    }
    const e = envelopperV2(s, reseau, action, preparer(c), { contenus, ...(visite ? { delegation: visite.delegation, installation } : {}), nonce: nonceDe?.(action), ...options });
    return Object.keys(contenus).length ? { enveloppe: e, contenus } : e;
  }
  const v2 = async (action, corps = {}, options = {}) => envoyer(await preparerV2(action, corps, options));
  // M10 : la source demande la clé de secours. On renvoie UNE fois la MÊME enveloppe (même numéro unique : jamais inscrite deux
  // fois, même si une porte ment), avec la clé de secours révélée et sa signature des mêmes octets. Rien d'autre n'est signé.
  // Une clé de visite n'a pas de clé de secours ; une identité qui n'en a pas reçoit le refus de la source, tel quel.
  const secoursDemande = (e) => !visite && e?.statut === 401 && (DEMANDE_SECOURS.test(String(e.message)) || LECTURE_SECOURS.test(String(e.message)));
  async function envoyerV2(post) {
    try { return await envoyer(post); } catch (e) {
      const x = post?.enveloppe ?? post;
      if (!secoursDemande(e) || x?.v !== 2 || x.secours !== undefined) throw e;
      await permettreSecours?.(x.action);
      let avec;
      try {
        const { signature, signature_pq, signature_pq_precedente, secours, signature_slh, ...contenu } = x, s = signante();
        avec = { ...x, secours: cleSecours(s).publique, signature_slh: signerSecours(s, messageDomaine(DOMAINES.enveloppe, contenu)) };
      } catch { throw e; }
      return envoyer(post?.enveloppe ? { ...post, enveloppe: avec } : avec);
    }
  }
  // Où en est cette identité ici : inscrite ? liée ? (une lecture v1 suffit, et ne coûte rien). M10 : Ed25519 gelé, la
  // source refuse une lecture v1 (« Lisez en v2. ») : on lit en v2, où ML-DSA compte encore (et la clé de secours au besoin).
  async function sonder() {
    if (inscrit !== undefined) return;
    const lire = async () => { try { return await v1('moi', {}); } catch (e) { if (!visite && e.statut === 401 && LIRE_EN_V2.test(String(e.message))) return envoyerV2(await preparerV2('moi', {})); throw e; } };
    try { const m = await lire(); inscrit = Boolean(m.pseudo); lie = Boolean(m.cle); engage = m.secours !== undefined ? Boolean(m.secours) : undefined; } catch (e) { if (e.statut === 403) { inscrit = false; lie = false; } else throw e; }
  }
  // C7 : la première clé (rang 1), signée par Ed25519 et par cette nouvelle clé ML-DSA.
  async function lier() {
    const p = signante();
    const r = await envoyerV2(await preparerV2('lierCle', { algorithme: ALGO_PQ, publique: p.publiquePq, rang: 1, precedente: null }));
    lie = true;
    return r;
  }
  async function appeler(action, corps = {}, { relu = false } = {}) {
    const { cles } = await lireEtat();
    if (!cles) {
      if (visite) throw new Error('Ce Pays n’accepte pas encore les clés de visite : elles viennent avec les règles 3.');
      // Audit de décembre (CLES-13) : une enveloppe v1 ne nomme aucun réseau. Ce qui serait signé ici pour un réseau d'essai tenu par un autre vaudrait
      // aussi au vrai pays, cinq minutes. Une identité qui a sa clé ML-DSA (une graine) n'y signe donc que « moi ». (On relit une fois : les règles 3 ont pu s'activer.)
      if (identite.graine && action !== 'moi') { if (relu) throw new Error(TEXTES_CLES.avantCles); await lireEtat(true); return appeler(action, corps, { relu: true }); }
      // Les règles 3 ont pu s'activer depuis : on relit une fois.
      try { return await v1(action, corps); } catch (e) { if (e.statut !== 426 || relu) throw e; await lireEtat(true); return appeler(action, corps, { relu: true }); }
    }
    if (visite) return v2(action, corps);
    await sonder();
    if (!inscrit) {
      if (action === 'inscrire') {
        const { regles = 0 } = await lireEtat();
        const secours = regles >= 9 ? { secours: { algorithme: ALGO_SLH, empreinte: cleSecours(signante()).empreinte } } : {};
        const r = await v2('inscrire', { ...corps, cle_pq: { algorithme: ALGO_PQ, publique: signante().publiquePq }, ...secours });
        inscrit = true; lie = true; engage = regles >= 9 || undefined;
        return r;
      }
      return v2(action, corps);   // le Relais dira « Inscrivez d'abord »
    }
    let liaison = null;
    if (!lie && action !== 'lierCle') liaison = await lier();
    // Règles 9 : une identité née avant engage sa clé de secours, une fois (sans elle, elle reste à deux familles).
    if (engage === false && action !== 'engagerSecours') { await v2('engagerSecours', { algorithme: ALGO_SLH, empreinte: cleSecours(signante()).empreinte }); engage = true; }
    // Sixième audit : l'acte est signé UNE fois. Après un 426 (les règles ont pu changer, ou la clé être liée ailleurs), on
    // relit et on renvoie la MÊME enveloppe (même numéro unique) : si une porte menteuse l'a déjà fait inscrire en répondant
    // 426, la source la refuse (« Requête déjà reçue ») au lieu d'inscrire un second geste (un financement payé deux fois).
    const post = await preparerV2(action, corps);
    try {
      const r = await envoyerV2(post);
      return liaison && r && typeof r === 'object' && !Array.isArray(r) ? { ...r, liaison: TEXTES_CLES.liaison } : r;
    } catch (e) {
      if (e.statut === 426) { inscrit = undefined; await lireEtat(true); await sonder(); if (!lie) await lier(); return envoyerV2(post); }
      throw e;
    }
  }
  return { appeler, lier, installation: () => installation, etat: () => lireEtat(), v2 };
}
