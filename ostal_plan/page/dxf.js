// Lecture d'un fichier DXF (format texte d'AutoCAD, LibreCAD, DraftSight, QCAD…) pour en faire un fond de plan à la bonne échelle.
// Pris en charge : LINE, LWPOLYLINE, POLYLINE, CIRCLE, ARC, ELLIPSE, SPLINE (approché), TEXT, MTEXT, INSERT (blocs, imbriqués),
// DIMENSION (par son bloc). Ignorés : hachures, points, solides, espace papier. Le DWG (binaire, format fermé) n'est pas lisible :
// il faut l'enregistrer en DXF depuis le logiciel de dessin.

const UNITES = { 1: ["pouces", 0.0254], 2: ["pieds", 0.3048], 4: ["mm", 0.001], 5: ["cm", 0.01], 6: ["m", 1], 14: ["dm", 0.1] };
const IGNORES = new Set(["HATCH", "POINT", "SOLID", "3DFACE", "VIEWPORT", "IMAGE", "WIPEOUT", "ATTDEF", "SEQEND", "VERTEX", "ENDBLK"]);
const MAX_POINTS = 400000;

/** Reconnaît les fichiers qu'on ne sait pas lire, pour donner un message clair. */
export function formatDessin(octets) {
  const debut = String.fromCharCode(...octets.slice(0, 22));
  if (debut.startsWith("AC10")) return "dwg";
  if (debut.startsWith("AutoCAD Binary DXF")) return "dxf-binaire";
  return "dxf";
}

function paires(texte) {
  const l = texte.replace(/\r/g, "").split("\n");
  const r = [];
  for (let i = 0; i + 1 < l.length; i += 2) {
    const c = parseInt(l[i].trim(), 10);
    if (Number.isNaN(c)) { i -= 1; continue; }          // ligne vide en trop : on se recale
    r.push([c, l[i + 1]]);
  }
  return r;
}

// Découpe en objets : chaque « 0 / NOM » ouvre un nouvel objet, avec la liste de ses codes.
function objets(ps) {
  const r = [];
  let cur = null;
  for (const [c, v] of ps) {
    if (c === 0) { cur = { type: v.trim(), g: [] }; r.push(cur); } else if (cur) cur.g.push([c, v]);
  }
  return r;
}

const num = (o, c, def = 0) => { const p = o.g.find((x) => x[0] === c); const n = p ? parseFloat(p[1]) : NaN; return Number.isFinite(n) ? n : def; };
const txt = (o, c, def = "") => { const p = o.g.find((x) => x[0] === c); return p ? p[1].trim() : def; };

// --- matrices 2D [a, b, c, d, e, f] : x' = a·x + c·y + e ; y' = b·x + d·y + f
const ID = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
                       m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const app = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const echelleM = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

function arc(cx, cy, r, a0, a1, pas = Math.PI / 18) {     // angles en radians, sens direct
  while (a1 <= a0) a1 += 2 * Math.PI;
  const n = Math.max(2, Math.ceil((a1 - a0) / pas));
  return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
}

// Segment avec renflement (bulge) d'une polyligne : arc entre p et q.
function renflement(p, q, b) {
  if (!b) return [q];
  const th = 4 * Math.atan(b), dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy);
  if (c < 1e-12) return [q];
  const d = (c / 2) / Math.tan(th / 2), R = Math.abs(c / (2 * Math.sin(th / 2)));
  const cx = (p[0] + q[0]) / 2 - dy / c * d, cy = (p[1] + q[1]) / 2 + dx / c * d;
  const a0 = Math.atan2(p[1] - cy, p[0] - cx);
  const n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 18)));
  return Array.from({ length: n }, (_, i) => i === n - 1 ? q : [cx + R * Math.cos(a0 + th * (i + 1) / n), cy + R * Math.sin(a0 + th * (i + 1) / n)]);
}

