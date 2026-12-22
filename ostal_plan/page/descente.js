// Descente de garage : rampe extérieure qui part du terrain naturel (altitude 0) et descend jusqu'au seuil d'une
// porte du sous-sol, tout droit ou avec un virage à 90°. Module pur (sans page) : profil en long, tracé, emprise au
// sol, portes possibles et points d'attention.
"use strict";

import { dans, distance } from "./geometrie.js";

// Repères courants pour une descente de garage de maison individuelle (à confirmer avec le terrassier et le PLU).
export const DESCENTE = {
  largeur: 3.5,        // m : 3 m mini pour une voiture, 3,5 m confortable entre deux murs
  pente: 15,           // % : pente conseillée ; au-delà de 18 % la voiture racle et la rampe glisse l'hiver
  pente_max: 18,
  palier: 5,           // m de plat devant la porte : la voiture est à l'horizontale quand la porte s'ouvre
  transition: 2,       // m à demi-pente en haut et en bas quand la pente dépasse 12 % (pour ne pas racler)
  seuil_transition: 12,
  mur: 0.2,            // épaisseur des murs de soutènement de chaque côté
  // virage à 90° : rayon pris sur l'axe de la rampe
  rayon: 7.5,
  rayon_interieur_min: 5,   // m : en dessous, il faut manœuvrer
  largeur_virage: 4.5,      // m conseillés dans le virage (l'arrière de la voiture ne suit pas l'avant)
  largeur_virage_min: 4,
  pente_virage: 12,         // % au plus dans le virage : côté intérieur, la pente est plus raide que sur l'axe
};

const virage = (d) => d.virage === "gauche" || d.virage === "droite";
const longueurArc = (d) => (d.rayon || DESCENTE.rayon) * Math.PI / 2;

// Profil en long, depuis la porte (s = 0, z = altitude du sous-sol) jusqu'au terrain (z = 0), s pris sur l'axe.
export function profil(d) {
  const D = Math.max(0, -(d.bas || 0)), p = Math.max(1, d.pente || DESCENTE.pente) / 100;
  const P = Math.max(0, d.palier ?? DESCENTE.palier), T = DESCENTE.transition, seuil = DESCENTE.seuil_transition / 100;
  const troncons = [];
  let s = 0, z = -D;
  const ajouter = (longueur, montee, nom) => {
    if (longueur <= 0.001) return;
    troncons.push({ nom, debut: s, fin: s + longueur, z0: z, z1: z + montee, pente: montee / longueur * 100 });
    s += longueur; z += montee;
  };
  ajouter(P, 0, "palier");
  let reste = D;
  if (virage(d) && reste > 0) {                           // le virage monte doucement, juste après le plat
    const pv = Math.min(p, DESCENTE.pente_virage / 100), L = longueurArc(d);
    const montee = Math.min(reste, L * pv);
    ajouter(montee / pv, montee, "virage");
    if (montee / pv < L - 0.001) ajouter(L - montee / pv, 0, "virage");   // virage plus long que la descente
    reste -= montee;
  }
  if (reste > 0.0005) {
    const enBas = !troncons.some((t) => t.nom === "virage");          // pas de transition après le virage (≤ 12 %)
    if (p > seuil && reste > T * p * (enBas ? 1 : 0.5)) {
      if (enBas) ajouter(T, T * p / 2, "transition");
      const r = reste - T * p / 2 - (enBas ? T * p / 2 : 0);
      ajouter(r / p, r, "rampe");
      ajouter(T, T * p / 2, "transition");
    } else ajouter(reste / p, reste, "rampe");
  }
  return { troncons, longueur: s, rampe: s - P, denivele: D };
}

// Altitude sur l'axe à la distance s de la porte.
export function altitude(pr, s) {
  for (const t of pr.troncons) if (s <= t.fin + 1e-9) return t.z0 + (t.z1 - t.z0) * Math.max(0, s - t.debut) / (t.fin - t.debut);
  return pr.troncons.length ? pr.troncons[pr.troncons.length - 1].z1 : 0;
}

