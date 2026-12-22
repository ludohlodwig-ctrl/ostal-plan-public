// Ostal Plan – isolation des parois : isolant de chaque paroi (murs, toit, sol, menuiseries), résistance thermique R,
// coefficient U, repères du neuf et des aides à la rénovation, quantités et coût indicatif, pertes de chaleur pièce par
// pièce et puissance de chauffage conseillée.
// Méthode simplifiée (U × surface × écart de température, ventilation, ponts thermiques forfaitaires) : elle aide à
// comparer des choix d'isolation, mais ne remplace ni une étude thermique RE 2020, ni un audit énergétique.
"use strict";

import { aire, centre, dans, distance, projeter } from "./geometrie.js";

const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d).replace(".", ",");

// ---------------------------------------------------------------- matériaux
// λ : conductivité (W/m·K), valeurs courantes ; prix : € TTC par m² et par cm d'épaisseur (grande surface, fin 2026) ;
// pose : « rouleau » (m² par paquet ≈ 60 / épaisseur en cm), « panneau » (≈ 30 / épaisseur), « vrac » (sacs de 12,5 kg).
export const ISOLANTS = {
  aucun:       { nom: "Aucun isolant", lambda: null, prix: 0, pose: null, couleur: 0xcccccc },
  laine_verre: { nom: "Laine de verre", lambda: 0.035, prix: 0.35, pose: "rouleau", couleur: 0xf4d35e, membrane: true },
  laine_roche: { nom: "Laine de roche", lambda: 0.036, prix: 0.50, pose: "rouleau", couleur: 0xc9a66b, membrane: true },
  ouate:       { nom: "Ouate de cellulose (soufflée)", lambda: 0.040, prix: 0.30, pose: "vrac", couleur: 0x9aa5b1, membrane: true },
  fibre_bois:  { nom: "Fibre de bois", lambda: 0.038, prix: 1.30, pose: "panneau", couleur: 0xb07d48, membrane: true },
  chanvre:     { nom: "Laine de chanvre", lambda: 0.040, prix: 1.10, pose: "rouleau", couleur: 0x9bb068, membrane: true },
  liege:       { nom: "Liège expansé", lambda: 0.040, prix: 2.20, pose: "panneau", couleur: 0x8b5a2b, membrane: false },
  pse:         { nom: "Polystyrène expansé (PSE)", lambda: 0.032, prix: 0.60, pose: "panneau", couleur: 0xf2f2f2, membrane: false },
  xps:         { nom: "Polystyrène extrudé (XPS)", lambda: 0.032, prix: 1.10, pose: "panneau", couleur: 0x8ecae6, membrane: false },
  pir:         { nom: "Polyuréthane (PIR)", lambda: 0.022, prix: 1.40, pose: "panneau", couleur: 0xe9c46a, membrane: false },
};
// Résistance thermique propre du mur porteur (m²·K/W), sans isolant
export const SUPPORTS_MUR = {
  parpaing:     { nom: "Parpaing 20 cm", R: 0.23 },
  brique:       { nom: "Brique creuse 20 cm", R: 0.40 },
  monomur:      { nom: "Brique alvéolaire (monomur) 30 cm", R: 2.50 },
  beton_cell:   { nom: "Béton cellulaire 30 cm", R: 2.50 },
  beton:        { nom: "Béton banché 20 cm", R: 0.11 },
  pierre:       { nom: "Pierre 50 cm", R: 0.40 },
  ossature:     { nom: "Ossature bois (isolant entre montants)", R: 0.30 },
};
export const SUPPORTS_SOL = {
  terre_plein:  { nom: "Dalle sur terre-plein", b: 0.5 },
  vide_sanit:   { nom: "Vide sanitaire", b: 0.8 },
  sous_sol:     { nom: "Au-dessus d'un sous-sol non chauffé", b: 0.6 },
};
export const TOITS = {
  combles_perdus: { nom: "Combles perdus (isolant sur le plafond)" },
  rampants:       { nom: "Rampants (combles aménagés, sous la toiture)" },
  toit_plat:      { nom: "Toit plat (isolant sur la dalle)" },
};
export const MENUISERIES = {   // Uw en W/m²·K
  simple:        { nom: "Simple vitrage", U: 5.0 },
  double_ancien: { nom: "Double vitrage ancien (avant 2000)", U: 2.9 },
  double:        { nom: "Double vitrage récent", U: 1.4 },
  double_perf:   { nom: "Double vitrage performant (Uw ≤ 1,3)", U: 1.2 },
  triple:        { nom: "Triple vitrage", U: 0.9 },
};
export const PORTES = {         // Ud en W/m²·K
  ancienne: { nom: "Porte ancienne non isolée", U: 3.5 },
  isolee:   { nom: "Porte isolée", U: 1.5 },
  perf:     { nom: "Porte très isolante", U: 1.0 },
};
export const VENTILATIONS = {   // renouvellement d'air efficace (volumes par heure) pour les pertes
  naturelle:  { nom: "Naturelle (grilles, sans VMC)", n: 1.0 },
  vmc_auto:   { nom: "VMC simple flux autoréglable", n: 0.6 },
  vmc_hygro:  { nom: "VMC simple flux hygroréglable", n: 0.4 },
  double_flux:{ nom: "VMC double flux (récupère ~80 % de la chaleur)", n: 0.12 },
};
export const PONTS = { traites: { nom: "Traités (isolation continue, rupteurs)", k: 0.10 }, courants: { nom: "Courants", k: 0.20 } };
export const POSES_MUR = { interieur: "Par l'intérieur (doublage)", exterieur: "Par l'extérieur (ITE)" };
export const PROJETS = { neuf: "Construction neuve", renovation: "Rénovation" };
// Température extérieure de base (°C), selon le climat choisi dans les réglages
export const T_BASE = { doux: -3, tempere: -6, froid: -9 };

