// Branchements détaillés pour le dossier électrique : chaque circuit de prises du tableau à la dernière prise
// (repiquage de prise en prise, bornes doubles), et une fiche par appareil (prise, interrupteur simple, va-et-vient,
// bouton-poussoir, point lumineux DCL) avec ses bornes et la couleur de chaque fil. Module pur, testé à part.
"use strict";

const FIL = { phase: "#d0021b", neutre: "#1f6fd1", terre: "#2e9b3a", retour: "#f08c00", navette: "#8e44ad", commande: "#7f8c8d" };
const PRISES = { prise: { section: 1.5, calibre: 16, max: 8 }, prise20: { section: 2.5, calibre: 20, max: 12 },
                 prise_plan: { section: 2.5, calibre: 20, max: 6 } };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const txt = (x, y, t, o = {}) => `<text x="${x}" y="${y}" font-size="${o.taille || 10}" font-weight="${o.gras ? 700 : 400}" `
  + `text-anchor="${o.ancre || "start"}" fill="${o.couleur || "#222"}" font-family="Segoe UI, Arial, sans-serif">${esc(t)}</text>`;
function fil(points, genre, ep = 2.4) {
  const d = points.map((p, i) => `${i ? "L" : "M"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  const b = `<path d="${d}" fill="none" stroke="${FIL[genre]}" stroke-width="${ep}" stroke-linejoin="round"/>`;
  return genre === "terre" ? b + `<path d="${d}" fill="none" stroke="#f2d200" stroke-width="${ep}" stroke-dasharray="6 6"/>` : b;
}
const cle = (t) => String(t || "").trim().toLowerCase().replace(/\s+/g, " ");
const f1 = (v) => String(Math.round(v * 10) / 10).replace(".", ",");

// ---------------------------------------------------------------- circuits de prises
// niveauDe(id) → {altitude}, pieceDe(symbole) → nom de pièce.
export function circuitsPrises(plan, niveauDe, pieceDe) {
  const symboles = (plan.symboles || []).filter((s) => !s.a_placer);
  const tableau = symboles.find((s) => s.genre === "tableau");
  const groupes = new Map();
  for (const s of symboles.filter((x) => PRISES[x.genre])) {
    const k = cle(s.circuit) || `__${s.genre}`;
    if (!groupes.has(k)) groupes.set(k, { nom: String(s.circuit || "").trim() || "Prises sans circuit", prises: [], genre: s.genre });
    const g = groupes.get(k);
    g.prises.push(s);
    if (PRISES[s.genre].section > PRISES[g.genre].section) g.genre = s.genre;
  }
  const z = (s) => niveauDe(s.niveau).altitude + (s.genre === "prise_plan" ? 1.1 : 0.3);
  const pos = (s) => [s.x, s.y, z(s)];
  const d = (a, b) => (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1])) * 1.15 + Math.abs(a[2] - b[2]);
  const out = [];
  for (const g of groupes.values()) {
    // ordre : la prise la plus proche du tableau, puis toujours la plus proche de la précédente
    const reste = [...g.prises], ordre = [];
    let cur = tableau ? [tableau.x, tableau.y, niveauDe(tableau.niveau).altitude + 1.4] : pos(reste[0]);
    while (reste.length) {
      reste.sort((a, b) => d(cur, pos(a)) - d(cur, pos(b)));
      const s = reste.shift();
      ordre.push({ s, piece: pieceDe(s) || "Extérieur", distance: Math.ceil(d(cur, pos(s)) + 0.3) });
      cur = pos(s);
    }
    const r = PRISES[g.genre], alertes = [];
    if (g.prises.length > r.max) alertes.push(`${g.prises.length} prises : ${r.max} au plus sur un circuit ${r.calibre} A en ${f1(r.section)} mm². Le partager en deux circuits.`);
    if (!tableau) alertes.push("Pas de tableau sur le plan : distances comptées depuis la première prise.");
    out.push({ nom: g.nom, genre: g.genre, ...r, ordre, longueur: ordre.reduce((t, o) => t + o.distance, 0) + 0.5, alertes });
  }
  return out.sort((a, b) => a.nom.localeCompare(b.nom));
}

// Une prise vue de dos : trois paires de bornes (arrivée, départ vers la prise suivante).
function prise(x, y, num, piece, dernier) {
  const s = [`<rect x="${x}" y="${y}" width="150" height="104" rx="10" fill="#fbfbfa" stroke="#666" stroke-width="1.5"/>`,
             txt(x + 75, y + 15, `Prise ${num}`, { gras: true, ancre: "middle", taille: 10.5 }),
             txt(x + 75, y + 28, piece, { ancre: "middle", taille: 9, couleur: "#555" })];
  ["L", "N", "⏚"].forEach((b, k) => {
    const yy = y + 46 + k * 20;
    s.push(`<rect x="${x + 8}" y="${yy - 7}" width="16" height="14" rx="2" fill="#ddd" stroke="#666"/>`, txt(x + 16, yy + 4, b, { ancre: "middle", gras: true, taille: 9 }));
    s.push(`<rect x="${x + 126}" y="${yy - 7}" width="16" height="14" rx="2" fill="${dernier ? "#f3f3f3" : "#ddd"}" stroke="#666"/>`);
    s.push(txt(x + 75, yy + 4, ["phase", "neutre", "terre"][k], { ancre: "middle", taille: 8.5, couleur: Object.values(FIL)[k] }));
  });
  return s.join("");
}

