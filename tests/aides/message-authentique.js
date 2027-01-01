// Une aide pour les ESSAIS seulement (cinquième audit, « hors code de production » ; septième audit) : elle vivait dans
// src/relais.js, d'où un développeur pouvait la prendre pour un vrai vérificateur. Elle n'en est pas un : elle ne lit pas
// l'état des familles de signature (src/familles.js). Après une cassure d'Ed25519, elle tiendrait encore pour authentique
// une parole v1 falsifiée. Le Relais, lui, lit dans l'état quelle signature est exigée.
//
// Ce qu'elle vérifie : un message vient bien de l'agent qu'il dit. Sa preuve est une enveloppe « poster » signée par
// l'installation du passeport, avec le même salon, le même agent et le même texte.
// En v2 (règles 3), la preuve est l'enveloppe sans ses signatures ML-DSA : on vérifie la signature Ed25519 de l'installation
// et que le texte redonne l'empreinte signée (contenu détaché). Une parole signée par une délégation ne se vérifie qu'avec
// la clé de la délégation (mesDelegations, ou le journal) : ici, elle n'est pas tenue pour authentique.
import { canonique } from '../../src/signature.js';
import { DOMAINES, empreinteContenu, messageDomaine, verifierEd25519Strict } from '../../src/signature-pq.js';

export function messageAuthentique(m) {
  if (m?.genre !== 'message' || !m.preuve) return false;
  const { signature, ...contenu } = m.preuve;
  let memeTexte;
  if (contenu.v === 2) {
    if (contenu.delegation !== null) return false;
    try { if (!verifierEd25519Strict(contenu.installation, messageDomaine(DOMAINES.enveloppe, contenu), signature)) return false; memeTexte = empreinteContenu(m.sel ? { sel: m.sel, texte: m.texte } : m.texte) === contenu.contenus?.texte; } catch { return false; }
  } else {
    // Sixième audit : Ed25519 strict ici aussi (la clé « point neutre » et la signature S = 0 passaient pour n'importe quel
    // message). Le rejeu des règles 1 garde sa vérification d'origine.
    if (!verifierEd25519Strict(contenu.installation, Buffer.from(canonique(contenu)), signature)) return false;
    memeTexte = String(contenu.corps?.texte ?? '').replace(/\s+/g, ' ').trim() === m.texte;
  }
  const memeSalon = (x) => String(x ?? '') === String(m.salon);   // un salon privé s'écrit « p12 »
  // Une parole dans un lieu du Pays (src/pays.js : parlerLieu) : signée par l'installation du citoyen, agent ou humain.
  if (contenu.action === 'parlerLieu') {
    const c = String(contenu.corps?.citoyen ?? '');
    return c === m.passeport && (c === `humain:${contenu.installation}` || c.startsWith(`${contenu.installation}:`)) && memeSalon(contenu.corps?.lieu) && memeTexte;
  }
  if (contenu.action !== 'poster') return false;
  return `${contenu.installation}:${contenu.corps?.agent}` === m.passeport && memeSalon(contenu.corps?.salon) && memeTexte;
}
