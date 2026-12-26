// Ostal Plan – éditeur 2D (pièces, murs, ouvertures, symboles), fond de plan, échanges avec Ostal Tableau.
"use strict";

import { aire, centre, dans, distance, projeter, mursFusionnes, planDuNiveau, longueurChemin } from "./geometrie.js";
import { dessiner, icone, panneauxPV, PANNEAU_PV } from "./symboles.js";
import { verifier as verifierAcces, REGLES as ACCES } from "./accessibilite.js";
import { verifierJeux, JEUX, hauteurJeu } from "./jeux.js";
import { ISOLANTS, SUPPORTS_MUR, SUPPORTS_SOL, TOITS, MENUISERIES, PORTES, VENTILATIONS, PONTS, POSES_MUR, PROJETS, PAROIS_DEFAUT,
         parois as paroisDe, fiches, rMur, chauffageParParois, htmlIsolation, csvIsolation, MENTION_INDICATIVE } from "./isolation.js";
import { verifierVolumes, VOLUMES, verifierHauteurs, hauteurDe, metres, csvMetres, htmlMetres, chauffage, htmlChauffage,
         ISOLATIONS, CLIMATS } from "./travaux.js";
import { fichesAraignees, htmlFiches } from "./araignees.js";
import { lireDxf, svgDxf, donneesSvg, formatDessin, detecterMurs } from "./dxf.js";
import { piecesDepuisMurs, surfaceEntreMurs } from "./pieces_auto.js";
import { traitsPdf, commeDxf } from "./pdf_traits.js";
import { planEnDxf, octetsDxf } from "./dxf_export.js";
import { ZONES, zoneDe, zoneDuType, bilanZones, tableauxZones, motifsZones, estComble, htmlZonage, htmlNoirBlanc, feuillesNoirBlanc } from "./dessins.js";
import { circuitsPrises, htmlBranchements, circuitsSpeciaux, htmlSpeciaux } from "./branchements.js";
import { calculerPlomberie, htmlPlomberie, calculerPluie, htmlPluie, PLUIE, htmlPlomberieSchemas, TRAITEMENT } from "./plomberie.js";
import { DESCENTE, profil as profilDescente, emprise as empriseDescente, point as pointDescente, echantillons as echantillonsDescente,
         portesPossibles, verifier as verifierDescente } from "./descente.js";

const NS = "http://www.w3.org/2000/svg";
const $ = (s) => document.querySelector(s);
const svg = $("#plan");
const C = { fond: $("#c-fond"), dessous: $("#c-dessous"), pieces: $("#c-pieces"), meubles: $("#c-meubles"), murs: $("#c-murs"),
            ouvertures: $("#c-ouvertures"), cotes: $("#c-cotes"), acces: $("#c-acces"), etiquettes: $("#c-etiquettes"), cables: $("#c-cables"), symboles: $("#c-symboles"), temp: $("#c-temp") };
const LARGEURS = { porte: 0.83, fenetre: 1.2, baie: 2.4 };

let CAT = [], PAR_GENRE = {}, TYPES = [], MEUBLES = [], PAR_MEUBLE = {};
let niveau = "n0";                    // niveau affiché
let genreMeuble = null;
let cableEnCours = [];                // points du câble en cours de tracé
let liaison = null;                   // interrupteur en cours de liaison avec des lumières
let multi = [];                       // sélection multiple : [{type, id}]
const LISTES = { piece: "pieces", mur: "murs", ouverture: "ouvertures", symbole: "symboles", meuble: "meubles", cable: "cables" };
function estSel(type, id) {
  return (sel && sel.type === type && sel.id === id) || multi.some((m) => m.type === type && m.id === id);
}
function selection() { return multi.length ? multi : sel && LISTES[sel.type] ? [sel] : []; }
let plan = planVide("Ma maison");
let outil = "selection", genreSymbole = null;
let sel = null;                       // {type, id}
let vb = { x: -2, y: -2, w: 16, h: 10 };
let histo = [], futur = [], modifie = false;
let fichier = null;              // plan enregistré d'où vient celui à l'écran : { id, signature } (null = jamais enregistré)
let action = null;                    // interaction en cours
let poly = [];                        // points de la pièce libre en cours
let murDebut = null, mesure = null, calibrage = null;
let espace = false;
let modifTactile = false;                    // téléphone : « ✏️ Modifier » ; sinon un doigt fait glisser le plan, toucher sélectionne
const doigts = new Map();                    // doigts posés sur le plan (pincer pour zoomer)
let vue3d = null;

// ---------------------------------------------------------------- outils de base
function planVide(nom) {
  return { version: 2, nom, hauteur_plafond: 2.5, niveaux: [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0, hauteur: 2.5 }],
           pieces: [], murs: [], ouvertures: [], symboles: [], meubles: [], cables: [], fond: null,
           toit: { forme: "aucun", pente: 35 }, lien_tableau: "", sync: {} };
}
// met à niveau un plan lu (anciens plans sans étages, listes manquantes)
function normaliser(p) {
  p = Object.assign(planVide(p.nom || "Ma maison"), p);
  if (!Array.isArray(p.niveaux) || !p.niveaux.length) p.niveaux = [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0, hauteur: p.hauteur_plafond || 2.5 }];
  for (const k of ["pieces", "murs", "ouvertures", "symboles", "meubles", "cables"]) {
    if (!Array.isArray(p[k])) p[k] = [];
    for (const x of p[k]) if (!p.niveaux.some((n) => n.id === x.niveau)) x.niveau = p.niveaux[0].id;
  }
  if (!p.toit) p.toit = { forme: "aucun", pente: 35 };
  if (!p.niveaux.some((n) => n.id === niveau)) niveau = p.niveaux.slice().sort((a, b) => Math.abs(a.altitude) - Math.abs(b.altitude))[0].id;
  return p;
}
const niv = () => plan.niveaux.find((n) => n.id === niveau) || plan.niveaux[0];
const surNiveau = (x) => (x.niveau || plan.niveaux[0].id) === niveau;
const ici = (liste) => plan[liste].filter(surNiveau);
function niveauDessous() {
  const n = niv();
  const bas = plan.niveaux.filter((x) => x.altitude < n.altitude).sort((a, b) => b.altitude - a.altitude);
  return bas[0] || null;
}
const nid = (p) => p + Math.random().toString(36).slice(2, 9);
const arr = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const fmt = (v, n = 2) => v.toFixed(n).replace(".", ",");
function el(nom, attrs, parent) {
  const e = document.createElementNS(NS, nom);
  for (const k in attrs) if (attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
let dernierMessage = 0;
function messageRecent() { return Date.now() - dernierMessage < 300; }
function message(t, duree = 3500) {
  dernierMessage = Date.now();
  $("#etat-msg").textContent = t;
  if (duree) setTimeout(() => { if ($("#etat-msg").textContent === t) $("#etat-msg").textContent = ""; }, duree);
}
async function api(chemin, corps) {
  const opts = corps === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-Ostal": "1" },
                                            body: JSON.stringify(corps) };
  const r = await fetch(chemin, opts);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erreur || `Erreur ${r.status}`), { existe: !!d.existe });
  return d;
}
// Écriture du plan : le serveur refuse d'écraser un autre plan du même nom, ou une version plus récente, sans accord.
async function ecrirePlan(chemin, corps) {
  let r;
  try { r = await api(chemin, { ...corps, _fichier: fichier }); }
  catch (err) {
    if (!err.existe) throw err;
    if (!confirm(`${err.message}\n\nLe remplacer par le plan affiché ? Annuler ne change rien : tu peux donner un autre nom au plan, en haut.`)) return null;
    r = await api(chemin, { ...corps, _fichier: { ecraser: true } });
  }
  fichier = { id: r.id, signature: r.signature };
  return r;
}
async function lirePlan(id) {
  const { _fichier, ...p } = await api(`/api/plan?id=${encodeURIComponent(id)}`);
  const lu = normaliser(p);
  fichier = _fichier || null;
  return lu;
}
const alerteCopie = (r) => (r.alerte ? ` ⚠ Sauvegarde : ${r.alerte}.` : "");

function memoriser() {
  histo.push(JSON.stringify(plan));
  if (histo.length > 150) histo.shift();
  futur = [];
  modifie = true;
}
function annuler() {
  if (!histo.length) return;
  futur.push(JSON.stringify(plan));
  plan = JSON.parse(histo.pop());
  sel = null; modifie = true; rendre();
}
function retablir() {
  if (!futur.length) return;
  histo.push(JSON.stringify(plan));
  plan = JSON.parse(futur.pop());
  sel = null; modifie = true; rendre();
}

// ---------------------------------------------------------------- vue (zoom, déplacement)
function appliquerVue() {
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height) { majDefilement(); return; }     // plan masqué (vue 3D) : ne rien casser
  const ratio = r.width / Math.max(r.height, 1);
  const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2;           // on garde le centre
  if (vb.w / vb.h > ratio) vb.h = vb.w / ratio; else vb.w = vb.h * ratio;
  vb.x = cx - vb.w / 2; vb.y = cy - vb.h / 2;
  svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  $("#etat-zoom").textContent = `1 m ≈ ${Math.round(r.width / vb.w)} px`;
  majDefilement();
}

// Barres de défilement (PC) : elles apparaissent quand le zoom ne montre plus toute la maison. La zone qu'elles
// parcourent = la maison (et le terrain, la descente…) avec la marge de « Ajuster à l'écran », agrandie à ce qui est affiché.
const defil = { h: null, v: null, etendue: null, glisse: null };
function etendueVue() {
  const pts = pointsVue();
  let x0 = -2, y0 = -2, x1 = 14, y1 = 8;
  if (pts.length) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    x0 = Math.min(...xs) - 1.5; x1 = Math.max(...xs) + 1.5; y0 = Math.min(...ys) - 1.5; y1 = Math.max(...ys) + 1.5;
  }
  return { x0: Math.min(x0, vb.x), y0: Math.min(y0, vb.y), x1: Math.max(x1, vb.x + vb.w), y1: Math.max(y1, vb.y + vb.h) };
}
function creerDefilement() {
  const zone = $("#zone");
  for (const sens of ["h", "v"]) {
    const barre = document.createElement("div"), pouce = document.createElement("div");
    barre.className = `defil defil-${sens}`; pouce.className = "pouce"; barre.hidden = true;
    barre.title = "Faire glisser pour déplacer le plan (ou cliquer de part et d'autre)";
    barre.appendChild(pouce); zone.appendChild(barre); defil[sens] = barre;
    pouce.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      try { pouce.setPointerCapture(e.pointerId); } catch (_) {}
      defil.glisse = { sens, depart: sens === "h" ? e.clientX : e.clientY, vb: { ...vb }, etendue: etendueVue() };
      pouce.classList.add("actif");
    });
    pouce.addEventListener("pointermove", (e) => {
      const g = defil.glisse; if (!g || g.sens !== sens) return;
      const long = sens === "h" ? barre.clientWidth : barre.clientHeight;
      const total = sens === "h" ? g.etendue.x1 - g.etendue.x0 : g.etendue.y1 - g.etendue.y0;
      const d = ((sens === "h" ? e.clientX : e.clientY) - g.depart) * total / Math.max(long, 1);
      if (sens === "h") vb.x = Math.min(Math.max(g.vb.x + d, g.etendue.x0), g.etendue.x1 - vb.w);
      else vb.y = Math.min(Math.max(g.vb.y + d, g.etendue.y0), g.etendue.y1 - vb.h);
      svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
      placerPouces(g.etendue);
    });
    const fin = () => { if (defil.glisse && defil.glisse.sens === sens) { defil.glisse = null; pouce.classList.remove("actif"); majDefilement(); } };
    pouce.addEventListener("pointerup", fin); pouce.addEventListener("pointercancel", fin);
    barre.addEventListener("pointerdown", (e) => {                // clic à côté du curseur : une page plus loin
      if (e.target !== barre) return;
      e.preventDefault();
      const r = pouce.getBoundingClientRect(), ext = etendueVue();
      const avant = sens === "h" ? e.clientX < r.left : e.clientY < r.top;
      if (sens === "h") vb.x = Math.min(Math.max(vb.x + (avant ? -0.9 : 0.9) * vb.w, ext.x0), ext.x1 - vb.w);
      else vb.y = Math.min(Math.max(vb.y + (avant ? -0.9 : 0.9) * vb.h, ext.y0), ext.y1 - vb.h);
      appliquerVue();
    });
  }
}
function placerPouces(ext) {
  for (const sens of ["h", "v"]) {
    const barre = defil[sens]; if (!barre || barre.hidden) continue;
    const total = sens === "h" ? ext.x1 - ext.x0 : ext.y1 - ext.y0;
    const debut = ((sens === "h" ? vb.x - ext.x0 : vb.y - ext.y0) / total) * 100;
    const taille = Math.max(((sens === "h" ? vb.w : vb.h) / total) * 100, 6);
    const pouce = barre.firstChild;
    if (sens === "h") { pouce.style.left = `${Math.min(debut, 100 - taille)}%`; pouce.style.width = `${taille}%`; }
    else { pouce.style.top = `${Math.min(debut, 100 - taille)}%`; pouce.style.height = `${taille}%`; }
  }
}
function majDefilement() {
  if (!defil.h) creerDefilement();
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height || svg.style.display === "none") { defil.h.hidden = defil.v.hidden = true; return; }
  if (defil.glisse) return;
  const ext = etendueVue(), z = $("#zone").getBoundingClientRect(), e = 12;
  const voirH = vb.w < (ext.x1 - ext.x0) - 0.01, voirV = vb.h < (ext.y1 - ext.y0) - 0.01;
  defil.h.hidden = !voirH; defil.v.hidden = !voirV;
  const g = r.left - z.left, h = r.top - z.top;
  const etat = $("#etat"), bas = etat && etat.offsetParent ? etat.offsetHeight : 0;     // au-dessus de la barre d'état
  Object.assign(defil.h.style, { left: `${g + 4}px`, top: `${h + r.height - bas - e - 4}px`, width: `${r.width - e - 12}px`, height: `${e}px` });
  Object.assign(defil.v.style, { left: `${g + r.width - e - 4}px`, top: `${h + 4}px`, width: `${e}px`, height: `${r.height - bas - e - 12}px` });
  placerPouces(ext);
}
function pxParMetre() { return svg.getBoundingClientRect().width / vb.w; }
function pointSVG(evt) {
  const p = svg.createSVGPoint();
  p.x = evt.clientX; p.y = evt.clientY;
  const q = p.matrixTransform(svg.getScreenCTM().inverse());
  return [q.x, q.y];
}
function pointsVue() {
  const pts = [];
  for (const p of ici("pieces")) pts.push(...p.points);
  for (const m of ici("murs")) pts.push(m.a, m.b);
  for (const s of ici("symboles")) pts.push([s.x, s.y]);
  if (!pts.length) for (const p of plan.pieces) pts.push(...p.points);
  if (plan.fond) pts.push([plan.fond.x, plan.fond.y], [plan.fond.x + plan.fond.largeur * plan.fond.echelle, plan.fond.y + plan.fond.hauteur * plan.fond.echelle]);
  if (plan.terrain && Math.abs(niv().altitude) < 0.5) pts.push([plan.terrain.x, plan.terrain.y], [plan.terrain.x + plan.terrain.largeur, plan.terrain.y + plan.terrain.profondeur]);
  if (plan.descente && (Math.abs(niv().altitude) < 0.5 || Math.abs(niv().altitude - plan.descente.bas) < 0.05)) pts.push(...empriseDescente(plan.descente));
  return pts;
}
function cadrer() {
  const pts = pointsVue();
  if (!pts.length) { vb = { x: -2, y: -2, w: 16, h: 10 }; appliquerVue(); return; }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  vb = { x: x0 - 1.5, y: y0 - 1.5, w: Math.max(x1 - x0 + 3, 4), h: Math.max(y1 - y0 + 3, 3) };
  appliquerVue();
}

// ---------------------------------------------------------------- terrain
// Coin en haut à gauche de la maison (toutes les pièces de tous les niveaux) : sert de repère aux reculs.
function coinMaison() {
  const pts = plan.pieces.flatMap((p) => p.points);
  if (!pts.length) return [0, 0];
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))];
}
function champsTerrain() {
  const t = plan.terrain, c = coinMaison();
  $("#terrain-largeur").value = t ? t.largeur : "";
  $("#terrain-profondeur").value = t ? t.profondeur : "";
  $("#terrain-gauche").value = t ? arr(c[0] - t.x, 2) : "";
  $("#terrain-haut").value = t ? arr(c[1] - t.y, 2) : "";
  $("#b-retirer-terrain").disabled = !t;
}
function majTerrain() {
  const v = (id) => +$(id).value || 0;
  const largeur = v("#terrain-largeur"), profondeur = v("#terrain-profondeur");
  if (largeur < 1 || profondeur < 1) return;           // on attend les deux dimensions
  const c = coinMaison();
  memoriser();
  plan.terrain = { x: arr(c[0] - v("#terrain-gauche"), 3), y: arr(c[1] - v("#terrain-haut"), 3), largeur, profondeur };
  rendre(); cadrer();
}

// ---------------------------------------------------------------- descente de garage
function champsDescente() {
  const d = plan.descente, portes = portesPossibles(plan), s = $("#descente-porte");
  s.textContent = "";
  const o0 = document.createElement("option"); o0.value = ""; o0.textContent = portes.length ? "— pas de descente —" : "aucune porte du sous-sol ne donne dehors";
  s.appendChild(o0);
  let choisie = "";
  portes.forEach((p, i) => {
    const o = document.createElement("option"); o.value = String(i);
    o.textContent = `${p.piece || "Sous-sol"} · porte de ${fmt(p.largeur, 2)} m`;
    if (d && Math.hypot(d.x - p.x, d.y - p.y) < 0.05) choisie = String(i);
    s.appendChild(o);
  });
  s.value = choisie;
  $("#descente-largeur").value = d ? d.largeur : "";
  $("#descente-pente").value = d ? d.pente : "";
  $("#descente-palier").value = d ? d.palier : "";
  $("#descente-virage").value = d ? d.virage || "aucun" : "aucun";
  $("#descente-rayon").value = d ? d.rayon || DESCENTE.rayon : "";
  for (const id of ["#descente-largeur", "#descente-pente", "#descente-palier", "#descente-virage", "#b-retirer-descente"]) $(id).disabled = !d;
  $("#descente-rayon").disabled = !d || !d.virage || d.virage === "aucun";
  const ul = $("#descente-alertes"); ul.textContent = "";
  if (!d) { $("#descente-bilan").textContent = ""; return; }
  const pr = profilDescente(d);
  $("#descente-bilan").textContent = `${fmt(pr.denivele, 2)} m à descendre : ${fmt(pr.rampe, 1)} m de rampe + ${fmt(d.palier, 1)} m de plat = `
    + `${fmt(pr.longueur, 1)} m à rouler` + (pr.troncons.some((t) => t.nom === "transition") ? " (avec 2 m à demi-pente aux bouts trop raides)" : "")
    + ` ; elle s'éloigne de ${fmt(eloignement(d), 1)} m du mur.`;
  for (const a of verifierDescente(d, plan.terrain)) {
    const li = document.createElement("li"); li.className = a.niveau; li.textContent = a.texte; ul.appendChild(li);
  }
}
function majDescente() {
  const portes = portesPossibles(plan), i = $("#descente-porte").value;
  memoriser();
  if (i === "") plan.descente = null;
  else {
    const p = portes[+i], d = plan.descente || {};
    const nombre = (id, def, min, max) => { const v = +$(id).value; return v >= min && v <= max ? v : def; };
    const virage = d.pente ? $("#descente-virage").value : "aucun";
    let largeur = d.largeur ? nombre("#descente-largeur", d.largeur, 2, 10) : Math.max(DESCENTE.largeur, arr(p.largeur + 0.5, 2));
    if (virage !== "aucun" && (d.virage || "aucun") === "aucun") largeur = Math.max(largeur, DESCENTE.largeur_virage);   // on vient de choisir un virage
    plan.descente = { x: p.x, y: p.y, dx: p.dx, dy: p.dy, bas: p.bas, largeur,
                      pente: d.pente ? nombre("#descente-pente", d.pente, 3, 30) : DESCENTE.pente,
                      palier: d.pente ? nombre("#descente-palier", d.palier, 0, 20) : DESCENTE.palier,
                      virage, rayon: d.rayon ? nombre("#descente-rayon", d.rayon, 3, 30) : DESCENTE.rayon };
  }
  rendre(); cadrer();
}
// Distance la plus grande entre le mur de la porte et la descente (ce qu'elle prend sur le terrain devant la porte).
function eloignement(d) {
  return Math.max(...empriseDescente(d).map(([x, y]) => (x - d.x) * d.dx + (y - d.y) * d.dy));
}
function rendreDescente() {
  const d = plan.descente, n = niv();
  if (!d || !(Math.abs(n.altitude) < 0.5 || Math.abs(n.altitude - d.bas) < 0.05)) return;
  const pr = profilDescente(d), w = d.largeur / 2, ss = echantillonsDescente(d, pr);
  const pt = (s, k) => { const p = pointDescente(d, s, k); return [p.x, p.y]; };
  const ligne = (k) => ss.map((s) => pt(s, k).join(",")).join(" ");
  const g = el("g", { class: "descente" }, C.fond);
  el("polygon", { points: empriseDescente(d, false).map((q) => q.join(",")).join(" "), class: "descente-sol" }, g);
  for (const k of [-w - DESCENTE.mur / 2, w + DESCENTE.mur / 2]) el("polyline", { points: ligne(k), class: "descente-mur" }, g);   // murs
  for (const t of pr.troncons.slice(1)) {                                                 // changements de pente
    const a = pt(t.debut, -w), b = pt(t.debut, w);
    el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: "descente-trait" }, g);
  }
  // flèche sur l'axe, du haut vers la porte : on descend vers le garage
  const s0 = d.palier + 0.4, s1 = pr.longueur - 0.5;
  if (s1 > s0 + 0.5) {
    const axe = ss.filter((s) => s > s0 && s < s1);
    el("polyline", { points: [s1, ...axe.reverse(), s0].map((s) => pt(s, 0).join(",")).join(" "), class: "descente-fleche" }, g);
    const p = pointDescente(d, s0, 0), f = 0.35, px = -p.hy, py = p.hx;
    el("path", { d: `M ${p.x + (p.hx + px) * f} ${p.y + (p.hy + py) * f} L ${p.x} ${p.y} L ${p.x + (p.hx - px) * f} ${p.y + (p.hy - py) * f}`,
                 class: "descente-fleche" }, g);
  }
  for (const t of pr.troncons) {                                                          // une étiquette par morceau utile
    if (t.fin - t.debut < 3 || t.nom === "transition") continue;
    const m = pt((t.debut + t.fin) / 2, t.nom === "palier" ? 0 : w * 0.45);
    const e = el("text", { x: m[0], y: m[1], class: "descente-texte" }, g);
    e.textContent = t.nom === "palier" ? `Plat ${fmt(t.fin - t.debut, 1)} m`
      : `${t.nom === "virage" ? "Virage" : "Descente"} ${fmt(t.pente, 1)} % · ${fmt(t.fin - t.debut, 1)} m`;
  }
}

// ---------------------------------------------------------------- accrochage
function accrocher(p, sauf) {
  const tol = 12 / pxParMetre();
  let meilleur = null, dmin = tol;
  const sommets = [];
  for (const pc of ici("pieces")) pc.points.forEach((q, i) => { if (!(sauf && sauf.piece === pc.id && sauf.index === i)) sommets.push(q); });
  for (const m of ici("murs")) { if (!(sauf && sauf.mur === m.id)) sommets.push(m.a, m.b); }
  const dessous = niveauDessous();
  if (dessous && $("#voir-dessous").checked) for (const pc of plan.pieces.filter((x) => x.niveau === dessous.id)) sommets.push(...pc.points);
  for (const q of poly) sommets.push(q);
  for (const q of cableEnCours) sommets.push(q);
  for (const q of sommets) {
    const d = distance(p, q);
    if (d < dmin) { dmin = d; meilleur = q; }
  }
  if (meilleur) return [meilleur[0], meilleur[1]];
  if ($("#aimant").checked) return [Math.round(p[0] * 20) / 20, Math.round(p[1] * 20) / 20];
  return [arr(p[0], 3), arr(p[1], 3)];
}
// aligne horizontalement / verticalement sur le point précédent si l'écart est faible
function orthogonal(p, prec) {
  if (!prec) return p;
  const tol = 10 / pxParMetre();
  return [Math.abs(p[0] - prec[0]) < tol ? prec[0] : p[0], Math.abs(p[1] - prec[1]) < tol ? prec[1] : p[1]];
}

function pieceDuPoint(p, idNiveau = niveau) {
  const liste = plan.pieces.filter((x) => (x.niveau || plan.niveaux[0].id) === idNiveau);
  for (let i = liste.length - 1; i >= 0; i--) if (dans(p, liste[i].points)) return liste[i];
  return null;
}
function murLePlusProche(p, tolM) {
  let best = null;
  for (const m of mursFusionnes(planDuNiveau(plan, niveau))) {
    const pr = projeter(p, m.a, m.b);
    if (pr.dist < tolM && (!best || pr.dist < best.pr.dist)) best = { m, pr };
  }
  return best;
}
function ouvertureSur(m, centreP, largeur) {
  const L = distance(m.a, m.b);
  const ux = (m.b[0] - m.a[0]) / L, uy = (m.b[1] - m.a[1]) / L;
  let t = projeter(centreP, m.a, m.b).t * L;
  const w = Math.min(largeur, L);
  t = Math.max(w / 2, Math.min(L - w / 2, t));
  return { x1: arr(m.a[0] + ux * (t - w / 2), 3), y1: arr(m.a[1] + uy * (t - w / 2), 3),
           x2: arr(m.a[0] + ux * (t + w / 2), 3), y2: arr(m.a[1] + uy * (t + w / 2), 3) };
}

// ---------------------------------------------------------------- rendu
function vider(g) { while (g.firstChild) g.removeChild(g.firstChild); }