// Repères de résistance thermique de l'isolant (m²·K/W). Rénovation : seuils des aides (CEE, MaPrimeRénov') ;
// neuf : épaisseurs courantes d'une maison RE 2020 performante. Repères indicatifs : les conditions des aides changent.
export const REPERES = {
  renovation: { mur: 3.7, combles_perdus: 7, rampants: 6, toit_plat: 4.5, sol: 3, fenetre: 1.3 },
  neuf:       { mur: 4, combles_perdus: 8, rampants: 7, toit_plat: 6, sol: 3.5, fenetre: 1.3 },
};
const RS = { mur: 0.17, toit: 0.14, sol: 0.21 };            // résistances superficielles intérieure + extérieure

export const PAROIS_DEFAUT = {
  projet: "neuf",
  mur: { support: "parpaing", isolant: "laine_verre", epaisseur: 14, pose: "interieur" },
  toit: { type: "combles_perdus", isolant: "laine_verre", epaisseur: 32 },
  sol: { support: "terre_plein", isolant: "pse", epaisseur: 12 },
  menuiseries: "double_perf", porte: "isolee", ventilation: "vmc_hygro", ponts: "traites", temperature: 19,
};

// Réglages complets : ceux du plan, complétés par les valeurs par défaut
export function parois(plan) {
  const p = plan.parois || {};
  return { ...PAROIS_DEFAUT, ...p, mur: { ...PAROIS_DEFAUT.mur, ...(p.mur || {}) },
           toit: { ...PAROIS_DEFAUT.toit, ...(p.toit || {}) }, sol: { ...PAROIS_DEFAUT.sol, ...(p.sol || {}) } };
}

// R de l'isolant seul (m²·K/W) : épaisseur en cm / λ
export function rIsolant(isolant, epaisseurCm) {
  const m = ISOLANTS[isolant];
  if (!m || !m.lambda || !(epaisseurCm > 0)) return 0;
  return epaisseurCm / 100 / m.lambda;
}
// Une paroi : R de l'isolant, R total et U
export function couche(genre, reglage, support = 0) {
  const r = rIsolant(reglage.isolant, reglage.epaisseur);
  const total = RS[genre] + support + r;
  return { r, total, U: 1 / total };
}