function sommets(o) {                                    // LWPOLYLINE : 10/20 répétés, 42 = renflement du sommet précédent
  const v = [];
  for (const [c, s] of o.g) {
    if (c === 10) v.push({ p: [parseFloat(s), 0], b: 0 });
    else if (c === 20 && v.length) v[v.length - 1].p[1] = parseFloat(s);
    else if (c === 42 && v.length) v[v.length - 1].b = parseFloat(s) || 0;
  }
  return v;
}

function polyligne(v, ferme) {
  if (!v.length) return [];
  const pts = [v[0].p];
  const n = ferme ? v.length : v.length - 1;
  for (let i = 0; i < n; i++) pts.push(...renflement(v[i].p, v[(i + 1) % v.length].p, v[i].b));
  return pts;
}

function texteMtext(o) {
  const brut = o.g.filter((x) => x[0] === 3).map((x) => x[1]).join("") + txt(o, 1);
  return brut.replace(/\\P/g, "\n").replace(/\\[A-Za-z][^;\\{}]*;/g, "").replace(/\\[~ ]/g, " ").replace(/[{}]/g, "").replace(/\\\\/g, "\\").trim();
}

/** Lit le texte d'un DXF : calques, traits (polylignes en unités du dessin), textes, unités. */
export function lireDxf(texte) {
  const tous = objets(paires(texte));
  const sections = {};
  let nom = null;
  for (let i = 0; i < tous.length; i++) {
    const o = tous[i];
    if (o.type === "SECTION") { nom = txt(o, 2); sections[nom] = []; continue; }
    if (o.type === "ENDSEC") { nom = null; continue; }
    if (nom) sections[nom].push(o);
  }
  if (!sections.ENTITIES) throw new Error("Ce fichier ne ressemble pas à un DXF (pas de section ENTITIES).");

  // unités ($INSUNITS dans l'en-tête : « 9 / $INSUNITS » puis « 70 / valeur »)
  let insunits = 0;
  for (const p of paires(texte)) if (p[0] === 9 && p[1].trim() === "$INSUNITS") { insunits = -1; } else if (insunits === -1 && p[0] === 70) { insunits = parseInt(p[1], 10) || 0; break; }
  if (insunits < 0) insunits = 0;

  // calques : éteints (couleur négative) ou gelés (70 & 1) → masqués par défaut
  const calques = {};
  for (const o of sections.TABLES || []) if (o.type === "LAYER") {
    calques[txt(o, 2)] = { n: 0, visible: !(num(o, 70) & 1) && num(o, 62, 7) >= 0 };
  }

  // blocs
  const blocs = {};
  let bloc = null;
  for (const o of sections.BLOCKS || []) {
    if (o.type === "BLOCK") { bloc = { base: [num(o, 10), num(o, 20)], ents: [] }; blocs[txt(o, 2)] = bloc; }
    else if (o.type === "ENDBLK") bloc = null;
    else if (bloc) bloc.ents.push(o);
  }

  const traits = [], textes = [];
  let nbPoints = 0;
  const ajouter = (calque, pts, m) => {
    if (pts.length < 2 || nbPoints > MAX_POINTS) return;
    nbPoints += pts.length;
    traits.push({ calque, pts: pts.map((p) => app(m, p)) });
  };

  function parcourir(ents, m, calqueParent, profondeur) {
    for (let i = 0; i < ents.length; i++) {
      const o = ents[i];
      if (num(o, 67) === 1) continue;                      // espace papier (mise en page)
      let calque = txt(o, 8, "0");
      if (calque === "0" && calqueParent) calque = calqueParent;
      if (!calques[calque]) calques[calque] = { n: 0, visible: true };
      const t = o.type;
      if (IGNORES.has(t)) continue;
      calques[calque].n += 1;
      if (t === "LINE") ajouter(calque, [[num(o, 10), num(o, 20)], [num(o, 11), num(o, 21)]], m);
      else if (t === "LWPOLYLINE") ajouter(calque, polyligne(sommets(o), num(o, 70) & 1), m);
      else if (t === "POLYLINE") {
        const fl = num(o, 70);
        const v = [];
        let j = i + 1;
        for (; j < ents.length && ents[j].type === "VERTEX"; j++) v.push({ p: [num(ents[j], 10), num(ents[j], 20)], b: num(ents[j], 42) });
        i = j;                                             // saute les VERTEX et le SEQEND
        if (!(fl & 16) && !(fl & 64)) ajouter(calque, polyligne(v, fl & 1), m);   // pas les maillages 3D
      } else if (t === "CIRCLE") ajouter(calque, arc(num(o, 10), num(o, 20), num(o, 40), 0, 2 * Math.PI), m);
      else if (t === "ARC") ajouter(calque, arc(num(o, 10), num(o, 20), num(o, 40), num(o, 50) * Math.PI / 180, num(o, 51) * Math.PI / 180), m);
      else if (t === "ELLIPSE") {
        const cx = num(o, 10), cy = num(o, 20), ax = num(o, 11), ay = num(o, 21), k = num(o, 40, 1);
        let a0 = num(o, 41, 0), a1 = num(o, 42, 2 * Math.PI);
        while (a1 <= a0) a1 += 2 * Math.PI;
        const n = Math.max(8, Math.ceil((a1 - a0) / (Math.PI / 18)));
        ajouter(calque, Array.from({ length: n + 1 }, (_, s) => {
          const a = a0 + (a1 - a0) * s / n, c = Math.cos(a), sn = Math.sin(a) * k;
          return [cx + ax * c - ay * sn, cy + ay * c + ax * sn];
        }), m);
      } else if (t === "SPLINE") {
        const fit = [], ctl = [];
        for (let g = 0; g < o.g.length; g++) {
          const [c, s] = o.g[g];
          if (c === 11) fit.push([parseFloat(s), 0]); else if (c === 21 && fit.length) fit[fit.length - 1][1] = parseFloat(s);
          else if (c === 10) ctl.push([parseFloat(s), 0]); else if (c === 20 && ctl.length) ctl[ctl.length - 1][1] = parseFloat(s);
        }
        ajouter(calque, fit.length >= 2 ? fit : ctl, m);
      } else if (t === "TEXT" || t === "MTEXT") {
        const contenu = t === "TEXT" ? txt(o, 1) : texteMtext(o);
        if (!contenu) continue;
        const h = num(o, 40, 1) * echelleM(m);
        let rot = num(o, 50) * Math.PI / 180;
        if (t === "MTEXT" && o.g.some((x) => x[0] === 11)) rot = Math.atan2(num(o, 21), num(o, 11));
        rot += Math.atan2(m[1], m[0]);
        const [x, y] = app(m, [num(o, 10), num(o, 20)]);
        textes.push({ calque, x, y, h, rot, texte: contenu.slice(0, 200) });
      } else if ((t === "INSERT" || t === "DIMENSION") && profondeur < 8) {
        const b = blocs[txt(o, 2)];
        if (!b) continue;
        if (t === "DIMENSION") { parcourir(b.ents, m, calque, profondeur + 1); continue; }   // le bloc *D est déjà en coordonnées du dessin
        const sx = num(o, 41, 1), sy = num(o, 42, 1), r = num(o, 50) * Math.PI / 180;
        const ins = [num(o, 10), num(o, 20)];
        let mb = [Math.cos(r) * sx, Math.sin(r) * sx, -Math.sin(r) * sy, Math.cos(r) * sy, ins[0], ins[1]];
        mb = mul(mb, [1, 0, 0, 1, -b.base[0], -b.base[1]]);
        parcourir(b.ents, mul(m, mb), calque, profondeur + 1);
      }
    }
  }
  parcourir(sections.ENTITIES, ID, null, 0);
  if (!traits.length && !textes.length) throw new Error("Aucun trait lisible dans ce DXF.");

  // emprise : on écarte les éléments perdus très loin du dessin (fréquent dans les fichiers d'architecte)
  const xs = [], ys = [];
  for (const t of traits) for (const p of t.pts) { xs.push(p[0]); ys.push(p[1]); }
  for (const t of textes) { xs.push(t.x); ys.push(t.y); }
  const ext = emprise(xs, ys);

  // unité : celle du fichier, sinon devinée d'après la taille (une maison fait entre 5 et 100 m)
  const taille = Math.max(ext.xmax - ext.xmin, ext.ymax - ext.ymin) || 1;
  let unite, facteur, devinee = false;
  if (UNITES[insunits]) [unite, facteur] = UNITES[insunits];
  if (!facteur || taille * facteur < 1 || taille * facteur > 5000) {
    devinee = true;
    if (taille > 2000) [unite, facteur] = ["mm", 0.001];
    else if (taille > 200) [unite, facteur] = ["cm", 0.01];
    else [unite, facteur] = ["m", 1];
  }
  return { calques, traits, textes, ext, unite, facteur, devinee, tronque: nbPoints > MAX_POINTS };
}

