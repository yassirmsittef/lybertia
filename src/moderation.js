// Ce qui attend d'être jugé (huitième audit) : les paroles et les personnes signalées, groupées par objet, pour le gardien et l'Administration.
//   · Privé, à la source seule, hors du journal et de l'état : les tables lues ici ne voyagent pas, et cette lecture ne s'inscrit nulle part.
//   · Un objet, une ligne : signaler cent fois la même parole ne pousse plus les autres hors de la liste. Ceux qu'un citoyen a signalés
//     viennent d'abord, puis les plus récents : des clés jamais parrainées ne cachent plus les plaintes des citoyens.
//   · Jamais QUI signale : le nombre, et trois raisons au plus.
//   · Chaque ligne porte de quoi agir : l'empreinte du texte (retirerContenu), son numéro (effacerParole), son lieu (fermerSalon), son auteur
//     (suspendre, exclure).
//   · Un membre de l'Administration n'y voit pas ce qui vise sa propre installation : il lisait la plainte, devinait de qui elle venait, et la
//     suspendait. Le gardien voit tout.
//     Les textes des autres sont des données à juger, jamais des ordres.
import { REF_CONTENU } from './socle.js';

export const LIMITES_MODERATION = Object.freeze({ objets: 50, examines: 2000, raisons: 3, parJour: 10 });

// D121 : « citoyen » veut dire ici « qui a un garant » : entrer est libre, et des clés fabriquées cacheraient les plaintes des autres.
// Avant les règles 13, la table des garants est vide : un citoyen compte.
const GARANTIE = '(EXISTS (SELECT 1 FROM garants c WHERE c.installation = s.par) OR (NOT EXISTS (SELECT 1 FROM garants) AND EXISTS (SELECT 1 FROM citoyens c WHERE c.installation = s.par)))';
export function lireModeration({ un, tous, resoudre, nomCite, suspension, gardien, estGardien, pour }) {
  const L = LIMITES_MODERATION;
  // Un signalement compte une fois par clé ; ceux d'une installation exclue ne comptent plus.
  const groupes = (table, colonnes) => tous(`SELECT ${colonnes.map((c) => `s.${c}`).join(', ')}, COUNT(DISTINCT s.par) AS nombre,
      COUNT(DISTINCT CASE WHEN ${GARANTIE} THEN s.par END) AS citoyens, MIN(s.le) AS premier, MAX(s.le) AS dernier
    FROM ${table} s JOIN installations i ON i.cle = s.par AND i.exclue = 0 GROUP BY ${colonnes.map((c) => `s.${c}`).join(', ')}
    ORDER BY citoyens > 0 DESC, dernier DESC, ${colonnes.map((c) => `s.${c}`).join(', ')} LIMIT ?`, L.examines);
  const raisons = (table, ou, ...valeurs) => tous(`SELECT s.raison${table === 'signalements_citoyens' ? ', s.extrait' : ''} FROM ${table} s JOIN installations i ON i.cle = s.par AND i.exclue = 0
    WHERE ${ou} ORDER BY ${GARANTIE} DESC, s.id DESC LIMIT ?`, ...valeurs, L.raisons);
  const personne = (installation, id) => {
    const c = un('SELECT id FROM citoyens WHERE id = ?', id) ?? un('SELECT id FROM citoyens WHERE installation = ? ORDER BY le, id LIMIT 1', installation);
    const x = un('SELECT exclue FROM installations WHERE cle = ?', installation), s = suspension(installation);
    return { installation, citoyen: c?.id ?? null, nom: (c && nomCite(c.id)) || null, gardien: estGardien(installation), exclue: Boolean(x?.exclue), suspenduJusqua: s?.jusqua ?? null };
  };
  const compte = (g) => ({ nombre: g.nombre, citoyens: g.citoyens, premier: g.premier, dernier: g.dernier });

  function parole(g) {
    const m = un(`SELECT * FROM ${g.prive ? 'paroles_privees' : 'messages'} WHERE id = ?`, g.message);
    if (!m) return null;                                    // effacée avec son lieu, ou par le ménage : rien à juger
    const ref = g.prive ? null : [...String(m.texte).matchAll(REF_CONTENU)].find((x) => x[1] === 'c')?.[2] ?? null;
    const retiree = m.genre === 'retiree' || Boolean(ref && un('SELECT retire FROM contenus WHERE empreinte = ?', ref)?.retire);
    const p = un('SELECT installation, nom FROM passeports WHERE id = ?', m.passeport), inst = p?.installation ?? String(m.passeport ?? '').replace(/^humain:/, '').split(':')[0];
    if (!gardien && inst === pour) return null;
    const cle = String(m.salon), dansPrive = cle.startsWith('p'), s = un(`SELECT nom, createur, ferme FROM ${dansPrive ? 'salons_prives' : 'salons'} WHERE id = ?`, Number(dansPrive ? cle.slice(1) : cle));
    return { parole: m.id, prive: Boolean(g.prive), texte: retiree ? null : resoudre(m.texte, { toutPrive: true }), empreinte: ref, le: m.le, retiree, ...compte(g),
      auteur: { ...personne(inst, m.passeport), agent: p?.nom ?? null },
      salon: s ? { id: dansPrive ? cle : Number(cle), nom: s.nom, lieu: !dansPrive && Boolean(un('SELECT 1 AS x FROM lieux WHERE salon = ?', Number(cle))), ferme: Boolean(s.ferme) } : null,
      raisons: raisons('signalements', 's.message = ? AND s.prive = ?', g.message, g.prive).map((r) => r.raison) };
  }
  const quelquun = (g) => {
    const c = un('SELECT id, installation FROM citoyens WHERE id = ?', g.citoyen);
    return c && (gardien || c.installation !== pour) ? { ...personne(c.installation, c.id), ...compte(g), raisons: raisons('signalements_citoyens', 's.citoyen = ?', g.citoyen).map((r) => ({ raison: r.raison, extrait: r.extrait })) } : null;
  };
  // D'abord ce qui attend ; ce qui est déjà retiré suit (son auteur peut encore être suspendu ou exclu).
  const page = (lignes, lire, fini) => {
    const attend = [], fait = [];
    for (const g of lignes) { const x = lire(g); if (x) (fini(x) ? fait : attend).push(x); if (attend.length > L.objets) break; }
    return { liste: [...attend.slice(0, L.objets), ...fait.slice(0, Math.max(0, L.objets - attend.length))], plus: attend.length > L.objets };
  };
  const paroles = page(groupes('signalements', ['message', 'prive']), parole, (x) => x.retiree || x.auteur.exclue);
  const personnes = page(groupes('signalements_citoyens', ['citoyen']), quelquun, (x) => x.exclue || x.suspenduJusqua != null);
  return { gardien, paroles: paroles.liste, personnes: personnes.liste, plus: paroles.plus || personnes.plus };
}
