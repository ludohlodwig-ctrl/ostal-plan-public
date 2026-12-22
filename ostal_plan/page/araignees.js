// Fiches de câblage des araignées (boîtes de dérivation des combles) : pour chaque araignée, le circuit qui arrive
// du tableau, les points lumineux qu'elle dessert, les interrupteurs qui les commandent et les bornes à prévoir.
// Module pur (sans page) : utilisé par le dossier électrique et testé à part.
"use strict";

const LUMIERES = new Set(["lumiere", "applique"]);
const cle = (t) => String(t || "").trim().toLowerCase().replace(/\s+/g, " ");

// Bornes à levier de 2, 3 ou 5 entrées ; au-delà, des bornes de 5 reliées par un petit fil (2 entrées perdues par liaison).
export function bornes(entrees) {
  if (entrees <= 1) return [];
  if (entrees <= 5) return [entrees <= 2 ? 2 : entrees <= 3 ? 3 : 5];
  return Array(Math.ceil((entrees - 2) / 3)).fill(5);
}
export function texteBornes(entrees) {
  const b = bornes(entrees);
  if (!b.length) return "—";
  if (b.length === 1) return `1 borne de ${b[0]} entrées`;
  return `${b.length} bornes de 5 entrées reliées entre elles`;
}

// pieceDe(symbole) → nom de la pièce (ou "") ; renvoie une fiche par araignée.
export function fichesAraignees(plan, pieceDe) {
  const symboles = plan.symboles || [];
  const inters = symboles.filter((s) => s.genre === "interrupteur");
  const fiches = [];
  for (const a of symboles.filter((s) => s.genre === "araignee")) {
    const circuit = String(a.circuit || "").trim();
    const lumieres = circuit ? symboles.filter((s) => LUMIERES.has(s.genre) && cle(s.circuit) === cle(circuit) && !s.a_placer) : [];
    // regroupe les points lumineux commandés par les mêmes interrupteurs
    const groupes = new Map();
    for (const l of lumieres) {
      const parQui = inters.filter((i) => (i.commande || []).includes(l.id)).map((i) => i.id).sort();
      const k = parQui.join("|");
      if (!groupes.has(k)) groupes.set(k, { inters: parQui.map((id) => inters.find((i) => i.id === id)), lumieres: [] });
      groupes.get(k).lumieres.push(l);
    }
    const commandes = [...groupes.values()].map((g) => {
      const n = g.inters.length;
      const type = n === 0 ? "sans" : n === 1 ? "simple" : n === 2 ? "va-et-vient" : "telerupteur";
      const pieces = [...new Set(g.lumieres.map(pieceDe).filter(Boolean))];
      return { type, inters: g.inters, lumieres: g.lumieres, pieces, fils: filsDe(type, g.lumieres.length, n) };
    }).sort((x, y) => (x.pieces[0] || "").localeCompare(y.pieces[0] || ""));
    const avecCommande = commandes.filter((c) => c.type !== "sans");
    fiches.push({
      araignee: a, circuit, lumieres, commandes,
      bornes: {
        neutre: 1 + lumieres.length,                                 // arrivée + un neutre par point lumineux
        terre: 1 + lumieres.length,
        phase: 1 + avecCommande.length,                              // arrivée + une phase vers chaque commande
        retours: avecCommande.filter((c) => c.lumieres.length > 1).map((c) => ({ pieces: c.pieces, entrees: 1 + c.lumieres.length })),
      },
    });
  }
  return fiches;
}

// Fils qui partent de l'araignée pour une commande (couleurs conseillées : neutre bleu, terre vert-jaune,
// phase rouge, retour orange, navettes violet).
function filsDe(type, nbLumieres, nbInters) {
  const vers = [`vers chaque point lumineux (${nbLumieres}) : bleu + vert-jaune + retour orange`];
  if (type === "sans") return ["aucun interrupteur ne commande ces points : en relier un sur le plan (outil Interrupteur)"];
  if (type === "simple") return [...vers, "vers l'interrupteur : phase rouge + retour orange"];
  if (type === "va-et-vient")
    return [...vers, "vers le 1er interrupteur : phase rouge", "entre les 2 interrupteurs : 2 navettes violettes",
            "du 2e interrupteur : retour orange vers l'araignée"];
  return [...vers, `télérupteur au tableau, ${nbInters} boutons-poussoirs en parallèle : phase rouge + fil de commande`,
          "ou : un fil de commande par poussoir vers le télérupteur"];
}

