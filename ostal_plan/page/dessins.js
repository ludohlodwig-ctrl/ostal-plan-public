// Ostal Plan – deux dessins à imprimer : zonage jour/nuit et plan noir et blanc.
// Calculs et SVG sous forme de texte, sans toucher à la page : la page les affiche, le dossier les imprime.
// Les feuilles sont dessinées en millimètres de papier, à une échelle ronde (1/50, 1/100…).
"use strict";

import { aire, centre, dans, distance, projeter, mursFusionnes, planDuNiveau } from "./geometrie.js";

export const MENTION_DESSIN = "Document à titre indicatif : à vérifier sur place, ne remplace pas un plan d'architecte.";
const fmt = (v, d = 1) => v.toFixed(d).replace(".", ",");
const nb = (v) => String(Math.round(v * 1000) / 1000);
const xml = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------------------------------------------------------------- zones
// Clarté bien étagée (lisible en gris) et un motif par zone (lisible sans les couleurs) ; le nom est aussi écrit dans la pièce.
export const ZONES = {
  jour: { nom: "Jour", court: "Jour", couleur: "#ffedb3" },
  nuit: { nom: "Nuit", court: "Nuit", couleur: "#a9c8ec", trait: "#4a78b0", motif: "hachures" },
  services: { nom: "Services et circulations", court: "Services", couleur: "#d98a62", trait: "#7a3b1c", motif: "points" },
  a_classer: { nom: "À classer", court: "À classer", couleur: "#d9d9d9", trait: "#8a8a8a", motif: "croix" },
  hors: { nom: "Hors total", court: "Hors total", couleur: "#ffffff" },
};
const ZONE_DU_TYPE = {
  "Séjour": "jour", "Salle à manger": "jour", "Cuisine": "jour", "Bureau": "jour",
  "Chambre": "nuit",
  "Salle de bain": "services", "WC": "services", "Entrée / couloir": "services", "Cellier / buanderie": "services", "Garage / atelier": "services",
  "Extérieur": "hors", "Gaine / sans exigence": "hors",
};
export const zoneDuType = (type) => (Object.hasOwn(ZONE_DU_TYPE, type || "") ? ZONE_DU_TYPE[type] : "a_classer");
/** Zone d'une pièce : le choix enregistré avec le plan, sinon le classement d'après son type. */
export const zoneDe = (p) => (Object.hasOwn(ZONES, p.zone || "") ? p.zone : zoneDuType(p.type));

const idNiveau = (plan, x) => x.niveau || ((plan.niveaux || [])[0] || {}).id;
/** Combles (niveau ou pièce) : comptés à part, comme dans la liste des pièces. */
export function estComble(plan, p) {
  const n = (plan.niveaux || []).find((x) => x.id === idNiveau(plan, p));
  return /comble/i.test((n || {}).nom || "") || /comble/i.test(p.nom || "");
}

function compter(pieces) {
  const m2 = { jour: 0, nuit: 0, services: 0, a_classer: 0, hors: 0 };
  for (const p of pieces) m2[zoneDe(p)] += aire(p.points || []);
  const total = m2.jour + m2.nuit + m2.services + m2.a_classer;
  const part = {};
  for (const z of ["jour", "nuit", "services", "a_classer"]) part[z] = total ? m2[z] / total * 100 : 0;
  return { m2, part, total };
}

/** Surfaces par zone : { niveaux: [{ id, nom, m2, part, total }], maison, combles } (total sans « Hors total »). */
export function bilanZones(plan) {
  const niveaux = (plan.niveaux || []).slice().sort((a, b) => b.altitude - a.altitude)
    .map((n) => ({ id: n.id, nom: n.nom, pieces: plan.pieces.filter((p) => idNiveau(plan, p) === n.id) }))
    .filter((n) => n.pieces.length)
    .map(({ id, nom, pieces }) => ({ id, nom, ...compter(pieces) }));
  return { niveaux, maison: compter(plan.pieces.filter((p) => !estComble(plan, p))), combles: compter(plan.pieces.filter((p) => estComble(plan, p))).total };
}

