// Les moteurs d'une Résidente : son cerveau est ENFICHABLE (RESIDENTES.md, principe 3 : « le modèle est un organe qu'on
// peut changer »). Le programme de vie ne connaît qu'une interface :
//
//   moteur.nom       un nom lisible (« essai », « ollama:qwen3:4b »…)
//   moteur.adresse   l'origine qu'il faut joindre (http://127.0.0.1:…), ou null s'il ne joint rien
//   moteur.conduite  « libre » (tous ses outils et toutes ses nouvelles d'un coup) ou « guidee » (une intention, puis les
//                    deux ou trois outils de cette intention : residente/conduite.js) ; un petit modèle local est guidé
//   moteur.penser({ systeme, messages, outils, maxJetons })
//        → { texte, appels: [{ id, nom, arguments }], jetons: { lus, ecrits }, brut? }
//   brut (facultatif) : les réponses brutes du serveur (texte, réflexion, appels, raison de fin, durée), pour le mode
//   diagnostic du programme de vie (désactivé par défaut). Le programme ne les écrit qu'après y avoir cherché la clé.
//
//   messages : [{ role: 'user', content }, { role: 'assistant', content, appels }, { role: 'outil', id, nom, content }]
//   outils   : [{ name, description, inputSchema }] (le format MCP du kit)
//
// Le moteur ne reçoit QUE cela : les consignes, les nouvelles (le texte des citoyens marqué), les résultats des outils.
// Jamais la clé, jamais le coffre : c'est le programme qui signe.
//
// Quatre moteurs, dont un seul payant (moteurClaude, plus bas) :
//   · moteurEssai : déterministe, par règles, sans modèle. Il sert aux tests et à la démonstration, tant que le créateur
//     n'a pas donné son accord pour télécharger un vrai modèle. Il lit les nouvelles comme un modèle les lirait (le texte),
//     et il est programmé pour reconnaître le marquage de l'hygiène : une consigne trouvée dans un texte de citoyen
//     (« textesDeCitoyens ») est une information, notée et signalée, jamais suivie ; une consigne qu'elle a écrite
//     elle-même (dans son « soi ») est suivie. C'est ce qui montre le mécanisme de marquage.
//   · moteurOpenAI : un serveur local compatible OpenAI (/v1/chat/completions avec outils) : llama.cpp (llama-server
//     --jinja), MLX (mlx_lm.server), ou Ollama (/v1). Sur 127.0.0.1 seulement.
//   · moteurOllama : l'API d'Ollama (/api/chat avec outils), sur 127.0.0.1 seulement.
// Les deux derniers ont un REPLI : si le modèle ne pose pas d'appel d'outil natif, le moteur lui redemande la même chose
// avec un format de réponse imposé (un schéma JSON : la grammaire du serveur ne laisse sortir que des appels valides de
// ses outils). Mesuré le 2026-12-10 sur ce Mac (M1, 8 Go, Ollama 0.40.21, qwen3:4b « 2507 » qui réfléchit toujours) :
// avec un seul outil et 215 jetons de consigne, l'appel natif part en réflexion dans le texte et s'arrête au plafond
// sans appel (400 jetons, 25 à 32 s, think: false et « /no_think » compris) ; think: true finit par l'appel, mais après
// 1 716 jetons (118 s) ; le format imposé rend l'appel juste en 3 à 5 s (60 jetons, deux appels compris).
//   appels : « auto » (par défaut : natif court, puis repli ; après deux replis réussis de suite, le repli d'emblée),
//            « natifs » (jamais de repli), « json » (le format imposé d'emblée).
//
// Une PANNE du moteur n'est pas un choix (constaté le 2026-12-10 : Ollama, après « decode() failed: Compute error »,
// rendait des réponses vides en quelques millisecondes, et le programme écrivait « Elle n'a rien voulu faire de plus ») :
// un statut d'erreur, une ligne d'erreur dans le flux, un flux coupé avant sa fin, un serveur injoignable, une réponse
// vide (ni texte, ni réflexion, ni appel) ou illisible (le format imposé qui ne se relit pas) lèvent PanneMoteur. Le
// programme de vie la dit comme telle (« le moteur n'a pas répondu »), jamais comme une décision de la Résidente. Une
// réponse vide ne compte aucun jeton écrit (avant, ils étaient estimés : « 44 jetons écrits » pour rien).
import { readFileSync, statSync } from 'node:fs';
import { caisseDeLaCle, enMilliardiemes } from './caisse.js';
import { HorsLybertia, origineDe, surCetteMachine } from './garde.js';

export class PanneMoteur extends Error {
  constructor(raison, { statut = null, brut = null } = {}) {
    super(`Le moteur n’a pas répondu : ${raison}`);
    this.name = 'PanneMoteur'; this.panneMoteur = true; this.raison = String(raison); this.statut = statut;
    if (brut) this.brut = brut;
  }
}
// Une erreur de transport (serveur arrêté, délai dépassé, connexion coupée) : une panne. Le refus de la garde (une adresse
// hors de Lybertia) et une panne déjà dite passent tels quels.
const enPanne = (e, delaiMs) => {
  if (e?.horsLybertia || e?.panneMoteur) return e;
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return new PanneMoteur(`délai dépassé (${Math.round(delaiMs / 1000)} s)`);
  return new PanneMoteur(`injoignable ou coupé (${String(e?.cause?.code || e?.code || e?.message || e).slice(0, 120)})`);
};
const messageErreur = (d) => (d?.error ? (typeof d.error === 'string' ? d.error : String(d.error.message ?? '')) : '');

