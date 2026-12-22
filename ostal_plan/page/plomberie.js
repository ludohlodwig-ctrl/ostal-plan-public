// Dossier plomberie : alimentation en « pieuvre » depuis la nourrice (un tuyau par point d'eau, eau froide et eau
// chaude) et évacuations en PVC, calculées depuis les symboles de plomberie du plan. Module pur, testé à part.
"use strict";

// Ce que demande chaque appareil (repéré par le meuble ou l'appareil le plus proche du point d'eau, à 1,5 m au plus).
export const APPAREILS = {
  wc: { nom: "WC", chaude: false, evac: 100 },
  lavabo: { nom: "Lavabo", chaude: true, evac: 40 },
  lave_mains: { nom: "Lave-mains", chaude: true, evac: 32 },
  douche: { nom: "Douche", chaude: true, evac: 50 },
  douche_italienne: { nom: "Douche à l'italienne", chaude: true, evac: 50 },
  siphon_sol: { nom: "Douche à l'italienne", chaude: true, evac: 50 },
  baignoire: { nom: "Baignoire", chaude: true, evac: 40 },
  evier: { nom: "Évier", chaude: true, evac: 40 },
  evier_atelier: { nom: "Lavabo d'atelier", chaude: true, evac: 40 },
  lave_linge: { nom: "Lave-linge", chaude: false, evac: 40 },
  lave_vaisselle: { nom: "Lave-vaisselle", chaude: false, evac: 40 },
  chauffe_eau: { nom: "Chauffe-eau", chaude: false, evac: 32 },
  adoucisseur: { nom: "Adoucisseur", chaude: false, evac: 32 },     // son évacuation (régénération + trop-plein)
};
const APPAREILS_MENAGERS = new Set(["lave_linge", "lave_vaisselle"]);   // repérés seulement tout près (50 cm)
const PAR_PIECE = { cuisine: "evier", "salle de bain": "lavabo", wc: "wc", buanderie: "lave_linge", atelier: "evier_atelier" };
const RESERVE = 1.0;          // m de tuyau pour le raccordement à chaque bout
const BARRE_PVC = 4;          // m
const COURONNE_PER = 50;      // m