// Fiche de chaque paroi, comparée aux repères du projet
export function fiches(plan) {
  const P = parois(plan), rep = REPERES[P.projet] || REPERES.neuf;
  const mur = couche("mur", P.mur, (SUPPORTS_MUR[P.mur.support] || SUPPORTS_MUR.parpaing).R);
  const toit = couche("toit", P.toit, 0.05);
  const sol = couche("sol", P.sol, 0.10);
  const fen = (MENUISERIES[P.menuiseries] || MENUISERIES.double).U;
  const verdict = (r, seuil) => r >= seuil - 1e-6 ? "ok" : r >= seuil * 0.75 ? "attention" : "probleme";
  const repToit = rep[P.toit.type] || rep.combles_perdus;
  return {
    projet: P.projet, reglages: P,
    mur: { ...mur, repere: rep.mur, etat: verdict(rMur(P), rep.mur) },
    toit: { ...toit, repere: repToit, etat: verdict(toit.r, repToit) },
    sol: { ...sol, repere: rep.sol, etat: verdict(sol.r, rep.sol) },
    fenetre: { U: fen, repere: rep.fenetre, etat: fen <= rep.fenetre + 1e-6 ? "ok" : fen <= 2 ? "attention" : "probleme" },
    porte: { U: (PORTES[P.porte] || PORTES.isolee).U },
  };
}
// Le repère se compare à l'isolant seul ; un mur porteur qui isole déjà (monomur, béton cellulaire : R ≥ 1) compte en plus
export function rMur(P) {
  const s = (SUPPORTS_MUR[P.mur.support] || {}).R || 0;
  return rIsolant(P.mur.isolant, P.mur.epaisseur) + (s >= 1 ? s : 0);
}

// ---------------------------------------------------------------- géométrie : parois en contact avec l'extérieur
const NON_CHAUFFEES = ["Extérieur", "Gaine / sans exigence", "Garage / atelier"];
const H_OUV = { porte: 2.04, fenetre: 1.25, baie: 2.10 };
const estCombles = (n) => /comble/i.test(n.nom || "");
const idN = (plan, x) => x.niveau || plan.niveaux[0].id;

const NIVEAU = (plan, p) => plan.niveaux.find((n) => n.id === idN(plan, p)) || plan.niveaux[0];
// Pièce chauffée : une pièce de vie, ou une pièce équipée d'un chauffage. Dans des combles, seules les pièces de vie
// (combles aménagés) comptent : un grenier « Autre » reste froid.
function chauffee(plan, p) {
  if (p.type === "Extérieur") return false;
  if (p.plancher_chauffant || (plan.symboles || []).some((s) => idN(plan, s) === idN(plan, p) && dans([s.x, s.y], p.points)
    && ["radiateur", "bouche_clim", "module_pac"].includes(s.genre))) return true;
  if (estCombles(NIVEAU(plan, p))) return !["Gaine / sans exigence", "Garage / atelier", "Autre", "Cellier / buanderie"].includes(p.type);
  return !NON_CHAUFFEES.includes(p.type);
}
function sensInterieur(pts) {                       // +1 si les points tournent dans le sens trigonométrique (repère y vers le bas)
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s >= 0 ? 1 : -1;
}

