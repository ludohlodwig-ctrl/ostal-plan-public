// Dessin des symboles électriques et réseau (en mètres, centrés sur 0,0).
"use strict";

const NS = "http://www.w3.org/2000/svg";
export const COULEURS = { elec: "#2f62a3", appareil: "#9a4d1c", reseau: "#2a8a6e", repere: "#333333", plomberie: "#1f7fbf", aspiration: "#7a4fa3", solaire: "#c98a00" };
export const ABREGES = {
  plaque: "PL", plaque_tri: "PL 3~", four: "FO", lave_linge: "LL", lave_vaisselle: "LV", seche_linge: "SL", chauffe_eau: "CE",
  congelateur: "CG", radiateur: "RAD", vmc: "VMC", volet: "VR", prise_ext: "PE", prise_ve: "VE", borne_ve: "BVE",
  pac: "PAC", rj45: "RJ", tv: "TV", poe: "PoE", tableau: "TABLEAU", tableau_div: "TD", coffret_com: "COM", compteur: "LINKY", araignee: "ARA", thermostat: "T°", module_pac: "PAC-H", collecteur: "COLL", gainable: "CLIM", bouche_clim: "BC", bouche_vmc: "VMC", visiophone: "VISIO", platine: "RUE", ascenseur: "ASC",
  centrale_aspi: "ASPI", rejet_aspi: "REJET", onduleur_pv: "OND", portail: "PORTAIL", serveur: "SERVEUR", routeur_pv: "ROUTEUR", tracker_pv: "TRACKER", nourrice: "NOURRICE", sortie_eu: "SORTIE EU",
  centrale_pluie: "PLUIE", cuve_pluie: "CUVE PLUIE", point_pluie: "EAU PLUIE", filtre_eau: "FILTRE", adoucisseur: "ADOUC.", eau_brute: "BOIRE",
  extincteur: "EXT. CO₂", grille_aeration: "GRILLE", detecteur_fuite: "FUITE", coffret_pv: "PROT. PV", detecteur_presence: "PRÉSENCE", balisage: "BALISE", tirette_appel: "APPEL", pont_elevateur: "PONT", compresseur: "COMPR.", prise32: "32 A",
};