const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// plan, niveauDe(id) → {altitude, hauteur}, pieceDe(symbole) → nom de pièce
export function calculerPlomberie(plan, niveauDe, pieceDe) {
  const symboles = (plan.symboles || []).filter((s) => !s.a_placer);
  const meubles = plan.meubles || [];
  const avertissements = [];
  const z = (s, h) => niveauDe(s.niveau).altitude + h;
  const plafond = (s) => { const n = niveauDe(s.niveau); return n.altitude + n.hauteur; };

  // plusieurs nourrices (maison + bâtiment séparé) : la principale est près du traitement d'eau (filtre, adoucisseur),
  // les autres sont alimentées depuis elle par un tuyau enterré ; chaque point d'eau part de la nourrice la plus proche
  const toutes = symboles.filter((s) => s.genre === "nourrice");
  const traitementEau = symboles.find((s) => s.genre === "adoucisseur" || s.genre === "filtre_eau");
  let nourrice = toutes.length > 1 && traitementEau
    ? toutes.slice().sort((a, b) => dist(a, traitementEau) - dist(b, traitementEau))[0] : toutes[0];
  const secondaires = toutes.filter((n) => n !== nourrice);
  if (!nourrice) {
    nourrice = symboles.find((s) => s.genre === "chauffe_eau");
    avertissements.push(nourrice ? "Pas de nourrice sur le plan : calcul fait depuis le chauffe-eau. Pose le symbole « Nourrice » au local technique."
                                 : "Pas de nourrice ni de chauffe-eau sur le plan : pose le symbole « Nourrice » au local technique.");
  }
  // type d'un point d'eau ou d'une évacuation : l'objet le plus proche, sinon la pièce
  const candidats = [
    ...meubles.filter((m) => APPAREILS[m.genre]).map((m) => ({ genre: m.genre, x: m.x, y: m.y, niveau: m.niveau })),
    ...symboles.filter((s) => APPAREILS[s.genre] && s.genre !== "siphon_sol").map((s) => ({ genre: s.genre, x: s.x, y: s.y, niveau: s.niveau })),
  ];
  const typeDe = (p, inclureSiphon) => {
    const proches = candidats.filter((c) => c.niveau === p.niveau && dist(c, p) <= (APPAREILS_MENAGERS.has(c.genre) ? 0.5 : 1.5));
    if (inclureSiphon && p.genre === "siphon_sol") return "siphon_sol";
    if (proches.length) return proches.sort((a, b) => dist(a, p) - dist(b, p))[0].genre;
    const piece = (pieceDe(p) || "").toLowerCase();
    const k = Object.keys(PAR_PIECE).find((m) => piece.includes(m));
    return k ? PAR_PIECE[k] : null;
  };

  // bâtiments : pièces d'un même niveau qui se touchent (la maison, l'annexe séparée…) ; un point d'eau part d'une
  // nourrice de son bâtiment, jamais d'un tuyau qui traverserait le jardin
  const pcs = (plan.pieces || []).filter((q) => q.points && q.points.length >= 3);
  const bornes = pcs.map((q) => ({ niveau: q.niveau, x0: Math.min(...q.points.map((v) => v[0])), x1: Math.max(...q.points.map((v) => v[0])),
                                  y0: Math.min(...q.points.map((v) => v[1])), y1: Math.max(...q.points.map((v) => v[1])) }));
  const parent = pcs.map((_, i) => i);
  const racine = (i) => (parent[i] === i ? i : (parent[i] = racine(parent[i])));
  for (let i = 0; i < pcs.length; i++) for (let j = i + 1; j < pcs.length; j++) {
    const a = bornes[i], b = bornes[j];
    if (a.niveau === b.niveau && a.x0 <= b.x1 + 0.05 && b.x0 <= a.x1 + 0.05 && a.y0 <= b.y1 + 0.05 && b.y0 <= a.y1 + 0.05) parent[racine(i)] = racine(j);
  }
  const dansPiece = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
  const batiment = (o) => { const i = pcs.findIndex((q) => q.niveau === o.niveau && dansPiece([o.x, o.y], q.points)); return i < 0 ? null : racine(i); };
  // alimentation : un tuyau d'eau froide (et un d'eau chaude si besoin) par point d'eau, depuis la nourrice
  const points = [];
  for (const p of symboles.filter((s) => s.genre === "eau")) {
    const type = typeDe(p, false);
    const app = APPAREILS[type] || { nom: "Point d'eau", chaude: true, evac: 40 };
    let longueur = 0;
    const candidates = [nourrice, ...secondaires].filter(Boolean);
    const memeBatiment = candidates.filter((c) => batiment(c) !== null && batiment(c) === batiment(p));
    const depuis = (memeBatiment.length ? memeBatiment : candidates).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (depuis) {
      const zn = z(depuis, 1.2), zc = plafond(depuis), zp = z(p, 0.5);
      longueur = Math.ceil(dist(depuis, p) * 1.15 + (zc - zn) + Math.abs(zp - zc) + RESERVE);
    }
    // petit chauffe-eau posé tout près (sous l'évier, le lave-mains) : l'eau chaude est faite sur place
    const local = app.chaude && symboles.some((c) => c.genre === "chauffe_eau" && c.niveau === p.niveau && dist(c, p) <= 1.5
                                                && !(depuis && dist(c, depuis) <= 1.5));
    points.push({ id: p.id, piece: pieceDe(p) || "Extérieur", appareil: app.nom, chaude: app.chaude && !local, chaudeLocale: local,
                  longueur, nourrice: depuis && depuis !== nourrice ? (pieceDe(depuis) || "annexe") : null });
  }
  // évacuations : descente sous le plancher puis trajet jusqu'à la sortie des eaux usées
  const sortie = symboles.find((s) => s.genre === "sortie_eu");
  if (!sortie && symboles.some((s) => s.genre === "evacuation" || s.genre === "siphon_sol"))
    avertissements.push("Pas de « Sortie des eaux usées » sur le plan : longueurs d'évacuation estimées jusqu'au mur le plus proche.");
  const pieces = plan.pieces || [];
  const xs = pieces.flatMap((p) => p.points.map((q) => q[0])), ys = pieces.flatMap((p) => p.points.map((q) => q[1]));
  const boite = xs.length ? { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } : null;
  // chaque appareil descend sous son plancher et rejoint le collecteur Ø100 (environ 1,5 m de branchement) ;
  // le collecteur court au plafond du sous-sol depuis le point le plus éloigné jusqu'à la sortie
  const evacuations = [];
  let collecteur = 0;
  for (const e of symboles.filter((s) => s.genre === "evacuation" || s.genre === "siphon_sol")) {
    const type = typeDe(e, true);
    const app = APPAREILS[type] || { nom: "Évacuation", evac: 40 };
    let horizontal;
    if (sortie) horizontal = dist(e, sortie);
    else if (boite) horizontal = Math.min(e.x - boite.x0, boite.x1 - e.x, e.y - boite.y0, boite.y1 - e.y);
    else horizontal = 3;
    collecteur = Math.max(collecteur, horizontal * 1.1 + 1);
    evacuations.push({ id: e.id, piece: pieceDe(e) || "Extérieur", appareil: app.nom, diametre: app.evac,
                       longueur: Math.ceil(0.8 + 1.5 + 0.5), sousSol: niveauDe(e.niveau).altitude < -0.5 });
  }
  if (evacuations.some((e) => e.sousSol))
    avertissements.push("Évacuations au sous-sol (" + [...new Set(evacuations.filter((e) => e.sousSol).map((e) => e.appareil))].join(", ")
      + ") : elles sont sous le niveau de la rue. Vérifier la hauteur du tout-à-l'égout ; s'il est plus haut, prévoir une pompe de relevage.");
  // traitement de l'eau : filtre à sédiments puis adoucisseur à l'arrivée ; les robinets d'eau non adoucie (à boire)
  // sont piqués avant l'adoucisseur, chacun par son propre tuyau d'eau froide
  const traitement = calculerTraitement(plan, symboles, nourrice, z, plafond, pieceDe, avertissements);
  // liaisons enterrées vers les nourrices secondaires (hors gel à 80 cm, gaine bleue)
  const liaisons = secondaires.map((n) => ({ vers: pieceDe(n) || "annexe",
    longueur: nourrice ? Math.ceil(dist(nourrice, n) * 1.15 + 2 * 0.8 + 2 * (plafond(nourrice) - z(nourrice, 1.2)) + 2 * RESERVE) : 0 }));
  for (const p of points.filter((q) => q.chaudeLocale))
    avertissements.push(`${p.appareil} (${p.piece}) : eau chaude faite sur place par le petit chauffe-eau posé à côté.`);
  // totaux
  const ef = points.length, ec = points.filter((p) => p.chaude).length;
  const perBleu = points.reduce((t, p) => t + p.longueur, 0), perRouge = points.filter((p) => p.chaude).reduce((t, p) => t + p.longueur, 0);
  const pvc = {};
  for (const e of evacuations) pvc[e.diametre] = (pvc[e.diametre] || 0) + e.longueur;
  if (evacuations.length) pvc[100] = (pvc[100] || 0) + Math.ceil(collecteur);   // collecteur commun jusqu'à la sortie
  const materiel = [];
  if (ef) {
    const groupes = secondaires.length ? [[nourrice, null], ...secondaires.map((n) => [n, pieceDe(n) || "annexe"])] : [[nourrice, null]];
    for (const [, nom] of groupes) {
      const pts = points.filter((q) => (q.nourrice || null) === nom), f = pts.length, c = pts.filter((q) => q.chaude).length;
      if (!f) continue;
      const ou = secondaires.length ? (nom ? ` – ${nom}` : " – principale") : "";
      materiel.push({ des: `Nourrice d'eau froide ${f + 1} départs (1 de réserve)${ou}`, qte: "1" });
      if (c) materiel.push({ des: `Nourrice d'eau chaude ${c + 1} départs (1 de réserve)${ou}`, qte: "1" });
    }
    for (const l of liaisons)
      materiel.push({ des: `Tube PE Ø25 alimentaire enterré vers la nourrice « ${l.vers} » (80 cm de profondeur, gaine et grillage bleus)`,
                      qte: `≈ ${Math.ceil(l.longueur * 1.1)} m`, note: "robinet d'arrêt + purge au départ (gel)" });
    materiel.push({ des: "Multicouche ou PER Ø16 en gaine bleue (eau froide)", qte: `≈ ${Math.ceil(perBleu * 1.1)} m`,
                    note: `${Math.ceil(perBleu * 1.1 / COURONNE_PER)} couronne(s) de ${COURONNE_PER} m` });
    if (ec) materiel.push({ des: "Multicouche ou PER Ø16 en gaine rouge (eau chaude)", qte: `≈ ${Math.ceil(perRouge * 1.1)} m`,
                            note: `${Math.ceil(perRouge * 1.1 / COURONNE_PER)} couronne(s) de ${COURONNE_PER} m` });
    materiel.push({ des: "Raccords à sertir ou à glissement Ø16 (2 par tuyau) + plaques de fixation murales", qte: `${2 * (ef + ec)}` });
    materiel.push({ des: "Robinet d'arrêt général + réducteur de pression + clapet anti-retour (arrivée)", qte: "1 lot" });
  }
  materiel.push(...traitement.materiel);
  for (const d of Object.keys(pvc).map(Number).sort((a, b) => a - b)) {
    const m = Math.ceil(pvc[d] * 1.1);
    materiel.push({ des: `Tube PVC évacuation Ø${d}`, qte: `≈ ${m} m`, note: `${Math.ceil(m / BARRE_PVC)} barre(s) de ${BARRE_PVC} m` });
  }
  if (evacuations.length) {
    materiel.push({ des: "Coudes, culottes et manchons PVC (environ 3 par évacuation) + colle et décapant", qte: `≈ ${3 * evacuations.length}` });
    materiel.push({ des: "Colliers de fixation (1 tous les 50 cm à 1 m)", qte: `≈ ${Math.ceil(Object.values(pvc).reduce((a, b) => a + b, 0) * 1.1)}` });
  }
  return { nourrice, secondaires, liaisons, points, evacuations, materiel, avertissements, ef, ec, collecteur: Math.ceil(collecteur), traitement };
}

