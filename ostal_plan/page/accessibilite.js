// Ostal Plan – vérifications d'accessibilité pour un fauteuil roulant (logement).
// Repères : portes 0,80 m (0,90 m pour l'entrée), circulations 0,90 m (1,20 m conseillé), aire de rotation Ø 1,50 m
// dans le séjour, la cuisine, une chambre et la salle d'eau, passage de 0,90 m sur trois côtés du lit, espace de transfert
// 0,80 × 1,30 m à côté des WC. Indicatif : ce n'est pas une attestation de conformité.
"use strict";

import { dans, distance, projeter, centre } from "./geometrie.js";

export const REGLES = {
  porte_min: 0.80, porte_entree: 0.90, porte_conseil: 0.90,
  couloir_min: 0.90, couloir_conseil: 1.20,
  rotation: 1.50, lit_passage: 0.90, wc_transfert: [0.80, 1.30],
};
const PIECES_ROTATION = ["Séjour", "Cuisine", "Chambre", "Salle de bain", "WC"];
const dims = (p) => {
  const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
  return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
};
const m2 = (v) => v.toFixed(2).replace(".", ",");

function coins(m) {
  const a = (m.angle || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const w = m.largeur / 2, d = m.profondeur / 2;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => [m.x + x * c - y * s, m.y + x * s + y * c]);
}
function distanceAuPolygone(p, poly) {
  if (dans(p, poly)) return 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, projeter(p, poly[i], poly[(i + 1) % poly.length]).dist);
  return d;
}
function distanceAuxBords(p, poly) {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, projeter(p, poly[i], poly[(i + 1) % poly.length]).dist);
  return d;
}

// Centre d'un cercle libre de diamètre D dans la pièce, sans toucher les meubles (la douche de plain-pied ne gêne pas).
export function cercleLibre(piece, obstacles, D = REGLES.rotation, eviter = null) {
  const r = D / 2;
  const xs = piece.points.map((q) => q[0]), ys = piece.points.map((q) => q[1]);
  let meilleur = null;
  for (let x = Math.min(...xs) + r; x <= Math.max(...xs) - r + 1e-9; x += 0.05) {
    for (let y = Math.min(...ys) + r; y <= Math.max(...ys) - r + 1e-9; y += 0.05) {
      const p = [x, y];
      if (!dans(p, piece.points) || distanceAuxBords(p, piece.points) < r - 1e-6) continue;
      const marge = Math.min(distanceAuxBords(p, piece.points), ...obstacles.map((o) => distanceAuPolygone(p, o)));
      if (marge < r - 1e-6) continue;
      // de préférence loin du nom de la pièce, pour ne pas le cacher
      const score = Math.min(marge, r + 0.2) + (eviter ? Math.min(distance(p, eviter), r + 0.6) : 0);
      if (!meilleur || score > meilleur.score + 1e-9) meilleur = { centre: p, marge, score };
    }
  }
  return meilleur ? meilleur.centre : null;
}

function libre(p, piece, obstacles) {
  return dans(p, piece.points) && distanceAuxBords(p, piece.points) > 0.02 && !obstacles.some((o) => dans(p, o));
}

