// Ostal Plan – export du plan en DXF (lisible par AutoCAD, LibreCAD, DraftSight… et réimportable dans Ostal Plan).
// Unité : millimètre. Un niveau à côté de l'autre. Calques : MURS (deux faces, ouvertures laissées libres),
// OUVERTURES (portes avec leur battement, baies et fenêtres), PIECES (contour à l'axe des murs), TEXTES, SYMBOLES.
import { aire, centre, mursFusionnes, planDuNiveau } from "./geometrie.js";

const MM = 1000;
const CALQUES = [["MURS", 7], ["OUVERTURES", 4], ["PIECES", 8], ["TEXTES", 2], ["SYMBOLES", 1]];
const n = (v) => (Math.round(v * 1000) / 1000).toString();

function ecrivain() {
  const l = [];
  const p = (...xs) => { for (let i = 0; i < xs.length; i += 2) l.push(String(xs[i]), String(xs[i + 1])); };
  return {
    l, p,
    ligne(c, a, b) { p(0, "LINE", 8, c, 10, n(a[0]), 20, n(a[1]), 30, 0, 11, n(b[0]), 21, n(b[1]), 31, 0); },
    poly(c, pts, ferme) {
      p(0, "POLYLINE", 8, c, 66, 1, 70, ferme ? 1 : 0);
      for (const q of pts) p(0, "VERTEX", 8, c, 10, n(q[0]), 20, n(q[1]), 30, 0);
      p(0, "SEQEND", 8, c);
    },
    arc(c, cx, cy, r, a0, a1) { p(0, "ARC", 8, c, 10, n(cx), 20, n(cy), 30, 0, 40, n(r), 50, n(a0), 51, n(a1)); },
    cercle(c, cx, cy, r) { p(0, "CIRCLE", 8, c, 10, n(cx), 20, n(cy), 30, 0, 40, n(r)); },
    texte(c, x, y, h, t, centre = true) {
      const s = String(t).replace(/[\r\n]+/g, " ").slice(0, 120);
      if (centre) p(0, "TEXT", 8, c, 10, n(x), 20, n(y), 30, 0, 40, n(h), 1, s, 72, 1, 11, n(x), 21, n(y), 31, 0);
      else p(0, "TEXT", 8, c, 10, n(x), 20, n(y), 30, 0, 40, n(h), 1, s);
    },
  };
}

