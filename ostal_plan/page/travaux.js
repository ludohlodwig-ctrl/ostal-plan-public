// Ostal Plan – contrôles et calculs pour les travaux : volumes de la salle de bain (NF C 15-100), hauteurs de pose pour un
// fauteuil roulant, métrés de finition, puissance de chauffage conseillée par pièce et course du soleil.
// Repères indicatifs : ils ne remplacent ni le texte de la norme, ni une étude thermique, ni le contrôle du Consuel.
"use strict";

import { aire, dans, distance, projeter } from "./geometrie.js";

const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d).replace(".", ",");

// ---------------------------------------------------------------- volumes de la salle de bain (NF C 15-100, partie 7-701)
// Baignoire ou douche avec receveur : volume 1 au-dessus du bac (jusqu'à 2,25 m), volume 2 sur 0,60 m autour.
// Douche sans receveur (à l'italienne) : volume 1 dans un rayon de 1,20 m autour de l'arrivée d'eau (centre de la pomme
// fixe), volume 2 sur 0,60 m de plus. Les prises et interrupteurs sont interdits dans les volumes 1 et 2.
export const VOLUMES = { volume2: 0.60, rayon_sans_receveur: 1.20, hauteur_volume1: 2.25 };
const BACS = ["baignoire", "douche", "douche_italienne"];

export function coinsMeuble(m) {
  const a = (m.angle || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const w = m.largeur / 2, d = m.profondeur / 2;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => [m.x + x * c - y * s, m.y + x * s + y * c]);
}
function distancePolygone(p, poly) {
  if (dans(p, poly)) return 0;
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, projeter(p, poly[i], poly[(i + 1) % poly.length]).dist);
  return d;
}

// Les zones d'eau du niveau : une par baignoire ou douche.
export function zonesEau(plan, idNiveau) {
  const sur = (x) => (x.niveau || plan.niveaux[0].id) === idNiveau;
  return (plan.meubles || []).filter((m) => sur(m) && BACS.includes(m.genre)).map((m) => {
    const sansReceveur = m.genre === "douche_italienne";
    const eau = [m.x, m.y];                                              // arrivée d'eau : le centre de la douche
    const piece = plan.pieces.find((p) => sur(p) && dans([m.x, m.y], p.points)) || null;
    // distance d'un point au volume 1 (0 = dedans)
    const auVolume1 = sansReceveur ? (p) => Math.max(0, distance(p, eau) - VOLUMES.rayon_sans_receveur) : (p) => distancePolygone(p, coinsMeuble(m));
    return { meuble: m, piece, sansReceveur, eau, auVolume1,
             nom: { baignoire: "Baignoire", douche: "Douche", douche_italienne: "Douche à l'italienne" }[m.genre] };
  });
}

// Volume où se trouve le point : 1, 2 ou 0 (hors volume). Un mur plein arrête les volumes : un point d'une autre pièce est hors volume.
export function volumeDu(point, zone, pieceDuPoint) {
  if (zone.piece && pieceDuPoint && pieceDuPoint !== zone.piece) return 0;
  const d = zone.auVolume1(point);
  if (d <= 1e-6) return 1;
  if (d <= VOLUMES.volume2 + 1e-6) return 2;
  return 0;
}

// Ce que la norme permet dans chaque volume, par genre de symbole : [règle en volume 1, règle en volume 2]
// « interdit » : problème ; un texte : précaution à respecter ; null : rien à signaler.
const INTERDIT = "interdit";
export const REGLES_VOLUMES = {
  prise: [INTERDIT, INTERDIT], prise20: [INTERDIT, INTERDIT], prise_plan: [INTERDIT, INTERDIT], prise_ext: [INTERDIT, INTERDIT],
  prise_ve: [INTERDIT, INTERDIT], interrupteur: [INTERDIT, INTERDIT], thermostat: [INTERDIT, INTERDIT], visiophone: [INTERDIT, INTERDIT],
  lave_linge: [INTERDIT, INTERDIT], seche_linge: [INTERDIT, INTERDIT], lave_vaisselle: [INTERDIT, INTERDIT], congelateur: [INTERDIT, INTERDIT],
  four: [INTERDIT, INTERDIT], plaque: [INTERDIT, INTERDIT], plaque_tri: [INTERDIT, INTERDIT], tableau: [INTERDIT, INTERDIT], tableau_div: [INTERDIT, INTERDIT],
  coffret_com: [INTERDIT, INTERDIT], araignee: [INTERDIT, INTERDIT], serveur: [INTERDIT, INTERDIT],
  radiateur: [INTERDIT, "seulement un appareil de classe II (sèche-serviettes), protégé IPX4 au moins"],
  lumiere: ["seulement un luminaire en très basse tension 12 V (TBTS), IPX4", "luminaire de classe II, IPX4 au moins"],
  applique: ["seulement un luminaire en très basse tension 12 V (TBTS), IPX4", "luminaire de classe II, IPX4 au moins"],
  vmc: ["bouche en très basse tension (TBTS) ou de classe II, IPX4", "bouche de classe II, IPX4 au moins"],
  chauffe_eau: ["seulement un chauffe-eau horizontal placé le plus haut possible, ou instantané, IPX4", "chauffe-eau protégé IPX4 au moins"],
};