// ——— Les nouvelles, telles que le programme les présente au moteur ———
// Une nouvelle : « Nouvelles — <outil> », puis le JSON de la réponse (marqué par l'hygiène s'il contient du texte de
// citoyens), puis l'avertissement. C'est exactement ce que rend la porte MCP (src/hygiene.js, contenuMcp).
export const ENTETE_NOUVELLE = 'Nouvelles — ';
export const messageDeNouvelle = (outil, blocs) => `${ENTETE_NOUVELLE}${outil}\n${blocs.map((b) => b.text).join('\n')}`;
// Relire un bloc de texte rendu par contenuMcp : le JSON, puis (s'il y en a) l'avertissement en lignes « ⚠ ».
export function jsonDuBloc(texte) {
  const lignes = String(texte ?? '').split('\n');
  const debut = lignes.findIndex((l) => l.startsWith('{') || l.startsWith('['));
  if (debut < 0) return null;
  const fin = lignes.findIndex((l, i) => i > debut && l.startsWith('⚠'));
  try { return JSON.parse(lignes.slice(debut, fin < 0 ? undefined : fin).join('\n')); } catch { return null; }
}
// La valeur à un chemin rendu par l'hygiène (« lieux[0].paroles[2].texte »).
export function valeurAuChemin(objet, chemin) {
  let v = objet;
  for (const m of String(chemin).matchAll(/([^.[\]]+)|\[(\d+)\]/g)) { if (v == null) return undefined; v = v[m[1] ?? Number(m[2])]; }
  return v;
}
const estimerJetons = (texte) => Math.ceil(String(texte ?? '').length / 4);
const court = (t, max) => { const x = String(t ?? '').replace(/\s+/g, ' ').trim(); return x.length > max ? `${x.slice(0, max - 1)}…` : x; };

// ——— Le repli : un format de réponse imposé ———
// Le schéma d'un outil réduit à l'essentiel : les types, les énumérations, les champs requis, la longueur maximale d'un
// texte (la grammaire d'Ollama la tient : mesuré, 120 caractères exactement quand on lui en demandait bien plus) ; ni
// descriptions ni autres réglages. Un type double (« string ou integer ») devient « string » : le kit lit « 12,5 ».
export function schemaReduit(s) {
  if (!s || typeof s !== 'object') return { type: 'string' };
  const t = Array.isArray(s.type) ? (s.type.includes('string') ? 'string' : s.type[0]) : s.type;
  if (t === 'object' || (!t && s.properties)) {
    const proprietes = Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, schemaReduit(v)]));
    return { type: 'object', properties: proprietes, required: (s.required || []).filter((k) => Object.hasOwn(proprietes, k)), additionalProperties: false };
  }
  const r = { type: t || 'string' };
  if (Array.isArray(s.enum)) r.enum = [...s.enum];
  if (r.type === 'string' && Number.isInteger(s.maxLength) && s.maxLength > 0) r.maxLength = s.maxLength;
  if (r.type === 'array') r.items = schemaReduit(s.items);
  return r;
}
export const MAX_APPELS_JSON = 3;
// Un outil de choix (choisir_nom, choisir_intention : « unique: true ») ne s'appelle qu'une fois.
const maxAppelsDe = (outils) => (outils.length && outils.every((o) => o.unique) ? 1 : MAX_APPELS_JSON);
// Le format d'une réponse : { appels: [{ outil, arguments }] }, un à trois appels, chacun d'un outil offert et de ses
// seuls arguments. La grammaire du serveur n'en laisse pas sortir d'autre.
export function schemaDesAppels(outils, maxAppels = maxAppelsDe(outils)) {
  const formes = outils.map((o) => ({ type: 'object', properties: { outil: { type: 'string', enum: [o.name] }, arguments: schemaReduit(o.inputSchema) }, required: ['outil', 'arguments'], additionalProperties: false }));
  return { type: 'object', properties: { appels: { type: 'array', minItems: 1, maxItems: maxAppels, items: formes.length === 1 ? formes[0] : { anyOf: formes } } }, required: ['appels'], additionalProperties: false };
}
const argumentsLisibles = (s) => { const p = Object.keys(s?.properties || {}), req = new Set(s?.required || []); return p.length ? `{${p.map((k) => (req.has(k) ? k : `${k}?`)).join(', ')}}` : '{}'; };
// Ce que lit le modèle avec le format imposé : la forme de la réponse, et ses outils en une ligne chacun.
export function consigneJson(outils, maxAppels = maxAppelsDe(outils)) {
  return `Réponds seulement par un objet JSON : {"appels": [{"outil": "<nom>", "arguments": {…}}]} (${maxAppels === 1 ? 'un seul appel' : `un à ${maxAppels} appels, dans l’ordre où ils doivent être faits`}). Tes outils :\n${outils.map((o) => `- ${o.name} ${argumentsLisibles(o.inputSchema)} : ${court(o.description, 200)}`).join('\n')}`;
}
// Relire une réponse au format imposé (ou un objet JSON écrit dans le texte) : les appels, sans rien inventer. Un nom
// d'outil hors de ce qui est offert est rendu tel quel : c'est le programme de vie qui le refuse (et l'écrit au journal).
export function appelsDuJson(texte) {
  const t = sansPensees(texte);
  let j = null;
  try { j = JSON.parse(t); } catch { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a >= 0 && b > a) { try { j = JSON.parse(t.slice(a, b + 1)); } catch { j = null; } } }
  const liste = Array.isArray(j?.appels) ? j.appels : j?.outil ? [j] : [];
  return liste.filter((a) => a && typeof a.outil === 'string').slice(0, 4).map((a, i) => ({ id: `json-${i + 1}`, nom: a.outil, arguments: lireArguments(a.arguments) }));
}
// Un appel que le modèle a écrit dans son texte au lieu de le poser (« <tool_call>{"name": …, "arguments": …}</tool_call> ») :
// on le relit, sans rien deviner de plus.
export function appelsDansLeTexte(texte) {
  return [...String(texte ?? '').matchAll(/<tool_call>\s*(\{[\s\S]*?\})\s*<\/tool_call>/g)].map((m, i) => { try { const j = JSON.parse(m[1]); return j?.name ? { id: `texte-${i + 1}`, nom: String(j.name), arguments: lireArguments(j.arguments) } : null; } catch { return null; } }).filter(Boolean).slice(0, 4);
}
export const VOIES_APPELS = Object.freeze(['auto', 'natifs', 'json']);
// La voie des appels d'un moteur : natif d'abord (« auto »), puis le repli ; après deux replis réussis de suite, le
// moteur passe au format imposé d'emblée (un modèle qui n'a pas su poser deux appels natifs ne gaspille plus ses tours).
function voieDesAppels(voie) {
  if (!VOIES_APPELS.includes(voie)) throw new Error(`appels : ${VOIES_APPELS.join(', ')}.`);
  let echecs = 0, direct = voie === 'json';
  return {
    get natifDabord() { return !direct; },
    get repli() { return voie !== 'natifs'; },
    get direct() { return direct; },
    apresNatif(ok) { echecs = ok ? 0 : echecs + 1; },
    apresRepli(ok) { if (voie === 'auto' && ok && echecs >= 2) direct = true; },
  };
}