const NOMS = { simple: "Simple allumage", "va-et-vient": "Va-et-vient (2 interrupteurs)", telerupteur: "Télérupteur (3 points de commande ou plus)", sans: "Sans commande" };

export function htmlFiches(fiches, pieceDe, echapper, nomNiveau) {
  return fiches.map((f) => {
    const lignes = f.commandes.map((c) => `<tr><td>${echapper(c.pieces.join(", ") || "—")}</td><td>${NOMS[c.type]}</td>`
      + `<td class="nb">${c.lumieres.length}</td><td>${echapper(c.inters.map((i) => pieceDe(i) || "?").join(" + ") || "—")}</td>`
      + `<td>${c.fils.map(echapper).join("<br>")}</td></tr>`).join("");
    const b = f.bornes;
    const retours = b.retours.map((r) => `<li>Retour ${echapper(r.pieces.join(", "))} (orange) : ${texteBornes(r.entrees)}</li>`).join("");
    return `<section><h1>Araignée « ${echapper(f.circuit || "sans nom de circuit")} »</h1>
      <p class="info">${echapper(nomNiveau(f.araignee))} · ${f.lumieres.length} point(s) lumineux · ${f.commandes.length} commande(s)</p>
      <p><b>Arrivée :</b> câble 3 × 1,5 mm² depuis le tableau, circuit « ${echapper(f.circuit)} » (phase rouge, neutre bleu, terre vert-jaune).</p>
      ${f.circuit ? "" : "<p><b>⚠ Donne à cette araignée le nom de son circuit d'éclairage (champ « Circuit ») pour remplir cette fiche.</b></p>"}
      <table><thead><tr><th>Pièce</th><th>Commande</th><th>Points</th><th>Interrupteurs</th><th>Fils depuis l'araignée</th></tr></thead>
      <tbody>${lignes}</tbody></table>
      <h2>Bornes à prévoir dans l'araignée</h2>
      <ul><li>Neutre (bleu) : ${b.neutre} entrées → ${texteBornes(b.neutre)}</li>
      <li>Terre (vert-jaune) : ${b.terre} entrées → ${texteBornes(b.terre)}</li>
      <li>Phase (rouge) : ${b.phase} entrées → ${texteBornes(b.phase)}</li>${retours}</ul>
      <p class="info">Couleurs conseillées (le bleu et le vert-jaune sont réservés au neutre et à la terre). Couper le disjoncteur du circuit avant toute intervention.</p>
    </section>`
    + f.commandes.filter((c) => c.type !== "sans").map((c) => `<section class="montage"><h2>Montage – ${echapper(c.pieces.join(", ") || "points lumineux")} · ${NOMS[c.type]}</h2>
      <p class="info">Araignée « ${echapper(f.circuit)} ». Chaque case orange est le levier d'une borne : un fil par case, dénudé sur 11 mm.
      ${c.type === "telerupteur" ? "Le télérupteur est au tableau : les poussoirs envoient la phase sur sa bobine (fil gris), sa sortie revient en orange vers les points lumineux." : ""}
      ${c.type === "va-et-vient" ? "Les deux navettes violettes vont directement d'un interrupteur à l'autre (sans passer par l'araignée, ou par une borne de 2 si elles y passent)." : ""}</p>
      <div class="schema">${svgMontage(f, c, pieceDe)}</div></section>`).join("");
  }).join("");
}

// ---------------------------------------------------------------- schéma de montage d'une commande
// Dessin (SVG) de ce qui se raccorde dans l'araignée pour une commande : les bornes à levier (une case par fil),
// l'arrivée du tableau, chaque fil jusqu'à la borne de l'interrupteur ou du point lumineux qu'il rejoint, les navettes
// d'un va-et-vient, le télérupteur et ses poussoirs. Fils de 1,5 mm² dans des gaines ICTA Ø16.
const FIL = { phase: "#d0021b", neutre: "#1f6fd1", terre: "#2e9b3a", retour: "#f08c00", navette: "#8e44ad", commande: "#7f8c8d" };
const NOM_FIL = { phase: "rouge (phase)", neutre: "bleu (neutre)", terre: "vert-jaune (terre)", retour: "orange (retour)",
                  navette: "violet (navette)", commande: "gris (commande du télérupteur)" };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const txt = (x, y, t, o = {}) => `<text x="${x}" y="${y}" font-size="${o.taille || 11}" font-weight="${o.gras ? 700 : 400}" `
  + `text-anchor="${o.ancre || "start"}" fill="${o.couleur || "#222"}" font-family="Segoe UI, Arial, sans-serif">${esc(t)}</text>`;
