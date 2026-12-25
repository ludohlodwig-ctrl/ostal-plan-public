"""Traits d'un PDF vectoriel (page/pdf_traits.js) : chemins, transformations, rectangles, textes — avec une page simulée."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

PAGE = Path(__file__).resolve().parent.parent / "ostal_plan" / "page"

SCRIPT = """
import * as T from "%s";
import * as D from "%s";
const OPS = { save: 10, restore: 11, transform: 12, moveTo: 13, lineTo: 14, curveTo: 15, closePath: 18, rectangle: 19,
              constructPath: 91, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75 };
// page A4 « simulée » : deux rectangles concentriques (mur de 2 mm au 1/100 = 20 cm), décalés par une transformation
const page = {
  getOperatorList: async () => ({
    fnArray: [OPS.save, OPS.transform, OPS.constructPath, OPS.constructPath, OPS.restore, OPS.constructPath],
    argsArray: [null, [1, 0, 0, 1, 100, 100],
      [[OPS.rectangle], [0, 0, 283.465, 226.772]],                         // 10 m × 8 m au 1/100 (en points)
      [[OPS.moveTo, OPS.lineTo, OPS.lineTo, OPS.lineTo, OPS.closePath], [5.669, 5.669, 277.795, 5.669, 277.795, 221.102, 5.669, 221.102]],
      null,
      [[OPS.moveTo, OPS.curveTo], [0, 0, 10, 0, 20, 10, 20, 20]]],
  }),
  getTextContent: async () => ({ items: [{ str: "SEJOUR", transform: [1, 0, 0, 1, 200, 200] }, { str: " ", transform: [1, 0, 0, 1, 0, 0] }] }),
};
const vue = { transform: [1, 0, 0, -1, 0, 595] };                       // échelle 1, axe y retourné comme un vrai rendu
const r = await T.traitsPdf(page, OPS, vue);
const mpp = 25.4 / 72 / 1000 * 100;                                       // 1 point au 1/100, en mètres
const murs = D.detecterMurs(T.commeDxf(r, mpp));
console.log(JSON.stringify({ n: r.traits.length, premier: r.traits[0].pts[0], courbe: r.traits[2].pts.length, textes: r.textes,
                             murs: murs.map((m) => [Math.round(Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) * 100) / 100, m.ep]) }));
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class TraitsPdf(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = SCRIPT % ((PAGE / "pdf_traits.js").as_uri(), (PAGE / "dxf.js").as_uri())
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, encoding="utf-8", timeout=60)
        if out.returncode:
            raise AssertionError(out.stderr)
        cls.r = json.loads(out.stdout)

    def test_chemins(self):
        self.assertEqual(self.r["n"], 3)
        self.assertEqual(self.r["premier"], [100, 495])        # transformation puis retournement de la page
        self.assertEqual(self.r["courbe"], 7)                  # courbe découpée en petits segments

    def test_textes(self):
        self.assertEqual(self.r["textes"], [{"x": 200, "y": 395, "texte": "SEJOUR"}])

    def test_murs_a_l_echelle(self):
        self.assertEqual(sorted(self.r["murs"]), [[7.8, 0.2], [7.8, 0.2], [9.8, 0.2], [9.8, 0.2]])


if __name__ == "__main__":
    unittest.main()
