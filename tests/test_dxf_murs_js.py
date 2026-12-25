"""Traits du DXF → murs (page/dxf.js, detecterMurs), vérifié avec Node."""

import json
import math
import shutil
import subprocess
import unittest
from pathlib import Path

ICI = Path(__file__).resolve().parent
MODULE = (ICI.parent / "ostal_plan" / "page" / "dxf.js").as_uri()

SCRIPT = """
import * as D from "%s";
import fs from "fs";
const r = {};
for (const f of ["maison_murs.dxf", "maison_murs_tournee.dxf", "maison_mm.dxf"]) {
  const lu = D.lireDxf(fs.readFileSync(%s + "/" + f, "latin1"));
  r[f] = { murs: D.detecterMurs(lu, new Set(["MURS", "PORTES"])), tous: D.detecterMurs(lu).length };
}
// murs dessinés à la main : [x0, y0, x1, y1] = les deux faces d'un mur, en mètres
const dessin = (rects) => ({ facteur: 1, calques: { M: { visible: true } }, traits: rects.flatMap(([x0, y0, x1, y1]) =>
  (x1 - x0 > y1 - y0 ? [[[x0, y0], [x1, y0]], [[x0, y1], [x1, y1]]] : [[[x0, y0], [x0, y1]], [[x1, y0], [x1, y1]]])
    .map((pts) => ({ calque: "M", pts }))) });
r.cloison = D.detecterMurs(dessin([[0, 0, 0.95, 0.12], [0.41, 0.12, 0.53, 3]]));        // bout de 95 cm + cloison de 3 m
r.meubles = D.detecterMurs(dessin([[0, 0, 0.95, 0.12], [0.41, 0.12, 0.53, 0.7]]));        // petit meuble en T, loin des murs
console.log(JSON.stringify(r));
"""

L = lambda w: round(math.dist(w["a"], w["b"]), 1)


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class DxfMurs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = SCRIPT % (MODULE, json.dumps(str(ICI / "dxf_exemples")))
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, encoding="utf-8", timeout=60)
        if out.returncode:
            raise AssertionError(out.stderr)
        cls.r = json.loads(out.stdout)

    def test_maison(self):
        murs = self.r["maison_murs.dxf"]["murs"]
        resume = sorted((L(w), w["ep"]) for w in murs)
        # façade sud coupée par la porte (3,9 + 5,0), est/ouest, cloison de 10 cm, nord doublée (20 + 10 = 30 cm)
        self.assertEqual(resume, [(3.9, 0.2), (5.0, 0.2), (7.8, 0.1), (7.8, 0.2), (7.8, 0.2), (9.8, 0.3)])
        # angles raccordés sur les axes, cloison prolongée jusqu'aux axes des façades (en T)
        pts = {tuple(p) for w in murs for p in (w["a"], w["b"])}
        self.assertTrue({(0.1, 0.1), (9.9, 0.1), (0.1, 7.85), (9.9, 7.85), (5.05, 0.1), (5.05, 7.85)} <= pts)
        # la porte reste ouverte entre 4,0 et 4,9 m
        self.assertTrue({(4.0, 0.1), (4.9, 0.1)} <= pts)

    def test_meuble_isole_ecarte(self):
        self.assertEqual(self.r["maison_murs.dxf"]["tous"], 6)

    def test_plan_tourne(self):
        murs = self.r["maison_murs_tournee.dxf"]["murs"]
        obtenu = sorted((math.dist(w["a"], w["b"]), w["ep"]) for w in murs)
        attendu = [(3.9, 0.2), (5.0, 0.2), (7.75, 0.1), (7.75, 0.2), (7.75, 0.2), (9.8, 0.3)]
        self.assertEqual(len(obtenu), len(attendu))
        for (l, e), (la, ea) in zip(obtenu, attendu):
            self.assertAlmostEqual(l, la, delta=0.03)
            self.assertAlmostEqual(e, ea, delta=0.011)

    def test_mur_court_touche_par_une_cloison(self):
        # le morceau de mur entre deux portes n'a aucun bout raccordé, mais une cloison s'appuie dessus : on le garde
        self.assertEqual(sorted(L(w) for w in self.r["cloison"]), [0.9, 2.9])

    def test_petit_meuble_en_t(self):
        # deux morceaux courts qui ne tiennent à rien d'autre : le socle reste écarté
        self.assertNotIn(0.9, [L(w) for w in self.r["meubles"]])

    def test_exemple_simple(self):
        self.assertEqual(len(self.r["maison_mm.dxf"]["murs"]), 5)


if __name__ == "__main__":
    unittest.main()