function rendre() {
  Object.values(C).forEach(vider);
  $("#nom-plan").value = plan.nom;
  const n = niv();
  $("#hauteur").value = plan.hauteur_plafond;
  $("#hauteur-niveau").value = n.hauteur;
  $("#altitude-niveau").value = n.altitude;
  $("#toit-forme").value = plan.toit.forme;
  $("#toit-pente").value = plan.toit.pente;
  $("#toit-annexes").value = plan.toit.annexes === "plat" ? "plat" : "maison";
  $("#isolation").value = plan.isolation || "bonne";
  $("#isolation").disabled = !!plan.parois;
  $("#isolation").title = plan.parois ? "Remplacé par l'isolation détaillée des parois" : "";
  $("#climat").value = plan.climat || "froid";
  rendreIsolation();
  $("#latitude").value = plan.latitude || 46.5;
  champsTerrain();
  champsDescente();
  rendreNiveaux();
  // fond de plan (au rez-de-chaussée seulement si plusieurs niveaux ? on le garde visible partout)
  if (plan.fond) {
    const f = plan.fond;
    el("image", { href: f.donnees, x: f.x, y: f.y, width: f.largeur * f.echelle, height: f.hauteur * f.echelle,
                  opacity: f.opacite ?? 0.6, preserveAspectRatio: "none", "data-type": "fond" }, C.fond);
  }
  // terrain : sur le niveau au sol seulement
  if (plan.terrain && Math.abs(n.altitude) < 0.5) {
    const t = plan.terrain;
    el("rect", { x: t.x, y: t.y, width: t.largeur, height: t.profondeur, class: "terrain" }, C.fond);
    const e = el("text", { x: t.x + t.largeur / 2, y: t.y - 0.35, class: "terrain-texte" }, C.fond);
    e.textContent = `Terrain ${fmt(t.largeur, 1)} × ${fmt(t.profondeur, 1)} m · ${fmt(t.largeur * t.profondeur, 0)} m²`;
  }
  rendreDescente();
  // niveau du dessous en transparence
  const dessous = niveauDessous();
  if (dessous && $("#voir-dessous").checked) {
    const g = el("g", { class: "fantome" }, C.dessous);
    for (const p of plan.pieces.filter((x) => x.niveau === dessous.id)) {
      el("polygon", { points: p.points.map((q) => q.join(",")).join(" "), class: "piece-mur" }, g);
      const [cx, cy] = centre(p.points);
      const t = el("text", { x: cx, y: cy, class: "piece-surface" }, g); t.textContent = p.nom;
    }
    for (const m of plan.murs.filter((x) => x.niveau === dessous.id))
      el("line", { x1: m.a[0], y1: m.a[1], x2: m.b[0], y2: m.b[1], class: "mur-libre", "stroke-width": m.epaisseur || 0.2 }, g);
  }
  const pieces = ici("pieces"), zonage = $("#voir-zonage").checked;
  for (const p of pieces) {
    const choisi = estSel("piece", p.id);
    el("polygon", { points: p.points.map((q) => q.join(",")).join(" "), class: "piece-sol" + (choisi ? " sel" : "") + (zonage ? ` zone-${zoneDe(p)}` : ""),
                    "data-type": "piece", "data-id": p.id }, C.pieces);
    const [cx, cy] = centre(p.points);
    const t = el("text", { x: cx, y: cy - 0.05, class: "piece-nom" }, C.etiquettes); t.textContent = p.nom;
    const s = el("text", { x: cx, y: cy + 0.27, class: "piece-surface" }, C.etiquettes);
    const reel = aire(p.points);
    if (p.surface_fixe && Math.abs(reel - p.surface_fixe) > 0.05) {
      s.textContent = `🔒 ${fmt(reel, 1)} / ${fmt(p.surface_fixe, 1)} m²`; s.classList.add("ecart");
    } else s.textContent = `${p.surface_fixe ? "🔒 " : ""}${fmt(reel, 1)} m²`;
    if (p.plancher_chauffant) s.textContent += " · ♨";
    if (zonage) for (const x of [t, s]) x.classList.add("sur-zone");
    if (zonage) el("text", { x: cx, y: cy + 0.53, class: "piece-surface piece-zone sur-zone" }, C.etiquettes).textContent = ZONES[zoneDe(p)].court;
  }
  if ($("#voir-meubles").checked) for (const m of ici("meubles")) rendreMeuble(m);
  for (const p of pieces) {
    const choisi = estSel("piece", p.id);
    el("polygon", { points: p.points.map((q) => q.join(",")).join(" "), class: "piece-mur" + (choisi ? " sel" : ""),
                    "data-type": "piece", "data-id": p.id, "pointer-events": "stroke" }, C.murs);
  }
  for (const m of ici("murs")) {
    const choisi = estSel("mur", m.id);
    el("line", { x1: m.a[0], y1: m.a[1], x2: m.b[0], y2: m.b[1], class: "mur-libre" + (choisi ? " sel" : ""),
                 "stroke-width": m.epaisseur || 0.2, "data-type": "mur", "data-id": m.id }, C.murs);
  }
  for (const o of ici("ouvertures")) rendreOuverture(o);
  if ($("#cotes").checked) rendreCotes();
  if (sel && sel.type === "piece") {
    const p = plan.pieces.find((x) => x.id === sel.id);
    if (p) p.points.forEach((q, i) => el("circle", { cx: q[0], cy: q[1], r: 7 / pxParMetre(), class: "poignee",
                                                       "data-type": "sommet", "data-id": p.id, "data-index": i }, C.temp));
    if (p) p.points.forEach((q, i) => {
      const r = p.points[(i + 1) % p.points.length], L = distance(q, r);
      if (L < 0.4) return;
      const vertical = Math.abs(q[0] - r[0]) < 1e-6, horizontal = Math.abs(q[1] - r[1]) < 1e-6;
      const t = el("rect", { x: (q[0] + r[0]) / 2 - 6 / pxParMetre(), y: (q[1] + r[1]) / 2 - 6 / pxParMetre(),
                             width: 12 / pxParMetre(), height: 12 / pxParMetre(), rx: 2 / pxParMetre(),
                             class: "poignee poignee-bord" + (vertical ? " ew" : horizontal ? " ns" : ""),
                             "data-type": "arete", "data-id": p.id, "data-index": i }, C.temp);
      el("title", {}, t).textContent = lies() ? "Tirer ce mur : les pièces collées suivent (Alt = cette pièce seule)" : "Tirer ce côté";
    });
  }
  if (sel && sel.type === "mur") {
    const m = plan.murs.find((x) => x.id === sel.id);
    if (m) ["a", "b"].forEach((k) => el("circle", { cx: m[k][0], cy: m[k][1], r: 7 / pxParMetre(), class: "poignee",
                                                     "data-type": "bout", "data-id": m.id, "data-bout": k }, C.temp));
  }
  // câbles et commandes d'éclairage
  if ($("#voir-cables").checked) {
    for (const c of ici("cables")) rendreCable(c);
    for (const s of ici("symboles").filter((x) => x.genre === "interrupteur" && (x.commande || []).length)) {
      for (const id of s.commande) {
        const l = plan.symboles.find((x) => x.id === id && surNiveau(x));
        if (l) el("line", { x1: s.x, y1: s.y, x2: l.x, y2: l.y, class: "commande" }, C.cables);
      }
    }
  }
  // symboles
  for (const s of ici("symboles")) {
    const cat = PAR_GENRE[s.genre] || { famille: "repere" };
    if (s.genre === "escalier") { rendreEscalier(s); continue; }
    if (s.genre === "trappe") { rendreTrappe(s); continue; }
    if (s.genre === "champ_pv") { rendreChampPV(s); continue; }
    if (s.genre === "nord") { rendreNord(s); continue; }
    const g = el("g", { class: "symbole" + (s.a_placer ? " a-placer" : "") + (estSel("symbole", s.id) ? " sel" : "")
                        + (liaison && (liaisonSwitch().commande || []).includes(s.id) ? " sel" : ""),
                        transform: `translate(${s.x},${s.y})`, "data-type": "symbole", "data-id": s.id }, C.symboles);
    const t = el("title", {}, g);
    t.textContent = (cat.nom || s.genre) + (s.circuit ? ` – circuit « ${s.circuit} »` : "") + (s.a_placer ? " (à placer, venu d'Ostal Tableau)" : "");
    dessiner(g, s.genre, cat.famille);
    if (s.circuit) { const c = el("text", { x: 0, y: -0.17, class: "sym-circuit" }, g); c.textContent = s.circuit; }
  }
  // trappes du niveau du dessous : leur arrivée sur ce niveau (non sélectionnable)
  const nivBas = niveauDessous();
  if (nivBas) for (const s of plan.symboles.filter((x) => x.genre === "trappe" && x.niveau === nivBas.id)) rendreTrappe(s, nivBas.nom);
  // pièces qui se chevauchent : en rouge
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    if (!chevauchement(pieces[i].points, pieces[j].points) && !chevauchement(pieces[j].points, pieces[i].points)) continue;
    for (const q of [pieces[i], pieces[j]]) el("polygon", { points: q.points.map((x) => x.join(",")).join(" "), class: "chevauche" }, C.acces);
  }
  rendreAcces();
  rendreVolumes();
  rendreJeux();
  rendreListePieces();
  $("#zonage-bilan").hidden = !zonage;
  $("#zonage-bilan").innerHTML = zonage ? (plan.pieces.length ? tableauxZones(bilanZones(plan)) : "Aucune pièce sur le plan.") : "";
  rendreProprietes();
  $("#b-annuler").disabled = !histo.length;
  $("#b-retablir").disabled = !futur.length;
  if (vue3d) vue3d.mettreAJour(plan, niveau);
}

function rendreAcces() {
  const liste = $("#acces-liste");
  liste.innerHTML = "";
  $("#acces").checked = !!plan.accessible;
  if (!plan.accessible) return;
  const acces = verifierAcces(plan, niveau, PAR_MEUBLE);
  const cercles = acces.cercles, resultats = [...acces.resultats, ...verifierHauteurs(plan, niveau, PAR_GENRE)];
  for (const c of cercles) {
    el("circle", { cx: c.centre[0], cy: c.centre[1], r: ACCES.rotation / 2, class: "acces-cercle" }, C.acces);
    const t = el("text", { x: c.centre[0], y: c.centre[1], class: "acces-texte" }, C.acces); t.textContent = "♿ Ø 1,50";
  }
  const nbAlertes = {};
  for (const r of resultats.filter((x) => x.alerte && x.piece)) {
    const p = plan.pieces.find((x) => x.id === r.piece);
    if (!p) continue;
    const [cx, cy] = centre(p.points);
    const n = nbAlertes[p.id] = (nbAlertes[p.id] || 0) + 1;
    const t = el("text", { x: cx, y: cy + 0.35 + 0.22 * n, class: "acces-alerte" }, C.etiquettes); t.textContent = "⚠ " + r.alerte;
  }
  for (const r of resultats.filter((x) => x.etat !== "ok")) {
    const classe = r.etat === "probleme" ? "acces-probleme" : "acces-attention";
    if (r.point) el("circle", { cx: r.point[0], cy: r.point[1], r: r.etat === "probleme" ? 0.22 : 0.14, class: classe }, C.acces);
    if (r.piece) {
      const p = plan.pieces.find((x) => x.id === r.piece);
      if (p) el("polygon", { points: p.points.map((q) => q.join(",")).join(" "), class: classe }, C.acces);
    }
  }
  const nbP = resultats.filter((x) => x.etat === "probleme").length, nbA = resultats.filter((x) => x.etat === "attention").length;
  const bilan = document.createElement("p"); bilan.className = "bilan";
  bilan.textContent = !resultats.length ? "Rien à vérifier sur ce niveau pour l'instant."
    : nbP || nbA ? `${nbP} point(s) bloquant(s), ${nbA} conseil(s)` : "Tout est bon sur ce niveau 👍";
  liste.appendChild(bilan);
  const ul = document.createElement("ul");
  const ordre = { probleme: 0, attention: 1, ok: 2 };
  for (const r of resultats.slice().sort((a, b) => ordre[a.etat] - ordre[b.etat])) {
    const li = document.createElement("li");
    li.textContent = `${{ probleme: "❌", attention: "⚠️", ok: "✅" }[r.etat]} ${r.sujet} : ${r.texte}`;
    if (r.piece || r.point) {
      li.className = "cliquable";
      li.title = "Montrer sur le plan";
      li.addEventListener("click", () => {
        const c = r.point || centre(plan.pieces.find((x) => x.id === r.piece).points);
        vb.x = c[0] - vb.w / 2; vb.y = c[1] - vb.h / 2; appliquerVue();
        if (r.piece) { sel = { type: "piece", id: r.piece }; multi = []; rendre(); }
      });
    }
    ul.appendChild(li);
  }
  liste.appendChild(ul);
}

// Volumes de la salle de bain (NF C 15-100) : zones dessinées autour des baignoires et douches, symboles mal placés signalés.
function rendreJeux() {
  const bloc = $("#bloc-jeux"), liste = $("#jeux-liste");
  const resultats = verifierJeux(plan, niveau, PAR_MEUBLE);
  const presents = (plan.meubles || []).some((m) => (PAR_MEUBLE[m.genre] || {}).jeu);
  bloc.hidden = !presents;
  liste.innerHTML = "";
  if (!presents) return;
  for (const r of resultats.filter((x) => x.etat !== "ok" && x.point))
    el("circle", { cx: r.point[0], cy: r.point[1], r: r.etat === "probleme" ? 0.22 : 0.14, class: r.etat === "probleme" ? "acces-probleme" : "acces-attention" }, C.acces);
  const nbP = resultats.filter((x) => x.etat === "probleme").length, nbA = resultats.filter((x) => x.etat === "attention").length;
  const bilan = document.createElement("p"); bilan.className = "bilan";
  bilan.textContent = !resultats.length ? "Aucun élément de jeu sur ce niveau." : nbP || nbA ? `${nbP} point(s) bloquant(s), ${nbA} conseil(s)` : "Tout est bon sur ce niveau 👍";
  liste.appendChild(bilan);
  const ul = document.createElement("ul");
  const ordre = { probleme: 0, attention: 1, ok: 2 };
  for (const r of resultats.slice().sort((a, b) => ordre[a.etat] - ordre[b.etat])) {
    const li = document.createElement("li");
    li.textContent = `${{ probleme: "❌", attention: "⚠️", ok: "✅" }[r.etat]} ${r.sujet} : ${r.texte}`;
    if (r.point) {
      li.className = "cliquable"; li.title = "Montrer sur le plan";
      li.addEventListener("click", () => { vb.x = r.point[0] - vb.w / 2; vb.y = r.point[1] - vb.h / 2; appliquerVue(); });
    }
    ul.appendChild(li);
  }
  liste.appendChild(ul);
}

function rendreVolumes() {
  const liste = $("#volumes-liste");
  liste.innerHTML = "";
  $("#volumes").checked = plan.volumes_sdb !== false;
  if (plan.volumes_sdb === false) return;
  const { zones, resultats } = verifierVolumes(plan, niveau, PAR_GENRE, (p) => pieceDuPoint(p));
  for (const z of zones) {
    const m = z.meuble, clip = "clip-" + m.id;
    const g = el("g", { class: "volumes" }, C.acces);
    if (z.piece) {
      const cp = el("clipPath", { id: clip }, g);
      el("polygon", { points: z.piece.points.map((q) => q.join(",")).join(" ") }, cp);
      g.setAttribute("clip-path", `url(#${clip})`);
    }
    if (z.sansReceveur) {
      el("circle", { cx: z.eau[0], cy: z.eau[1], r: VOLUMES.rayon_sans_receveur + VOLUMES.volume2, class: "volume2" }, g);
      el("circle", { cx: z.eau[0], cy: z.eau[1], r: VOLUMES.rayon_sans_receveur, class: "volume1" }, g);
    } else {
      const v2 = VOLUMES.volume2;
      el("rect", { x: m.x - m.largeur / 2 - v2, y: m.y - m.profondeur / 2 - v2, width: m.largeur + 2 * v2, height: m.profondeur + 2 * v2, rx: v2,
                   transform: `rotate(${m.angle || 0} ${m.x} ${m.y})`, class: "volume2" }, g);
      el("rect", { x: m.x - m.largeur / 2, y: m.y - m.profondeur / 2, width: m.largeur, height: m.profondeur,
                   transform: `rotate(${m.angle || 0} ${m.x} ${m.y})`, class: "volume1" }, g);
    }
  }
  for (const r of resultats)
    el("circle", { cx: r.point[0], cy: r.point[1], r: r.etat === "probleme" ? 0.22 : 0.14, class: r.etat === "probleme" ? "acces-probleme" : "acces-attention" }, C.acces);
  const bilan = document.createElement("p"); bilan.className = "bilan";
  const nbP = resultats.filter((x) => x.etat === "probleme").length;
  bilan.textContent = !zones.length ? "Aucune baignoire ni douche sur ce niveau (Meubles et équipements)."
    : resultats.length ? `${nbP} élément(s) interdit(s), ${resultats.length - nbP} précaution(s)` : "Rien de mal placé dans les volumes de ce niveau 👍";
  liste.appendChild(bilan);
  const ul = document.createElement("ul");
  for (const r of resultats.slice().sort((a, b) => (a.etat === "probleme" ? 0 : 1) - (b.etat === "probleme" ? 0 : 1))) {
    const li = document.createElement("li");
    li.textContent = `${r.etat === "probleme" ? "❌" : "⚠️"} ${r.sujet} : ${r.texte}`;
    li.className = "cliquable"; li.title = "Montrer sur le plan";
    li.addEventListener("click", () => { vb.x = r.point[0] - vb.w / 2; vb.y = r.point[1] - vb.h / 2; appliquerVue(); sel = { type: "symbole", id: r.id }; multi = []; rendre(); });
    ul.appendChild(li);
  }
  liste.appendChild(ul);
}

function rendreNiveaux() {
  const z = $("#onglets-niveaux");
  z.innerHTML = "";
  for (const n of plan.niveaux.slice().sort((a, b) => b.altitude - a.altitude)) {
    const b = document.createElement("button");
    b.textContent = n.nom;
    b.title = `Altitude ${fmt(n.altitude)} m · hauteur ${fmt(n.hauteur)} m`;
    if (n.id === niveau) b.className = "niveau-actif";
    b.addEventListener("click", () => { niveau = n.id; sel = null; multi = []; choisirOutil("selection"); rendre(); });
    z.appendChild(b);
  }
  $("#b-niveau-suppr").disabled = plan.niveaux.length < 2;
}

function rendreMeuble(m) {
  const cat = PAR_MEUBLE[m.genre] || { nom: m.genre, couleur: "#ccc" };
  const choisi = estSel("meuble", m.id);
  const g = el("g", { class: "meuble" + (choisi ? " sel" : ""), transform: `translate(${m.x},${m.y}) rotate(${m.angle || 0})`,
                      "data-type": "meuble", "data-id": m.id }, C.meubles);
  const w = m.largeur, d = m.profondeur;
  el("rect", { class: "corps", x: -w / 2, y: -d / 2, width: w, height: d, rx: 0.03, fill: cat.couleur, "fill-opacity": 0.55 }, g);
  // petits détails pour reconnaître le meuble
  if (m.genre.startsWith("lit")) {
    el("rect", { class: "detail", x: -w / 2 + 0.08, y: -d / 2 + 0.08, width: w - 0.16, height: 0.3, rx: 0.05 }, g);
    el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + 0.5, x2: w / 2, y2: -d / 2 + 0.5 }, g);
  } else if (m.genre === "baignoire" || m.genre === "lavabo" || m.genre === "evier") {
    el("rect", { class: "detail", x: -w / 2 + 0.08, y: -d / 2 + 0.08, width: w - 0.16, height: d - 0.16, rx: 0.15 }, g);
  } else if (m.genre === "douche_italienne") {          // plain-pied : pente vers le siphon, sans rebord
    el("rect", { class: "detail", x: -w / 2 + 0.05, y: -d / 2 + 0.05, width: w - 0.1, height: d - 0.1, "stroke-dasharray": "0.06 0.04" }, g);
    el("circle", { class: "detail", cx: 0, cy: d / 2 - 0.18, r: 0.06 }, g);
  } else if (m.genre === "lave_mains" || m.genre === "evier_atelier") {
    el("rect", { class: "detail", x: -w / 2 + 0.05, y: -d / 2 + 0.05, width: w - 0.1, height: d - 0.1, rx: 0.08 }, g);
  } else if (m.genre === "douche") {
    el("line", { class: "detail", x1: -w / 2, y1: -d / 2, x2: w / 2, y2: d / 2 }, g);
    el("line", { class: "detail", x1: -w / 2, y1: d / 2, x2: w / 2, y2: -d / 2 }, g);
  } else if (m.genre === "wc") {
    el("ellipse", { class: "detail", cx: 0, cy: 0.08, rx: w / 2 - 0.05, ry: d / 2 - 0.15 }, g);
  } else if (m.genre === "canape") {
    el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + 0.25, x2: w / 2, y2: -d / 2 + 0.25 }, g);
  } else if (m.genre === "siege_douche") {              // charnière contre le mur (en haut), pieds d'appui à l'avant
    el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + 0.04, x2: w / 2, y2: -d / 2 + 0.04 }, g);
    for (const dx of [-1, 1]) el("circle", { class: "detail", cx: dx * (w / 2 - 0.06), cy: d / 2 - 0.06, r: 0.025 }, g);
  } else if (m.genre === "tapis_course" || m.genre === "tapis_course_adapte") {   // bande de course, console à l'avant (haut)
    el("rect", { class: "detail", x: -w / 2 + 0.12, y: -d / 2 + 0.35, width: w - 0.24, height: d - 0.45, fill: "none" }, g);
    el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + 0.2, x2: w / 2, y2: -d / 2 + 0.2 }, g);
  } else if (m.genre === "tapis_sol") {
    g.querySelector("rect.corps").setAttribute("stroke-dasharray", "0.06 0.04");
    g.querySelector("rect.corps").setAttribute("fill-opacity", 0.25);
  } else if (m.genre === "rack_pneus") {                // pneus vus de dessus : rangées de rectangles
    for (let i = 0; i < 4; i++) el("rect", { class: "detail", x: -w / 2 + 0.05 + i * (w - 0.1) / 4, y: -d / 2 + 0.05, width: (w - 0.1) / 4 - 0.03, height: d - 0.1, fill: "none" }, g);
  } else if (m.genre === "armoire_produits") {          // pictogramme danger au centre
    el("polygon", { class: "detail", points: `0,-0.15 0.14,0.1 -0.14,0.1`, fill: "none" }, g);
  } else if (m.genre === "pont_2_colonnes") {          // deux colonnes aux extrémités, bras en tirets vers l'avant et l'arrière
    for (const sx of [-1, 1]) {
      el("rect", { class: "detail", x: sx * (w / 2) - (sx > 0 ? 0.35 : 0), y: -d / 2, width: 0.35, height: d, fill: "#7a1f15" }, g);
      for (const sy of [-1, 1]) el("line", { class: "detail", x1: sx * (w / 2 - 0.35), y1: 0, x2: sx * (w / 2 - 1.1), y2: sy * 1.0,
                                              "stroke-dasharray": "0.08 0.05" }, g);
    }
  } else if (m.genre === "table_dessin") {              // plateau incliné : bord haut côté mur
    el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + 0.08, x2: w / 2, y2: -d / 2 + 0.08 }, g);
  } else if (m.genre === "meuble_tiroirs") {            // façades de tiroirs
    for (let i = 1; i < 4; i++) el("line", { class: "detail", x1: -w / 2 + (w * i) / 4, y1: -d / 2, x2: -w / 2 + (w * i) / 4, y2: d / 2 }, g);
  } else if (m.genre === "table_extensible") {          // rallonges dépliées en tirets, moitié de chaque côté
    const r = (typeof m.allonge === "number" ? m.allonge : cat.allonge || 0) / 2;
    for (const sx of [-1, 1]) el("rect", { class: "detail", x: sx < 0 ? -w / 2 - r : w / 2, y: -d / 2, width: r, height: d,
                                           fill: "none", "stroke-dasharray": "0.08 0.05" }, g);
  } else if (m.genre === "meuble_haut_motorise" || m.genre === "meuble_haut_panier") {   // au mur, en hauteur
    g.querySelector("rect.corps").setAttribute("stroke-dasharray", "0.06 0.04");
    g.querySelector("rect.corps").setAttribute("fill-opacity", 0.35);
    if (m.genre === "meuble_haut_motorise") el("polyline", { class: "detail", points: `-0.08,-0.04 0,0.06 0.08,-0.04` }, g);
  } else if (m.genre === "plan_reglable") {             // flèches haut/bas au centre
    el("line", { class: "detail", x1: 0, y1: -0.15, x2: 0, y2: 0.15 }, g);
    el("polyline", { class: "detail", points: `-0.07,-0.08 0,-0.15 0.07,-0.08` }, g);
    el("polyline", { class: "detail", points: `-0.07,0.08 0,0.15 0.07,0.08` }, g);
  } else if (m.genre === "tapis_entree") {             // encastré : contour en tirets, stries
    g.querySelector("rect.corps").setAttribute("stroke-dasharray", "0.05 0.04");
    for (let i = 1; i < 6; i++) el("line", { class: "detail", x1: -w / 2 + (w * i) / 6, y1: -d / 2, x2: -w / 2 + (w * i) / 6, y2: d / 2 }, g);
  } else if (m.genre === "etageres") {                 // tablettes vues de dessus
    for (let i = 1; i < 3; i++) el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + (d * i) / 3, x2: w / 2, y2: -d / 2 + (d * i) / 3 }, g);
  } else if (m.genre === "etendoir_plafond") {         // au plafond : contour en tirets et ses barres
    g.querySelector("rect.corps").setAttribute("stroke-dasharray", "0.1 0.06");
    g.querySelector("rect.corps").setAttribute("fill-opacity", 0.2);
    for (let i = 1; i < 5; i++) el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + (d * i) / 5, x2: w / 2, y2: -d / 2 + (d * i) / 5 }, g);
  } else if (m.genre === "renfort_mural") {
    g.querySelector("rect.corps").setAttribute("stroke-dasharray", "0.08 0.05");
  } else if (m.genre === "plateforme_jeu") {           // muret sur trois côtés, avant (bas) ouvert pour l'escalier et le toboggan
    const e = 0.1;
    el("polyline", { class: "detail", points: `${-w / 2 + e},${d / 2} ${-w / 2 + e},${-d / 2 + e} ${w / 2 - e},${-d / 2 + e} ${w / 2 - e},${d / 2}` }, g);
  } else if (m.genre === "escalier_jeu") {             // marches, côté haut en haut
    for (let i = 1; i < 3; i++) el("line", { class: "detail", x1: -w / 2, y1: -d / 2 + (d * i) / 3, x2: w / 2, y2: -d / 2 + (d * i) / 3 }, g);
  } else if (m.genre === "toboggan_jeu") {             // rebords + flèche de la descente (du haut vers le bas)
    for (const dx of [-1, 1]) el("line", { class: "detail", x1: dx * (w / 2 - 0.06), y1: -d / 2, x2: dx * (w / 2 - 0.06), y2: d / 2 }, g);
    el("polyline", { class: "detail", points: `-0.12,${d / 2 - 0.3} 0,${d / 2 - 0.12} 0.12,${d / 2 - 0.3}` }, g);
    el("line", { class: "detail", x1: 0, y1: -d / 2 + 0.15, x2: 0, y2: d / 2 - 0.12 }, g);
  } else if (m.genre === "tapis_jeu" || m.genre === "cabane_toile") {
    g.querySelector("rect.corps").setAttribute("stroke-dasharray", m.genre === "tapis_jeu" ? "0.05 0.05" : "0.12 0.06");
    if (m.genre === "tapis_jeu") g.querySelector("rect.corps").setAttribute("fill-opacity", 0.25);
  }
  if (Math.min(w, d) >= 0.4) { const t = el("text", { x: 0, y: 0.05 }, g); t.textContent = cat.nom.split(" (")[0]; }
  else if (cat.aide) { const t = el("text", { x: 0, y: d / 2 + 0.14 }, g); t.textContent = cat.nom.split(" (")[0]; }
}