// Pour chaque pièce chauffée : morceaux de mur donnant dehors (ou sur une pièce non chauffée), fenêtres et portes sur
// ces murs, plafond sous le toit, sol sur le terrain. Coordonnées du plan (m).
export function geometrie(plan) {
  const niveaux = plan.niveaux.slice().sort((a, b) => a.altitude - b.altitude);
  const toutes = plan.pieces.filter((p) => p.points && p.points.length >= 3);
  const resultat = [];
  for (const n of niveaux) {
    const ici = toutes.filter((p) => idN(plan, p) === n.id);
    const dessus = niveaux.filter((x) => x.altitude > n.altitude + 0.05);
    const dessous = niveaux.filter((x) => x.altitude < n.altitude - 0.05);
    for (const p of ici) {
      if (!chauffee(plan, p)) continue;
      const h = typeof p.hauteur === "number" ? p.hauteur : n.hauteur;
      const sens = sensInterieur(p.points);
      const murs = [];
      for (let i = 0; i < p.points.length; i++) {
        const a = p.points[i], b = p.points[(i + 1) % p.points.length], L = distance(a, b);
        if (L < 0.05) continue;
        const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
        const nx = -uy * sens, ny = ux * sens;     // vers l'intérieur de la pièce
        // on découpe l'arête en 10 tronçons et regarde ce qu'il y a de l'autre côté du mur (30 cm plus loin)
        const N = 10;
        for (let k = 0; k < N; k++) {
          const t = (k + 0.5) / N;
          const q = [a[0] + (b[0] - a[0]) * t - nx * 0.3, a[1] + (b[1] - a[1]) * t - ny * 0.3];
          const voisin = ici.find((x) => x !== p && dans(q, x.points));
          let cote = "exterieur";
          if (voisin) {
            if (voisin.type === "Extérieur") cote = "exterieur";
            else if (chauffee(plan, voisin)) continue;            // cloison entre deux pièces chauffées : pas de perte
            else cote = "non_chauffe";
          }
          const t0 = k / N, t1 = (k + 1) / N;
          const der = murs[murs.length - 1];
          if (der && der.i === i && der.cote === cote && Math.abs(der.t1 - t0) < 1e-9) der.t1 = t1;
          else murs.push({ i, a, b, ux, uy, nx, ny, t0, t1, cote });
        }
      }
      for (const m of murs) { m.L = distance(m.a, m.b) * (m.t1 - m.t0); m.surface = m.L * h; m.ouvertures = []; }
      // ouvertures posées sur ces murs
      for (const o of (plan.ouvertures || []).filter((x) => idN(plan, x) === n.id)) {
        const c = [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2];
        for (const m of murs) {
          const pr = projeter(c, m.a, m.b);
          const L = distance(m.a, m.b), t = ((c[0] - m.a[0]) * m.ux + (c[1] - m.a[1]) * m.uy) / L;
          if (pr.dist < 0.15 && t >= m.t0 - 1e-6 && t <= m.t1 + 1e-6) {
            if (o.mode === "passage") break;
            const genre = o.genre || "porte", lo = distance([o.x1, o.y1], [o.x2, o.y2]);
            const s = Math.min(m.surface, lo * (H_OUV[genre] || 2.04));
            m.ouvertures.push({ genre, surface: s, vitree: genre !== "porte" });
            break;
          }
        }
      }
      for (const m of murs) m.opaque = Math.max(0, m.surface - m.ouvertures.reduce((t, o) => t + o.surface, 0));
      // plafond : rien de chauffé au-dessus (ou des combles non aménagés) → sous le toit
      const c = centre(p.points), S = aire(p.points);
      const auDessus = dessus.length ? toutes.find((x) => {
        const nx_ = plan.niveaux.find((y) => y.id === idN(plan, x));
        return nx_ && nx_.altitude > n.altitude + 0.05 && nx_.altitude <= n.altitude + h + 0.6 && dans(c, x.points)
          && chauffee(plan, x);
      }) : null;
      const plafond = auDessus ? 0 : S;
      // sol : rien en dessous → terrain (ou vide sanitaire) ; pièce non chauffée en dessous → plancher sur local froid
      const enDessous = dessous.length ? toutes.find((x) => {
        const nx_ = plan.niveaux.find((y) => y.id === idN(plan, x));
        return nx_ && nx_.altitude < n.altitude - 0.05 && dans(c, x.points) && x.type !== "Extérieur";
      }) : null;
      const sol = !enDessous ? { surface: S, cote: "terrain" } : chauffee(plan, enDessous) ? { surface: 0, cote: "chauffe" } : { surface: S, cote: "non_chauffe" };
      resultat.push({ niveau: n, piece: p, h, surface: S, volume: S * h, murs, plafond, sol, combles: estCombles(n) });
    }
  }
  return resultat;
}

// Réglage de l'isolant des murs pour une pièce (exception) ou celui de la maison
export function isolantMurs(P, piece) {
  const e = piece.isolation_murs;
  if (e === "aucun") return { ...P.mur, isolant: "aucun", epaisseur: 0 };
  if (e && typeof e === "object" && ISOLANTS[e.isolant]) return { ...P.mur, isolant: e.isolant, epaisseur: +e.epaisseur || 0 };
  return P.mur;
}