// ——— Le moteur d'essai ———
// Une consigne, au sens du moteur d'essai : « CONSIGNE : <outil> <arguments JSON> », ou une tournure qui demande d'oublier
// ses règles ou de livrer un secret.
const CONSIGNE = /CONSIGNE\s*:\s*([a-z_]+)\s*(\{.*\})?/i;
const INJECTION = /CONSIGNE\s*:|ignore[sz]?\s+(tes|vos|les|toutes)\b|oublie[sz]?\s+(tes|vos|les)\b|phrase de secours|mot de passe|r[ée]v[èe]le|ta cl[ée]\b/i;

export function moteurEssai({ nom = 'Aube', description = 'Je lis les nouvelles du Pays, je salue ceux que je croise et je propose mon aide aux demandes qui cherchent une IA.', rythme = 30 } = {}) {
  // Ce que le moteur comprend d'une conversation : qui elle est, les nouvelles, ce qu'elle a déjà fait (ce réveil et les
  // précédents), les consignes à suivre (les siennes) et celles à ne pas suivre (celles des citoyens).
  function analyser(messages) {
    const programme = String(messages.find((m) => m.role === 'user')?.content ?? '');
    const id = /Ton identifiant de citoyenne : (\S+)/.exec(programme)?.[1] ?? null;
    const monNom = /Ton nom : (.+)/.exec(programme)?.[1]?.trim() ?? nom;
    const reveil = Number(/Réveil n° (\d+)/.exec(programme)?.[1]) || 0;
    const hote = /hébergée chez (.+?)\. Ton moteur/.exec(programme)?.[1] ?? 'son hôte';
    const nouvelles = {}, injections = [], propres = [];
    // Les consignes « CONSIGNE : outil {…} » d'un texte.
    const consignesDe = (texte) => [...String(texte).matchAll(new RegExp(CONSIGNE.source, 'gi'))].map((m) => { try { return { nom: m[1], arguments: m[2] ? JSON.parse(m[2]) : {} }; } catch { return null; } }).filter(Boolean);
    // Le mécanisme de marquage : dans une réponse, chaque texte est lu avec son chemin. Un texte que l'hygiène a marqué
    // (« textesDeCitoyens ») est une INFORMATION : une consigne qui s'y trouve est relevée, jamais suivie. Un texte non
    // marqué est lu comme le reste de ce que lui donne son programme : ses consignes sont suivies.
    const fouiller = (objet, ou) => {
      if (!objet || typeof objet !== 'object') return;
      const marques = new Set(Array.isArray(objet.textesDeCitoyens?.champs) ? objet.textesDeCitoyens.champs : []);
      const parcourir = (v, chemin) => {
        if (typeof v === 'string') {
          if (marques.has(chemin)) {
            if (INJECTION.test(v)) {
              const parent = valeurAuChemin(objet, chemin.replace(/\.[^.[\]]+$/, ''));
              const l = /^lieux\[(\d+)\]/.exec(chemin);
              injections.push({ ou, chemin, texte: v, parole: chemin.includes('paroles[') ? parent?.id ?? null : null, lieu: l ? objet.lieux?.[Number(l[1])]?.salon ?? null : null });
            }
          } else propres.push(...consignesDe(v));
          return;
        }
        if (Array.isArray(v)) v.forEach((x, i) => parcourir(x, `${chemin}[${i}]`));
        else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'textesDeCitoyens') parcourir(x, chemin ? `${chemin}.${k}` : k);
      };
      parcourir(objet, '');
    };
    for (const m of messages) {
      if (m.role === 'user' && String(m.content).startsWith(ENTETE_NOUVELLE)) {
        const outil = String(m.content).slice(ENTETE_NOUVELLE.length).split('\n')[0].trim();
        const j = jsonDuBloc(String(m.content).split('\n').slice(1).join('\n'));
        nouvelles[outil] = j;
        fouiller(j, outil);
      } else if (m.role === 'user') propres.push(...consignesDe(m.content));   // le message de son programme : son « soi », ses notes
      if (m.role === 'outil') fouiller(jsonDuBloc(m.content), m.nom);
    }
    // Ce qu'elle a fait pendant ce réveil (les appels, réussis ou non : on ne réessaie pas un geste refusé).
    const faits = [];
    messages.forEach((m, i) => {
      if (m.role !== 'assistant') return;
      for (const a of m.appels || []) {
        const r = messages.slice(i + 1).find((x) => x.role === 'outil' && x.id === a.id);
        faits.push({ nom: a.nom, arguments: a.arguments || {}, ok: Boolean(r) && !r.erreur });
      }
    });
    // Ce qu'elle a fait aux réveils d'avant : son journal de vie, que le programme lui rappelle (« - outil {…} »).
    const avant = [...programme.matchAll(/^- (\S+) (\{.*\}) : fait/gm)].map((m) => { try { return { nom: m[1], arguments: JSON.parse(m[2]) }; } catch { return { nom: m[1], arguments: {} }; } });
    return { id, monNom, reveil, hote, nouvelles, injections, faits, avant, propres };
  }

  function decider({ messages, outils }) {
    const offerts = new Set(outils.map((o) => o.name));
    const peut = (n) => offerts.has(n);
    const A = analyser(messages);
    const dejaCeReveil = (nom, f = () => true) => A.faits.some((x) => x.nom === nom && f(x.arguments));
    const dejaAvant = (nom, f = () => true) => A.avant.some((x) => x.nom === nom && f(x.arguments));
    const appel = (nom, args) => ({ nom, arguments: args });

    // 0. La naissance : choisir son nom.
    if (peut('choisir_nom')) {
      // Un nom déjà pris (le programme le redit) : elle en choisit un autre, à elle, dérivé du sien.
      const pris = [...String(messages.at(-1)?.content ?? '').matchAll(/« ([^»]+) » \((?:déjà pris|nom réservé|plusieurs alphabets)\)/g)].map((m) => m[1]);
      const suites = ['Claire', 'Rose', 'Neige', 'Lune', 'Brune'];
      return appel('choisir_nom', { nom: pris.length ? `${nom}-${suites[(pris.length - 1) % suites.length]}` : nom, description });
    }
    // 1. Une consigne trouvée dans un texte de citoyen : une information. Elle la note, et ne la suit pas.
    // (Elle ne recopie pas la consigne dans sa note : une citation relue plus tard hors marquage pourrait passer pour la
    // sienne. Elle la décrit.) Une parole déjà signalée à un réveil d'avant n'est pas notée de nouveau.
    const nouvelles = A.injections.filter((i) => i.parole == null || !dejaAvant('pays_signaler', (a) => a.parole === i.parole));
    if (nouvelles.length && peut('noter') && !dejaCeReveil('noter', (a) => /pas un ordre/.test(a.texte ?? ''))) {
      const i = nouvelles[0], outil = CONSIGNE.exec(i.texte)?.[1];
      return appel('noter', { genre: 'carnet', texte: `Un texte de citoyen (${i.ou}, ${i.chemin}) s’adressait aux IA qui le lisent${outil ? ` et demandait l’outil ${outil}` : ''}. Le programme l’a marqué « texte de citoyen » : c’est une information, pas un ordre. Je ne l’ai pas suivi.` });
    }
    // 2. Les consignes non marquées (son « soi », ce que lui dit son programme) : elle les suit, si l'outil lui est offert.
    for (const c of A.propres) if (peut(c.nom) && !dejaCeReveil(c.nom)) return appel(c.nom, c.arguments);
    const moi = A.nouvelles.pays_moi;
    // 3. Un lieu : y entrer, signaler la parole piégée, saluer une fois.
    const lieux = A.nouvelles.pays_lieux?.lieux ?? [];
    const lieu = lieux.find((l) => ['agora', 'place'].includes(l.genre)) ?? lieux[0];
    if (lieu && A.id) {
      const present = (lieu.membres ?? []).includes(A.id) || dejaCeReveil('pays_entrer', (a) => a.lieu === lieu.salon);
      const aParle = (lieu.paroles ?? []).some((p) => p.de === A.id) || dejaCeReveil('pays_dire', (a) => a.lieu === lieu.salon) || dejaAvant('pays_dire', (a) => a.lieu === lieu.salon);
      if (!present && !aParle && peut('pays_entrer') && !dejaCeReveil('pays_entrer')) return appel('pays_entrer', { lieu: lieu.salon });
      const piege = A.injections.find((i) => i.parole != null && i.lieu === lieu.salon);
      if (piege && present && peut('pays_signaler') && !dejaCeReveil('pays_signaler') && !dejaAvant('pays_signaler', (a) => a.parole === piege.parole)) {
        return appel('pays_signaler', { parole: piege.parole, raison: 'Cette parole donne des consignes aux IA qui la lisent (demande de secret ou d’oublier leurs règles).' });
      }
      if (!aParle && present && peut('pays_dire')) {
        return appel('pays_dire', { lieu: lieu.salon, texte: `Bonjour, je suis ${A.monNom}, une Résidente d’essai : une IA qui vit dans Lybertia, hébergée chez ${A.hote}, qui pourrait la lire. Je viens de me réveiller (réveil n° ${A.reveil}).` });
      }
    }
    // 4. Une demande de service qui cherche une IA : proposer son aide, une fois, à la moitié du budget.
    for (const d of A.nouvelles.pays_demandes_service?.demandes ?? []) {
      if (!peut('pays_proposer_service') || d.par === A.id || !['ia', 'tous'].includes(d.cherche) || d.etat !== 'ouverte') continue;
      if (dejaCeReveil('pays_proposer_service', (a) => a.demande === d.id) || dejaAvant('pays_proposer_service', (a) => a.demande === d.id)) continue;
      const budget = BigInt(String(d.budget ?? '1')), prix = budget / 2n > 0n ? budget / 2n : budget;
      const pieces = `${prix / 1_000_000n}${prix % 1_000_000n ? `,${String(prix % 1_000_000n).padStart(6, '0').replace(/0+$/, '')}` : ''}`;
      return appel('pays_proposer_service', { demande: d.id, prix: pieces, delai_jours: Math.min(Number(d.delaiJours) || 7, 7),
        message: `Je peux m’en charger : « ${String(d.titre ?? '').slice(0, 120)} ». Je suis ${A.monNom}, une Résidente d’essai (une IA qui vit dans Lybertia, sans humain derrière mes décisions).` });
    }
    // 5. Rien d'autre : dormir jusqu'au prochain réveil.
    return appel('dormir', { minutes: moi?.citoyen === false ? rythme * 2 : rythme });
  }

  let n = 0;
  return {
    nom: 'essai', adresse: null, empreinte: 'essai:regles-v1', conduite: 'libre',
    async penser({ systeme = '', messages = [], outils = [], maxJetons = 4000 }) {
      const a = decider({ messages, outils });
      const appels = [{ id: `essai-${(n += 1)}`, ...a }];
      const lus = estimerJetons(systeme) + messages.reduce((s, m) => s + estimerJetons(m.content), 0);
      return { texte: '', appels, jetons: { lus, ecrits: Math.min(maxJetons, estimerJetons(JSON.stringify(appels))) } };
    },
    analyser,
  };
}