function emprise(xs, ys) {
  // Le cœur du dessin (10 % à 90 % des points) donne l'échelle ; on écarte ce qui est à plus de deux fois sa taille.
  const tri = (t) => [...t].sort((a, b) => a - b);
  const q = (t, f) => t[Math.min(t.length - 1, Math.max(0, Math.round(f * (t.length - 1))))];
  const sx = tri(xs), sy = tri(ys);
  const x0 = q(sx, 0.1), x1 = q(sx, 0.9), y0 = q(sy, 0.1), y1 = q(sy, 0.9);
  const L = Math.max(x1 - x0, y1 - y0) || Math.max(sx[sx.length - 1] - sx[0], sy[sy.length - 1] - sy[0], 1);
  const ok = (x, y) => x >= x0 - 2 * L && x <= x1 + 2 * L && y >= y0 - 2 * L && y <= y1 + 2 * L;
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity, ecartes = 0;
  for (let i = 0; i < xs.length; i++) {
    if (!ok(xs[i], ys[i])) { ecartes++; continue; }
    xmin = Math.min(xmin, xs[i]); xmax = Math.max(xmax, xs[i]); ymin = Math.min(ymin, ys[i]); ymax = Math.max(ymax, ys[i]);
  }
  return { xmin, xmax, ymin, ymax, coupe: ecartes > 0 };
}

