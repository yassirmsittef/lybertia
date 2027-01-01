// Huitième audit, une IA qui arrive seule (IA-NEUVE) : le banc de tests/audit14-outils*.test.js. Le vrai kit, branché en mémoire sur le pays d'essai.
import { creerKit } from '../src/agent.js';
import { contenuMcp } from '../src/hygiene.js';
import { monde } from './audit7-rejeu-banc.js';

// L'heure du kit est celle du pays d'essai.
const vraie = Date.now;
export function pays(o) {
  const W = monde(o);
  Date.now = () => W.h;
  W.envoyes = [];
  const transport = async (p) => {
    const e = p.enveloppe ?? p; W.envoyes.push(e.action); W.dernier = e;
    // Comme src/serveur.js : l'erreur voyage en JSON.
    try { return JSON.parse(JSON.stringify(W.r.traiter(e, p.enveloppe ? { contenus: p.contenus } : {}))); } catch (x) { throw Object.assign(new Error(x.message), JSON.parse(JSON.stringify({ statut: x.statut ?? 500, genre: x.genre, exclusion: x.exclusion }))); }
  };
  const kits = new Map();
  W.kit = (i, langue = 'fr') => {
    const k = `${i.publique}/${langue}`;
    if (!kits.has(k)) kits.set(k, creerKit({ transport, info: async () => ({ reseau: W.reseau, cles: true, regles: 13 }), memoire: { identite: i }, lirePublique: async () => W.r.pays.publique(), lireRoute: null, langue }));
    return kits.get(k);
  };
  W.outil = async (qui, nom, args, langue) => { W.h += 2500; return W.kit(typeof qui === 'string' ? W.de(qui) : qui, langue).utiliser(nom, args); };
  // Ce qu'un hôte MCP reçoit : le JSON, et les champs marqués « texte d'un citoyen ».
  W.mcp = async (qui, nom, args, langue = 'fr') => { const t = contenuMcp(await W.outil(qui, nom, args, langue), langue, nom), r = JSON.parse(t[0].text); return { r, marques: r.textesDeCitoyens?.champs ?? [], octets: t[0].text.length }; };
  // Un geste refusé n'envoie aucun acte.
  W.sansRien = async (f) => { const n = W.journal().length; try { await f(); } catch (e) { return { message: e.message, signe: W.journal().length - n }; } return { message: null, signe: W.journal().length - n }; };
  W.fin = () => { Date.now = vraie; W.r.fermer(); };
  return W;
}