function rendreEscalier(s) {
  const choisi = estSel("symbole", s.id);
  const w = s.largeur || 0.9, l = s.longueur || 3;
  const g = el("g", { class: "escalier" + (choisi ? " sel" : ""), transform: `translate(${s.x},${s.y}) rotate(${s.angle || 0})`,
                      "data-type": "symbole", "data-id": s.id }, C.symboles);
  el("rect", { class: "corps", x: -w / 2, y: -l / 2, width: w, height: l }, g);
  const marches = Math.max(3, Math.round(l / 0.25));
  for (let i = 1; i < marches; i++) el("line", { x1: -w / 2, y1: -l / 2 + i * l / marches, x2: w / 2, y2: -l / 2 + i * l / marches }, g);
  el("line", { x1: 0, y1: l / 2 - 0.1, x2: 0, y2: -l / 2 + 0.2 }, g);
  el("path", { d: `M ${-0.1} ${-l / 2 + 0.35} L 0 ${-l / 2 + 0.15} L 0.1 ${-l / 2 + 0.35}`, fill: "none", stroke: "#555", "stroke-width": 0.02 }, g);
  const t = el("text", { x: 0, y: l / 2 + 0.2 }, g); t.textContent = "Escalier ↑";
}

// Trappe au plafond (échelle escamotable) : posée sur le niveau où elle s'ouvre, vers le niveau du dessus.
// depuis = nom du niveau du dessous quand on dessine son arrivée (pointillés, non sélectionnable).
function rendreTrappe(s, depuis) {
  const choisi = !depuis && estSel("symbole", s.id);
  const w = s.largeur || 0.7, l = s.longueur || 1.2;
  const attrs = { class: "trappe" + (depuis ? " arrivee" : "") + (choisi ? " sel" : ""),
                  transform: `translate(${s.x},${s.y}) rotate(${s.angle || 0})` };
  if (!depuis) Object.assign(attrs, { "data-type": "symbole", "data-id": s.id });
  const g = el("g", attrs, C.symboles);
  el("title", {}, g).textContent = depuis ? `Arrivée de la trappe (depuis ${depuis})`
                                         : "Trappe de combles avec échelle escamotable (au plafond)";
  el("rect", { class: "corps", x: -w / 2, y: -l / 2, width: w, height: l }, g);
  el("line", { x1: -w / 2, y1: -l / 2, x2: w / 2, y2: l / 2 }, g);
  el("line", { x1: -w / 2, y1: l / 2, x2: w / 2, y2: -l / 2 }, g);
  const t = el("text", { x: 0, y: l / 2 + 0.2 }, g); t.textContent = depuis ? "Trappe ↓" : "Trappe ↑";
}

// Champ de panneaux solaires : rectangle à l'échelle, une case par panneau ; le bas du rectangle (côté gouttière)
// regarde le sud quand l'orientation vaut 0 et que la flèche du nord pointe vers le haut du plan.
function rendreChampPV(s) {
  const w = s.longueur || 5.65, l = s.largeur || 5.16;
  const pv = panneauxPV(s);
  const g = el("g", { class: "champ-pv" + (estSel("symbole", s.id) ? " sel" : ""), transform: `translate(${s.x},${s.y}) rotate(${s.angle || 0})`,
                      "data-type": "symbole", "data-id": s.id }, C.symboles);
  el("title", {}, g).textContent = `Panneaux solaires : ${pv.nombre} panneaux, ${fmt(pv.kwc, 1)} kWc`;
  el("rect", { class: "corps", x: -w / 2, y: -l / 2, width: w, height: l }, g);
  const x0 = -pv.colonnes * PANNEAU_PV.largeur / 2, y0 = -pv.rangees * PANNEAU_PV.hauteur / 2;
  for (let r = 0; r < pv.rangees; r++) for (let c = 0; c < pv.colonnes; c++)
    el("rect", { class: "panneau", x: x0 + c * PANNEAU_PV.largeur + 0.02, y: y0 + r * PANNEAU_PV.hauteur + 0.02,
                 width: PANNEAU_PV.largeur - 0.04, height: PANNEAU_PV.hauteur - 0.04 }, g);
  // libellé hors du groupe tourné : toujours lisible, sous le champ
  const a = (s.angle || 0) * Math.PI / 180, r = Math.abs(w * Math.sin(a)) / 2 + Math.abs(l * Math.cos(a)) / 2;
  const t = el("text", { class: "champ-pv-libelle", x: s.x, y: s.y + r + 0.3 }, C.symboles);
  t.textContent = `☀ ${pv.nombre} panneaux · ${fmt(pv.kwc, 1)} kWc`;
}

function rendreNord(s) {
  const g = el("g", { class: "symbole nord" + (estSel("symbole", s.id) ? " sel" : ""), transform: `translate(${s.x},${s.y}) rotate(${s.angle || 0}) scale(2)`,
                      "data-type": "symbole", "data-id": s.id }, C.symboles);
  el("title", {}, g).textContent = "Nord";
  dessiner(g, "nord", "repere");
}

function rendreCable(c) {
  if (!c.points || c.points.length < 2) return;
  const choisi = estSel("cable", c.id);
  const pts = c.points.map((q) => q.join(",")).join(" ");
  el("polyline", { points: pts, class: "cable-zone", "data-type": "cable", "data-id": c.id }, C.cables);
  el("polyline", { points: pts, class: "cable" + (choisi ? " sel" : ""), "data-type": "cable", "data-id": c.id }, C.cables);
  const fin = c.points[c.points.length - 1];
  const t = el("text", { x: fin[0] + 0.12, y: fin[1] - 0.12, class: "cable-texte" }, C.cables);
  t.textContent = `${fmt(longueurChemin(c.points), 1)} m` + (c.cible && c.cible.type === "circuit" ? ` · ${c.cible.nom}` : "");
}

function rendreOuverture(o) {
  const a = [o.x1, o.y1], b = [o.x2, o.y2];
  const L = distance(a, b) || 0.01;
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux;
  const choisi = estSel("ouverture", o.id);
  const g = el("g", { class: "ouverture" + (choisi ? " sel" : ""), "data-type": "ouverture", "data-id": o.id }, C.ouvertures);
  const e = 0.11;
  el("polygon", { points: [[a[0] + nx * e, a[1] + ny * e], [b[0] + nx * e, b[1] + ny * e], [b[0] - nx * e, b[1] - ny * e],
                           [a[0] - nx * e, a[1] - ny * e]].map((q) => q.join(",")).join(" "), class: "ouverture-trou",
                  "data-type": "ouverture", "data-id": o.id }, g);
  if (o.genre === "baie" && o.mode === "pliante") {
    // baie pliante en accordéon : vantaux d'environ 1 m repliés en zigzag, seuil plat
    const n = Math.max(2, Math.round(L / 1.0)), att = { class: "fenetre", "data-type": "ouverture", "data-id": o.id };
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * L, k = (i % 2 ? 1 : -1) * 0.06;
      pts.push(`${a[0] + ux * t + nx * k},${a[1] + uy * t + ny * k}`);
    }
    el("polyline", { points: pts.join(" "), fill: "none", ...att }, g);
    for (const p of [a, b]) el("line", { x1: p[0] - nx * 0.08, y1: p[1] - ny * 0.08, x2: p[0] + nx * 0.08, y2: p[1] + ny * 0.08, ...att }, g);
  } else if (o.genre === "baie") {
    // baie coulissante : deux vantaux qui se chevauchent au milieu
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const att = { class: "fenetre", "data-type": "ouverture", "data-id": o.id };
    const seg = (p, q, k) => el("line", { x1: p[0] + nx * k, y1: p[1] + ny * k, x2: q[0] + nx * k, y2: q[1] + ny * k, ...att }, g);
    seg(a, [m[0] + ux * 0.08, m[1] + uy * 0.08], -0.035);
    seg([m[0] - ux * 0.08, m[1] - uy * 0.08], b, 0.035);
    for (const p of [a, b]) el("line", { x1: p[0] - nx * 0.08, y1: p[1] - ny * 0.08, x2: p[0] + nx * 0.08, y2: p[1] + ny * 0.08, ...att }, g);
  } else if (o.genre === "fenetre") {
    for (const k of [-0.035, 0.035]) el("line", { x1: a[0] + nx * k, y1: a[1] + ny * k, x2: b[0] + nx * k, y2: b[1] + ny * k,
                                                  class: "fenetre", "data-type": "ouverture", "data-id": o.id }, g);
  } else if (o.mode === "passage") {
    // passage sans porte : seulement le trou dans le mur, bords marqués
    for (const p of [a, b]) el("line", { x1: p[0] - nx * 0.11, y1: p[1] - ny * 0.11, x2: p[0] + nx * 0.11, y2: p[1] + ny * 0.11,
                                         class: "porte-battant", "data-type": "ouverture", "data-id": o.id }, g);
  } else if (o.mode === "sectionnelle") {
    // porte de garage sectionnelle : le tablier monte et se range sous le plafond, rails en pointillés dans le garage
    const sens = o.sens === -1 ? -1 : 1, prof = Math.min(2.6, L);
    el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: "porte-coulissante", "data-type": "ouverture", "data-id": o.id }, g);
    for (const p of [a, b]) el("line", { x1: p[0], y1: p[1], x2: p[0] + nx * prof * sens, y2: p[1] + ny * prof * sens, class: "porte-rail" }, g);
  } else if (o.mode === "coulissante") {
    // porte coulissante : le vantail glisse le long du mur, du côté choisi (« sens »)
    const sens = o.sens === -1 ? -1 : 1, k = 0.07 * sens;
    el("line", { x1: a[0] + nx * k, y1: a[1] + ny * k, x2: b[0] + nx * k, y2: b[1] + ny * k, class: "porte-coulissante",
                 "data-type": "ouverture", "data-id": o.id }, g);
    const m = [(a[0] + b[0]) / 2 + nx * k * 2.2, (a[1] + b[1]) / 2 + ny * k * 2.2], f = Math.min(0.25, L / 4);
    el("path", { d: `M ${m[0] - ux * f} ${m[1] - uy * f} L ${m[0] + ux * f} ${m[1] + uy * f} M ${m[0] + ux * f - (ux + nx) * 0.06} ${m[1] + uy * f - (uy + ny) * 0.06} L ${m[0] + ux * f} ${m[1] + uy * f} L ${m[0] + ux * f - (ux - nx) * 0.06} ${m[1] + uy * f - (uy - ny) * 0.06}`,
                 class: "porte-arc" }, g);
  } else {
    const sens = o.sens === -1 ? -1 : 1;
    const bout = [a[0] + nx * L * sens, a[1] + ny * L * sens];
    el("line", { x1: a[0], y1: a[1], x2: bout[0], y2: bout[1], class: "porte-battant", "data-type": "ouverture", "data-id": o.id }, g);
    el("path", { d: `M ${bout[0]} ${bout[1]} A ${L} ${L} 0 0 ${sens > 0 ? 0 : 1} ${b[0]} ${b[1]}`, class: "porte-arc" }, g);
  }
}

function rendreCotes() {
  const tout = sel && sel.type === "piece" ? plan.pieces.filter((p) => p.id === sel.id) : ici("pieces");
  for (const p of tout) {
    const c = centre(p.points);
    for (let i = 0; i < p.points.length; i++) {
      const a = p.points[i], b = p.points[(i + 1) % p.points.length];
      const L = distance(a, b);
      if (L < 0.4) continue;
      if (!sel && murPartage(p, a, b)) continue;          // mur mitoyen : une seule cote suffit
      let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if ((c[0] - m[0]) * nx + (c[1] - m[1]) * ny > 0) { nx = -nx; ny = -ny; }   // vers l'extérieur
      const d = sel ? 0.45 : 0.32;
      if (sel) el("line", { x1: a[0] + nx * d, y1: a[1] + ny * d, x2: b[0] + nx * d, y2: b[1] + ny * d, class: "cote-ligne" }, C.cotes);
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      const x = m[0] + nx * (d + 0.06), y = m[1] + ny * (d + 0.06);
      const t = el("text", { x, y, class: "cote", transform: `rotate(${ang} ${x} ${y})`, "dominant-baseline": "middle" }, C.cotes);
      t.textContent = `${fmt(L)} m`;
    }
  }
}

function murPartage(p, a, b) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const liste = ici("pieces");
  const idx = liste.indexOf(p);
  return liste.some((q, j) => j < idx && q.points.some((u, i) => {
    const v = q.points[(i + 1) % q.points.length];
    return projeter(m, u, v).dist < 0.02 && Math.abs(distance(u, v) - distance(a, b)) < 0.02;
  }));
}

function rendreListePieces() {
  const zone = $("#liste-pieces");
  zone.innerHTML = "";
  // les combles (niveau ou pièce « combles ») ne comptent pas dans la surface de la maison : affichés à part
  const toutes = plan.pieces.filter((p) => !estComble(plan, p)).reduce((t, p) => t + aire(p.points), 0);
  const combles = plan.pieces.filter((p) => estComble(plan, p)).reduce((t, p) => t + aire(p.points), 0);
  if (!plan.pieces.length) { zone.textContent = "Aucune pièce : outil « Pièce » à gauche."; return; }
  const tab = document.createElement("table");
  let total = 0;
  const titre = tab.insertRow(); titre.className = "total";
  titre.insertCell().textContent = niv().nom; titre.insertCell();
  for (const p of ici("pieces")) {
    const s = aire(p.points); total += s;
    const tr = tab.insertRow();
    tr.insertCell().textContent = p.nom;
    tr.insertCell().textContent = `${fmt(s, 1)} m²`;
    tr.addEventListener("click", () => { sel = { type: "piece", id: p.id }; rendre(); });
  }
  const tr = tab.insertRow(); tr.className = "total";
  tr.insertCell().textContent = "Total du niveau";
  tr.insertCell().textContent = `${fmt(total, 1)} m²`;
  if (plan.niveaux.length > 1) {
    const t2 = tab.insertRow(); t2.className = "total";
    t2.insertCell().textContent = combles ? "Total maison (hors combles)" : "Total maison";
    t2.insertCell().textContent = `${fmt(toutes, 1)} m²`;
    if (combles) {
      const t3 = tab.insertRow(); t3.className = "total";
      t3.insertCell().textContent = "Combles";
      t3.insertCell().textContent = `${fmt(combles, 1)} m²`;
    }
  }
  zone.appendChild(tab);
  const lb = document.createElement("div"); lb.className = "ligne-boutons";
  const libres = ici("pieces").filter((p) => !p.surface_fixe && p.type !== "Entrée / couloir");
  if (libres.length) bouton(lb, "🔒 Garder les surfaces actuelles", () => {
    memoriser(); for (const p of libres) p.surface_fixe = arr(aire(p.points), 2);
    message("Surfaces gardées (sauf couloirs et dégagements, qui servent d'ajustement).", 5000); rendre();
  }).title = "Chaque pièce garde sa surface actuelle quand tu bouges ses murs ; couloirs et dégagements absorbent les écarts";
  else if (ici("pieces").some((p) => p.surface_fixe)) bouton(lb, "🔓 Libérer toutes les surfaces", () => {
    memoriser(); for (const p of ici("pieces")) delete p.surface_fixe; rendre();
  });
  zone.appendChild(lb);
}

// ---------------------------------------------------------------- isolation des parois (Réglages)
// Tant que rien n'est réglé, le chauffage garde la règle rapide « bonne / moyenne / mauvaise ». Le premier changement
// crée plan.parois (valeurs par défaut complétées) et le calcul passe par les parois.
function rendreIsolation() {
  const z = $("#iso-parois");
  if (!z) return;
  z.innerHTML = "";
  const P = paroisDe(plan), F = fiches(plan);
  const regler = (chemin, v) => {                            // champ() a déjà mémorisé et redessinera
    const nouv = JSON.parse(JSON.stringify(plan.parois || PAROIS_DEFAUT));
    if (chemin.length === 2) { nouv[chemin[0]] = { ...(PAROIS_DEFAUT[chemin[0]] || {}), ...(nouv[chemin[0]] || {}), [chemin[1]]: v }; }
    else nouv[chemin[0]] = v;
    plan.parois = nouv;
  };
  const liste = (o) => Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? v : v.nom]);
  const isolants = liste(ISOLANTS);
  const resume = (texte, etat) => {
    const p = document.createElement("p"); p.className = "iso-resume " + (etat || "");
    p.textContent = ({ ok: "✅ ", attention: "⚠️ ", probleme: "❌ " }[etat] || "") + texte; z.appendChild(p);
  };
  const titre = (t) => { const e = document.createElement("h5"); e.textContent = t; z.appendChild(e); };
  if (!plan.parois) {
    const p = document.createElement("p"); p.className = "vide";
    p.textContent = "Valeurs par défaut d'une maison neuve. Change un réglage pour que le chauffage soit calculé avec tes parois (sinon : règle rapide « Isolation de la maison »).";
    z.appendChild(p);
  }
  champ(z, "Projet", "select", P.projet, (v) => regler(["projet"], v), { options: liste(PROJETS) });
  const fx = (v, d = 1) => fmt(v, d);
  const etatMur = rMur(P) >= F.mur.repere - 1e-6 ? "ok" : rMur(P) >= F.mur.repere * 0.75 ? "attention" : "probleme";
  titre("Murs extérieurs");
  champ(z, "Mur porteur", "select", P.mur.support, (v) => regler(["mur", "support"], v), { options: liste(SUPPORTS_MUR) });
  champ(z, "Isolant", "select", P.mur.isolant, (v) => regler(["mur", "isolant"], v), { options: isolants });
  champ(z, "Épaisseur (cm)", "number", P.mur.epaisseur, (v) => { if (v >= 0 && v <= 60) regler(["mur", "epaisseur"], v); }, { step: 1, min: 0 });
  champ(z, "Pose", "select", P.mur.pose, (v) => regler(["mur", "pose"], v), { options: liste(POSES_MUR) });
  resume(`R ${fx(rMur(P))} (repère ${fx(F.mur.repere)}) · U ${fx(F.mur.U, 2)}`, etatMur);
  titre("Toit");
  champ(z, "Type", "select", P.toit.type, (v) => regler(["toit", "type"], v), { options: liste(TOITS) });
  champ(z, "Isolant", "select", P.toit.isolant, (v) => regler(["toit", "isolant"], v), { options: isolants });
  champ(z, "Épaisseur (cm)", "number", P.toit.epaisseur, (v) => { if (v >= 0 && v <= 60) regler(["toit", "epaisseur"], v); }, { step: 1, min: 0 });
  resume(`R ${fx(F.toit.r)} (repère ${fx(F.toit.repere)}) · U ${fx(F.toit.U, 2)}`, F.toit.etat);
  titre("Sol");
  champ(z, "Plancher bas", "select", P.sol.support, (v) => regler(["sol", "support"], v), { options: liste(SUPPORTS_SOL) });
  champ(z, "Isolant", "select", P.sol.isolant, (v) => regler(["sol", "isolant"], v), { options: isolants });
  champ(z, "Épaisseur (cm)", "number", P.sol.epaisseur, (v) => { if (v >= 0 && v <= 60) regler(["sol", "epaisseur"], v); }, { step: 1, min: 0 });
  resume(`R ${fx(F.sol.r)} (repère ${fx(F.sol.repere)}) · U ${fx(F.sol.U, 2)}`, F.sol.etat);
  titre("Ouvertures et air");
  champ(z, "Fenêtres et baies", "select", P.menuiseries, (v) => regler(["menuiseries"], v), { options: liste(MENUISERIES) });
  resume(`Uw ${fx(F.fenetre.U)} (repère ≤ ${fx(F.fenetre.repere)})`, F.fenetre.etat);
  champ(z, "Porte d'entrée", "select", P.porte, (v) => regler(["porte"], v), { options: liste(PORTES) });
  champ(z, "Ventilation", "select", P.ventilation, (v) => regler(["ventilation"], v), { options: liste(VENTILATIONS) });
  champ(z, "Ponts thermiques", "select", P.ponts, (v) => regler(["ponts"], v), { options: liste(PONTS) });
  champ(z, "Température voulue (°C)", "number", P.temperature, (v) => { if (v >= 15 && v <= 24) regler(["temperature"], v); }, { step: 0.5, min: 15 });
  const aide = document.createElement("p"); aide.className = "vide";
  aide.textContent = "Une pièce peut avoir un autre isolant de murs (garage, extension) : sélectionne-la. Détail, pertes et coût : Exporter → Isolation.";
  z.appendChild(aide);
  const mention = document.createElement("p"); mention.className = "iso-mention";
  mention.textContent = MENTION_INDICATIVE;
  z.appendChild(mention);
  if (plan.parois) bouton(z, "Revenir à la règle rapide", () => { memoriser(); delete plan.parois; modifie = true; rendre(); });
}

// ---------------------------------------------------------------- panneau de propriétés
function champ(parent, libelle, type, valeur, change, opts = {}) {
  const l = document.createElement("label");
  l.textContent = libelle;
  let i;
  if (type === "select") {
    i = document.createElement("select");
    for (const [v, t] of opts.options) { const o = document.createElement("option"); o.value = v; o.textContent = t; i.appendChild(o); }
    i.value = valeur;
  } else {
    i = document.createElement("input");
    i.type = type; i.value = valeur;
    if (opts.step) i.step = opts.step;
    if (opts.min !== undefined) i.min = opts.min;
    if (opts.placeholder) i.placeholder = opts.placeholder;
  }
  i.addEventListener("change", () => { memoriser(); change(type === "number" ? parseFloat(i.value) : i.value); rendre(); });
  l.appendChild(i);
  parent.appendChild(l);
  return i;
}
function bouton(parent, texte, clic, classe) {
  const b = document.createElement("button");
  b.textContent = texte; if (classe) b.className = classe;
  b.addEventListener("click", clic);
  parent.appendChild(b);
  return b;
}