// Motifs des zones ; u = taille d'un millimètre dans le repère du dessin.
export function motifsZones(prefixe, u = 1) {
  const l = (v) => nb(v * u);
  return Object.entries(ZONES).map(([z, d]) => {
    const pas = 3;
    const fond = `<rect width="${l(pas)}" height="${l(pas)}" fill="${d.couleur}"/>`;
    const trait = `stroke="${d.trait}" stroke-width="${l(0.22)}" fill="none"`;
    const motif = { hachures: `<path d="M ${l(1.5)} 0 V ${l(pas)}" ${trait}/>`,
                    points: `<circle cx="${l(1.5)}" cy="${l(1.5)}" r="${l(0.35)}" fill="${d.trait}"/>`,
                    croix: `<path d="M ${l(1.5)} 0 V ${l(pas)} M 0 ${l(1.5)} H ${l(pas)}" ${trait}/>` }[d.motif] || "";
    return `<pattern id="${prefixe}${z}" width="${l(pas)}" height="${l(pas)}" patternUnits="userSpaceOnUse"`
      + `${d.motif === "hachures" || d.motif === "croix" ? ' patternTransform="rotate(45)"' : ""}>${fond}${motif}</pattern>`;
  }).join("");
}

const colonneMaison = (bilan) => ({ nom: bilan.combles ? "Maison (hors combles)" : "Maison", c: bilan.maison });
/** Tableaux de la page : un par niveau, puis la maison s'il y a plusieurs niveaux. */
export const tableauxZones = (bilan) => [...bilan.niveaux.map((n) => ({ nom: n.nom, c: n })), ...(bilan.niveaux.length > 1 ? [colonneMaison(bilan)] : [])]
  .map((col) => tableauZones([col])).join("");
/** Tableau des m² et pourcentages, avec la couleur de chaque zone ; cols = [{ nom, c: comptes }]. */
function tableauZones(cols) {
  const zones = ["jour", "nuit", "services", "a_classer"].filter((z) => z !== "a_classer" || cols.some((x) => x.c.m2.a_classer > 0));
  const cellules = (z) => cols.map(({ c }) => `<td class="nb">${fmt(c.m2[z])}</td><td class="nb">${fmt(c.part[z], 0)} %</td>`).join("");
  const hors = cols.some((x) => x.c.m2.hors > 0);
  return `<table class="zones"><thead><tr><th></th><th>Zone</th>`
    + `${cols.map((x) => `<th colspan="2">${xml(x.nom)}</th>`).join("")}</tr></thead><tbody>`
    + zones.map((z) => `<tr><td>${pastilleZone(z)}</td><td>${ZONES[z].nom}</td>${cellules(z)}</tr>`).join("")
    + `<tr class="total"><td></td><th>Total (m²)</th>${cols.map(({ c }) => `<th class="nb">${fmt(c.total)}</th><th class="nb">${c.total ? "100 %" : ""}</th>`).join("")}</tr>`
    + (hors ? `<tr class="hors"><td>${pastilleZone("hors")}</td><td>${ZONES.hors.nom}</td>${cols.map(({ c }) => `<td class="nb">${fmt(c.m2.hors)}</td><td></td>`).join("")}</tr>` : "")
    + "</tbody></table>";
}
const pastilleZone = (z) => `<svg class="pastille" viewBox="0 0 9 6"><rect x="0.2" y="0.2" width="8.6" height="5.6" fill="url(#zp-${z})" stroke="#222" stroke-width="0.25"/></svg>`;

// ---------------------------------------------------------------- dessin commun (murs, ouvertures, étiquettes)
export const ECHELLES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 2000, 5000];
export const FEUILLES = { a4: { nom: "A4", l: 281, h: 192 }, a3: { nom: "A3", l: 404, h: 279 } };   // paysage, marges de 8 mm retirées

