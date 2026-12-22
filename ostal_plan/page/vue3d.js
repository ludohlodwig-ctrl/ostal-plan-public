// Ostal Plan – vue 3D (three.js) : niveaux empilés, sols et dalles, murs avec portes et fenêtres, escaliers,
// meubles, symboles à leur hauteur, toit, soleil réel (saison et heure).
"use strict";

import * as THREE from "./vendor/three.module.min.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { centre, dans as dansPoly, distance, morceaux3D, planDuNiveau, toitsSecondaires } from "./geometrie.js";
import { ISOLANTS, parois as paroisDe, isolantMurs, geometrie as geometrieIsolation } from "./isolation.js";
import { couleur } from "./symboles.js";
import { soleil as positionSoleil, directionSoleil } from "./travaux.js";
import { DESCENTE, profil as profilDescente, emprise as empriseDescente, point as pointDescente, altitude as altitudeDescente,
         echantillons as echantillonsDescente } from "./descente.js";

const COULEURS_SOL = { "Séjour": 0xe9dcc6, "Salle à manger": 0xe9dcc6, "Cuisine": 0xdfe7e2, "Salle de bain": 0xd8e6ef,
                       "WC": 0xd8e6ef, "Chambre": 0xeadfd2, "Bureau": 0xe6ddd0, "Garage / atelier": 0xd9d9d9,
                       "Cellier / buanderie": 0xdcdcd6, "Extérieur": 0xcfe3c4 };
const DALLE = 0.2;
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOUR_DU_21 = [21, 52, 80, 111, 141, 172, 202, 233, 264, 294, 325, 355];     // le 21 de chaque mois, en jour de l'année
const POINTS_CARDINAUX = ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"];

function etiquette(texte) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const x = c.getContext("2d");
  x.font = "bold 54px Segoe UI, Arial, sans-serif";
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillStyle = "rgba(255,255,255,0.75)";
  const w = Math.min(500, x.measureText(texte).width + 40);
  x.fillRect(256 - w / 2, 24, w, 80);
  x.fillStyle = "#333";
  x.fillText(texte, 256, 64);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(2, 0.5, 1);
  s.renderOrder = 10;
  return s;
}