const echapper = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Dessine les calques choisis en SVG. Renvoie le SVG et ses dimensions : 1 px = « echelle » mètres. */
export function svgDxf(lu, calquesVisibles = null) {
  const voir = (c) => calquesVisibles ? calquesVisibles.has(c) : lu.calques[c]?.visible !== false;
  const f = lu.facteur;
  const xs = [], ys = [];
  for (const t of lu.traits) if (voir(t.calque)) for (const p of t.pts) { xs.push(p[0]); ys.push(p[1]); }
  for (const t of lu.textes) if (voir(t.calque)) { xs.push(t.x); ys.push(t.y); }
  if (!xs.length) throw new Error("Aucun calque choisi : coche au moins un calque.");
  const ext = emprise(xs, ys);
  const lm = (ext.xmax - ext.xmin) * f, hm = (ext.ymax - ext.ymin) * f;
  const P = Math.min(100, 4000 / Math.max(lm, hm, 0.01));       // pixels par mètre (4000 px au plus)
  const W = Math.max(1, Math.ceil(lm * P)), H = Math.max(1, Math.ceil(hm * P));
  const X = (x) => +(((x - ext.xmin) * f * P).toFixed(1)), Y = (y) => +(((ext.ymax - y) * f * P).toFixed(1));
  const dedans = (p) => p[0] >= ext.xmin && p[0] <= ext.xmax && p[1] >= ext.ymin && p[1] <= ext.ymax;
  const parCalque = {};
  for (const t of lu.traits) {
    if (!voir(t.calque) || (ext.coupe && !t.pts.some(dedans))) continue;
    (parCalque[t.calque] ||= []).push("M" + t.pts.map((p) => `${X(p[0])} ${Y(p[1])}`).join("L"));
  }
  const morceaux = [];
  for (const [c, d] of Object.entries(parCalque)) morceaux.push(`<path data-calque="${echapper(c)}" d="${d.join("")}"/>`);
  const tx = lu.textes.filter((t) => voir(t.calque) && (!ext.coupe || dedans([t.x, t.y]))).map((t) => {
    const fs = Math.max(1, t.h * f * P).toFixed(1), x = X(t.x), y = Y(t.y), a = (-t.rot * 180 / Math.PI).toFixed(1);
    const lignes = t.texte.split("\n").map((l, i) => `<tspan x="${x}" dy="${i ? fs : 0}">${echapper(l)}</tspan>`).join("");
    return `<text x="${x}" y="${y}" font-size="${fs}" transform="rotate(${a} ${x} ${y})">${lignes}</text>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + `<rect width="100%" height="100%" fill="#fff"/>`
    + `<g fill="none" stroke="#1f2937" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round">${morceaux.join("")}</g>`
    + `<g fill="#1f2937" font-family="Arial, sans-serif">${tx.join("")}</g></svg>`;
  return { svg, largeur: W, hauteur: H, echelle: 1 / P, largeurM: lm, hauteurM: hm, gaucheM: ext.xmin * f, hautM: ext.ymax * f };
}

/** Image (data URL) prête pour plan.fond. */
export function donneesSvg(svg) {
  const octets = new TextEncoder().encode(svg);
  let bin = "";
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return "data:image/svg+xml;base64," + btoa(bin);
}

// ---------------------------------------------------------------- traits → murs
// Un mur dessiné en DXF = deux traits parallèles écartés de son épaisseur. On cherche ces paires, on en tire l'axe et
// l'épaisseur, puis on raccorde les morceaux (portes, angles, cloisons en T). Coordonnées rendues en mètres, y vers le haut.
const RAD = Math.PI / 180;

export function detecterMurs(lu, calquesVisibles = null, o = {}) {
  const epMin = o.epMin ?? 0.07, epMax = o.epMax ?? 0.5, lMin = o.lMin ?? 0.3, tolA = (o.tolAngle ?? 2) * RAD;
  const voir = (c) => calquesVisibles ? calquesVisibles.has(c) : lu.calques[c]?.visible !== false;
  const f = lu.facteur;
  const xs = [], ys = [];
  for (const t of lu.traits) if (voir(t.calque)) for (const p of t.pts) { xs.push(p[0]); ys.push(p[1]); }
  if (!xs.length) return [];
  const ext = emprise(xs, ys);
  const dedans = (p) => p[0] >= ext.xmin && p[0] <= ext.xmax && p[1] >= ext.ymin && p[1] <= ext.ymax;

  // 1. segments droits assez longs (les arcs de porte, découpés en petits morceaux, tombent d'eux-mêmes)
  const brut = [];
  for (const t of lu.traits) {
    if (!voir(t.calque)) continue;
    for (let i = 1; i < t.pts.length; i++) {
      const a = t.pts[i - 1], b = t.pts[i];
      if (ext.coupe && !(dedans(a) && dedans(b))) continue;
      const ax = a[0] * f, ay = a[1] * f, bx = b[0] * f, by = b[1] * f;
      const L = Math.hypot(bx - ax, by - ay);
      if (L < 0.005) continue;
      let ang = Math.atan2(by - ay, bx - ax);
      if (ang < 0) ang += Math.PI;
      if (ang >= Math.PI - 1e-9) ang -= Math.PI;
      brut.push({ ax, ay, bx, by, L, ang });
      if (brut.length > 80000) throw new Error("Dessin trop chargé pour trouver les murs : décoche les calques inutiles.");
    }
  }
  // traits d'une même face coupés en morceaux (à la jonction d'une cloison, par exemple) → recollés
  const segs = recoller(brut, tolA).filter((s) => s.L >= lMin).map((s) => ({ ...s, couvert: [[], []] }));

  // 2. paires parallèles : regroupées par direction, triées par position perpendiculaire
  const groupes = new Map();
  for (const s of segs) {
    const k = Math.round(s.ang / tolA) % Math.round(Math.PI / tolA);
    if (!groupes.has(k)) groupes.set(k, []);
    groupes.get(k).push(s);
  }
  const candidats = [];
  const nbG = Math.round(Math.PI / tolA);
  for (const [k, g] of groupes) {
    const voisins = [...g, ...(groupes.get((k + 1) % nbG) || [])];
    const ref = k * tolA, ux = Math.cos(ref), uy = Math.sin(ref);
    for (const s of voisins) s._d = -uy * (s.ax + s.bx) / 2 + ux * (s.ay + s.by) / 2;
    voisins.sort((p, q) => p._d - q._d);
    for (let i = 0; i < voisins.length; i++) {
      const s = voisins[i];
      for (let j = i + 1; j < voisins.length && voisins[j]._d - s._d <= epMax + 0.05; j++) {
        const t = voisins[j];
        if (!g.includes(s) && !g.includes(t)) continue;        // paire déjà vue dans l'autre groupe
        let da = Math.abs(s.ang - t.ang); da = Math.min(da, Math.PI - da);
        if (da > tolA) continue;
        const p = paire(s, t);
        if (p && p.ep >= epMin && p.ep <= epMax && p.o1 - p.o0 >= lMin) candidats.push(p);
      }
    }
  }
  candidats.sort((p, q) => p.ep - q.ep);

  // 3. on garde les plus proches d'abord ; chaque côté d'un trait ne sert qu'une fois sur une même portion
  let murs = [];
  for (const c of candidats) {
    if (couvert(c.s, c.cs, c.ts0, c.ts1) > 0.5 || couvert(c.t, c.ct, c.tt0, c.tt1) > 0.5) continue;
    c.s.couvert[c.cs].push([c.ts0, c.ts1]);
    c.t.couvert[c.ct].push([c.tt0, c.tt1]);
    murs.push({ cx: c.cx, cy: c.cy, ux: c.ux, uy: c.uy, t0: c.o0, t1: c.o1, ep: c.ep });
  }

  // 4. morceaux alignés et de même épaisseur qui se suivent (coupés par une cloison) → un seul mur
  const alignes = (a, b) => {
    if (!paralleles(a, b, tolA) || Math.abs(ecart(a, b)) > 0.03 || Math.abs(a.ep - b.ep) > 0.03) return null;
    const [b0, b1] = projeter(b, a);
    if (b0 > a.t1 + 0.25 || b1 < a.t0 - 0.25) return null;    // jusqu'à 25 cm : une cloison, pas une porte
    return { ...a, t0: Math.min(a.t0, b0), t1: Math.max(a.t1, b1), ep: Math.max(a.ep, b.ep) };
  };
  murs = fusionner(murs, alignes);
  // 5. murs collés côte à côte (doublage, isolant, vitrage dans l'épaisseur) → un seul mur
  murs = fusionner(murs, (a, b) => {
    if (!paralleles(a, b, tolA)) return null;
    const d = Math.abs(ecart(a, b));
    if (Math.abs(d - (a.ep + b.ep) / 2) > 0.025 || a.ep + b.ep > epMax + 0.1) return null;
    const ov = recouvrement(a, b);
    if (ov < 0.6 * Math.min(a.t1 - a.t0, b.t1 - b.t0)) return null;
    const ds = ecart(a, b);                                      // faces des deux murs, en travers de a
    const lo = Math.min(-a.ep / 2, ds - b.ep / 2), hi = Math.max(a.ep / 2, ds + b.ep / 2);
    const m = (lo + hi) / 2, ep = hi - lo;
    const nx = -a.uy, ny = a.ux;
    const [b0, b1] = projeter(b, a);
    return { cx: a.cx + nx * m, cy: a.cy + ny * m, ux: a.ux, uy: a.uy, t0: Math.min(a.t0, b0), t1: Math.max(a.t1, b1), ep };
  });

  murs = fusionner(murs, alignes);

  // 6. angles et cloisons en T : chaque bout est prolongé (ou raccourci) jusqu'à l'axe du mur qu'il rejoint
  const segM = murs.map((m) => ({ m, a: [m.cx + m.ux * m.t0, m.cy + m.uy * m.t0], b: [m.cx + m.ux * m.t1, m.cy + m.uy * m.t1] }));
  for (const w of segM) {
    for (const bout of ["a", "b"]) {
      const E = w[bout];
      let mieux = null, dMieux = Infinity, appui = null;
      for (const v of segM) {
        if (v === w) continue;
        let da = Math.abs(Math.atan2(w.m.uy, w.m.ux) - Math.atan2(v.m.uy, v.m.ux)) % Math.PI;
        da = Math.min(da, Math.PI - da);
        if (da < 20 * RAD) continue;
        const I = intersection(w.a, w.b, v.a, v.b);
        if (!I) continue;
        const tI = (I[0] - w.m.cx) * w.m.ux + (I[1] - w.m.cy) * w.m.uy;    // on prolonge, on ne raccourcit (presque) pas
        const recul = Math.max(0.03, w.m.ep / 2 + 0.01);                   // faces qui dépassent dans le mur rejoint
        if (bout === "a" ? tI > w.m.t0 + recul : tI < w.m.t1 - recul) continue;
        const dE = Math.hypot(I[0] - E[0], I[1] - E[1]);
        if (dE > Math.max(w.m.ep, v.m.ep) / 2 + 0.1) continue;
        const tv = (I[0] - v.m.cx) * v.m.ux + (I[1] - v.m.cy) * v.m.uy;   // I doit tomber sur l'autre mur (ou tout près)
        if (tv < v.m.t0 - w.m.ep / 2 - 0.1 || tv > v.m.t1 + w.m.ep / 2 + 0.1) continue;
        if (dE < dMieux) { dMieux = dE; mieux = I; appui = v; }
      }
      if (mieux) { w[bout + "2"] = mieux; w.lie = (w.lie || 0) + 1; (appui.cloisons ||= []).push(w); }
    }
  }
  // un « mur » isolé et court, raccordé à rien, est presque toujours un meuble ou un détail : on l'écarte ; mais le bout de
  // mur entre deux portes, sur lequel s'appuie une vraie cloison (longue, ou tenue aussi à son autre bout), est gardé
  const long = (w) => w.m.t1 - w.m.t0 >= 2;
  return segM.filter((w) => w.lie || long(w) || (w.cloisons || []).some((c) => long(c) || c.lie === 2))
    .map((w) => ({ a: w.a2 || w.a, b: w.b2 || w.b, ep: Math.round(w.m.ep * 100) / 100 }))
    .map((w) => ({ a: w.a.map((v) => Math.round(v * 100) / 100), b: w.b.map((v) => Math.round(v * 100) / 100), ep: w.ep }))
    .filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) >= lMin);
}

