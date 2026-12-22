// Ostal Plan – coin de jeu en mousse (plate-forme, escalier, toboggan, tapis, cabane au sol) : repères de sécurité.
// Plancher à 60 cm au plus (au-delà, réglementation des couchages en hauteur), tapis amortissant qui dépasse tout autour,
// rien de dur à côté, arrivée du toboggan dégagée, escalier et toboggan collés à une plate-forme. Indicatif : à faire
// valider par les soignants (psychomotricien, ergothérapeute) selon l'enfant.
"use strict";

import { dans, distance, projeter } from "./geometrie.js";

export const JEUX = {
  plancher_max: 0.60,       // m : seuil des couchages en hauteur (décret 95-949)
  marge_tapis: 0.30,        // m : le tapis dépasse au moins de ça autour de la structure
  distance_dur: 0.50,       // m : pas de meuble dur plus près
  arrivee_libre: 1.00,      // m : devant l'arrivée du toboggan, jusqu'au mur ou au premier meuble
  collage: 0.15,            // m : escalier / toboggan collés à la plate-forme
};
const STRUCTURES = ["plateforme_jeu", "escalier_jeu", "toboggan_jeu"];
const cm = (v) => Math.round(v * 100) + " cm";

/** Point local (u, v) du meuble → point du plan (rotation en degrés, comme le dessin). */
export function versPlan(m, u, v) {
  const a = (m.angle || 0) * Math.PI / 180;
  return [m.x + u * Math.cos(a) - v * Math.sin(a), m.y + u * Math.sin(a) + v * Math.cos(a)];
}
/** Contour du meuble agrandi de « marge » (4 coins). */
export function contour(m, marge = 0) {
  const w = m.largeur / 2 + marge, d = m.profondeur / 2 + marge;
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => versPlan(m, u, v));
}
/** Points du bord (coins + milieux), pour tester la couverture et les distances. */
function bord(m, marge = 0) {
  const c = contour(m, marge);
  return c.flatMap((p, i) => { const q = c[(i + 1) % 4]; return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]; });
}
function distanceAuContour(p, poly) {
  let mini = Infinity;
  for (let i = 0; i < poly.length; i++) mini = Math.min(mini, projeter(p, poly[i], poly[(i + 1) % poly.length]).dist);
  return dans(p, poly) ? 0 : mini;
}
function ecart(a, b) {             // distance approchée entre deux meubles (bords échantillonnés)
  const pa = bord(a), pb = bord(b), ca = contour(a), cb = contour(b);
  let mini = Infinity;
  for (const p of pa) mini = Math.min(mini, distanceAuContour(p, cb));
  for (const p of pb) mini = Math.min(mini, distanceAuContour(p, ca));
  return mini;
}
/** Hauteur du plancher d'un élément : réglée sur le meuble, sinon celle du catalogue. */
export const hauteurJeu = (m, PAR_MEUBLE) => (typeof m.hauteur === "number" ? m.hauteur : (PAR_MEUBLE[m.genre] || {}).hauteur || 0);

export function verifierJeux(plan, idNiveau, PAR_MEUBLE) {
  const sur = (x) => (x.niveau || plan.niveaux[0].id) === idNiveau;
  const meubles = (plan.meubles || []).filter(sur);
  const jeux = meubles.filter((m) => (PAR_MEUBLE[m.genre] || {}).jeu);
  const res = [];
  const ajout = (etat, sujet, texte, point) => res.push({ etat, sujet, texte, point });
  if (!jeux.length) return res;
  const nom = (m) => ((PAR_MEUBLE[m.genre] || {}).nom || m.genre).split(" (")[0];
  const pieceDe = (m) => (plan.pieces || []).filter(sur).find((p) => dans([m.x, m.y], p.points));
  const tapis = jeux.filter((m) => m.genre === "tapis_jeu");
  const plateformes = jeux.filter((m) => m.genre === "plateforme_jeu");
  const durs = meubles.filter((m) => !(PAR_MEUBLE[m.genre] || {}).jeu && !(PAR_MEUBLE[m.genre] || {}).aide);

  for (const m of jeux.filter((x) => STRUCTURES.includes(x.genre))) {
    const h = hauteurJeu(m, PAR_MEUBLE), lieu = pieceDe(m), sujet = nom(m) + (lieu ? ` (${lieu.nom})` : "");
    if (m.genre === "plateforme_jeu") {
      if (h > JEUX.plancher_max + 0.005) ajout("probleme", sujet, `plancher à ${cm(h)} : ${cm(JEUX.plancher_max)} au plus (au-delà, c'est un couchage en hauteur et la chute est trop haute).`, [m.x, m.y]);
      else ajout("ok", sujet, `plancher à ${cm(h)}.`);
    }
    // côté mur : rien à couvrir (on ne tombe pas dans le mur) — seuls les points du tour qui restent dans la pièce comptent
    const nonCouverts = bord(m, JEUX.marge_tapis).filter((p) => (!lieu || dans(p, lieu.points)) && !tapis.some((t) => dans(p, contour(t))));
    if (nonCouverts.length) ajout("attention", sujet, `le tapis amortissant doit dépasser d'au moins ${cm(JEUX.marge_tapis)} tout autour.`, nonCouverts[0]);
    for (const d of durs) {
      const e = ecart(m, d);
      if (e < JEUX.distance_dur) ajout("attention", sujet, `${nom(d)} à ${cm(Math.max(0, e))} : rien de dur à moins de ${cm(JEUX.distance_dur)}.`, [d.x, d.y]);
    }
    if (m.genre !== "plateforme_jeu") {
      const haut = versPlan(m, 0, -m.profondeur / 2);           // côté haut = arrière (−profondeur/2)
      const colle = plateformes.some((p) => distanceAuContour(haut, contour(p)) <= JEUX.collage);
      if (!colle) ajout("attention", sujet, "son côté haut doit être collé à une plate-forme, sans espace.", haut);
    }
    if (m.genre === "toboggan_jeu") {
      const bas = versPlan(m, 0, m.profondeur / 2), devant = versPlan(m, 0, m.profondeur / 2 + JEUX.arrivee_libre);
      const pas = 10, gene = [];
      for (let i = 1; i <= pas; i++) {
        const t = i / pas, p = [bas[0] + (devant[0] - bas[0]) * t, bas[1] + (devant[1] - bas[1]) * t];
        if ((lieu && !dans(p, lieu.points)) || durs.some((d) => dans(p, contour(d))) || plateformes.some((q) => dans(p, contour(q)))) { gene.push(p); break; }
      }
      if (gene.length) ajout("attention", sujet, `l'arrivée doit rester dégagée sur ${cm(JEUX.arrivee_libre)} (mur ou meuble trop près).`, gene[0]);
    }
  }
  const cabanes = jeux.filter((m) => m.genre === "cabane_toile");
  for (const m of cabanes) if (!tapis.some((t) => bord(m).every((p) => dans(p, contour(t)))))
    ajout("attention", nom(m), "pose-la sur le tapis amortissant.", [m.x, m.y]);
  return res;
}