function boite(l, h, p, mat, x, y, z, angleY = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(l, h, p), mat);
  m.position.set(x, y, z);
  m.rotation.y = angleY;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function creer(conteneur, planInitial, PAR_GENRE, PAR_MEUBLE, niveauInitial) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9eef2);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  const rendu = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  rendu.shadowMap.enabled = true;
  conteneur.appendChild(rendu.domElement);
  const controles = new OrbitControls(camera, rendu.domElement);
  controles.enableDamping = true;
  controles.maxPolarAngle = Math.PI / 2 - 0.02;
  controles.screenSpacePanning = false;          // déplacer la vue glisse le long du sol, même vue de dessus
  controles.zoomToCursor = true;                 // la molette zoome vers la pièce visée, pas vers le centre
  const BOUTONS = { ...controles.mouseButtons }, DOIGTS = { ...controles.touches };
  function modeDeplacer(oui) {                   // clic gauche (un doigt) : déplacer au lieu de tourner
    controles.mouseButtons = oui ? { ...BOUTONS, LEFT: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE } : { ...BOUTONS };
    controles.touches = oui ? { ...DOIGTS, ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ...DOIGTS };
  }
  // flèches du clavier : glisser la vue sur le sol (avant le plan 2D, qui déplacerait sinon la sélection)
  function touche(e) {
    const d = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d || e.target.closest?.("input, select, textarea")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const avant = new THREE.Vector3(); camera.getWorldDirection(avant); avant.y = 0;
    if (avant.lengthSq() < 1e-6) avant.set(0, 0, -1);
    avant.normalize();
    const droite = new THREE.Vector3(-avant.z, 0, avant.x);
    const pas = Math.max(0.3, camera.position.distanceTo(controles.target) * 0.06) * (e.shiftKey ? 3 : 1);
    const v = avant.multiplyScalar(d[1] * pas).add(droite.multiplyScalar(d[0] * pas));
    camera.position.add(v); controles.target.add(v); controles.update();
  }
  window.addEventListener("keydown", touche, true);

  // options d'affichage
  const opts = document.createElement("div");
  opts.id = "options3d";
  opts.innerHTML = '<label><input type="checkbox" data-o="toit" checked> Toit</label>' +
    '<label><input type="checkbox" data-o="tous" checked> Tous les niveaux</label>' +
    '<label><input type="checkbox" data-o="meubles" checked> Meubles</label>' +
    '<label><input type="checkbox" data-o="symboles" checked> Prises et lumières</label>' +
    '<label title="Couches d\'isolant des murs extérieurs, du plafond sous le toit et du sol (Réglages → Isolation des parois)"><input type="checkbox" data-o="isolation"> 🧱 Isolation</label>' +
    '<label title="Clic gauche (ou un doigt) pour déplacer la vue au lieu de la faire tourner"><input type="checkbox" data-o="deplacer"> ✋ Déplacer</label>' +
    '<span class="soleil3d"><label title="Le soleil réel selon la flèche du nord, le mois et l\'heure solaire (midi = soleil au plus haut, vers 13 h en hiver et 14 h en été)">' +
    '<input type="checkbox" data-o="soleil"> ☀ Soleil réel</label>' +
    '<select data-s="mois" title="Mois (le 21)">' + MOIS.map((m, i) => `<option value="${i}"${i === 5 ? " selected" : ""}>${m}</option>`).join("") + '</select>' +
    '<input type="range" data-s="heure" min="5" max="21" step="0.25" value="14" title="Heure solaire">' +
    '<span class="soleil-info"></span></span>' +
    '<span class="aide3d">Tourner : clic gauche · Déplacer : clic droit, Maj + clic ou flèches · Zoom : molette</span>';
  conteneur.appendChild(opts);
  const options = { toit: true, tous: true, meubles: true, symboles: true, soleil: false, isolation: false };
  let planCourant = planInitial, niveauCourant = niveauInitial;
  opts.addEventListener("change", (e) => {
    if (e.target.dataset.o === "deplacer") { modeDeplacer(e.target.checked); return; }   // rien à reconstruire
    if (e.target.dataset.o === "soleil") { options.soleil = e.target.checked; majSoleil(); return; }
    if (e.target.dataset.s) { majSoleil(); return; }
    options[e.target.dataset.o] = e.target.checked; construire(planCourant, niveauCourant);
  });

  opts.addEventListener("input", (e) => { if (e.target.dataset.s === "heure") majSoleil(); });   // l'heure suit le curseur
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.1));
  const soleil = new THREE.DirectionalLight(0xffffff, 1.4);
  soleil.position.set(12, 25, 8);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  Object.assign(soleil.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30 });
  scene.add(soleil);
  scene.add(soleil.target);
  // Soleil réel : direction calculée pour la latitude du plan, le 21 du mois choisi et l'heure solaire, orientée par la flèche du nord.
  function majSoleil() {
    const info = opts.querySelector(".soleil-info");
    const centre3d = controles.target;
    if (!options.soleil) {
      soleil.intensity = 1.4; soleil.position.set(12, 25, 8); soleil.target.position.set(0, 0, 0); info.textContent = "";
      return;
    }
    const mois = +opts.querySelector("[data-s=mois]").value, heure = +opts.querySelector("[data-s=heure]").value;
    const nord = (planCourant.symboles || []).find((x) => x.genre === "nord");
    const pos = positionSoleil(planCourant.latitude || 46.5, JOUR_DU_21[mois], heure);
    const hh = Math.floor(heure), mm = Math.round((heure - hh) * 60);
    const quand = `${hh} h ${String(mm).padStart(2, "0")}`;
    if (pos.hauteur <= 0) { soleil.intensity = 0; info.textContent = `${quand} : soleil couché`; return; }
    const d = directionSoleil(pos, nord ? nord.angle || 0 : 0);
    soleil.intensity = 1.6;
    soleil.target.position.set(centre3d.x, 0, centre3d.z);
    soleil.position.set(centre3d.x + d.x * 40, d.z * 40, centre3d.z + d.y * 40);
    const cardinal = POINTS_CARDINAUX[Math.round(pos.azimut / 45) % 8];
    info.textContent = `${quand} : soleil à ${Math.round(pos.hauteur)}° au-dessus de l'horizon, plein ${cardinal}` + (nord ? "" : " (pose la flèche du nord pour orienter)");
  }
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0xdfe5df }));
  sol.rotation.x = -Math.PI / 2; sol.position.y = -0.02; sol.receiveShadow = true;
  scene.add(sol);
  const grille = new THREE.GridHelper(200, 200, 0xc8cfc8, 0xd6dcd6);
  scene.add(grille);
  // Le sol (et la grille) descend sous le niveau affiché le plus haut quand celui-ci est enterré (sous-sol seul) :
  // sinon le terrain cache le sous-sol.
  // Surface horizontale (sol, pelouse) percée là où passe la descente de garage. Coordonnées du plan : x, y (y = z 3D).
  function surface(x0, y0, x1, y1, trous) {
    const forme = new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector2(x, -y)));
    for (const t of trous) forme.holes.push(new THREE.Path(t.map(([x, y]) => new THREE.Vector2(x, -y))));
    return new THREE.ShapeGeometry(forme);
  }
  function percerSol(trous) {
    sol.geometry.dispose();
    sol.geometry = trous.length ? surface(-200, -200, 200, 200, trous) : new THREE.PlaneGeometry(400, 400);
  }
  function placerSol(affiches) {
    const haut = affiches.length ? Math.max(...affiches.map((n) => n.altitude)) : 0;
    const y = haut < -0.05 ? haut - 0.02 : -0.02;
    sol.position.y = y; grille.position.y = y + 0.02;
    return y;
  }

  const MAT = {
    mur: new THREE.MeshLambertMaterial({ color: 0xf5f3ee }),
    dalle: new THREE.MeshLambertMaterial({ color: 0xd8d2c8 }),
    verre: new THREE.MeshLambertMaterial({ color: 0x9cc7e6, transparent: true, opacity: 0.35 }),
    bois: new THREE.MeshLambertMaterial({ color: 0xa47b52 }),
    trappe: new THREE.MeshLambertMaterial({ color: 0x6b6258 }),
    rampe: new THREE.MeshLambertMaterial({ color: 0xa9a59e, side: THREE.DoubleSide }),
    beton: new THREE.MeshLambertMaterial({ color: 0xc9c5bd, side: THREE.DoubleSide }),
    garage: new THREE.MeshLambertMaterial({ color: 0x8d949b }),
    panneau: new THREE.MeshLambertMaterial({ color: 0x1d3557, emissive: 0x050b14 }),
    cadre: new THREE.MeshLambertMaterial({ color: 0x8a8f94 }),
    marche: new THREE.MeshLambertMaterial({ color: 0xc9b08f }),
    toit: new THREE.MeshLambertMaterial({ color: 0xa9553c, side: THREE.DoubleSide }),
    pignon: new THREE.MeshLambertMaterial({ color: 0xeee8de, side: THREE.DoubleSide }),
  };
  const partages = new Set(Object.values(MAT));
  let groupe = new THREE.Group();
  scene.add(groupe);
  let premier = true;

  function vider() {
    groupe.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && !partages.has(o.material)) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
    scene.remove(groupe);
    groupe = new THREE.Group();
    scene.add(groupe);
  }

  function niveauxAffiches(plan) {
    const tri = (plan.niveaux || []).slice().sort((a, b) => a.altitude - b.altitude);
    if (options.tous) return tri;
    const courant = tri.find((n) => n.id === niveauCourant) || tri[0];
    return tri.filter((n) => n.altitude <= courant.altitude);       // le niveau affiché et ceux du dessous
  }

  // Toit : il repose sur le niveau le plus haut ; si ce niveau s'appelle « Combles », c'est l'espace sous le toit :
  // le toit part de son plancher et ses murs ne sont pas dessinés (sinon on verrait un étage de plus).
  const estCombles = (n) => /comble/i.test(n.nom || "");
  function toitInfo(plan) {
    const forme = (plan.toit || {}).forme || "aucun";
    const haut = (plan.niveaux || []).slice().sort((a, b) => b.altitude - a.altitude)[0];
    if (forme === "aucun" || !haut) return null;
    const pieces = planDuNiveau(plan, haut.id).pieces.filter((p) => !p.veranda && typeof p.hauteur !== "number");   // véranda : pergola ; pièce plus haute : toit plat à part
    if (!pieces.length) return null;
    const xs = pieces.flatMap((p) => p.points.map((q) => q[0])), ys = pieces.flatMap((p) => p.points.map((q) => q[1]));
    const debord = 0.3;
    const x0 = Math.min(...xs) - debord, x1 = Math.max(...xs) + debord, y0 = Math.min(...ys) - debord, y1 = Math.max(...ys) + debord;
    const enX = (x1 - x0) >= (y1 - y0);
    return { forme, haut, x0, x1, y0, y1, enX, xm: (x0 + x1) / 2, ym: (y0 + y1) / 2, demi: enX ? (y1 - y0) / 2 : (x1 - x0) / 2,
             base: estCombles(haut) && forme !== "plat" ? haut.altitude : haut.altitude + haut.hauteur,
             angle: ((plan.toit || {}).pente || 35) * Math.PI / 180 };
  }

  function construireNiveau(plan, n, pts) {
    const sous = planDuNiveau(plan, n.id);
    const toitPlan = toitInfo(plan);                                  // même toit caché, les combles restent des combles
    const toit = options.toit && options.tous ? toitPlan : null;
    const sousToit = !!(toitPlan && toitPlan.forme !== "plat" && toitPlan.haut.id === n.id && estCombles(n));
    const z0 = n.altitude;
    const h = n.hauteur;
    const g = new THREE.Group();
    g.position.y = z0;
    groupe.add(g);
    // sols (et dalle sous les niveaux qui ne sont pas au sol)
    for (const p of sous.pieces) {
      if (!p.points || p.points.length < 3) continue;
      const forme = new THREE.Shape(p.points.map(([x, y]) => new THREE.Vector2(x, -y)));
      const geo = new THREE.ShapeGeometry(forme);
      geo.rotateX(-Math.PI / 2);
      const base = new THREE.Color(COULEURS_SOL[p.type] || 0xefe8dc);
      if (p.plancher_chauffant) base.lerp(new THREE.Color(0xf2a65a), 0.25);   // plancher chauffant : sol légèrement orangé
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: base }));
      m.position.y = 0.006; m.receiveShadow = true;
      g.add(m);
      if (Math.abs(z0) > 0.05) {
        const dalle = new THREE.Mesh(new THREE.ExtrudeGeometry(forme, { depth: DALLE, bevelEnabled: false }), MAT.dalle);
        dalle.rotation.x = -Math.PI / 2; dalle.position.y = -DALLE;
        dalle.receiveShadow = true;
        g.add(dalle);
      }
      const [cx, cy] = centre(p.points);
      if (!toit) { const e = etiquette(p.nom); e.position.set(cx, 0.35, cy); g.add(e); }   // toit affiché : noms cachés dessous
      pts.push(...p.points);
    }
    // murs (pas dans les combles sous le toit)
    for (const k of (sousToit ? [] : morceaux3D(sous))) {
      const L = k.t1 - k.t0, hz = k.z1 - k.z0;
      const tm = (k.t0 + k.t1) / 2;
      const bx = -k.m.uy * k.m.off, by = k.m.ux * k.m.off;
      const pleine = k.z0 === 0 && hz >= Math.min(h, k.z1) - 0.01;
      g.add(boite(L + (pleine ? k.m.ep : 0), hz, k.m.ep, MAT.mur, bx + k.m.ux * tm, k.z0 + hz / 2, by + k.m.uy * tm,
                  -Math.atan2(k.m.uy, k.m.ux)));
      pts.push(k.m.a, k.m.b);
    }
    if (options.isolation) dessinerIsolation(plan, n, g, sousToit);
    // portes (vantail entrouvert) et vitres
    for (const o of sous.ouvertures) {
      const L = Math.hypot(o.x2 - o.x1, o.y2 - o.y1);
      const ang = Math.atan2(o.y2 - o.y1, o.x2 - o.x1);
      if (o.genre === "baie" && o.mode === "pliante") {         // vantaux d'environ 1 m, montants entre chaque vantail
        const mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2, n = Math.max(2, Math.round(L / 1.0));
        g.add(boite(L, 2.1, 0.02, MAT.verre, mx, 0.05 + 1.05, my, -ang));
        for (let i = 0; i <= n; i++) {
          const f = i / n - 0.5;
          g.add(boite(0.05, 2.1, 0.06, MAT.cadre || MAT.bois, mx + (o.x2 - o.x1) * f, 0.05 + 1.05, my + (o.y2 - o.y1) * f, -ang));
        }
      } else if (o.genre === "baie") {
        const mx = (o.x1 + o.x2) / 2, my = (o.y1 + o.y2) / 2;
        g.add(boite(L, 2.1, 0.02, MAT.verre, mx, 0.05 + 1.05, my, -ang));
        g.add(boite(0.06, 2.1, 0.06, MAT.cadre || MAT.bois, mx, 0.05 + 1.05, my, -ang));       // montant central
      } else if (o.genre === "fenetre") {
        g.add(boite(L, 1.25, 0.02, MAT.verre, (o.x1 + o.x2) / 2, 0.9 + 0.625, (o.y1 + o.y2) / 2, -ang));
      } else if (o.mode === "passage") {
        // pas de porte
      } else if (o.mode === "sectionnelle") {                         // porte de garage fermée, au nu du mur
        g.add(boite(L - 0.02, 2.03, 0.05, MAT.garage, (o.x1 + o.x2) / 2, 1.015, (o.y1 + o.y2) / 2, -ang));
      } else if (o.mode === "coulissante") {                          // vantail à moitié ouvert, glissé le long du mur
        const s = o.sens === -1 ? -1 : 1, ux = (o.x2 - o.x1) / L, uy = (o.y2 - o.y1) / L;
        const cx = (o.x1 + o.x2) / 2 + ux * L * 0.45 - uy * 0.08 * s, cy = (o.y1 + o.y2) / 2 + uy * L * 0.45 + ux * 0.08 * s;
        g.add(boite(L - 0.02, 2.02, 0.04, MAT.bois, cx, 1.01, cy, -ang));
      } else {
        const ouverture = (o.sens === -1 ? -1 : 1) * 0.6;            // ~35° d'ouverture
        const pivot = new THREE.Group();
        pivot.position.set(o.x1, 0, o.y1);
        pivot.rotation.y = -ang + ouverture;
        const vantail = boite(L - 0.02, 2.02, 0.04, MAT.bois, (L - 0.02) / 2, 1.01, 0);
        pivot.add(vantail);
        g.add(pivot);
      }
    }
    // escaliers : marches de ce niveau vers le suivant
    const dessus = (plan.niveaux || []).filter((x) => x.altitude > n.altitude).sort((a, b) => a.altitude - b.altitude)[0];
    const montee = dessus ? dessus.altitude - n.altitude : h;
    for (const s of (plan.symboles || []).filter((x) => x.genre === "escalier" && (x.niveau || plan.niveaux[0].id) === n.id)) {
      const w = s.largeur || 0.9, l = s.longueur || 3;
      const nb = Math.max(4, Math.round(montee / 0.18));
      const esc = new THREE.Group();
      esc.position.set(s.x, 0, s.y);
      esc.rotation.y = -(s.angle || 0) * Math.PI / 180;
      for (let i = 0; i < nb; i++) {
        const hm = montee * (i + 1) / nb;
        // la montée va vers le haut du symbole (y local négatif)
        esc.add(boite(w, hm, l / nb, MAT.marche, 0, hm / 2, l / 2 - (i + 0.5) * l / nb));
      }
      g.add(esc);
    }
    // trappes : panneau au plafond de ce niveau, échelle repliée dessus
    for (const s of (plan.symboles || []).filter((x) => x.genre === "trappe" && (x.niveau || plan.niveaux[0].id) === n.id)) {
      const w = s.largeur || 0.7, l = s.longueur || 1.2;
      const tr = new THREE.Group();
      tr.position.set(s.x, 0, s.y);
      tr.rotation.y = -(s.angle || 0) * Math.PI / 180;
      tr.add(boite(w + 0.06, 0.03, l + 0.06, MAT.bois, 0, h - 0.02, 0));          // cadre
      tr.add(boite(w - 0.04, 0.02, l - 0.04, MAT.trappe, 0, h - 0.045, 0));      // panneau
      g.add(tr);
    }
    // panneaux solaires : inclinés de la pente du toit, gouttière vers le bas du champ (y local positif)
    for (const s of (plan.symboles || []).filter((x) => x.genre === "champ_pv" && (x.niveau || plan.niveaux[0].id) === n.id)) {
      const L = s.longueur || 5.65, W = s.largeur || 5.16;
      const pente = ((plan.toit && plan.toit.pente) || 35) * Math.PI / 180;
      if (sousToit) {                                                 // posés sur le pan du toit
        const t = toitPlan, tg = Math.tan(t.angle);
        const dist = t.enX ? t.demi - Math.abs(s.y - t.ym) : t.demi - Math.abs(s.x - t.xm);
        const plaque = t.enX ? boite(L, 0.04, W, MAT.panneau, 0, 0, 0) : boite(W, 0.04, L, MAT.panneau, 0, 0, 0);
        if (t.enX) plaque.rotation.x = s.y < t.ym ? -t.angle : t.angle;
        else plaque.rotation.z = s.x < t.xm ? t.angle : -t.angle;
        plaque.position.set(s.x, t.base - n.altitude + Math.max(0, dist) * tg + 0.1, s.y);
        g.add(plaque);
        continue;
      }
      const pv = new THREE.Group();
      pv.position.set(s.x, 0, s.y);
      pv.rotation.y = -(s.angle || 0) * Math.PI / 180;
      const plaque = boite(L, 0.04, W, MAT.panneau, 0, 0, 0);
      plaque.rotation.x = pente;                                   // le côté y local négatif (faîtage) monte
      plaque.position.set(0, 0.15 + (W / 2) * Math.sin(pente), 0);
      pv.add(plaque);
      g.add(pv);
    }
    // meubles
    if (options.meubles) for (const m of (plan.meubles || []).filter((x) => (x.niveau || plan.niveaux[0].id) === n.id)) {
      const c = PAR_MEUBLE[m.genre] || { hauteur: 0.8, couleur: "#bbbbbb" };
      const mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(c.couleur) });
      const hm = (typeof m.hauteur === "number" ? m.hauteur : c.hauteur) || 0.8;
      const obj = new THREE.Group();
      obj.position.set(m.x, c.z || 0, m.y);                       // meubles hauts : posés au mur à c.z du sol
      obj.rotation.y = -(m.angle || 0) * Math.PI / 180;
      if (m.genre.startsWith("lit")) {
        obj.add(boite(m.largeur, hm, m.profondeur, mat, 0, hm / 2, 0));
        obj.add(boite(m.largeur, 0.9, 0.08, MAT.bois, 0, 0.45, -m.profondeur / 2 + 0.04));          // tête de lit
      } else if (m.genre === "pont_2_colonnes") {                    // 2 colonnes (hauteur limitée au plafond de la pièce) + 4 bras au sol
        const piece = (sous.pieces || []).find((p) => p.points && dansPoly([m.x, m.y], p.points));
        const hc = Math.min(hm, (piece && typeof piece.hauteur === "number" ? piece.hauteur : h) - 0.05);
        for (const sx of [-1, 1]) {
          obj.add(boite(0.35, hc, 0.35, mat, sx * (m.largeur / 2 - 0.175), hc / 2, 0));
          obj.add(boite(0.6, 0.02, m.profondeur, MAT.cadre, sx * (m.largeur / 2 - 0.3), 0.01, 0));
          for (const sz of [-1, 1]) {
            const bras = boite(0.9, 0.06, 0.1, MAT.cadre, sx * (m.largeur / 2 - 0.75), 0.12, sz * 0.45);
            bras.rotation.y = sx * sz * 0.5;
            obj.add(bras);
          }
        }
      } else if (m.genre === "table_dessin") {                       // plateau incliné (côté mur plus haut) sur un pied central
        obj.add(boite(0.08, hm - 0.1, 0.08, MAT.cadre, 0, (hm - 0.1) / 2, 0));
        obj.add(boite(m.largeur * 0.8, 0.04, 0.5, MAT.cadre, 0, 0.02, 0));
        const plateau = boite(m.largeur, 0.03, m.profondeur, mat, 0, hm, 0);
        plateau.rotation.x = -0.35;
        obj.add(plateau);
      } else if (m.genre === "plan_reglable") {                      // plateau + 2 pieds télescopiques, vide dessous
        obj.add(boite(m.largeur, 0.04, m.profondeur, mat, 0, hm - 0.02, 0));
        for (const dx of [-1, 1]) obj.add(boite(0.08, hm - 0.04, 0.5, MAT.cadre, dx * (m.largeur / 2 - 0.06), (hm - 0.04) / 2, 0));
      } else if (m.genre === "bouteille_o2") {                       // bouteille debout
        const r = Math.min(m.largeur, m.profondeur) / 2;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, hm, 16), mat); b.position.y = hm / 2; obj.add(b);
      } else if (m.genre === "etageres") {                           // 2 montants et 5 tablettes, ouvert devant
        for (const dx of [-1, 1]) obj.add(boite(0.03, hm, m.profondeur, mat, dx * (m.largeur / 2 - 0.015), hm / 2, 0));
        for (let i = 0; i < 5; i++) obj.add(boite(m.largeur, 0.025, m.profondeur, mat, 0, 0.1 + i * (hm - 0.15) / 4, 0));
      } else if (m.genre === "etendoir_plafond") {                   // 4 barres remontées à 30 cm sous le plafond, deux supports
        const z = h - 0.3, bois = new THREE.MeshLambertMaterial({ color: new THREE.Color(c.couleur) });
        for (let i = 1; i < 5; i++) obj.add(boite(m.largeur, 0.03, 0.03, bois, 0, z, -m.profondeur / 2 + (m.profondeur * i) / 5));
        for (const dx of [-1, 1]) {
          obj.add(boite(0.04, 0.06, m.profondeur, MAT.cadre, dx * (m.largeur / 2 - 0.1), z + 0.04, 0));
          obj.add(boite(0.01, 0.26, 0.01, MAT.cadre, dx * (m.largeur / 2 - 0.1), z + 0.17, 0));
        }
      } else if (m.genre === "renfort_mural") {
        continue;                                                     // caché dans la cloison
      } else if (m.genre === "barre_appui" || m.genre === "barre_wc") { // barre à hauteur de main
        obj.add(boite(m.largeur, 0.04, 0.04, mat, 0, hm, 0));
      } else if (m.genre === "siege_douche") {                        // assise + pieds d'appui
        obj.add(boite(m.largeur, 0.04, m.profondeur, mat, 0, hm, 0));
        for (const dx of [-1, 1]) obj.add(boite(0.03, hm, 0.03, mat, dx * (m.largeur / 2 - 0.06), hm / 2, m.profondeur / 2 - 0.06));
      } else if (m.genre === "canape") {
        obj.add(boite(m.largeur, 0.45, m.profondeur, mat, 0, 0.225, 0));
        obj.add(boite(m.largeur, hm, 0.2, mat, 0, hm / 2, -m.profondeur / 2 + 0.1));
      } else if (m.genre === "plateforme_jeu") {                     // plancher en mousse + muret rembourré + panneaux transparents, avant ouvert
        const W = m.largeur, P = m.profondeur, e = 0.08, muret = 0.3, vitre = 0.5;
        obj.add(boite(W, hm, P, mat, 0, hm / 2, 0));
        const rembourre = new THREE.MeshLambertMaterial({ color: 0xf1d9a8 });
        const transparent = new THREE.MeshLambertMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.3, depthWrite: false });
        for (const [l, p_, x, z] of [[W, e, 0, -P / 2 + e / 2], [e, P, -W / 2 + e / 2, 0], [e, P, W / 2 - e / 2, 0]]) {
          obj.add(boite(l, muret, p_, rembourre, x, hm + muret / 2, z));
          obj.add(boite(l, vitre, p_, transparent, x, hm + muret + vitre / 2, z));
        }
      } else if (m.genre === "escalier_jeu") {                       // deux marches qui montent vers l'arrière, mains courantes
        const P = m.profondeur, W = m.largeur;
        for (let i = 0; i < 2; i++) {
          const hh = hm * (i + 1) / 2, pp = P / 2;
          obj.add(boite(W, hh, pp, mat, 0, hh / 2, P / 2 - pp / 2 - i * pp));
        }
        for (const dx of [-1, 1]) {
          const rampe = boite(0.04, 0.04, Math.hypot(P, hm), MAT.cadre, dx * (W / 2 - 0.02), hm / 2 + 0.55, 0);
          rampe.rotation.x = Math.atan2(hm, P);
          obj.add(rampe);
        }
      } else if (m.genre === "toboggan_jeu") {                       // glissière en pente (haut à l'arrière) avec rebords
        const P = m.profondeur, W = m.largeur, L = Math.hypot(P, hm), pente = Math.atan2(hm, P);
        const glisse = new THREE.Group();
        glisse.add(boite(W, 0.06, L, mat, 0, 0, 0));
        for (const dx of [-1, 1]) glisse.add(boite(0.06, 0.2, L, mat, dx * (W / 2 - 0.03), 0.1, 0));
        glisse.position.set(0, hm / 2 + 0.03, 0);
        glisse.rotation.x = pente;
        obj.add(glisse);
      } else if (m.genre === "tapis_jeu") {
        obj.add(boite(m.largeur, Math.max(0.02, hm), m.profondeur, mat, 0, Math.max(0.02, hm) / 2, 0));
      } else if (m.genre === "cabane_toile") {                       // matelas au sol + toit en toile suspendu (aucune hauteur de chute)
        const toile = new THREE.MeshLambertMaterial({ color: new THREE.Color(c.couleur), transparent: true, opacity: 0.7, side: THREE.DoubleSide });
        obj.add(boite(m.largeur, 0.12, m.profondeur, MAT.marche, 0, 0.06, 0));
        const r = Math.hypot(m.largeur, m.profondeur) / 2, haut = 0.7;
        const toit = new THREE.Mesh(new THREE.ConeGeometry(r, haut, 4, 1, true), toile);
        toit.rotation.y = Math.PI / 4;
        toit.scale.set(m.largeur / (r * Math.SQRT2), 1, m.profondeur / (r * Math.SQRT2));
        toit.position.set(0, hm + haut / 2, 0);
        obj.add(toit);
      } else if (m.genre === "table" || m.genre === "bureau" || m.genre === "table_extensible") {
        obj.add(boite(m.largeur, 0.05, m.profondeur, mat, 0, hm - 0.025, 0));
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
          obj.add(boite(0.05, hm - 0.05, 0.05, mat, dx * (m.largeur / 2 - 0.06), (hm - 0.05) / 2, dz * (m.profondeur / 2 - 0.06)));
      } else {
        obj.add(boite(m.largeur, hm, m.profondeur, mat, 0, hm / 2, 0));
      }
      g.add(obj);
    }
    // symboles
    if (options.symboles) for (const s of (plan.symboles || []).filter((x) => (x.niveau || plan.niveaux[0].id) === n.id && !["escalier", "trappe", "champ_pv", "nord"].includes(x.genre))) {
      const cat = PAR_GENRE[s.genre] || { famille: "repere" };
      const haut = typeof s.hauteur === "number" ? s.hauteur : cat.hauteur == null ? h - 0.04 : cat.hauteur;
      const col = new THREE.Color(s.a_placer ? "#d9822b" : couleur(s.genre, cat.famille));
      let geo;
      if (s.genre === "lumiere") geo = new THREE.CylinderGeometry(0.12, 0.12, 0.05, 20);
      else if (s.genre === "daaf") geo = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16);
      else if (s.genre === "bouche_clim") geo = new THREE.BoxGeometry(0.4, 0.02, 0.15);
      else if (s.genre === "detecteur_presence") geo = new THREE.SphereGeometry(0.05, 12, 8);
      else if (s.genre === "bouche_vmc") geo = new THREE.CylinderGeometry(0.08, 0.08, 0.03, 20);
      else if (cat.famille === "aspiration") geo = new THREE.BoxGeometry(0.12, 0.12, 0.05);
      else if (cat.famille === "plomberie") geo = new THREE.CylinderGeometry(0.04, 0.04, 0.12, 12);
      else if (s.genre === "tableau" || s.genre === "coffret_com") geo = new THREE.BoxGeometry(0.5, 0.6, 0.12);
      else if (cat.famille === "elec" && !["prise", "prise20", "prise_plan", "applique", "balisage"].includes(s.genre)) geo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
      else geo = new THREE.BoxGeometry(0.1, 0.1, 0.06);
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: col, emissive: s.genre === "lumiere" ? 0x665500 : 0x000000 }));
      m.position.set(s.x, haut, s.y);
      g.add(m);
      pts.push([s.x, s.y]);
    }
    // pièce à hauteur propre (atelier…) : toit plat à sa hauteur, débord de 30 cm
    if (toit) for (const p of sous.pieces.filter((x) => typeof x.hauteur === "number" && !x.veranda && x.points && x.points.length >= 3)) {
      const forme = new THREE.Shape(p.points.map(([x, y]) => new THREE.Vector2(x, -y)));
      const dalle = new THREE.Mesh(new THREE.ExtrudeGeometry(forme, { depth: 0.2, bevelEnabled: false }), MAT.dalle);
      dalle.rotation.x = -Math.PI / 2; dalle.position.y = p.hauteur;
      g.add(dalle);
    }
    // véranda : pergola bioclimatique (cadre alu + lames orientables), à la place du toit de la maison
    if (options.toit) for (const p of sous.pieces.filter((x) => x.veranda && x.points && x.points.length >= 3)) {
      const xs = p.points.map((q) => q[0]), ys = p.points.map((q) => q[1]);
      const xa = Math.min(...xs), xb = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys);
      const alu = new THREE.MeshLambertMaterial({ color: 0x5f666d }), lame = new THREE.MeshLambertMaterial({ color: 0xd9dcdf, side: THREE.DoubleSide });
      for (const [x, y] of [[xa, ya], [xb, ya], [xa, yb], [xb, yb]]) g.add(boite(0.15, h, 0.15, alu, x, h / 2, y));
      for (const y of [ya, yb]) g.add(boite(xb - xa, 0.2, 0.15, alu, (xa + xb) / 2, h + 0.1, y));
      for (const x of [xa, xb]) g.add(boite(0.15, 0.2, yb - ya, alu, x, h + 0.1, (ya + yb) / 2));
      const pas = 0.2, nb = Math.max(1, Math.floor((yb - ya) / pas));
      for (let i = 0; i < nb; i++) {                                     // lames parallèles à la façade
        const l = boite(xb - xa - 0.15, 0.02, pas - 0.01, lame, (xa + xb) / 2, h + 0.12, ya + pas * (i + 0.5));
        l.rotation.x = p.lames_ouvertes ? Math.PI * 0.42 : 0;
        g.add(l);
      }
    }
    return z0 + h;
  }

  // Isolant en couches semi-transparentes : contre les murs extérieurs (côté intérieur, ou côté extérieur en ITE),
  // sur le plafond sous des combles perdus ou un toit plat, et sur le sol des pièces posées sur le terrain.
  const matsIsolant = new Map();
  function matIsolant(k) {
    if (!matsIsolant.has(k)) {
      const m = new THREE.MeshLambertMaterial({ color: (ISOLANTS[k] || ISOLANTS.laine_verre).couleur, transparent: true, opacity: 0.75 });
      matsIsolant.set(k, m); partages.add(m);
    }
    return matsIsolant.get(k);
  }
  function dessinerIsolation(plan, n, g, sousToit) {
    const P = paroisDe(plan);
    for (const x of geometrieIsolation(plan).filter((y) => y.niveau.id === n.id)) {
      const reg = isolantMurs(P, x.piece);
      const e = Math.max(0.02, (+reg.epaisseur || 0) / 100);
      if (!sousToit && reg.isolant !== "aucun" && reg.epaisseur > 0) for (const m of x.murs) {
        const sens = P.mur.pose === "exterieur" ? -1 : 1, d = (0.1 + e / 2) * sens;
        const tm = (m.t0 + m.t1) / 2, L = distance(m.a, m.b);
        const cx = m.a[0] + m.ux * L * tm + m.nx * d, cy = m.a[1] + m.uy * L * tm + m.ny * d;
        g.add(boite(m.L, x.h - 0.02, e, matIsolant(reg.isolant), cx, x.h / 2, cy, -Math.atan2(m.uy, m.ux)));
      }
      const forme = new THREE.Shape(x.piece.points.map(([a, b]) => new THREE.Vector2(a, -b)));
      const plaque = (k, ep, y) => {
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(forme, { depth: ep, bevelEnabled: false }), matIsolant(k));
        m.rotation.x = -Math.PI / 2; m.position.y = y; g.add(m);
      };
      if (x.plafond && P.toit.type !== "rampants" && P.toit.isolant !== "aucun" && P.toit.epaisseur > 0)
        plaque(P.toit.isolant, P.toit.epaisseur / 100, x.h + (P.toit.type === "toit_plat" ? 0.2 : 0.01));
      if (x.sol.surface && P.sol.isolant !== "aucun" && P.sol.epaisseur > 0)
        plaque(P.sol.isolant, Math.min(0.05, P.sol.epaisseur / 100), 0.008);      // sous la chape : on la montre en fine couche
    }
  }

  function construireToit(plan, niveauHaut) {
    const t = toitInfo(plan);
    if (!niveauHaut) return;
    const forme = (plan.toit || {}).forme || "aucun";
    if (forme === "aucun") return;
    if (t) dessinerToit(plan, t);
    // pièces hors du toit principal : toit plat pour une partie accolée (cellier), toit complet pour un bâtiment séparé
    const debord = 0.3;
    const cadre = t ? [t.x0 + debord, t.y0 + debord, t.x1 - debord, t.y1 - debord] : null;
    for (const z of toitsSecondaires(plan, cadre, t ? t.haut.id : null)) {
      const r = { forme: z.accole || (plan.toit || {}).annexes === "plat" ? "plat" : forme, x0: z.x0 - debord, x1: z.x1 + debord, y0: z.y0 - debord, y1: z.y1 + debord, base: z.base };
      dessinerToit(plan, r);
    }
  }

  function dessinerToit(plan, t) {
    const { forme, x0, x1, y0, y1, base } = t;
    const pente = Math.tan(((plan.toit || {}).pente || 35) * Math.PI / 180);
    const g = new THREE.Group();
    groupe.add(g);
    if (forme === "plat") {
      g.add(boite(x1 - x0, 0.25, y1 - y0, MAT.dalle, (x0 + x1) / 2, base + 0.125, (y0 + y1) / 2));
      return;
    }
    // faîtage dans le sens de la plus grande longueur
    const enX = (x1 - x0) >= (y1 - y0);
    const demi = enX ? (y1 - y0) / 2 : (x1 - x0) / 2;
    const hf = demi * pente;
    const V = (a, b, c) => new THREE.Vector3(a, b, c);
    let sommets;
    if (enX) {
      const ym = (y0 + y1) / 2;
      const r = forme === "quatre_pentes" ? Math.min(demi, (x1 - x0) / 2) : 0;
      const A = V(x0, base, y0), B = V(x1, base, y0), Cc = V(x1, base, y1), D = V(x0, base, y1);
      const F1 = V(x0 + r, base + hf, ym), F2 = V(x1 - r, base + hf, ym);
      sommets = [[A, B, F2, F1], [Cc, D, F1, F2], [B, Cc, F2], [D, A, F1]];
    } else {
      const xm = (x0 + x1) / 2;
      const r = forme === "quatre_pentes" ? Math.min(demi, (y1 - y0) / 2) : 0;
      const A = V(x0, base, y0), B = V(x1, base, y0), Cc = V(x1, base, y1), D = V(x0, base, y1);
      const F1 = V(xm, base + hf, y0 + r), F2 = V(xm, base + hf, y1 - r);
      sommets = [[B, Cc, F2, F1], [D, A, F1, F2], [A, B, F1], [Cc, D, F2]];
    }
    sommets.forEach((poly, i) => {
      const pos = [];
      const tri = poly.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
      for (const t of tri) for (const k of t) pos.push(poly[k].x, poly[k].y, poly[k].z);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      // en deux pentes, les triangles d'about sont des pignons (murs), pas de la toiture
      const mat = (forme === "deux_pentes" && i >= 2) ? MAT.pignon : MAT.toit;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      g.add(m);
    });
  }

  // Descente de garage : dalle en pente et murs de soutènement, chacun en « ruban » qui suit l'axe (droit ou en virage).
  function construireDescente(d) {
    const pr = profilDescente(d), w = d.largeur / 2, M = DESCENTE.mur, EP = 0.25, ss = echantillonsDescente(d, pr);
    // section rectangulaire [k0, k1] × [bas(s), haut(s)] tirée le long de l'axe, fermée aux deux bouts
    const ruban = (k0, k1, bas, haut, mat) => {
      const coins = ss.map((s) => {
        const z = altitudeDescente(pr, s), a = pointDescente(d, s, k0), b = pointDescente(d, s, k1);
        const zb = bas(z), zh = haut(z);
        return [[a.x, zb, a.y], [b.x, zb, b.y], [b.x, zh, b.y], [a.x, zh, a.y]];
      });
      const pos = [];
      const quad = (p, q, r, t) => pos.push(...p, ...q, ...r, ...p, ...r, ...t);
      for (let i = 0; i + 1 < coins.length; i++)
        for (let j = 0; j < 4; j++) quad(coins[i][j], coins[i + 1][j], coins[i + 1][(j + 1) % 4], coins[i][(j + 1) % 4]);
      const [c0, c1] = [coins[0], coins[coins.length - 1]];
      quad(c0[0], c0[3], c0[2], c0[1]); quad(c1[0], c1[1], c1[2], c1[3]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true; m.receiveShadow = true;
      groupe.add(m);
    };
    ruban(-w, w, (z) => z - EP, (z) => z, MAT.rampe);                                   // dalle
    ruban(-w - M, -w, (z) => z - EP, () => 0.15, MAT.beton);                            // murs de soutènement
    ruban(w, w + M, (z) => z - EP, () => 0.15, MAT.beton);
  }

  function construire(plan, niveau) {
    planCourant = plan; niveauCourant = niveau;
    vider();
    const pts = [];
    const affiches = niveauxAffiches(plan);
    const ySol = placerSol(affiches);
    const tp = toitInfo(plan);
    for (const n of affiches) {
      // toit décoché : on enlève aussi les combles qui sont dessous, pour voir l'intérieur de la maison
      if (!options.toit && affiches.length > 1 && tp && tp.forme !== "plat" && tp.haut.id === n.id && estCombles(n)) continue;
      construireNiveau(plan, n, pts);
    }
    const trous = plan.descente && ySol > -0.05 ? [empriseDescente(plan.descente, false)] : [];
    percerSol(trous);
    grille.visible = !trous.length;                                    // la grille passerait par-dessus le trou
    if (plan.descente) construireDescente(plan.descente);
    if (plan.terrain) {                                                // pelouse de la parcelle
      const t = plan.terrain;
      const herbe = new THREE.Mesh(surface(t.x, t.y, t.x + t.largeur, t.y + t.profondeur, trous), new THREE.MeshLambertMaterial({ color: 0x9cc27a }));
      herbe.rotation.x = -Math.PI / 2;
      herbe.position.set(0, ySol + 0.01, 0);
      herbe.receiveShadow = true;
      groupe.add(herbe);
    }
    const plusHaut = (plan.niveaux || []).slice().sort((a, b) => b.altitude - a.altitude)[0];
    if (options.toit && options.tous) construireToit(plan, plusHaut);
    if (premier && pts.length) {
      premier = false;
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const taille = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 6);
      const haut = Math.max(...(plan.niveaux || [{ altitude: 0, hauteur: 2.5 }]).map((n) => n.altitude + n.hauteur));
      controles.target.set(cx, Math.min(haut / 2, 2), cy);
      camera.position.set(cx + taille * 0.9, taille * 0.9 + haut, cy + taille * 1.3);
      controles.update();
    }
  }

  function taille() {
    const w = conteneur.clientWidth, hh = conteneur.clientHeight;
    if (!w || !hh) return;
    rendu.setSize(w, hh);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
  }
  const observateur = new ResizeObserver(taille);
  observateur.observe(conteneur);
  taille();

  let boucle = 0;
  function animer() {
    boucle = requestAnimationFrame(animer);
    controles.update();
    rendu.render(scene, camera);
  }
  construire(planInitial, niveauInitial);
  animer();

  return {
    mettreAJour: (plan, niveau) => { construire(plan, niveau ?? niveauCourant); majSoleil(); },
    detruire() {
      cancelAnimationFrame(boucle);
      observateur.disconnect();
      vider();
      Object.values(MAT).forEach((m) => m.dispose());
      controles.dispose();
      window.removeEventListener("keydown", touche, true);
      rendu.dispose();
      rendu.domElement.remove();
      opts.remove();
    },
  };
}