export function svgCircuitPrises(c) {
  const PAR_LIGNE = 4, L = 200, H = 150, n = c.ordre.length;
  const lignes = Math.ceil(n / PAR_LIGNE);
  const largeur = 170 + PAR_LIGNE * L, hauteur = 40 + lignes * H + 30;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="${hauteur}" viewBox="0 0 ${largeur} ${hauteur}">`,
             `<rect width="${largeur}" height="${hauteur}" fill="#fff"/>`];
  // départ du tableau
  s.push(`<rect x="10" y="40" width="120" height="104" rx="8" fill="#f3f6fa" stroke="#5b7aa6" stroke-width="1.5"/>`,
         txt(70, 58, "Tableau", { gras: true, ancre: "middle", taille: 11 }), txt(70, 72, `disjoncteur ${c.calibre} A`, { ancre: "middle", taille: 9 }),
         txt(70, 136, `câble 3G${f1(c.section)}`, { ancre: "middle", taille: 9, couleur: "#555" }));
  const bornes = (x, y, cote) => [0, 1, 2].map((k) => [x + (cote === "g" ? 16 : 134), y + 46 + k * 20]);
  let prec = [[130, 86], [130, 106], [130, 126]];                       // sorties du tableau : phase, neutre, terre
  c.ordre.forEach((o, i) => {
    const lig = Math.floor(i / PAR_LIGNE), col = i % PAR_LIGNE;
    const x = 170 + col * L, y = 40 + lig * H;
    s.push(prise(x, y, i + 1, o.piece, i === n - 1));
    const entree = bornes(x, y, "g");
    ["phase", "neutre", "terre"].forEach((g, k) => {
      const [ax, ay] = prec[k], [bx, by] = entree[k];
      const pts = col === 0 && i > 0
        ? [[ax, ay], [ax + 10 + k * 5, ay], [ax + 10 + k * 5, y - 14 + k * 4], [x - 26 + k * 5, y - 14 + k * 4], [x - 26 + k * 5, by], [bx, by]]
        : [[ax, ay], [(ax + bx) / 2 - 6 + k * 6, ay], [(ax + bx) / 2 - 6 + k * 6, by], [bx, by]];
      s.push(fil(pts, g));
    });
    const [mx, my] = col === 0 && i > 0 ? [x - 30, y - 22] : [x - 25, y + 24];
    s.push(txt(mx, my, `${o.distance} m`, { ancre: "middle", taille: 8.5, couleur: "#555", gras: true }));
    prec = bornes(x, y, "d");
  });
  s.push(txt(largeur / 2, hauteur - 10, "Le câble arrive sur la 1re borne de chaque paire et repart de la 2e vers la prise suivante (bornes doubles). "
    + "Dénuder 11 mm, enfoncer jusqu'en butée.", { ancre: "middle", taille: 9, couleur: "#555" }));
  s.push("</svg>");
  return s.join("");
}

// ---------------------------------------------------------------- fiches par appareil
function boite(x, y, w, h, titre, bornes, couleurs) {
  const s = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#fbfbfa" stroke="#666" stroke-width="1.5"/>`,
             txt(x + w / 2, y + 16, titre, { gras: true, ancre: "middle", taille: 11 })];
  bornes.forEach((b, k) => {
    const yy = y + 40 + k * 22;
    s.push(`<rect x="${x + 10}" y="${yy - 8}" width="22" height="16" rx="2" fill="#ddd" stroke="#666"/>`, txt(x + 21, yy + 4, b, { ancre: "middle", gras: true, taille: 9.5 }));
  });
  return { svg: s.join(""), borne: (k) => [x + 10, y + 40 + k * 22] };
}
function arrivee(xg, pts, genres, libelles) {
  return pts.map((p, k) => fil([[xg, p[1]], p], genres[k]) + txt(xg, p[1] - 4, libelles[k], { taille: 8.5, couleur: FIL[genres[k]] })).join("");
}
const FICHES = {
  prise: () => {
    const b = boite(230, 20, 170, 110, "Prise 2P+T", ["L", "N", "⏚"]);
    return { h: 150, svg: b.svg + arrivee(20, [0, 1, 2].map(b.borne), ["phase", "neutre", "terre"], ["rouge (phase)", "bleu (neutre)", "vert-jaune (terre)"]),
             texte: "Suivre le marquage L et N au dos de la prise. La terre est obligatoire. Pour repiquer vers la prise suivante, utiliser la 2e borne de chaque paire." };
  },
  simple: () => {
    const b = boite(230, 20, 170, 90, "Interrupteur simple", ["L", "1"]);
    return { h: 130, svg: b.svg + arrivee(20, [0, 1].map(b.borne), ["phase", "retour"], ["rouge (phase, de l'araignée)", "orange (retour vers l'araignée)"]),
             texte: "L = la phase qui arrive ; 1 = le retour qui repart vers le point lumineux. Pas de neutre dans un interrupteur." };
  },
  "va-et-vient": () => {
    const a = boite(230, 20, 160, 110, "Va-et-vient n° 1", ["C", "1", "2"]);
    const b = boite(230, 160, 160, 110, "Va-et-vient n° 2", ["1", "2", "C"]);
    const nav = [0, 1].map((k) => { const [x1, y1] = a.borne(k + 1), [x2, y2] = b.borne(k); const xv = x1 - 30 - k * 12;
      return fil([[x1, y1], [xv, y1], [xv, y2], [x2, y2]], "navette"); }).join("");
    return { h: 290, svg: a.svg + b.svg + nav + arrivee(20, [a.borne(0)], ["phase"], ["rouge (phase, de l'araignée)"])
             + arrivee(20, [b.borne(2)], ["retour"], ["orange (retour vers l'araignée)"]) + txt(120, 150, "2 navettes violettes", { taille: 9, couleur: FIL.navette, ancre: "middle" }),
             texte: "C = commun (marqué aussi L ou d'une flèche). Les deux navettes relient 1 à 1 et 2 à 2 entre les interrupteurs." };
  },
  poussoir: () => {
    const b = boite(230, 20, 170, 90, "Bouton-poussoir", ["1", "2"]);
    return { h: 130, svg: b.svg + arrivee(20, [0, 1].map(b.borne), ["phase", "commande"], ["rouge (phase)", "gris (commande vers le télérupteur)"]),
             texte: "Tous les poussoirs d'un télérupteur se branchent en parallèle : la phase sur 1, la commande sur 2." };
  },
  dcl: () => {
    const b = boite(230, 20, 170, 110, "Point lumineux (DCL)", ["L", "N", "⏚"]);
    return { h: 150, svg: b.svg + arrivee(20, [0, 1, 2].map(b.borne), ["retour", "neutre", "terre"], ["orange (retour de l'interrupteur)", "bleu (neutre)", "vert-jaune (terre)"]),
             texte: "La boîte DCL reçoit les fils ; le luminaire se branche ensuite sur la fiche DCL, sans outil. Couvercle et crochet supportent jusqu'à 25 kg." };
  },
};
export function svgFiche(genre) {
  const f = FICHES[genre]();
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="${f.h}" viewBox="0 0 440 ${f.h}"><rect width="440" height="${f.h}" fill="#fff"/>${f.svg}</svg>`,
           texte: f.texte };
}

export function htmlBranchements(circuits, echapper) {
  const pages = circuits.map((c) => `<section class="montage"><h1>Circuit de prises « ${echapper(c.nom)} »</h1>
    <p class="info">${c.ordre.length} prise(s) · disjoncteur ${c.calibre} A · câble 3G${f1(c.section)} (ou fils de ${f1(c.section)} mm² en gaine ICTA Ø20) ·
    ≈ ${Math.ceil(c.longueur)} m du tableau à la dernière prise, dans l'ordre le plus court.</p>
    ${c.alertes.length ? `<ul class="alerte">${c.alertes.map((a) => `<li>${echapper(a)}</li>`).join("")}</ul>` : ""}
    <div class="schema">${svgCircuitPrises(c)}</div></section>`);
  const types = [["prise", "Prise de courant"], ["simple", "Interrupteur simple"], ["va-et-vient", "Va-et-vient"], ["poussoir", "Bouton-poussoir (télérupteur)"], ["dcl", "Point lumineux"]];
  const fiches = types.map(([g, nom]) => { const f = svgFiche(g);
    return `<div class="fiche"><h2>${nom}</h2><div class="schema">${f.svg}</div><p class="info">${echapper(f.texte)}</p></div>`; }).join("");
  pages.push(`<section class="montage"><h1>Branchement de chaque appareil</h1>
    <p class="info">Couper le disjoncteur du circuit et vérifier l'absence de tension avant de brancher. Fils rouge = phase, bleu = neutre,
    vert-jaune = terre, orange = retour, violet = navettes, gris = commande du télérupteur. Boîtes d'encastrement de 40 mm de profondeur au moins.</p>${fiches}</section>`);
  return pages.join("");
}