// ---------------------------------------------------------------- traitement de l'eau
// Repères seulement (le réglage se fait avec la dureté mesurée au robinet, bandelette ou analyse de la mairie).
export const TRAITEMENT = {
  durete: 30,          // °f de l'eau du réseau, par défaut (eau calcaire)
  residuelle: 12,      // °f laissés après l'adoucisseur (8 à 15 : une eau trop douce attaque les tuyaux)
  litresJour: 120,     // eau consommée par personne et par jour
  selParDegreM3: 27,   // g de sel par °f retiré et par m³ (≈ 150 g de sel par litre de résine qui retient ≈ 5,5 °f·m³)
};
const PRES = 2.5;      // m : prise de courant et évacuation à moins de 2,5 m de l'adoucisseur

function calculerTraitement(plan, symboles, nourrice, z, plafond, pieceDe, avertissements) {
  const filtre = symboles.find((s) => s.genre === "filtre_eau") || null;
  const adoucisseur = symboles.find((s) => s.genre === "adoucisseur") || null;
  const robinets = symboles.filter((s) => s.genre === "eau_brute");
  const materiel = [];
  const r = { filtre: !!filtre, adoucisseur: !!adoucisseur, nonAdoucis: [], durete: null, residuelle: null, selKg: 0, resine: 0, materiel };
  if (!filtre && !adoucisseur && !robinets.length) return r;
  const depart = adoucisseur || filtre || nourrice;
  for (const p of robinets) {
    let longueur = 0;
    if (depart) longueur = Math.ceil(dist(depart, p) * 1.15 + (plafond(depart) - z(depart, 1.0)) + Math.abs(z(p, 0.5) - plafond(depart)) + RESERVE);
    r.nonAdoucis.push({ id: p.id, piece: pieceDe(p) || "Extérieur", longueur });
  }
  if (filtre) {
    materiel.push({ des: "Filtre à sédiments 25 µm à cartouche (entrée d'eau, avant le réducteur) + 2 cartouches d'avance", qte: "1",
                    note: "cartouche à changer 1 à 2 fois par an" });
  }
  if (adoucisseur) {
    const personnes = Math.max(1, Number((symboles.find((s) => s.genre === "cuve_pluie") || {}).personnes) || 4);
    const durete = Number(adoucisseur.durete) || TRAITEMENT.durete;
    const residuelle = Number(adoucisseur.residuelle) || TRAITEMENT.residuelle;
    // l'eau de pluie alimente déjà les WC et le lave-linge (eau douce) : l'adoucisseur ne traite que le reste
    const pluie = symboles.some((s) => s.genre === "cuve_pluie");
    const m3 = personnes * TRAITEMENT.litresJour * 365 / 1000 * (pluie ? 0.6 : 0.85);
    const retire = Math.max(0, durete - residuelle);
    r.durete = durete; r.residuelle = residuelle;
    r.selKg = Math.ceil(m3 * retire * TRAITEMENT.selParDegreM3 / 1000);
    r.resine = personnes <= 2 ? 10 : personnes <= 4 ? 15 : 20;
    r.personnes = personnes; r.m3 = Math.round(m3);
    materiel.push({ des: `Adoucisseur à résine ${r.resine} L, vanne volumétrique (régénère selon l'eau consommée)`, qte: "1",
                    note: `pour ${personnes} personne(s), eau à ${durete} °f réglée à ${residuelle} °f` });
    materiel.push({ des: "Kit by-pass 3 vannes (ou by-pass intégré) + flexibles inox 1\"", qte: "1 lot" });
    materiel.push({ des: "Sel régénérant en pastilles", qte: `≈ ${r.selKg} kg / an`, note: `${Math.max(1, Math.ceil(r.selKg / 25))} sac(s) de 25 kg par an` });
    materiel.push({ des: "Évacuation de régénération et trop-plein : tuyau Ø12–16 vers un siphon avec garde d'air (pas raccordé en direct)", qte: "1 lot" });
    const proche = (genres) => symboles.some((s) => genres.includes(s.genre) && s.niveau === adoucisseur.niveau && dist(s, adoucisseur) <= PRES);
    if (!proche(["prise", "prise20", "prise_plan"])) avertissements.push("Adoucisseur : pose une prise de courant à côté (moins de 2,5 m), il a besoin du 230 V pour sa vanne.");
    if (!proche(["evacuation", "siphon_sol"])) avertissements.push("Adoucisseur : pose une évacuation à côté (moins de 2,5 m) pour l'eau de régénération et le trop-plein du bac à sel.");
    if (!robinets.length) avertissements.push("Adoucisseur : garde au moins un robinet d'eau non adoucie pour boire et cuisiner, à l'évier (symbole « Robinet d'eau non adoucie »).");
  } else if (robinets.length) {
    avertissements.push("Robinet d'eau non adoucie sur le plan, mais pas d'adoucisseur : toute l'eau est déjà non adoucie.");
  }
  if (r.nonAdoucis.length) {
    const m = r.nonAdoucis.reduce((t, p) => t + p.longueur, 0);
    materiel.push({ des: "Multicouche ou PER Ø16 en gaine bleue pour l'eau non adoucie (piqué avant l'adoucisseur)", qte: `≈ ${Math.ceil(m * 1.1)} m`,
                    note: `${r.nonAdoucis.length} robinet(s) : ${r.nonAdoucis.map((p) => p.piece).join(", ")}` });
    materiel.push({ des: "Robinet d'eau non adoucie (robinet séparé ou mitigeur 3 voies à l'évier)", qte: `${r.nonAdoucis.length}` });
  }
  return r;
}