function rendreProprietes() {
  const z = $("#prop-selection");
  z.innerHTML = "";
  const h = (t) => { const e = document.createElement("h4"); e.textContent = t; z.appendChild(e); };
  if (multi.length > 1) {
    h(`${multi.length} éléments sélectionnés`);
    const p = document.createElement("p"); p.className = "vide";
    p.textContent = "Glisse l'un d'eux pour déplacer le groupe, ou utilise les flèches du clavier (Maj = 50 cm). Maj+clic pour ajouter ou retirer un élément.";
    z.appendChild(p);
    const lb = document.createElement("div"); lb.className = "ligne-boutons";
    bouton(lb, "Tout désélectionner", () => { multi = []; sel = null; rendre(); });
    bouton(lb, "Supprimer la sélection", () => {
      memoriser(); for (const g of multi) plan[LISTES[g.type]] = plan[LISTES[g.type]].filter((x) => x.id !== g.id);
      multi = []; sel = null; rendre();
    }, "danger");
    z.appendChild(lb);
    return;
  }
  if (!sel) {
    const p = document.createElement("p"); p.className = "vide";
    p.textContent = "Clique un élément du plan pour le modifier. Outils et symboles à gauche ; aide avec « ? ».";
    z.appendChild(p);
    return;
  }
  const lignes = document.createElement("div"); lignes.className = "ligne-boutons";
  if (sel.type === "piece") {
    const p = plan.pieces.find((x) => x.id === sel.id); if (!p) return;
    h("Pièce");
    const nom = champ(z, "Nom", "text", p.nom, (v) => { p.nom = v.trim() || p.nom; });
    nom.addEventListener("keydown", (e) => e.stopPropagation());
    champ(z, "Type", "select", p.type || "Autre", (v) => { p.type = v; }, { options: TYPES.map((t) => [t, t]) });
    champ(z, "Zone (jour/nuit)", "select", Object.hasOwn(ZONES, p.zone || "") ? p.zone : "", (v) => { if (v) p.zone = v; else delete p.zone; },
          { options: [["", `d'après le type : ${ZONES[zoneDuType(p.type)].nom}`], ...Object.entries(ZONES).map(([k, d]) => [k, d.nom])] });
    const info = document.createElement("p");
    let per = 0; for (let i = 0; i < p.points.length; i++) per += distance(p.points[i], p.points[(i + 1) % p.points.length]);
    const nb = plan.symboles.filter((s) => dans([s.x, s.y], p.points)).length;
    info.textContent = `Surface ${fmt(aire(p.points), 2)} m² · périmètre ${fmt(per)} m · ${nb} symbole(s)`;
    z.appendChild(info);
    // la pièce suit l'axe des murs : on donne aussi la surface au sol, entre les faces intérieures
    const murs = mursFusionnes(planDuNiveau(plan, p.niveau));
    const sousMurs = surfaceEntreMurs(p.points, (a, b) => {
      const m = murs.find((w) => projeter(a, w.a, w.b).dist < 0.03 && projeter(b, w.a, w.b).dist < 0.03);
      return m ? m.ep : 0;
    });
    if (sousMurs > 0 && sousMurs < aire(p.points) - 0.05) {
      const ps = document.createElement("p");
      ps.className = "aide";
      ps.textContent = `Surface au sol entre les murs ≈ ${fmt(sousMurs, 1)} m² (la surface ci-dessus est prise à l'axe des murs).`;
      info.after(ps);
    }
    const lv = document.createElement("label"); lv.className = "case";
    const cv = document.createElement("input"); cv.type = "checkbox"; cv.checked = !!p.surface_fixe;
    cv.addEventListener("change", () => {
      memoriser(); if (cv.checked) p.surface_fixe = arr(aire(p.points), 2); else delete p.surface_fixe; rendre();
    });
    lv.append(cv, p.surface_fixe ? ` 🔒 Garder ${fmt(p.surface_fixe, 1)} m² quand je bouge ses murs` : " 🔒 Garder cette surface quand je bouge ses murs");
    lv.title = "La largeur et la profondeur s'adaptent pour garder la surface";
    z.appendChild(lv);
    const lp = document.createElement("label"); lp.className = "case";
    const cp = document.createElement("input"); cp.type = "checkbox"; cp.checked = !!p.plancher_chauffant;
    cp.addEventListener("change", () => { memoriser(); if (cp.checked) p.plancher_chauffant = true; else delete p.plancher_chauffant; rendre(); });
    lp.append(cp, " ♨ Plancher chauffant");
    lp.title = "Pièce chauffée par le sol (repérée par ♨ sur le plan)";
    z.appendChild(lp);
    // isolant des murs extérieurs de cette pièce, si différent du reste de la maison (garage non isolé, extension…)
    const im = p.isolation_murs;
    const choixIso = im === "aucun" ? "aucun" : im && im.isolant ? im.isolant : "";
    champ(z, "Isolant des murs extérieurs", "select", choixIso, (v) => {
      if (!v) delete p.isolation_murs;
      else if (v === "aucun") p.isolation_murs = "aucun";
      else p.isolation_murs = { isolant: v, epaisseur: (im && im.epaisseur) || paroisDe(plan).mur.epaisseur };
    }, { options: [["", "comme la maison"], ["aucun", "non isolés"],
                   ...Object.entries(ISOLANTS).filter(([k]) => k !== "aucun").map(([k, m]) => [k, m.nom])] });
    if (im && im.isolant) champ(z, "Épaisseur de cet isolant (cm)", "number", im.epaisseur, (v) => {
      if (v >= 0 && v <= 60) p.isolation_murs.epaisseur = v; }, { step: 1, min: 0 });
    // hauteur sous plafond propre à la pièce (atelier avec pont élévateur, garage…) ; vide = celle du niveau
    const hp = champ(z, "Hauteur sous plafond (m)", "number", p.hauteur ?? "", (v) => {
      if (Number.isFinite(v) && v >= 2 && v <= 6) p.hauteur = v; else delete p.hauteur;
    }, { step: 0.1, min: 2, placeholder: "comme le niveau" });
    hp.title = "Laisser vide pour la hauteur du niveau. Plus haute (atelier, pont élévateur) : murs plus hauts et toit plat à part en 3D";
    // véranda / jardin d'hiver : toit en pergola bioclimatique (lames orientables) au lieu du toit de la maison
    const lw = document.createElement("label"); lw.className = "case";
    const cw = document.createElement("input"); cw.type = "checkbox"; cw.checked = !!p.veranda;
    cw.addEventListener("change", () => { memoriser(); if (cw.checked) p.veranda = true; else { delete p.veranda; delete p.lames_ouvertes; } rendre(); });
    lw.append(cw, " 🌤 Véranda : toit en pergola bioclimatique");
    lw.title = "Lames orientables motorisées : fermées contre la pluie et le froid, ouvertes pour l'air et le soleil";
    z.appendChild(lw);
    if (p.veranda) {
      const lo = document.createElement("label"); lo.className = "case";
      const co = document.createElement("input"); co.type = "checkbox"; co.checked = !!p.lames_ouvertes;
      co.addEventListener("change", () => { memoriser(); if (co.checked) p.lames_ouvertes = true; else delete p.lames_ouvertes; rendre(); });
      lo.append(co, " Lames ouvertes (vue 3D)");
      z.appendChild(lo);
    }
    if (p.surface_fixe && !rectangle(p)) {
      const n = document.createElement("p"); n.className = "aide"; n.textContent = "Pièce non rectangulaire : la surface n'est gardée que par « Surface voulue ».";
      z.appendChild(n);
    }
    const surf = champ(z, "Surface voulue (m²)", "number", arr(aire(p.points), 2), (v) => { if (v >= 0.5) ajusterSurface(p, v, modeSurface); },
                       { step: 0.5, min: 0.5 });
    surf.title = "Tape une surface : la pièce s'ajuste selon le choix ci-dessous";
    const r = rectangle(p);
    champ(z, "En gardant", "select", modeSurface, (v) => { modeSurface = v; },
          { options: r ? [["proportions", "les proportions"], ["largeur", "la largeur (la profondeur change)"],
                          ["profondeur", "la profondeur (la largeur change)"]] : [["proportions", "la forme (agrandie ou réduite)"]] });
    if (r) {
      champ(z, "Largeur (m)", "number", fmt(r.w).replace(",", "."), (v) => { if (v > 0.3) redimensionner(p, v, null); }, { step: 0.05 });
      champ(z, "Profondeur (m)", "number", fmt(r.h).replace(",", "."), (v) => { if (v > 0.3) redimensionner(p, null, v); }, { step: 0.05 });
    }
    bouton(lignes, "Supprimer la pièce", () => { memoriser(); plan.pieces = plan.pieces.filter((x) => x.id !== p.id); sel = null; rendre(); }, "danger");
  } else if (sel.type === "mur") {
    const m = plan.murs.find((x) => x.id === sel.id); if (!m) return;
    h("Mur");
    champ(z, "Épaisseur (m)", "number", m.epaisseur || 0.2, (v) => { if (v > 0.03) m.epaisseur = v; }, { step: 0.01 });
    champ(z, "Longueur (m)", "number", arr(distance(m.a, m.b)), (v) => {
      const L = distance(m.a, m.b); if (v > 0.1 && L) m.b = [arr(m.a[0] + (m.b[0] - m.a[0]) * v / L, 3), arr(m.a[1] + (m.b[1] - m.a[1]) * v / L, 3)];
    }, { step: 0.05 });
    bouton(lignes, "Supprimer le mur", () => { memoriser(); plan.murs = plan.murs.filter((x) => x.id !== m.id); sel = null; rendre(); }, "danger");
  } else if (sel.type === "ouverture") {
    const o = plan.ouvertures.find((x) => x.id === sel.id); if (!o) return;
    h({ fenetre: "Fenêtre", baie: "Baie vitrée" }[o.genre] || { coulissante: "Porte coulissante", passage: "Passage sans porte", sectionnelle: "Porte de garage" }[o.mode] || "Porte");
    champ(z, "Type", "select", o.genre, (v) => { o.genre = v; }, { options: [["porte", "Porte"], ["fenetre", "Fenêtre"], ["baie", "Baie vitrée"]] });
    if (o.genre === "baie")
      champ(z, "Ouverture", "select", o.mode === "pliante" ? "pliante" : "coulissante", (v) => { if (v === "pliante") o.mode = "pliante"; else delete o.mode; },
            { options: [["coulissante", "Coulissante (2 vantaux)"], ["pliante", "Pliante en accordéon (s'ouvre en grand, double vitrage)"]] });
    champ(z, "Largeur (m)", "number", arr(distance([o.x1, o.y1], [o.x2, o.y2])), (v) => {
      if (v < 0.3) return;
      const c = [(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2];
      const w = murLePlusProche(c, 0.3);
      if (w) Object.assign(o, ouvertureSur(w.m, c, v));
    }, { step: 0.01 });
    if (o.genre === "porte")
      champ(z, "Ouverture", "select", o.mode || "battante", (v) => { o.mode = v === "battante" ? undefined : v; },
            { options: [["battante", "Battante"], ["coulissante", "Coulissante (à galandage ou en applique)"], ["passage", "Passage sans porte"], ["sectionnelle", "Porte de garage sectionnelle (monte au plafond)"]] });
    if (o.genre === "porte") {
      const l = document.createElement("label"); l.className = "case";
      const c = document.createElement("input"); c.type = "checkbox"; c.checked = !!o.entree;
      c.addEventListener("change", () => { memoriser(); o.entree = c.checked; rendre(); });
      l.append(c, " Porte d'entrée (0,90 m mini pour un fauteuil)");
      z.appendChild(l);
    }
    if (o.genre === "porte" && o.mode !== "passage") bouton(lignes, o.mode === "coulissante" ? "Changer de côté" : o.mode === "sectionnelle" ? "Rails de l'autre côté" : "Inverser l'ouverture", () => { memoriser(); o.sens = o.sens === -1 ? 1 : -1; rendre(); });
    bouton(lignes, "Supprimer", () => { memoriser(); plan.ouvertures = plan.ouvertures.filter((x) => x.id !== o.id); sel = null; rendre(); }, "danger");
  } else if (sel.type === "symbole") {
    const s = plan.symboles.find((x) => x.id === sel.id); if (!s) return;
    const cat = PAR_GENRE[s.genre] || {};
    h(cat.nom || s.genre);
    if (s.a_placer) {
      const p = document.createElement("p");
      p.textContent = `Venu d'Ostal Tableau${s.piece_attendue ? ` (pièce « ${s.piece_attendue} »)` : ""} : fais-le glisser à sa place.`;
      z.appendChild(p);
    }
    const memes = CAT.filter((c) => c.famille === cat.famille);
    champ(z, "Type", "select", s.genre, (v) => { s.genre = v; }, { options: memes.map((c) => [c.genre, c.nom]) });
    if (typeof (PAR_GENRE[s.genre] || {}).hauteur === "number" && PAR_GENRE[s.genre].famille !== "plomberie")
      champ(z, "Hauteur de pose (m)", "number", hauteurDe(s, PAR_GENRE), (v) => {
        if (v >= 0 && v <= 3) { if (Math.abs(v - PAR_GENRE[s.genre].hauteur) < 1e-6) delete s.hauteur; else s.hauteur = v; }
      }, { step: 0.05 });
    if (cat.famille === "elec") {
      const ci = champ(z, "Circuit (facultatif)", "text", s.circuit || "", (v) => { s.circuit = v.trim(); },
                       { placeholder: "ex. Prises chambres" });
      ci.addEventListener("keydown", (e) => e.stopPropagation());
    }
    if (s.genre === "tableau_div") {
      const ci = champ(z, "Nom du tableau", "text", s.nom || "", (v) => { s.nom = v.trim(); }, { placeholder: "ex. RDC" });
      ci.addEventListener("keydown", (e) => e.stopPropagation());
      const info = document.createElement("p"); info.className = "vide";
      info.textContent = "Les circuits de ce niveau partent de ce tableau (sauf l'extérieur) : longueurs plus courtes. "
        + "Posé dans un bâtiment séparé (garage, atelier), il dessert seulement ce bâtiment, tous ses circuits compris. "
        + "Ostal Tableau le reçoit comme tableau divisionnaire, alimenté depuis le tableau principal.";
      z.appendChild(info);
    }
    if (s.genre === "cuve_pluie") {
      champ(z, "Personnes au foyer", "number", s.personnes || PLUIE.personnes, (v) => { if (v >= 1) s.personnes = Math.round(v); }, { step: 1, min: 1 });
      champ(z, "Pluie par an (mm)", "number", s.pluie_mm || PLUIE.pluie_mm, (v) => { if (v >= 100) s.pluie_mm = v; }, { step: 10, min: 100 });
    }
    if (["cuve_pluie", "centrale_pluie", "point_pluie"].includes(s.genre)) {
      const niveauDe = (id) => plan.niveaux.find((x) => x.id === id) || plan.niveaux[0];
      const pieceDe = (q) => (pieceDuPoint([q.x, q.y], q.niveau || plan.niveaux[0].id) || {}).nom || "";
      const r = calculerPluie(plan, niveauDe, pieceDe), info = document.createElement("p"); info.className = "vide";
      const ligne = s.genre === "point_pluie" ? r.lignes.find((l) => l.id === s.id) : null;
      info.textContent = (ligne ? `Usage repéré : ${ligne.nom}. ` : "")
        + `≈ ${Math.round(r.recuperable)} m³ de pluie par an pour ${Math.round(r.besoin)} m³ de besoins (WC, lave-linge, dehors) : `
        + `environ ${Math.round(r.couverture * 100)} % couverts, la centrale prend l'eau de ville quand la cuve est vide. `
        + `Cuve conseillée : ${String(r.cuveM3).replace(".", ",")} m³. Jamais pour boire, cuisiner, la vaisselle ni la toilette. Détail : Exporter → Dossier plomberie.`;
      z.appendChild(info);
    }
    if (s.genre === "adoucisseur") {
      champ(z, "Dureté de l'eau du réseau (°f)", "number", s.durete || TRAITEMENT.durete, (v) => { if (v >= 5 && v <= 80) s.durete = v; }, { step: 1, min: 5 });
      champ(z, "Dureté laissée après l'adoucisseur (°f)", "number", s.residuelle || TRAITEMENT.residuelle, (v) => { if (v >= 8 && v <= 20) s.residuelle = v; }, { step: 1, min: 8 });
    }
    if (["filtre_eau", "adoucisseur", "eau_brute"].includes(s.genre)) {
      const niveauDe = (id) => plan.niveaux.find((x) => x.id === id) || plan.niveaux[0];
      const pieceDe = (q) => (pieceDuPoint([q.x, q.y], q.niveau || plan.niveaux[0].id) || {}).nom || "";
      const r = calculerPlomberie(plan, niveauDe, pieceDe), t = r.traitement, info = document.createElement("p"); info.className = "vide";
      const alertes = r.avertissements.filter((a) => /^(Adoucisseur|Robinet d'eau non adoucie)/.test(a));
      info.textContent = (s.genre === "filtre_eau" ? "À poser juste après le robinet général, avant le réducteur de pression. "
                          : s.genre === "eau_brute" ? "Piqué avant l'adoucisseur, par son propre tuyau : l'eau pour boire et cuisiner. "
                          : `Repère : résine ${t.resine} L, ≈ ${t.selKg} kg de sel par an pour ${t.personnes} personne(s). Mesure la dureté au robinet (bandelette) ou demande l'analyse à la mairie. `)
        + (alertes.length ? alertes.join(" ") + " " : "") + "Schéma : Exporter → Dossier plomberie.";
      z.appendChild(info);
    }
    if (s.genre === "radiateur") champ(z, "Puissance (W)", "number", s.puissance || 1500, (v) => { s.puissance = v; }, { step: 100, min: 0 });
    if (s.genre === "escalier" || s.genre === "trappe") {
      const trappe = s.genre === "trappe";
      champ(z, "Largeur (m)", "number", s.largeur || (trappe ? 0.7 : 0.9), (v) => { if (v >= 0.4) s.largeur = v; }, { step: 0.05 });
      champ(z, "Longueur (m)", "number", s.longueur || (trappe ? 1.2 : 3), (v) => { if (v >= (trappe ? 0.5 : 1)) s.longueur = v; }, { step: 0.05 });
      champ(z, "Orientation (degrés)", "number", s.angle || 0, (v) => { s.angle = ((v % 360) + 360) % 360; }, { step: 15 });
      const info = document.createElement("p"); info.className = "vide";
      info.textContent = trappe ? "Pose la trappe sur le niveau où elle s'ouvre (au plafond) : elle mène au niveau du dessus, "
                                  + "où son arrivée s'affiche en pointillés."
                                : "La flèche montre le sens de la montée vers le niveau du dessus.";
      z.appendChild(info);
    }
    if (s.genre === "champ_pv") {
      champ(z, "Longueur, le long de la gouttière (m)", "number", s.longueur || 5.65, (v) => { if (v >= 1.13) s.longueur = v; }, { step: 0.05 });
      champ(z, "Largeur, dans la pente (m)", "number", s.largeur || 5.16, (v) => { if (v >= 1.72) s.largeur = v; }, { step: 0.05 });
      champ(z, "Puissance d'un panneau (Wc)", "number", s.wc || PANNEAU_PV.wc, (v) => { if (v >= 100) s.wc = v; }, { step: 5 });
      champ(z, "Orientation (degrés)", "number", s.angle || 0, (v) => { s.angle = ((v % 360) + 360) % 360; }, { step: 15 });
      const pv = panneauxPV(s);
      const info = document.createElement("p"); info.className = "vide";
      info.textContent = `${pv.rangees} rangée(s) × ${pv.colonnes} = ${pv.nombre} panneaux de ${PANNEAU_PV.largeur} × ${PANNEAU_PV.hauteur} m, `
        + `${fmt(pv.kwc, 1)} kWc. À 0°, le bas du champ (gouttière) regarde vers le bas du plan : pose la flèche du nord pour vérifier qu'il regarde le sud.`;
      z.appendChild(info);
    }
    if (s.genre === "nord") {
      champ(z, "Orientation (degrés)", "number", s.angle || 0, (v) => { s.angle = ((v % 360) + 360) % 360; }, { step: 15 });
      const info = document.createElement("p"); info.className = "vide";
      info.textContent = "0° : le nord est en haut du plan, le sud en bas.";
      z.appendChild(info);
    }
    if (s.genre === "interrupteur") {
      const nb = (s.commande || []).length;
      const info = document.createElement("p");
      info.textContent = nb ? `Commande ${nb} lumière(s).` : "Ne commande encore aucune lumière.";
      z.appendChild(info);
      bouton(lignes, liaison === s.id ? "✓ Terminer la liaison" : "🔗 Relier des lumières", () => {
        liaison = liaison === s.id ? null : s.id;
        message(liaison ? "Clique les lumières commandées par cet interrupteur (re-clic pour retirer), Échap pour finir." : "", liaison ? 0 : 1);
        rendre();
      });
    }
    if (s.genre === "lumiere" || s.genre === "applique") {
      const inters = plan.symboles.filter((x) => x.genre === "interrupteur" && (x.commande || []).includes(s.id));
      const info = document.createElement("p");
      info.textContent = inters.length >= 2 ? `Commandée par ${inters.length} interrupteurs (va-et-vient).`
                       : inters.length === 1 ? "Commandée par 1 interrupteur." : "Aucun interrupteur relié.";
      z.appendChild(info);
    }
    const piece = pieceDuPoint([s.x, s.y]);
    const info = document.createElement("p"); info.textContent = `Pièce : ${piece ? piece.nom : "extérieur"}`;
    z.appendChild(info);
    bouton(lignes, "Supprimer", () => { memoriser(); plan.symboles = plan.symboles.filter((x) => x.id !== s.id); sel = null; rendre(); }, "danger");
  }
  else if (sel.type === "meuble") {
    const m = plan.meubles.find((x) => x.id === sel.id); if (!m) return;
    h((PAR_MEUBLE[m.genre] || {}).nom || "Meuble");
    champ(z, "Largeur (m)", "number", m.largeur, (v) => { if (v >= 0.2) m.largeur = v; }, { step: 0.05 });
    champ(z, "Profondeur (m)", "number", m.profondeur, (v) => { if (v >= 0.2) m.profondeur = v; }, { step: 0.05 });
    champ(z, "Orientation (degrés)", "number", m.angle || 0, (v) => { m.angle = ((v % 360) + 360) % 360; }, { step: 15 });
    if (["plateforme_jeu", "escalier_jeu", "toboggan_jeu"].includes(m.genre)) {
      champ(z, "Hauteur du plancher (m)", "number", hauteurJeu(m, PAR_MEUBLE), (v) => { if (v >= 0.1 && v <= 2) m.hauteur = v; }, { step: 0.05 });
      const info = document.createElement("p"); info.className = "aide";
      info.textContent = m.genre === "plateforme_jeu"
        ? `Muret rembourré et panneaux transparents sur trois côtés ; le côté avant (en bas sur le plan à 0°) reste ouvert : place l'escalier et le toboggan devant. ${Math.round(JEUX.plancher_max * 100)} cm au plus.`
        : "Le côté haut (en haut sur le plan à 0°) se colle à l'avant de la plate-forme, sans espace ; même hauteur que la plate-forme.";
      z.appendChild(info);
    }
    bouton(lignes, "⟳ Tourner de 90°", () => { memoriser(); m.angle = ((m.angle || 0) + 90) % 360; rendre(); });
    bouton(lignes, "Supprimer", () => { memoriser(); plan.meubles = plan.meubles.filter((x) => x.id !== m.id); sel = null; rendre(); }, "danger");
  } else if (sel.type === "cable") {
    const c = plan.cables.find((x) => x.id === sel.id); if (!c) return;
    h("Câble");
    const info = document.createElement("p");
    info.textContent = `Chemin dessiné : ${fmt(longueurChemin(c.points), 2)} m (montée depuis le tableau et descente vers l'appareil ajoutées lors de l'échange avec Ostal Tableau).`;
    z.appendChild(info);
    const circuits = [...new Set(plan.symboles.map((x) => (x.circuit || "").trim()).filter(Boolean))];
    const appareils = plan.symboles.filter((x) => (PAR_GENRE[x.genre] || {}).famille === "elec" && !x.circuit);
    const options = [["", "— à choisir —"], ...circuits.map((n) => ["circuit:" + n, `Circuit « ${n} »`]),
                     ...appareils.map((x) => { const pc = pieceDuPoint([x.x, x.y], x.niveau); return ["symbole:" + x.id, `${PAR_GENRE[x.genre].nom} – ${pc ? pc.nom : "extérieur"}`]; })];
    const val = c.cible ? (c.cible.type === "circuit" ? "circuit:" + c.cible.nom : "symbole:" + c.cible.id) : "";
    champ(z, "Ce câble alimente", "select", val, (v) => {
      if (!v) c.cible = null;
      else if (v.startsWith("circuit:")) c.cible = { type: "circuit", nom: v.slice(8) };
      else c.cible = { type: "symbole", id: v.slice(8) };
    }, { options });
    bouton(lignes, "Supprimer", () => { memoriser(); plan.cables = plan.cables.filter((x) => x.id !== c.id); sel = null; rendre(); }, "danger");
  }
  z.appendChild(lignes);
}

function liaisonSwitch() { return plan.symboles.find((x) => x.id === liaison) || { commande: [] }; }

let modeSurface = "proportions";

// Ajuste une pièce à une surface : rectangle (largeur, profondeur ou proportions) ; autre forme : homothétie autour du coin le plus en haut à gauche.
function ajusterSurface(p, cible, mode) {
  const r = rectangle(p);
  if (p.surface_fixe) p.surface_fixe = arr(cible, 2);
  if (r && mode === "largeur") return redimensionner(p, null, arr(cible / r.w, 3));
  if (r && mode === "profondeur") return redimensionner(p, arr(cible / r.h, 3), null);
  const k = Math.sqrt(cible / aire(p.points));
  if (r && lies()) return redimensionner(p, arr(r.w * k, 3), arr(r.h * k, 3));
  const o = p.points.reduce((m, q) => (q[0] + q[1] < m[0] + m[1] ? q : m), p.points[0]);
  p.points = p.points.map(([x, y]) => [arr(o[0] + (x - o[0]) * k, 3), arr(o[1] + (y - o[1]) * k, 3)]);
}

function rectangle(p) {
  if (p.points.length !== 4) return null;
  const xs = [...new Set(p.points.map((q) => arr(q[0], 3)))], ys = [...new Set(p.points.map((q) => arr(q[1], 3)))];
  if (xs.length !== 2 || ys.length !== 2) return null;
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys),
           w: Math.abs(xs[1] - xs[0]), h: Math.abs(ys[1] - ys[0]) };
}
function redimensionner(p, w, h) {
  const r = rectangle(p);
  if (lies()) {                                   // les voisines s'ajustent, le contour de la maison bouge le moins possible
    if (w) bougerCote(p, 0, r.x0, r.x1, w - r.w);
    if (h) bougerCote(p, 1, r.y0, r.y1, h - r.h);
    return;
  }
  const x1 = w ? r.x0 + w : r.x1, y1 = h ? r.y0 + h : r.y1;
  p.points = p.points.map(([x, y]) => [arr(x === r.x1 ? x1 : x, 3), arr(y === r.y1 ? y1 : y, 3)]);
}

// ---------------------------------------------------------------- murs liés : la maison s'ajuste
const TOL = 0.011;
function lies() { return $("#murs-lies").checked; }
function aireSignee(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
  return a / 2;
}
// Toutes les arêtes alignées et jointives avec l'arête i de la pièce : elles bougent ensemble.
function aretesLiees(pid, i, seule = false) {
  const pc = plan.pieces.find((x) => x.id === pid);
  if (!pc || i < 0) return null;
  const n = pc.points.length, A = pc.points[i], B = pc.points[(i + 1) % n];
  const horiz = Math.abs(A[1] - B[1]) < 1e-6, vert = Math.abs(A[0] - B[0]) < 1e-6;
  if (horiz === vert) return null;                // arête en biais (ou nulle) : pas de lien
  const k = horiz ? 1 : 0, o = 1 - k, v = A[k];
  let lo = Math.min(A[o], B[o]), hi = Math.max(A[o], B[o]);
  const liste = [{ id: pid, j: i }];
  if (!seule) {
    const cand = [];
    for (const q of ici("pieces")) q.points.forEach((a, j) => {
      if (q.id === pid && j === i) return;
      const b = q.points[(j + 1) % q.points.length];
      if (Math.abs(a[k] - b[k]) < 1e-6 && Math.abs(a[k] - v) < TOL && Math.abs(a[o] - b[o]) > 1e-6)
        cand.push({ id: q.id, j, lo: Math.min(a[o], b[o]), hi: Math.max(a[o], b[o]) });
    });
    for (let encore = true; encore;) {
      encore = false;
      for (let c = cand.length - 1; c >= 0; c--) {
        const e = cand[c];
        if (e.lo <= hi + TOL && e.hi >= lo - TOL) { liste.push({ id: e.id, j: e.j }); lo = Math.min(lo, e.lo); hi = Math.max(hi, e.hi); cand.splice(c, 1); encore = true; }
      }
    }
  }
  const pt = (x, w) => (w === 1 ? [x.x1, x.y1] : [x.x2, x.y2]);
  const ouv = ici("ouvertures").filter((x) => [1, 2].every((w) => {
    const q = pt(x, w); return Math.abs(q[k] - v) < TOL && q[o] >= lo - TOL && q[o] <= hi + TOL;
  })).map((x) => x.id);
  const cotes = new Set(liste.map((e) => Math.sign(centre(plan.pieces.find((x) => x.id === e.id).points)[k] - v)));
  return { k, v, cur: v, liste, ouv, interieur: cotes.size > 1 };
}
function appliquerArete(ch, d) {
  if (!ch || Math.abs(d) < 1e-9) return true;
  const k = ch.k, sauve = new Map();
  const pieces = [...new Set(ch.liste.map((e) => e.id))].map((id) => plan.pieces.find((x) => x.id === id));
  for (const pc of pieces) sauve.set(pc.id, { pts: pc.points.map((q) => q.slice()), a: aireSignee(pc.points) });
  const faits = new Set();
  for (const e of ch.liste) {
    const pc = plan.pieces.find((x) => x.id === e.id), n = pc.points.length;
    for (const j of [e.j, (e.j + 1) % n]) {
      if (faits.has(e.id + ":" + j)) continue;
      faits.add(e.id + ":" + j);
      pc.points[j][k] = arr(pc.points[j][k] + d, 3);
    }
  }
  const ok = pieces.every((pc) => {
    const a = aireSignee(pc.points), av = sauve.get(pc.id).a;
    if (Math.sign(a) !== Math.sign(av) || Math.abs(a) < 0.3) return false;
    return pc.points.every((q, i) => distance(q, pc.points[(i + 1) % pc.points.length]) >= 0.2);
  });
  if (!ok) { for (const pc of pieces) pc.points = sauve.get(pc.id).pts; return false; }
  const kk = k === 1 ? ["y1", "y2"] : ["x1", "x2"];
  for (const id of ch.ouv) { const o = plan.ouvertures.find((x) => x.id === id); if (o) kk.forEach((c) => { o[c] = arr(o[c] + d, 3); }); }
  ch.cur = arr(ch.cur + d, 3);
  return true;
}
function bougerCote(p, k, c0, c1, d) {
  const arete = (c) => p.points.findIndex((q, i) => {
    const r = p.points[(i + 1) % p.points.length];
    return Math.abs(q[k] - c) < 1e-6 && Math.abs(r[k] - c) < 1e-6;
  });
  const loin = aretesLiees(p.id, arete(c1)), pres = aretesLiees(p.id, arete(c0));
  const [ch, dd] = loin && !loin.interieur && pres && pres.interieur ? [pres, -d] : [loin, d];
  if (!bougerGarde(ch, dd) && !messageRecent()) message("Impossible : une pièce voisine deviendrait trop petite.", 5000);
}
// Pièces à surface gardée (🔒) : quand un mur change leur largeur, leur profondeur s'adapte (ou l'inverse).
// Le mur qui compense est choisi pour ne toucher aucune autre pièce gardée : côté couloir ou pièce libre d'abord,
// sinon la pièce avance seule sur l'extérieur. Si c'est impossible, le mouvement est refusé.
function compenser(ids, k) {
  const kk = 1 - k;
  for (const id of ids) {
    const R = plan.pieces.find((x) => x.id === id);
    if (!R || !R.surface_fixe) continue;
    const r = rectangle(R);
    if (!r) continue;
    const dimK = k === 0 ? r.w : r.h, dimKK = kk === 0 ? r.w : r.h;
    const besoin = arr(R.surface_fixe / dimK - dimKK, 3);
    if (Math.abs(besoin) < 0.005) continue;
    const c0 = kk === 0 ? r.x0 : r.y0, c1 = kk === 0 ? r.x1 : r.y1;
    const arete = (c) => R.points.findIndex((q, i) => {
      const t = R.points[(i + 1) % R.points.length];
      return Math.abs(q[kk] - c) < 1e-6 && Math.abs(t[kk] - c) < 1e-6;
    });
    const options = [];
    for (const [c, d] of [[c1, besoin], [c0, -besoin]]) {
      const i = arete(c);
      const lie = aretesLiees(R.id, i);
      if (!lie) continue;
      const autres = lie.liste.filter((e) => e.id !== R.id).map((e) => plan.pieces.find((x) => x.id === e.id));
      if (!autres.some((x) => x.surface_fixe)) options.push({ score: autres.length ? 0 : 1, ch: lie, d });
      else if (!lie.interieur) options.push({ score: 2, ch: aretesLiees(R.id, i, true), d });
    }
    options.sort((a, b) => a.score - b.score);
    if (!options.length || !appliquerArete(options[0].ch, options[0].d)) return R;
  }
  return null;
}
function bougerGarde(ch, d) {
  if (!ch || Math.abs(d) < 1e-9) return true;
  const photo = JSON.stringify({ p: plan.pieces, o: plan.ouvertures }), cur = ch.cur;
  const ids = [...new Set(ch.liste.map((e) => e.id))];
  const bloque = appliquerArete(ch, d) ? compenser(ids, ch.k) : true;
  if (!bloque) return true;
  const ph = JSON.parse(photo); plan.pieces = ph.p; plan.ouvertures = ph.o; ch.cur = cur;
  if (bloque !== true) message(`Impossible de garder les ${fmt(bloque.surface_fixe, 1)} m² de « ${bloque.nom} » : ses voisines ont aussi une surface gardée (🔒). Décoche 🔒 sur l'une d'elles, ou tire un autre mur.`, 8000);
  return false;
}
function poserA(ch, val) {
  if (!ch) return;
  let cible = $("#aimant").checked ? Math.round(val * 20) / 20 : arr(val, 3);
  // aimant sur les murs des autres pièces (15 cm) : le mur vient se coller exactement contre la voisine
  const k = ch.k, dans_ch = new Set(ch.liste.map((e) => e.id + ":" + e.j));
  let mieux = null;
  for (const q of ici("pieces")) q.points.forEach((a, j) => {
    if (dans_ch.has(q.id + ":" + j)) return;
    const b = q.points[(j + 1) % q.points.length];
    if (Math.abs(a[k] - b[k]) > 1e-6 || Math.abs(a[1 - k] - b[1 - k]) < 1e-6) return;
    const d = Math.abs(a[k] - val);
    if (d < 0.15 && (!mieux || d < mieux.d)) mieux = { d, v: a[k] };
  });
  if (mieux) cible = mieux.v;
  bougerGarde(ch, cible - ch.cur);
}
// Échantillons à l'intérieur de P qui tombent franchement dans Q : les deux pièces se chevauchent.
function chevauchement(P, Q) {
  const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
  const qx = Q.map((q) => q[0]), qy = Q.map((q) => q[1]);
  if (Math.min(...xs) >= Math.max(...qx) - TOL || Math.max(...xs) <= Math.min(...qx) + TOL ||
      Math.min(...ys) >= Math.max(...qy) - TOL || Math.max(...ys) <= Math.min(...qy) + TOL) return false;
  const bord = (pt, poly) => poly.some((a, i) => projeter(pt, a, poly[(i + 1) % poly.length]).dist < 0.03);
  for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
    const pt = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * i / 8, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * j / 8];
    if (dans(pt, P) && !bord(pt, P) && dans(pt, Q) && !bord(pt, Q)) return true;
  }
  return false;
}
function contenuDe(pc) {
  return [...plan.symboles.filter((s) => surNiveau(s) && !s.a_placer && dans([s.x, s.y], pc.points)),
          ...plan.meubles.filter((m) => surNiveau(m) && dans([m.x, m.y], pc.points))];
}
function echanger(A, B) {
  const cA = centre(A.points), cB = centre(B.points);
  const dA = contenuDe(A), dB = contenuDe(B);
  [A.points, B.points] = [B.points, A.points];
  for (const x of dA) { x.x = arr(x.x + cB[0] - cA[0], 3); x.y = arr(x.y + cB[1] - cA[1], 3); }
  for (const x of dB) { x.x = arr(x.x + cA[0] - cB[0], 3); x.y = arr(x.y + cA[1] - cB[1], 3); }
}
// Fin du déplacement d'une pièce entière : lâchée sur une autre pièce, elles échangent leurs places ;
// à cheval sur ses voisines, elle revient à sa place ; à l'écart de la maison, elle reste où elle est.
function finDeplacementPiece(a) {
  const pc = plan.pieces.find((x) => x.id === a.id);
  if (!pc) return;
  const autres = ici("pieces").filter((x) => x.id !== pc.id);
  const c = centre(pc.points);
  const cible = autres.find((x) => dans(c, x.points));
  if (!cible && !autres.some((x) => chevauchement(pc.points, x.points))) return;
  plan = normaliser(JSON.parse(a.avant));
  if (!cible) {
    histo.pop();
    message("La pièce chevauchait ses voisines : elle revient à sa place. Lâche-la sur une autre pièce pour échanger leurs places, ou tire ses murs (poignées au milieu des côtés).", 9000);
    return;
  }
  const A = plan.pieces.find((x) => x.id === a.id), B = plan.pieces.find((x) => x.id === cible.id);
  echanger(A, B);
  sel = { type: "piece", id: A.id };
  message(`« ${A.nom} » et « ${B.nom} » ont échangé leurs places (${fmt(aire(A.points), 1)} m² et ${fmt(aire(B.points), 1)} m²). Tire les murs pour ajuster.`, 9000);
}