// ---------------------------------------------------------------- circuits spécialisés
// Du tableau à l'appareil : disjoncteur, organe de commande s'il y en a un (contacteur, interrupteur-sectionneur,
// interrupteur de volet), la prise ou la sortie de câble et ses bornes. Valeurs courantes, à recouper avec Ostal Tableau.
FIL.noir = "#222"; FIL.marron = "#7b4a20"; FIL.pilote = "#555";
const PRISE16 = { borne: "Prise 16 A 2P+T dédiée", bornes: ["L", "N", "⏚"] };
const SORTIE = (a) => ({ borne: `Sortie de câble ${a}`, bornes: ["L", "N", "⏚"] });
export const SPECIAUX = {
  four: { nom: "Four", calibre: 20, section: 2.5, ...PRISE16, notes: ["Une prise rien que pour le four, près de la colonne."] },
  lave_linge: { nom: "Lave-linge", calibre: 20, section: 2.5, ...PRISE16, notes: ["Différentiel 30 mA de type A."] },
  lave_vaisselle: { nom: "Lave-vaisselle", calibre: 20, section: 2.5, ...PRISE16, notes: [] },
  seche_linge: { nom: "Sèche-linge", calibre: 20, section: 2.5, ...PRISE16, notes: [] },
  congelateur: { nom: "Congélateur", calibre: 20, section: 2.5, ...PRISE16, notes: ["Conseillé sur un différentiel à part, pour qu'un défaut ailleurs ne le coupe pas."] },
  prise_ext: { nom: "Prise extérieure", calibre: 16, section: 1.5, borne: "Prise étanche IP44 (couvercle)", bornes: ["L", "N", "⏚"], notes: ["Câble U1000 R2V dehors, en gaine si enterré."] },
  prise_ve: { nom: "Prise renforcée véhicule", calibre: 20, section: 2.5, borne: "Prise renforcée 16 A (voiture)", bornes: ["L", "N", "⏚"], notes: ["Différentiel de type A ou F selon le fabricant."] },
  plaque: { nom: "Plaque de cuisson", calibre: 32, section: 6, ...SORTIE("32 A"), notes: ["Sur la plaque, ponter les bornes du bornier comme la notice le montre pour un branchement en monophasé."] },
  chauffe_eau: { nom: "Chauffe-eau", calibre: 20, section: 2.5, ...SORTIE("20 A"), inter: "Contacteur heures creuses (au tableau)",
                 notes: ["Le contacteur, au tableau, ne laisse passer le courant qu'en heures creuses (position Auto).",
                         "Le câble arrive sur le bornier du thermostat, sous le capot du chauffe-eau. Côté eau : voir le dossier plomberie."] },
  vmc: { nom: "VMC", calibre: 2, section: 1.5, ...SORTIE("(boîtier de la VMC)"), notes: ["VMC deux vitesses : un fil de plus vers l'interrupteur de grande vitesse de la cuisine (voir sa notice)."] },
  volet: { nom: "Volet roulant", calibre: 16, section: 1.5, borne: "Moteur du volet (boîte de connexion)", bornes: ["↑", "↓", "N", "⏚"], inter: "Interrupteur de volet", volet: true,
           notes: ["Moteur : noir et marron pour monter et descendre (inverser s'il va à l'envers), bleu neutre, vert-jaune terre."] },
  radiateur: { nom: "Radiateur électrique", calibre: 20, section: 2.5, ...SORTIE("(boîtier de raccordement)"), pilote: true,
               notes: ["Fil pilote (noir ou gris) depuis le programmateur du tableau, jamais relié au neutre."] },
  pac: { nom: "Pompe à chaleur", calibre: null, section: null, borne: "Bornier de l'unité extérieure", bornes: ["L", "N", "⏚"], inter: "Interrupteur-sectionneur extérieur",
         notes: ["Calibre et section : selon la puissance, voir Ostal Tableau.", "Câble U1000 R2V ; liaison avec l'unité intérieure selon la notice."] },
  portail: { nom: "Portail motorisé", calibre: 16, section: 2.5, borne: "Boîtier du moteur", bornes: ["L", "N", "⏚"],
             notes: ["Câble U1000 R2V enterré à 50 cm dans une gaine rouge, grillage avertisseur rouge au-dessus."] },
  ascenseur: { nom: "Ascenseur", calibre: 20, section: 2.5, ...SORTIE("vers l'armoire de commande"), notes: ["Branchement final par l'installateur de l'ascenseur."] },
  centrale_aspi: { nom: "Aspiration centralisée", calibre: 16, section: 2.5, ...PRISE16, notes: ["Les prises d'aspiration se relient à la centrale par un fil de commande basse tension (fourni)."] },
  serveur: { nom: "Serveur (NAS + onduleur)", calibre: 16, section: 2.5, ...PRISE16, notes: ["L'onduleur se branche sur cette prise, le serveur sur l'onduleur."] },
  centrale_pluie: { nom: "Centrale d'eau de pluie", calibre: 16, section: 2.5, ...PRISE16, notes: ["Pompe immergée : son câble passe dans une gaine rouge jusqu'à la cuve."] },
  onduleur_pv: { nom: "Onduleur photovoltaïque", calibre: 32, section: 6, borne: "Sortie courant alternatif de l'onduleur", bornes: ["L", "N", "⏚"], inter: "Interrupteur-sectionneur côté courant alternatif",
                 notes: ["Côté panneaux (courant continu) : à faire par un installateur qualifié.", "Parafoudre au tableau obligatoire."] },
};