function limites(sous, escaliers) {
  const pts = [...sous.pieces.flatMap((p) => p.points || []), ...sous.murs.flatMap((m) => [m.a, m.b])];
  for (const s of escaliers) { const r = Math.max(s.largeur || 0.9, s.longueur || 3) / 2; pts.push([s.x - r, s.y - r], [s.x + r, s.y + r]); }
  if (!pts.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// La plus grande échelle ronde qui tient dans le cadre (mm), avec 1 m libre autour
function echellePour([x0, y0, x1, y1], cadre) {
  const l = x1 - x0 + 2, h = y1 - y0 + 2;
  return ECHELLES.find((e) => l * 1000 / e <= cadre.l && h * 1000 / e <= cadre.h) || Math.ceil(Math.max(l * 1000 / cadre.l, h * 1000 / cadre.h));
}
const echelleCommune = (niveaux, cadre) => Math.max(...niveaux.map((x) => echellePour(x.c.cadre, cadre)));   // les étages se superposent
function placer([x0, y0, x1, y1], cadre, ech) {
  const k = 1000 / ech, ox = cadre.x + cadre.l / 2 - (x0 + x1) / 2 * k, oy = cadre.y + cadre.h / 2 - (y0 + y1) / 2 * k;
  return { k, T: ([x, y]) => [ox + x * k, oy + y * k] };
}

/** Morceaux de murs pleins (4 coins, en mètres) : les murs du niveau, coupés aux ouvertures. */
export function mursPleins(sous) {
  const out = [];
  for (const m of mursFusionnes(sous)) {
    const e = m.ep / 2, debut = m.t0 - e, fin = m.t1 + e;
    const trous = [];
    for (const o of sous.ouvertures) {
      const a = [o.x1, o.y1], b = [o.x2, o.y2];
      if (projeter(a, m.a, m.b).dist > 0.12 || projeter(b, m.a, m.b).dist > 0.12) continue;
      const ta = m.ux * a[0] + m.uy * a[1], tb = m.ux * b[0] + m.uy * b[1];
      trous.push([Math.min(ta, tb), Math.max(ta, tb)]);
    }
    trous.sort((p, q) => p[0] - q[0]);
    const P = (t, c) => [m.ux * t - m.uy * (m.off + c), m.uy * t + m.ux * (m.off + c)];
    const poser = (d, f) => { if (f - d > 0.005) out.push([P(d, e), P(f, e), P(f, -e), P(d, -e)]); };
    let t = debut;
    for (const [a, b] of trous) { poser(t, Math.min(a, fin)); t = Math.max(t, b); }
    poser(t, fin);
  }
  return out;
}

function epaisseurA(murs, o) {
  const m = murs.filter((w) => projeter([o.x1, o.y1], w.a, w.b).dist <= 0.12 && projeter([o.x2, o.y2], w.a, w.b).dist <= 0.12);
  return m.length ? Math.max(...m.map((w) => w.ep)) : 0.15;
}

function outils(T, k) {
  const pt = (q) => T(q).map(nb).join(",");
  return {
    poly: (pts, att) => `<polygon points="${pts.map(pt).join(" ")}" ${att}/>`,
    ligne: (a, b, att = "") => { const [p, q] = [T(a), T(b)]; return `<line x1="${nb(p[0])}" y1="${nb(p[1])}" x2="${nb(q[0])}" y2="${nb(q[1])}"${att ? " " + att : ""}/>`; },
    tracer: (pts, att = "") => `<polyline points="${pts.map(pt).join(" ")}" fill="none"${att ? " " + att : ""}/>`,
    arc: (a, r, b, sens) => { const [p, q] = [T(a), T(b)]; return `<path d="M ${nb(p[0])} ${nb(p[1])} A ${nb(r * k)} ${nb(r * k)} 0 0 ${sens} ${nb(q[0])} ${nb(q[1])}" fill="none"/>`; },
  };
}

function dessinOuverture(o, murs, d) {
  const a = [o.x1, o.y1], b = [o.x2, o.y2], L = distance(a, b);
  if (L < 0.01) return "";
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux, e = epaisseurA(murs, o) / 2, sens = o.sens === -1 ? -1 : 1;
  const P = (t, c) => [a[0] + ux * t + nx * c, a[1] + uy * t + ny * c];
  let s = d.poly([P(0, e), P(L, e), P(L, -e), P(0, -e)], 'fill="#fff" stroke="none"');
  if (o.genre === "fenetre" || o.genre === "baie") {
    s += d.ligne(P(0, e), P(L, e)) + d.ligne(P(0, -e), P(L, -e));                  // appuis, au nu du mur
    if (o.genre === "fenetre") s += d.ligne(P(0, 0.025), P(L, 0.025)) + d.ligne(P(0, -0.025), P(L, -0.025));
    else if (o.mode === "pliante") {
      const n = Math.max(2, Math.round(L));
      s += d.tracer(Array.from({ length: n + 1 }, (_, i) => P(i / n * L, (i % 2 ? 1 : -1) * 0.05)));
    } else s += d.ligne(P(0, -0.03), P(L / 2 + 0.08, -0.03)) + d.ligne(P(L / 2 - 0.08, 0.03), P(L, 0.03));
  } else if (o.mode === "passage") {
    s += d.ligne(P(0, e), P(L, e), 'stroke-dasharray="1 0.8"') + d.ligne(P(0, -e), P(L, -e), 'stroke-dasharray="1 0.8"');
  } else if (o.mode === "sectionnelle") {
    const p = Math.min(2.6, L) * sens;
    s += d.ligne(P(0, 0), P(L, 0)) + d.ligne(P(0, 0), P(0, p), 'stroke-dasharray="1.5 1"') + d.ligne(P(L, 0), P(L, p), 'stroke-dasharray="1.5 1"');
  } else if (o.mode === "coulissante") {
    const c = (e + 0.04) * sens;                                                     // vantail le long du mur
    s += d.ligne(P(0, c), P(L, c)) + d.ligne(P(0, c), P(0, c + 0.04 * sens)) + d.ligne(P(L, c), P(L, c + 0.04 * sens)) + d.ligne(P(0, c + 0.04 * sens), P(L, c + 0.04 * sens));
  } else {
    s += d.ligne(P(0, 0), P(0, L * sens)) + d.arc(P(0, L * sens), L, P(L, 0), sens > 0 ? 0 : 1);
  }
  return s;
}

/** Point où écrire le nom : le centre s'il est bien dans la pièce, sinon le point le plus loin des murs (pièce en L). */
export function pointEtiquette(pts) {
  const bord = (q) => Math.min(...pts.map((p, i) => projeter(q, p, pts[(i + 1) % pts.length]).dist));
  const c = centre(pts), rc = dans(c, pts) ? bord(c) : 0;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), l = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  let mieux = c, r = rc;
  for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
    const q = [x0 + l * i / 24, y0 + h * j / 24];
    if (dans(q, pts) && bord(q) > r + 1e-9) { r = bord(q); mieux = q; }
  }
  return rc >= 0.45 * r && rc > 0 ? c : mieux;
}