export function verifier(plan, idNiveau, PAR_MEUBLE) {
  const sur = (x) => (x.niveau || plan.niveaux[0].id) === idNiveau;
  const pieces = plan.pieces.filter(sur);
  const meubles = (plan.meubles || []).filter(sur);
  const res = [];
  const ajout = (etat, sujet, texte, extra = {}) => res.push({ etat, sujet, texte, ...extra });

  // portes
  for (const o of (plan.ouvertures || []).filter((x) => sur(x) && (x.genre || "porte") === "porte")) {
    const L = distance([o.x1, o.y1], [o.x2, o.y2]);
    const mini = o.entree ? REGLES.porte_entree : REGLES.porte_min;
    const c = [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2];
    const lieu = pieces.filter((p) => p.points.some((q, i) => projeter(c, q, p.points[(i + 1) % p.points.length]).dist < 0.05)).map((p) => p.nom).join(" / ");
    const nom = (o.entree ? "Porte d'entrée" : { passage: "Passage", coulissante: "Porte coulissante", sectionnelle: "Porte de garage" }[o.mode] || "Porte") + (lieu ? ` (${lieu})` : "");
    if (L < mini - 0.005) ajout("probleme", nom, `${L.toFixed(2).replace(".", ",")} m : ${mini.toFixed(2).replace(".", ",")} m au moins.`, { point: c });
    else if (L < REGLES.porte_conseil - 0.005) ajout("attention", nom, `${L.toFixed(2).replace(".", ",")} m : 0,90 m conseillé pour passer facilement en fauteuil.`, { point: c });
    else ajout("ok", nom, `${L.toFixed(2).replace(".", ",")} m.`);
  }
  // circulations
  for (const p of pieces.filter((x) => x.type === "Entrée / couloir")) {
    const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
    const largeur = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const t = `largeur ${largeur.toFixed(2).replace(".", ",")} m`;
    if (largeur < REGLES.couloir_min - 0.005) ajout("probleme", p.nom, `${t} : 0,90 m au moins.`, { piece: p.id });
    else if (largeur < REGLES.couloir_conseil - 0.005) ajout("attention", p.nom, `${t} : 1,20 m conseillé pour croiser et tourner.`, { piece: p.id });
    else ajout("ok", p.nom, `${t}.`);
  }
  // aires de rotation
  const sansRebord = (m) => m.genre === "douche" || m.genre === "douche_italienne"
    || ["siege_douche", "barre_appui", "barre_wc", "renfort_mural", "etendoir_plafond", "tapis_entree", "meuble_haut_motorise", "meuble_haut_panier", "plan_reglable", "machine_coudre", "surjeteuse", "tapis_sol"].includes(m.genre);   // replié, fixé au mur ou au plafond, ou vide dessous (plan réglable)
  const obstaclesDe = (piece) => meubles.filter((m) => !sansRebord(m) && dans([m.x, m.y], piece.points)).map(coins);
  let chambreOk = false, nbChambres = 0;
  const cercles = [];
  for (const p of pieces.filter((x) => PIECES_ROTATION.includes(x.type))) {
    const c = cercleLibre(p, obstaclesDe(p), REGLES.rotation, centre(p.points));
    if (p.type === "Chambre") { nbChambres++; if (c) chambreOk = true; }
    if (c) { cercles.push({ centre: c, ok: true }); if (p.type !== "Chambre") ajout("ok", p.nom, "aire de rotation Ø 1,50 m libre."); continue; }
    const petit = Math.min(...dims(p));
    const raison = petit < REGLES.rotation ? `largeur ${m2(petit)} m < 1,50 m` : "meubles qui gênent";
    const alerte = "Demi-tour impossible";
    const texte = `demi-tour en fauteuil impossible (${raison}).`;
    if (p.type === "Chambre") ajout("attention", p.nom, texte, { piece: p.id, alerte });
    else ajout(p.type === "WC" ? "attention" : "probleme", p.nom, texte + (p.type === "WC" ? " Un WC accessible fait environ 1,50 × 2,10 m." : ""), { piece: p.id, alerte });
  }
  if (nbChambres) {
    if (chambreOk) ajout("ok", "Chambres", "au moins une chambre a une aire de rotation Ø 1,50 m libre.");
    else ajout("probleme", "Chambres", "aucune chambre n'a d'aire de rotation Ø 1,50 m libre.");
  }
  // passage autour des lits
  for (const lit of meubles.filter((m) => m.genre && m.genre.startsWith("lit"))) {
    const piece = pieces.find((p) => dans([lit.x, lit.y], p.points));
    if (!piece) continue;
    const autres = meubles.filter((m) => m !== lit && !sansRebord(m)).map(coins);
    const a = (lit.angle || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const loc = (x, y) => [lit.x + x * ca - y * sa, lit.y + x * sa + y * ca];
    const w = lit.largeur / 2, d = lit.profondeur / 2, P = REGLES.lit_passage;
    const cotes = {
      "côté gauche": [[-w - P / 2, -d * 0.6], [-w - P / 2, 0], [-w - P / 2, d * 0.6], [-w - P + 0.03, 0]],
      "côté droit": [[w + P / 2, -d * 0.6], [w + P / 2, 0], [w + P / 2, d * 0.6], [w + P - 0.03, 0]],
      "pied du lit": [[-w * 0.6, d + P / 2], [0, d + P / 2], [w * 0.6, d + P / 2], [0, d + P - 0.03]],
    };
    const bloques = Object.entries(cotes).filter(([, pts]) => !pts.every(([x, y]) => libre(loc(x, y), piece, autres))).map(([n]) => n);
    if (bloques.length) ajout("attention", `Lit (${piece.nom})`, `moins de 0,90 m de passage : ${bloques.join(", ")}.`, { point: [lit.x, lit.y] });
    else ajout("ok", `Lit (${piece.nom})`, "0,90 m de passage sur trois côtés.");
  }
  // WC : espace de transfert
  for (const p of pieces.filter((x) => x.type === "WC")) {
    const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
    const l = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const [a, b] = REGLES.wc_transfert;
    const assez = (Math.min(l, h) >= 0.40 + a && Math.max(l, h) >= b) || (Math.min(l, h) >= b && Math.max(l, h) >= 0.40 + a);
    if (assez) ajout("ok", p.nom, "place pour l'espace de transfert 0,80 × 1,30 m à côté de la cuvette.");
    else ajout("probleme", p.nom, `${l.toFixed(2).replace(".", ",")} × ${h.toFixed(2).replace(".", ",")} m : trop petit pour un espace de transfert de 0,80 × 1,30 m à côté de la cuvette.`, { piece: p.id });
  }
  // logement sur plusieurs niveaux : pièces indispensables au niveau d'accès
  if ((plan.niveaux || []).length > 1) {
    const acces = plan.niveaux.slice().sort((x, y) => Math.abs(x.altitude) - Math.abs(y.altitude))[0];
    if (acces.id === idNiveau) {
      const types = new Set(pieces.map((p) => p.type));
      const manquent = ["Cuisine", "Séjour", "Chambre", "Salle de bain", "WC"].filter((t) => !types.has(t));
      if (manquent.length) ajout("attention", "Niveau d'accès", `pour vivre de plain-pied en fauteuil, il manque à ce niveau : ${manquent.join(", ")}.`);
      else ajout("ok", "Niveau d'accès", "cuisine, séjour, chambre, salle d'eau et WC sont de plain-pied.");
    }
  }
  // pièces sans porte : une baie vitrée (porte-fenêtre, coulissante ou pliante) est aussi un accès (véranda)
  const portes = (plan.ouvertures || []).filter((x) => sur(x) && ["porte", "baie"].includes(x.genre || "porte"));
  for (const p of pieces) {
    const a = portes.some((o) => {
      const c = [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2];
      return p.points.some((q, i) => projeter(c, q, p.points[(i + 1) % p.points.length]).dist < 0.08);
    });
    if (!a) ajout("probleme", p.nom, "aucune porte : impossible d'y entrer.", { piece: p.id, alerte: "Aucune porte" });
  }
  return { resultats: res, cercles };
}
