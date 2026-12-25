"""Eau de pluie (page/plomberie.js : calculerPluie), vérifiée avec Node quand il est installé."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

PAGE = Path(__file__).resolve().parents[1] / "ostal_plan" / "page"

SCRIPT = """
import { calculerPluie, calculerPlomberie, htmlPlomberieSchemas } from "%s";
import { dans } from "%s";
const plan = { niveaux: [{ id: "ss", altitude: -2.7, hauteur: 2.5 }, { id: "n0", altitude: 0, hauteur: 2.5 }],
  pieces: [{ niveau: "n0", nom: "WC", points: [[0, 0], [2, 0], [2, 2], [0, 2]] },
           { niveau: "n0", nom: "Salle de bain", points: [[2, 0], [10, 0], [10, 10], [2, 10]] },
           { niveau: "n0", nom: "Séjour", points: [[0, 2], [2, 2], [2, 10], [0, 10]] },
           { niveau: "ss", nom: "Local technique", points: [[0, 0], [10, 0], [10, 10], [0, 10]] }],
  meubles: [{ genre: "wc", x: 1, y: 1, niveau: "n0" }, { genre: "douche", x: 5, y: 5, niveau: "n0" }],
  symboles: [{ id: "c", genre: "cuve_pluie", x: 5, y: 15, niveau: "n0", personnes: 2, pluie_mm: 600 },
             { id: "k", genre: "centrale_pluie", x: 5, y: 5, niveau: "ss" },
             { id: "p1", genre: "point_pluie", x: 1.2, y: 1, niveau: "n0" },
             { id: "p2", genre: "point_pluie", x: 5.2, y: 5, niveau: "n0" },
             { id: "p3", genre: "point_pluie", x: 12, y: 5, niveau: "n0" }] };
const niveauDe = (id) => plan.niveaux.find((n) => n.id === id);
const pieceDe = (s) => (plan.pieces.find((p) => p.niveau === s.niveau && dans([s.x, s.y], p.points)) || {}).nom || "";
const r = calculerPluie(plan, niveauDe, pieceDe);
plan.symboles.push({ id: "n", genre: "nourrice", x: 1, y: 1, niveau: "ss" }, { id: "e1", genre: "eau", x: 1.1, y: 1, niveau: "n0" },
                   { id: "e2", genre: "eau", x: 5, y: 5.2, niveau: "n0" }, { id: "v", genre: "evacuation", x: 5, y: 5.3, niveau: "n0" });