// Point du tracé : à la distance s de la porte sur l'axe, décalé de k vers la droite (en sortant du garage).
// Renvoie aussi la direction (unitaire) de la rampe à cet endroit.
export function point(d, s, k = 0) {
  const fx = d.dx, fy = d.dy;
  const P = Math.max(0, d.palier ?? DESCENTE.palier);
  let cx, cy, hx, hy;
  if (!virage(d) || s <= P) { cx = d.x + fx * s; cy = d.y + fy * s; hx = fx; hy = fy; }
  else {
    const R = d.rayon || DESCENTE.rayon, L = longueurArc(d);
    // côté du virage : gauche en sortant du garage = (fy, -fx) sur le plan (y vers le bas)
    const sg = d.virage === "gauche" ? 1 : -1, lx = fy * sg, ly = -fx * sg;
    const ox = d.x + fx * P + lx * R, oy = d.y + fy * P + ly * R;     // centre du virage
    const a = Math.min(s - P, L) / R;
    cx = ox + R * (-lx * Math.cos(a) + fx * Math.sin(a)); cy = oy + R * (-ly * Math.cos(a) + fy * Math.sin(a));
    hx = fx * Math.cos(a) + lx * Math.sin(a); hy = fy * Math.cos(a) + ly * Math.sin(a);
    if (s > P + L) { cx += lx * (s - P - L); cy += ly * (s - P - L); hx = lx; hy = ly; }
  }
  return { x: cx - hy * k, y: cy + hx * k, hx, hy };
}

// Distances le long de l'axe où poser des points : chaque changement de pente, et tous les 40 cm dans le virage.
export function echantillons(d, pr = profil(d)) {
  const s = new Set([0, pr.longueur, ...pr.troncons.flatMap((t) => [t.debut, t.fin])]);
  if (virage(d)) {
    const P = Math.max(0, d.palier ?? DESCENTE.palier), L = longueurArc(d);
    const n = Math.max(8, Math.ceil(L / 0.4));
    for (let i = 0; i <= n; i++) if (P + L * i / n <= pr.longueur) s.add(P + L * i / n);
  }
  return [...s].map((v) => Math.round(v * 1e6) / 1e6).filter((v, i, t) => t.indexOf(v) === i).sort((a, b) => a - b);
}

// Contour au sol (avec les murs si demandé) : côté gauche de la porte vers le haut, puis côté droit en revenant.
export function emprise(d, avecMurs = true) {
  const pr = profil(d), w = (d.largeur || DESCENTE.largeur) / 2 + (avecMurs ? DESCENTE.mur : 0);
  const ss = echantillons(d, pr);
  const g = ss.map((s) => { const p = point(d, s, -w); return [p.x, p.y]; });
  const dr = ss.map((s) => { const p = point(d, s, w); return [p.x, p.y]; });
  return [...g, ...dr.reverse()];
}

// Portes des niveaux enterrés qui donnent dehors (côté d'aucune pièce de ce niveau) : là où une descente peut arriver.
// Les vantaux côte à côte sur le même mur (porte à deux battants) comptent pour une seule porte.
export function portesPossibles(plan) {
  const enterres = (plan.niveaux || []).filter((n) => n.altitude < -0.5);
  const out = [];
  for (const n of enterres) {
    const pieces = (plan.pieces || []).filter((p) => p.niveau === n.id);
    const portes = (plan.ouvertures || []).filter((o) => o.niveau === n.id && o.genre === "porte");
    const vues = new Set();
    for (const o of portes) {
      if (vues.has(o.id)) continue;
      // regroupe les vantaux alignés qui se touchent
      const groupe = [o];
      let encore = true;
      while (encore) {
        encore = false;
        for (const q of portes) {
          if (groupe.includes(q)) continue;
          if (groupe.some((g) => alignes(g, q) && touche(g, q))) { groupe.push(q); encore = true; }
        }
      }
      groupe.forEach((g) => vues.add(g.id));
      const pts = groupe.flatMap((g) => [[g.x1, g.y1], [g.x2, g.y2]]);
      const ux = o.x2 - o.x1, uy = o.y2 - o.y1, L = Math.hypot(ux, uy) || 1;
      const t = pts.map((q) => (q[0] * ux + q[1] * uy) / L);
      const a = pts[t.indexOf(Math.min(...t))], b = pts[t.indexOf(Math.max(...t))];
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nx = -uy / L, ny = ux / L;
      const dedans = (k) => pieces.some((p) => dans([m[0] + nx * k, m[1] + ny * k], p.points));
      const g1 = dedans(0.3), g2 = dedans(-0.3);
      if (g1 === g2) continue;                                        // porte intérieure (ou hors des pièces)
      const s = g1 ? -1 : 1;                                          // vers l'extérieur
      const piece = pieces.find((p) => dans([m[0] - nx * 0.3 * s, m[1] - ny * 0.3 * s], p.points));
      out.push({ ids: groupe.map((g) => g.id), niveau: n.id, bas: n.altitude, x: round(m[0]), y: round(m[1]),
                 dx: round(nx * s), dy: round(ny * s), largeur: round(distance(a, b)), piece: piece ? piece.nom : "" });
    }
  }
  return out.sort((p, q) => q.largeur - p.largeur);
}
const round = (v) => Math.round(v * 1000) / 1000 + 0;
function alignes(a, b) {
  const ux = a.x2 - a.x1, uy = a.y2 - a.y1, L = Math.hypot(ux, uy) || 1;
  const vx = b.x2 - b.x1, vy = b.y2 - b.y1, M = Math.hypot(vx, vy) || 1;
  if (Math.abs(ux * vy - uy * vx) / (L * M) > 0.02) return false;
  return Math.abs((b.x1 - a.x1) * uy - (b.y1 - a.y1) * ux) / L < 0.05;
}
function touche(a, b) {
  return [[a.x1, a.y1], [a.x2, a.y2]].some((p) => [[b.x1, b.y1], [b.x2, b.y2]].some((q) => distance(p, q) < 0.05));
}