export function htmlPlomberie(r, echapper) {
  const lignesEau = r.points.map((p) => `<tr><td>${echapper(p.piece)}${p.nourrice ? ` <small>(nourrice ${echapper(p.nourrice)})</small>` : ""}</td><td>${echapper(p.appareil)}</td><td>${p.chaude ? "froide + chaude" : p.chaudeLocale ? "froide (chauffe-eau sur place)" : "froide"}</td>`
    + `<td class="nb">${p.longueur} m</td></tr>`).join("")
    + ((r.traitement || {}).nonAdoucis || []).map((p) => `<tr><td>${echapper(p.piece)}</td><td>Eau non adoucie (à boire)</td><td>froide, avant l'adoucisseur</td>`
    + `<td class="nb">${p.longueur} m</td></tr>`).join("");
  const lignesEvac = r.evacuations.map((e) => `<tr><td>${echapper(e.piece)}</td><td>${echapper(e.appareil)}</td><td>Ø${e.diametre}</td>`
    + `<td class="nb">${e.longueur} m</td></tr>`).join("");
  const mat = r.materiel.map((m) => `<tr><td>${echapper(m.des)}</td><td class="nb">${echapper(m.qte)}</td><td>${echapper(m.note || "")}</td></tr>`).join("");
  const av = r.avertissements.map((a) => `<li>${echapper(a)}</li>`).join("");
  return `<section><h1>Plomberie – alimentation</h1>
    <p class="info">Distribution « en pieuvre » : un tuyau sans raccord caché par point d'eau, depuis la nourrice
    (${r.ef} départ(s) d'eau froide, ${r.ec} d'eau chaude). Les tuyaux longent le plafond du sous-sol et montent dans les cloisons.</p>
    ${av ? `<ul class="alerte">${av}</ul>` : ""}
    <table><thead><tr><th>Pièce</th><th>Point d'eau</th><th>Eau</th><th>Longueur par tuyau</th></tr></thead><tbody>${lignesEau}</tbody></table>
    <h2>Évacuations</h2>
    <p class="info">Chaque appareil descend sous son plancher et rejoint le collecteur Ø100 (${r.collecteur} m au plafond du
    sous-sol jusqu'à la sortie des eaux usées). Pente de 1 à 3 cm par mètre, sans contre-pente.</p>
    <table><thead><tr><th>Pièce</th><th>Appareil</th><th>Diamètre</th><th>Branchement</th></tr></thead><tbody>${lignesEvac}</tbody></table>
  </section>
  <section><h1>Plomberie – matériel</h1>
    <p class="info">Longueurs avec 10 % de marge. À compléter : l'arrivée d'eau depuis le compteur (tuyau PEHD enterré),
    selon la place du compteur sur le terrain.</p>
    <table><thead><tr><th>Matériel</th><th>Quantité</th><th>Conditionnement</th></tr></thead><tbody>${mat}</tbody></table>
  </section>`;
}

// ---------------------------------------------------------------- eau de pluie
// Cuve enterrée, centrale (pompe + bascule automatique sur l'eau de ville quand la cuve est vide) et réseau séparé
// vers les seuls usages permis (arrêté du 12 juillet 2024) : WC, lave-linge (déclaré au préfet), lavage des sols,
// arrosage et lavage dehors. Jamais la boisson, la cuisine, la vaisselle ni la toilette (douche, bain, lavabo).
export const PLUIE = {
  pluie_mm: 650,               // pluie moyenne par an (repère indicatif ; à ajuster selon la région)
  personnes: 4,
  rendement: 0.9 * 0.9,        // toiture en tuiles × filtre
  wc_l_jour: 25,               // litres par personne et par jour pour les chasses d'eau
  linge_l_jour: 10,            // litres par personne et par jour pour le lave-linge
  dehors_m3_an: 20,            // arrosage du potager, lavage de la voiture (repère)
  jours_reserve: 21,           // la cuve couvre trois semaines sans pluie
  tailles: [3, 5, 7.5, 10, 15, 20],
};
const USAGES_PLUIE = {
  wc: "WC (chasse d'eau)", lave_linge: "Lave-linge", dehors: "Robinet extérieur (arrosage, lavage)", atelier: "Robinet de garage (lavage, sols)",
};
const INTERDITS = new Set(["lavabo", "lave_mains", "douche", "douche_italienne", "siphon_sol", "baignoire", "evier", "lave_vaisselle"]);