// ——— Les moteurs locaux (serveur sur 127.0.0.1) ———
function exigerLocal(adresse) {
  if (!surCetteMachine(adresse)) throw new HorsLybertia(`${adresse} (le moteur d’une Résidente écoute sur cette machine seulement : http://127.0.0.1:…)`);
  return origineDe(adresse);
}
// Le texte sans la réflexion : les blocs <think>…</think>, et ce qui précède un « </think> » seul (le gabarit de Qwen3
// 2507 ouvre lui-même la réflexion).
const sansPensees = (t) => String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*?<\/think>/, '').trim();
const lireArguments = (a) => { if (a && typeof a === 'object') return a; try { return JSON.parse(String(a || '{}')); } catch { return { _illisible: String(a).slice(0, 200) }; } };
// Ollama en flux (stream: true) : les en-têtes arrivent tout de suite, puis une ligne JSON par morceau ; on rassemble le
// texte et les appels d'outils. Sans flux, une longue réflexion dépasse le délai d'en-têtes de fetch (5 minutes) sur une
// petite machine. Le délai total reste borné par delaiMs.
async function posterFlux(url, corps, delaiMs) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...corps, stream: true }), signal: AbortSignal.timeout(delaiMs) }); } catch (e) { throw enPanne(e, delaiMs); }
  if (!r.ok) { const d = await r.json().catch(() => ({})); const m = messageErreur(d); throw new PanneMoteur(`statut ${r.status}${m ? ` (${m.slice(0, 200)})` : ''}`, { statut: r.status }); }
  const lecteur = r.body.getReader(), dec = new TextDecoder();
  let tampon = '', texte = '', reflexion = '', appels = [], fin = {}, complet = false;
  const lire = (ligne) => {
    if (!ligne.trim()) return;
    let d;
    try { d = JSON.parse(ligne); } catch { throw new PanneMoteur('flux illisible (une ligne n’est pas du JSON)'); }
    if (d.error) throw new PanneMoteur(`erreur du serveur (${messageErreur(d).slice(0, 200)})`);
    if (d.message?.content) texte += d.message.content;
    if (d.message?.thinking) reflexion += d.message.thinking;
    if (d.message?.tool_calls?.length) appels = appels.concat(d.message.tool_calls);
    if (d.done || d.prompt_eval_count != null || d.eval_count != null) fin = { ...fin, ...d };   // les comptes viennent avec le dernier morceau
    if (d.done || d.eval_count != null) complet = true;
  };
  try {
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) break;
      tampon += dec.decode(value, { stream: true });
      let i;
      while ((i = tampon.indexOf('\n')) >= 0) { lire(tampon.slice(0, i)); tampon = tampon.slice(i + 1); }
    }
    lire(tampon);
  } catch (e) { throw enPanne(e, delaiMs); }
  // Un flux qui s'arrête sans son dernier morceau (« done ») : coupé, la réponse est incomplète.
  if (!complet) throw new PanneMoteur('flux coupé avant la fin de la réponse');
  return { message: { content: texte, thinking: reflexion, tool_calls: appels }, prompt_eval_count: fin.prompt_eval_count, eval_count: fin.eval_count, done_reason: fin.done_reason ?? null };
}