export function verifierVolumes(plan, idNiveau, PAR_GENRE, pieceDe) {
  const sur = (x) => (x.niveau || plan.niveaux[0].id) === idNiveau;
  const zones = zonesEau(plan, idNiveau);
  const resultats = [];
  if (!zones.length) return { zones, resultats };
  for (const s of (plan.symboles || []).filter(sur)) {
    const regles = REGLES_VOLUMES[s.genre];
    if (!regles) continue;
    const piece = pieceDe ? pieceDe([s.x, s.y]) : null;
    let pire = 0, zone = null;
    for (const z of zones) {
      const v = volumeDu([s.x, s.y], z, piece);
      if (v && (!pire || v < pire)) { pire = v; zone = z; }
    }
    if (!pire) continue;
    const regle = regles[pire - 1];
    if (!regle) continue;
    const nom = (PAR_GENRE[s.genre] || {}).nom || s.genre;
    const lieu = `${nom} en volume ${pire} (${zone.nom.toLowerCase()}${zone.piece ? ", " + zone.piece.nom : ""})`;
    if (regle === INTERDIT) resultats.push({ etat: "probleme", sujet: lieu, texte: "interdit par la NF C 15-100 : à déplacer hors volume.", point: [s.x, s.y], id: s.id });
    else resultats.push({ etat: "attention", sujet: lieu, texte: regle + ".", point: [s.x, s.y], id: s.id });
  }
  return { zones, resultats };
}

// ---------------------------------------------------------------- hauteurs de pose pour un fauteuil roulant
// Arrêté du 24 décembre 2015 (logements neufs) : commandes entre 0,90 m et 1,30 m ; disjoncteurs dès 0,75 m ;
// dans chaque pièce de l'unité de vie, une prise à côté de l'interrupteur de l'entrée, entre 0,90 m et 1,30 m.
export const HAUTEURS = { min: 0.90, max: 1.30, tableau_min: 0.75, pres_interrupteur: 0.60 };
const COMMANDES = ["interrupteur", "thermostat", "visiophone", "platine"];
const TABLEAUX = ["tableau", "tableau_div"];
const PRISES = ["prise", "prise20", "prise_plan"];
const UNITE_DE_VIE = ["Séjour", "Cuisine", "Chambre", "Salle de bain", "WC"];

export function hauteurDe(s, PAR_GENRE) {
  if (typeof s.hauteur === "number") return s.hauteur;
  const cat = PAR_GENRE[s.genre];
  return cat && typeof cat.hauteur === "number" ? cat.hauteur : null;
}

