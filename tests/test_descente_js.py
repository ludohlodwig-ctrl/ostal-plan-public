"""Descente de garage (page/descente.js), vérifiée avec Node quand il est installé."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

MODULE = (Path(__file__).resolve().parents[1] / "ostal_plan" / "page" / "descente.js").as_uri()

SCRIPT = """
import { profil, emprise, point, altitude, portesPossibles, verifier } from "%s";
const plan = { niveaux: [{ id: "ss", altitude: -2.7 }, { id: "n0", altitude: 0 }],
  pieces: [{ niveau: "ss", nom: "Garage", points: [[0, 0], [6, 0], [6, 7], [0, 7]] },
           { niveau: "ss", nom: "Cave", points: [[6, 0], [10, 0], [10, 7], [6, 7]] }],
  ouvertures: [
    { id: "g1", genre: "porte", niveau: "ss", x1: 0, y1: 1.5, x2: 0, y2: 3 },      // deux vantaux sur le mur extérieur
    { id: "g2", genre: "porte", niveau: "ss", x1: 0, y1: 4.5, x2: 0, y2: 3 },
    { id: "i", genre: "porte", niveau: "ss", x1: 6, y1: 2, x2: 6, y2: 2.9 },      // porte intérieure
    { id: "r", genre: "porte", niveau: "n0", x1: 0, y1: 1, x2: 0, y2: 2 } ] };  // rez-de-chaussée : pas de descente
const pp = portesPossibles(plan);
const d = { ...pp[0], largeur: 3.5, pente: 15, palier: 5 };
const doux = profil({ ...d, pente: 10 });
const v = { ...d, largeur: 4.5, virage: "gauche", rayon: 7.5 }, pv = profil(v);
const fin = point(v, pv.longueur), arc = point(v, 5 + 7.5 * Math.PI / 4);
const virage = { noms: pv.troncons.map((t) => t.nom), longueur: pv.longueur, fin: [fin.x, fin.y, fin.hx, fin.hy],
  arc: Math.hypot(arc.x - (-5), arc.y - (3 + 7.5)), z: altitude(pv, pv.longueur),
  xmin: Math.min(...emprise(v).map((q) => q[0])),
  serre: verifier({ ...v, rayon: 5, largeur: 3.5 }, null).filter((a) => a.niveau === "attention").length,
  droite: point({ ...v, virage: "droite" }, pv.longueur).y };
console.log(JSON.stringify({ virage, pp, p: profil(d), doux: [doux.longueur, doux.troncons.length], e: emprise(d),
  hors: verifier(d, { x: -10, y: -5, largeur: 40, profondeur: 20 }).filter((a) => a.niveau === "attention").length,
  raide: verifier({ ...d, pente: 20 }, null).filter((a) => a.niveau === "attention").length }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class Descente(unittest.TestCase):
    def test_profil_portes_et_emprise(self):
        sortie = subprocess.run(["node", "--input-type=module", "-e", SCRIPT % MODULE], capture_output=True, text=True, encoding="utf-8",
                                check=True, timeout=30).stdout
        r = json.loads(sortie)
        self.assertEqual(len(r["pp"]), 1)                                   # les deux vantaux = une porte, dehors
        p = r["pp"][0]
        self.assertEqual((p["x"], p["y"], p["dx"], p["dy"], p["largeur"], p["piece"]), (0, 3, -1, 0, 3, "Garage"))
        self.assertEqual(sorted(p["ids"]), ["g1", "g2"])
        # 15 % : 5 m de plat, 2 m à 7,5 %, 16 m à 15 %, 2 m à 7,5 % → 25 m pour 2,70 m
        self.assertAlmostEqual(r["p"]["longueur"], 25, places=6)
        self.assertAlmostEqual(r["p"]["rampe"], 20, places=6)
        self.assertEqual([t["nom"] for t in r["p"]["troncons"]], ["palier", "transition", "rampe", "transition"])
        self.assertAlmostEqual(r["p"]["troncons"][-1]["z1"], 0, places=6)
        self.assertAlmostEqual(r["doux"][0], 32, places=6)                  # 10 % : pas de transition, 27 m + 5 m
        self.assertEqual(r["doux"][1], 2)
        xs = [c[0] for c in r["e"]]
        self.assertAlmostEqual(min(xs), -25, places=6)                     # elle part vers l'extérieur (à gauche)
        self.assertEqual(r["hors"], 1)                                      # terrain trop court de ce côté
        self.assertEqual(r["raide"], 1)

    def test_virage(self):
        sortie = subprocess.run(["node", "--input-type=module", "-e", SCRIPT % MODULE], capture_output=True, text=True, encoding="utf-8",
                                check=True, timeout=30).stdout
        v = json.loads(sortie)["virage"]
        # plat, virage à 12 % (11,78 m pour 1,41 m), puis 15 % et la transition du haut
        self.assertEqual(v["noms"], ["palier", "virage", "rampe", "transition"])
        self.assertAlmostEqual(v["arc"], 7.5, places=6)                     # le milieu du virage est sur le cercle
        self.assertAlmostEqual(v["z"], 0, places=6)
        x, y, hx, hy = v["fin"]
        self.assertAlmostEqual(hx, 0, places=6)                              # après le virage : le long du mur
        self.assertAlmostEqual(hy, 1, places=6)                              # à gauche en sortant vers x < 0 = y croissant
        self.assertAlmostEqual(x, -12.5, places=6)
        self.assertLess(v["droite"], 3)                                      # à droite : de l'autre côté
        self.assertAlmostEqual(v["xmin"], -(5 + 7.5 + 2.25 + 0.2), places=6)  # 14,95 m du mur au lieu de 25
        self.assertEqual(v["serre"], 2)                                      # rayon intérieur 3,25 m et 3,5 m de large
        self.assertGreater(v["longueur"], 25)                                # plus long à rouler que tout droit