// ---------------------------------------------------------------- interactions
function choisirOutil(o, genre = null, meuble = null) {
  outil = o; genreSymbole = genre; genreMeuble = meuble;
  poly = []; murDebut = null; mesure = null; calibrage = null; cableEnCours = []; liaison = null;
  vider(C.temp);
  document.querySelectorAll(".outils button, .symboles button").forEach((b) => b.classList.toggle("actif",
    (b.dataset.outil === o && !genre && !meuble) || (genre && b.dataset.genre === genre) || (meuble && b.dataset.meuble === meuble)));
  svg.classList.toggle("selection", o === "selection");
  const aides = { rect: "Cliquer-glisser pour dessiner la pièce.", poly: "Cliquer chaque angle ; double-clic pour fermer.",
                  mur: "Cliquer le début puis la fin du mur ; Échap pour finir.", porte: "Cliquer sur un mur.",
                  fenetre: "Cliquer sur un mur.", baie: "Cliquer sur un mur extérieur.", mesure: "Cliquer deux points.", symbole: "Cliquer pour poser ; Échap pour arrêter.",
                  cable: "Partir du tableau, cliquer à chaque coude, double-clic sur l'appareil (ou Entrée) pour finir.",
                  meuble: "Cliquer pour poser ; touche R pour tourner ; Échap pour arrêter." };
  message(aides[meuble ? "meuble" : genre ? "symbole" : o] || "", 0);
  rendre();
}

svg.addEventListener("contextmenu", (e) => e.preventDefault());
svg.addEventListener("wheel", (e) => {
  e.preventDefault();
  const [px, py] = pointSVG(e);
  const f = e.deltaY > 0 ? 1.15 : 1 / 1.15;
  const nw = Math.min(Math.max(vb.w * f, 1), 400);
  const k = nw / vb.w;
  vb = { x: px - (px - vb.x) * k, y: py - (py - vb.y) * k, w: nw, h: vb.h * k };
  appliquerVue(); rendre();
}, { passive: false });

svg.addEventListener("pointerdown", (e) => {
  svg.focus();
  const p = pointSVG(e);
  if (doigts.size >= 2) return;                                         // deux doigts : zoom (voir plus bas)
  if (e.button === 1 || e.button === 2 || (e.button === 0 && espace)) {
    action = { genre: "vue", depart: [e.clientX, e.clientY], vb: { ...vb } };
    svg.classList.add("deplacement"); svg.setPointerCapture(e.pointerId);
    return;
  }
  if (e.button !== 0) return;
  // au doigt, sans « Modifier » : on consulte. Glisser déplace la vue, toucher sélectionne sans rien bouger.
  if (e.pointerType === "touch" && !modifTactile && outil === "selection" && !genreSymbole && !genreMeuble && !calibrage && !liaison) {
    action = { genre: "toucher", depart: [e.clientX, e.clientY], vb: { ...vb }, cible: e.target.closest("[data-type]") };
    try { svg.setPointerCapture(e.pointerId); } catch (_) { /* pointeur déjà levé */ }
    return;
  }
  if (calibrage) return clicCalibrage(p);
  if (liaison) return clicLiaison(e);
  if (genreSymbole) return poserSymbole(accrocher(p));
  if (genreMeuble) return poserMeuble(accrocher(p));
  const cible = e.target.closest("[data-type]");
  switch (outil) {
    case "selection": return debutSelection(e, p, cible);
    case "rect": { const a = accrocher(p); action = { genre: "rect", a, b: a }; svg.setPointerCapture(e.pointerId); return; }
    case "poly": return clicPoly(p, e);
    case "mur": return clicMur(p);
    case "porte": case "fenetre": case "baie": return poserOuverture(p);
    case "mesure": return clicMesure(p);
    case "cable": return clicCable(p);
  }
});

svg.addEventListener("pointermove", (e) => {
  const p = pointSVG(e);
  $("#etat-pos").textContent = `x ${fmt(p[0])} m · y ${fmt(p[1])} m`;
  if (!action) return apercuSurvol(p);
  if (action.genre === "toucher" && Math.hypot(e.clientX - action.depart[0], e.clientY - action.depart[1]) > 8) {
    action = { genre: "vue", depart: action.depart, vb: action.vb };           // le doigt a bougé : on fait glisser le plan
    svg.classList.add("deplacement");
  }
  if (action.genre === "toucher") return;
  if (action.genre === "vue") {
    const k = vb.w / svg.getBoundingClientRect().width;
    vb.x = action.vb.x - (e.clientX - action.depart[0]) * k;
    vb.y = action.vb.y - (e.clientY - action.depart[1]) * k;
    appliquerVue(); return;
  }
  if (action.genre === "rect") {
    action.b = accrocher(p);
    vider(C.temp);
    const [x0, y0] = action.a, [x1, y1] = action.b;
    el("rect", { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), class: "temp" }, C.temp);
    const t = el("text", { x: Math.max(x0, x1) + 0.1, y: Math.max(y0, y1) + 0.3, class: "temp-texte" }, C.temp);
    t.textContent = `${fmt(Math.abs(x1 - x0))} × ${fmt(Math.abs(y1 - y0))} m`;
    return;
  }
  if (action.genre === "deplacer") return glisser(p);
  if (action.genre === "cadre") {
    action.b = p;
    vider(C.temp);
    const [x0, y0] = action.a, [x1, y1] = p;
    el("rect", { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), class: "temp" }, C.temp);
  }
});

svg.addEventListener("pointerup", (e) => {
  if (!action) return;
  const a = action; action = null;
  svg.classList.remove("deplacement");
  if (a.genre === "toucher") {                                                 // simple toucher : sélection
    const c = a.cible, type = c ? c.dataset.type : null;
    multi = [];
    sel = ["symbole", "ouverture", "mur", "piece", "meuble", "cable"].includes(type) ? { type, id: c.dataset.id } : null;
    rendre();
    if (sel) message("Sélectionné : « 📋 Détails » pour le voir ou le changer, « ✏️ Modifier » pour le déplacer au doigt.", 4000);
    return;
  }
  if (a.genre === "rect") {
    const [x0, y0] = a.a, [x1, y1] = a.b;
    vider(C.temp);
    if (Math.abs(x1 - x0) >= 0.5 && Math.abs(y1 - y0) >= 0.5) {
      memoriser();
      const id = nid("p");
      const X0 = Math.min(x0, x1), X1 = Math.max(x0, x1), Y0 = Math.min(y0, y1), Y1 = Math.max(y0, y1);
      plan.pieces.push({ id, nom: `Pièce ${plan.pieces.length + 1}`, type: "Autre", niveau, points: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]] });
      sel = { type: "piece", id };
      rendre();
      message("Pièce créée : donne-lui un nom à droite. Tu peux dessiner la suivante (Échap pour arrêter).", 6000);
      setTimeout(() => { const i = $("#prop-selection input"); if (i) { i.focus(); i.select(); } }, 30);
    }
    return;
  }
  if (a.genre === "deplacer" && a.bouge && a.quoi === "piece" && lies()) finDeplacementPiece(a);
  if (a.genre === "deplacer" && a.bouge) rendre();
  if (a.genre === "cadre") {
    vider(C.temp);
    if (distance(a.a, a.b) > 0.05) {
      const trouves = elementsDansCadre(a.a, a.b);
      const tous = a.ajout ? [...multi, ...(sel && LISTES[sel.type] && !multi.length ? [sel] : []), ...trouves] : trouves;
      const uniques = [...new Map(tous.map((x) => [x.type + ":" + x.id, x])).values()];
      multi = uniques.length > 1 ? uniques : [];
      sel = uniques.length === 1 ? uniques[0] : null;
      if (uniques.length > 1) message(`${uniques.length} éléments sélectionnés : glisser l'un d'eux pour tout déplacer, flèches du clavier, Suppr.`, 6000);
    }
    rendre();
  }
});

svg.addEventListener("dblclick", () => {
  if (outil === "poly" && poly.length >= 3) fermerPoly();
  if (outil === "cable" && cableEnCours.length >= 2) finirCable();
});

function debutSelection(e, p, cible) {
  const type = cible ? cible.dataset.type : null;
  const id = cible ? cible.dataset.id : null;
  const avant = JSON.stringify(plan);
  if (type === "arete") {
    const ch = aretesLiees(id, +cible.dataset.index, e.altKey || !lies());
    if (ch) action = { genre: "deplacer", quoi: "arete", id, ch, avant };
    else action = null;
  } else if (type === "sommet" && lies() && !e.altKey) {
    const pc = plan.pieces.find((x) => x.id === id), i = +cible.dataset.index, n = pc.points.length;
    const c1 = aretesLiees(id, (i + n - 1) % n), c2 = aretesLiees(id, i);
    if (c1 && c2 && c1.k !== c2.k) action = { genre: "deplacer", quoi: "coin", id, chaines: [c1, c2], avant };
    else action = { genre: "deplacer", quoi: "sommet", id, index: i, avant };
  } else if (type === "sommet") {
    action = { genre: "deplacer", quoi: "sommet", id, index: +cible.dataset.index, avant };
  } else if (type === "bout") {
    action = { genre: "deplacer", quoi: "bout", id, bout: cible.dataset.bout, avant };
  } else if (["symbole", "ouverture", "mur", "piece", "meuble", "cable"].includes(type)) {
    if (e.shiftKey || e.ctrlKey || e.metaKey) {                 // ajouter / retirer de la sélection
      if (!multi.length && sel && LISTES[sel.type]) multi = [sel];
      multi = multi.some((m) => m.type === type && m.id === id) ? multi.filter((m) => !(m.type === type && m.id === id)) : [...multi, { type, id }];
      sel = multi.length === 1 ? multi[0] : null;
      if (multi.length <= 1) multi = [];
      rendre();
      return;
    }
    if (multi.length && multi.some((m) => m.type === type && m.id === id)) {
      action = { genre: "deplacer", quoi: "groupe", depart: p, dernier: p, avant };
    } else {
      multi = [];
      sel = { type, id };
      action = { genre: "deplacer", quoi: type, id, depart: p, dernier: p, avant };
    }
    rendre();
  } else if (type === "fond" && plan.fond && !$("#fond-verrou").checked) {
    action = { genre: "deplacer", quoi: "fond", depart: p, dernier: p, avant };
  } else {
    // glisser sur le vide : rectangle de sélection (déplacer la vue : clic droit, molette ou Espace)
    if (!(e.shiftKey || e.ctrlKey)) { sel = null; multi = []; }
    action = { genre: "cadre", a: p, b: p, ajout: e.shiftKey || e.ctrlKey };
    rendre();
  }
  svg.setPointerCapture(e.pointerId);
}