export function verifierHauteurs(plan, idNiveau, PAR_GENRE) {
  const sur = (x) => (x.niveau || plan.niveaux[0].id) === idNiveau;
  const symboles = (plan.symboles || []).filter(sur);
  const res = [];
  const nom = (s) => (PAR_GENRE[s.genre] || {}).nom || s.genre;
  const pieceDe = (s) => plan.pieces.find((p) => sur(p) && dans([s.x, s.y], p.points));
  for (const s of symboles.filter((x) => COMMANDES.includes(x.genre) || TABLEAUX.includes(x.genre))) {
    const h = hauteurDe(s, PAR_GENRE);
    if (h == null) continue;
    const mini = TABLEAUX.includes(s.genre) ? HAUTEURS.tableau_min : HAUTEURS.min;
    const lieu = `${nom(s)}${pieceDe(s) ? ` (${pieceDe(s).nom})` : ""}`;
    if (h < mini - 1e-6 || h > HAUTEURS.max + 1e-6)
      res.push({ etat: "attention", sujet: lieu, texte: `posé à ${fmt(h)} m : entre ${fmt(mini)} et 1,30 m pour l'atteindre assis.`, point: [s.x, s.y] });
  }
  for (const p of plan.pieces.filter((x) => sur(x) && UNITE_DE_VIE.includes(x.type))) {
    const dansPiece = symboles.filter((s) => dans([s.x, s.y], p.points));
    const inters = dansPiece.filter((s) => s.genre === "interrupteur");
    const prises = dansPiece.filter((s) => PRISES.includes(s.genre));
    if (!inters.length || !prises.length) continue;
    const bonne = prises.some((pr) => {
      const h = hauteurDe(pr, PAR_GENRE);
      return h != null && h >= HAUTEURS.min - 1e-6 && h <= HAUTEURS.max + 1e-6
        && inters.some((i) => distance([i.x, i.y], [pr.x, pr.y]) <= HAUTEURS.pres_interrupteur);
    });
    if (bonne) res.push({ etat: "ok", sujet: p.nom, texte: "une prise entre 0,90 et 1,30 m à côté de l'interrupteur." });
    else res.push({ etat: "attention", sujet: p.nom, texte: "prévoir une prise entre 0,90 et 1,30 m à côté de l'interrupteur de l'entrée (règle d'accessibilité).",
                    piece: p.id });
  }
  return res;
}

// ---------------------------------------------------------------- métrés de finition
export const OUVERTURES = { porte: 2.04, fenetre: 1.25, baie: 2.10 };   // hauteur de chaque ouverture (m), comme en 3D

function perimetre(pts) {
  let L = 0;
  for (let i = 0; i < pts.length; i++) L += distance(pts[i], pts[(i + 1) % pts.length]);
  return L;
}
// ouvertures posées sur le contour de la pièce
function ouverturesDe(plan, p) {
  return (plan.ouvertures || []).filter((o) => (o.niveau || plan.niveaux[0].id) === (p.niveau || plan.niveaux[0].id)).filter((o) => {
    const c = [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2];
    return p.points.some((q, i) => projeter(c, q, p.points[(i + 1) % p.points.length]).dist < 0.12);
  });
}

export function metres(plan, chute = 0.10) {
  const niveaux = plan.niveaux.slice().sort((a, b) => a.altitude - b.altitude).map((n) => {
    const pieces = plan.pieces.filter((p) => (p.niveau || plan.niveaux[0].id) === n.id && p.type !== "Extérieur").map((p) => {
      const sol = aire(p.points), per = perimetre(p.points);
      let trous = 0, largeurPortes = 0;
      for (const o of ouverturesDe(plan, p)) {
        const L = distance([o.x1, o.y1], [o.x2, o.y2]);
        const genre = o.genre || "porte";
        trous += L * (OUVERTURES[genre] || 2.04);
        if (genre !== "fenetre") largeurPortes += L;
      }
      const murs = Math.max(0, per * n.hauteur - trous);
      return { nom: p.nom, type: p.type, sol, plafond: sol, murs, plinthes: Math.max(0, per - largeurPortes), perimetre: per };
    });
    const total = (k) => pieces.reduce((t, x) => t + x[k], 0);
    return { nom: n.nom, hauteur: n.hauteur, pieces, total: { sol: total("sol"), plafond: total("plafond"), murs: total("murs"), plinthes: total("plinthes") } };
  });
  const total = (k) => niveaux.reduce((t, n) => t + n.total[k], 0);
  return { niveaux, chute, total: { sol: total("sol"), plafond: total("plafond"), murs: total("murs"), plinthes: total("plinthes") } };
}

