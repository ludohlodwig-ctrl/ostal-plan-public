"""Pièces et ouvertures trouvées à partir des murs d'un DXF (page/pieces_auto.js), vérifié avec Node."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

ICI = Path(__file__).resolve().parent
PAGE = ICI.parent / "ostal_plan" / "page"

SCRIPT = """
import * as D from "%s";
import * as P from "%s";
import fs from "fs";
const lu = D.lireDxf(fs.readFileSync(%s, "latin1"));
const murs = D.detecterMurs(lu, new Set(["A-MURS"]));
const tx = lu.textes.map((t) => ({ x: t.x * lu.facteur, y: t.y * lu.facteur, texte: t.texte }));
const r = P.piecesDepuisMurs(murs, tx);
const carre = [[0, 0], [4, 0], [4, 3], [0, 3]];
console.log(JSON.stringify({
  pieces: r.pieces.map((p) => [p.nom, p.type, Math.round(Math.abs(P.aireSignee(p.points)) * 100) / 100]),
  ouvertures: r.ouvertures.map((o) => [o.genre, o.mode || "", Math.round(Math.hypot(o.x2 - o.x1, o.y2 - o.y1) * 100) / 100]),
  noms: ["SEJOUR 42 m2", "CH.2 12,5m²", "12,40 m2", "S.D.B.", "Dgt"].map(P.nomDeTexte),
  types: ["SÉJOUR", "Ch. 1", "SDB", "Dégagement", "Toilettes", "Buanderie", "Atelier", "Truc"].map(P.typeDeNom),
  sol: P.surfaceEntreMurs(carre, () => 0.2),
}));
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class PiecesAuto(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = SCRIPT % ((PAGE / "dxf.js").as_uri(), (PAGE / "pieces_auto.js").as_uri(),
                        json.dumps(str(ICI / "dxf_exemples" / "maison_pieces.dxf")))
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, timeout=60)
        if out.returncode:
            raise AssertionError(out.stderr)
        cls.r = json.loads(out.stdout)

    def test_pieces_nommees(self):
        self.assertEqual(sorted(map(tuple, self.r["pieces"])),
                         [("Ch. 1", "Chambre", 15.0), ("Chambre 2", "Chambre", 15.0), ("Cuisine", "Cuisine", 24.0),
                          ("Séjour", "Séjour", 54.0)])

    def test_ouvertures(self):
        o = sorted(map(tuple, self.r["ouvertures"]), key=lambda x: (x[0], x[2]))
        # baie de 2,40 m en façade ; portes de 0,80 et 0,90 m (dont l'entrée)
        self.assertEqual(o, [("baie", "", 2.4), ("porte", "", 0.8), ("porte", "", 0.8), ("porte", "", 0.9), ("porte", "", 0.9)])

    def test_noms_et_types(self):
        self.assertEqual(self.r["noms"], ["Séjour", "Ch.2", None, "S.d.b.", "Dgt"])
        self.assertEqual(self.r["types"], ["Séjour", "Chambre", "Salle de bain", "Entrée / couloir", "WC",
                                           "Cellier / buanderie", "Garage / atelier", "Autre"])

    def test_surface_entre_murs(self):
        self.assertAlmostEqual(self.r["sol"], 3.8 * 2.8, places=6)   # 10 cm repris de chaque côté


if __name__ == "__main__":
    unittest.main()
