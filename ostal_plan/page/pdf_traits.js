// Ostal Plan – traits et textes d'une page PDF dessinée en vectoriel (plan d'architecte exporté en PDF),
// lus avec pdf.js, pour la même détection de murs et de pièces que pour un DXF.
// Coordonnées rendues en pixels de l'image du fond (celle affichée sur le plan).

const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3],
                       m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const app = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const MAX_POINTS = 400000;

function bezier(p0, p1, p2, p3, n = 6) {
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
              u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  return pts;
}

/** page : page pdf.js ; OPS : pdfjs.OPS ; vue : viewport du rendu. Rend { traits: [{pts}], textes: [{x, y, texte}], nbPoints }. */
export async function traitsPdf(page, OPS, vue) {
  const liste = await page.getOperatorList();
  const traits = [];
  let nb = 0;
  let ctm = vue.transform.slice();                       // espace PDF → pixels de l'image
  const pile = [];
  const ajouter = (pts) => { if (pts.length >= 2 && nb < MAX_POINTS) { traits.push({ pts }); nb += pts.length; } };
  for (let i = 0; i < liste.fnArray.length; i++) {
    const fn = liste.fnArray[i], args = liste.argsArray[i];
    if (fn === OPS.save) pile.push(ctm);
    else if (fn === OPS.restore) ctm = pile.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) { pile.push(ctm); if (Array.isArray(args[0]) && args[0].length === 6) ctm = mul(ctm, args[0]); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = pile.pop() || ctm;
    else if (fn === OPS.constructPath) {
      const [ops, nums] = args;
      let k = 0, courant = [], debut = null, dernier = null;
      const P = (x, y) => app(ctm, x, y);
      const finir = () => { ajouter(courant); courant = []; };
      for (const op of ops) {
        if (op === OPS.moveTo) { finir(); dernier = [nums[k], nums[k + 1]]; k += 2; debut = dernier; courant = [P(...dernier)]; }
        else if (op === OPS.lineTo) { dernier = [nums[k], nums[k + 1]]; k += 2; courant.push(P(...dernier)); }
        else if (op === OPS.curveTo) {
          const c1 = [nums[k], nums[k + 1]], c2 = [nums[k + 2], nums[k + 3]], p = [nums[k + 4], nums[k + 5]]; k += 6;
          for (const q of bezier(dernier || p, c1, c2, p)) courant.push(P(...q));
          dernier = p;
        } else if (op === OPS.curveTo2) {                    // premier point de contrôle = point courant
          const c2 = [nums[k], nums[k + 1]], p = [nums[k + 2], nums[k + 3]]; k += 4;
          for (const q of bezier(dernier || p, dernier || p, c2, p)) courant.push(P(...q));
          dernier = p;
        } else if (op === OPS.curveTo3) {                    // second point de contrôle = point d'arrivée
          const c1 = [nums[k], nums[k + 1]], p = [nums[k + 2], nums[k + 3]]; k += 4;
          for (const q of bezier(dernier || p, c1, p, p)) courant.push(P(...q));
          dernier = p;
        } else if (op === OPS.closePath) { if (debut && courant.length) courant.push(P(...debut)); dernier = debut; }
        else if (op === OPS.rectangle) {
          finir();
          const [x, y, w, h] = [nums[k], nums[k + 1], nums[k + 2], nums[k + 3]]; k += 4;
          ajouter([P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h), P(x, y)]);
          debut = dernier = [x, y];
        }
      }
      finir();
    }
  }
  const textes = [];
  try {
    const tc = await page.getTextContent();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim() || !it.transform) continue;
      const [x, y] = app(vue.transform, it.transform[4], it.transform[5]);
      textes.push({ x, y, texte: it.str });
    }
  } catch (err) { /* page sans texte lisible */ }
  return { traits, textes, nbPoints: nb };
}

/** Objet au format de lireDxf (y vers le haut, 1 unité = facteur mètres) pour detecterMurs. */
export function commeDxf({ traits, textes }, metresParPixel) {
  return {
    calques: { PDF: { n: traits.length, visible: true } },
    traits: traits.map((t) => ({ calque: "PDF", pts: t.pts.map(([x, y]) => [x, -y]) })),
    textes: textes.map((t) => ({ calque: "PDF", x: t.x, y: -t.y, h: 0, rot: 0, texte: t.texte })),
    facteur: metresParPixel, unite: "px", devinee: false,
  };
}
