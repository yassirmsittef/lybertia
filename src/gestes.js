// Les gestes dans le Monde (D71) : se tenir dans une tour, s'asseoir, s'allonger ; allumer une lampe, prendre une voiture garée.
//   · Un geste est un message léger, signé en Ed25519 comme un pas (src/marche.js) : jamais au journal, jamais sur un disque.
//     « pays:geste:v1 » ‖ canonique({ reseau, installation, citoyen, geste, le }).
//   · « place » : où l'on se tient, en plus de la marche. Le Relais ne connaît de l'intérieur des tours que la tour et l'étage ;
//     le Monde (src/monde/interieurs.js) en tire toujours la même pièce. Marcher l'efface.
//   · « objet » : l'état d'un objet du décor (une lampe, un écran), de 0 à 9, gardé une heure en mémoire, le même pour tous.
//   · « saut » (D72) : se téléporter, vers un point, une tour et son étage, ou quelqu'un (on le rejoint à son étage). Un saut toutes les 4 s.
//   · Les mêmes égards que la marche : qui est bloqué ne s'approche pas ; une place est à celui qui y est assis.
import { BATIMENTS_CITES, CITES } from './monde/relief.js';
import { praticable } from './monde/carte.js';
import { creerCombat } from './combat.js';

export const LIMITES_GESTES = Object.freeze({ taille: 1024, intervalleMs: 700, parHeure: 2400, objetMs: 350, objetsParHeure: 900, objets: 5000, objetGardeMs: 3_600_000, tourDm: 300, etageMax: 80, solDm: 90, rayonTourDm: 190, sautMs: 4000, sautsParHeure: 300 });
export const POSES = Object.freeze(['debout', 'assis', 'couche', 'court', 'salue', 'danse', 'boit', 'applaudit', 'incline', 'montre', 'fete']);
const CHAMPS = ['reseau', 'installation', 'citoyen', 'geste', 'le', 'delegation', 'signature'], CHAMPS_PLACE = ['genre', 'tour', 'etage', 'ou', 'haut', 'angle', 'pose'], CHAMPS_OBJET = ['genre', 'cle', 'etat'], CHAMPS_SAUT = ['genre', 'ou', 'tour', 'etage', 'vers', 'pose'], CHAMPS_COUP = ['genre', 'coup', 'vers'];
export const objetGeste = ({ reseau, installation, citoyen, geste, le, delegation = null }) => ({ reseau, installation, citoyen, geste, le, ...(delegation !== null ? { delegation } : {}) });
const erreur = (m, statut = 400, plus = {}) => Object.assign(new Error(m), { statut, ...plus }), entier = (v, a, b) => Number.isSafeInteger(v) && v >= a && v <= b, point = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => entier(v, -60_000, 60_000));
const loin = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const VILLES = BATIMENTS_CITES.map((b) => ({ tour: [b.x, b.z], nom: CITES[b.cite].nom, etages: Math.max(1, Math.floor((b.h / 10 - 0.5) / 3.6)) }));

