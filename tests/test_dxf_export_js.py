"""Export du plan en DXF (page/dxf_export.js) : fichier lisible, accents en Windows-1252, et réimport identique."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

ICI = Path(__file__).resolve().parent
PAGE = ICI.parent / "ostal_plan" / "page"

SCRIPT = """
import * as X from "%s";
import * as D from "%s";
import * as P from "%s";
import fs from "fs";
const plan = JSON.parse(fs.readFileSync(%s, "utf8"));
const octets = X.octetsDxf(X.planEnDxf(plan, { prise20: "Prise (circuit 20 A)" }));
const texte = Buffer.from(octets).toString("latin1");
const lu = D.lireDxf(texte);
const murs = D.detecterMurs(lu, new Set(["MURS"]));
const tx = lu.textes.map((t) => ({ x: t.x * lu.facteur, y: t.y * lu.facteur, texte: t.texte }));
const r = P.piecesDepuisMurs(murs, tx);
console.log(JSON.stringify({
  unite: [lu.unite, lu.devinee], calques: Object.keys(lu.calques).filter((c) => lu.calques[c].n).sort(),
  accent: [...octets].includes(0xe9), utf8: texte.includes("Ã"),
  pieces: r.pieces.map((p) => [p.nom, Math.round(Math.abs(P.aireSignee(p.points)))]).sort(),
  ouvertures: r.ouvertures.map((o) => o.genre).sort(), fin: texte.trimEnd().endsWith("EOF"),
  co2: Buffer.from(X.octetsDxf("CO₂ — 2 kg")).toString("latin1"),
  symboles: lu.textes.filter((t) => t.calque === "SYMBOLES").map((t) => t.texte),
  ouvTraits: lu.traits.filter((t) => t.calque === "OUVERTURES").length,
  doublons: (() => { const k = lu.traits.filter((t) => t.calque === "MURS").map((t) => JSON.stringify(t.pts.map((p) => p.map(Math.round)).sort()));
                     return k.length - new Set(k).size; })(),
}));
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class ExportDxf(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = SCRIPT % ((PAGE / "dxf_export.js").as_uri(), (PAGE / "dxf.js").as_uri(), (PAGE / "pieces_auto.js").as_uri(),
                        json.dumps(str(ICI / "dxf_exemples" / "plan_pieces.json")))
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, encoding="utf-8", timeout=60)
        if out.returncode:
            raise AssertionError(out.stderr)
        cls.r = json.loads(out.stdout)

    def test_fichier(self):
        self.assertEqual(self.r["unite"], ["mm", False])
        self.assertEqual(self.r["calques"], ["MURS", "OUVERTURES", "PIECES", "SYMBOLES", "TEXTES"])
        self.assertTrue(self.r["fin"])

    def test_accents_windows_1252(self):
        self.assertTrue(self.r["accent"])
        self.assertFalse(self.r["utf8"])

    def test_caracteres_hors_windows_1252(self):
        self.assertEqual(self.r["co2"], "CO2 \x97 2 kg")

    def test_symboles_nommes(self):
        self.assertEqual(self.r["symboles"], ["Prise (circuit 20 A)"])

    def test_sans_doublon_et_vitrages(self):
        self.assertEqual(self.r["doublons"], 0)
        # 4 portes battantes (vantail + arc), la baie et la fenêtre (2 appuis + 2 traits de vitrage chacune)
        self.assertEqual(self.r["ouvTraits"], 4 * 2 + 2 * 4)

    def test_reimport_identique(self):
        self.assertEqual(self.r["pieces"], [["Ch. 1", 15], ["Chambre 2", 15], ["Cuisine", 24], ["Séjour", 54]])
        # la fenêtre de 1,20 m relue sur le seul calque MURS n'est qu'un trou : elle revient comme une porte
        self.assertEqual(self.r["ouvertures"], ["baie", "porte", "porte", "porte", "porte", "porte"])


if __name__ == "__main__":
    unittest.main()