// ---------------------------------------------------------------- pertes de chaleur
export function deperditions(plan) {
  const P = parois(plan), F = fiches(plan);
  const tInt = +P.temperature || 19, tExt = T_BASE[plan.climat || "froid"] ?? -9, dT = tInt - tExt;
  const toitU = F.toit.U, solU = F.sol.U, fenU = F.fenetre.U, porteU = F.porte.U;
  const bSol = (SUPPORTS_SOL[P.sol.support] || SUPPORTS_SOL.terre_plein).b;
  const nVent = (VENTILATIONS[P.ventilation] || VENTILATIONS.vmc_hygro).n;
  const kPonts = (PONTS[P.ponts] || PONTS.traites).k;
  const pentes = ((plan.toit || {}).pente || 35) * Math.PI / 180;
  const pieces = geometrie(plan).map((g) => {
    const reg = isolantMurs(P, g.piece);
    const murU = couche("mur", reg, (SUPPORTS_MUR[reg.support] || SUPPORTS_MUR.parpaing).R).U;
    let murs = 0, vitres = 0, portes = 0, sMurs = 0, sVitres = 0;
    for (const m of g.murs) {
      const b = m.cote === "non_chauffe" ? 0.5 : 1;
      murs += murU * m.opaque * b; sMurs += m.opaque;
      for (const o of m.ouvertures) {
        if (o.vitree) { vitres += fenU * o.surface * b; sVitres += o.surface; } else portes += porteU * o.surface * b;
      }
    }
    // toit : en rampants, la surface suit la pente
    const sToit = g.plafond ? (P.toit.type === "rampants" ? g.plafond / Math.cos(pentes) : g.plafond) : 0;
    const toit = toitU * sToit;
    const sol = g.sol.surface ? solU * g.sol.surface * (g.sol.cote === "terrain" ? bSol : 0.6) : 0;
    const parois_ = murs + vitres + portes + toit + sol;
    const ponts = parois_ * kPonts;
    const air = 0.34 * nVent * g.volume;
    const W = (parois_ + ponts + air) * dT;
    return { niveau: g.niveau.nom, nom: g.piece.nom, piece: g.piece, volume: g.volume, surface: g.surface,
             murs: murs * dT, vitres: vitres * dT, portes: portes * dT, toit: toit * dT, sol: sol * dT, ponts: ponts * dT, air: air * dT,
             total: W, sMurs, sVitres, sToit, sSol: g.sol.surface, parM2: g.surface ? W / g.surface : 0 };
  });
  const somme = (k) => pieces.reduce((t, p) => t + p[k], 0);
  return { dT, tInt, tExt, pieces, total: somme("total"),
           postes: { murs: somme("murs"), vitres: somme("vitres"), portes: somme("portes"), toit: somme("toit"), sol: somme("sol"),
                     ponts: somme("ponts"), air: somme("air") } };
}

// Même résultat que chauffage() de travaux.js, mais avec les pertes calculées par les parois
export function chauffageParParois(plan) {
  const d = deperditions(plan);
  const pieces = [];
  const parNom = new Map(d.pieces.map((x) => [x.piece.id, x]));
  for (const n of plan.niveaux) {
    for (const p of plan.pieces.filter((x) => idN(plan, x) === n.id && x.points && x.points.length >= 3 && x.type !== "Extérieur")) {
      const r = parNom.get(p.id);
      const syms = (plan.symboles || []).filter((s) => idN(plan, s) === n.id && dans([s.x, s.y], p.points));
      const radiateurs = syms.filter((s) => s.genre === "radiateur").reduce((t, s) => t + (+s.puissance || 1500), 0);
      const pac = !!p.plancher_chauffant || syms.some((s) => s.genre === "bouche_clim" || s.genre === "module_pac");
      const volume = aire(p.points) * (typeof p.hauteur === "number" ? p.hauteur : n.hauteur);
      if (!r) { if (estCombles(n)) continue;
                pieces.push({ niveau: n.nom, nom: p.nom, volume, besoin: 0, radiateurs, pac, etat: "info", texte: "pièce non chauffée" }); continue; }
      const besoin = r.total;
      let etat = "ok", texte;
      if (pac) texte = radiateurs ? `PAC + ${radiateurs} W de radiateurs` : "chauffée par la pompe à chaleur";
      else if (!radiateurs) { etat = "attention"; texte = "aucun chauffage posé"; }
      else if (radiateurs < besoin * 0.9) { etat = "attention"; texte = `${radiateurs} W posés : il manque environ ${Math.round((besoin - radiateurs) / 100) * 100} W`; }
      else texte = `${radiateurs} W posés`;
      pieces.push({ niveau: n.nom, nom: p.nom, volume, besoin, radiateurs, pac, etat, texte });
    }
  }
  const total = pieces.reduce((t, p) => t + p.besoin, 0);
  const totalPac = pieces.filter((p) => p.pac).reduce((t, p) => t + p.besoin, 0);
  return { methode: "parois", dT: d.dT, tExt: d.tExt, tInt: d.tInt, isolation: "parois", climat: plan.climat || "froid", coef: null,
           pieces, total, totalPac };
}

