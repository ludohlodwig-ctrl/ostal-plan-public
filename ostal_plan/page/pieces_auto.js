// Ostal Plan – pièces trouvées automatiquement à partir des murs (après un import DXF).
// Les murs sont des axes ; les trous entre deux murs alignés (portes, baies) sont refermés pour fermer les pièces,
// et deviennent des ouvertures. Chaque zone fermée devient une pièce, nommée d'après le texte écrit dedans s'il y en a.

const TOL = 0.03;
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const sansAccents = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function aireSignee(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
export function dansPolygone(p, pts) {
  let dedans = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

// Type de pièce deviné d'après son nom (plans d'architecte : « SEJOUR », « CH. 2 », « SDB », « DGT »…)
const MOTS = [
  [/s[ée]jour|salon|living|pi[eè]ce de vie/, "Séjour"], [/salle a manger|\bsam\b/, "Salle à manger"],
  [/cuisine|kitchen/, "Cuisine"], [/chambre|\bch\b|\bch\.|suite parentale/, "Chambre"],
  [/salle de bains?|salle d'eau|\bsdb\b|\bsde\b|douche/, "Salle de bain"], [/\bwc\b|toilettes?/, "WC"],
  [/entree|hall|couloir|degagement|\bdgt\b|palier|circulation/, "Entrée / couloir"],
  [/garage|atelier/, "Garage / atelier"], [/cellier|buanderie|cave|lingerie|local technique|chaufferie/, "Cellier / buanderie"],
  [/bureau/, "Bureau"], [/terrasse|balcon|patio|jardin/, "Extérieur"], [/placard|dressing|gaine/, "Gaine / sans exigence"],
];
export function typeDeNom(nom) {
  const n = sansAccents(nom), sansPoints = n.replace(/\./g, "");
  for (const [re, t] of MOTS) if (re.test(n) || re.test(sansPoints)) return t;
  return "Autre";
}
// « SEJOUR 42 m2 » → « Séjour » ; « CH.2 12,5m² » → « Ch.2 » ; un texte sans lettre (cote, surface seule) → null
export function nomDeTexte(t) {
  let s = String(t).split("\n")[0]
    .replace(/\d+(?:[.,]\d+)?\s*m\s*(?:²|2)(?![a-z0-9])/gi, "").replace(/s\s*=\s*$/i, "").replace(/[:=\-–]+\s*$/, "").trim();
  if ((s.match(/[a-zà-ÿ]/gi) || []).length < 2 || s.length > 40) return null;
  if (/^[A-Z]{2,4}$/.test(s)) return s;                          // sigle : SDB, WC, DGT…
  s = s.toLowerCase();
  // plans d'architecte souvent écrits en capitales sans accents
  const ACCENTS = { sejour: "séjour", entree: "entrée", degagement: "dégagement", "salle a manger": "salle à manger",
                    "salle d'eau": "salle d'eau", etage: "étage", reserve: "réserve", veranda: "véranda" };
  s = s.replace(/[a-zà-ÿ' ]+/g, (m) => ACCENTS[sansAccents(m).trim()] ? m.replace(m.trim(), ACCENTS[sansAccents(m).trim()]) : m);
  return (s.charAt(0).toUpperCase() + s.slice(1)).replace(/\bwc\b/gi, "WC");     // le sigle reste en capitales
}

/**
 * murs : [{a, b, ep}] (axes) ; textes : [{x, y, texte}] dans le même repère.
 * Rend { pieces: [{points, nom, type}], ouvertures: [{x1, y1, x2, y2, genre, mode?}] }.
 */
export function piecesDepuisMurs(murs, textes = [], o = {}) {
  const porteMax = o.porteMax ?? 1.3, baieMax = o.baieMax ?? 3.2, aireMin = o.aireMin ?? 1;
  const segs = murs.map((m) => ({ a: m.a.slice(), b: m.b.slice(), ep: m.ep, pont: false }));

  // 1. trous entre deux murs alignés de même épaisseur → refermés par un « pont » (porte ou baie plus tard)
  const ponts = [];
  for (let i = 0; i < murs.length; i++) for (let j = i + 1; j < murs.length; j++) {
    const m = murs[i], n = murs[j];
    const L = dist(m.a, m.b), ux = (m.b[0] - m.a[0]) / L, uy = (m.b[1] - m.a[1]) / L;
    const perp = (p) => Math.abs((p[0] - m.a[0]) * -uy + (p[1] - m.a[1]) * ux);
    if (perp(n.a) > TOL || perp(n.b) > TOL || Math.abs(m.ep - n.ep) > 0.03) continue;
    const t = (p) => (p[0] - m.a[0]) * ux + (p[1] - m.a[1]) * uy;
    const [m0, m1] = [0, L], [n0, n1] = [Math.min(t(n.a), t(n.b)), Math.max(t(n.a), t(n.b))];
    const [g0, g1] = n0 > m1 ? [m1, n0] : m0 > n1 ? [n1, m0] : [null, null];
    if (g0 === null || g1 - g0 < 0.4 || g1 - g0 > baieMax) continue;
    const P = (v) => [m.a[0] + ux * v, m.a[1] + uy * v];
    // pas de pont si un autre mur traverse déjà le trou (ce n'est pas une ouverture mais un croisement)
    const a = P(g0), b = P(g1);
    ponts.push({ a, b, ep: m.ep, pont: true, largeur: g1 - g0 });
  }
  segs.push(...ponts);

  // 2. sommets : bouts des murs regroupés, plus croisements ; chaque mur coupé à chaque sommet posé sur lui
  const noeuds = [];
  const noeud = (p) => {
    for (let i = 0; i < noeuds.length; i++) if (dist(noeuds[i], p) < TOL * 2) return i;
    noeuds.push(p.slice()); return noeuds.length - 1;
  };
  for (const s of segs) { s.ia = noeud(s.a); s.ib = noeud(s.b); }
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const X = croisement(segs[i], segs[j]);
    if (X) noeud(X);
  }
  const aretes = new Map();
  const cle = (i, j) => i < j ? i + "|" + j : j + "|" + i;
  for (const s of segs) {
    const A = noeuds[s.ia], B = noeuds[s.ib], L = dist(A, B);
    if (L < TOL) continue;
    const ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
    const sur = [];
    noeuds.forEach((p, k) => {
      const t = (p[0] - A[0]) * ux + (p[1] - A[1]) * uy, d = Math.abs((p[0] - A[0]) * -uy + (p[1] - A[1]) * ux);
      if (d < TOL * 2 && t > -TOL && t < L + TOL) sur.push([t, k]);
    });
    sur.sort((x, y) => x[0] - y[0]);
    for (let k = 1; k < sur.length; k++) {
      const [i, j] = [sur[k - 1][1], sur[k][1]];
      if (i === j) continue;
      const c = cle(i, j);
      if (!aretes.has(c)) aretes.set(c, { i, j, pont: s.pont, ep: s.ep, largeur: s.largeur });
      else if (!s.pont) aretes.get(c).pont = false;            // un vrai mur l'emporte sur un pont
    }
  }

  // 3. on retire les bouts de mur qui ne ferment rien (sommets reliés à un seul mur)
  const voisins = () => {
    const v = noeuds.map(() => []);
    for (const e of aretes.values()) { v[e.i].push(e); v[e.j].push(e); }
    return v;
  };
  for (let change = true; change;) {
    change = false;
    const v = voisins();
    for (const [c, e] of aretes) if (v[e.i].length < 2 || v[e.j].length < 2) { aretes.delete(c); change = true; }
  }

  // 4. parcours des faces : à chaque sommet, on tourne toujours du même côté
  const sortants = noeuds.map(() => []);
  for (const e of aretes.values()) { sortants[e.i].push(e.j); sortants[e.j].push(e.i); }
  const angle = (i, j) => Math.atan2(noeuds[j][1] - noeuds[i][1], noeuds[j][0] - noeuds[i][0]);
  sortants.forEach((l, i) => l.sort((a, b) => angle(i, a) - angle(i, b)));
  const vu = new Set(), faces = [];
  for (const e of aretes.values()) for (const [u0, v0] of [[e.i, e.j], [e.j, e.i]]) {
    if (vu.has(u0 + ">" + v0)) continue;
    const face = [];
    let u = u0, v = v0, garde = 0;
    while (!vu.has(u + ">" + v) && garde++ < 10000) {
      vu.add(u + ">" + v);
      face.push(u);
      const l = sortants[v], k = l.indexOf(u);
      const w = l[(k - 1 + l.length) % l.length];               // arête juste avant le retour : la face reste à gauche
      u = v; v = w;
    }
    if (face.length >= 3) faces.push(face);
  }
  // avec ce sens de rotation, chaque pièce est parcourue avec une aire positive, et le contour extérieur de chaque
  // bâtiment avec une aire négative (vérifié dans les tests, y compris plan tourné)
  const polys = faces.map((f) => ({ f, pts: f.map((k) => noeuds[k]), A: aireSignee(f.map((k) => noeuds[k])) }));
  const interieures = polys.filter((p) => p.A > 0);
  // arêtes qui bordent l'extérieur : un pont y devient une porte d'entrée ou une baie
  const surContour = new Set();
  for (const p of polys) if (!interieures.includes(p)) p.f.forEach((k, i) => surContour.add(cle(k, p.f[(i + 1) % p.f.length])));

  const pieces = [];
  let n = 0;
  for (const p of interieures) {
    const pts = simplifier(p.pts);
    const A = Math.abs(aireSignee(pts));
    if (pts.length < 3 || A < aireMin) continue;
    const per = pts.reduce((s, q, i) => s + dist(q, pts[(i + 1) % pts.length]), 0);
    if (A / (per * per) < 0.01) continue;                          // ruban très fin : pas une pièce
    const dedans = textes.filter((t) => dansPolygone([t.x, t.y], pts)).map((t) => nomDeTexte(t.texte)).filter(Boolean);
    const nom = dedans[0] || `Pièce ${++n}`;
    pieces.push({ points: pts.map((q) => q.map((v) => Math.round(v * 1000) / 1000)), nom, type: dedans[0] ? typeDeNom(nom) : "Autre" });
  }

  // 5. ouvertures : les ponts gardés (ceux qui ferment une pièce)
  const ouvertures = [];
  for (const [c, e] of aretes) {
    if (!e.pont) continue;
    const a = noeuds[e.i], b = noeuds[e.j], L = dist(a, b), dehors = surContour.has(c);
    const o = { x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
    if (L <= porteMax) ouvertures.push({ ...o, genre: "porte" });
    else if (dehors) ouvertures.push({ ...o, genre: "baie" });
    else ouvertures.push({ ...o, genre: "porte", mode: "passage" });   // grande ouverture intérieure, sans porte
  }
  return { pieces, ouvertures };
}

function croisement(s, t) {
  const [p, r] = [s.a, [s.b[0] - s.a[0], s.b[1] - s.a[1]]], [q, u] = [t.a, [t.b[0] - t.a[0], t.b[1] - t.a[1]]];
  const d = r[0] * u[1] - r[1] * u[0];
  if (Math.abs(d) < 1e-9) return null;
  const w = [q[0] - p[0], q[1] - p[1]];
  const a = (w[0] * u[1] - w[1] * u[0]) / d, b = (w[0] * r[1] - w[1] * r[0]) / d;
  const ea = TOL / Math.hypot(...r), eb = TOL / Math.hypot(...u);
  if (a < -ea || a > 1 + ea || b < -eb || b > 1 + eb) return null;
  return [p[0] + r[0] * a, p[1] + r[1] * a];
}

function simplifier(pts) {
  // retire les sommets alignés (un mur coupé par une cloison de l'autre côté)
  let res = pts.slice(), change = true;
  while (change && res.length > 3) {
    change = false;
    for (let i = 0; i < res.length; i++) {
      const a = res[(i - 1 + res.length) % res.length], b = res[i], c = res[(i + 1) % res.length];
      const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(cr) / Math.max(dist(a, c), 1e-9) < 0.005) { res.splice(i, 1); change = true; break; }
    }
  }
  return res;
}

// Surface entre les faces intérieures des murs : chaque côté de la pièce reculé de la moitié de l'épaisseur de son mur.
export function surfaceEntreMurs(pts, epaisseurCote) {
  const n = pts.length;
  if (n < 3) return 0;
  const s = Math.sign(aireSignee(pts)) || 1;
  const lignes = pts.map((a, i) => {
    const b = pts[(i + 1) % n], L = dist(a, b) || 1;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    const nx = -uy * s, ny = ux * s;                            // normale vers l'intérieur
    const d = epaisseurCote(a, b) / 2;
    return { p: [a[0] + nx * d, a[1] + ny * d], u: [ux, uy] };
  });
  const res = [];
  for (let i = 0; i < n; i++) {
    const l1 = lignes[(i - 1 + n) % n], l2 = lignes[i];
    const det = l1.u[0] * l2.u[1] - l1.u[1] * l2.u[0];
    if (Math.abs(det) < 1e-9) { res.push(l2.p); continue; }
    const w = [l2.p[0] - l1.p[0], l2.p[1] - l1.p[1]];
    const t = (w[0] * l2.u[1] - w[1] * l2.u[0]) / det;
    res.push([l1.p[0] + l1.u[0] * t, l1.p[1] + l1.u[1] * t]);
  }
  return Math.abs(aireSignee(res));
}