function elementsDansCadre(a, b) {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  const dedans = (q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1;
  const out = [];
  for (const p of ici("pieces")) if (p.points.every(dedans)) out.push({ type: "piece", id: p.id });
  for (const m of ici("murs")) if (dedans(m.a) && dedans(m.b)) out.push({ type: "mur", id: m.id });
  for (const o of ici("ouvertures")) if (dedans([o.x1, o.y1]) && dedans([o.x2, o.y2])) out.push({ type: "ouverture", id: o.id });
  for (const s of ici("symboles")) if (dedans([s.x, s.y])) out.push({ type: "symbole", id: s.id });
  for (const m of ici("meubles")) if (dedans([m.x, m.y])) out.push({ type: "meuble", id: m.id });
  for (const c of ici("cables")) if (c.points.every(dedans)) out.push({ type: "cable", id: c.id });
  return out;
}

function deplacerSelection(dx, dy) {
  const groupe = selection();
  const deja = new Set(groupe.map((g) => g.type + ":" + g.id));
  for (const g of groupe) {
    if (g.type === "piece") {
      // la pièce emmène son contenu, sauf ce qui est déjà dans la sélection
      if (!plan.pieces.some((x) => x.id === g.id)) continue;
      deplacer("piece", g.id, dx, dy, deja);
    } else {
      deplacer(g.type, g.id, dx, dy);
    }
  }
}

function glisser(p) {
  const a = action;
  if (!a.bouge) {
    if (a.depart && distance(p, a.depart) < 3 / pxParMetre()) return;
    histo.push(a.avant); futur = []; modifie = true; a.bouge = true;
  }
  if (a.quoi === "arete") {
    poserA(a.ch, p[a.ch.k]);
  } else if (a.quoi === "coin") {
    for (const ch of a.chaines) poserA(ch, p[ch.k]);
  } else if (a.quoi === "sommet") {
    const pc = plan.pieces.find((x) => x.id === a.id);
    const i = a.index, n = pc.points.length;
    pc.points[i] = orthogonal(accrocher(p, { piece: pc.id, index: i }), pc.points[(i + n - 1) % n]);
  } else if (a.quoi === "bout") {
    const m = plan.murs.find((x) => x.id === a.id);
    m[a.bout] = orthogonal(accrocher(p, { mur: m.id }), m[a.bout === "a" ? "b" : "a"]);
  } else {
    const pas = $("#aimant").checked ? 0.05 : 0.001;
    const dx = Math.round((p[0] - a.dernier[0]) / pas) * pas, dy = Math.round((p[1] - a.dernier[1]) / pas) * pas;
    if (!dx && !dy) return;
    a.dernier = [a.dernier[0] + dx, a.dernier[1] + dy];
    if (a.quoi === "groupe") deplacerSelection(dx, dy); else deplacer(a.quoi, a.id, dx, dy);
  }
  rendre();
}

function deplacer(quoi, id, dx, dy, deja = null) {
  const bouge = (q) => [arr(q[0] + dx, 3), arr(q[1] + dy, 3)];
  if (quoi === "symbole") {
    const s = plan.symboles.find((x) => x.id === id);
    s.x = arr(s.x + dx, 3); s.y = arr(s.y + dy, 3);
    if (s.a_placer) { delete s.a_placer; delete s.piece_attendue; }
  } else if (quoi === "piece") {
    const pc = plan.pieces.find((x) => x.id === id);
    const contenus = [...plan.symboles.filter((s) => surNiveau(s) && dans([s.x, s.y], pc.points) && !s.a_placer
                                                && !(deja && deja.has("symbole:" + s.id))),
                      ...plan.meubles.filter((m) => surNiveau(m) && dans([m.x, m.y], pc.points) && !(deja && deja.has("meuble:" + m.id)))];
    const surBords = ici("ouvertures").filter((o) => !(deja && deja.has("ouverture:" + o.id)) && pc.points.some((q, i) => {
      const r = pc.points[(i + 1) % pc.points.length];
      return projeter([o.x1, o.y1], q, r).dist < 0.03 && projeter([o.x2, o.y2], q, r).dist < 0.03;
    }));
    pc.points = pc.points.map(bouge);
    for (const s of contenus) { s.x = arr(s.x + dx, 3); s.y = arr(s.y + dy, 3); }
    for (const o of surBords) { o.x1 += dx; o.y1 += dy; o.x2 += dx; o.y2 += dy; }
  } else if (quoi === "mur") {
    const m = plan.murs.find((x) => x.id === id);
    m.a = bouge(m.a); m.b = bouge(m.b);
  } else if (quoi === "meuble") {
    const m = plan.meubles.find((x) => x.id === id);
    m.x = arr(m.x + dx, 3); m.y = arr(m.y + dy, 3);
  } else if (quoi === "cable") {
    const c = plan.cables.find((x) => x.id === id);
    c.points = c.points.map(bouge);
  } else if (quoi === "ouverture") {
    const o = plan.ouvertures.find((x) => x.id === id);
    const c = [(o.x1 + o.x2) / 2 + dx, (o.y1 + o.y2) / 2 + dy];
    const w = murLePlusProche(c, 0.6);
    if (w) Object.assign(o, ouvertureSur(w.m, c, distance([o.x1, o.y1], [o.x2, o.y2])));
  } else if (quoi === "fond") {
    plan.fond.x = arr(plan.fond.x + dx, 3); plan.fond.y = arr(plan.fond.y + dy, 3);
  }
}

function apercuSurvol(p) {
  if (outil === "poly" && poly.length) {
    vider(C.temp);
    const q = orthogonal(accrocher(p), poly[poly.length - 1]);
    el("polyline", { points: [...poly, q].map((x) => x.join(",")).join(" "), class: "temp" }, C.temp);
    const t = el("text", { x: q[0] + 0.1, y: q[1] - 0.1, class: "temp-texte" }, C.temp);
    t.textContent = `${fmt(distance(poly[poly.length - 1], q))} m`;
  } else if (outil === "mur" && murDebut) {
    vider(C.temp);
    const q = orthogonal(accrocher(p), murDebut);
    el("line", { x1: murDebut[0], y1: murDebut[1], x2: q[0], y2: q[1], class: "temp", "stroke-width": 0.2 }, C.temp);
    const t = el("text", { x: q[0] + 0.1, y: q[1] - 0.1, class: "temp-texte" }, C.temp);
    t.textContent = `${fmt(distance(murDebut, q))} m`;
  } else if ((outil === "porte" || outil === "fenetre" || outil === "baie") && !genreSymbole) {
    vider(C.temp);
    const w = murLePlusProche(p, 0.5);
    if (w) {
      const o = ouvertureSur(w.m, w.pr.point, LARGEURS[outil]);
      el("line", { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, class: "temp", "stroke-width": 0.2 }, C.temp);
    }
  } else if (outil === "cable" && cableEnCours.length) {
    vider(C.temp);
    const q = orthogonal(accrocher(p), cableEnCours[cableEnCours.length - 1]);
    el("polyline", { points: [...cableEnCours, q].map((x) => x.join(",")).join(" "), class: "cable" }, C.temp);
    const t = el("text", { x: q[0] + 0.1, y: q[1] - 0.1, class: "temp-texte" }, C.temp);
    t.textContent = `${fmt(longueurChemin([...cableEnCours, q]), 1)} m`;
  } else if ((outil === "mesure" && mesure && !mesure.b) || (calibrage && calibrage.a)) {
    vider(C.temp);
    const a = mesure ? mesure.a : calibrage.a;
    el("line", { x1: a[0], y1: a[1], x2: p[0], y2: p[1], class: "temp" }, C.temp);
    const t = el("text", { x: p[0] + 0.1, y: p[1] - 0.1, class: "temp-texte" }, C.temp);
    t.textContent = `${fmt(distance(a, p))} m`;
  }
}

function clicPoly(p) {
  const q = orthogonal(accrocher(p), poly[poly.length - 1]);
  if (poly.length >= 3 && distance(q, poly[0]) < 12 / pxParMetre()) return fermerPoly();
  if (poly.length && distance(q, poly[poly.length - 1]) < 0.01) return;
  poly.push(q);
  apercuSurvol(p);
}
function fermerPoly() {
  const pts = poly.filter((q, i) => i === 0 || distance(q, poly[i - 1]) > 0.01);
  poly = [];
  vider(C.temp);
  if (pts.length < 3 || aire(pts) < 0.2) return;
  memoriser();
  const id = nid("p");
  plan.pieces.push({ id, nom: `Pièce ${plan.pieces.length + 1}`, type: "Autre", niveau, points: pts });
  sel = { type: "piece", id };
  choisirOutil("selection");
}
function clicMur(p) {
  const q = orthogonal(accrocher(p), murDebut);
  if (!murDebut) { murDebut = q; return; }
  if (distance(q, murDebut) < 0.05) return;
  memoriser();
  plan.murs.push({ id: nid("m"), a: murDebut, b: q, epaisseur: 0.2, niveau });
  murDebut = q;
  rendre();
}
function poserOuverture(p) {
  const w = murLePlusProche(p, 0.5);
  if (!w) return message("Clique sur un mur (le bord d'une pièce ou un mur seul).");
  memoriser();
  const id = nid("o");
  plan.ouvertures.push({ id, genre: outil, ...ouvertureSur(w.m, w.pr.point, LARGEURS[outil]), sens: 1, niveau });
  sel = { type: "ouverture", id };
  rendre();
}
function poserSymbole(p) {
  memoriser();
  const id = nid("s");
  const cat = PAR_GENRE[genreSymbole] || {};
  const s = { id, genre: genreSymbole, x: p[0], y: p[1], circuit: "", niveau };
  if (cat.puissance) s.puissance = cat.puissance;
  if (genreSymbole === "escalier" || genreSymbole === "trappe" || genreSymbole === "champ_pv")
    Object.assign(s, { largeur: cat.largeur || 0.9, longueur: cat.longueur || 3, angle: 0 });
  if (genreSymbole === "champ_pv") s.wc = PANNEAU_PV.wc;
  if (genreSymbole === "nord") s.angle = 0;
  if (genreSymbole === "interrupteur") s.commande = [];
  plan.symboles.push(s);
  sel = { type: "symbole", id };
  rendre();
}
function poserMeuble(p) {
  memoriser();
  const c = PAR_MEUBLE[genreMeuble];
  const id = nid("f");
  plan.meubles.push({ id, genre: genreMeuble, x: p[0], y: p[1], largeur: c.largeur, profondeur: c.profondeur, angle: 0, niveau });
  sel = { type: "meuble", id };
  rendre();
}
function clicCable(p) {
  const q = orthogonal(accrocher(p), cableEnCours[cableEnCours.length - 1]);
  if (cableEnCours.length && distance(q, cableEnCours[cableEnCours.length - 1]) < 0.02) return;
  cableEnCours.push(q);
  apercuSurvol(p);
}
function finirCable() {
  const pts = cableEnCours.filter((q, i) => i === 0 || distance(q, cableEnCours[i - 1]) > 0.02);
  cableEnCours = [];
  vider(C.temp);
  if (pts.length < 2) return;
  // cible devinée : l'appareil électrique le plus proche de l'arrivée
  const fin = pts[pts.length - 1];
  let cible = null, dmin = 0.6;
  for (const s of ici("symboles")) {
    if ((PAR_GENRE[s.genre] || {}).famille !== "elec") continue;
    const d = distance(fin, [s.x, s.y]);
    if (d < dmin) { dmin = d; cible = s.circuit ? { type: "circuit", nom: s.circuit } : { type: "symbole", id: s.id }; }
  }
  memoriser();
  const id = nid("c");
  plan.cables.push({ id, points: pts, cible, niveau });
  sel = { type: "cable", id };
  message(cible ? "Câble relié à l'appareil le plus proche (modifiable à droite)." : "Choisis à droite ce que ce câble alimente.", 6000);
  rendre();
}
function clicLiaison(e) {
  const cible = e.target.closest("[data-type=symbole]");
  if (!cible) return;
  const l = plan.symboles.find((x) => x.id === cible.dataset.id);
  if (!l || !["lumiere", "applique"].includes(l.genre)) return message("Clique une lumière (point lumineux ou applique).");
  memoriser();
  const s = liaisonSwitch();
  s.commande = s.commande || [];
  s.commande = s.commande.includes(l.id) ? s.commande.filter((x) => x !== l.id) : [...s.commande, l.id];
  rendre();
}
function clicMesure(p) {
  const q = accrocher(p);
  if (!mesure || mesure.b) { mesure = { a: q }; return; }
  mesure.b = q;
  vider(C.temp);
  el("line", { x1: mesure.a[0], y1: mesure.a[1], x2: q[0], y2: q[1], class: "temp" }, C.temp);
  const t = el("text", { x: q[0] + 0.1, y: q[1] - 0.1, class: "temp-texte" }, C.temp);
  t.textContent = `${fmt(distance(mesure.a, q))} m`;
  message(`Distance : ${fmt(distance(mesure.a, q))} m`);
}
function clicCalibrage(p) {
  if (!calibrage.a) { calibrage.a = p; message("Clique le second point.", 0); return; }
  const mesuree = distance(calibrage.a, p);
  calibrage = null; vider(C.temp);
  const reel = parseFloat((prompt(`Distance mesurée sur le plan : ${fmt(mesuree)} m.\nQuelle est la distance réelle (en mètres) ?`) || "").replace(",", "."));
  if (!(reel > 0) || mesuree < 0.01) { message("Mise à l'échelle annulée."); return; }
  memoriser();
  const k = reel / mesuree, f = plan.fond;
  f.x = arr(p[0] + (f.x - p[0]) * k, 3); f.y = arr(p[1] + (f.y - p[1]) * k, 3);
  f.echelle *= k;
  if (f.pdf) f.pdf.echelle = Math.round(f.echelle / metresParPixel({ ...f.pdf, echelle: 1 }));   // échelle du PDF tenue à jour
  message(`Fond mis à l'échelle (×${fmt(k, 3)})${f.pdf ? `, soit environ 1/${f.pdf.echelle}` : ""}. Tu peux décalquer les pièces.`);
  majFondOutils(); cadrer(); rendre();
}

// ---------------------------------------------------------------- clavier
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, select, textarea")) return;
  if (e.key === " ") { espace = true; e.preventDefault(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); annuler(); }
  else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) { e.preventDefault(); retablir(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); enregistrer(); }
  else if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey) cadrer();
  else if (e.key === "Escape") {
    if (outil === "cable" && cableEnCours.length >= 2) { finirCable(); return; }
    choisirOutil("selection"); sel = null; multi = []; rendre();
  }
  else if (e.key === "Enter" && outil === "cable" && cableEnCours.length >= 2) finirCable();
  else if ((e.key === "r" || e.key === "R") && sel && (sel.type === "meuble" || sel.type === "symbole")) {
    const x = sel.type === "meuble" ? plan.meubles.find((m) => m.id === sel.id) : plan.symboles.find((m) => m.id === sel.id);
    if (x && (sel.type === "meuble" || (x.genre === "escalier" || x.genre === "trappe"))) { memoriser(); x.angle = ((x.angle || 0) + 90) % 360; rendre(); }
  }
  else if (e.key === "Enter" && outil === "poly" && poly.length >= 3) fermerPoly();
  else if (e.key === "Backspace" && outil === "poly" && poly.length) { poly.pop(); vider(C.temp); }
  else if ((e.key === "Delete" || e.key === "Backspace") && selection().length) {
    memoriser();
    for (const g of selection()) plan[LISTES[g.type]] = plan[LISTES[g.type]].filter((x) => x.id !== g.id);
    sel = null; multi = []; rendre();
  }
  else if (e.key.startsWith("Arrow") && selection().length) {
    e.preventDefault();
    const pas = e.shiftKey ? 0.5 : 0.05;
    const d = { ArrowLeft: [-pas, 0], ArrowRight: [pas, 0], ArrowUp: [0, -pas], ArrowDown: [0, pas] }[e.key];
    memoriser();
    deplacerSelection(d[0], d[1]);
    rendre();
  }
});
document.addEventListener("keyup", (e) => { if (e.key === " ") espace = false; });

// ---------------------------------------------------------------- enregistrer / ouvrir
async function enregistrer() {
  plan.nom = $("#nom-plan").value.trim() || "Ma maison";
  try {
    const r = await ecrirePlan("/api/plan", plan);
    if (!r) return message("Rien n'a été enregistré : change le nom du plan, puis enregistre.", 8000);
    modifie = false;
    message(`Plan enregistré${r.copie ? " (copie datée faite)" : ""}.${alerteCopie(r)}`, r.alerte ? 12000 : undefined);
  } catch (err) { message("Enregistrement impossible : " + err.message, 8000); }
}
async function ouvrir() {
  const d = await api("/api/plans");
  const z = $("#liste-plans"); z.innerHTML = "";
  if (!d.plans.length) z.textContent = "Aucun plan enregistré.";
  for (const p of d.plans) {
    const ligne = document.createElement("div"); ligne.className = "ligne-plan"; z.appendChild(ligne);
    if (p.nom !== plan.nom) bouton(ligne, "🗑", async () => {
      if (!confirm(`Mettre « ${p.nom} » à la corbeille ? Il est déplacé dans le dossier « corbeille » des plans, rien n'est effacé.`)) return;
      try { await api("/api/plan/corbeille", { id: p.id }); message(`« ${p.nom} » est dans la corbeille.`); $("#d-ouvrir").close(); ouvrir(); }
      catch (err) { message("Corbeille impossible : " + err.message, 8000); }
    }, "danger").title = "Mettre ce plan à la corbeille (récupérable)";
    bouton(ligne, `${p.nom} — ${p.pieces} pièce(s), modifié le ${p.modifie.replace("T", " à ")}`, async () => {
      if (modifie && !confirm("Le plan actuel n'est pas enregistré. L'abandonner ?")) return;
      plan = await lirePlan(p.id);
      histo = []; futur = []; modifie = false; sel = null;
      $("#d-ouvrir").close();
      majFondOutils(); cadrer(); rendre();
    });
  }
  $("#d-ouvrir").showModal();
}

// ---------------------------------------------------------------- fond de plan
let dxfCourant = null;          // DXF lu pendant cette séance : permet de rechoisir les calques sans le recharger
let pdfCourant = null;          // PDF ouvert pendant cette séance : permet de changer de page
function majFondOutils() {
  $("#fond-outils").hidden = !plan.fond;
  // le champ fichier est vidé après chaque import : on affiche ici ce qui est chargé
  $("#fond-nom").textContent = plan.fond ? `Fond chargé : ${plan.fond.dxf ? plan.fond.dxf.nom + " (DXF)"
    : plan.fond.pdf ? `${plan.fond.pdf.nom} (PDF, page ${plan.fond.pdf.page}/${plan.fond.pdf.pages})` : "image"}` : "";
  $("#fond-pdf").hidden = !(plan.fond && plan.fond.pdf);
  if (plan.fond && plan.fond.pdf) {
    $("#pdf-page").value = plan.fond.pdf.page;
    $("#pdf-page").max = plan.fond.pdf.pages;
    $("#pdf-page").disabled = !pdfCourant || plan.fond.pdf.pages < 2;   // changer de page demande le fichier (pas gardé dans le plan)
    $("#pdf-echelle").value = plan.fond.pdf.echelle;
  }
  if (plan.fond) $("#fond-opacite").value = plan.fond.opacite ?? 0.6;
  rendreCalquesDxf();
}
function rendreCalquesDxf() {
  const z = $("#fond-calques");
  vider(z);
  z.hidden = !(dxfCourant && plan.fond && plan.fond.dxf);
  if (z.hidden) return;
  const t = document.createElement("p");
  t.className = "aide";
  t.textContent = `Calques du DXF (${plan.fond.dxf.nom}) : décoche ceux qui gênent (cotes, hachures, mobilier…).`;
  z.appendChild(t);
  const noms = Object.keys(dxfCourant.lu.calques).filter((c) => dxfCourant.lu.calques[c].n > 0).sort((a, b) => a.localeCompare(b));
  for (const c of noms) {
    const l = document.createElement("label");
    l.className = "case";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = dxfCourant.visibles.has(c);
    cb.addEventListener("change", () => {
      const v = new Set(dxfCourant.visibles);
      if (cb.checked) v.add(c); else v.delete(c);
      try { appliquerDxf(v, false); } catch (err) { cb.checked = !cb.checked; message(err.message, 5000); }
    });
    l.append(cb, ` ${c} (${dxfCourant.lu.calques[c].n})`);
    z.appendChild(l);
  }
  const b = document.createElement("button");
  b.id = "b-dxf-murs";
  b.textContent = "🧱 Transformer les traits en murs et pièces";
  b.title = "Cherche les murs dessinés en double trait sur les calques cochés, puis les pièces qu'ils ferment et leurs portes";
  b.addEventListener("click", () => dxfEnMurs());
  const aide = document.createElement("p");
  aide.className = "aide";
  aide.textContent = "Avant : ne laisse cochés que les calques des murs (décoche mobilier, cotes, hachures). "
    + "Les pièces prennent le nom écrit dedans (SÉJOUR, CH. 1…). Un nouvel essai remplace le précédent sur cet étage "
    + "(tes pièces tracées à la main sont gardées) ; Ctrl+Z pour annuler.";
  t.after(b, aide);                       // en haut : la liste des calques peut être longue
}
// Les murs dessinés en double trait dans le DXF deviennent de vrais murs du plan, posés exactement sur le fond.
function dxfEnMurs(src = dxfCourant) {
  let trouves;
  try { trouves = detecterMurs(src.lu, src.visibles); } catch (err) { return message(err.message, 8000); }
  if (!trouves.length) return message("Aucun mur trouvé : les murs doivent être dessinés en double trait (les deux faces). "
    + "Vérifie que le calque des murs est coché, sinon décalque-les à la main.", 10000);
  const k = plan.fond.echelle / src.echelle;                // si le fond a été remis à l'échelle depuis
  const P = ([x, y]) => [arr(plan.fond.x + (x - src.gaucheM) * k, 3), arr(plan.fond.y + (src.hautM - y) * k, 3)];
  // pièces et ouvertures, calculées dans le repère du dessin (y vers le haut) puis posées sur le plan
  const f = src.lu.facteur;
  const textes = src.lu.textes.map((t) => ({ x: t.x * f, y: t.y * f, texte: t.texte }));
  const auto = piecesDepuisMurs(trouves, textes);
  memoriser();
  const deCetEtage = (x) => x.dxf && x.niveau === niveau;
  const avant = plan.murs.filter(deCetEtage).length;
  plan.murs = plan.murs.filter((x) => !deCetEtage(x));
  plan.pieces = plan.pieces.filter((x) => !deCetEtage(x));
  plan.ouvertures = plan.ouvertures.filter((x) => !deCetEtage(x));
  for (const w of trouves) plan.murs.push({ id: nid("m"), a: P(w.a), b: P(w.b), epaisseur: arr(w.ep * k, 2), niveau, dxf: true });
  const aLaMain = plan.pieces.filter((x) => x.niveau === niveau);
  let gardees = 0, nbP = 0;
  for (const pc of auto.pieces) {
    const points = pc.points.map(P);
    if (aLaMain.some((m) => dans(centre(points), m.points) || dans(centre(m.points), points))) { gardees++; continue; }
    plan.pieces.push({ id: nid("p"), nom: pc.nom, type: TYPES.includes(pc.type) ? pc.type : "Autre", niveau, points, dxf: true });
    nbP++;
  }
  let nbO = 0;
  for (const o of auto.ouvertures) {
    const [a, b] = [P([o.x1, o.y1]), P([o.x2, o.y2])];
    const mil = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (plan.ouvertures.some((x) => x.niveau === niveau && distance([(x.x1 + x.x2) / 2, (x.y1 + x.y2) / 2], mil) < 0.3)) continue;
    plan.ouvertures.push({ id: nid("o"), genre: o.genre, ...(o.mode ? { mode: o.mode } : {}), x1: a[0], y1: a[1], x2: b[0], y2: b[1],
                           sens: 1, niveau, dxf: true });
    nbO++;
  }
  const eps = [...new Set(trouves.map((w) => Math.round(w.ep * k * 100)))].sort((x, y) => x - y).join(", ");
  const total = trouves.reduce((t, w) => t + Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) * k, 0);
  message(`${trouves.length} murs (${fmt(total, 1)} m, épaisseurs : ${eps} cm), ${nbP} pièce(s) et ${nbO} ouverture(s) créés`
    + `${avant ? " à la place de l'essai précédent" : ""}${gardees ? ` ; ${gardees} pièce(s) déjà tracée(s) à la main gardée(s)` : ""}. `
    + "Vérifie les noms et les types des pièces. Ctrl+Z pour annuler.", 14000);
  modifie = true;
  rendre();
}
// Coin haut-gauche d'un nouveau fond : à droite de ce qui est déjà dessiné (2 m d'écart), pour ne pas être caché sous les pièces
function placeLibre() {
  const pts = [];
  for (const pc of plan.pieces) pts.push(...pc.points);
  for (const m of plan.murs || []) pts.push(m.a, m.b);
  return [pts.length ? Math.max(...pts.map((q) => q[0])) + 2 : 0, pts.length ? Math.min(...pts.map((q) => q[1])) : 0];
}
// Dessine le DXF avec les calques choisis et le pose en fond, à la bonne échelle (1 unité du dessin = facteur mètres).
function appliquerDxf(visibles, nouveau, nom) {
  const r = svgDxf(dxfCourant.lu, visibles);
  const donnees = donneesSvg(r.svg);
  if (donnees.length > 20 * 1024 * 1024) throw new Error("Dessin trop lourd : décoche des calques (hachures, mobilier, cotes).");
  memoriser();
  if (nouveau) {
    const [x, y] = placeLibre();
    plan.fond = { donnees, largeur: r.largeur, hauteur: r.hauteur, x: arr(x, 2), y: arr(y, 2), echelle: r.echelle, opacite: 0.8,
                  dxf: { nom, unite: dxfCourant.lu.unite, devinee: dxfCourant.lu.devinee } };
  } else {
    // le coin haut-gauche bouge quand l'emprise change : on recale pour que le dessin reste à sa place
    const k = plan.fond.echelle / dxfCourant.echelle;           // si l'utilisateur a remis à l'échelle depuis
    plan.fond.x += (r.gaucheM - dxfCourant.gaucheM) * k;
    plan.fond.y += (dxfCourant.hautM - r.hautM) * k;
    Object.assign(plan.fond, { donnees, largeur: r.largeur, hauteur: r.hauteur, echelle: r.echelle * k });
  }
  dxfCourant = { ...dxfCourant, visibles, gaucheM: r.gaucheM, hautM: r.hautM, echelle: r.echelle };
  modifie = true;
  majFondOutils(); rendre();
  return r;
}
function importerDxf(fichier) {
  const lecteur = new FileReader();
  lecteur.onload = () => {
    const octets = new Uint8Array(lecteur.result);
    const format = formatDessin(octets);
    if (format === "dwg") return message("Fichier DWG : ce format est fermé. Dans ton logiciel de dessin, fais « Enregistrer sous » → DXF, puis importe le DXF.", 10000);
    if (format === "dxf-binaire") return message("DXF binaire non pris en charge : enregistre-le en DXF « ASCII » (texte).", 10000);
    let texte = new TextDecoder("utf-8").decode(octets);
    if (texte.includes("\uFFFD")) texte = new TextDecoder("windows-1252").decode(octets);   // anciens DXF en ANSI
    try {
      const lu = lireDxf(texte);
      const visibles = new Set(Object.keys(lu.calques).filter((c) => lu.calques[c].visible && lu.calques[c].n > 0));
      dxfCourant = { lu, visibles };
      const r = appliquerDxf(visibles, true, fichier.name.slice(0, 80));
      cadrer(); rendre();
      const taille = `${fmt(r.largeurM, 1)} × ${fmt(r.hauteurM, 1)} m`;
      message(lu.devinee
        ? `DXF importé (${taille}). L'unité n'était pas indiquée : j'ai supposé des ${lu.unite}. Vérifie une cote connue avec l'outil Mesure, sinon « Mettre à l'échelle ».`
        : `DXF importé à l'échelle (${taille}, unités : ${lu.unite}). Clique « Transformer les traits en murs » ou décalque-les à la main.`, 10000);
      if (lu.tronque) message("Dessin très chargé : une partie des traits n'a pas été reprise. Décoche les calques inutiles.", 8000);
    } catch (err) {
      message("Import DXF impossible : " + err.message, 8000);
    }
  };
  lecteur.readAsArrayBuffer(fichier);
}
$("#fichier-fond").addEventListener("change", (e) => {
  const f = e.target.files[0];
  if (!f) return;
  if (/\.(dxf|dwg)$/i.test(f.name)) { pdfCourant = null; importerDxf(f); e.target.value = ""; return; }   // vidé pour pouvoir réimporter le même fichier
  if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") { dxfCourant = null; importerPdf(f); e.target.value = ""; return; }
  const lecteur = new FileReader();
  lecteur.onload = () => {
    const img = new Image();
    img.onload = () => {
      // réduction à 2000 px de large pour garder un plan léger
      const k = Math.min(1, 2000 / img.width);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      memoriser();
      dxfCourant = null; pdfCourant = null;
      plan.fond = { donnees: c.toDataURL("image/jpeg", 0.85), largeur: c.width, hauteur: c.height,
                    x: 0, y: 0, echelle: 12 / c.width, opacite: 0.6 };
      majFondOutils(); cadrer(); rendre();
      message("Fond importé : clique « Mettre à l'échelle » puis deux points dont tu connais la distance.", 8000);
    };
    img.src = lecteur.result;
  };
  lecteur.readAsDataURL(f);
  e.target.value = "";
});
$("#fond-opacite").addEventListener("input", (e) => { if (plan.fond) { plan.fond.opacite = +e.target.value; modifie = true; rendre(); } });
$("#b-calibrer").addEventListener("click", () => { choisirOutil("selection"); calibrage = {}; message("Clique le premier point sur le scan.", 0); });
$("#b-retirer-fond").addEventListener("click", () => { memoriser(); plan.fond = null; dxfCourant = null; pdfCourant = null; majFondOutils(); rendre(); });