// Points d'attention, du plus important au moins important : [{niveau: "attention"|"info", texte}].
export function verifier(d, terrain) {
  const r = [], pr = profil(d), largeur = d.largeur || 0;
  const f = (v, n = 1) => v.toFixed(n).replace(".", ",");
  if (d.pente > DESCENTE.pente_max)
    r.push({ niveau: "attention", texte: `Pente de ${f(d.pente)} % : trop raide (${DESCENTE.pente_max} % au plus), la voiture racle et la rampe glisse quand il gèle.` });
  if (largeur < 3) r.push({ niveau: "attention", texte: "Moins de 3 m de large entre les murs : juste pour une voiture, les rétroviseurs frôlent." });
  if (virage(d)) {
    const R = d.rayon || DESCENTE.rayon, ri = R - largeur / 2;
    if (ri < DESCENTE.rayon_interieur_min)
      r.push({ niveau: "attention", texte: `Virage serré : ${f(ri)} m à l'intérieur (${DESCENTE.rayon_interieur_min} m au moins), il faudrait manœuvrer. Augmenter le rayon.` });
    if (largeur < DESCENTE.largeur_virage_min)
      r.push({ niveau: "attention", texte: `${f(largeur)} m de large dans le virage : prévoir ${f(DESCENTE.largeur_virage_min, 0)} à ${f(DESCENTE.largeur_virage)} m, l'arrière de la voiture coupe le virage.` });
  }
  if (terrain) {
    const t = [terrain.x, terrain.y, terrain.x + terrain.largeur, terrain.y + terrain.profondeur];
    const dehors = emprise(d).some(([x, y]) => x < t[0] - 0.01 || y < t[1] - 0.01 || x > t[2] + 0.01 || y > t[3] + 0.01);
    if (dehors) r.push({ niveau: "attention", texte: virage(d)
      ? "La descente sort du terrain : essayer le virage de l'autre côté, un rayon plus petit ou une pente plus forte."
      : "La descente sort du terrain : la raccourcir (pente plus forte, palier plus court) ou la faire tourner (Virage)." });
  }
  if (virage(d)) {
    const v = pr.troncons.find((t) => t.nom === "virage");
    if (v) r.push({ niveau: "info", texte: `Le virage descend à ${f(v.pente)} % sur l'axe (côté intérieur un peu plus) : ${DESCENTE.pente_virage} % au plus dans une courbe.` });
    r.push({ niveau: "info", texte: "Murs de soutènement courbes : coffrage plus compliqué qu'une descente droite, donc un peu plus cher." });
  }
  r.push({ niveau: "info", texte: "En bas, un caniveau à grille devant la porte, relié à un puisard avec pompe de relevage si l'égout est moins profond que le sous-sol." });
  r.push({ niveau: "info", texte: "Murs de soutènement des deux côtés, avec un garde-corps en haut là où la chute dépasse 1 m." });
  if (pr.denivele > 0) r.push({ niveau: "info", texte: "Porte sectionnelle ou enroulable : une porte battante ne s'ouvre pas vers la rampe." });
  return r;
}