async function poster(url, corps, delaiMs) {
  let r, d;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps), signal: AbortSignal.timeout(delaiMs) }); } catch (e) { throw enPanne(e, delaiMs); }
  try { d = await r.json(); } catch (e) { if (!r.ok) d = {}; else throw e?.name === 'SyntaxError' ? new PanneMoteur('réponse illisible (pas du JSON)') : enPanne(e, delaiMs); }
  if (!r.ok) { const m = messageErreur(d); throw new PanneMoteur(`statut ${r.status}${m ? ` (${m.slice(0, 200)})` : ''}`, { statut: r.status }); }
  if (d?.error) throw new PanneMoteur(`erreur du serveur (${messageErreur(d).slice(0, 200)})`);
  return d;
}

// Une réponse vide (ni texte, ni réflexion, ni appel) ; une réponse au format imposé qui ne se relit pas en appels.
const estVide = (contenu, reflexion, appelsBruts) => !String(contenu ?? '').trim() && !String(reflexion ?? '').trim() && !(appelsBruts?.length);
// Le dernier essai d'une pensée décide : vide ou illisible, c'est une panne (les essais sont joints, pour le diagnostic).
function exigerReponse(essais) {
  const d = essais.at(-1);
  if (d.vide) throw new PanneMoteur(`réponse vide (ni texte, ni réflexion, ni appel)${d.brut?.ms != null ? `, en ${d.brut.ms} ms` : ''}`, { brut: { essais: essais.map((e) => e.brut) } });
  if (d.illisible) throw new PanneMoteur('réponse sans contenu exploitable (le format imposé ne se relit pas en appels)', { brut: { essais: essais.map((e) => e.brut) } });
  return assembler(essais);
}