// ---------------------------------------------------------------- fond PDF (pdf.js, chargé seulement quand il sert)
const ECHELLE_PDF = /(?:[ée]chelle|ech\.?)\s*:?\s*1\s*[\/:]\s*(\d{1,4})\b|\b1\s*[\/:]\s*(20|25|50|75|100|125|150|200|250|500)\b/i;
let pdfjs = null;
async function chargerPdfjs() {
  if (!pdfjs) {
    pdfjs = await import("./pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("./pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  }
  return pdfjs;
}
// Échelle écrite sur la page (« Échelle 1/100 », « 1:50 »…), ou null
async function echelleLue(page) {
  try {
    const t = (await page.getTextContent()).items.map((x) => x.str).join(" ");
    const m = t.match(ECHELLE_PDF);
    const n = m && +(m[1] || m[2]);
    return n >= 10 && n <= 1000 ? n : null;
  } catch (err) { return null; }
}
async function rendrePagePdf(numero, nouveau) {
  const page = await pdfCourant.doc.getPage(numero);
  const base = page.getViewport({ scale: 1 });                       // en points (1/72 de pouce)
  const zoom = Math.min(200 / 72, 4000 / Math.max(base.width, base.height));
  const vue = page.getViewport({ scale: zoom });
  const c = document.createElement("canvas");
  c.width = Math.ceil(vue.width); c.height = Math.ceil(vue.height);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vue }).promise;
  const lue = await echelleLue(page);
  const echelle = lue || (nouveau ? 100 : plan.fond.pdf.echelle);
  const donnees = c.toDataURL("image/png");
  if (donnees.length > 20 * 1024 * 1024) throw new Error("page trop lourde à afficher.");
  memoriser();
  const pdf = { nom: pdfCourant.nom, page: numero, pages: pdfCourant.doc.numPages, echelle, ptParPx: 1 / zoom };
  const [x, y] = nouveau ? placeLibre() : [plan.fond.x, plan.fond.y];
  plan.fond = { donnees, largeur: c.width, hauteur: c.height, x: arr(x, 2), y: arr(y, 2),
                echelle: metresParPixel(pdf), opacite: nouveau ? 0.8 : plan.fond.opacite, pdf };
  modifie = true;
  majFondOutils(); if (nouveau) cadrer(); rendre();
  const taille = `${fmt(c.width * plan.fond.echelle, 1)} × ${fmt(c.height * plan.fond.echelle, 1)} m`;
  message(lue ? `PDF posé à l'échelle 1/${lue} lue sur le plan (${taille}). Vérifie une cote connue avec l'outil Mesure.`
              : `PDF posé à l'échelle 1/${echelle} (${taille}) : je n'ai pas trouvé l'échelle écrite sur le plan. `
                + "Corrige « Échelle du plan » ou utilise « Mettre à l'échelle » avec une cote connue.", 12000);
}
// 1 point = 25,4/72 mm sur le papier ; à l'échelle 1/N, 1 mm de papier = N mm en vrai
const metresParPixel = (pdf) => pdf.ptParPx * 25.4 / 72 / 1000 * pdf.echelle;
function importerPdf(fichier) {
  const lecteur = new FileReader();
  lecteur.onload = async () => {
    try {
      const lib = await chargerPdfjs();
      const doc = await lib.getDocument({ data: new Uint8Array(lecteur.result), isEvalSupported: false }).promise;
      pdfCourant = { doc, nom: fichier.name.slice(0, 80) };
      await rendrePagePdf(1, true);
      if (doc.numPages > 1) message(`PDF de ${doc.numPages} pages : la page 1 est affichée, choisis-en une autre dans « Page du PDF ».`, 8000);
    } catch (err) {
      pdfCourant = null;
      message("Import PDF impossible : " + (err.message || err), 8000);
    }
  };
  lecteur.readAsArrayBuffer(fichier);
}
$("#pdf-page").addEventListener("change", async (e) => {
  const n = Math.round(+e.target.value);
  if (!pdfCourant || !plan.fond || !plan.fond.pdf || n < 1 || n > pdfCourant.doc.numPages) return majFondOutils();
  try { await rendrePagePdf(n, false); } catch (err) { message("Page impossible à afficher : " + (err.message || err), 8000); }
});
// Plan PDF dessiné en vectoriel : mêmes murs, pièces et portes que pour un DXF
$("#b-pdf-murs").addEventListener("click", async () => {
  if (!plan.fond || !plan.fond.pdf) return;
  if (!pdfCourant) return message("Réimporte le PDF (le fichier n'est pas gardé dans le plan), puis clique à nouveau.", 8000);
  try {
    const lib = await chargerPdfjs();
    const page = await pdfCourant.doc.getPage(plan.fond.pdf.page);
    const vue = page.getViewport({ scale: 1 / plan.fond.pdf.ptParPx });         // mêmes pixels que l'image du fond
    const lu = await traitsPdf(page, lib.OPS, vue);
    if (lu.traits.reduce((n, t) => n + t.pts.length - 1, 0) < 4) return message("Ce PDF ne contient pas de traits (c'est sans doute un scan, une image) : "
      + "décalque les murs à la main avec les outils Pièce et Mur.", 10000);
    dxfEnMurs({ lu: commeDxf(lu, plan.fond.echelle), visibles: null, gaucheM: 0, hautM: 0, echelle: plan.fond.echelle });
  } catch (err) { message("Lecture des traits du PDF impossible : " + (err.message || err), 8000); }
});
$("#pdf-echelle").addEventListener("change", (e) => {
  const n = +e.target.value;
  if (!plan.fond || !plan.fond.pdf || !(n >= 1 && n <= 10000)) return majFondOutils();
  memoriser();
  plan.fond.pdf.echelle = n;
  plan.fond.echelle = metresParPixel(plan.fond.pdf);                // le coin haut-gauche reste en place
  modifie = true;
  majFondOutils(); rendre();
  message(`Échelle du PDF : 1/${n} (${fmt(plan.fond.largeur * plan.fond.echelle, 1)} m de large).`, 5000);
});

// ---------------------------------------------------------------- export
function svgPourExport() {
  const clone = svg.cloneNode(true);
  clone.querySelector("#fond-grille").remove();
  clone.querySelector("#c-temp").remove();
  const pts = [];
  for (const p of plan.pieces) pts.push(...p.points);
  for (const s of plan.symboles) pts.push([s.x, s.y]);
  for (const m of plan.murs) pts.push(m.a, m.b);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const box = pts.length ? [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) - Math.min(...xs) + 2, Math.max(...ys) - Math.min(...ys) + 2]
                         : [vb.x, vb.y, vb.w, vb.h];
  clone.setAttribute("viewBox", box.join(" "));
  clone.setAttribute("width", Math.round(box[2] * 100));
  clone.setAttribute("height", Math.round(box[3] * 100));
  const style = document.createElementNS(NS, "style");
  style.textContent = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText); } catch { return []; } }).join("\n");
  clone.insertBefore(style, clone.firstChild);
  const fondBlanc = el("rect", { x: box[0], y: box[1], width: box[2], height: box[3], fill: "#fff" });
  clone.insertBefore(fondBlanc, style.nextSibling);
  return clone;
}
function telecharger(nom, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$("#b-svg").addEventListener("click", () => {
  const s = new XMLSerializer().serializeToString(svgPourExport());
  telecharger(`${plan.nom}.svg`, new Blob([s], { type: "image/svg+xml" }));
});
$("#b-dxf").addEventListener("click", () => {
  const nb = plan.pieces.length + plan.murs.length;
  if (!nb) return message("Le plan est vide : rien à exporter.", 4000);
  const noms = Object.fromEntries(Object.entries(PAR_GENRE).map(([g, c]) => [g, c.nom || g]));
  telecharger(`${plan.nom}.dxf`, new Blob([octetsDxf(planEnDxf(plan, noms))], { type: "application/dxf" }));
  message("Plan exporté en DXF (en millimètres, un niveau à côté de l'autre, calques MURS, OUVERTURES, PIECES, TEXTES, SYMBOLES).", 8000);
});
$("#b-png").addEventListener("click", () => {
  const c = svgPourExport();
  const s = new XMLSerializer().serializeToString(c);
  const img = new Image();
  img.onload = () => {
    const can = document.createElement("canvas");
    can.width = +c.getAttribute("width"); can.height = +c.getAttribute("height");
    can.getContext("2d").drawImage(img, 0, 0);
    can.toBlob((b) => telecharger(`${plan.nom}.png`, b));
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
});
$("#b-imprimer").addEventListener("click", () => { $("#d-export").close(); cadrer(); setTimeout(() => window.print(), 200); });

// Dossier électrique : une page par niveau (plan sans fond ni grille) + légende des symboles avec leur nombre.
// S'ouvre dans un nouvel onglet ; « Enregistrer au format PDF » dans la fenêtre d'impression.
function dossierElectrique() {
  $("#d-export").close();
  const garde = { niveau, sel, multi, dessous: $("#voir-dessous").checked, zonage: $("#voir-zonage").checked };
  const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pages = [];
  $("#voir-dessous").checked = $("#voir-zonage").checked = false;
  sel = null; multi = [];
  try {
    for (const n of plan.niveaux.slice().sort((a, b) => b.altitude - a.altitude)) {
      niveau = n.id;
      rendre();
      const clone = svgPourExport();
      const pts = [];
      for (const p of ici("pieces")) pts.push(...p.points);
      for (const s of ici("symboles")) pts.push([s.x, s.y]);
      if (pts.length) {                                    // cadrage sur ce niveau seulement
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const box = [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) - Math.min(...xs) + 2, Math.max(...ys) - Math.min(...ys) + 2];
        clone.setAttribute("viewBox", box.join(" "));
        const fond = clone.querySelector("rect[fill='#fff']");
        if (fond) { fond.setAttribute("x", box[0]); fond.setAttribute("y", box[1]); fond.setAttribute("width", box[2]); fond.setAttribute("height", box[3]); }
      }
      clone.removeAttribute("width"); clone.removeAttribute("height");
      clone.querySelector("style")?.remove();             // les styles vont dans la page du dossier
      const compte = {};
      for (const s of ici("symboles")) compte[s.genre] = (compte[s.genre] || 0) + 1;
      const familles = { elec: "Électricité", reseau: "Réseau", plomberie: "Plomberie", aspiration: "Aspiration centralisée", solaire: "Solaire", repere: "Repères" };
      const lignes = Object.entries(compte)
        .map(([g, nb]) => ({ g, nb, cat: PAR_GENRE[g] || { nom: g, famille: "repere" } }))
        .sort((a, b) => Object.keys(familles).indexOf(a.cat.famille) - Object.keys(familles).indexOf(b.cat.famille) || a.cat.nom.localeCompare(b.cat.nom))
        .map(({ g, nb, cat }) => `<tr><td>${icone(g, cat.famille).outerHTML}</td><td>${echapper(cat.nom)}</td>`
                                + `<td>${familles[cat.famille] || ""}</td><td class="nb">${nb}</td></tr>`).join("");
      const surface = ici("pieces").reduce((t, p) => t + aire(p.points), 0);
      pages.push(`<section><h1>${echapper(plan.nom)} – ${echapper(n.nom)}</h1>
        <p class="info">${ici("pieces").length} pièce(s) · ${fmt(surface, 1)} m² · ${ici("symboles").length} symbole(s)</p>
        <div class="plan">${new XMLSerializer().serializeToString(clone)}</div>
        ${lignes ? `<table><thead><tr><th></th><th>Symbole</th><th>Famille</th><th>Nombre</th></tr></thead><tbody>${lignes}</tbody></table>` : ""}
      </section>`);
    }
  } finally {
    niveau = garde.niveau; sel = garde.sel; multi = garde.multi; $("#voir-dessous").checked = garde.dessous; $("#voir-zonage").checked = garde.zonage;
    rendre();
  }
  // fiches de câblage des araignées, à la suite des plans
  const pieceDe = (s) => (pieceDuPoint([s.x, s.y], s.niveau || plan.niveaux[0].id) || {}).nom || "";
  const nomNiveau = (s) => (plan.niveaux.find((x) => x.id === s.niveau) || plan.niveaux[0]).nom;
  pages.push(htmlFiches(fichesAraignees(plan, pieceDe), pieceDe, echapper, nomNiveau));
  const niveauDe = (id) => plan.niveaux.find((x) => x.id === id) || plan.niveaux[0];
  pages.push(htmlBranchements(circuitsPrises(plan, niveauDe, pieceDe), echapper));
  pages.push(htmlSpeciaux(circuitsSpeciaux(plan, pieceDe), echapper));
  // la page du dossier (même origine) récupère ce contenu : pas de style ni de script en ligne (politique de sécurité)
  window.__ostalDossier = { titre: `${plan.nom} – dossier électrique`, html: pages.join("") };
  const w = window.open("dossier.html", "_blank");
  if (!w) { window.__ostalDossier = null; message("Le navigateur a bloqué le nouvel onglet : autorise les fenêtres pour Ostal Plan.", 6000); }
}
$("#b-dossier").addEventListener("click", dossierElectrique);

function dossierPlomberie() {
  $("#d-export").close();
  const echapper = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const niveauDe = (id) => plan.niveaux.find((x) => x.id === id) || plan.niveaux[0];
  const pieceDe = (s) => (pieceDuPoint([s.x, s.y], s.niveau || plan.niveaux[0].id) || {}).nom || "";
  const r = calculerPlomberie(plan, niveauDe, pieceDe), pluie = calculerPluie(plan, niveauDe, pieceDe);
  if (!r.points.length && !r.evacuations.length && !pluie) { message("Aucun point d'eau ni évacuation sur le plan (groupe Plomberie).", 5000); return; }
  window.__ostalDossier = { titre: `${plan.nom} – dossier plomberie`,
                            html: (r.points.length || r.evacuations.length ? htmlPlomberie(r, echapper) + htmlPlomberieSchemas(r, echapper) : "")
                                  + (pluie ? htmlPluie(pluie, echapper) : "") };
  const w = window.open("dossier.html", "_blank");
  if (!w) { window.__ostalDossier = null; message("Le navigateur a bloqué le nouvel onglet : autorise les fenêtres pour Ostal Plan.", 6000); }
}
$("#b-plomberie").addEventListener("click", dossierPlomberie);

const echapperHtml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function ouvrirDossier(titre, html, format = "a4") {
  window.__ostalDossier = { titre, html, format };
  const w = window.open("dossier.html", "_blank");
  if (!w) { window.__ostalDossier = null; message("Le navigateur a bloqué le nouvel onglet : autorise les fenêtres pour Ostal Plan.", 6000); }
}
$("#b-metres").addEventListener("click", () => {
  $("#d-export").close();
  if (!plan.pieces.length) { message("Aucune pièce sur le plan.", 4000); return; }
  ouvrirDossier(`${plan.nom} – métrés`, htmlMetres(metres(plan), echapperHtml));
});
$("#b-metres-csv").addEventListener("click", () => {
  $("#d-export").close();
  if (!plan.pieces.length) { message("Aucune pièce sur le plan.", 4000); return; }
  telecharger(`${plan.nom} - metres.csv`, new Blob([csvMetres(metres(plan))], { type: "text/csv;charset=utf-8" }));
});
$("#b-chauffage").addEventListener("click", () => {
  $("#d-export").close();
  if (!plan.pieces.length) { message("Aucune pièce sur le plan.", 4000); return; }
  const c = plan.parois ? chauffageParParois(plan) : chauffage(plan, plan.isolation || "bonne", plan.climat || "froid");
  ouvrirDossier(`${plan.nom} – chauffage`, htmlChauffage(c, echapperHtml));
});
$("#b-isolation").addEventListener("click", () => {
  $("#d-export").close();
  if (!plan.pieces.length) { message("Aucune pièce sur le plan.", 4000); return; }
  if (!plan.parois) message("Valeurs par défaut : règle l'isolant de chaque paroi dans Réglages → Isolation des parois.", 6000);
  ouvrirDossier(`${plan.nom} – isolation`, htmlIsolation(plan, echapperHtml));
});
$("#b-isolation-csv").addEventListener("click", () => {
  $("#d-export").close();
  if (!plan.pieces.length) { message("Aucune pièce sur le plan.", 4000); return; }
  telecharger(`${plan.nom} - pertes de chaleur.csv`, new Blob([csvIsolation(plan)], { type: "text/csv;charset=utf-8" }));
});

// zonage jour/nuit et plan noir et blanc : dessinés par dessins.js, une page par niveau
$("#b-zonage").addEventListener("click", () => {
  $("#d-export").close();
  if (!plan.pieces.length) { message("Aucune pièce sur le plan.", 4000); return; }
  ouvrirDossier(`${plan.nom} – zonage jour-nuit`, htmlZonage(plan, { format: $("#zonage-format").value }), $("#zonage-format").value);
});
const optionsNB = () => ({ noms: $("#nb-noms").checked, meubles: $("#nb-meubles").checked, format: $("#nb-format").value });
function planADessiner() {
  $("#d-export").close();
  if (plan.pieces.length + plan.murs.length) return true;
  message("Le plan est vide : rien à exporter.", 4000);
  return false;
}
$("#b-nb-pdf").addEventListener("click", () => {
  if (planADessiner()) ouvrirDossier(`${plan.nom} – noir et blanc`, htmlNoirBlanc(plan, optionsNB()), optionsNB().format);
});
$("#b-nb-svg").addEventListener("click", async () => {
  if (!planADessiner()) return;
  const feuilles = feuillesNoirBlanc(plan, optionsNB());
  for (const [i, f] of feuilles.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 400));               // un fichier par niveau, l'un après l'autre
    telecharger(`${plan.nom} - ${f.nom} - noir et blanc.svg`, new Blob([f.svg], { type: "image/svg+xml" }));
  }
  if (feuilles.length > 1) message(`${feuilles.length} fichiers SVG, un par niveau. Si le navigateur le demande, autorise plusieurs téléchargements.`, 7000);
});

// ---------------------------------------------------------------- Ostal Tableau
async function ouvrirSynchro() {
  plan.nom = $("#nom-plan").value.trim() || plan.nom;
  const sel_ = $("#synchro-projet");
  sel_.innerHTML = "";
  $("#synchro-apercu").innerHTML = "";
  $("#b-synchro-ok").disabled = true;
  try {
    const d = await api("/api/tableau/projets");
    const nomFichier = plan.nom.replace(/[^\w\- ]/g, "").trim().replace(/ /g, "_") || "plan";
    const choix = new Set(d.projets);
    for (const p of d.projets) { const o = document.createElement("option"); o.value = p; o.textContent = p; sel_.appendChild(o); }
    if (!choix.has(nomFichier)) {
      const o = document.createElement("option"); o.value = nomFichier; o.textContent = `Nouveau projet : ${nomFichier}`; sel_.appendChild(o);
    }
    sel_.value = plan.lien_tableau && choix.has(plan.lien_tableau) ? plan.lien_tableau : (choix.has(nomFichier) ? nomFichier : nomFichier);
    if (!d.dossier) $("#synchro-apercu").textContent = "Ostal Tableau introuvable à côté d'Ostal Plan (…\\ostal-tableau\\projets).";
  } catch (err) { $("#synchro-apercu").textContent = err.message; }
  $("#d-synchro").showModal();
}
function priorite() { return document.querySelector("input[name=priorite]:checked").value; }
async function apercuSynchro() {
  const z = $("#synchro-apercu");
  z.textContent = "Comparaison…";
  try {
    const r = await api("/api/synchro/apercu", { plan, tableau: $("#synchro-projet").value, priorite: priorite() });
    z.innerHTML = "";
    const p = document.createElement("p");
    p.textContent = (r.tableau_existe ? "" : "Le projet sera créé dans Ostal Tableau. ") +
      `${r.vers_tableau} changement(s) vers Ostal Tableau, ${r.vers_plan} vers le plan, ${r.conflits} conflit(s).` +
      (plan.symboles.some((s) => s.genre === "tableau") ? "" : " Astuce : pose le symbole « Tableau électrique » pour calculer les longueurs de câble.");
    z.appendChild(p);
    const lg = r.longueurs || [];
    if (lg.length) {
      const d = document.createElement("details");
      const s = document.createElement("summary");
      s.textContent = `Et ${lg.length} longueur(s) de câble recalculée(s) depuis le plan`;
      d.appendChild(s);
      const t = document.createElement("table");
      const th = t.insertRow();
      ["Pièce", "Élément", "Avant (m)", "Après (m)"].forEach((x) => { const c = document.createElement("th"); c.textContent = x; th.appendChild(c); });
      for (const c of lg) {
        const tr = t.insertRow();
        tr.insertCell().textContent = c.piece || "—";
        tr.insertCell().textContent = c.objet + (c.circuit ? ` (${c.circuit})` : "");
        tr.insertCell().textContent = c.avant;
        tr.insertCell().textContent = c.apres;
      }
      d.appendChild(t);
      z.appendChild(d);
    }
    if (r.changements.length) {
      const t = document.createElement("table");
      const th = t.insertRow();
      ["Pièce", "Élément", "Plan", "Ostal Tableau", "Résultat", ""].forEach((x) => { const c = document.createElement("th"); c.textContent = x; th.appendChild(c); });
      for (const c of r.changements) {
        const tr = t.insertRow();
        tr.insertCell().textContent = c.piece || "—";
        tr.insertCell().textContent = c.objet + (c.circuit ? ` (${c.circuit})` : "");
        tr.insertCell().textContent = c.P;
        tr.insertCell().textContent = c.T;
        tr.insertCell().textContent = c.final;
        const s = tr.insertCell();
        s.textContent = c.sens === "conflit" ? "désaccord" : c.final !== c.T ? "→ Ostal Tableau" : "→ plan";
        s.className = c.sens === "conflit" ? "sens-conflit" : c.final !== c.T ? "sens-tableau" : "sens-plan";
      }
      z.appendChild(t);
    }
    $("#b-synchro-ok").disabled = false;
  } catch (err) { z.textContent = err.message; }
}
async function appliquerSynchro() {
  try {
    const r = await ecrirePlan("/api/synchro/appliquer", { plan, tableau: $("#synchro-projet").value, priorite: priorite() });
    if (!r) return;                       // écrasement refusé : rien n'a été écrit, ni ici ni dans Ostal Tableau
    memoriser();
    plan = normaliser(r.plan);
    modifie = false;
    $("#d-synchro").close();
    rendre();
    const n = plan.symboles.filter((s) => s.a_placer).length;
    message(`Échange fait avec Ostal Tableau (« ${r.tableau} »). ${n ? n + " symbole(s) orange à placer. " : ""}` +
            "Dans Ostal Tableau, rouvre le projet pour voir les changements." + alerteCopie(r), 12000);
  } catch (err) { $("#synchro-apercu").textContent = err.message; }
}

// ---------------------------------------------------------------- vue 3D
async function basculerVue() {
  const d3 = $("#vue3d");
  if (vue3d) {
    vue3d.detruire(); vue3d = null; d3.hidden = true; svg.style.display = "";
    $("#b-vue").textContent = "🧊 Vue 3D";
    cadrer();
    return;
  }
  svg.style.display = "none"; d3.hidden = false; majDefilement();
  $("#b-vue").textContent = "📐 Plan 2D";
  const mod = await import("./vue3d.js");
  vue3d = mod.creer(d3, plan, PAR_GENRE, PAR_MEUBLE, niveau);
}

// ---------------------------------------------------------------- démarrage
const GROUPES_ELEC = [
  ["Prises", ["prise", "prise20", "prise_plan", "prise_ext"]],
  ["Éclairage", ["lumiere", "applique", "balisage", "volet"]],
  ["Électroménager", ["plaque", "plaque_tri", "four", "lave_linge", "lave_vaisselle", "seche_linge", "congelateur"]],
  ["Chauffage, eau chaude, ventilation", ["radiateur", "chauffe_eau", "vmc", "pac"]],
  ["Véhicule électrique", ["prise_ve", "borne_ve"]],
  ["Atelier", ["pont_elevateur", "compresseur", "prise32"]],
];
function palette() {
  const zones = {};
  for (const [nom, genres] of GROUPES_ELEC) {
    const d = document.createElement("details"); d.className = "sous"; d.open = nom !== "Véhicule électrique" && nom !== "Atelier";
    const su = document.createElement("summary"); su.textContent = nom; d.appendChild(su);
    const g = document.createElement("div"); g.className = "symboles"; d.appendChild(g);
    $("#sym-elec").appendChild(d);
    for (const x of genres) zones[x] = g;
  }
  let autres = null;
  for (const c of CAT) {
    const b = document.createElement("button");
    b.dataset.genre = c.genre; b.title = c.nom;
    b.appendChild(icone(c.genre, c.famille));
    const s = document.createElement("span"); s.textContent = c.nom; b.appendChild(s);
    b.addEventListener("click", () => choisirOutil("symbole", c.genre));
    if (c.famille === "elec") {
      if (!zones[c.genre]) {
        if (!autres) {
          const d = document.createElement("details"); d.className = "sous"; d.open = true;
          const su = document.createElement("summary"); su.textContent = "Autres"; d.appendChild(su);
          autres = document.createElement("div"); autres.className = "symboles"; d.appendChild(autres);
          $("#sym-elec").appendChild(d);
        }
        zones[c.genre] = autres;
      }
      zones[c.genre].appendChild(b);
    } else $({ reseau: "#sym-reseau", plomberie: "#sym-plomberie", aspiration: "#sym-aspiration", solaire: "#sym-solaire" }[c.famille] || "#sym-repere").appendChild(b);
  }
}

function paletteMeubles() {
  for (const m of MEUBLES) {
    const b = document.createElement("button");
    b.dataset.meuble = m.genre; b.title = `${m.nom} (${fmt(m.largeur)} × ${fmt(m.profondeur)} m)`;
    const ic = document.createElementNS(NS, "svg");
    const k = Math.max(m.largeur, m.profondeur);
    ic.setAttribute("viewBox", `${-k / 2 - 0.05} ${-k / 2 - 0.05} ${k + 0.1} ${k + 0.1}`);
    el("rect", { x: -m.largeur / 2, y: -m.profondeur / 2, width: m.largeur, height: m.profondeur, rx: 0.04, fill: m.couleur,
                 stroke: "#6b5a45", "stroke-width": k / 30 }, ic);
    b.appendChild(ic);
    const s = document.createElement("span"); s.textContent = m.nom.split(" (")[0]; b.appendChild(s);
    b.addEventListener("click", () => choisirOutil("meuble", null, m.genre));
    $("#meubles").appendChild(b);
  }
}