function paire(s, t) {
  // repère du plus long : u le long, n en travers
  const [p, q] = s.L >= t.L ? [s, t] : [t, s];
  const ux = (p.bx - p.ax) / p.L, uy = (p.by - p.ay) / p.L, nx = -uy, ny = ux;
  const pr = (x, y) => [(x - p.ax) * ux + (y - p.ay) * uy, (x - p.ax) * nx + (y - p.ay) * ny];
  const [qa, qan] = pr(q.ax, q.ay), [qb, qbn] = pr(q.bx, q.by);
  const ep = Math.abs((qan + qbn) / 2);
  const o0 = Math.max(0, Math.min(qa, qb)), o1 = Math.min(p.L, Math.max(qa, qb));
  if (o1 <= o0) return null;
  const sgn = (qan + qbn) / 2 > 0 ? 1 : -1;
  // portions recouvertes sur chacun des deux traits, en abscisse propre à chaque trait
  const surQ = (v) => (v - Math.min(qa, qb)) / Math.abs(qb - qa) * q.L;
  const qInverse = qb < qa;
  const tq0 = qInverse ? q.L - surQ(o1) : surQ(o0), tq1 = qInverse ? q.L - surQ(o0) : surQ(o1);
  // côté : 0 = à gauche du trait (sens a→b), 1 = à droite
  const cp = sgn > 0 ? 0 : 1;
  const qux = (q.bx - q.ax) / q.L, quy = (q.by - q.ay) / q.L;
  const versP = (p.ax - q.ax) * -quy + (p.ay - q.ay) * qux;    // p est-il à gauche de q ?
  const cq = versP > 0 ? 0 : 1;
  const r = { ep, o0, o1, ux, uy, cx: p.ax + nx * sgn * ep / 2, cy: p.ay + ny * sgn * ep / 2 };
  if (p === s) Object.assign(r, { s: p, cs: cp, ts0: o0, ts1: o1, t: q, ct: cq, tt0: tq0, tt1: tq1 });
  else Object.assign(r, { s: q, cs: cq, ts0: tq0, ts1: tq1, t: p, ct: cp, tt0: o0, tt1: o1 });
  return r;
}