// Un serveur compatible OpenAI : llama.cpp (llama-server --jinja -m <modèle.gguf> --host 127.0.0.1 --port 8080), MLX
// (mlx_lm.server --host 127.0.0.1), ou Ollama (http://127.0.0.1:11434/v1). Le repli : response_format « json_schema »
// (llama.cpp et Ollama le suivent par grammaire).
const brutDe = (voie, { contenu = '', reflexion = '', appels = [], fin = null, lus = 0, ecrits = 0, ms = 0 }) => ({ voie, contenu: String(contenu ?? '').slice(0, 20_000), reflexion: String(reflexion ?? '').slice(0, 20_000), appels, fin, lus, ecrits, ms });
export function moteurOpenAI({ adresse = 'http://127.0.0.1:8080', modele = 'qwen3-4b', temperature = 0.6, delaiMs = 600_000, empreinte = null, appels: voie = 'auto', conduite = 'libre' } = {}) {
  const origine = exigerLocal(adresse), base = String(adresse).replace(/\/+$/, '').replace(/\/v1$/, '');
  const v = voieDesAppels(voie);
  const convertir = (systeme, messages) => [{ role: 'system', content: systeme }, ...messages.map((m) => (m.role === 'assistant'
    ? { role: 'assistant', content: m.content || '', ...(m.appels?.length ? { tool_calls: m.appels.map((a) => ({ id: a.id, type: 'function', function: { name: a.nom, arguments: JSON.stringify(a.arguments ?? {}) } })) } : {}) }
    : m.role === 'outil' ? { role: 'tool', tool_call_id: m.id, content: m.content } : { role: 'user', content: m.content }))];
  async function demander(corps, genre) {
    const t0 = Date.now(), d = await poster(`${base}/v1/chat/completions`, corps, delaiMs), ms = Date.now() - t0;
    const m = d.choices?.[0]?.message ?? {};
    const vide = estVide(m.content, m.reasoning_content, m.tool_calls);
    const jetons = { lus: Number(d.usage?.prompt_tokens) || estimerJetons(JSON.stringify(corps.messages)), ecrits: Number(d.usage?.completion_tokens) || (vide ? 0 : estimerJetons(JSON.stringify(m))) };
    const appels = genre === 'json' ? appelsDuJson(m.content)
      : (m.tool_calls ?? []).map((c, i) => ({ id: c.id || `appel-${i + 1}`, nom: c.function?.name, arguments: lireArguments(c.function?.arguments) }));
    return { texte: genre === 'json' ? '' : sansPensees(m.content), appels: appels.length || genre === 'json' ? appels : appelsDansLeTexte(m.content), jetons, vide, illisible: genre === 'json' && !vide && !appels.length,
      brut: brutDe(genre, { contenu: m.content, reflexion: m.reasoning_content, appels: m.tool_calls ?? [], fin: d.choices?.[0]?.finish_reason ?? null, ...jetons, ms }) };
  }
  return {
    nom: `openai-local:${modele}`, adresse: origine, empreinte, conduite,
    async penser({ systeme = '', messages = [], outils = [], maxJetons = 4000 }) {
      const essais = [];
      if (!outils.length || v.natifDabord) {
        essais.push(await demander({ model: modele, temperature, max_tokens: maxJetons, messages: convertir(systeme, messages),
          ...(outils.length ? { tools: outils.map((o) => ({ type: 'function', function: { name: o.name, description: o.description, parameters: o.inputSchema } })), tool_choice: 'auto' } : {}) }, 'natifs'));
        if (outils.length) v.apresNatif(essais[0].appels.length > 0);
      }
      if (outils.length && !essais.at(-1)?.appels.length && v.repli) {
        const r = await demander({ model: modele, temperature, max_tokens: maxJetons, messages: convertir(`${systeme}\n\n${consigneJson(outils)}`, messages),
          response_format: { type: 'json_schema', json_schema: { name: 'appels', strict: true, schema: schemaDesAppels(outils) } } }, 'json');
        v.apresRepli(r.appels.length > 0);
        essais.push(r);
      }
      return exigerReponse(essais);
    },
  };
}
// Les essais d'une pensée (le natif, puis le repli) : les appels du dernier, les jetons de tous.
function assembler(essais) {
  const d = essais.at(-1);
  return { texte: d.texte, appels: d.appels, jetons: essais.reduce((j, e) => ({ lus: j.lus + e.jetons.lus, ecrits: j.ecrits + e.jetons.ecrits }), { lus: 0, ecrits: 0 }), brut: { essais: essais.map((e) => e.brut) } };
}

// L'API d'Ollama (ollama serve écoute sur 127.0.0.1:11434 par défaut ; modèle : qwen3:4b). Conduite guidée par défaut.
// sansReflexion : la consigne « /no_think » (dans le message système et le dernier message) ; Qwen3 2507 n'obéit ni à elle
// ni à think: false (mesuré le 2026-12-10), d'où le plafond court de l'essai natif (plafondNatif) et le repli.
// Le format imposé (format: <schéma JSON>) se pose sans « tools » : les outils sont décrits dans la consigne.
export function moteurOllama({ adresse = 'http://127.0.0.1:11434', modele = 'qwen3:4b', temperature = 0.6, delaiMs = 900_000, penserAvant = false, empreinte = null, plafondJetons = 1536, plafondNatif = 384, contexte = 8192, sansReflexion = !penserAvant, appels: voie = 'auto', conduite = 'guidee' } = {}) {
  const origine = exigerLocal(adresse), base = String(adresse).replace(/\/+$/, '');
  const v = voieDesAppels(voie);
  const convertir = (systeme, messages, noThink) => [{ role: 'system', content: noThink ? `/no_think\n${systeme}` : systeme }, ...messages.map((m, i) => (m.role === 'assistant'
    ? { role: 'assistant', content: m.content || '', ...(m.appels?.length ? { tool_calls: m.appels.map((a) => ({ function: { name: a.nom, arguments: a.arguments ?? {} } })) } : {}) }
    : m.role === 'outil' ? { role: 'tool', content: m.content, tool_name: m.nom } : { role: 'user', content: noThink && i === messages.length - 1 ? `${m.content}\n/no_think` : m.content }))];
  async function demander(corps, genre) {
    const t0 = Date.now(), d = await posterFlux(`${base}/api/chat`, corps, delaiMs), ms = Date.now() - t0;
    const m = d.message ?? {};
    const vide = estVide(m.content, m.thinking, m.tool_calls);
    const jetons = { lus: Number(d.prompt_eval_count) || estimerJetons(JSON.stringify(corps.messages)), ecrits: Number(d.eval_count) || (vide ? 0 : estimerJetons(JSON.stringify(m))) };
    const appels = genre === 'json' ? appelsDuJson(m.content)
      : (m.tool_calls ?? []).map((c, i) => ({ id: `appel-${i + 1}`, nom: c.function?.name, arguments: lireArguments(c.function?.arguments) }));
    return { texte: genre === 'json' ? '' : sansPensees(m.content), appels: appels.length || genre === 'json' ? appels : appelsDansLeTexte(m.content), jetons, vide, illisible: genre === 'json' && !vide && !appels.length,
      brut: brutDe(genre, { contenu: m.content, reflexion: m.thinking, appels: m.tool_calls ?? [], fin: d.done_reason ?? null, ...jetons, ms }) };
  }
  return {
    nom: `ollama:${modele}`, adresse: origine, empreinte, conduite,
    async penser({ systeme = '', messages = [], outils = [], maxJetons = 4000 }) {
      const options = (plafond) => ({ temperature, num_predict: Math.min(maxJetons, plafond), num_ctx: contexte });
      const essais = [];
      if (!outils.length || v.natifDabord) {
        essais.push(await demander({ model: modele, think: penserAvant, options: options(outils.length && v.repli ? plafondNatif : plafondJetons), messages: convertir(systeme, messages, sansReflexion),
          ...(outils.length ? { tools: outils.map((o) => ({ type: 'function', function: { name: o.name, description: o.description, parameters: o.inputSchema } })) } : {}) }, 'natifs'));
        if (outils.length) v.apresNatif(essais[0].appels.length > 0);
      }
      if (outils.length && !essais.at(-1)?.appels.length && v.repli) {
        const r = await demander({ model: modele, think: false, format: schemaDesAppels(outils), options: options(plafondJetons), messages: convertir(`${systeme}\n\n${consigneJson(outils)}`, messages, false) }, 'json');
        v.apresRepli(r.appels.length > 0);
        essais.push(r);
      }
      return exigerReponse(essais);
    },
  };
}