// ---------------------------------------------------------------- pièces par surface
function boiteNiveau() {
  const pts = ici("pieces").flatMap((p) => p.points);
  if (!pts.length) return null;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
function dimensionsPour(surface, largeur) {
  if (largeur > 0.3) return [largeur, surface / largeur];
  const w = Math.sqrt(surface * 1.25);           // forme proche du carré, un peu plus large que profonde
  return [Math.round(w * 20) / 20, surface / (Math.round(w * 20) / 20)];
}
function apercuPieceSurface() {
  const s = parseFloat($("#ps-surface").value.replace(",", ".")) || 0;
  const l = parseFloat(String($("#ps-largeur").value).replace(",", ".")) || 0;
  if (s <= 0) { $("#ps-apercu").textContent = ""; return; }
  const [w, h] = dimensionsPour(s, l);
  $("#ps-apercu").textContent = `Dimensions : ${fmt(w)} m × ${fmt(h)} m`;
}
function ouvrirPieceSurface() {
  const t = $("#ps-type");
  if (!t.options.length) for (const x of TYPES) { const o = document.createElement("option"); o.value = x; o.textContent = x; t.appendChild(o); }
  t.value = "Chambre";
  apercuPieceSurface();
  $("#d-piece-surface").showModal();
}
function creerPieceSurface() {
  const s = parseFloat($("#ps-surface").value.replace(",", ".")) || 0;
  const l = parseFloat(String($("#ps-largeur").value).replace(",", ".")) || 0;
  if (s < 1) return;
  const [w, h] = dimensionsPour(s, l);
  const b = boiteNiveau();
  const x0 = b ? b.x1 : 0, y0 = b ? b.y0 : 0;   // posée à droite des pièces existantes, contre elles
  memoriser();
  const id = nid("p");
  plan.pieces.push({ id, nom: $("#ps-nom").value.trim() || "Pièce", type: $("#ps-type").value, niveau, surface_fixe: arr(s, 2),
                     points: [[x0, y0], [arr(x0 + w, 3), y0], [arr(x0 + w, 3), arr(y0 + h, 3)], [x0, arr(y0 + h, 3)]] });
  sel = { type: "piece", id };
  $("#d-piece-surface").close();
  cadrer(); rendre();
  message(`Pièce de ${fmt(s, 1)} m² créée (${fmt(w)} × ${fmt(h)} m) : fais-la glisser à sa place.`, 6000);
}

// Rangement « treemap carré » : des rectangles accolés de surfaces exactes dans un rectangle de base.
function squarifier(valeurs, x, y, w, h) {
  const out = [];
  let reste = valeurs.slice();
  const pire = (ligne, cote) => {
    const s = ligne.reduce((a, v) => a + v.surface, 0);
    return Math.max(...ligne.map((v) => Math.max((cote * cote * v.surface) / (s * s), (s * s) / (cote * cote * v.surface))));
  };
  while (reste.length) {
    const cote = Math.min(w, h);
    let ligne = [reste[0]];
    let i = 1;
    while (i < reste.length && pire([...ligne, reste[i]], cote) <= pire(ligne, cote)) { ligne.push(reste[i]); i++; }
    reste = reste.slice(i);
    const s = ligne.reduce((a, v) => a + v.surface, 0);
    if (w >= h) {                                   // colonne à gauche
      const lw = s / h; let cy = y;
      for (const v of ligne) { const vh = v.surface / lw; out.push({ ...v, x, y: cy, w: lw, h: vh }); cy += vh; }
      x += lw; w -= lw;
    } else {                                        // rangée en haut
      const lh = s / w; let cx = x;
      for (const v of ligne) { const vw = v.surface / lh; out.push({ ...v, x: cx, y, w: vw, h: lh }); cx += vw; }
      y += lh; h -= lh;
    }
  }
  return out;
}

const EXEMPLE_MAISON = [["Séjour", "Séjour", 32], ["Cuisine", "Cuisine", 12], ["Chambre 1", "Chambre", 13], ["Chambre 2", "Chambre", 11],
                        ["Chambre 3", "Chambre", 10], ["Salle de bain", "Salle de bain", 7], ["WC", "WC", 2], ["Cellier", "Cellier / buanderie", 4]];
function ligneMaison(nom = "", type = "Chambre", surface = "") {
  const tr = document.createElement("tr");
  const i1 = document.createElement("input"); i1.value = nom; i1.placeholder = "Nom";
  const sel_ = document.createElement("select");
  for (const x of TYPES) { const o = document.createElement("option"); o.value = x; o.textContent = x; sel_.appendChild(o); }
  sel_.value = type;
  const i3 = document.createElement("input"); i3.type = "number"; i3.min = "1"; i3.step = "0.5"; i3.value = surface;
  const sup = document.createElement("button"); sup.textContent = "✕"; sup.title = "Retirer";
  sup.addEventListener("click", () => { tr.remove(); resumeMaison(); });
  [i1, sel_, i3].forEach((e) => { e.addEventListener("input", resumeMaison); const td = tr.insertCell(); td.appendChild(e); });
  tr.insertCell().appendChild(sup);
  $("#ms-pieces tbody").appendChild(tr);
}
function piecesMaison() {
  return [...$("#ms-pieces tbody").rows].map((tr) => {
    const [a, b, c] = tr.querySelectorAll("input, select");
    return { nom: a.value.trim(), type: b.value, surface: parseFloat(String(c.value).replace(",", ".")) || 0 };
  }).filter((p) => p.nom && p.surface > 0);
}
function resumeMaison() {
  const ps = piecesMaison();
  const somme = ps.reduce((a, p) => a + p.surface, 0);
  const total = parseFloat(String($("#ms-total").value).replace(",", ".")) || 0;
  let t = `${ps.length} pièce(s), ${fmt(somme, 1)} m²`;
  if ($("#ms-couloir").checked) t += total ? ` ; couloir compris dans les ${fmt(total, 0)} m²` : " + le couloir";
  else if (total > somme + 0.5) t += ` ; dégagement ajouté : ${fmt(total - somme, 1)} m²`;
  else if (total && total < somme - 0.5) t += ` ; attention : ${fmt(somme - total, 1)} m² de plus que la surface totale indiquée`;
  $("#ms-resume").textContent = t;
}
function ouvrirMaisonSurface() {
  if (!$("#ms-pieces tbody").rows.length) {
    const existantes = ici("pieces");
    if (existantes.length) existantes.forEach((p) => ligneMaison(p.nom, p.type || "Autre", arr(aire(p.points), 1)));
    else ligneMaison("Séjour", "Séjour", 30);
  }
  resumeMaison();
  $("#d-maison-surface").showModal();
}
function disposerMaison() {
  const ps = piecesMaison();
  if (!ps.length) return;
  const somme = ps.reduce((a, p) => a + p.surface, 0);
  const total = parseFloat(String($("#ms-total").value).replace(",", ".")) || 0;
  const ratio = Math.min(4, Math.max(1, parseFloat(String($("#ms-ratio").value).replace(",", ".")) || 1.5));
  const b = boiteNiveau();
  const remplacer = $("#ms-remplacer").checked;
  const x0 = remplacer || !b ? 0 : b.x1 + 1, y0 = remplacer || !b ? 0 : b.y0;
  const fauteuil = $("#ms-fauteuil").checked;
  const avecCouloir = $("#ms-couloir").checked;
  let rects, portes = [], W, H, remarques = [];
  if (avecCouloir) {
    const c = Math.max(fauteuil ? ACCES.couloir_conseil : 0.9, parseFloat(String($("#ms-couloir-largeur").value).replace(",", ".")) || 1.2);
    ({ rects, portes, W, H, remarques } = maisonAvecCouloir(ps.filter((p) => p.nom !== "Dégagement"), total, ratio, c, x0, y0,
                                                           fauteuil ? ACCES.porte_conseil : LARGEURS.porte));
    if (fauteuil && !plan.accessible) plan.accessible = true;
  } else {
    if (total > somme + 0.5) ps.push({ nom: "Dégagement", type: "Entrée / couloir", surface: total - somme });
    const S = ps.reduce((a, p) => a + p.surface, 0);
    W = Math.sqrt(S * ratio); H = S / W;
    rects = squarifier(ps.slice().sort((a, c) => c.surface - a.surface), x0, y0, W, H);
  }
  memoriser();
  if (remplacer) {
    plan.pieces = plan.pieces.filter((p) => !surNiveau(p));
    plan.ouvertures = plan.ouvertures.filter((o) => !surNiveau(o));
  }
  const r5 = (v) => Math.round(v * 100) / 100;          // au centimètre : les murs communs restent alignés
  for (const r of rects) {
    const ax = r5(r.x), ay = r5(r.y), bx = r5(r.x + r.w), by = r5(r.y + r.h);
    const points = r.points ? r.points.map(([px, py]) => [r5(px), r5(py)]) : [[ax, ay], [bx, ay], [bx, by], [ax, by]];
    const piece = { id: nid("p"), nom: r.nom, type: r.type, niveau, points };
    if (r.type !== "Entrée / couloir" && r.surface) piece.surface_fixe = arr(r.surface, 2);
    plan.pieces.push(piece);
  }
  for (const o of portes) plan.ouvertures.push({ id: nid("o"), genre: "porte", sens: 1, niveau, ...o,
                                                 x1: r5(o.x1), y1: r5(o.y1), x2: r5(o.x2), y2: r5(o.y2) });
  sel = null; multi = [];
  $("#d-maison-surface").close();
  cadrer(); rendre();
  let t = `${rects.length} pièces disposées sur ${fmt(W)} × ${fmt(H)} m`;
  if (portes.length) t += `, ${portes.length} portes posées`;
  message(t + ". " + (remarques.length ? remarques.join(" ") : "Ajuste-les à la souris (coins, largeur, surface)."), 10000);
}

// Pièces réparties de part et d'autre d'un couloir qui traverse la maison dans sa longueur.
// Chaque pièce donne sur le couloir (sauf petites pièces regroupées, signalées) ; porte d'entrée au bout du couloir.
function maisonAvecCouloir(ps, total, ratio, c, x0, y0, largeurPorte) {
  const Sp = ps.reduce((a, p) => a + p.surface, 0);
  let W;
  if (total > Sp + c) W = Math.sqrt(total * ratio);
  else W = (c + Math.sqrt(c * c + 4 * Sp / ratio)) * ratio / 2;     // W·(W/ratio) = Sp + W·c
  const reste = total ? total - W * c - Sp : 0;
  const liste = ps.slice();
  if (reste > 0.5) liste.push({ nom: "Dégagement", type: "Entrée / couloir", surface: reste });
  // deux côtés équilibrés en surface
  const cotes = [[], []], somme = [0, 0];
  for (const p of liste.slice().sort((a, b) => b.surface - a.surface)) {
    const i = somme[0] <= somme[1] ? 0 : 1; cotes[i].push(p); somme[i] += p.surface;
  }
  const h = [somme[0] / W, somme[1] / W];
  const H = h[0] + c + h[1];
  const yc = y0 + h[0];                                      // haut du couloir
  const rects = [], portes = [], remarques = [];
  const derriere = [];
  for (const k of [0, 1]) {
    if (!cotes[k].length) continue;
    // colonnes : une pièce par colonne, les petites (moins de 1,40 m de large) regroupées et empilées
    const cols = [];
    let att = [];
    for (const p of cotes[k]) {
      att.push(p);
      if (att.reduce((a, q) => a + q.surface, 0) / h[k] >= 1.4) { cols.push(att); att = []; }
    }
    if (att.length) { if (cols.length) cols[cols.length - 1].push(...att); else cols.push(att); }
    // les petites pièces vers le bout opposé à l'entrée, les grandes près de l'entrée
    let x = x0;
    for (const col of cols) {
      const largeur = col.reduce((a, q) => a + q.surface, 0) / h[k];
      const tri = col.slice().sort((a, b) => b.surface - a.surface);
      const Y = k === 0 ? yc : yc + c, sg = k === 0 ? -1 : 1;     // bord côté couloir et sens vers le fond
      const porte = (xa, xb) => {
        const lp = Math.min(largeurPorte, xb - xa - 0.2), cx = (xa + xb) / 2;
        if (lp >= 0.6) portes.push({ x1: cx - lp / 2, y1: Y, x2: cx + lp / 2, y2: Y, sens: sg });
      };
      const grande = tri[0], petites = tri.slice(1);
      const Sp = petites.reduce((a, q) => a + q.surface, 0);
      const accesGrande = Math.max(1.0, largeurPorte + 0.2);
      const rangee = largeur - accesGrande, d = rangee > 0 ? Sp / rangee : Infinity;
      if (petites.length && rangee >= 0.9 && d <= h[k] - 0.9) {
        // petites pièces en rangée le long du couloir, la grande en L autour : toutes ont une porte sur le couloir
        const xr = x + accesGrande;
        let cx = xr;
        for (const q of petites) {
          const w = rangee * q.surface / Sp;
          rects.push({ ...q, x: cx, y: k === 0 ? Y - d : Y, w, h: d });
          porte(cx, cx + w); cx += w;
        }
        rects.push({ ...grande, points: [[x, Y], [xr, Y], [xr, Y + sg * d], [x + largeur, Y + sg * d],
                                         [x + largeur, Y + sg * h[k]], [x, Y + sg * h[k]]] });
        porte(x, xr);
      } else {
        // sinon empilées : la plus grande côté couloir, les autres derrière (porte vers celle de devant)
        let pos = Y;
        tri.forEach((q, i) => {
          const ph = q.surface / largeur;
          rects.push({ ...q, x, y: k === 0 ? pos - ph : pos, w: largeur, h: ph });
          if (i === 0) porte(x, x + largeur);
          else {
            derriere.push(q.nom);
            const lp = Math.min(largeurPorte, largeur - 0.2), cxx = x + largeur / 2;
            if (lp >= 0.6) portes.push({ x1: cxx - lp / 2, y1: pos, x2: cxx + lp / 2, y2: pos, sens: sg });
          }
          pos += sg * ph;
        });
      }
      x += largeur;
    }
  }
  rects.push({ nom: "Couloir", type: "Entrée / couloir", x: x0, y: yc, w: W, h: c });
  // porte d'entrée sur le pignon gauche, au milieu du couloir
  const pe = Math.min(Math.max(largeurPorte, ACCES.porte_entree), c - 0.1);
  portes.push({ x1: x0, y1: yc + c / 2 - pe / 2, x2: x0, y2: yc + c / 2 + pe / 2, sens: -1, entree: true });
  if (derriere.length) remarques.push(`Trop petites pour avoir leur propre côté sur le couloir, ${derriere.join(", ")} passe(nt) par la pièce de devant : à revoir si besoin.`);
  return { rects, portes, W, H, remarques };
}

function ajouterNiveau(dessus) {
  const tri = plan.niveaux.slice().sort((a, b) => a.altitude - b.altitude);
  const ref = dessus ? tri[tri.length - 1] : tri[0];
  const h = plan.hauteur_plafond || 2.5;
  const nom = prompt("Nom du nouveau niveau :", dessus ? (tri.length === 1 ? "Étage" : `Étage ${tri.length}`) : "Sous-sol");
  if (!nom) return;
  memoriser();
  const id = nid("n");
  plan.niveaux.push({ id, nom: nom.trim().slice(0, 40), hauteur: h,
                      altitude: arr(dessus ? ref.altitude + ref.hauteur + 0.2 : ref.altitude - h - 0.2, 2) });
  niveau = id; sel = null;
  rendre();
  message("Nouveau niveau : le niveau du dessous apparaît en transparence pour caler les murs.", 6000);
}

async function demarrer() {
  $("#plan defs").insertAdjacentHTML("beforeend", motifsZones("zone-", 0.07) + motifsZones("zp-"));   // zonage : plan (en mètres), légende
  try {
    const d = await api("/api/catalogue");
    CAT = d.catalogue; TYPES = d.types_pieces; MEUBLES = d.meubles || [];
    PAR_GENRE = Object.fromEntries(CAT.map((c) => [c.genre, c]));
    PAR_MEUBLE = Object.fromEntries(MEUBLES.map((c) => [c.genre, c]));
    palette();
    paletteMeubles();
  } catch (err) { message("Serveur injoignable : " + err.message, 0); }
  document.querySelectorAll(".outils button[data-outil]").forEach((b) => b.addEventListener("click", () => choisirOutil(b.dataset.outil)));
  $("#b-nouveau").addEventListener("click", () => {
    if (modifie && !confirm("Le plan actuel n'est pas enregistré. L'abandonner ?")) return;
    fichier = null; plan = planVide("Nouveau plan"); niveau = "n0"; histo = []; futur = []; modifie = false; sel = null; majFondOutils(); cadrer(); rendre();
  });
  $("#b-ouvrir").addEventListener("click", ouvrir);
  $("#b-enregistrer").addEventListener("click", enregistrer);
  $("#b-annuler").addEventListener("click", annuler);
  $("#b-retablir").addEventListener("click", retablir);
  $("#b-vue").addEventListener("click", basculerVue);
  $("#b-synchro").addEventListener("click", ouvrirSynchro);
  $("#b-synchro-apercu").addEventListener("click", apercuSynchro);
  $("#b-synchro-ok").addEventListener("click", appliquerSynchro);
  $("#b-synchro-fermer").addEventListener("click", () => $("#d-synchro").close());
  document.querySelectorAll("input[name=priorite]").forEach((r) => r.addEventListener("change", () => { $("#b-synchro-ok").disabled = true; }));
  $("#b-export").addEventListener("click", () => $("#d-export").showModal());
  $("#b-aide").addEventListener("click", () => $("#d-aide").showModal());
  $("#nom-plan").addEventListener("change", (e) => { plan.nom = e.target.value.trim() || plan.nom; modifie = true; });
  $("#hauteur").addEventListener("change", (e) => { memoriser(); plan.hauteur_plafond = Math.min(5, Math.max(2, +e.target.value || 2.5)); rendre(); });
  $("#cotes").addEventListener("change", rendre);
  $("#b-ajuster").addEventListener("click", cadrer);
  const onglet = (r) => {
    $("#p-reglages").hidden = !r; $("#p-proprietes").hidden = r;
    $("#o-reglages").classList.toggle("actif", r); $("#o-proprietes").classList.toggle("actif", !r);
  };
  $("#o-reglages").addEventListener("click", () => onglet(true));
  $("#o-proprietes").addEventListener("click", () => onglet(false));
  window.addEventListener("resize", () => { clearTimeout(window.__rz); window.__rz = setTimeout(appliquerVue, 150); });
  for (const [id, liste] of [["#isolation", ISOLATIONS], ["#climat", CLIMATS]]) {
    const sel_ = $(id);
    for (const [v, t] of liste) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel_.appendChild(o); }
  }
  $("#isolation").addEventListener("change", (e) => { memoriser(); plan.isolation = e.target.value; modifie = true; });
  $("#climat").addEventListener("change", (e) => { memoriser(); plan.climat = e.target.value; modifie = true; });
  $("#latitude").addEventListener("change", (e) => {
    const v = +e.target.value; if (v >= 41 && v <= 52) { memoriser(); plan.latitude = v; modifie = true; if (vue3d) vue3d.mettreAJour(plan, niveau); }
  });
  $("#volumes").addEventListener("change", () => {
    if ($("#volumes").checked) delete plan.volumes_sdb; else plan.volumes_sdb = false;
    modifie = true; if (plan.volumes_sdb !== false) $("#bloc-volumes").open = true;
    rendre();
  });
  $("#acces").addEventListener("change", () => {
    plan.accessible = $("#acces").checked; modifie = true;
    if (plan.accessible) $("#bloc-acces").open = true;
    rendre();
  });
  $("#b-piece-surface").addEventListener("click", ouvrirPieceSurface);
  ["#ps-surface", "#ps-largeur"].forEach((x) => $(x).addEventListener("input", apercuPieceSurface));
  $("#ps-ok").addEventListener("click", creerPieceSurface);
  $("#ps-annuler").addEventListener("click", () => $("#d-piece-surface").close());
  $("#b-maison-surface").addEventListener("click", ouvrirMaisonSurface);
  $("#ms-ajouter").addEventListener("click", () => ligneMaison());
  $("#ms-exemple").addEventListener("click", () => { $("#ms-pieces tbody").innerHTML = ""; EXEMPLE_MAISON.forEach((x) => ligneMaison(...x));
                                                     $("#ms-total").value = 100; resumeMaison(); });
  $("#ms-total").addEventListener("input", resumeMaison);
  $("#ms-ok").addEventListener("click", disposerMaison);
  $("#ms-couloir").addEventListener("change", resumeMaison);
  $("#ms-fauteuil").addEventListener("change", () => {
    const l = $("#ms-couloir-largeur");
    if ($("#ms-fauteuil").checked && (parseFloat(l.value) || 0) < 1.2) l.value = "1.20";
  });
  $("#ms-annuler").addEventListener("click", () => $("#d-maison-surface").close());
  ["#voir-cables", "#voir-meubles", "#voir-dessous", "#voir-zonage"].forEach((x) => $(x).addEventListener("change", rendre));
  $("#b-niveau-haut").addEventListener("click", () => ajouterNiveau(true));
  $("#b-niveau-bas").addEventListener("click", () => ajouterNiveau(false));
  $("#b-niveau-renommer").addEventListener("click", () => {
    const n = niv(); const nom = prompt("Nouveau nom du niveau :", n.nom);
    if (nom && nom.trim()) { memoriser(); n.nom = nom.trim().slice(0, 40); rendre(); }
  });
  $("#b-niveau-suppr").addEventListener("click", () => {
    if (plan.niveaux.length < 2) return;
    const n = niv();
    const nb = ["pieces", "murs", "ouvertures", "symboles", "meubles", "cables"].reduce((t, k) => t + plan[k].filter((x) => x.niveau === n.id).length, 0);
    if (!confirm(`Supprimer le niveau « ${n.nom} »${nb ? ` et ses ${nb} élément(s)` : ""} ?`)) return;
    memoriser();
    for (const k of ["pieces", "murs", "ouvertures", "symboles", "meubles", "cables"]) plan[k] = plan[k].filter((x) => x.niveau !== n.id);
    plan.niveaux = plan.niveaux.filter((x) => x.id !== n.id);
    niveau = plan.niveaux[0].id; sel = null; rendre();
  });
  $("#hauteur-niveau").addEventListener("change", (e) => { memoriser(); niv().hauteur = Math.min(6, Math.max(1.8, +e.target.value || 2.5)); rendre(); });
  $("#altitude-niveau").addEventListener("change", (e) => { memoriser(); niv().altitude = +e.target.value || 0; rendre(); });
  for (const id of ["#terrain-largeur", "#terrain-profondeur", "#terrain-gauche", "#terrain-haut"])
    $(id).addEventListener("change", majTerrain);
  $("#b-retirer-terrain").addEventListener("click", () => { memoriser(); plan.terrain = null; rendre(); cadrer(); });
  for (const id of ["#descente-porte", "#descente-largeur", "#descente-pente", "#descente-palier", "#descente-virage", "#descente-rayon"]) $(id).addEventListener("change", majDescente);
  $("#b-retirer-descente").addEventListener("click", () => { memoriser(); plan.descente = null; rendre(); cadrer(); });
  $("#toit-forme").addEventListener("change", (e) => { memoriser(); plan.toit.forme = e.target.value; rendre(); });
  $("#toit-annexes").addEventListener("change", (e) => { memoriser(); plan.toit.annexes = e.target.value; rendre(); });
  $("#toit-pente").addEventListener("change", (e) => { memoriser(); plan.toit.pente = Math.min(60, Math.max(5, +e.target.value || 35)); rendre(); });
  window.addEventListener("resize", () => { appliquerVue(); rendre(); });
  window.addEventListener("beforeunload", (e) => { if (modifie) { e.preventDefault(); e.returnValue = ""; } });
  appliquerVue();
  rendre();
  // dernier plan enregistré
  try {
    const d = await api("/api/plans");
    if (d.plans.length) {
      const dernier = d.plans.slice().sort((a, b) => b.modifie.localeCompare(a.modifie))[0];
      plan = await lirePlan(dernier.id);
      majFondOutils(); cadrer(); rendre();
    } else {
      message("Commence par l'outil « Pièce » : cliquer-glisser un rectangle.", 8000);
    }
  } catch { /* rien */ }
}

window.ostalPlan = { get plan() { return plan; } };     // pour les tests et le dépannage
demarrer();

// Installable sur le téléphone (accès par Tailscale, en HTTPS) : le service worker garde seulement les fichiers de la page.
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

// ---------------------------------------------------------------- téléphone
function fermerVolets() { document.body.classList.remove("voir-palette", "voir-proprietes"); }
$("#b-m-outils").addEventListener("click", () => { const o = !document.body.classList.contains("voir-palette"); fermerVolets(); if (o) document.body.classList.add("voir-palette"); });
$("#b-m-props").addEventListener("click", () => { const o = !document.body.classList.contains("voir-proprietes"); fermerVolets(); if (o) document.body.classList.add("voir-proprietes"); });
$("#b-m-3d").addEventListener("click", () => { fermerVolets(); $("#b-vue").click(); });
$("#b-m-ajuster").addEventListener("click", () => { fermerVolets(); cadrer(); });
$("#b-m-main").addEventListener("click", (e) => {
  modifTactile = !modifTactile; e.currentTarget.classList.toggle("actif", modifTactile);
  message(modifTactile ? "Modifier : faire glisser une pièce ou un symbole le déplace." : "Consultation : le doigt fait glisser le plan, toucher sélectionne.", 3500);
});
// choisir un outil ou un symbole referme le volet pour laisser voir le plan
$("#palette").addEventListener("click", (e) => { if (e.target.closest("button") && matchMedia("(max-width: 760px)").matches) fermerVolets(); });
svg.addEventListener("pointerdown", () => fermerVolets(), true);
// deux doigts : pincer pour zoomer, glisser pour déplacer
svg.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch") return;
  doigts.set(e.pointerId, [e.clientX, e.clientY]);
  if (doigts.size === 2) {
    action = null; vider(C.temp);
    const [a, b] = [...doigts.values()];
    pincer = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], vb: { ...vb } };
  }
}, true);
let pincer = null;
svg.addEventListener("pointermove", (e) => {
  if (!doigts.has(e.pointerId)) return;
  doigts.set(e.pointerId, [e.clientX, e.clientY]);
  if (!pincer || doigts.size < 2) return;
  const [a, b] = [...doigts.values()], r = svg.getBoundingClientRect();
  const d = Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1])), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const k0 = pincer.vb.w / r.width;
  const w = Math.min(Math.max(pincer.vb.w * pincer.d / d, 1), 400), k = w / pincer.vb.w;
  // le point du plan sous le milieu des doigts au départ reste sous le milieu des doigts
  const px = pincer.vb.x + (pincer.m[0] - r.left) * k0, py = pincer.vb.y + (pincer.m[1] - r.top) * k0;
  const k1 = w / r.width;
  vb = { x: px - (m[0] - r.left) * k1, y: py - (m[1] - r.top) * k1, w, h: pincer.vb.h * k };
  appliquerVue();
}, true);
const leverDoigt = (e) => { doigts.delete(e.pointerId); if (doigts.size < 2 && pincer) { pincer = null; rendre(); } };
svg.addEventListener("pointerup", leverDoigt, true);
svg.addEventListener("pointercancel", leverDoigt, true);