export function csvMetres(m) {
  const lignes = [["Niveau", "Pièce", "Sol (m²)", "Plafond (m²)", "Murs à peindre (m²)", "Plinthes (m)"].join(";")];
  for (const n of m.niveaux) for (const p of n.pieces)
    lignes.push([n.nom, p.nom, fmt(p.sol), fmt(p.plafond), fmt(p.murs), fmt(p.plinthes)].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"));
  lignes.push(["Total", "", fmt(m.total.sol), fmt(m.total.plafond), fmt(m.total.murs), fmt(m.total.plinthes)].join(";"));
  return "﻿" + lignes.join("\r\n");
}

export function htmlMetres(m, echapper) {
  const pages = m.niveaux.filter((n) => n.pieces.length).map((n) => `<section><h1>Métrés – ${echapper(n.nom)}</h1>
    <p class="info">Hauteur sous plafond ${fmt(n.hauteur)} m · portes ${fmt(OUVERTURES.porte)} m, fenêtres ${fmt(OUVERTURES.fenetre)} m et baies ${fmt(OUVERTURES.baie)} m de haut déduites des murs.</p>
    <table><thead><tr><th>Pièce</th><th>Sol (m²)</th><th>Plafond (m²)</th><th>Murs à peindre (m²)</th><th>Plinthes (m)</th></tr></thead><tbody>
    ${n.pieces.map((p) => `<tr><td>${echapper(p.nom)}</td><td class="nb">${fmt(p.sol)}</td><td class="nb">${fmt(p.plafond)}</td><td class="nb">${fmt(p.murs)}</td><td class="nb">${fmt(p.plinthes)}</td></tr>`).join("")}
    <tr><th>Total du niveau</th><th class="nb">${fmt(n.total.sol)}</th><th class="nb">${fmt(n.total.plafond)}</th><th class="nb">${fmt(n.total.murs)}</th><th class="nb">${fmt(n.total.plinthes)}</th></tr>
    </tbody></table></section>`);
  const k = 1 + m.chute;
  pages.push(`<section><h1>Métrés – à acheter</h1>
    <table><thead><tr><th>Poste</th><th>Métré</th><th>Avec ${Math.round(m.chute * 100)} % de chute</th></tr></thead><tbody>
    <tr><td>Revêtement de sol</td><td class="nb">${fmt(m.total.sol)} m²</td><td class="nb">${fmt(m.total.sol * k)} m²</td></tr>
    <tr><td>Peinture des plafonds</td><td class="nb">${fmt(m.total.plafond)} m²</td><td class="nb">—</td></tr>
    <tr><td>Peinture des murs (par couche)</td><td class="nb">${fmt(m.total.murs)} m²</td><td class="nb">—</td></tr>
    <tr><td>Plinthes</td><td class="nb">${fmt(m.total.plinthes)} m</td><td class="nb">${fmt(m.total.plinthes * k)} m</td></tr>
    </tbody></table>
    <p class="info">Peinture : compte deux couches, soit deux fois la surface, et le rendement indiqué sur le pot (souvent 10 à 12 m² par litre). Métrés calculés sur le plan : à vérifier sur place avant de commander.</p></section>`);
  return pages.join("");
}

// ---------------------------------------------------------------- puissance de chauffage conseillée
// Règle rapide du volume : puissance (W) = volume de la pièce (m³) × coefficient (W/m³) selon l'isolation et le climat.
export const COEFFICIENTS = {
  // isolation → [climat doux, tempéré, froid] en W/m³
  rt2012: [15, 20, 25], bonne: [30, 35, 40], moyenne: [35, 40, 50], mauvaise: [40, 50, 60],
};
export const ISOLATIONS = [["rt2012", "Récente (RT 2012 / RE 2020)"], ["bonne", "Bonne"], ["moyenne", "Moyenne"], ["mauvaise", "Mauvaise"]];
export const CLIMATS = [["doux", "Doux (littoral, sud-ouest)"], ["tempere", "Tempéré"], ["froid", "Froid (nord, est, montagne)"]];
const NON_CHAUFFEES = ["Extérieur", "Gaine / sans exigence", "Garage / atelier"];

export function chauffage(plan, isolation = "bonne", climat = "froid") {
  const coef = (COEFFICIENTS[isolation] || COEFFICIENTS.bonne)[{ doux: 0, tempere: 1, froid: 2 }[climat] ?? 2];
  const pieces = [];
  for (const n of plan.niveaux) {
    if (/combles/i.test(n.nom)) continue;
    for (const p of plan.pieces.filter((x) => (x.niveau || plan.niveaux[0].id) === n.id)) {
      const syms = (plan.symboles || []).filter((s) => (s.niveau || plan.niveaux[0].id) === n.id && dans([s.x, s.y], p.points));
      const radiateurs = syms.filter((s) => s.genre === "radiateur").reduce((t, s) => t + (+s.puissance || 1500), 0);
      const pac = !!p.plancher_chauffant || syms.some((s) => s.genre === "bouche_clim" || s.genre === "module_pac");
      const volume = aire(p.points) * n.hauteur;
      const besoin = volume * coef;
      const nonChauffee = NON_CHAUFFEES.includes(p.type) && !radiateurs && !pac;
      let etat = "ok", texte;
      if (nonChauffee) { etat = "info"; texte = "pièce non chauffée"; }
      else if (pac) texte = radiateurs ? `PAC + ${radiateurs} W de radiateurs` : "chauffée par la pompe à chaleur";
      else if (!radiateurs) { etat = "attention"; texte = "aucun chauffage posé"; }
      else if (radiateurs < besoin * 0.9) { etat = "attention"; texte = `${radiateurs} W posés : il manque environ ${Math.round((besoin - radiateurs) / 100) * 100} W`; }
      else texte = `${radiateurs} W posés`;
      pieces.push({ niveau: n.nom, nom: p.nom, volume, besoin: nonChauffee ? 0 : besoin, radiateurs, pac, etat, texte });
    }
  }
  const total = pieces.reduce((t, p) => t + p.besoin, 0);
  const totalPac = pieces.filter((p) => p.pac).reduce((t, p) => t + p.besoin, 0);
  return { coef, isolation, climat, pieces, total, totalPac };
}

export function htmlChauffage(c, echapper) {
  const iso = (ISOLATIONS.find(([k]) => k === c.isolation) || ["", c.isolation])[1];
  const cli = (CLIMATS.find(([k]) => k === c.climat) || ["", c.climat])[1];
  return `<section><h1>Chauffage – puissance conseillée par pièce</h1>
    <p class="info">${c.methode === "parois"
      ? `Calcul par les parois (Réglages → Isolation des parois) · intérieur ${c.tInt} °C, extérieur ${c.tExt} °C · climat : ${echapper(cli)}.`
      : `Isolation : ${echapper(iso)} · climat : ${echapper(cli)} · ${c.coef} W par m³ (règle rapide du volume).`}</p>
    <table><thead><tr><th>Niveau</th><th>Pièce</th><th>Volume (m³)</th><th>Conseillé (W)</th><th>Sur le plan</th></tr></thead><tbody>
    ${c.pieces.map((p) => `<tr><td>${echapper(p.niveau)}</td><td>${echapper(p.nom)}</td><td class="nb">${fmt(p.volume, 1)}</td><td class="nb">${p.besoin ? Math.round(p.besoin / 50) * 50 : "—"}</td><td>${p.etat === "attention" ? "⚠️ " : ""}${echapper(p.texte)}</td></tr>`).join("")}
    <tr><th colspan="3">Total de la maison</th><th class="nb">${Math.round(c.total / 100) * 100}</th><th></th></tr>
    ${c.totalPac ? `<tr><th colspan="3">Pièces chauffées par la PAC</th><th class="nb">${Math.round(c.totalPac / 100) * 100}</th><th>puissance de chauffage de la PAC à prévoir, environ</th></tr>` : ""}
    </tbody></table>
    <p class="info">${c.methode === "parois" ? "Pertes de chaleur calculées avec l'isolant de chaque paroi, les fenêtres et la ventilation (détail : Exporter → Isolation). Calcul simplifié : il" : "Estimation rapide pour vérifier qu'aucune pièce n'est oubliée ou sous-équipée. Elle"} ne remplace pas l'étude thermique d'un chauffagiste, qui tient compte des murs, des fenêtres et de la température de base de ta commune.</p></section>`;
}

// ---------------------------------------------------------------- course du soleil
// Position du soleil pour une latitude, un jour de l'année et une heure solaire (12 h = soleil au plus haut).
// Azimut compté depuis le nord, vers l'est (90° = est, 180° = sud).
export function soleil(latitude, jour, heureSolaire) {
  const rad = Math.PI / 180;
  const decl = 23.44 * Math.sin(2 * Math.PI * (284 + jour) / 365) * rad;
  const phi = latitude * rad, H = (heureSolaire - 12) * 15 * rad;
  const sinH = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const hauteur = Math.asin(Math.max(-1, Math.min(1, sinH)));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi));   // depuis le sud, vers l'ouest
  const azimut = ((az / rad) + 180 + 360) % 360;
  return { hauteur: hauteur / rad, azimut };
}

// Direction vers le soleil dans le repère du plan (x vers la droite, y vers le bas), selon la flèche du nord (0° = nord en haut).
export function directionSoleil(pos, angleNord = 0) {
  const r = Math.PI / 180, t = angleNord * r, a = pos.azimut * r, h = pos.hauteur * r;
  const N = [Math.sin(t), -Math.cos(t)], E = [Math.cos(t), Math.sin(t)];
  const horiz = Math.cos(h);
  return { x: horiz * (Math.cos(a) * N[0] + Math.sin(a) * E[0]), y: horiz * (Math.cos(a) * N[1] + Math.sin(a) * E[1]), z: Math.sin(h) };
}