function couvert(seg, cote, t0, t1) {
  // part de [t0, t1] déjà prise sur ce côté du trait
  const iv = seg.couvert[cote].map(([a, b]) => [Math.max(a, t0), Math.min(b, t1)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, fin = -Infinity;
  for (const [a, b] of iv) { const d = Math.max(a, fin); if (b > d) total += b - d; fin = Math.max(fin, b); }
  return total / Math.max(1e-9, t1 - t0);
}

const paralleles = (a, b, tol) => Math.abs(a.ux * b.uy - a.uy * b.ux) < Math.sin(tol);
const ecart = (a, b) => (b.cx - a.cx) * -a.uy + (b.cy - a.cy) * a.ux;          // position de b en travers de a
function projeter(b, a) {
  const p = (t) => (b.cx + b.ux * t - a.cx) * a.ux + (b.cy + b.uy * t - a.cy) * a.uy;
  const x = p(b.t0), y = p(b.t1);
  return [Math.min(x, y), Math.max(x, y)];
}
function recouvrement(a, b) {
  const [b0, b1] = projeter(b, a);
  return Math.min(a.t1, b1) - Math.max(a.t0, b0);
}
function fusionner(murs, essai) {
  let change = true;
  while (change) {
    change = false;
    for (let i = 0; i < murs.length && !change; i++) {
      for (let j = i + 1; j < murs.length; j++) {
        const m = essai(murs[i], murs[j]);
        if (m) { murs[i] = m; murs.splice(j, 1); change = true; break; }
      }
    }
  }
  return murs;
}
function intersection(p1, p2, p3, p4) {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
  return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
}

function recoller(segs, tolA) {
  const res = [], vus = new Array(segs.length).fill(false);
  const ordre = segs.map((s, i) => i).sort((i, j) => segs[i].ang - segs[j].ang);
  for (let n = 0; n < ordre.length; n++) {
    const i = ordre[n];
    if (vus[i]) continue;
    const s = segs[i], ux = Math.cos(s.ang), uy = Math.sin(s.ang);
    const d0 = -uy * s.ax + ux * s.ay;
    const iv = [];
    for (let m = n; m < ordre.length && segs[ordre[m]].ang - s.ang <= tolA / 4; m++) {
      const t = segs[ordre[m]];
      if (vus[ordre[m]]) continue;
      if (Math.abs(-uy * t.ax + ux * t.ay - d0) > 0.01 || Math.abs(-uy * t.bx + ux * t.by - d0) > 0.01) continue;
      vus[ordre[m]] = true;
      const p = t.ax * ux + t.ay * uy, q = t.bx * ux + t.by * uy;
      iv.push([Math.min(p, q), Math.max(p, q)]);
    }
    // les traits presque horizontaux de part et d'autre de 0°/180° ne sont pas recollés entre eux : sans gravité
    iv.sort((a, b) => a[0] - b[0]);
    let [a, b] = iv[0];
    const pousser = () => res.push({ ax: ux * a - uy * d0, ay: uy * a + ux * d0, bx: ux * b - uy * d0, by: uy * b + ux * d0, L: b - a, ang: s.ang });
    for (let k = 1; k < iv.length; k++) {
      if (iv[k][0] <= b + 0.25) b = Math.max(b, iv[k][1]); else { pousser(); [a, b] = iv[k]; }
    }
    pousser();
  }
  return res;
}
