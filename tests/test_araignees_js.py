"""Fiches de câblage des araignées (page/araignees.js), vérifiées avec Node quand il est installé."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

MODULE = (Path(__file__).resolve().parents[1] / "ostal_plan" / "page" / "araignees.js").as_uri()

SCRIPT = """
import { fichesAraignees, bornes, svgMontage } from "%s";
const plan = { symboles: [
  { id: "a", genre: "araignee", circuit: "Éclairage nuit" },
  { id: "l1", genre: "lumiere", circuit: "éclairage NUIT" }, { id: "l2", genre: "lumiere", circuit: "Éclairage nuit" },
  { id: "l3", genre: "lumiere", circuit: "Éclairage nuit" }, { id: "l4", genre: "applique", circuit: "Éclairage nuit" },
  { id: "x", genre: "lumiere", circuit: "Autre" },
  { id: "i1", genre: "interrupteur", commande: ["l1", "l2"] },
  { id: "i2", genre: "interrupteur", commande: ["l3"] }, { id: "i3", genre: "interrupteur", commande: ["l3"] } ] };
const f = fichesAraignees(plan, (s) => "Pièce")[0];
const svgs = f.commandes.filter((c) => c.type !== "sans").map((c) => svgMontage(f, c, (s) => "Pièce"));
console.log(JSON.stringify({ svgs: svgs.map((t) => [t.startsWith("<svg"), (t.match(/#f5a623/g) || []).length, t.includes("navette"), t.includes("Commande")]),
  n: f.lumieres.length, types: f.commandes.map((c) => c.type).sort(), bornes: f.bornes,
  tailles: [2, 3, 4, 6, 8, 9].map((n) => bornes(n)) }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class FichesAraignees(unittest.TestCase):
    def test_commandes_et_bornes(self):
        sortie = subprocess.run(["node", "--input-type=module", "-e", SCRIPT % MODULE], capture_output=True, text=True, encoding="utf-8",
                                check=True, timeout=30).stdout
        r = json.loads(sortie)
        self.assertEqual(r["n"], 4)                                         # la lumière d'un autre circuit n'y est pas
        self.assertEqual(r["types"], ["sans", "simple", "va-et-vient"])     # l1+l2 : simple ; l3 : va-et-vient ; l4 : rien
        self.assertEqual(r["bornes"]["neutre"], 5)
        self.assertEqual(r["bornes"]["phase"], 3)                           # arrivée + 2 commandes
        self.assertEqual(r["bornes"]["retours"], [{"pieces": ["Pièce"], "entrees": 3}])
        self.assertEqual(r["tailles"], [[2], [3], [5], [5, 5], [5, 5], [5, 5, 5]])
        # schémas de montage : simple (l1+l2) puis va-et-vient (l3) ; une case orange par fil dans l'araignée
        # simple : N 3 + T 3 + phase 2 + retour 3 = 11 ; va-et-vient : N 2 + T 2 + phase 2 + retour 2 = 8
        self.assertEqual(r["svgs"], [[True, 11, False, False], [True, 8, True, False]])


PLOMBERIE = """
import { calculerPlomberie } from "%s";
const plan = { pieces: [{ id: "c", nom: "Cuisine", niveau: "n0", points: [[0, 0], [4, 0], [4, 4], [0, 4]] },
                        { id: "w", nom: "WC", niveau: "n0", points: [[4, 0], [6, 0], [6, 2], [4, 2]] }],
  meubles: [{ genre: "wc", x: 5, y: 1, niveau: "n0" }],
  symboles: [{ id: "n", genre: "nourrice", x: 1, y: 1, niveau: "ss" }, { id: "so", genre: "sortie_eu", x: 0, y: 3, niveau: "ss" },
             { id: "e1", genre: "eau", x: 1, y: 3.9, niveau: "n0" }, { id: "v1", genre: "evacuation", x: 1.4, y: 3.9, niveau: "n0" },
             { id: "e2", genre: "eau", x: 5.2, y: 1, niveau: "n0" }, { id: "v2", genre: "evacuation", x: 5, y: 1.3, niveau: "n0" }] };
const niveaux = { ss: { altitude: -2.7, hauteur: 2.5 }, n0: { altitude: 0, hauteur: 2.5 } };
const pieceDe = (s) => s.x < 4 ? "Cuisine" : "WC";
const r = calculerPlomberie(plan, (id) => niveaux[id], pieceDe);
console.log(JSON.stringify({ points: r.points.map((p) => [p.appareil, p.chaude]), evac: r.evacuations.map((e) => [e.appareil, e.diametre]),
  materiel: r.materiel.map((m) => m.des), avert: r.avertissements.length }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class DossierPlomberie(unittest.TestCase):
    def test_points_evacuations_et_materiel(self):
        module = (Path(__file__).resolve().parents[1] / "ostal_plan" / "page" / "plomberie.js").as_uri()
        sortie = subprocess.run(["node", "--input-type=module", "-e", PLOMBERIE % module], capture_output=True, text=True, encoding="utf-8",
                                check=True, timeout=30).stdout
        r = json.loads(sortie)
        self.assertEqual(r["points"], [["Évier", True], ["WC", False]])          # évier repéré par la pièce, WC sans eau chaude
        self.assertEqual(r["evac"], [["Évier", 40], ["WC", 100]])
        self.assertIn("Nourrice d'eau froide 3 départs (1 de réserve)", r["materiel"])
        self.assertIn("Nourrice d'eau chaude 2 départs (1 de réserve)", r["materiel"])
        self.assertIn("Tube PVC évacuation Ø100", r["materiel"])
        self.assertEqual(r["avert"], 0)


if __name__ == "__main__":
    unittest.main()
