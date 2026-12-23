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
