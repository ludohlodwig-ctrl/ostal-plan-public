"""Import DXF (page/dxf.js) : unités, calques, blocs, arcs, emprise, SVG à l'échelle, vérifiés avec Node."""

import json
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
for (const f of ["maison_mm.dxf", "maison_r12_sansunite.dxf"]) {
  const lu = D.lireDxf(fs.readFileSync(%s + "/" + f, "latin1"));
  const s = D.svgDxf(lu);
  const sansCotes = D.svgDxf(lu, new Set(["MURS", "PORTES"]));
  r[f] = { unite: lu.unite, devinee: lu.devinee, calques: Object.fromEntries(Object.entries(lu.calques).filter(([, v]) => v.n).map(([k, v]) => [k, v.n])),
           L: +s.largeurM.toFixed(2), H: +s.hauteurM.toFixed(2), echelle: s.echelle, svg: s.svg.startsWith("<svg"), H2: +sansCotes.hauteurM.toFixed(2),
           texte: s.svg.includes("SEJOUR"), donnees: D.donneesSvg(s.svg).startsWith("data:image/svg+xml;base64,") };
}
// arc par renflement : demi-cercle de (0,0) à (1000,0), sens direct → passe par (500,-500)
const arc = D.lireDxf("0\\nSECTION\\n2\\nENTITIES\\n0\\nLWPOLYLINE\\n8\\nA\\n70\\n0\\n10\\n0\\n20\\n0\\n42\\n1\\n10\\n1000\\n20\\n0\\n0\\nENDSEC\\n0\\nEOF\\n");
const pts = arc.traits[0].pts;
r.milieu = pts[Math.floor(pts.length / 2)].map(Math.round);
r.dwg = D.formatDessin(new TextEncoder().encode("AC1032......"));
r.binaire = D.formatDessin(new TextEncoder().encode("AutoCAD Binary DXF\\r\\n"));
try { D.lireDxf("bonjour"); r.erreur = ""; } catch (e) { r.erreur = e.message; }
console.log(JSON.stringify(r));
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class Dxf(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = SCRIPT % (MODULE, json.dumps(str(ICI / "dxf_exemples")))
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, encoding="utf-8", timeout=60)
        if out.returncode:
            raise AssertionError(out.stderr)
        cls.r = json.loads(out.stdout)

    def test_unites_et_echelle(self):
        a = self.r["maison_mm.dxf"]
        self.assertEqual((a["unite"], a["devinee"]), ("mm", False))
        self.assertAlmostEqual(a["L"], 12.0, delta=0.05)    # 12 m de maison, sans le trait perdu à 900 m
        self.assertLess(a["H2"], a["H"])                    # sans le calque des cotes, l'emprise rétrécit
        self.assertEqual(a["echelle"], 0.01)                # 100 px par mètre

    def test_unite_devinee(self):
        b = self.r["maison_r12_sansunite.dxf"]
        self.assertEqual((b["unite"], b["devinee"]), ("mm", True))
        self.assertEqual((b["L"], b["H"]), (12.0, 9.0))

    def test_calques_blocs_textes(self):
        a = self.r["maison_mm.dxf"]
        self.assertEqual(a["calques"]["PORTES"], 6)          # 2 portes (bloc ligne + arc), comptées dans le calque de l'insertion
        self.assertIn("COTES", a["calques"])
        self.assertNotIn("HACHURES", a["calques"])           # hachures ignorées
        self.assertTrue(a["texte"] and a["svg"] and a["donnees"])

    def test_renflement_et_formats(self):
        self.assertEqual(self.r["milieu"], [500, -500])
        self.assertEqual((self.r["dwg"], self.r["binaire"]), ("dwg", "dxf-binaire"))
        self.assertIn("DXF", self.r["erreur"])


if __name__ == "__main__":
    unittest.main()