function el(nom, attrs, parent) {
  const e = document.createElementNS(NS, nom);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
function texte(parent, x, y, contenu, taille, couleur, classe) {
  const t = el("text", { x, y, "font-size": taille, fill: couleur, "text-anchor": "middle", "font-weight": "700",
                         "font-family": "Segoe UI, Arial, sans-serif", class: classe || "" }, parent);
  t.textContent = contenu;
  return t;
}

export function couleur(genre, famille) {
  if (famille === "reseau") return COULEURS.reseau;
  if (famille === "repere") return COULEURS.repere;
  if (famille === "plomberie") return COULEURS.plomberie;
  if (famille === "aspiration") return COULEURS.aspiration;
  if (famille === "solaire") return COULEURS.solaire;
  return ["prise", "prise20", "prise_plan", "lumiere", "applique"].includes(genre) ? COULEURS.elec : COULEURS.appareil;
}

// Ajoute le dessin d'un symbole dans g (coordonnées locales, ~0,34 m de large).
export function dessiner(g, genre, famille) {
  const c = couleur(genre, famille);
  const w = 0.016;
  el("rect", { class: "halo", x: -0.24, y: -0.24, width: 0.48, height: 0.48, rx: 0.06, fill: "transparent" }, g);
  if (["prise", "prise20", "prise_plan"].includes(genre)) {
    el("circle", { cx: 0, cy: 0, r: 0.12, fill: "#fff", stroke: c, "stroke-width": w * 1.6 }, g);
    el("circle", { cx: -0.045, cy: 0, r: 0.022, fill: c }, g);
    el("circle", { cx: 0.045, cy: 0, r: 0.022, fill: c }, g);
    el("line", { x1: 0, y1: -0.12, x2: 0, y2: -0.075, stroke: c, "stroke-width": w * 1.6 }, g);
    if (genre !== "prise") texte(g, 0, 0.22, genre === "prise20" ? "20A" : "PT", 0.1, c);
  } else if (genre === "lumiere" || genre === "applique") {
    el("circle", { cx: 0, cy: 0, r: 0.12, fill: "#fffbe6", stroke: c, "stroke-width": w * 1.6 }, g);
    const d = 0.085;
    el("line", { x1: -d, y1: -d, x2: d, y2: d, stroke: c, "stroke-width": w * 1.6 }, g);
    el("line", { x1: -d, y1: d, x2: d, y2: -d, stroke: c, "stroke-width": w * 1.6 }, g);
    if (genre === "applique") el("line", { x1: -0.15, y1: 0.16, x2: 0.15, y2: 0.16, stroke: c, "stroke-width": w * 2 }, g);
  } else if (genre === "interrupteur") {
    el("circle", { cx: 0, cy: 0, r: 0.07, fill: "#fff", stroke: c, "stroke-width": w * 1.4 }, g);
    el("line", { x1: 0.05, y1: -0.05, x2: 0.17, y2: -0.17, stroke: c, "stroke-width": w * 1.4 }, g);
  } else if (genre === "tableau" || genre === "coffret_com") {
    el("rect", { x: -0.24, y: -0.11, width: 0.48, height: 0.22, rx: 0.02, fill: genre === "tableau" ? "#333" : "#2a8a6e" }, g);
    texte(g, 0, 0.035, genre === "tableau" ? "TABLEAU" : "COM", 0.085, "#fff");
  } else if (genre === "daaf") {
    el("circle", { cx: 0, cy: 0, r: 0.13, fill: "#fff", stroke: "#c0392b", "stroke-width": w * 1.6 }, g);
    el("circle", { cx: 0, cy: 0, r: 0.05, fill: "#c0392b" }, g);
    texte(g, 0, 0.27, "DAAF", 0.09, "#c0392b");
  } else if (genre === "eau") {
    el("circle", { cx: -0.06, cy: 0, r: 0.07, fill: "#e8f3fb", stroke: "#1f7fbf", "stroke-width": w * 1.4 }, g);
    el("circle", { cx: 0.08, cy: 0, r: 0.07, fill: "#fdecea", stroke: "#c0392b", "stroke-width": w * 1.4 }, g);
    texte(g, 0, 0.22, "EF/EC", 0.08, c);
  } else if (genre === "point_pluie") {                    // goutte : eau de pluie, non potable
    el("path", { d: "M 0 -0.14 C 0.05 -0.06 0.1 -0.01 0.1 0.04 A 0.1 0.1 0 0 1 -0.1 0.04 C -0.1 -0.01 -0.05 -0.06 0 -0.14 Z",
                 fill: "#e3f1e6", stroke: "#2e7d4f", "stroke-width": w * 1.4 }, g);
    texte(g, 0, 0.25, "PLUIE", 0.08, "#2e7d4f");
  } else if (genre === "eau_brute") {                      // goutte bleue : eau non adoucie, à boire
    el("path", { d: "M 0 -0.14 C 0.05 -0.06 0.1 -0.01 0.1 0.04 A 0.1 0.1 0 0 1 -0.1 0.04 C -0.1 -0.01 -0.05 -0.06 0 -0.14 Z",
                 fill: "#e8f3fb", stroke: c, "stroke-width": w * 1.4 }, g);
    texte(g, 0, 0.25, "BOIRE", 0.08, c);
  } else if (genre === "adoucisseur") {                    // colonne de résine + bac à sel
    el("rect", { x: -0.2, y: -0.14, width: 0.4, height: 0.28, rx: 0.04, fill: "#f2f7fc", stroke: c, "stroke-width": w * 1.6 }, g);
    el("circle", { cx: -0.09, cy: 0, r: 0.07, fill: "#fff", stroke: c, "stroke-width": w * 1.2 }, g);
    el("rect", { x: 0.0, y: -0.08, width: 0.15, height: 0.16, fill: "#fff", stroke: c, "stroke-width": w * 1.2 }, g);
    texte(g, 0, 0.27, "ADOUC.", 0.08, c);
  } else if (genre === "cuve_pluie") {
    el("rect", { x: -0.24, y: -0.14, width: 0.48, height: 0.28, rx: 0.12, fill: "#e3f1e6", stroke: "#2e7d4f", "stroke-width": w * 1.6 }, g);
    texte(g, 0, 0.03, "CUVE", 0.09, "#2e7d4f");
  } else if (genre === "evacuation" || genre === "siphon_sol") {
    el("circle", { cx: 0, cy: 0, r: 0.11, fill: "#fff", stroke: c, "stroke-width": w * 1.6 }, g);
    el("line", { x1: -0.07, y1: 0, x2: 0.07, y2: 0, stroke: c, "stroke-width": w * 1.4 }, g);
    if (genre === "siphon_sol") el("line", { x1: 0, y1: -0.07, x2: 0, y2: 0.07, stroke: c, "stroke-width": w * 1.4 }, g);
    texte(g, 0, 0.25, genre === "siphon_sol" ? "SIPHON" : "EU", 0.08, c);
  } else if (genre === "prise_aspi") {
    el("rect", { x: -0.12, y: -0.12, width: 0.24, height: 0.24, rx: 0.05, fill: "#f5f0fa", stroke: c, "stroke-width": w * 1.6 }, g);
    el("circle", { cx: 0, cy: 0, r: 0.065, fill: "#fff", stroke: c, "stroke-width": w * 1.4 }, g);
    texte(g, 0, 0.25, "ASP", 0.08, c);
  } else if (genre === "plinthe_aspi") {
    el("rect", { x: -0.2, y: -0.05, width: 0.4, height: 0.1, rx: 0.02, fill: "#f5f0fa", stroke: c, "stroke-width": w * 1.4 }, g);
    for (let i = -2; i <= 2; i++) el("line", { x1: i * 0.06, y1: -0.03, x2: i * 0.06, y2: 0.03, stroke: c, "stroke-width": w }, g);
    texte(g, 0, 0.2, "PLINTHE", 0.075, c);
  } else if (genre === "champ_pv") {
    el("rect", { x: -0.2, y: -0.15, width: 0.4, height: 0.3, fill: "#1d3557", stroke: c, "stroke-width": w * 1.4 }, g);
    for (const x of [-0.067, 0.067]) el("line", { x1: x, y1: -0.15, x2: x, y2: 0.15, stroke: "#8fb3d9", "stroke-width": w * 0.8 }, g);
    el("line", { x1: -0.2, y1: 0, x2: 0.2, y2: 0, stroke: "#8fb3d9", "stroke-width": w * 0.8 }, g);
  } else if (genre === "nord") {
    el("path", { d: "M 0 -0.2 L 0.09 0.12 L 0 0.05 L -0.09 0.12 Z", fill: c }, g);
    texte(g, 0, 0.26, "N", 0.12, c);
  } else if (genre === "escalier") {
    el("rect", { x: -0.12, y: -0.22, width: 0.24, height: 0.44, fill: "#f3efe8", stroke: c, "stroke-width": w * 1.4 }, g);
    for (let i = 1; i < 5; i++) el("line", { x1: -0.12, y1: -0.22 + i * 0.088, x2: 0.12, y2: -0.22 + i * 0.088, stroke: c, "stroke-width": w }, g);
  } else if (genre === "trappe") {
    el("rect", { x: -0.14, y: -0.2, width: 0.28, height: 0.4, fill: "#ece6dc", stroke: c, "stroke-width": w * 1.4 }, g);
    el("line", { x1: -0.14, y1: -0.2, x2: 0.14, y2: 0.2, stroke: c, "stroke-width": w }, g);
    el("line", { x1: -0.14, y1: 0.2, x2: 0.14, y2: -0.2, stroke: c, "stroke-width": w }, g);
  } else {
    const lib = ABREGES[genre] || "?";
    const large = Math.max(0.28, 0.07 * lib.length + 0.1);
    el("rect", { x: -large / 2, y: -0.12, width: large, height: 0.24, rx: 0.04,
                 fill: famille === "reseau" ? "#eef8f4" : "#fff", stroke: c, "stroke-width": w * 1.6 }, g);
    texte(g, 0, 0.04, lib, 0.11, c);
  }
  return g;
}

// Champ de panneaux solaires : panneaux de 1,13 × 1,72 m posés en portrait (rangées dans la largeur, le long de la pente).
export const PANNEAU_PV = { largeur: 1.13, hauteur: 1.72, wc: 400 };
export function panneauxPV(s) {
  const rangees = Math.max(0, Math.floor((s.largeur || 5.16) / PANNEAU_PV.hauteur + 1e-6));
  const colonnes = Math.max(0, Math.floor((s.longueur || 5.65) / PANNEAU_PV.largeur + 1e-6));
  const nombre = rangees * colonnes;
  return { rangees, colonnes, nombre, kwc: nombre * (s.wc || PANNEAU_PV.wc) / 1000 };
}

// Petite icône (viewBox en mètres) pour la palette.
export function icone(genre, famille) {
  const svg = el("svg", { viewBox: "-0.3 -0.3 0.6 0.6", "aria-hidden": "true" });
  dessiner(el("g", {}, svg), genre, famille);
  return svg;
}