/** Texte DXF (ASCII, format R12) du plan entier. */
export function planEnDxf(plan, noms = {}) {
  const w = ecrivain();
  const niveaux = (plan.niveaux && plan.niveaux.length ? plan.niveaux : [{ id: undefined, nom: "Plan" }])
    .slice().sort((a, b) => (a.altitude || 0) - (b.altitude || 0));
  let decalage = 0;
  const corps = ecrivain();
  // un même trait n'est écrit qu'une fois (deux pièces voisines partagent leur mur)
  const vus = new Set(), ligne = corps.ligne;
  corps.ligne = (c, a, b) => {
    const k = [a, b].map((q) => q.map((v) => Math.round(v)).join(",")).sort().join(";") + c;
    if (!vus.has(k)) { vus.add(k); ligne(c, a, b); }
  };
  for (const nv of niveaux) {
    const sous = planDuNiveau(plan, nv.id);
    const pts = [];
    for (const p of sous.pieces) pts.push(...p.points);
    for (const m of sous.murs) pts.push(m.a, m.b);
    if (!pts.length) continue;
    const x0 = Math.min(...pts.map((q) => q[0])), x1 = Math.max(...pts.map((q) => q[0]));
    const y0 = Math.min(...pts.map((q) => q[1])), y1 = Math.max(...pts.map((q) => q[1]));
    // plan : y vers le bas, en mètres → DXF : y vers le haut, en millimètres ; niveaux posés côte à côte
    const T = ([x, y]) => [(x - x0 + decalage) * MM, (y1 - y) * MM];
    const epOuv = new Map();                                 // demi-épaisseur du mur de chaque ouverture
    corps.texte("TEXTES", T([x0, y0])[0], T([x0, y0])[1] + 600, 350, nv.nom || "Niveau", false);

    // murs : deux faces, coupées aux ouvertures
    for (const m of mursFusionnes(sous)) {
      const L = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]);
      if (L < 0.01) continue;
      const ux = (m.b[0] - m.a[0]) / L, uy = (m.b[1] - m.a[1]) / L, nx = -uy, ny = ux, e = m.ep / 2;
      const trous = [];
      for (const o of sous.ouvertures) {
        const t = (q) => (q[0] - m.a[0]) * ux + (q[1] - m.a[1]) * uy, d = (q) => Math.abs((q[0] - m.a[0]) * nx + (q[1] - m.a[1]) * ny);
        const a = [o.x1, o.y1], b = [o.x2, o.y2];
        if (d(a) > 0.12 || d(b) > 0.12) continue;
        epOuv.set(o, Math.max(epOuv.get(o) || 0, e));
        trous.push([Math.min(t(a), t(b)), Math.max(t(a), t(b))]);
      }
      trous.sort((p, q) => p[0] - q[0]);
      const morceaux = [];
      let t = -e;
      for (const [a, b] of trous) { if (a > t) morceaux.push([t, a]); t = Math.max(t, b); }
      if (L + e > t) morceaux.push([t, L + e]);
      const P = (s, cote) => T([m.a[0] + ux * s + nx * e * cote, m.a[1] + uy * s + ny * e * cote]);
      for (const [a, b] of morceaux) {
        if (b - a < 0.005) continue;
        corps.ligne("MURS", P(a, 1), P(b, 1));
        corps.ligne("MURS", P(a, -1), P(b, -1));
        if (a > -e + 1e-6) corps.ligne("MURS", P(a, 1), P(a, -1));            // tableau de l'ouverture
        if (b < L + e - 1e-6) corps.ligne("MURS", P(b, 1), P(b, -1));
      }
    }
    // ouvertures : portes avec leur vantail et leur battement ; fenêtres et baies avec leur vitrage dans l'épaisseur
    for (const o of sous.ouvertures) {
      const L = Math.hypot(o.x2 - o.x1, o.y2 - o.y1);
      if (L < 0.01) continue;
      const ux = (o.x2 - o.x1) / L, uy = (o.y2 - o.y1) / L, nx = -uy, ny = ux;
      const A = [o.x1, o.y1], B = [o.x2, o.y2];
      const dec = (q, d) => [q[0] + nx * d, q[1] + ny * d];
      if (o.genre === "fenetre" || o.genre === "baie") {
        const e = epOuv.get(o) || 0.1;
        corps.ligne("OUVERTURES", T(dec(A, e)), T(dec(B, e)));         // appuis de part et d'autre
        corps.ligne("OUVERTURES", T(dec(A, -e)), T(dec(B, -e)));
        corps.ligne("OUVERTURES", T(dec(A, 0.02)), T(dec(B, 0.02)));    // vitrage (deux traits fins)
        corps.ligne("OUVERTURES", T(dec(A, -0.02)), T(dec(B, -0.02)));
      } else if (o.mode === "passage") {
        // simple passage : l'ouverture reste vide
      } else if (o.mode === "coulissante" || o.mode === "sectionnelle") {
        corps.ligne("OUVERTURES", T(A), T(B));
      } else {
        const s = o.sens === -1 ? -1 : 1;
        const ouvert = dec(A, L * s);                                      // vantail ouvert à 90°, charnière en A
        corps.ligne("OUVERTURES", T(A), T(ouvert));
        const a = T(A), b = T(B), c = T(ouvert);
        let a0 = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, a1 = Math.atan2(c[1] - a[1], c[0] - a[0]) * 180 / Math.PI;
        if (((a1 - a0) % 360 + 360) % 360 > 180) [a0, a1] = [a1, a0];       // l'arc va du seuil au vantail, sens trigonométrique
        corps.arc("OUVERTURES", a[0], a[1], L * MM, ((a0 % 360) + 360) % 360, ((a1 % 360) + 360) % 360);
      }
    }
    // pièces : contour à l'axe des murs, nom et surface au centre
    for (const p of sous.pieces) {
      if (!p.points || p.points.length < 3) continue;
      corps.poly("PIECES", p.points.map(T), true);
      const c = T(centre(p.points));
      corps.texte("TEXTES", c[0], c[1] + 120, 220, p.nom || "Pièce");
      corps.texte("TEXTES", c[0], c[1] - 200, 160, `${aire(p.points).toFixed(1).replace(".", ",")} m2`);
    }
    // symboles (prises, lumières, appareils…) : petit cercle et nom
    for (const s of (plan.symboles || []).filter((x) => (x.niveau || niveaux[0].id) === nv.id && typeof x.x === "number")) {
      const [x, y] = T([s.x, s.y]);
      corps.cercle("SYMBOLES", x, y, 80);
      corps.texte("SYMBOLES", x + 110, y - 40, 80, s.nom || noms[s.genre] || s.genre || "", false);
    }
    decalage += (x1 - x0) + 5;
  }

  // en-tête (unités : mm), calques, puis le dessin
  w.p(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$DWGCODEPAGE", 3, "ANSI_1252", 9, "$INSUNITS", 70, 4, 0, "ENDSEC");
  w.p(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, CALQUES.length);
  for (const [nom, couleur] of CALQUES) w.p(0, "LAYER", 2, nom, 70, 0, 62, couleur, 6, "CONTINUOUS");
  w.p(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  w.l.push(...corps.l);
  w.p(0, "ENDSEC", 0, "EOF");
  return w.l.join("\r\n") + "\r\n";
}

// Les DXF R12 sont lus en Windows-1252 (accents compris par AutoCAD et LibreCAD) : on encode le texte ainsi.
const CP1252 = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97,
                 "œ": 0x9c, "Œ": 0x8c, "Ÿ": 0x9f, "™": 0x99 };
export function octetsDxf(texte) {
  const o = new Uint8Array(texte.length * 3);
  let i = 0;
  for (const c of texte) {
    const k = c.codePointAt(0);
    if (CP1252[c] !== undefined || k < 0x80 || (k >= 0xa0 && k <= 0xff)) { o[i++] = CP1252[c] ?? k; continue; }
    // sinon, sa forme simple si elle existe (CO₂ → CO2, ﬁ → fi), à défaut un point d'interrogation
    const simple = c.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    if (simple && simple !== c && [...simple].every((x) => x.codePointAt(0) < 0x100)) for (const x of simple) o[i++] = x.codePointAt(0);
    else o[i++] = 0x3f;
  }
  return o.subarray(0, i);
}