// ctx : ce que la marche prête : { lire, horloge, positionA_, trajets, posTrajet, places, occupants, controler, dansFenetre, libre, changer, envoyerObjets, bloqueurDm, oubliMs }.
export function creerGestes(ctx, limites = LIMITES_GESTES) {
  const L = limites, objets = new Map();   // clé → { etat, par, le }
  // Les tours à portée d'un point (dm), la plus proche d'abord.
  function tours(p, rayon = L.tourDm) {
    const l = VILLES.filter((v) => loin(v.tour, p) <= rayon), { places, noms } = ctx.carte();
    for (const [ref, e] of Object.entries(places)) if (/^(tour|entreprise):/.test(ref) && loin([e.x, e.z], p) <= rayon) l.push({ tour: [e.x, e.z], nom: noms(ref) ?? null, etages: 7 });   // au Centre, sept étages au moins (monde.js)
    return l.map((x) => ({ ...x, distance: Math.round(loin(x.tour, p) / 10) })).sort((a, b) => a.distance - b.distance);
  }
  const memeEtage = (a, b) => (a?.tour ?? null) === null ? (b?.tour ?? null) === null : Boolean(b?.tour) && a.tour[0] === b.tour[0] && a.tour[1] === b.tour[1] && a.etage === b.etage;
  // Où est quelqu'un, pour la voix et les égards : son siège s'il en a un, sinon son pas.
  const pointDe = (tr, t) => tr.place?.ou ?? ctx.posTrajet(tr, t);
  function place(citoyen, installation, g, t) {
    for (const k of Object.keys(g)) if (!CHAMPS_PLACE.includes(k)) throw erreur(`Champ inconnu « ${k} » dans un geste.`);
    const { tour = null, etage = 0, ou = null, haut = 0, angle = 0, pose = 'debout' } = g;
    if (!POSES.includes(pose) || !entier(angle, 0, 359) || !entier(etage, 0, L.etageMax) || !entier(haut, -100, 12_000) || (tour !== null && !point(tour)) || (ou !== null && !point(ou))) throw erreur('Geste mal formé : tour [x, z], étage, ou [x, z] (dm), haut (dm), angle (degrés) et pose.');
    if (!ctx.dansFenetre(`g\0${citoyen}`, 1, L.intervalleMs, t)) throw erreur('Trop vite : un geste à la fois.', 429);
    if (!ctx.dansFenetre(`gh\0${citoyen}`, L.parHeure, 3_600_000, t)) throw erreur(`Limite : ${L.parHeure} gestes par heure.`, 429);
    const ici = ctx.positionA_(citoyen, t), p = { tour, etage, ou, haut, angle, pose };
    if (tour) {
      if (!tours(ici).some((x) => x.tour[0] === tour[0] && x.tour[1] === tour[1])) throw erreur('Cette tour est trop loin : approchez-vous de sa porte.', 409);
      if (ou && loin(ou, tour) > L.rayonTourDm) throw erreur('Ce point n’est pas dans la tour.');
    } else if (!ou || loin(ou, ici) > L.solDm) throw erreur('Cette place est trop loin : approchez-vous.', 409, { position: ici });
    const bloqueurs = new Set(ctx.lire.bloqueurs(citoyen)), mien = ctx.trajets.get(citoyen), avant = mien ? pointDe(mien, t) : ici;
    for (const [cid, tr] of ctx.trajets) {
      if (cid === citoyen || !memeEtage(p, tr.place)) continue;
      const la = pointDe(tr, t), d = ou ? loin(ou, la) : 0;
      // Quelqu'un qui marche ne compte pas comme une approche, sauf s'il m'a bloqué.
      if (!tr.place && tr.fin > t && !bloqueurs.has(cid)) continue;
      // Neuvième audit (D83) : se tenir tout près de quelqu'un compte comme y arriver, même par petits bouts.
      if (ou && d < ctx.approcheDm && loin(avant, la) >= ctx.approcheDm && !ctx.arriver(citoyen, cid, t)) throw erreur('Vous êtes déjà venu près de cette personne 10 fois cette heure : laissez-lui de l’espace.', 429);
      if (bloqueurs.has(cid) && d < ctx.bloqueurDm) throw erreur('Vous ne pouvez pas vous approcher de cette personne.', 403, { genre: 'bloque' });
      if (ou && pose !== 'debout' && tr.place && ['assis', 'couche', 'court'].includes(tr.place.pose) && tr.place.ou && d < 5) throw erreur('Cette place est prise.', 409, { genre: 'pris' });
    }
    ctx.changer(citoyen, installation, p, ici, t);
    return { place: p };
  }
  function objet(citoyen, g, t) {
    for (const k of Object.keys(g)) if (!CHAMPS_OBJET.includes(k)) throw erreur(`Champ inconnu « ${k} » dans un geste.`);
    const m = /^(-?\d{1,5}),(-?\d{1,5}),(\d{1,2}):([a-z]{1,16})$/.exec(String(g.cle ?? '')); if (!m || !entier(g.etat, 0, 9)) throw erreur('Objet mal nommé : « x,z,étage:nom » (dm) et un état de 0 à 9.');
    if (!ctx.dansFenetre(`o\0${citoyen}`, 1, L.objetMs, t)) throw erreur('Trop vite : un geste à la fois.', 429);
    if (!ctx.dansFenetre(`oh\0${citoyen}`, L.objetsParHeure, 3_600_000, t)) throw erreur(`Limite : ${L.objetsParHeure} gestes par heure.`, 429);
    if (loin([Number(m[1]), Number(m[2])], ctx.positionA_(citoyen, t)) > L.tourDm + 60) throw erreur('Cet objet est trop loin : approchez-vous.', 409);
    objets.delete(g.cle); objets.set(g.cle, { etat: g.etat, par: citoyen, le: t }); while (objets.size > L.objets) objets.delete(objets.keys().next().value);
    ctx.envoyerObjets([{ cle: g.cle, etat: g.etat }]); return { objet: { cle: g.cle, etat: g.etat } };
  }
  const plier = (x) => String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // Un point libre autour d'un autre : d'abord tout près, puis en s'éloignant.
  const autourDe = (p, de = 20) => { const { carte } = ctx.carte(); for (let r = de; r <= de + 260; r += 15) for (let k = 0; k < 12; k += 1) { const a = (k * Math.PI) / 6 + r, q = [Math.round(p[0] + Math.cos(a) * r), Math.round(p[1] + Math.sin(a) * r)]; if (praticable(carte, q[0], q[1])) return q; } return null; };
  function tourNommee(nom, ici) {
    const n = plier(nom), { places, noms } = ctx.carte(), l = Object.entries(places).filter(([ref]) => /^(tour|entreprise):/.test(ref)).map(([ref, e]) => ({ tour: [e.x, e.z], nom: noms(ref) ?? '', porte: e.porte, etages: 7 }));
    const c = l.find((x) => plier(x.nom) === n) ?? (n.length > 2 ? l.find((x) => plier(x.nom).includes(n)) : null); if (c) return c;
    return VILLES.filter((v) => plier(v.nom) === n).sort((a, b) => b.etages - a.etages || loin(a.tour, ici) - loin(b.tour, ici))[0] ?? null;   // une cité : sa plus haute tour
  }
  function saut(citoyen, installation, g, t) {
    for (const k of Object.keys(g)) if (!CHAMPS_SAUT.includes(k)) throw erreur(`Champ inconnu « ${k} » dans un geste.`);
    const { ou = null, tour = null, etage = null, vers = null, pose = 'debout' } = g, buts = [ou, tour, vers].filter((x) => x !== null).length;
    if (buts !== 1 || (ou !== null && !point(ou)) || (tour !== null && !point(tour) && (typeof tour !== 'string' || !tour.trim() || tour.length > 80)) || (etage !== null && !entier(etage, 0, L.etageMax)) || !POSES.includes(pose) || (vers !== null && (typeof vers !== 'string' || vers.length > 200))) throw erreur('Saut mal formé : « ou » [x, z] (dm), « tour » (son nom ou son centre) et son étage, ou « vers » (un citoyen).');
    if (!ctx.libre(`s\0${citoyen}`, 1, L.sautMs, t)) throw erreur('Trop tôt : une téléportation toutes les 4 s au plus.', 429);
    if (!ctx.libre(`sh\0${citoyen}`, L.sautsParHeure, 3_600_000, t)) throw erreur(`Limite : ${L.sautsParHeure} téléportations par heure.`, 429);
    const ici = ctx.positionA_(citoyen, t), caches = new Set([...ctx.lire.bloqueurs(citoyen), ...ctx.lire.bloques(citoyen)]); let but, place = null;
    if (ou) { if (!praticable(ctx.carte().carte, ou[0], ou[1])) throw erreur('On ne peut pas se poser là : de l’eau, un mur, ou la fin du territoire.', 422); but = ou; }
    else if (tour) {
      const c = point(tour) ? tours(tour, 5)[0] : tourNommee(tour, ici); if (!c) throw erreur('Cette tour n’existe pas.', 404); if ((etage ?? 0) > c.etages - 1) throw erreur(`Cette tour a ${c.etages} étages : de 0 à ${c.etages - 1}.`);
      const e = Object.values(ctx.carte().places).find((x) => x.x === c.tour[0] && x.z === c.tour[1]); but = e?.porte ?? autourDe(c.tour, 130); place = { tour: c.tour, etage: etage ?? 0, ou: null, haut: 0, angle: 0, pose };
    } else {
      const qui = ctx.lire.citoyen(vers); if (!qui || vers === citoyen) throw erreur('Citoyen introuvable.', 404); if (caches.has(vers)) throw erreur('Vous ne pouvez pas vous approcher de cette personne.', 403, { genre: 'bloque' });
      const tr = ctx.trajets.get(vers), p = ctx.positionA_(vers, t); if (tr?.place?.tour) { but = [p[0], p[1]]; place = { tour: tr.place.tour, etage: tr.place.etage, ou: null, haut: 0, angle: 0, pose }; } else but = autourDe(tr?.place?.ou ?? p, 18);
    }
    if (!but) throw erreur('Pas de place libre à l’arrivée.', 409);
    for (const [cid, tr] of ctx.trajets) {   // jamais près de qui vous a bloqué ; pas dix fois par heure près de la même personne
      if (cid === citoyen || !memeEtage(place, tr.place) || loin(place ? place.tour : but, place ? tr.place.tour : pointDe(tr, t)) >= ctx.bloqueurDm) continue;
      if (ctx.lire.bloqueurs(citoyen).includes(cid)) throw erreur('Vous ne pouvez pas vous approcher de cette personne.', 403, { genre: 'bloque' });
      if (!ctx.arriver(citoyen, cid, t)) throw erreur('Vous êtes déjà venu près de cette personne 10 fois cette heure : laissez-lui de l’espace.', 429);
    }
    ctx.dansFenetre(`s\0${citoyen}`, 1, L.sautMs, t); ctx.dansFenetre(`sh\0${citoyen}`, L.sautsParHeure, 3_600_000, t);
    ctx.changer(citoyen, installation, place ?? undefined, but, t, true);
    return { saut: true, position: but, ...(place ? { place } : {}) };
  }
  // La bagarre (D73, src/combat.js) : aucune règle, de la physique seulement.
  const combat = creerCombat({ horloge: ctx.horloge, trajets: ctx.trajets, point: pointDe, memeEtage, positionA_: ctx.positionA_, existe: (c) => Boolean(ctx.lire.citoyen(c)), bloques: (a, b) => ctx.lire.bloqueurs(a).includes(b) || ctx.lire.bloques(a).includes(b), nom: ctx.nom, annoncer: (e) => ctx.envoyerCoup(e) });
  return {
    combat, tours, memeEtage, pointDe,
    tousLesObjets: () => [...objets].map(([cle, o]) => ({ cle, etat: o.etat })),
    oublier(t) { combat.oublier(t); const l = []; for (const [cle, o] of objets) if (o.le + L.objetGardeMs < t) { objets.delete(cle); l.push({ cle, etat: null }); } if (l.length) ctx.envoyerObjets(l); },
    // Recevoir un geste : mêmes contrôles que pour une parole (src/marche.js : controler), puis la place ou l'objet.
    faire(corps, { ip = '?' } = {}) {
      const t = ctx.horloge(); if (!corps || typeof corps !== 'object' || Array.isArray(corps)) throw erreur('Un geste est un objet signé.');
      for (const k of Object.keys(corps)) if (!CHAMPS.includes(k)) throw erreur(`Champ inconnu « ${k} » dans un geste.`);
      if (Buffer.byteLength(JSON.stringify(corps)) > L.taille) throw erreur('Geste trop grand.', 413);
      const { citoyen, installation, geste } = corps; if (!geste || typeof geste !== 'object' || Array.isArray(geste)) throw erreur('Un geste dit ce qu’il fait : « place », « objet », « saut » ou « coup ».');
      ctx.controler(corps, ip, t);
      if (geste.genre === 'place') return place(citoyen, installation, geste, t);
      if (geste.genre === 'objet') return objet(citoyen, geste, t);
      if (geste.genre === 'saut') return saut(citoyen, installation, geste, t);
      if (geste.genre === 'coup') {
        for (const k of Object.keys(geste)) if (!CHAMPS_COUP.includes(k)) throw erreur(`Champ inconnu « ${k} » dans un geste.`);
        return geste.coup === 'garde' ? combat.garde(citoyen) : combat.frapper(citoyen, String(geste.vers ?? ''), geste.coup);
      }
      throw erreur('Un geste dit ce qu’il fait : « place », « objet », « saut » ou « coup ».');
    },
  };
}
