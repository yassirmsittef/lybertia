// L'accueil (D68) : l'heure qu'il fait dans le pays, et la lumière qui va avec. On peut faire glisser l'heure, chez soi seulement.
import { enClair, heureDuPays, vuesDe } from '/heures.js';
const une = document.querySelector('.une'), curseur = document.getElementById('heure'), dit = document.getElementById('heure-dite'), retour = document.getElementById('maintenant');
const depart = Number(une.dataset.ms), charge = performance.now(), calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
const [fa, fb, da, db] = ['fond-a', 'fond-b', 'devant-a', 'devant-b'].map((c) => une.querySelector(`.${c}`)), pretes = new Map();
const heureVraie = () => heureDuPays(depart + performance.now() - charge);
const haut = matchMedia('(max-aspect-ratio: 4/5)');
function charger(n) { const f = `${n}${haut.matches ? '-haut' : ''}`; if (!pretes.has(f)) { const i = new Image(); pretes.set(f, i.decode ? (i.src = `/images/${f}.webp`, i.decode().catch(() => {})) : Promise.resolve()); } return pretes.get(f); }
let tour = 0, choisie = null;
async function montrer(h) {
  const { a, b, part } = vuesDe(h), t = tour += 1; dit.textContent = enClair(h); curseur.setAttribute('aria-valuetext', dit.textContent);
  await Promise.all([charger(a), part > 0 ? charger(b) : null]); if (t !== tour && choisie === null) return;
  const poser = (e, n) => { if (e.dataset.n === n) return; e.dataset.n = n; e.style.setProperty('--v', `url(/images/${n}.webp)`); e.style.setProperty('--p', `url(/images/${n}-haut.webp)`); };
  for (const e of [fa, da]) poser(e, a); for (const e of [fb, db]) { if (part > 0) poser(e, b); e.style.opacity = part; }
}
const suivre = () => { if (choisie !== null) return; const h = heureVraie(); curseur.value = h; montrer(h); };
curseur.addEventListener('input', () => { choisie = Number(curseur.value); retour.hidden = false; montrer(choisie); });
curseur.addEventListener('pointerdown', () => { for (const n of ['aube', 'matin', 'midi', 'soir', 'dore', 'nuit']) charger(n); }, { once: true });
retour.addEventListener('click', () => { choisie = null; retour.hidden = true; suivre(); curseur.focus(); });
suivre(); setInterval(suivre, 5000);
// En descendant, le nom se couche derrière les tours.
if (!calme) { const nom = une.querySelector('h1 span'); let attendu = false; addEventListener('scroll', () => { if (attendu) return; attendu = true; requestAnimationFrame(() => { attendu = false; if (scrollY < innerHeight) nom.style.setProperty('--couche', `${scrollY * 0.62}px`); }); }, { passive: true }); }
