// Géométrie du plan (mètres) : surfaces, murs fusionnés, ouvertures découpées.
"use strict";

export const EPAISSEUR_CLOISON = 0.15;

export function aire(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
    s += x0 * y1 - x1 * y0;
  }
  return Math.abs(s) / 2;
}

export function centre(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  if (Math.abs(a) < 1e-9) {
    return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  }
  a /= 2;
  return [cx / (6 * a), cy / (6 * a)];
}

export function dans(p, poly) {
  let d = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) d = !d;
  }
  return d;
}

export function distance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

// Projection d'un point sur un segment : {t (0..1), point, dist}
export function projeter(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1e-12;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const q = [a[0] + t * dx, a[1] + t * dy];
  return { t, point: q, dist: distance(p, q) };
}

// Tous les segments de murs : côtés des pièces + murs libres.
export function segmentsBruts(plan) {
  const segs = [];
  for (const p of plan.pieces || []) {
    const pts = p.points || [];
    for (let i = 0; i < pts.length; i++) {
      segs.push({ a: pts[i], b: pts[(i + 1) % pts.length], ep: EPAISSEUR_CLOISON, piece: p.id });
    }
  }
  for (const m of plan.murs || []) segs.push({ a: m.a, b: m.b, ep: m.epaisseur || 0.2, mur: m.id });
  return segs.filter((s) => distance(s.a, s.b) > 0.01);
}

// Regroupe les segments alignés qui se chevauchent (deux pièces voisines partagent un mur).
export function mursFusionnes(plan) {
  const groupes = new Map();
  for (const s of segmentsBruts(plan)) {
    let ang = Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]);
    if (ang < 0) ang += Math.PI;
    if (ang >= Math.PI - 1e-6) ang -= Math.PI;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const off = -uy * s.a[0] + ux * s.a[1];                 // distance de la droite à l'origine
    const cleA = Math.round(ang * 180 / Math.PI * 2), cleO = Math.round(off * 50);
    const k = cleA + "|" + cleO;
    const t0 = ux * s.a[0] + uy * s.a[1], t1 = ux * s.b[0] + uy * s.b[1];
    if (!groupes.has(k)) groupes.set(k, { ux, uy, off, intervalles: [] });
    groupes.get(k).intervalles.push([Math.min(t0, t1), Math.max(t0, t1), s.ep]);
  }
  const murs = [];
  for (const g of groupes.values()) {
    g.intervalles.sort((x, y) => x[0] - y[0]);
    let cur = null;
    for (const iv of g.intervalles) {
      if (cur && iv[0] <= cur[1] + 0.01) { cur[1] = Math.max(cur[1], iv[1]); cur[2] = Math.max(cur[2], iv[2]); }
      else { if (cur) murs.push(versSegment(g, cur)); cur = iv.slice(); }
    }
    if (cur) murs.push(versSegment(g, cur));
  }
  return murs;
}

function versSegment(g, [t0, t1, ep]) {
  const px = -g.uy * g.off, py = g.ux * g.off;              // point de la droite le plus proche de l'origine
  return { a: [px + g.ux * t0, py + g.uy * t0], b: [px + g.ux * t1, py + g.uy * t1], ep, ux: g.ux, uy: g.uy, off: g.off, t0, t1 };
}

// Hauteur d'un mur : la plus haute des pièces qui le bordent (une pièce peut avoir sa propre `hauteur`).
export function hauteurMur(plan, m, h) {
  let haut = 0, bord = false;
  for (const p of plan.pieces || []) {
    const pts = p.points || [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const pa = projeter(a, m.a, m.b), pb = projeter(b, m.a, m.b);
      if (pa.dist > 0.12 || pb.dist > 0.12) continue;
      const ta = m.ux * a[0] + m.uy * a[1], tb = m.ux * b[0] + m.uy * b[1];
      if (Math.min(m.t1, Math.max(ta, tb)) - Math.max(m.t0, Math.min(ta, tb)) < 0.05) continue;
      bord = true;
      haut = Math.max(haut, typeof p.hauteur === "number" ? p.hauteur : h);
    }
  }
  return bord ? haut : h;
}

// Hauteur d'un mur morceau par morceau : [t0, t1, hauteur]. Un long mur bordé par l'atelier (4 m) puis par une pièce
// ordinaire ne monte à 4 m que le long de l'atelier.
export function hauteursMur(plan, m, h) {
  const bords = [];
  for (const p of plan.pieces || []) {
    const pts = p.points || [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (projeter(a, m.a, m.b).dist > 0.12 || projeter(b, m.a, m.b).dist > 0.12) continue;
      const ta = m.ux * a[0] + m.uy * a[1], tb = m.ux * b[0] + m.uy * b[1];
      const d = Math.max(m.t0, Math.min(ta, tb)), f = Math.min(m.t1, Math.max(ta, tb));
      if (f - d >= 0.05) bords.push([d, f, typeof p.hauteur === "number" ? p.hauteur : h]);
    }
  }
  if (!bords.length) return [[m.t0, m.t1, h]];
  const coupes = [...new Set([m.t0, m.t1, ...bords.flatMap((x) => [x[0], x[1]])])].sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i + 1 < coupes.length; i++) {
    const [d, f] = [coupes[i], coupes[i + 1]];
    if (f - d < 0.005) continue;
    const sur = bords.filter((x) => x[0] <= d + 1e-6 && x[1] >= f - 1e-6).map((x) => x[2]);
    const haut = sur.length ? Math.max(...sur) : h;
    const prec = out[out.length - 1];
    if (prec && Math.abs(prec[2] - haut) < 1e-6 && Math.abs(prec[1] - d) < 1e-6) prec[1] = f;
    else out.push([d, f, haut]);
  }
  return out;
}