const REGROUPES = new Set(["volet", "radiateur"]);          // un seul schéma par circuit, avec la liste des pièces
export function circuitsSpeciaux(plan, pieceDe) {
  const liste = (plan.symboles || []).filter((s) => !s.a_placer && SPECIAUX[s.genre])
    .map((s) => ({ s, spec: SPECIAUX[s.genre], piece: pieceDe(s) || "Extérieur", circuit: String(s.circuit || "").trim(), nombre: 1 }));
  const out = [], groupes = new Map();
  for (const c of liste) {
    if (!REGROUPES.has(c.s.genre)) { out.push(c); continue; }
    const k = `${c.s.genre}|${cle(c.circuit)}`;
    if (!groupes.has(k)) { groupes.set(k, { ...c, pieces: new Map(), nombre: 0 }); out.push(groupes.get(k)); }
    const g = groupes.get(k);
    g.nombre += 1; g.pieces.set(c.piece, (g.pieces.get(c.piece) || 0) + 1);
  }
  for (const g of groupes.values())
    g.piece = [...g.pieces].map(([p, n]) => (n > 1 ? `${p} ×${n}` : p)).join(", ");
  return out.sort((a, b) => a.spec.nom.localeCompare(b.spec.nom) || a.piece.localeCompare(b.piece));
}

