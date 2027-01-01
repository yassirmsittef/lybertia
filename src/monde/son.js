// Le son du Monde (D64) : tout est fabriqué ici, par WebAudio, sans aucun fichier : le vent, l'eau, la pluie, les oiseaux le
// jour, les grillons la nuit, la rumeur d'une ville, les pas, les moteurs. Il ne commence qu'après un geste (« Explorer »), et
// le choix « son » reste sur l'appareil. « Lire à voix haute » dit les paroles proches avec une voix INSTALLÉE sur l'appareil :
// une voix en ligne enverrait ce que disent les gens à une entreprise ; on ne s'en sert jamais.
const CLE = 'pays-son', CLE_VOIX = 'pays-voix';
const lireChoix = (k, defaut) => { try { return (localStorage.getItem(k) ?? defaut) === '1'; } catch { return defaut === '1'; } }, garder = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* sans stockage */ } };

export function creerSon() {
  let oui = lireChoix(CLE, '1'), voix = false, ctx = null, N = null, dernierPas = 0, prochainOiseau = 2, prochainGrillon = 1, temps = 0;
  const bruitBlanc = (s = 3, brun = false) => { const b = ctx.createBuffer(1, ctx.sampleRate * s, ctx.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i += 1) { const x = Math.random() * 2 - 1; if (brun) { l = (l + 0.02 * x) / 1.02; d[i] = l * 3.5; } else d[i] = x; } return b; };
  // Une nappe : un bruit en boucle, un filtre, un volume.
  function nappe(tampon, type, frequence, q = 0.7) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = tampon; s.loop = true; f.type = type; f.frequency.value = frequence; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(N.maitre); s.start(0, Math.random() * 2); return { f, g };
  }
  function construire() {
    ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
    const maitre = ctx.createGain(), c = ctx.createDynamicsCompressor(); maitre.gain.value = 0; maitre.connect(c).connect(ctx.destination);
    N = { maitre, blanc: bruitBlanc(), brun: bruitBlanc(4, true) };
    Object.assign(N, { vent: nappe(N.brun, 'bandpass', 320, 0.5), eau: nappe(N.blanc, 'bandpass', 620, 0.4), ressac: nappe(N.brun, 'lowpass', 500), pluie: nappe(N.blanc, 'highpass', 1900), ville: nappe(N.brun, 'lowpass', 190), roulement: nappe(N.brun, 'lowpass', 420) });
    const m1 = ctx.createOscillator(), m2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); m1.type = 'sawtooth'; m2.type = 'triangle'; f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0; m1.connect(f); m2.connect(f); f.connect(g).connect(maitre); m1.start(); m2.start(); N.moteur = { m1, m2, f, g };
  }
  const vers = (p, v, t = 0.4) => p.setTargetAtTime(v, ctx.currentTime, t);
  // Une note brève : deux ou trois traits d'oiseau, un grillon, un signal.
  function note(f0, f1, duree, volume, type = 'sine', dans = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner(), t = ctx.currentTime + dans; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + duree); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + duree * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + duree); p.pan.value = Math.random() * 1.6 - 0.8; o.connect(g).connect(p).connect(N.maitre); o.start(t); o.stop(t + duree + 0.02);
  }
  function souffle(frequence, duree, volume, type = 'lowpass') { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime; s.buffer = N.blanc; f.type = type; f.frequency.value = frequence; g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + duree); s.connect(f).connect(g).connect(N.maitre); s.start(t, Math.random() * 2, duree + 0.05); }
  const pret = () => Boolean(oui && ctx && ctx.state === 'running');
  return {
    allume: () => oui, lit: () => voix,
    demarrer() { if (!oui) return; if (!ctx) construire(); ctx.resume?.(); vers(N.maitre.gain, 0.8, 0.8); },
    arreter() { if (ctx) vers(N.maitre.gain, 0, 0.3); },
    basculer() { oui = !oui; garder(CLE, oui); if (oui) this.demarrer(); else this.arreter(); },
    // Rend faux s'il n'y a aucune voix installée.
    basculerVoix() { if (!voix && !(globalThis.speechSynthesis?.getVoices() ?? []).some((v) => v.localService)) return false; voix = !voix; garder(CLE_VOIX, voix); if (!voix) globalThis.speechSynthesis.cancel(); return true; },
    parole(x, distance) {
      if (pret()) note(x.genre === 'humain' ? 520 : 760, x.genre === 'humain' ? 620 : 900, 0.12, 0.05);
      if (!voix || document.hidden) return;
      const l = (x.langues?.[0] ?? document.documentElement.lang ?? 'fr').slice(0, 2), V = speechSynthesis.getVoices().filter((v) => v.localService), v = V.find((y) => y.lang.slice(0, 2) === l) ?? V[0]; if (!v) return;
      const u = new SpeechSynthesisUtterance(x.texte); u.voice = v; u.lang = v.lang; u.volume = Math.max(0.25, 1 - distance / 40); let h = 0; for (const c of x.de) h = (h * 31 + c.charCodeAt(0)) >>> 0; u.pitch = 0.75 + (h % 60) / 100; speechSynthesis.speak(u);
    },
    clic() { if (pret()) { souffle(2600, 0.03, 0.10, 'bandpass'); note(1500, 1100, 0.03, 0.02, 'square'); } },
    coup(effet, l) { if (!pret()) return; const v = Math.max(0.05, 1 - l / 40); if (effet === 'vide') souffle(900, 0.14, 0.10 * v, 'bandpass'); else if (effet === 'pare') { souffle(700, 0.10, 0.22 * v); note(180, 120, 0.08, 0.05 * v, 'triangle'); } else { souffle(300, 0.16, 0.42 * v); note(120, 48, 0.16, 0.14 * v, 'sine', 0.01); if (effet === 'sol') { souffle(160, 0.35, 0.5 * v); note(70, 34, 0.3, 0.16 * v, 'sine', 0.22); } } },
    saut() { if (pret()) { note(260, 1250, 0.32, 0.05); note(390, 1900, 0.40, 0.025, 'triangle', 0.05); souffle(1800, 0.35, 0.05, 'bandpass'); } },
    frottement() { if (pret()) souffle(420, 0.25, 0.07); },
    verser() { if (pret()) for (let k = 0; k < 7; k += 1) note(420 + k * 45 + Math.random() * 120, 700 + k * 60, 0.10, 0.02, 'sine', k * 0.12); },
    choc(v) { if (pret() && v > 3) souffle(260, 0.22, Math.min(0.5, v / 40)); },
    // a : ce qu'il y a autour (monde.js, ambiance).
    vivre(dt, a) {
      if (!pret() || !a.actif) return;
      temps += dt; const haut = Math.min(1, Math.max(0, a.hauteur) / 60), air = Math.min(1, a.vitesse / 60), bas = 1 - haut;
      vers(N.vent.g.gain, 0.05 + 0.2 * haut + 0.35 * air + Math.min(0.15, Math.max(0, a.altitude) / 2500) + 0.03 * Math.sin(temps * 0.5)); vers(N.vent.f.frequency, 260 + 500 * air + 120 * Math.sin(temps * 0.31));
      vers(N.eau.g.gain, 0.045 * a.eau * bas * (0.8 + 0.2 * Math.sin(temps * 1.1))); vers(N.ressac.g.gain, 0.22 * a.eau * bas * (0.5 + 0.5 * Math.sin(temps * 0.55))); vers(N.pluie.g.gain, 0.09 * a.pluie); vers(N.ville.g.gain, 0.22 * (a.ville || 0) * bas);
      const m = a.vehicule, v = a.vitesse, M = N.moteur, r = { voiture: [42, 2.6, 0.075, 300], avion: [64, 1.1, 0.14, 420], bateau: [34, 2.2, 0.09, 240] }[m];
      vers(M.g.gain, r ? r[2] * (0.45 + Math.min(1, v / 40)) : 0, 0.12); if (r) { vers(M.m1.frequency, r[0] + v * r[1], 0.08); vers(M.m2.frequency, (r[0] + v * r[1]) * 1.5, 0.08); vers(M.f.frequency, r[3] + v * 14, 0.1); }
      vers(N.roulement.g.gain, (m === 'voiture' || m === 'velo') && a.hauteur < 0.5 ? Math.min(0.2, v / 90) : 0, 0.12);
      if (!m && !a.vol && a.pas - dernierPas > 0.82) { dernierPas = a.pas; souffle(a.dur ? 1500 : 520, 0.09, a.dur ? 0.05 : 0.09); } else if (a.pas < dernierPas) dernierPas = a.pas;
      if (a.nuit < 0.4 && a.pluie < 0.4 && a.hauteur < 40 && (prochainOiseau -= dt * (0.25 + a.foret)) < 0) { prochainOiseau = 1.5 + Math.random() * 4; const f = 2200 + Math.random() * 2600; for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k += 1) note(f * (1 + Math.random() * 0.2), f * (0.75 + Math.random() * 0.6), 0.09 + Math.random() * 0.08, 0.016 + 0.02 * a.foret, 'sine', k * 0.14); }
      if (a.nuit > 0.6 && a.pluie < 0.4 && a.hauteur < 20 && !a.dur && (prochainGrillon -= dt) < 0) { prochainGrillon = 0.5 + Math.random() * 1.2; for (let k = 0; k < 3; k += 1) note(4300, 4250, 0.035, 0.012, 'triangle', k * 0.055); }
    },
  };
}
