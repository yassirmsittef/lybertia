// Un rendu Markdown → HTML, petit et prudent, pour le site public (le registre des décisions, le journal de construction).
// Il ne connaît que ce que ces documents emploient : titres, paragraphes, listes, tableaux, citations, blocs de code, code
// en ligne, gras, italique, liens, filets. Tout le texte est échappé d'abord : aucun HTML du document ne passe tel quel.
// lien(adresse) → l'adresse à servir, ou null pour n'écrire que le texte (un lien vers un fichier privé, par exemple).
// Module pur.
export const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function enLigne(texte, lien) {
  // Le code en ligne est mis de côté (rien ne s'y interprète), puis le reste : liens, gras, italique.
  const codes = [];
  let t = echapper(texte).replace(/`([^`]+)`/g, (_m, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, libelle, adresse) => {
    const a = lien(adresse.replace(/&amp;/g, '&'));
    return a ? `<a href="${echapper(a)}">${libelle}</a>` : libelle;
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(«])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return t.replace(/\u0000(\d+)\u0000/g, (_m, i) => `<code>${codes[Number(i)]}</code>`);
}
export const ancre = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export function markdownVersHtml(source, { lien = (a) => (/^https:\/\//.test(a) ? a : null), niveauMin = 2 } = {}) {
  const lignes = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
  const sortie = [];
  let i = 0;
  const cellules = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lignes.length) {
    const l = lignes[i];
    if (!l.trim()) { i += 1; continue; }
    if (/^```/.test(l)) {
      const bloc = [];
      for (i += 1; i < lignes.length && !/^```/.test(lignes[i]); i += 1) bloc.push(lignes[i]);
      i += 1;
      sortie.push(`<pre><code>${echapper(bloc.join('\n'))}</code></pre>`);
      continue;
    }
    const titre = /^(#{1,6})\s+(.*)$/.exec(l);
    if (titre) {
      const n = Math.min(6, Math.max(niveauMin, titre[1].length + niveauMin - 1));
      sortie.push(`<h${n} id="${ancre(titre[2])}">${enLigne(titre[2], lien)}</h${n}>`);
      i += 1; continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(l)) { sortie.push('<hr>'); i += 1; continue; }
    if (/^\|/.test(l) && i + 1 < lignes.length && /^\|?\s*:?-{3,}/.test(lignes[i + 1])) {
      const tete = cellules(l);
      i += 2;
      const rangs = [];
      for (; i < lignes.length && /^\|/.test(lignes[i]); i += 1) rangs.push(cellules(lignes[i]));
      sortie.push(`<div class="defile"><table><thead><tr>${tete.map((c) => `<th scope="col">${enLigne(c, lien)}</th>`).join('')}</tr></thead><tbody>${rangs.map((r) => `<tr>${r.map((c) => `<td>${enLigne(c, lien)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^>\s?/.test(l)) {
      const bloc = [];
      for (; i < lignes.length && /^>\s?/.test(lignes[i]); i += 1) bloc.push(lignes[i].replace(/^>\s?/, ''));
      // Le contenu d'une citation a ses propres titres, listes et paragraphes : il se rend comme le reste.
      sortie.push(`<blockquote>${markdownVersHtml(bloc.join('\n'), { lien, niveauMin })}</blockquote>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordonnee = /^\s*\d+\./.test(l), items = [];
      for (; i < lignes.length && (/^\s*([-*]|\d+\.)\s+/.test(lignes[i]) || (/^\s{2,}\S/.test(lignes[i]) && items.length)); i += 1) {
        if (/^\s*([-*]|\d+\.)\s+/.test(lignes[i]) && !/^\s{3,}/.test(lignes[i])) items.push(lignes[i].replace(/^\s*([-*]|\d+\.)\s+/, ''));
        else items[items.length - 1] += ` ${lignes[i].trim()}`;
      }
      const balise = ordonnee ? 'ol' : 'ul';
      sortie.push(`<${balise}>${items.map((x) => `<li>${enLigne(x, lien)}</li>`).join('')}</${balise}>`);
      continue;
    }
    const para = [];
    for (; i < lignes.length && lignes[i].trim() && !/^(#{1,6}\s|```|>|\||\s*([-*]|\d+\.)\s+|-{3,}\s*$)/.test(lignes[i]); i += 1) para.push(lignes[i].trim());
    if (!para.length) { para.push(l.trim()); i += 1; }
    sortie.push(`<p>${enLigne(para.join(' '), lien)}</p>`);
  }
  return sortie.join('\n');
}
