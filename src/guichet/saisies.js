// Ce que quelqu'un est en train d'écrire survit quand le guichet se redessine (huitième audit).
//
// Le guichet relit le Pays toutes les huit secondes et refait ses cartes. Avant, tout ce qui était tapé s'effaçait dès que quelqu'un d'autre
// agissait et que le champ n'avait plus le curseur : une proposition, un prix, une case cochée, la constitution ouverte.
//   · Une carte où quelque chose est entamé (un champ changé, ou qui a le curseur) reste telle quelle, avec ses boutons : ce que la personne
//     voit est ce sur quoi elle écrit. Les autres cartes se mettent à jour. La carte gardée dit s'il y a du nouveau.
//   · Après un geste réussi, sa carte se refait. Ce qui était entamé dans ses AUTRES formulaires y est remis, sauf dans une liste (la même
//     place peut y être devenue une autre commande, une autre personne : un texte ne change jamais de destinataire).
//   · Un passage déplié le reste.
// Aucun accès au Pays : ce fichier s'essaie seul (tests/audit14-pages.test.js).

const CHAMPS = 'input, textarea, select', SANS_TEXTE = ['submit', 'button', 'reset', 'image', 'hidden'];
const parDefaut = (s) => { const o = [...s.options], i = o.findIndex((x) => x.defaultSelected); return i < 0 ? 0 : i; };
export function entame(c) {
  if (SANS_TEXTE.includes(c.type) || c.dataset?.garde) return false;   // data-garde : ce texte est déjà gardé ailleurs (les brouillons d'un fil)
  if (c.type === 'checkbox' || c.type === 'radio') return c.checked !== c.defaultChecked;
  if (c.tagName === 'SELECT') return !c.multiple && c.options.length > 0 && c.selectedIndex !== parDefaut(c);
  return c.value !== c.defaultValue;
}
const champs = (e) => [...e.querySelectorAll(CHAMPS)];
export const enCours = (carte, actif = null) => champs(carte).some((c) => entame(c) || (c === actif && !SANS_TEXTE.includes(c.type)));

const titre = (carte) => carte.id || carte.querySelector('h2, summary')?.textContent || null;
const nomDe = (f) => JSON.stringify([champs(f).map((c) => c.name), f.querySelector('button[type=submit]')?.textContent ?? '']);
const seuls = (carte) => {
  const par = new Map();
  for (const f of carte.querySelectorAll('form')) { const n = nomDe(f); par.set(n, par.has(n) || f.closest('li') ? null : f); }
  return par;
};
function remettre(vieille, neuve, envoye) {
  const la = seuls(neuve);
  for (const [n, f] of seuls(vieille)) {
    const g = f && f !== envoye ? la.get(n) : null;
    if (!g) continue;
    const vers = champs(g);
    champs(f).forEach((c, i) => {
      if (!entame(c)) return;
      if (c.type === 'checkbox' || c.type === 'radio') vers[i].checked = c.checked;
      else vers[i].value = c.value;
      vers[i].dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
}
const deplies = (carte) => {
  const vus = new Map(), l = [];
  for (const d of carte.querySelectorAll('details')) { const s = d.querySelector('summary')?.textContent ?? '', n = vus.get(s) ?? 0; vus.set(s, n + 1); l.push([`${s}\0${n}`, d]); }
  return l;
};
const redeplier = (vieille, neuve) => { const etats = new Map(deplies(vieille).map(([k, d]) => [k, d.open])); for (const [k, d] of deplies(neuve)) if (etats.has(k)) d.open = etats.get(k); };

// Met les cartes « neuves » dans la page. actif : l'élément qui a le curseur. fini : le bouton du geste qui vient de réussir (sa carte se refait).
// tout : la personne a demandé autre chose (un autre citoyen, une autre identité) : rien n'est gardé.
// nouveau(carte) : appelé pour une carte gardée dont le contenu aurait changé. Rend le nombre de cartes gardées.
export function poserCartes(page, neuves, { actif = null, fini = null, tout = false, nouveau = () => {} } = {}) {
  const vieilles = new Map();
  if (!tout) for (const c of page.children) { const t = titre(c); if (t && !vieilles.has(t)) vieilles.set(t, c); }
  let gardees = 0;
  const voulues = neuves.map((n) => {
    const t = titre(n), v = t ? vieilles.get(t) : null;
    if (!v) return n;
    vieilles.delete(t);
    if (!(fini && v.contains(fini)) && enCours(v, actif)) { gardees += 1; nouveau(v, n); return v; }
    if (fini && v.contains(fini)) remettre(v, n, fini.closest('form'));
    redeplier(v, n);
    return n;
  });
  // Une carte gardée ne quitte jamais la page, même un instant : elle y perdrait le curseur.
  for (const c of [...page.children]) if (!voulues.includes(c)) c.remove();
  let ici = page.firstElementChild;
  for (const c of voulues) if (c === ici) ici = ici.nextElementSibling; else page.insertBefore(c, ici);
  return gardees;
}