function trait(points, genre) {
  const d = points.map((p, i) => `${i ? "L" : "M"} ${p[0]} ${p[1]}`).join(" ");
  const base = `<path d="${d}" fill="none" stroke="${FIL[genre]}" stroke-width="2.6" stroke-linejoin="round"/>`;
  return genre === "terre" ? base + `<path d="${d}" fill="none" stroke="#f2d200" stroke-width="2.6" stroke-dasharray="6 6"/>` : base;
}

export function svgMontage(fiche, c, pieceDe) {
  const tele = c.type === "telerupteur", vv = c.type === "va-et-vient";
  const inters = c.inters, lampes = c.lumieres;
  // appareils de destination (à droite), chacun avec ses bornes de raccordement
  const appareils = [];
  if (c.type === "simple") appareils.push({ nom: `Interrupteur – ${pieceDe(inters[0]) || "?"}`, bornes: ["L", "1"], gaine: ["phase", "retour"] });
  if (vv) {
    appareils.push({ nom: `Va-et-vient n° 1 – ${pieceDe(inters[0]) || "?"}`, bornes: ["C", "1", "2"], gaine: ["phase", "navette", "navette"] });
    appareils.push({ nom: `Va-et-vient n° 2 – ${pieceDe(inters[1]) || "?"}`, bornes: ["1", "2", "C"], gaine: ["navette", "navette", "retour"] });
  }
  if (tele) inters.forEach((i, k) => appareils.push({ nom: `Bouton-poussoir ${k + 1} – ${pieceDe(i) || "?"}`, bornes: ["1", "2"], gaine: ["phase", "commande"] }));
  lampes.forEach((l, k) => appareils.push({ nom: `${l.genre === "applique" ? "Applique" : "Point lumineux"} ${k + 1} – ${pieceDe(l) || "?"}`,
                                             bornes: ["L", "N", "⏚"], gaine: ["retour", "neutre", "terre"], lampe: true }));
  // bornes de l'araignée : [genre, nom, liste des fils (destination)]
  const bornesA = [
    { genre: "neutre", nom: "Neutre", fils: [{ vers: "tableau" }, ...lampes.map((_, k) => ({ app: appareils.findIndex((a) => a.lampe) + k, borne: "N" }))] },
    { genre: "terre", nom: "Terre", fils: [{ vers: "tableau" }, ...lampes.map((_, k) => ({ app: appareils.findIndex((a) => a.lampe) + k, borne: "⏚" }))] },
    { genre: "phase", nom: "Phase", fils: [{ vers: "tableau" }] },
    { genre: "retour", nom: "Retour", fils: [] },
  ];
  if (c.type === "simple") { bornesA[2].fils.push({ app: 0, borne: "L" }); bornesA[3].fils.push({ app: 0, borne: "1" }); }
  if (vv) { bornesA[2].fils.push({ app: 0, borne: "C" }); bornesA[3].fils.push({ app: 1, borne: "C" }); }
  if (tele) {
    inters.forEach((_, k) => bornesA[2].fils.push({ app: k, borne: "1" }));
    bornesA[3].fils.push({ vers: "tableau", note: "sortie du télérupteur" });
    bornesA.push({ genre: "commande", nom: "Commande", fils: [{ vers: "tableau", note: "bobine du télérupteur" }, ...inters.map((_, k) => ({ app: k, borne: "2" }))] });
  }
  lampes.forEach((_, k) => bornesA[3].fils.push({ app: appareils.findIndex((a) => a.lampe) + k, borne: "L" }));
  // mise en page
  const PAS = 16, X_BOITE = 290, L_BORNE = 64;
  let y = 84;
  for (const b of bornesA) { b.y = y; b.fils.forEach((f, j) => { f.y = y + 12 + j * PAS; f.genre = b.genre; }); y += 12 + b.fils.length * PAS + 30; }
  const hautBoite = y - 66;
  const versDroite = bornesA.flatMap((b) => b.fils.filter((f) => f.app !== undefined));
  const xVoies = X_BOITE + L_BORNE + 40, xApp = xVoies + versDroite.length * 11 + 40;
  let ya = 60;
  for (const a of appareils) { a.y = ya; a.h = 30 + a.bornes.length * PAS; ya += a.h + 34; }
  const hauteur = Math.max(y + 40, ya + 10), largeur = xApp + 330;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="${hauteur}" viewBox="0 0 ${largeur} ${hauteur}">`,
             `<rect width="${largeur}" height="${hauteur}" fill="#fff"/>`];
  const yBorne = (a, nom) => a.y + 24 + a.bornes.indexOf(nom) * PAS;
  // araignée
  s.push(`<rect x="${X_BOITE - 70}" y="50" width="${L_BORNE + 140}" height="${hautBoite}" rx="14" fill="#f4f4f1" stroke="#777" stroke-width="2"/>`);
  s.push(txt(X_BOITE + L_BORNE / 2, 40, "Araignée (boîte de dérivation)", { gras: true, ancre: "middle", taille: 12 }));
  // arrivée du tableau
  s.push(txt(8, 40, tele ? "Du tableau (circuit + télérupteur)" : "Du tableau (circuit d'éclairage)", { gras: true, taille: 11 }));
  let voie = 0;
  for (const b of bornesA) {
    const h = 8 + b.fils.length * PAS;
    s.push(`<rect x="${X_BOITE}" y="${b.y}" width="${L_BORNE}" height="${h}" rx="4" fill="#fff" stroke="${FIL[b.genre]}" stroke-width="2"/>`);
    s.push(txt(X_BOITE + L_BORNE / 2, b.y - 3, `${b.nom} · ${texteBornes(b.fils.length).replace(" entrées", " entr.")}`, { taille: 9, ancre: "middle", couleur: FIL[b.genre], gras: true }));
    for (const f of b.fils) {
      s.push(`<rect x="${X_BOITE + 6}" y="${f.y - 5}" width="10" height="10" rx="2" fill="#f5a623" stroke="#9a6400"/>`);   // levier
      if (f.vers === "tableau") {
        s.push(trait([[X_BOITE, f.y], [20, f.y]], f.genre));
        s.push(txt(24, f.y - 4, f.note || NOM_FIL[f.genre], { taille: 8.5, couleur: "#555" }));
      } else {
        const a = appareils[f.app], xv = xVoies + voie++ * 11, yb = yBorne(a, f.borne);
        s.push(trait([[X_BOITE + L_BORNE, f.y], [xv, f.y], [xv, yb], [xApp, yb]], f.genre));
      }
    }
  }
  // appareils
  appareils.forEach((a, i) => {
    s.push(`<rect x="${xApp}" y="${a.y}" width="190" height="${a.h}" rx="8" fill="${a.lampe ? "#fffbe6" : "#f3f6fa"}" stroke="#666" stroke-width="1.5"/>`);
    s.push(txt(xApp + 30, a.y + 14, a.nom, { gras: true, taille: 10.5 }));
    a.bornes.forEach((nom, k) => {
      const yb = a.y + 24 + k * PAS;
      s.push(`<rect x="${xApp - 4}" y="${yb - 6}" width="22" height="12" rx="2" fill="#ddd" stroke="#666"/>`);
      s.push(txt(xApp + 7, yb + 4, nom, { taille: 9, ancre: "middle", gras: true }));
      s.push(txt(xApp + 24, yb + 4, NOM_FIL[a.gaine[k]], { taille: 9, couleur: FIL[a.gaine[k]] }));
    });
    if (a.lampe) {                                                                  // ampoule
      const cx = xApp + 168, cy = a.y + a.h / 2 + 4;
      s.push(`<circle cx="${cx}" cy="${cy}" r="11" fill="#fff6c2" stroke="#b58900" stroke-width="1.5"/>`
             + `<path d="M ${cx - 7} ${cy - 7} L ${cx + 7} ${cy + 7} M ${cx - 7} ${cy + 7} L ${cx + 7} ${cy - 7}" stroke="#b58900" stroke-width="1.5"/>`);
    }
    const fils = [...new Set(a.gaine)].map((g) => NOM_FIL[g].split(" ")[0]).join(", ");
    s.push(txt(xApp + 200, a.y + 24, "Gaine ICTA Ø16", { taille: 9, couleur: "#555", gras: true }));
    s.push(txt(xApp + 200, a.y + 37, `${a.gaine.length} fils 1,5 mm² :`, { taille: 9, couleur: "#555" }));
    s.push(txt(xApp + 200, a.y + 50, fils, { taille: 9, couleur: "#555" }));
  });
  if (vv) {                                                                         // navettes entre les deux va-et-vient
    const [a1, a2] = appareils;
    ["1", "2"].forEach((n, k) => {
      const x = xApp - 10 - k * 9;
      s.push(trait([[xApp - 4, yBorne(a1, n)], [x, yBorne(a1, n)], [x, yBorne(a2, n)], [xApp - 4, yBorne(a2, n)]], "navette"));
    });
  }
  s.push("</svg>");
  return s.join("");
}