const pl = calculerPlomberie(plan, niveauDe, pieceDe), sch = htmlPlomberieSchemas(pl, (t) => t);
console.log(JSON.stringify({ schemas: [sch.includes("Nourrice eau froide"), sch.includes("Groupe de sécurité"), sch.includes("<h2>WC</h2>"), sch.includes("<h2>Douche</h2>")], usages: r.lignes.map((l) => l.usage), toiture: r.toiture, recuperable: r.recuperable,
  besoin: r.besoin, cuve: r.cuveM3, alertes: r.avertissements.length, vide: calculerPluie({ symboles: [] }, niveauDe, pieceDe) }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class EauDePluie(unittest.TestCase):
    def test_usages_besoins_et_cuve(self):
        script = SCRIPT % ((PAGE / "plomberie.js").as_uri(), (PAGE / "geometrie.js").as_uri())
        r = json.loads(subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, encoding="utf-8",
                                      check=True, timeout=30).stdout)
        self.assertEqual(r["usages"], ["wc", "interdit", "dehors"])          # la douche : jamais d'eau de pluie
        self.assertAlmostEqual(r["toiture"], 100)
        self.assertAlmostEqual(r["recuperable"], 100 * 0.6 * 0.81)          # 48,6 m³ par an
        self.assertAlmostEqual(r["besoin"], 2 * 25 * 365 / 1000 + 20)       # WC pour 2 + dehors
        self.assertEqual(r["cuve"], 3)                                       # 38,25 m³ × 21 j / 365 = 2,2 → 3 m³
        self.assertEqual(r["alertes"], 1)
        self.assertIsNone(r["vide"])
        self.assertEqual(r["schemas"], [True, True, True, True])


TRAITEMENT = """
import { calculerPlomberie, htmlPlomberieSchemas, htmlPlomberie } from "%s";
const plan = { niveaux: [{ id: "ss", altitude: -2.7, hauteur: 2.5 }, { id: "n0", altitude: 0, hauteur: 2.5 }],
  pieces: [], meubles: [],
  symboles: [{ id: "n", genre: "nourrice", x: 1, y: 1, niveau: "ss" }, { id: "e1", genre: "eau", x: 5, y: 5, niveau: "n0" },
             { id: "c", genre: "cuve_pluie", x: 5, y: 15, niveau: "n0", personnes: 4 },
             { id: "f", genre: "filtre_eau", x: 1, y: 2, niveau: "ss" },
             { id: "a", genre: "adoucisseur", x: 2, y: 2, niveau: "ss", durete: 30, residuelle: 12 }] };
const niveauDe = (id) => plan.niveaux.find((n) => n.id === id);
const pieceDe = (s) => s.niveau === "n0" ? "Cuisine" : "Local technique";
const sans = calculerPlomberie(plan, niveauDe, pieceDe);
plan.symboles.push({ id: "b", genre: "eau_brute", x: 5.2, y: 5, niveau: "n0" }, { id: "p", genre: "prise", x: 2.5, y: 2, niveau: "ss" },
                   { id: "v", genre: "evacuation", x: 2, y: 3, niveau: "ss" });
const avec = calculerPlomberie(plan, niveauDe, pieceDe);
const sch = htmlPlomberieSchemas(avec, (t) => t), tab = htmlPlomberie(avec, (t) => t);
console.log(JSON.stringify({
  alertesSans: sans.avertissements.filter((a) => a.startsWith("Adoucisseur")).length,
  alertesAvec: avec.avertissements.filter((a) => a.startsWith("Adoucisseur")).length,
  t: avec.traitement, schema: [sch.includes("traitement de l'eau"), sch.includes("by-pass"), sch.includes("garde d'air"), sch.includes("Filtre + réducteur")],
  tableau: tab.includes("Eau non adoucie (à boire)"),
  materiel: avec.materiel.filter((m) => /Adoucisseur|Sel|Filtre|non adoucie|régénération|by-pass/.test(m.des)).length,
  vide: calculerPlomberie({ niveaux: plan.niveaux, symboles: [{ id: "n", genre: "nourrice", x: 0, y: 0, niveau: "ss" }] }, niveauDe, pieceDe).traitement }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class TraitementEau(unittest.TestCase):
    def test_filtre_adoucisseur_et_eau_a_boire(self):
        script = TRAITEMENT % (PAGE / "plomberie.js").as_uri()
        r = json.loads(subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, encoding="utf-8",
                                      check=True, timeout=30).stdout)
        self.assertEqual(r["alertesSans"], 3)                    # prise, évacuation, robinet d'eau à boire
        self.assertEqual(r["alertesAvec"], 0)
        t = r["t"]
        self.assertTrue(t["filtre"] and t["adoucisseur"])
        self.assertEqual(t["resine"], 15)                       # 4 personnes
        # 4 × 120 L × 365 j × 60 % (WC et lave-linge sur l'eau de pluie) = 105 m³ ; 18 °f retirés × 27 g → 52 kg
        self.assertEqual(t["selKg"], 52)
        self.assertEqual([p["piece"] for p in t["nonAdoucis"]], ["Cuisine"])
        self.assertEqual(r["schema"], [True, True, True, True])
        self.assertTrue(r["tableau"])
        self.assertEqual(r["materiel"], 7)                      # filtre, adoucisseur, by-pass, sel, évacuation, tuyau, robinet
        self.assertFalse(r["vide"]["filtre"] or r["vide"]["adoucisseur"])