export function svgSpecial(c) {
  const sp = c.spec, W = 860, H = sp.volet ? 210 : sp.pilote ? 200 : 180;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>`];
  const box = (x, w, titre, sous, fond = "#f3f6fa") => s.push(`<rect x="${x}" y="30" width="${w}" height="${H - 60}" rx="8" fill="${fond}" stroke="#666" stroke-width="1.5"/>`,
    txt(x + w / 2, 48, titre, { gras: true, ancre: "middle", taille: 10.5 }), ...sous.map((t, k) => txt(x + w / 2, 62 + k * 12, t, { ancre: "middle", taille: 8.5, couleur: "#555" })));
  box(10, 130, "Tableau", [sp.calibre ? `disjoncteur ${sp.calibre} A` : "disjoncteur", c.circuit || ""]);
  const xi = 210, xb = sp.inter ? 430 : 300, xa = 680;
  if (sp.inter) box(xi, 150, sp.inter.split(" (")[0], sp.inter.includes("(") ? ["(" + sp.inter.split(" (")[1]] : [], "#eeeeee");
  box(xb, 170, sp.borne, [c.nombre > 1 ? (c.s.genre === "volet" ? "(un par volet)" : "(un par radiateur)") : c.piece], "#fbfbfa");
  box(xa, 165, sp.nom, ["(appareil)"], "#fffbe6");
  const ys = sp.bornes.map((_, k) => 90 + k * 22);
  sp.bornes.forEach((b, k) => s.push(`<rect x="${xb + 6}" y="${ys[k] - 7}" width="20" height="14" rx="2" fill="#ddd" stroke="#666"/>`,
    txt(xb + 16, ys[k] + 4, b, { ancre: "middle", gras: true, taille: 9 })));
  const cab = sp.section ? `${sp.section === 6 ? "3G6" : "3G" + f1(sp.section)} · ${f1(sp.section)} mm²` : "selon puissance";
  const yL = 90, yN = sp.volet ? 134 : 112, yT = sp.volet ? 156 : 134;
  const genres = sp.volet ? ["noir", "marron", "neutre", "terre"] : ["phase", "neutre", "terre"];
  if (sp.volet) {                                                      // phase vers l'interrupteur, deux retours vers le moteur
    s.push(fil([[140, yL], [xi, yL]], "phase"));
    s.push(fil([[xi + 150, 90], [xb + 6, ys[0]]], "noir"), fil([[xi + 150, 112], [xb + 6, ys[1]]], "marron"));
    s.push(txt(xi + 75, 76, "L → ↑ / ↓", { ancre: "middle", taille: 9 }));
    s.push(fil([[140, yN], [xb + 6, ys[2]]], "neutre"), fil([[140, yT], [xb + 6, ys[3]]], "terre"));
  } else {
    ["phase", "neutre", "terre"].forEach((g, k) => {
      const y = ys[k];
      if (sp.inter && g !== "terre") s.push(fil([[140, y], [xi, y]], g), fil([[xi + 150, y], [xb + 6, y]], g));
      else s.push(fil([[140, y], [xb + 6, y]], g));
    });
    if (sp.pilote) { const y = 160; s.push(fil([[140, y], [xb + 6, y]], "pilote"), txt(150, y - 4, "fil pilote", { taille: 8.5, couleur: FIL.pilote })); }
  }
  // de la borne à l'appareil : cordon ou câble de l'appareil
  ys.forEach((y, k) => s.push(fil([[xb + 170, y], [xa, y]], genres[k] || "phase", 1.6)));
  s.push(txt(150, H - 12, `Câble : ${cab}` + (sp.inter ? "" : ""), { taille: 9, gras: true, couleur: "#444" }));
  s.push(txt(xb + 170 + (xa - xb - 170) / 2, 80, "cordon / câble", { ancre: "middle", taille: 8, couleur: "#777" }));
  s.push("</svg>");
  return s.join("");
}

export function htmlSpeciaux(liste, echapper) {
  if (!liste.length) return "";
  const blocs = liste.map((c) => `<div class="special"><h2>${echapper(c.spec.nom)}${c.nombre > 1 ? ` ×${c.nombre}` : ""} – ${echapper(c.nombre > 1 ? c.circuit || "" : c.piece)}</h2>
    ${c.nombre > 1 ? `<p class="info">Même branchement pour chacun : ${echapper(c.piece)}. Les moteurs se repiquent l'un sur l'autre (phase, neutre, terre) ; chaque volet a son interrupteur.</p>` : ""}
    <div class="schema">${svgSpecial(c)}</div>
    ${c.spec.notes.length ? `<ul>${c.spec.notes.map((n) => `<li>${echapper(n)}</li>`).join("")}</ul>` : ""}</div>`).join("");
  return `<section class="montage"><h1>Circuits spécialisés</h1>
    <p class="info">Un circuit par appareil, du disjoncteur du tableau à l'appareil. Calibres et sections courants : la valeur qui fait foi est
    celle d'Ostal Tableau (longueur, chute de tension). Couper le disjoncteur avant de brancher.</p>${blocs}</section>`;
}