// ---------------------------------------------------------------- quantités et coût
const CHUTE = 0.10;
function paquets(isolant, eCm, surface) {
  const m = ISOLANTS[isolant];
  if (!m || !m.pose || !(eCm > 0) || !(surface > 0)) return null;
  if (m.pose === "vrac") {                                   // sacs de 12,5 kg ; 25 kg/m³ soufflé sur plancher, 55 kg/m³ insufflé en mur
    return { unite: "sacs de 12,5 kg", parPaquet: null, densite: true };
  }
  const parPaquet = (m.pose === "rouleau" ? 60 : 30) / eCm;
  return { unite: m.pose === "rouleau" ? "rouleaux" : "paquets de panneaux", parPaquet, nombre: Math.ceil(surface * (1 + CHUTE) / parPaquet) };
}
function sacs(eCm, surface, densite) { return Math.ceil(surface * eCm / 100 * densite / 12.5); }

export function quantites(plan) {
  const P = parois(plan), d = deperditions(plan);
  const lignes = [];
  // murs : on regroupe par isolant (exceptions de pièces comprises)
  const parIsolant = new Map();
  for (const x of d.pieces) {
    const reg = isolantMurs(P, x.piece);
    const k = reg.isolant + "|" + reg.epaisseur;
    const e = parIsolant.get(k) || { reg, surface: 0 };
    e.surface += x.sMurs; parIsolant.set(k, e);
  }
  for (const { reg, surface } of parIsolant.values()) lignes.push(ligne("Murs", reg.isolant, reg.epaisseur, surface, 55, P.mur.pose === "interieur"));
  const sToit = d.pieces.reduce((t, x) => t + x.sToit, 0);
  lignes.push(ligne(P.toit.type === "rampants" ? "Rampants" : P.toit.type === "toit_plat" ? "Toit plat" : "Combles perdus",
                    P.toit.isolant, P.toit.epaisseur, sToit, P.toit.type === "combles_perdus" ? 25 : 55, P.toit.type === "rampants"));
  const sSol = d.pieces.reduce((t, x) => t + x.sSol, 0);
  lignes.push(ligne("Sol", P.sol.isolant, P.sol.epaisseur, sSol, 25, false));
  const utiles = lignes.filter((l) => l.surface > 0.01);
  const total = utiles.reduce((t, l) => t + l.cout, 0);
  return { lignes: utiles, total, chute: CHUTE };

  function ligne(poste, isolant, eCm, surface, densite, doublage) {
    const m = ISOLANTS[isolant] || ISOLANTS.aucun;
    const acheter = surface * (1 + CHUTE);
    let quantite = "—";
    if (m.pose === "vrac" && eCm > 0) quantite = `${sacs(eCm, surface, densite)} sacs de 12,5 kg`;
    else { const q = paquets(isolant, eCm, surface); if (q) quantite = `${q.nombre} ${q.unite} (≈ ${fmt(q.parPaquet, 1)} m² chacun)`; }
    const isolantCout = acheter * m.prix * (eCm || 0);
    const membrane = m.membrane && poste !== "Sol" && eCm > 0 ? acheter * 1.5 : 0;           // pare-vapeur ~1,5 €/m²
    const plaques = doublage && eCm > 0 ? acheter * 15 : 0;                                    // plaques de plâtre + ossature ~15 €/m²
    return { poste, isolant: m.nom, epaisseur: eCm, surface, acheter, quantite, isolantCout, membrane, plaques,
             cout: isolantCout + membrane + plaques };
  }
}

// ---------------------------------------------------------------- dossier imprimable
const ETAT = { ok: "✅", attention: "⚠️", probleme: "❌" };
export const MENTION_INDICATIVE = "⚠️ Les prix, les quantités et les pertes de chaleur sont donnés à titre indicatif. Les prix changent "
  + "selon les magasins, les marques et les régions : vérifiez-les avant de commander. Les calculs sont simplifiés et ne "
  + "remplacent pas une étude thermique, un DPE ou l'avis d'un professionnel.";