const aireP = (pts) => Math.abs(pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

export function calculerPluie(plan, niveauDe, pieceDe) {
  const symboles = (plan.symboles || []).filter((s) => !s.a_placer);
  const cuve = symboles.find((s) => s.genre === "cuve_pluie");
  const centrale = symboles.find((s) => s.genre === "centrale_pluie");
  const points = symboles.filter((s) => s.genre === "point_pluie");
  if (!cuve && !centrale && !points.length) return null;
  const avertissements = [];
  const personnes = Math.max(1, +(cuve && cuve.personnes) || PLUIE.personnes);
  const pluieMm = Math.max(100, +(cuve && cuve.pluie_mm) || PLUIE.pluie_mm);
  // toiture : la plus grande emprise d'un niveau (vue de dessus)
  const parNiveau = {};
  for (const p of plan.pieces || []) parNiveau[p.niveau] = (parNiveau[p.niveau] || 0) + aireP(p.points);
  const toiture = Math.max(0, ...Object.values(parNiveau));
  const recuperable = toiture * pluieMm / 1000 * PLUIE.rendement;            // m³ par an
  // usage de chaque point : l'appareil le plus proche, sinon dehors (hors des pièces) ou la pièce
  const candidats = [
    ...(plan.meubles || []).filter((m) => APPAREILS[m.genre]).map((m) => ({ genre: m.genre, x: m.x, y: m.y, niveau: m.niveau })),
    ...symboles.filter((s) => APPAREILS[s.genre] || s.genre === "lave_linge").map((s) => ({ genre: s.genre, x: s.x, y: s.y, niveau: s.niveau })),
  ];
  const lignes = [];
  for (const p of points) {
    const proche = candidats.filter((c) => c.niveau === p.niveau && dist(c, p) <= 1.2).sort((a, b) => dist(a, p) - dist(b, p))[0];
    const piece = pieceDe(p) || "";
    let usage;
    if (proche && INTERDITS.has(proche.genre)) usage = "interdit";
    else if (proche && (proche.genre === "wc" || proche.genre === "lave_linge")) usage = proche.genre;
    else if (!piece) usage = "dehors";
    else if (/wc|toilette/i.test(piece)) usage = "wc";
    else if (/buanderie|cellier/i.test(piece)) usage = "lave_linge";
    else if (/garage|atelier/i.test(piece)) usage = "atelier";
    else if (/salle de bain|salle d'eau|cuisine/i.test(piece)) usage = "interdit";
    else usage = "dehors";
    let longueur = 0;
    if (centrale) {
      const zc = niveauDe(centrale.niveau), zp = niveauDe(p.niveau);
      longueur = Math.ceil(dist(centrale, p) * 1.15 + Math.abs((zp.altitude + 0.5) - (zc.altitude + zc.hauteur)) + (zc.hauteur - 0.6) + RESERVE);
    }
    lignes.push({ id: p.id, piece: piece || "Extérieur", usage, nom: usage === "interdit" ? `${APPAREILS[proche?.genre]?.nom || "Point d'eau"} : interdit` : USAGES_PLUIE[usage], longueur });
  }
  for (const l of lignes.filter((x) => x.usage === "interdit"))
    avertissements.push(`Point d'eau de pluie près d'un usage interdit (${l.piece}) : l'eau de pluie ne peut servir ni à boire, ni à cuisiner, ni à la vaisselle, ni à la toilette. Le brancher sur l'eau potable.`);
  const a = (u) => lignes.some((l) => l.usage === u);
  const besoins = [];
  if (a("wc")) besoins.push({ nom: "WC", m3: personnes * PLUIE.wc_l_jour * 365 / 1000 });
  if (a("lave_linge")) besoins.push({ nom: "Lave-linge", m3: personnes * PLUIE.linge_l_jour * 365 / 1000 });
  if (a("dehors") || a("atelier")) besoins.push({ nom: "Dehors et garage (arrosage, lavage)", m3: PLUIE.dehors_m3_an });
  const besoin = besoins.reduce((t, b) => t + b.m3, 0);
  const utile = Math.min(recuperable, besoin);
  const brut = utile * PLUIE.jours_reserve / 365;
  const cuveM3 = PLUIE.tailles.find((t) => t >= brut) || PLUIE.tailles[PLUIE.tailles.length - 1];
  if (!cuve) avertissements.push("Pas de cuve sur le plan : pose le symbole « Cuve d'eau de pluie » dehors, près d'une descente de gouttière.");
  if (!centrale) avertissements.push("Pas de centrale sur le plan : pose « Centrale eau de pluie » (groupe Électroménager) au local technique.");
  if (!points.length) avertissements.push("Aucun point d'eau de pluie : pose-en un à chaque WC, au lave-linge et aux robinets extérieurs.");
  if (cuve && niveauDe(cuve.niveau).altitude < -0.5) avertissements.push("La cuve est posée sur un niveau enterré : elle va dehors, enterrée dans le jardin (pose-la au rez-de-chaussée).");
  const aspiration = cuve && centrale ? Math.ceil(dist(cuve, centrale) * 1.1 + 2 + Math.abs(niveauDe(centrale.niveau).altitude)) : 0;
  const reseau = lignes.filter((l) => l.usage !== "interdit").reduce((t, l) => t + l.longueur, 0);
  const materiel = [
    { des: `Cuve enterrée béton ou polyéthylène ${String(cuveM3).replace(".", ",")} m³ avec filtre, trop-plein et rehausse`, qte: "1" },
    { des: "Centrale de gestion (pompe, sonde de niveau, bascule automatique sur l'eau de ville par disconnexion à surverse)", qte: "1" },
    { des: "Tuyau PEHD Ø32 enterré cuve → centrale + gaine pour le câble de la sonde", qte: aspiration ? `≈ ${aspiration} m` : "selon distance" },
    { des: "Tube PVC Ø100 des descentes de gouttière à la cuve, et du trop-plein vers l'égout ou un puisard", qte: "selon descentes" },
  ];
  if (reseau) materiel.push({ des: "Multicouche ou PER Ø16, réseau séparé de l'eau potable (gaine d'une autre couleur)", qte: `≈ ${Math.ceil(reseau * 1.1)} m`,
                              note: `${Math.ceil(reseau * 1.1 / COURONNE_PER)} couronne(s) de ${COURONNE_PER} m` });
  materiel.push({ des: "Étiquettes « Eau non potable » (chaque point d'eau, chaque mètre de tuyau visible, la centrale)", qte: `≈ ${points.length * 2 + Math.ceil(reseau / 2) + 2}` });
  if (a("dehors")) materiel.push({ des: "Robinet extérieur à clé amovible (pour que personne ne boive cette eau)", qte: `${lignes.filter((l) => l.usage === "dehors").length}` });
  return { cuve, centrale, lignes, besoins, besoin, recuperable, utile, cuveM3, toiture, personnes, pluieMm,
           materiel, avertissements, couverture: besoin ? Math.min(1, recuperable / besoin) : 0 };
}

export function htmlPluie(r, echapper) {
  const f = (v, n = 0) => v.toFixed(n).replace(".", ",");
  const usages = r.lignes.map((l) => `<tr><td>${echapper(l.piece)}</td><td>${echapper(l.nom)}</td><td class="nb">${l.longueur ? l.longueur + " m" : "—"}</td></tr>`).join("");
  const besoins = r.besoins.map((b) => `<tr><td>${echapper(b.nom)}</td><td class="nb">${f(b.m3)} m³/an</td></tr>`).join("");
  const mat = r.materiel.map((m) => `<tr><td>${echapper(m.des)}</td><td class="nb">${echapper(m.qte)}</td><td>${echapper(m.note || "")}</td></tr>`).join("");
  const av = r.avertissements.map((a) => `<li>${echapper(a)}</li>`).join("");
  return `<section><h1>Eau de pluie</h1>
    <p class="info">Toiture de ${f(r.toiture)} m² × ${f(r.pluieMm)} mm de pluie par an ≈ <b>${f(r.recuperable)} m³ récupérables</b> par an
    (90 % pour la toiture, 90 % pour le filtre). Besoins pour ${r.personnes} personnes : <b>${f(r.besoin)} m³/an</b>.
    En moyenne sur l'année, l'eau de pluie couvre environ <b>${f(r.couverture * 100)} %</b> de ces besoins ; l'été, après quelques
    semaines sans pluie, la cuve se vide et la centrale passe toute seule sur l'eau de ville. Cuve conseillée : <b>${f(r.cuveM3, r.cuveM3 % 1 ? 1 : 0)} m³</b> (trois semaines sans pluie).</p>
    ${av ? `<ul class="alerte">${av}</ul>` : ""}
    <table><thead><tr><th>Usage</th><th>Par an</th></tr></thead><tbody>${besoins}</tbody></table>
    <h2>Points d'eau de pluie</h2>
    <table><thead><tr><th>Pièce</th><th>Usage</th><th>Tuyau depuis la centrale</th></tr></thead><tbody>${usages}</tbody></table>
    <h2>Règles à respecter</h2>
    <ul>
      <li>Usages permis : chasses d'eau, lavage des sols, arrosage, lavage dehors ; le lave-linge est permis mais doit être déclaré au préfet.</li>
      <li>Interdits, même avec un filtre : boire, cuisiner, laver la vaisselle, se laver (douche, bain, lavabo).</li>
      <li>Aucun lien entre le réseau d'eau de pluie et celui d'eau potable : l'appoint d'eau de ville passe par la disconnexion à surverse de la centrale.</li>
      <li>Tuyaux et robinets repérés « Eau non potable » ; déclarer l'installation à la mairie (service de l'assainissement), car cette eau part à l'égout.</li>
    </ul>
  </section>
  <section><h1>Eau de pluie – matériel</h1>
    <p class="info">Chiffres repères (pluie moyenne, consommation courante) : à confirmer avec l'installateur.</p>
    <table><thead><tr><th>Matériel</th><th>Quantité</th><th>Conditionnement</th></tr></thead><tbody>${mat}</tbody></table>
  </section>`;
}

// ---------------------------------------------------------------- schémas de plomberie
// La nourrice (arrivée, eau froide, chauffe-eau, eau chaude, chaque départ) et une fiche par sorte d'appareil :
// tuyaux d'eau froide et chaude, robinets d'arrêt, raccords, siphon et évacuation.
const COUL = { ef: "#1f6fd1", ec: "#d0021b", evac: "#8a8a8a", pluie: "#2e7d4f" };
const escS = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tx = (x, y, t, o = {}) => `<text x="${x}" y="${y}" font-size="${o.taille || 10}" font-weight="${o.gras ? 700 : 400}" `
  + `text-anchor="${o.ancre || "start"}" fill="${o.couleur || "#222"}" font-family="Segoe UI, Arial, sans-serif">${escS(t)}</text>`;
const tuyau = (pts, c, ep = 4) => `<path d="${pts.map((p, i) => `${i ? "L" : "M"} ${p[0]} ${p[1]}`).join(" ")}" fill="none" stroke="${COUL[c]}" stroke-width="${ep}" stroke-linejoin="round" stroke-linecap="round"/>`;
const vanne = (x, y, c) => `<path d="M ${x - 7} ${y - 6} L ${x + 7} ${y + 6} L ${x + 7} ${y - 6} L ${x - 7} ${y + 6} Z" fill="#fff" stroke="${COUL[c]}" stroke-width="1.6"/>`
  + `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 11}" stroke="#444" stroke-width="1.5"/><line x1="${x - 5}" y1="${y - 11}" x2="${x + 5}" y2="${y - 11}" stroke="#444" stroke-width="2"/>`;
const boiteP = (x, y, w, h, t, sous, fond = "#f3f6fa") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${fond}" stroke="#666" stroke-width="1.4"/>`
  + tx(x + w / 2, y + 16, t, { gras: true, ancre: "middle", taille: 10 }) + (sous ? tx(x + w / 2, y + 30, sous, { ancre: "middle", taille: 8.5, couleur: "#555" }) : "");

export function svgNourrice(r) {
  const froids = r.points.filter((p) => !p.nourrice), chauds = froids.filter((p) => p.chaude);   // schéma de la nourrice principale
  const PAS = 30, haut = 150 + Math.max(froids.length, chauds.length) * PAS + 40, W = 940;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${haut}" viewBox="0 0 ${W} ${haut}"><rect width="${W}" height="${haut}" fill="#fff"/>`];
  // arrivée
  const t = r.traitement || {};
  const chaine = t.adoucisseur ? [["Compteur", "(dehors)"], ["Filtre + réducteur", "voir « Traitement »"], ["Adoucisseur", "avec by-pass"], ["Clapet", "anti-retour"]]
    : t.filtre ? [["Compteur", "(dehors)"], ["Robinet général", ""], ["Filtre + réducteur", "25 µm · 3 bar"], ["Clapet", "anti-retour"]]
    : [["Compteur", "(dehors)"], ["Robinet général", ""], ["Réducteur", "3 bar"], ["Clapet", "anti-retour"]];
  chaine.forEach(([t, st], k) => s.push(boiteP(10 + k * 115, 20, 100, 44, t, st, "#eef5fd")));
  s.push(tuyau([[110, 42], [125, 42]], "ef"), tuyau([[225, 42], [240, 42]], "ef"), tuyau([[340, 42], [355, 42]], "ef"));
  s.push(tuyau([[455, 42], [480, 42], [480, 110], [60, 110], [60, 140]], "ef"));
  s.push(tx(270, 104, "PEHD Ø25 depuis le compteur, puis cuivre ou multicouche Ø20 jusqu'à la nourrice", { taille: 8.5, couleur: "#555" }));
  // nourrice d'eau froide
  const y0 = 150, xF = 60, xC = 520;
  s.push(`<rect x="${xF - 9}" y="${y0 - 6}" width="18" height="${Math.max(1, froids.length) * PAS + 4}" rx="4" fill="${COUL.ef}"/>`, tx(xF + 20, y0 - 14, "Nourrice eau froide", { gras: true, couleur: COUL.ef }));
  const lignes = froids;
  lignes.forEach((p, k) => {
    const y = y0 + 8 + k * PAS;
    s.push(tuyau([[xF + 9, y], [xF + 40, y]], "ef", 3), vanne(xF + 52, y, "ef"), tuyau([[xF + 59, y], [xF + 90, y]], "ef", 3));
    s.push(tx(xF + 96, y + 4, `${k + 1}. ${p.appareil} – ${p.piece}`, { taille: 9.5, gras: p.appareil === "Chauffe-eau" }), tx(xF + 400, y + 4, `${p.longueur} m`, { taille: 9, couleur: "#555", ancre: "end" }));
  });
  // chauffe-eau et nourrice d'eau chaude
  s.push(boiteP(xC - 10, 20, 190, 70, "Chauffe-eau", "eau froide : départ « Chauffe-eau »", "#fff2f2"));
  s.push(tuyau([[xC + 180, 55], [xC + 210, 55], [xC + 210, 130], [xC, 130], [xC, y0 - 6]], "ec"));
  s.push(`<rect x="${xC - 9}" y="${y0 - 6}" width="18" height="${Math.max(1, chauds.length) * PAS + 4}" rx="4" fill="${COUL.ec}"/>`, tx(xC + 34, y0 - 14, "Nourrice eau chaude", { gras: true, ancre: "middle", couleur: COUL.ec }));
  chauds.forEach((p, k) => {
    const y = y0 + 8 + k * PAS;
    s.push(tuyau([[xC + 9, y], [xC + 40, y]], "ec", 3), vanne(xC + 52, y, "ec"), tuyau([[xC + 59, y], [xC + 90, y]], "ec", 3));
    s.push(tx(xC + 96, y + 4, `${p.appareil} – ${p.piece}`, { taille: 9.5 }), tx(xC + 400, y + 4, `${p.longueur} m`, { taille: 9, couleur: "#555", ancre: "end" }));
  });
  s.push(tx(W / 2, haut - 14, "Un tuyau PER ou multicouche Ø16 par départ, sans raccord caché : gaine bleue pour l'eau froide, rouge pour l'eau chaude. "
    + "Une vanne par départ, repérée avec le nom du point d'eau.", { ancre: "middle", taille: 9, couleur: "#555" }));
  s.push("</svg>");
  return s.join("");
}

const FICHES_P = {
  "WC": { ef: true, ec: false, evac: 100, siphon: false, notes: ["Robinet d'arrêt (1/4 de tour) puis flexible vers le réservoir.", "Pipe de WC dans l'évacuation Ø100 : le siphon est dans la cuvette."] },
  "Lavabo": { ef: true, ec: true, evac: 40, siphon: true, notes: ["Deux robinets d'arrêt sous le lavabo, puis les flexibles du mitigeur.", "Siphon sous la vasque, évacuation Ø40 (Ø32 accepté sur une courte longueur)."] },
  "Lave-mains": { ef: true, ec: true, evac: 32, siphon: true, notes: ["Comme un lavabo, évacuation Ø32."] },
  "Douche": { ef: true, ec: true, evac: 50, siphon: true, notes: ["Mitigeur ou colonne : eau froide à droite, eau chaude à gauche.", "Bonde siphoïde, évacuation Ø50 avec une pente continue."] },
  "Douche à l'italienne": { ef: true, ec: true, evac: 50, siphon: true, notes: ["Siphon de sol ou caniveau sous le carrelage, Ø50, pente du sol de 1 à 2 % vers lui.", "Étanchéité sous carrelage (natte ou système liquide) sur tout le sol de douche."] },
  "Baignoire": { ef: true, ec: true, evac: 40, siphon: true, notes: ["Vidage avec trop-plein, évacuation Ø40 ; trappe de visite conseillée."] },
  "Évier": { ef: true, ec: true, evac: 40, siphon: true, notes: ["Deux robinets d'arrêt sous l'évier.", "Siphon à deux entrées si le lave-vaisselle s'y vide."] },
  "Lavabo d'atelier": { ef: true, ec: true, evac: 40, siphon: true, notes: ["Comme un évier ; un séparateur de graisse et de boue est utile pour un atelier mécanique."] },
  "Lave-linge": { ef: true, ec: false, evac: 40, siphon: true, notes: ["Robinet pour machine à laver (20×27) sur l'eau froide.", "Tuyau de vidange dans un siphon de lave-linge en attente, à environ 60 à 80 cm du sol."] },
  "Lave-vaisselle": { ef: true, ec: false, evac: 40, siphon: true, notes: ["Robinet pour machine (20×27) sur l'eau froide.", "Vidange sur l'entrée prévue du siphon de l'évier."] },
};

function svgFicheP(nom, f) {
  const W = 620, H = 210;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>`];
  s.push(boiteP(300, 20, 180, 70, nom, "", "#fffbe6"));
  const arrivee = (c, y, x2) => [tuyau([[20, y], [200, y]], c, 3), vanne(212, y, c), tuyau([[219, y], [x2, y], [x2, 90]], c, 2.5)];
  if (f.ef) { s.push(...arrivee("ef", 120, 360)); s.push(tx(24, 114, "eau froide – PER Ø16 de la nourrice", { taille: 8.5, couleur: COUL.ef })); }
  if (f.ec) { s.push(...arrivee("ec", 150, 420)); s.push(tx(24, 144, "eau chaude – PER Ø16 de la nourrice", { taille: 8.5, couleur: COUL.ec })); }
  s.push(tx(212, f.ec ? 172 : 142, "robinet d'arrêt", { ancre: "middle", taille: 8, couleur: "#555" }));
  // évacuation
  const xe = 470, ep = f.evac >= 100 ? 10 : f.evac >= 50 ? 7 : 6;
  if (f.siphon) s.push(`<path d="M ${xe} 90 L ${xe} 120 Q ${xe} 140 ${xe + 16} 140 Q ${xe + 32} 140 ${xe + 32} 120 L ${xe + 32} 112" fill="none" stroke="${COUL.evac}" stroke-width="${ep}"/>`,
                       tuyau([[xe + 32, 112], [xe + 60, 112], [xe + 60, 180], [W - 10, 192]], "evac", ep), tx(xe + 16, 160, "siphon", { ancre: "middle", taille: 8, couleur: "#555" }));
  else s.push(tuyau([[xe - 40, 90], [xe - 40, 180], [W - 10, 192]], "evac", ep));
  s.push(tx(W - 12, 206, `évacuation PVC Ø${f.evac} · pente 1 à 3 cm/m`, { ancre: "end", taille: 8.5, couleur: "#555", gras: true }));
  s.push("</svg>");
  return s.join("");
}

function svgChauffeEau() {
  const W = 620, H = 230;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>`];
  s.push(`<rect x="330" y="20" width="120" height="170" rx="40" fill="#fff2f2" stroke="#666" stroke-width="1.5"/>`, tx(390, 100, "Chauffe-eau", { gras: true, ancre: "middle" }));
  s.push(tuyau([[20, 200], [150, 200]], "ef", 3), tx(24, 194, "eau froide de la nourrice", { taille: 8.5, couleur: COUL.ef }));
  s.push(boiteP(150, 172, 120, 46, "Groupe de sécurité", "soupape 7 bar", "#eef5fd"));
  s.push(tuyau([[270, 195], [300, 195], [300, 180], [355, 180]], "ef", 3), tx(330, 214, "raccord diélectrique", { ancre: "middle", taille: 8, couleur: "#555" }));
  s.push(`<rect x="350" y="174" width="10" height="12" fill="#c7a26b"/>`, tx(372, 178, "entrée (bleu)", { taille: 8, couleur: COUL.ef }));
  s.push(tuyau([[425, 180], [425, 205], [600, 205]], "ec", 3), `<rect x="420" y="186" width="10" height="12" fill="#c7a26b"/>`,
         tx(520, 199, "eau chaude → nourrice", { ancre: "middle", taille: 8.5, couleur: COUL.ec }));
  s.push(tuyau([[210, 218], [210, 226]], "evac", 4), tx(220, 228, "siphon + évacuation Ø32 (l'eau de la soupape)", { taille: 8, couleur: "#555" }));
  s.push("</svg>");
  return s.join("");
}

// Arrivée d'eau traitée : compteur → robinet général → filtre → réducteur → clapet → piquage de l'eau non adoucie
// → adoucisseur entre deux vannes, avec le by-pass au-dessus → nourrice. Évacuation de l'adoucisseur avec garde d'air.
export function svgTraitement(t) {
  const W = 940, n = t.nonAdoucis.length, H = 330 + Math.max(0, n - 2) * 18;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>`];
  const y = 150;
  s.push(boiteP(10, y - 24, 90, 48, "Compteur", "(dehors)", "#eef5fd"));
  s.push(tuyau([[100, y], [130, y]], "ef"), vanne(142, y, "ef"), tx(142, y + 40, "robinet général", { ancre: "middle", taille: 8, couleur: "#555" }));
  let x = 150;
  const etape = (t1, t2, fond) => { s.push(tuyau([[x, y], [x + 17, y]], "ef"), boiteP(x + 17, y - 24, 88, 48, t1, t2, fond)); x += 105; };
  if (t.filtre) etape("Filtre", "sédiments 25 µm", "#f4f9ef");
  etape("Réducteur", "3 bar", "#eef5fd");
  etape("Clapet", "anti-retour", "#eef5fd");
  // piquage de l'eau non adoucie
  const xp = x + 25;
  s.push(tuyau([[x, y], [xp, y]], "ef"), `<circle cx="${xp}" cy="${y}" r="4" fill="${COUL.ef}"/>`);
  s.push(tuyau([[xp, y], [xp, 60]], "ef", 3), tx(xp + 8, 34, "Eau non adoucie (boire, cuisiner)", { gras: true, taille: 9.5, couleur: COUL.ef }));
  const liste = n ? t.nonAdoucis : [{ piece: "à prévoir : évier de la cuisine", longueur: "" }];
  liste.forEach((p, k) => s.push(tx(xp + 8, 50 + k * 14, `→ robinet ${p.piece}${p.longueur ? ` – ${p.longueur} m` : ""}`, { taille: 8.5, couleur: "#333" })));
  if (t.adoucisseur) {
    const xa = xp + 70;
    s.push(tuyau([[xp, y], [xa - 18, y]], "ef"), vanne(xa - 8, y, "ef"));
    s.push(`<rect x="${xa + 6}" y="${y - 40}" width="120" height="110" rx="10" fill="#f2f7fc" stroke="#666" stroke-width="1.4"/>`,
           tx(xa + 66, y - 20, "Adoucisseur", { gras: true, ancre: "middle" }), tx(xa + 66, y - 6, `résine ${t.resine} L`, { ancre: "middle", taille: 8.5, couleur: "#555" }),
           `<rect x="${xa + 26}" y="${y + 8}" width="80" height="54" rx="4" fill="#fff" stroke="#999"/>`, tx(xa + 66, y + 38, "bac à sel", { ancre: "middle", taille: 8.5, couleur: "#555" }));
    s.push(tuyau([[xa - 1, y], [xa + 6, y]], "ef"));
    const xs = xa + 126;
    s.push(tuyau([[xs, y], [xs + 14, y]], "ef"), vanne(xs + 24, y, "ef"));
    // by-pass au-dessus
    s.push(tuyau([[xa - 30, y], [xa - 30, y - 70], [xs + 52, y - 70], [xs + 52, y]], "ef", 3), vanne(xa + 66, y - 70, "ef"),
           tx(xa + 66, y - 88, "by-pass (fermé en marche normale)", { ancre: "middle", taille: 8.5, couleur: "#555" }));
    s.push(tuyau([[xs + 31, y], [xs + 80, y]], "ef"));
    x = xs + 80;
    // évacuation avec garde d'air, et prise
    s.push(tuyau([[xa + 66, y + 70], [xa + 66, y + 110]], "evac", 3),
           `<rect x="${xa + 50}" y="${y + 112}" width="32" height="12" fill="none" stroke="#666" stroke-dasharray="3 2"/>`,
           tuyau([[xa + 66, y + 126], [xa + 66, y + 150]], "evac", 5),
           tx(xa + 90, y + 122, "garde d'air (le tuyau ne touche pas l'eau usée)", { taille: 8, couleur: "#555" }),
           tx(xa + 90, y + 148, "siphon → évacuation Ø32 vers l'égout (régénération + trop-plein)", { taille: 8, couleur: "#555" }));
    s.push(tx(xa + 134, y + 62, "⚡ prise 230 V à côté", { taille: 8.5, couleur: "#9a4d1c" }));
  } else { s.push(tuyau([[xp, y], [xp + 60, y]], "ef")); x = xp + 60; }
  s.push(tuyau([[x, y], [x + 30, y]], "ef"), boiteP(x + 30, y - 24, 110, 48, "Nourrice", t.adoucisseur ? "eau adoucie" : "eau filtrée", "#eef5fd"));
  s.push(tx(x + 85, y + 40, "→ chauffe-eau et tous les points d'eau", { ancre: "middle", taille: 8.5, couleur: "#555" }));
  s.push(tx(W / 2, H - 12, "L'eau de pluie garde son propre réseau, sans traitement : elle est déjà douce (WC, lave-linge, dehors).",
            { ancre: "middle", taille: 9, couleur: COUL.pluie }));
  s.push("</svg>");
  return s.join("");
}

function htmlTraitement(t, echapper) {
  if (!t || (!t.filtre && !t.adoucisseur)) return "";
  const li = [];
  if (t.filtre) li.push("Filtre à sédiments en tête, juste après le robinet général : il protège le réducteur, l'adoucisseur et les robinets du sable et de la rouille. Cartouche à changer 1 à 2 fois par an (plus tôt si la pression baisse).");
  if (t.adoucisseur) {
    li.push(`Adoucisseur : repère pour ${t.personnes} personne(s), environ ${t.m3} m³ d'eau traitée par an (sans les WC ni le lave-linge s'ils sont sur l'eau de pluie) : résine ${t.resine} L, ≈ ${t.selKg} kg de sel par an.`);
    li.push(`Réglage : dureté mesurée au robinet (bandelette ou analyse de la mairie, ici ${t.durete} °f) et dureté laissée à ${t.residuelle} °f avec la vis de mélange. Ne pas descendre sous 8 °f : une eau trop douce attaque les tuyaux.`);
    li.push("Eau non adoucie piquée avant l'adoucisseur, par son propre tuyau, jusqu'au robinet de l'évier : pour boire et cuisiner (l'eau adoucie est plus salée).");
    li.push("By-pass : trois vannes (ou celui de l'appareil) pour isoler l'adoucisseur sans couper l'eau de la maison.");
    li.push("Évacuation avec garde d'air (le tuyau ne plonge pas dans l'eau usée) et prise de courant à côté. Désinfecter la résine une fois par an (pastille ou produit du fabricant).");
  }
  return `<section class="montage"><h1>Plomberie – traitement de l'eau</h1>
    <p class="info">Bleu : eau froide · gris : évacuation. Tout se pose au local technique, entre le compteur et la nourrice.</p>
    <div class="schema">${svgTraitement(t)}</div><ul>${li.map((x) => `<li>${echapper(x)}</li>`).join("")}</ul></section>`;
}