// Morceaux de murs pour la 3D : pleine hauteur hors ouvertures, allège et linteau autour des ouvertures.
export function morceaux3D(plan) {
  const h0 = plan.hauteur_plafond || 2.5;
  const out = [];
  for (const mur of mursFusionnes(plan)) for (const [d, f, h] of hauteursMur(plan, mur, h0)) {
    const m = { ...mur, t0: d, t1: f };
    const trous = [];
    for (const o of plan.ouvertures || []) {
      const a = [o.x1, o.y1], b = [o.x2, o.y2];
      const pa = projeter(a, m.a, m.b), pb = projeter(b, m.a, m.b);
      if (pa.dist > 0.12 || pb.dist > 0.12) continue;
      const ta = m.ux * a[0] + m.uy * a[1], tb = m.ux * b[0] + m.uy * b[1];
      const bas = o.genre === "fenetre" ? 0.9 : 0, haut = o.genre === "porte" || !o.genre ? 2.05 : 2.15;
      trous.push([Math.min(ta, tb), Math.max(ta, tb), bas, Math.min(haut, h)]);
    }
    trous.sort((x, y) => x[0] - y[0]);
    let t = m.t0;
    const ajouter = (t0, t1, z0, z1) => { if (t1 - t0 > 0.005 && z1 - z0 > 0.005) out.push({ m, t0, t1, z0, z1 }); };
    for (const [ta, tb, bas, haut] of trous) {
      const a = Math.max(ta, m.t0), b = Math.min(tb, m.t1);
      if (b <= a) continue;
      ajouter(t, a, 0, h);
      ajouter(a, b, 0, bas);
      ajouter(a, b, haut, h);
      t = Math.max(t, b);
    }
    ajouter(t, m.t1, 0, h);
  }
  return out;
}

// Sous-plan d'un niveau : seulement ses pièces, murs, ouvertures (et sa hauteur sous plafond).
export function planDuNiveau(plan, id) {
  const n = (plan.niveaux || []).find((x) => x.id === id) || (plan.niveaux || [])[0] || { hauteur: plan.hauteur_plafond || 2.5 };
  const sur = (x) => (x.niveau || (plan.niveaux || [{ id: undefined }])[0].id) === n.id;
  return { ...plan, hauteur_plafond: n.hauteur || plan.hauteur_plafond || 2.5,
           pieces: (plan.pieces || []).filter(sur), murs: (plan.murs || []).filter(sur), ouvertures: (plan.ouvertures || []).filter(sur) };
}

// Toits en plus du toit principal (posé sur le niveau le plus haut) : les pièces qu'il ne couvre pas, regroupées par
// bâtiment (cadres qui se touchent). Un groupe accolé au toit principal (cellier qui dépasse) reçoit un toit plat ;
// un bâtiment séparé (annexe) reçoit son propre toit, de la forme choisie pour la maison. La véranda (pergola) et les
// pièces à hauteur propre (toit plat à leur hauteur) sont exclues. ``cadre`` = [x0, y0, x1, y1] du toit principal
// (sans débord), ou null s'il n'y en a pas.
export function toitsSecondaires(plan, cadre, idHaut) {
  const niveaux = plan.niveaux || [];
  const pieces = (plan.pieces || []).filter((p) => !p.veranda && typeof p.hauteur !== "number" && (p.points || []).length >= 3
    && (p.niveau || (niveaux[0] || {}).id) !== idHaut);
  const boite = (p) => { const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const touche = (a, b, e = 0.05) => a[0] <= b[2] + e && b[0] <= a[2] + e && a[1] <= b[3] + e && b[1] <= a[3] + e;
  const dehors = pieces.filter((p) => { const c = centre(p.points); return !cadre || !(c[0] >= cadre[0] - 0.05 && c[0] <= cadre[2] + 0.05
    && c[1] >= cadre[1] - 0.05 && c[1] <= cadre[3] + 0.05); });
  const groupes = [];
  for (const p of dehors) {
    let g = { pieces: [p], cadre: boite(p) };
    for (const autre of groupes.filter((x) => touche(x.cadre, g.cadre))) {
      groupes.splice(groupes.indexOf(autre), 1);
      g = { pieces: g.pieces.concat(autre.pieces), cadre: [Math.min(g.cadre[0], autre.cadre[0]), Math.min(g.cadre[1], autre.cadre[1]),
                                                            Math.max(g.cadre[2], autre.cadre[2]), Math.max(g.cadre[3], autre.cadre[3])] };
    }
    groupes.push(g);
  }
  return groupes.map((g) => {
    const ids = new Set(g.pieces.map((p) => p.niveau || (niveaux[0] || {}).id));
    const n = niveaux.filter((x) => ids.has(x.id)).sort((a, b) => b.altitude - a.altitude)[0] || { altitude: 0, hauteur: plan.hauteur_plafond || 2.5 };
    const [x0, y0, x1, y1] = g.cadre;
    return { x0, y0, x1, y1, base: n.altitude + n.hauteur, accole: !!cadre && touche(cadre, g.cadre),
             pieces: g.pieces.map((p) => p.nom) };
  });
}

export function longueurChemin(pts) {
  let l = 0;
  for (let i = 0; i + 1 < pts.length; i++) l += distance(pts[i], pts[i + 1]);
  return l;
}
