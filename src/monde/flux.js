// Tenir le flux du Monde ouvert (qui passe, qui parle). Un navigateur ne revient tout seul que si sa connexion s'est coupée : à la première réponse
// refusée (429 : trop de monde à cette adresse ; 401 : une présentation signée ne sert qu'une fois), son EventSource se ferme pour de bon.
// Huitième audit : avant, le Monde restait alors figé, sans un mot, jusqu'au rechargement de la page. Ici, à chaque coupure, on en ouvre un neuf
// (signé de nouveau), après 5 s, puis 10, 20… jusqu'à deux minutes, avec un peu de hasard : mille visiteurs coupés ensemble ne reviennent pas ensemble.
// Aucun accès à la page : ce fichier s'essaie seul (tests/audit14-serveur-2.test.js).
// ouvrir() : rend un EventSource neuf ; dire(perdu) : appelé quand le flux manque depuis deux essais (vrai), et quand il revient (faux).
export function tenirFlux(ouvrir, { dire = () => {}, minuter = setTimeout, hasard = Math.random, premiere = 5000, plafond = 120_000 } = {}) {
  let flux = null, prevu = false, attente = premiere, rates = 0;
  function revenir() {
    if (prevu) return;
    prevu = true; rates += 1;
    if (rates === 2) dire(true);
    minuter(lancer, Math.round(attente * (0.75 + hasard() / 2)));
    attente = Math.min(plafond, attente * 2);
  }
  async function lancer() {
    prevu = false;
    let f;
    try { f = await ouvrir(); } catch { revenir(); return; }
    flux = f;
    const perdre = () => { if (flux !== f) return; flux = null; f.close(); revenir(); };
    // Le premier message, pas l'ouverture : un flux ouvert peut encore dire « refus ».
    f.addEventListener('message', () => { if (rates >= 2) dire(false); rates = 0; attente = premiere; });
    f.addEventListener('refus', perdre);
    f.addEventListener('error', perdre);
  }
  return { lancer };
}