export function htmlPlomberieSchemas(r, echapper) {
  if (!r.points.length && !r.evacuations.length) return "";
  const noms = [...new Set([...r.points.map((p) => p.appareil), ...r.evacuations.map((e) => e.appareil)])].filter((n) => FICHES_P[n]);
  const fiches = noms.map((n) => `<div class="special"><h2>${echapper(n)}</h2><div class="schema">${svgFicheP(n, FICHES_P[n])}</div>
    <ul>${FICHES_P[n].notes.map((t) => `<li>${echapper(t)}</li>`).join("")}</ul></div>`).join("");
  const ce = r.points.some((p) => p.appareil === "Chauffe-eau") || r.nourrice ? `<div class="special"><h2>Chauffe-eau</h2><div class="schema">${svgChauffeEau()}</div>
    <ul><li>Groupe de sécurité neuf sur l'eau froide, sans aucune vanne entre lui et le chauffe-eau ; le faire manœuvrer une fois par mois.</li>
    <li>Raccords diélectriques entre le cuivre ou le multicouche et la cuve, contre la corrosion.</li>
    <li>Côté électricité : voir « Circuits spécialisés » dans le dossier électrique.</li></ul></div>` : "";
  return `<section class="montage"><h1>Plomberie – la nourrice</h1>
      <p class="info">Chaque départ, dans l'ordre de la nourrice, avec la longueur de tuyau jusqu'au point d'eau.</p>
      <div class="schema">${svgNourrice(r)}</div></section>${htmlTraitement(r.traitement, echapper)}
    <section class="montage"><h1>Plomberie – branchement de chaque appareil</h1>
      <p class="info">Bleu : eau froide · rouge : eau chaude · gris : évacuation. Fermer le robinet général avant d'intervenir.</p>${ce}${fiches}</section>`;
}
