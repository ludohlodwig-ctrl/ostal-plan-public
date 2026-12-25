"""Branchements détaillés (page/branchements.js), vérifiés avec Node quand il est installé."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

MODULE = (Path(__file__).resolve().parents[1] / "ostal_plan" / "page" / "branchements.js").as_uri()

SCRIPT = """
import { circuitsPrises, svgCircuitPrises, svgFiche, htmlBranchements, circuitsSpeciaux, htmlSpeciaux } from "%s";
const plan = { niveaux: [{ id: "n0", altitude: 0 }], symboles: [
  { id: "t", genre: "tableau", x: 0, y: 0, niveau: "n0" },
  { id: "a", genre: "prise", x: 10, y: 0, niveau: "n0", circuit: "Prises chambre" },
  { id: "b", genre: "prise", x: 2, y: 0, niveau: "n0", circuit: "prises  CHAMBRE" },
  { id: "c", genre: "prise", x: 5, y: 0, niveau: "n0", circuit: "Prises chambre" },
  ...Array.from({ length: 9 }, (_, i) => ({ id: "s" + i, genre: "prise", x: 1, y: i, niveau: "n0", circuit: "Séjour" })),
  { id: "k", genre: "prise_plan", x: 3, y: 3, niveau: "n0", circuit: "Cuisine" },
  { id: "ce", genre: "chauffe_eau", x: 1, y: 1, niveau: "n0" }, { id: "fo", genre: "four", x: 2, y: 1, niveau: "n0" },
  { id: "v1", genre: "volet", x: 1, y: 2, niveau: "n0", circuit: "Volets" }, { id: "v2", genre: "volet", x: 1, y: 3, niveau: "n0", circuit: "volets" }] };
const sp = circuitsSpeciaux(plan, (s) => "Pièce");
const hs = htmlSpeciaux(sp, (t) => t);
const c = circuitsPrises(plan, (id) => plan.niveaux[0], (s) => "Pièce");
const ch = c.find((x) => x.nom === "Prises chambre");
console.log(JSON.stringify({ noms: c.map((x) => x.nom), ordre: ch.ordre.map((o) => o.s.id), dist: ch.ordre.map((o) => o.distance),
  alertes: c.map((x) => x.alertes.length), cuisine: [c[0].section, c[0].calibre],
  svg: svgCircuitPrises(ch).split("Prise ").length - 1, fiches: ["prise", "simple", "va-et-vient", "poussoir", "dcl"].map((g) => svgFiche(g).svg.startsWith("<svg")),
  html: htmlBranchements(c, (t) => t).split("<section").length - 1,
  speciaux: sp.map((x) => [x.s.genre, x.nombre]), contacteur: hs.includes("Contacteur heures creuses"), moteur: hs.includes("Moteur du volet") }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class Branchements(unittest.TestCase):
    def test_circuits_de_prises_et_fiches(self):
        r = json.loads(subprocess.run(["node", "--input-type=module", "-e", SCRIPT % MODULE], capture_output=True, text=True, encoding="utf-8",
                                      check=True, timeout=30).stdout)
        self.assertEqual(r["noms"], ["Cuisine", "Prises chambre", "Séjour"])     # même circuit malgré casse et espaces
        self.assertEqual(r["ordre"], ["b", "c", "a"])                            # du tableau, la plus proche à chaque fois
        self.assertEqual(r["dist"][1], 4)                                        # 3 m × 1,15 + 0,3 → 4 m
        self.assertEqual(r["alertes"], [0, 0, 1])                                # 9 prises en 1,5 mm² : trop
        self.assertEqual(r["cuisine"], [2.5, 20])
        self.assertEqual(r["svg"], 3)
        self.assertEqual(r["fiches"], [True] * 5)
        self.assertEqual(r["html"], 4)                                           # 3 circuits + la page des appareils
        self.assertEqual(r["speciaux"], [["chauffe_eau", 1], ["four", 1], ["volet", 2]])   # volets regroupés par circuit
        self.assertTrue(r["contacteur"] and r["moteur"])