// Place libre (m) à gauche et à droite du point, sur toute la hauteur du texte (y ± demi) ; aucune si un bord passe au milieu
function placeLibre(pts, [x, y], demi) {
  let g = Infinity, d = Infinity;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], [bas, haut] = a[1] <= b[1] ? [a, b] : [b, a];
    if (haut[1] <= y - demi || bas[1] >= y + demi) return;
    const xA = (v) => (haut[1] === bas[1] ? null : bas[0] + (v - bas[1]) / (haut[1] - bas[1]) * (haut[0] - bas[0]));
    const bords = haut[1] === bas[1] ? [a[0], b[0]] : [xA(Math.max(bas[1], y - demi)), xA(Math.min(haut[1], y + demi))];
    if (Math.max(...bords) <= x) g = Math.min(g, x - Math.max(...bords));
    else if (Math.min(...bords) >= x) d = Math.min(d, Math.min(...bords) - x);
    else g = d = 0;
  });
  return Number.isFinite(g + d) ? [g, d] : [0, 0];
}

const LISIBLE = 1.6;                                  // mm : en dessous, une ligne ne se lit plus sur papier
const CONFORT = 2;                                    // mm : au-dessus, inutile de tourner le texte
const MARGE_MUR = 0.125, MARGE_TRAIT = 0.3;           // de chaque côté du texte : demi-mur (m) et liseré blanc (mm)
// Largeur d'un texte de 1 mm (Segoe UI ou Arial, en gras), comptée plutôt large
const largeurTexte = (t) => [...t].reduce((n, c) => n + (/[ .,;:·'’|!ijlI²]/.test(c) ? 0.36 : /[mwMW@%]/.test(c) ? 0.95 : /[A-ZÀ-Þ]/.test(c) ? 0.76 : 0.61), 0);

/** Le nom sur une, deux ou trois lignes, coupé entre les mots au plus équilibré. */
function coupesDuNom(nom) {
  const mots = nom.trim().replace(/\s+\/\s+/g, "\u00a0/ ").split(/ +/), n = mots.length, bout = (a, b) => mots.slice(a, b).join(" ");
  const mieux = (choix) => choix.map((l) => ({ l, w: Math.max(...l.map(largeurTexte)) })).sort((a, b) => a.w - b.w).slice(0, 1).map((x) => x.l);
  const deux = [], trois = [];
  for (let i = 1; i < n; i++) {
    deux.push([bout(0, i), bout(i, n)]);
    for (let j = i + 1; j < n; j++) trois.push([bout(0, i), bout(i, j), bout(j, n)]);
  }
  return [[bout(0, n)], ...mieux(deux), ...mieux(trois)];
}

// Hauteur du bloc : la première ligne, puis un interligne de 1,25 par ligne
const hauteurBloc = (tailles) => tailles.reduce((s, t, i) => s + t * (i ? 1.25 : 1), 0);

const petit = (b) => (b ? Math.min(...b.map((z) => z.c)) : 0);
const plusGrand = (blocs) => blocs.reduce((m, b) => (petit(b) > petit(m) + (m ? 0.05 : 0) ? b : m), null);
const lisible = (b) => (petit(b) >= LISIBLE ? b : null);

/** Essais de textes autour de c ; chaque essai rend les lignes à leur taille (mm), ou null. */
function essais(pts, c, lignes, k) {
  const place = (h) => placeLibre(pts, c, (h / 2 + MARGE_TRAIT) / k + MARGE_MUR).map((v) => (v - MARGE_MUR) * k - MARGE_TRAIT);      // en mm
  const [nom, ...autres] = lignes, coupes = coupesDuNom(String(nom.t));
  const largeur = (z) => largeurTexte(z.t + (z.suite || ""));
  // les lignes du nom (une seule taille), puis les autres, rétrécies à la largeur libre sur toute la hauteur du bloc
  const bloc = (duNom, dessous, f = 1) => {
    const l = [...duNom.map((z) => ({ ...nom, ...z, c: nom.c * f })), ...dessous];
    const [g, d] = place(hauteurBloc(l.map((z) => z.c))), dispo = g + d;
    const cNom = Math.min(l[0].c, dispo / Math.max(...l.slice(0, duNom.length).map(largeur)));
    const b = l.map((z, i) => ({ ...z, c: i < duNom.length ? cNom : Math.min(z.c, dispo / largeur(z)) }));
    const demi = Math.max(...b.map((z) => largeur(z) * z.c)) / 2, dx = g < demi ? demi - g : Math.min(0, d - demi);   // décalé juste ce qu'il faut
    return b.map((z) => ({ ...z, dx }));
  };
  const enLignes = (l) => l.map((t) => ({ t }));
  const reduits = (faire, min) => { const out = []; for (let f = 1; nom.c * f >= min; f *= 0.94) out.push(...faire(f)); return plusGrand(out); };
  return {
    /** Le nom, avec n lignes dessous. */
    empile: (n) => lisible(plusGrand(coupes.map((l) => bloc(enLignes(l), autres.slice(0, n))))),
    /** « Couloir · 6,0 m² » : le nom et la surface côte à côte. */
    uneLigne: () => lisible(reduits((f) => [bloc([{ t: coupes[0][0], suite: ` · ${autres[0].t}` }], [], f)], LISIBLE)),
    /** Le nom seul, réduit jusqu'à entrer dans la pièce. */
    nomSeul: () => reduits((f) => coupes.map((l) => bloc(enLignes(l), [], f)), 0.15),
  };
}

/** Nom, surface et zone d'une pièce, toujours à l'intérieur. S'ils ne tiennent pas l'un sous l'autre : sans la zone, puis le nom et
 *  la surface sur une seule ligne, puis à la verticale, puis le nom seul, plus petit s'il le faut. */
function etiquette(p, lignes, T, k) {
  const c = pointEtiquette(p.points), [x, y] = T(c);
  if (!dans(c, p.points)) return "";
  const droit = essais(p.points, c, lignes, k), debout = essais(p.points.map(([a, b]) => [-b, a]), [-c[1], c[0]], lignes, k);   // la pièce tournée d'un quart de tour
  let l = null, tourne = false;
  for (let n = lignes.length - 1; n >= 1 && !l; n--) l = droit.empile(n);
  l = l || droit.uneLigne();
  if (petit(l) < CONFORT) {                            // rien, ou très petit : à la verticale si c'est nettement plus grand
    const v = debout.empile(1) || debout.uneLigne();
    if (petit(v) > 1.3 * petit(l)) { l = v; tourne = true; }
  }
  if (!l) {
    const v = lisible(l = droit.nomSeul()) ? null : debout.nomSeul();
    if (petit(v) > petit(l)) { l = v; tourne = true; }
  }
  if (!l) return "";
  let yy = (tourne ? 0 : y) - hauteurBloc(l.map((z) => z.c)) / 2 - l[0].c * 0.25;
  const textes = l.map((z) => {
    yy += z.c * 1.25;
    return `<text x="${nb((tourne ? 0 : x) + z.dx)}" y="${nb(yy - z.c * 0.22)}" font-size="${nb(z.c)}" text-anchor="middle"${z.gras ? ' font-weight="700"' : ""}>${xml(z.t)}${z.suite ? `<tspan font-weight="400">${xml(z.suite)}</tspan>` : ""}</text>`;
  }).join("");
  return tourne ? `<g transform="translate(${nb(x)},${nb(y)}) rotate(-90)">${textes}</g>` : textes;
}

function dessinEscalier(s, T, k) {
  const w = (s.largeur || 0.9) * k, l = (s.longueur || 3) * k, n = Math.max(3, Math.round((s.longueur || 3) / 0.25)), [x, y] = T([s.x, s.y]);
  let r = `<rect x="${nb(-w / 2)}" y="${nb(-l / 2)}" width="${nb(w)}" height="${nb(l)}" fill="#fff"/>`;
  for (let i = 1; i < n; i++) { const v = nb(-l / 2 + i * l / n); r += `<line x1="${nb(-w / 2)}" y1="${v}" x2="${nb(w / 2)}" y2="${v}"/>`; }
  r += `<path d="M 0 ${nb(l / 2 - 0.1 * k)} V ${nb(-l / 2 + 0.15 * k)} M ${nb(-0.1 * k)} ${nb(-l / 2 + 0.35 * k)} L 0 ${nb(-l / 2 + 0.15 * k)} L ${nb(0.1 * k)} ${nb(-l / 2 + 0.35 * k)}" fill="none"/>`;
  return `<g class="escalier-nb" transform="translate(${nb(x)},${nb(y)}) rotate(${nb(+s.angle || 0)})">${r}</g>`;
}

// Meubles au trait : le contour, et un détail pour les reconnaître. En tirets : ce qui est en hauteur ou posé au sol.
const EN_TIRETS = new Set(["meuble_haut_motorise", "meuble_haut_panier", "etendoir_plafond", "renfort_mural", "tapis_sol", "tapis_entree", "tapis_jeu", "cabane_toile"]);
function dessinMeuble(m, T, k) {
  const w = (+m.largeur || 0.5) * k, d = (+m.profondeur || 0.5) * k, [x, y] = T([m.x, m.y]), g = String(m.genre || "");
  const r = (dx, dy, l, h, rx = 0) => `<rect x="${nb(dx)}" y="${nb(dy)}" width="${nb(Math.max(0, l))}" height="${nb(Math.max(0, h))}" rx="${nb(rx)}" fill="none"/>`;
  const b = 0.07 * k;
  let s = `<rect x="${nb(-w / 2)}" y="${nb(-d / 2)}" width="${nb(w)}" height="${nb(d)}" fill="${EN_TIRETS.has(g) ? "none" : "#fff"}"${EN_TIRETS.has(g) ? ' stroke-dasharray="1 0.7"' : ""}/>`;
  if (g.startsWith("lit")) s += r(-w / 2 + b, -d / 2 + b, w - 2 * b, 0.3 * k, 0.04 * k) + `<path d="M ${nb(-w / 2)} ${nb(-d / 2 + 0.5 * k)} H ${nb(w / 2)}" fill="none"/>`;
  else if (["baignoire", "lavabo", "evier", "lave_mains", "evier_atelier"].includes(g)) s += r(-w / 2 + b, -d / 2 + b, w - 2 * b, d - 2 * b, 0.12 * k);
  else if (g.startsWith("douche")) s += `<path d="M ${nb(-w / 2)} ${nb(-d / 2)} L ${nb(w / 2)} ${nb(d / 2)} M ${nb(-w / 2)} ${nb(d / 2)} L ${nb(w / 2)} ${nb(-d / 2)}" fill="none"/>`;
  else if (g === "wc") s += `<ellipse cx="0" cy="${nb(d * 0.12)}" rx="${nb(w * 0.38)}" ry="${nb(d * 0.32)}" fill="none"/>`;
  else if (g === "canape") s += `<path d="M ${nb(-w / 2)} ${nb(-d / 2 + 0.25 * k)} H ${nb(w / 2)}" fill="none"/>`;
  return `<g transform="translate(${nb(x)},${nb(y)}) rotate(${nb(+m.angle || 0)})">${s}</g>`;
}

const estExterieur = (p) => p.type === "Extérieur";
function contenuNiveau(plan, n) {
  const entier = planDuNiveau(plan, n.id), ids = new Set((plan.niveaux || []).map((x) => x.id));
  const sur = (x) => (ids.has(x.niveau) ? x.niveau : (plan.niveaux[0] || {}).id) === n.id;
  const escaliers = (plan.symboles || []).filter((s) => s.genre === "escalier" && sur(s));
  entier.pieces = entier.pieces.filter((p) => (p.points || []).length >= 3);
  // une terrasse ou un jardin n'a pas de murs : seulement son contour
  const bati = { ...entier, pieces: entier.pieces.filter((p) => !estExterieur(p)) };
  return { entier, bati, escaliers, meubles: (plan.meubles || []).filter(sur), cadre: limites(entier, escaliers) };
}
const niveauxDessines = (plan) => (plan.niveaux || []).slice().sort((a, b) => b.altitude - a.altitude)
  .map((n) => ({ n, c: contenuNiveau(plan, n) })).filter((x) => x.c.entier.pieces.length || x.c.entier.murs.length);

const POLICE = 'font-family="Segoe UI, Arial, sans-serif"';
const dessinMurs = (sous, d) => `<g fill="#000" stroke="#000" stroke-width="0.05">${mursPleins(sous).map((q) => d.poly(q, "")).join("")}</g>`;

/** Barre d'échelle : une longueur ronde d'environ 50 mm, en cinq cases noires et blanches. */
function barreEchelle(x, y, k) {
  const L = [1, 2, 5, 10, 20, 50, 100, 200].filter((v) => v * k <= 70).pop() || 1, pas = L * k / 5;
  let s = "";
  for (let i = 0; i < 5; i++) s += `<rect x="${nb(x + i * pas)}" y="${nb(y)}" width="${nb(pas)}" height="1.8" fill="${i % 2 ? "#fff" : "#000"}" stroke="#000" stroke-width="0.2"/>`;
  const t = (v, i) => `<text x="${nb(x + i * pas)}" y="${nb(y - 1.2)}" font-size="2.8" text-anchor="middle">${v}</text>`;
  return `<g class="echelle">${s}${t("0", 0)}${t(`${String(L).replace(".", ",")} m`, 5)}</g>`;
}
// Flèche du nord centrée en (x, y) : elle tourne sur place et le « N », au bout de la pointe, reste droit. Tout tient à moins de RAYON_NORD du centre.
const RAYON_NORD = 7.8;
function flecheNord(plan, n, x, y) {
  const nords = (plan.symboles || []).filter((s) => s.genre === "nord");
  const s = nords.find((q) => q.niveau === n.id) || nords[0];
  if (!s) return "";
  const angle = +s.angle || 0, a = angle * Math.PI / 180;
  return `<g class="nord-nb" transform="translate(${nb(x)},${nb(y)})"><path transform="rotate(${nb(angle)})" d="M 0 -4 L 2.3 4 L 0 2.4 L -2.3 4 Z" fill="#000"/>`
    + `<text x="${nb(6 * Math.sin(a))}" y="${nb(-6 * Math.cos(a) + 1.2)}" font-size="3.3" font-weight="700" text-anchor="middle">N</text></g>`;
}

// ---------------------------------------------------------------- plan noir et blanc
/** Une feuille SVG par niveau : [{ nom, echelle, svg }]. o = { noms, meubles, format: "a4" | "a3" }. */
export function feuillesNoirBlanc(plan, o = {}) {
  const f = FEUILLES[o.format] || FEUILLES.a4;
  const niveaux = niveauxDessines(plan), zone = { x: 0.2, y: 15, l: f.l - 0.4, h: f.h - 15 - 19 }, ech = echelleCommune(niveaux, zone);
  return niveaux.map(({ n, c }) => {
    const { k, T } = placer(c.cadre, zone, ech), d = outils(T, k), murs = mursFusionnes(c.bati);
    let s = `<rect x="0" y="0" width="${f.l}" height="${f.h}" fill="#fff"/>`
      + `<text x="0" y="6" font-size="6" font-weight="700">${xml(plan.nom)}</text><text x="0" y="12" font-size="4.2">${xml(n.nom)}</text>`
      + `<rect x="${zone.x}" y="${zone.y}" width="${zone.l}" height="${zone.h}" fill="url(#nb-trame)" stroke="#000" stroke-width="0.2"/>`;
    s += c.entier.pieces.filter(estExterieur).map((p) => d.poly(p.points, 'fill="none" stroke="#000" stroke-width="0.18" stroke-dasharray="1.6 1"')).join("");
    s += c.bati.pieces.map((p) => d.poly(p.points, 'fill="#fff" stroke="none"')).join("");
    s += `<g stroke="#000" stroke-width="0.15" fill="none">${c.escaliers.map((e) => dessinEscalier(e, T, k)).join("")}</g>`;
    if (o.meubles) s += `<g class="meubles-nb" stroke="#000" stroke-width="0.13">${c.meubles.map((m) => dessinMeuble(m, T, k)).join("")}</g>`;
    s += dessinMurs(c.bati, d);
    s += `<g stroke="#000" stroke-width="0.18">${c.entier.ouvertures.map((x) => dessinOuverture(x, murs, d)).join("")}</g>`;
    if (o.noms !== false) s += `<g class="noms-nb" fill="#000" stroke="#fff" stroke-width="0.9" stroke-linejoin="round" paint-order="stroke">${
      c.entier.pieces.map((p) => etiquette(p, [{ t: p.nom || "Pièce", c: 3.2, gras: true }, { t: `${fmt(aire(p.points))} m²`, c: 2.8 }], T, k)).join("")}</g>`;
    s += barreEchelle(4, f.h - 10, k) + `<text x="0.5" y="${f.h - 3}" font-size="2.8">Échelle 1/${ech} sur papier ${f.nom}, imprimé à 100 %</text>`
      + `<text x="${f.l - 18}" y="${f.h - 3}" font-size="2.8" text-anchor="end">${xml(MENTION_DESSIN)}</text>` + flecheNord(plan, n, f.l - RAYON_NORD - 0.5, f.h - 9.5);
    const trame = '<defs><pattern id="nb-trame" width="1.8" height="1.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
      + '<rect width="1.8" height="1.8" fill="#fff"/><path d="M 0.9 0 V 1.8" stroke="#a8a8a8" stroke-width="0.12"/></pattern></defs>';
    return { nom: n.nom, echelle: ech, svg: `<svg xmlns="http://www.w3.org/2000/svg" class="feuille" width="${f.l}mm" height="${f.h}mm" viewBox="0 0 ${f.l} ${f.h}" ${POLICE}>${trame}${s}</svg>` };
  });
}
export const htmlNoirBlanc = (plan, o) => feuillesNoirBlanc(plan, o).map((x) => `<section class="page-feuille">${x.svg}</section>`).join("");

// ---------------------------------------------------------------- zonage jour/nuit
// Dessin à gauche de la légende (mm) ; les 17 mm du bas sont pour l'échelle et la flèche du nord
const PLANS_ZONAGE = { a4: { nom: "A4", l: 168, h: 148 }, a3: { nom: "A3", l: 290, h: 234 } };
const cadreZonage = (f) => ({ x: 0, y: 0, l: f.l, h: f.h - 17 });
function svgZonage(plan, { n, c }, ech, f) {
  const { l, h } = f, { k, T } = placer(c.cadre, cadreZonage(f), ech), d = outils(T, k), murs = mursFusionnes(c.bati);
  const s = c.entier.pieces.map((p) => d.poly(p.points, `fill="url(#zp-${zoneDe(p)})" ${estExterieur(p) ? 'stroke="#000" stroke-width="0.18" stroke-dasharray="1.6 1"' : 'stroke="none"'}`)).join("")
    + `<g stroke="#000" stroke-width="0.15" fill="none">${c.escaliers.map((e) => dessinEscalier(e, T, k)).join("")}</g>` + dessinMurs(c.bati, d)
    + `<g stroke="#000" stroke-width="0.18">${c.entier.ouvertures.map((x) => dessinOuverture(x, murs, d)).join("")}</g>`
    + `<g fill="#000" stroke="#fff" stroke-width="0.8" stroke-linejoin="round" paint-order="stroke">${c.entier.pieces.map((p) => etiquette(p, [
      { t: p.nom || "Pièce", c: 3, gras: true }, { t: `${fmt(aire(p.points))} m²`, c: 2.6 }, { t: ZONES[zoneDe(p)].court, c: 2.6 }], T, k)).join("")}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="plan-zonage" width="${l}mm" height="${h}mm" viewBox="0 0 ${l} ${h}" ${POLICE}><defs>${motifsZones("zp-")}</defs>${s}`
    + `${barreEchelle(4, h - 4, k)}<text x="${nb(75)}" y="${h - 2.4}" font-size="2.8">1/${ech} sur papier ${f.nom}</text>${flecheNord(plan, n, l - RAYON_NORD - 0.5, h - RAYON_NORD - 0.2)}</svg>`;
}
/** Une page par niveau : plan coloré, légende et tableau (le niveau, et la maison s'il y a plusieurs niveaux). o = { format: "a4" | "a3" }. */
export function htmlZonage(plan, o = {}) {
  const f = PLANS_ZONAGE[o.format] || PLANS_ZONAGE.a4;
  const bilan = bilanZones(plan), niveaux = niveauxDessines(plan).filter((x) => x.c.entier.pieces.length), ech = echelleCommune(niveaux, cadreZonage(f));
  return niveaux.map((x) => {
    const b = bilan.niveaux.find((v) => v.id === x.n.id), comble = /comble/i.test(x.n.nom);
    return `<section class="page-zonage"><h1>${xml(plan.nom)} – ${xml(x.n.nom)}</h1><p class="info">Zonage jour/nuit · ${fmt(b.total)} m² classés sur ce niveau</p>
      <div class="deux"><div class="dessin">${svgZonage(plan, x, ech, f)}</div><div class="cote-zones"><h2>Légende et surfaces</h2>${tableauZones([{ nom: b.nom, c: b }, ...(bilan.niveaux.length > 1 ? [colonneMaison(bilan)] : [])])}
      ${b.m2.a_classer ? '<p class="info">« À classer » : choisis la zone de ces pièces dans leurs propriétés.</p>' : ""}
      ${comble || bilan.combles ? `<p class="info">Combles (${fmt(bilan.combles)} m²) non comptés dans le total de la maison.</p>` : ""}
      <p class="info">Surfaces à l'axe des murs, comme dans la liste des pièces. Extérieurs et gaines hors total.</p></div></div>
      <p class="info mention">${xml(MENTION_DESSIN)}</p></section>`;
  }).join("");
}
