"""Plusieurs nourrices et petits chauffe-eau sur place (page/plomberie.js), vérifiés avec Node quand il est installé."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

PAGE = Path(__file__).resolve().parents[1] / "ostal_plan" / "page"
SCRIPT = """
import { calculerPlomberie } from "%s";
const n = "n0";
const plan = { pieces: [
    { nom: "Maison", niveau: n, points: [[-2, -2], [12, -2], [12, 3], [-2, 3]] },
    { nom: "Annexe", niveau: n, points: [[-32, -2], [-27, -2], [-27, 3], [-32, 3]] },
    { nom: "Sport", niveau: n, points: [[-27, -2], [-8, -2], [-8, 3], [-27, 3]] }], meubles: [{ genre: "lave_mains", x: 10, y: 1, niveau: n }, { genre: "evier_atelier", x: -30, y: 1, niveau: n }],
  symboles: [
    { id: "n1", genre: "nourrice", x: 0, y: 0, niveau: n }, { id: "f", genre: "filtre_eau", x: 0.5, y: 0, niveau: n },
    { id: "n2", genre: "nourrice", x: -28, y: 0, niveau: n }, { id: "ce2", genre: "chauffe_eau", x: -28, y: 0.5, niveau: n },
    { id: "e1", genre: "eau", x: 10, y: 1.2, niveau: n }, { id: "ce1", genre: "chauffe_eau", x: 10.5, y: 1.2, niveau: n },
    { id: "e2", genre: "eau", x: -30, y: 1.2, niveau: n },
    { id: "e3", genre: "eau", x: -8.5, y: 1.2, niveau: n }] };
const r = calculerPlomberie(plan, () => ({ altitude: 0, hauteur: 2.5 }), () => "");
console.log(JSON.stringify({ principale: r.nourrice.id, points: r.points.map((p) => [p.id, p.chaude, !!p.chaudeLocale, p.nourrice]),
  liaisons: r.liaisons.map((l) => l.longueur), mat: r.materiel.map((m) => m.des) }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class Nourrices(unittest.TestCase):
    def test_deux_nourrices_et_chauffe_eau_sur_place(self):
        sortie = subprocess.run(["node", "--input-type=module", "-e", SCRIPT % (PAGE / "plomberie.js").as_uri()],
                                capture_output=True, text=True, encoding="utf-8", check=True, timeout=30).stdout
        r = json.loads(sortie)
        self.assertEqual(r["principale"], "n1")                                     # celle du filtre
        pts = {p[0]: p[1:] for p in r["points"]}
        self.assertEqual(pts["e1"], [False, True, None])                            # lave-mains : chauffe-eau sur place
        self.assertEqual(pts["e2"], [True, False, "annexe"])                        # atelier : nourrice de l'annexe
        self.assertEqual(pts["e3"][2], "annexe")                                    # plus près de la maison, mais dans l'annexe
        self.assertEqual(len(r["liaisons"]), 1)
        self.assertGreater(r["liaisons"][0], 28)
        self.assertTrue(any("Tube PE Ø25" in m for m in r["mat"]))
        self.assertTrue(any(m.endswith("– annexe") and "eau chaude" in m for m in r["mat"]))


if __name__ == "__main__":
    unittest.main()