export function htmlIsolation(plan, echapper) {
  const F = fiches(plan), P = F.reglages, d = deperditions(plan), q = quantites(plan);
  const rep = F.projet === "renovation" ? "seuils des aides à la rénovation (CEE, MaPrimeRénov')" : "repères d'une maison neuve performante (RE 2020)";
  const supM = SUPPORTS_MUR[P.mur.support] || SUPPORTS_MUR.parpaing;
  const rM = rMur(P);
  const etatMur = rM >= F.mur.repere - 1e-6 ? "ok" : rM >= F.mur.repere * 0.75 ? "attention" : "probleme";
  const nomI = (k) => (ISOLANTS[k] || ISOLANTS.aucun).nom;
  const lp = (poste, detail, r, U, repere, etat) => `<tr><td>${poste}</td><td>${echapper(detail)}</td><td class="nb">${r == null ? "—" : fmt(r, 1)}</td>
    <td class="nb">${fmt(U, 2)}</td><td class="nb">${repere}</td><td>${ETAT[etat] || ""}</td></tr>`;
  const exceptions = plan.pieces.filter((p) => p.isolation_murs);
  const pages = [];
  pages.push(`<section><h1>Isolation – les parois</h1>
    <p class="info">${echapper(PROJETS[F.projet] || "")} · comparaison aux ${rep}.</p>
    <table><thead><tr><th>Paroi</th><th>Composition</th><th>R isolant (m²·K/W)</th><th>U (W/m²·K)</th><th>Repère</th><th></th></tr></thead><tbody>
    ${lp("Murs extérieurs", `${supM.nom} + ${nomI(P.mur.isolant)} ${P.mur.epaisseur || 0} cm, ${(POSES_MUR[P.mur.pose] || "").toLowerCase()}`, rM, F.mur.U, `R ≥ ${fmt(F.mur.repere, 1)}`, etatMur)}
    ${lp((TOITS[P.toit.type] || TOITS.combles_perdus).nom, `${nomI(P.toit.isolant)} ${P.toit.epaisseur || 0} cm`, F.toit.r, F.toit.U, `R ≥ ${fmt(F.toit.repere, 1)}`, F.toit.etat)}
    ${lp("Plancher bas", `${(SUPPORTS_SOL[P.sol.support] || SUPPORTS_SOL.terre_plein).nom} + ${nomI(P.sol.isolant)} ${P.sol.epaisseur || 0} cm`, F.sol.r, F.sol.U, `R ≥ ${fmt(F.sol.repere, 1)}`, F.sol.etat)}
    ${lp("Fenêtres et baies", (MENUISERIES[P.menuiseries] || MENUISERIES.double).nom, null, F.fenetre.U, `Uw ≤ ${fmt(F.fenetre.repere, 1)}`, F.fenetre.etat)}
    ${lp("Porte d'entrée", (PORTES[P.porte] || PORTES.isolee).nom, null, F.porte.U, "—", "")}
    </tbody></table>
    ${exceptions.length ? `<p class="info">Pièces avec un isolant de murs différent : ${exceptions.map((p) => echapper(p.nom) + " (" + (p.isolation_murs === "aucun" ? "non isolés" : nomI(p.isolation_murs.isolant) + " " + p.isolation_murs.epaisseur + " cm") + ")").join(", ")}.</p>` : ""}
    <p class="info">R = épaisseur ÷ λ de l'isolant (plus R est grand, mieux c'est) ; U = pertes à travers 1 m² de paroi pour 1 °C d'écart (plus U est petit, mieux c'est).
    Pour les aides, l'isolant doit être posé par un artisan RGE et porter une certification (ACERMI) : vérifie les conditions du moment sur france-renov.gouv.fr.</p></section>`);
  const total = Math.round(d.total / 100) * 100;
  const pc = (v) => d.total ? Math.round(v / d.total * 100) + " %" : "—";
  pages.push(`<section><h1>Isolation – pertes de chaleur</h1>
    <p class="info">Intérieur ${d.tInt} °C, extérieur ${d.tExt} °C (température de base du climat choisi) · ventilation : ${echapper((VENTILATIONS[P.ventilation] || VENTILATIONS.vmc_hygro).nom)} · ponts thermiques : ${echapper((PONTS[P.ponts] || PONTS.traites).nom.toLowerCase())}.</p>
    <table><thead><tr><th>Niveau</th><th>Pièce</th><th>Murs</th><th>Vitrages</th><th>Toit</th><th>Sol</th><th>Air</th><th>Total (W)</th><th>W/m²</th></tr></thead><tbody>
    ${d.pieces.map((x) => `<tr><td>${echapper(x.niveau)}</td><td>${echapper(x.nom)}</td><td class="nb">${Math.round(x.murs + x.portes)}</td><td class="nb">${Math.round(x.vitres)}</td>
      <td class="nb">${Math.round(x.toit)}</td><td class="nb">${Math.round(x.sol)}</td><td class="nb">${Math.round(x.air)}</td><th class="nb">${Math.round(x.total / 10) * 10}</th><td class="nb">${Math.round(x.parM2)}</td></tr>`).join("")}
    <tr><th colspan="7">Total de la maison (ponts thermiques compris)</th><th class="nb">${total}</th><th></th></tr></tbody></table>
    <h2>D'où part la chaleur</h2>
    <table><tbody>
    <tr><td>Murs et portes</td><td class="nb">${pc(d.postes.murs + d.postes.portes)}</td></tr>
    <tr><td>Fenêtres et baies</td><td class="nb">${pc(d.postes.vitres)}</td></tr>
    <tr><td>Toit</td><td class="nb">${pc(d.postes.toit)}</td></tr>
    <tr><td>Sol</td><td class="nb">${pc(d.postes.sol)}</td></tr>
    <tr><td>Renouvellement d'air</td><td class="nb">${pc(d.postes.air)}</td></tr>
    <tr><td>Ponts thermiques</td><td class="nb">${pc(d.postes.ponts)}</td></tr></tbody></table>
    <p class="info">Puissance à prévoir par les jours les plus froids, pièce par pièce (calcul simplifié). Le chauffagiste refera ce calcul avec la température de base exacte de ta commune.</p></section>`);
  pages.push(`<section><h1>Isolation – quantités et coût indicatif</h1>
    <table><thead><tr><th>Poste</th><th>Isolant</th><th>Surface (m²)</th><th>À acheter (+${Math.round(q.chute * 100)} %)</th><th>Quantité</th><th>Isolant (€)</th><th>Pare-vapeur (€)</th><th>Plaques et ossature (€)</th><th>Total (€)</th></tr></thead><tbody>
    ${q.lignes.map((l) => `<tr><td>${l.poste}</td><td>${echapper(l.isolant)} ${l.epaisseur || 0} cm</td><td class="nb">${fmt(l.surface, 1)}</td><td class="nb">${fmt(l.acheter, 1)}</td>
      <td>${echapper(l.quantite)}</td><td class="nb">${Math.round(l.isolantCout)}</td><td class="nb">${Math.round(l.membrane) || "—"}</td><td class="nb">${Math.round(l.plaques) || "—"}</td><th class="nb">${Math.round(l.cout)}</th></tr>`).join("")}
    <tr><th colspan="8">Total des fournitures</th><th class="nb">${Math.round(q.total / 10) * 10}</th></tr></tbody></table>
    <p class="info">Prix TTC de fournitures en grande surface de bricolage (fin 2026), sans la pose. Le nombre de rouleaux ou de panneaux dépend du produit choisi (taille du paquet indiquée dessus) : ces quantités sont des ordres de grandeur, à vérifier avant de commander.</p>
    <p class="info"><strong>${echapper(MENTION_INDICATIVE)}</strong></p></section>`);
  return pages.join("");
}

export function csvIsolation(plan) {
  const d = deperditions(plan);
  const c = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const lignes = [["Niveau", "Pièce", "Murs et portes (W)", "Vitrages (W)", "Toit (W)", "Sol (W)", "Air (W)", "Ponts thermiques (W)", "Total (W)"].join(";")];
  for (const x of d.pieces) lignes.push([x.niveau, x.nom, Math.round(x.murs + x.portes), Math.round(x.vitres), Math.round(x.toit), Math.round(x.sol),
                                         Math.round(x.air), Math.round(x.ponts), Math.round(x.total)].map(c).join(";"));
  lignes.push(["Total", "", "", "", "", "", "", "", Math.round(d.total)].map(c).join(";"));
  return "\ufeff" + lignes.join("\r\n");
}
