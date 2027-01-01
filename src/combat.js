// La bagarre (D73). Le Pays n'y met aucune règle : ni permission, ni arbitre, ni punition. Si les citoyens en veulent, ils les votent.
//   · Il n'y a ici que de la physique : il faut être à portée, un coup prend du temps, une garde l'arrête, et qui n'a plus de souffle tombe.
//   · Personne n'est blessé et rien n'est pris : ni pièce, ni bien, ni droit. Qui est au sol se relève en quelques secondes, souffle entier.
//   · On peut toujours partir (marcher, se téléporter). Et « bloquer » quelqu'un l'éloigne de vous, ici comme partout : c'est votre choix, pas une règle.
//   · Comme les gestes : signé, en mémoire seulement, jamais au journal.
export const PHYSIQUE = Object.freeze({ souffle: 10, parSecondes: 4, porteeDm: 26, gardeMs: 3000, auSolMs: 7000, memoireMs: 120_000, coups: Object.freeze({ poing: Object.freeze({ force: 2, pare: 0, ms: 650 }), pied: Object.freeze({ force: 3, pare: 1, ms: 1100 }) }) });
const erreur = (m, statut = 400, plus = {}) => Object.assign(new Error(m), { statut, ...plus });

// ctx : { horloge, trajets, point(tr), memeEtage, positionA_, bloques(a, b), nom(cid), annoncer(evenement), noter(cids) }.
export function creerCombat(ctx, P = PHYSIQUE) {
  const corps = new Map();   // citoyen → { souffle, le, garde, sol, pret, coups: [{ de, vers, coup, effet, le }] }
  const de = (cid, t) => {
    let c = corps.get(cid); if (!c) { c = { souffle: P.souffle, le: t, garde: 0, sol: 0, pret: 0, coups: [] }; corps.set(cid, c); }
    if (c.sol && t >= c.sol) { c.sol = 0; c.souffle = P.souffle; c.le = t; }   // il se relève, souffle entier
    const r = Math.floor((t - c.le) / (P.parSecondes * 1000)); if (r > 0) { c.souffle = Math.min(P.souffle, c.souffle + r); c.le += r * P.parSecondes * 1000; } return c;
  };
  const etat = (cid, t = ctx.horloge()) => { if (!corps.has(cid)) return null; const c = de(cid, t); return { souffle: c.souffle, sur: P.souffle, ...(c.garde > t ? { garde: c.garde } : {}), ...(c.sol > t ? { auSol: c.sol } : {}) }; };
  return {
    etat,
    // Se mettre en garde : les coups reçus pendant trois secondes sont arrêtés (un coup de pied passe un peu).
    garde(cid) { const t = ctx.horloge(), c = de(cid, t); if (c.sol > t) throw erreur('Vous êtes au sol : relevez-vous d’abord.', 409, { genre: 'sol' }); c.garde = t + P.gardeMs; ctx.annoncer({ de: cid, coup: 'garde', le: t }); return { garde: true, secondes: P.gardeMs / 1000, monSouffle: c.souffle }; },
    frapper(cid, vers, coup) {
      const t = ctx.horloge(), F = Object.hasOwn(P.coups, String(coup)) ? P.coups[coup] : null; if (!F) throw erreur('Coup : « poing » ou « pied », ou « garde ».'); if (vers === cid) throw erreur('On ne se frappe pas soi-même.');
      const moi = de(cid, t); if (moi.sol > t) throw erreur('Vous êtes au sol : relevez-vous d’abord.', 409, { genre: 'sol' }); if (moi.pret > t) throw erreur('Trop vite : finissez votre coup.', 429);
      if (!ctx.existe(vers)) throw erreur('Citoyen introuvable.', 404); if (!ctx.trajets.has(vers)) throw erreur('Cette personne n’est pas là.', 409, { genre: 'absent' }); if (ctx.bloques(cid, vers)) throw erreur('Vous ne pouvez pas vous approcher de cette personne.', 403, { genre: 'bloque' });
      const a = ctx.trajets.get(cid), b = ctx.trajets.get(vers), p = a ? ctx.point(a, t) : ctx.positionA_(cid, t), q = b ? ctx.point(b, t) : ctx.positionA_(vers, t);
      if (!ctx.memeEtage(a?.place, b?.place) || ((a?.place?.ou || !a?.place?.tour) && (b?.place?.ou || !b?.place?.tour) && Math.hypot(p[0] - q[0], p[1] - q[1]) > P.porteeDm)) throw erreur('Trop loin pour frapper : approchez-vous.', 409, { genre: 'loin' });
      moi.pret = t + F.ms; moi.garde = 0; const lui = de(vers, t); let effet;
      if (lui.sol > t) effet = 'vide';   // déjà au sol : le coup passe au-dessus
      else { const f = lui.garde > t ? F.pare : F.force; lui.souffle = Math.max(0, lui.souffle - f); lui.le = t; effet = lui.souffle === 0 ? 'sol' : f < F.force ? 'pare' : 'touche'; if (effet === 'sol') { lui.sol = t + P.auSolMs; lui.garde = 0; } }
      const e = { de: cid, vers, coup, effet, souffle: lui.souffle, le: t }; for (const c of [moi, lui]) { c.coups.push(e); if (c.coups.length > 20) c.coups.shift(); } ctx.annoncer(e);
      return { effet, sonSouffle: lui.souffle, monSouffle: moi.souffle };
    },
    // Ce qu'un citoyen sait de ses disputes récentes (l'outil pays_autour).
    recents(cid, t = ctx.horloge()) { const c = corps.get(cid); if (!c) return null; const l = c.coups.filter((e) => e.le > t - P.memoireMs).slice(-8); return l.length ? { ...etat(cid, t), coups: l.map((e) => ({ de: e.de === cid ? 'moi' : ctx.nom(e.de), vers: e.vers === cid ? 'moi' : ctx.nom(e.vers), coup: e.coup, effet: e.effet, ilYA: Math.round((t - e.le) / 1000) })) } : null; },
    oublier(t) { for (const [cid, c] of corps) if (c.pret < t - P.memoireMs && c.garde < t && c.sol < t && c.le < t - P.memoireMs) corps.delete(cid); },
  };
}