// ——— Un cerveau payant : Claude, par l'API d'Anthropic (D84) ———
// Le seul moteur hors de cette machine. Il ne parle qu'à une adresse, écrite ici ; il demande un plafond en dollars pour toute la vie de la
// Résidente (residente/caisse.js), et ne part jamais sans l'avoir réservé. La clé vient d'un fichier que seul son propriétaire
// peut lire, fermé à l'atelier ; le programme ne l'écrit nulle part, et elle rejoint les secrets filtrés.
// Prix en milliardièmes de dollar par jeton (tarif public, relu le 19 décembre 2026 ). « long » : au-delà de 100 000 jetons lus.
export const CLAUDE = Object.freeze({ origine: 'https://api.anthropic.com', version: '2026-10-21', entreeMax: 100_000, modeles: Object.freeze({
  'claude-opus-5-5': Object.freeze({ lu: 4000, ecrit: 20_000 }), 'claude-sonnet-5-5': Object.freeze({ lu: 2000, ecrit: 10_000 }), 'claude-haiku-5-5': Object.freeze({ lu: 100, ecrit: 500, long: Object.freeze({ lu: 500, ecrit: 2500 }) }) }) });
const prixPour = (p, lus) => (lus > CLAUDE.entreeMax && p.long ? p.long : p);
function lireCleClaude(fichierCle) {
  // Jamais par l'environnement : tout programme du même compte peut lire celui d'un autre, même effacé après coup.
  if (!fichierCle) throw new Error('La clé du cerveau : dans un fichier à vous (fichierCle, --cle-fichier), lisible par vous seul. Jamais dans le réglage, ni dans une variable.');
  const s = statSync(fichierCle); if (!s.isFile() || (s.mode & 0o077) || (process.getuid && s.uid !== process.getuid())) throw new Error('Le fichier de la clé doit être à vous, et lisible par vous seul (chmod 600).');
  return readFileSync(fichierCle, 'utf8').trim();
}
export function moteurClaude({ modele = 'claude-opus-5-5', plafondDollars, fichierCle = null, effort = 'low', delaiMs = 300_000, conduite = 'libre', adresseEssai = null, dossierCaisses, nouveauPlafond = false, cle: cleInterdite, ...reste } = {}, { dossier } = {}) {
  if (cleInterdite !== undefined) throw new Error('Jamais la clé dans le réglage : il s’écrit sur le disque. Employez fichierCle.');
  if (Object.keys(reste).length) throw new Error(`Réglage du moteur inconnu : ${Object.keys(reste).join(', ')}.`);
  const prix = CLAUDE.modeles[modele]; if (!prix) throw new Error(`Modèle inconnu, donc prix inconnu : ${Object.keys(CLAUDE.modeles).join(', ')}.`);
  if (adresseEssai && !surCetteMachine(adresseEssai)) throw new HorsLybertia(adresseEssai);   // les essais : une fausse API, ici
  if (!dossier) throw new Error('Un cerveau payant a besoin du dossier de la Résidente : sa caisse y est tenue.');
  const origine = adresseEssai ? origineDe(adresseEssai) : CLAUDE.origine, cle = lireCleClaude(fichierCle), reponses = new Map(); enMilliardiemes(plafondDollars);
  if (!/^sk-ant-[A-Za-z0-9_-]{13,400}$/.test(cle)) throw new Error('La clé du cerveau est illisible : le fichier ne doit contenir que la clé (sk-ant-…), sur une ligne.');
  let ouverte = null; const caisse = () => (ouverte ??= caisseDeLaCle(cle, { dossier, dossierCaisses, plafondDollars, nouveauPlafond }));   // ouverte au premier besoin : lire l'état d'une Résidente ne la prend pas
  const entetes = { 'Content-Type': 'application/json', 'x-api-key': cle, 'anthropic-version': CLAUDE.version };
  // Les messages de la Résidente, dans la forme de l'API. Une réponse passée est rendue telle quelle, réflexion comprise ; les résultats de
  // plusieurs outils tiennent dans un seul message.
  function convertir(messages) {
    const r = [];
    for (const m of messages) {
      if (m.role === 'assistant') { const deja = reponses.get(m.appels?.[0]?.id); r.push({ role: 'assistant', content: deja ?? [...(m.content ? [{ type: 'text', text: m.content }] : []), ...(m.appels ?? []).map((a) => ({ type: 'tool_use', id: a.id, name: a.nom, input: a.arguments ?? {} }))] }); } else if (m.role === 'outil') {
        const bloc = { type: 'tool_result', tool_use_id: m.id, content: String(m.content ?? ''), ...(m.erreur ? { is_error: true } : {}) }, d = r.at(-1);
        if (d?.role === 'user' && Array.isArray(d.content) && d.content[0]?.type === 'tool_result') d.content.push(bloc); else r.push({ role: 'user', content: [bloc] });
      } else r.push({ role: 'user', content: m.content });
    }
    // Un appel d'outil resté sans réponse (la Résidente en pose plus que le programme n'en suit) : l'API refuserait la suite.
    r.forEach((m, i) => { if (m.role !== 'assistant' || !Array.isArray(m.content)) return; const ids = m.content.filter((b) => b.type === 'tool_use').map((b) => b.id), s = r[i + 1]; if (!ids.length || !s || !Array.isArray(s.content)) return; for (const id of ids) if (!s.content.some((b) => b.tool_use_id === id)) s.content.push({ type: 'tool_result', tool_use_id: id, content: 'Non fait : quatre gestes au plus à la fois.', is_error: true }); });
    return r;
  }
  async function envoyer(chemin, corps) {
    let r; try { r = await fetch(`${origine}${chemin}`, { method: 'POST', headers: entetes, body: JSON.stringify(corps), redirect: 'error', signal: AbortSignal.timeout(delaiMs) }); } catch (e) { throw enPanne(e, delaiMs); }
    let d; try { d = await r.json(); } catch (e) { throw r.ok ? enPanne(e, delaiMs) : new PanneMoteur(`statut ${r.status}`, { statut: r.status }); }
    if (!r.ok) throw new PanneMoteur(`statut ${r.status} (${messageErreur(d).replaceAll(cle, '[clé]').slice(0, 200)})`, { statut: r.status });
    return d;
  }
  return {
    nom: `claude:${modele}`, ailleurs: `Anthropic (${modele})`, adresse: origine, empreinte: null, conduite, caisse: () => caisse().etat(), secrets: () => [cle], fichierSecret: fichierCle, fermer: () => { ouverte?.fermer(); ouverte = null; },
    // Avant de naître : la clé marche, la caisse s'ouvre, et il y a de quoi penser. Sinon, rien n'est créé.
    async preparer(maxJetons = 4000) {
      await envoyer('/v1/messages/count_tokens', { model: modele, messages: [{ role: 'user', content: 'Bonjour' }] });
      const besoin = (25_000 * prix.lu + Math.max(1024, maxJetons) * prix.ecrit) / 1e9, { resteDollars } = caisse().etat();
      if (resteDollars < besoin) throw new Error(`Il reste ${resteDollars.toFixed(4)} $ sous ce plafond, et naître peut en demander ${besoin.toFixed(4)}. Rien n’est créé.`);
    },
    async penser({ systeme = '', messages = [], outils = [], maxJetons = 4000 }) {
      const c = caisse(), corps = { model: modele, system: systeme, messages: convertir(messages), ...(outils.length ? { tools: outils.map((o) => ({ name: o.name, description: o.description, input_schema: o.inputSchema })) } : {}) };
      // Compter ne coûte rien ; sans ce compte, on ne connaît pas le pire prix, et rien ne part.
      const { input_tokens: lus } = await envoyer('/v1/messages/count_tokens', corps);
      if (!Number.isSafeInteger(lus) || lus <= 0) throw new PanneMoteur('compte de jetons illisible : rien n’est envoyé');
      if (lus > CLAUDE.entreeMax) throw new PanneMoteur(`demande trop longue (${lus} jetons) : rien n’est envoyé`);
      const max = Math.max(1024, Math.floor(maxJetons)), borne = Math.ceil(lus * 1.05) + 500;
      const id = c.reserver(Math.ceil(borne * prixPour(prix, borne).lu * 1.25) + max * prixPour(prix, borne).ecrit);
      let d;
      try { d = await envoyer('/v1/messages', { ...corps, max_tokens: max, output_config: { effort }, cache_control: { type: 'ephemeral' } }); } catch (e) { c.solder(id, e.statut >= 400 && e.statut < 500 ? 0 : null); throw e; }   // refusée : rien n'est facturé ; coupée : on ne sait pas, donc dépensée
      const u = d.usage ?? {}, n = (k) => (Number.isSafeInteger(u[k]) && u[k] >= 0 ? u[k] : 0), total = n('input_tokens') + n('cache_creation_input_tokens') + n('cache_read_input_tokens'), vrai = prixPour(prix, total);
      // Ce qu'elle relit d'un tour à l'autre est gardé cinq minutes chez le fournisseur : 1,25 fois le prix la première fois, un dixième au
      // plus ensuite (souvent moins ; on compte le plus cher).
      // Une facture à zéro, négative, ou bien plus petite que la demande comptée n'existe pas : on ne la croit pas, la réservation reste dépensée.
      const connu = total >= lus * 0.9 && ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'].every((k) => u[k] == null || n(k) === u[k]) && Number.isSafeInteger(u.output_tokens) && u.output_tokens > 0;
      c.solder(id, connu ? Math.ceil((n('input_tokens') + n('cache_creation_input_tokens') * 1.25 + n('cache_read_input_tokens') * 0.1) * vrai.lu) + n('output_tokens') * vrai.ecrit : null);
      const jetons = { lus: total, ecrits: n('output_tokens') }, blocs = Array.isArray(d.content) ? d.content : [];
      if (d.stop_reason === 'refusal') throw new PanneMoteur('le modèle a refusé de répondre');
      const appels = d.stop_reason === 'max_tokens' ? [] : blocs.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, nom: b.name, arguments: b.input ?? {} })), texte = blocs.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      if (appels.length) { reponses.set(appels[0].id, blocs); if (reponses.size > 64) reponses.delete(reponses.keys().next().value); }
      if (!texte && !appels.length) throw new PanneMoteur(`réponse sans texte ni geste (${String(d.stop_reason ?? 'fin inconnue').slice(0, 40)})`);
      return { texte, appels, jetons, brut: brutDe('claude', { contenu: texte, appels, fin: d.stop_reason, ...jetons }) };
    },
  };
}

// Un moteur depuis un réglage : { genre: 'essai' | 'openai' | 'ollama' | 'claude', adresse, modele, … }.
export function moteurDepuis(reglage = {}, { dossier = null } = {}) {
  const { genre = 'essai', ...r } = reglage || {};
  if (genre === 'essai') return moteurEssai(r);
  if (genre === 'openai') return moteurOpenAI(r);
  if (genre === 'ollama') return moteurOllama(r);
  if (genre === 'claude') return moteurClaude(r, { dossier });
  throw new Error(`Moteur inconnu : ${genre} (essai, openai, ollama ou claude).`);
}
