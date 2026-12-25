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
const lu2 = D.lireDxf(fs.readFileSync(%s, "utf8"));
const r2 = P.piecesDepuisMurs(D.detecterMurs(lu2), lu2.textes.map((t) => ({ x: t.x * lu2.facteur, y: t.y * lu2.facteur, texte: t.texte })));
const carre = [[0, 0], [4, 0], [4, 3], [0, 3]];
console.log(JSON.stringify({
  pieces: r.pieces.map((p) => [p.nom, p.type, Math.round(Math.abs(P.aireSignee(p.points)) * 100) / 100]),
  ouvertures: r.ouvertures.map((o) => [o.genre, o.mode || "", Math.round(Math.hypot(o.x2 - o.x1, o.y2 - o.y1) * 100) / 100]),
  proches: { pieces: r2.pieces.map((p) => p.nom), ouvertures: r2.ouvertures.length },
  sigles: ["WC", "wc 1,8 m2", "SDB + WC", "WC 2"].map(P.nomDeTexte),
  noms: ["SEJOUR 42 m2", "CH.2 12,5m²", "12,40 m2", "S.D.B.", "Dgt", "SDB", "DEGAGEMENT", "Chambre 2"].map(P.nomDeTexte),
  types: ["SÉJOUR", "Ch. 1", "SDB", "Dégagement", "Toilettes", "Buanderie", "Atelier", "Truc"].map(P.typeDeNom),
  sol: P.surfaceEntreMurs(carre, () => 0.2),
}));
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class PiecesAuto(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = SCRIPT % ((PAGE / "dxf.js").as_uri(), (PAGE / "pieces_auto.js").as_uri(),
                        json.dumps(str(ICI / "dxf_exemples" / "maison_pieces.dxf")),
                        json.dumps(str(ICI / "dxf_exemples" / "maison_portes_proches.dxf")))
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, encoding="utf-8", timeout=60)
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

    def test_portes_proches(self):
        # couloir avec des portes rapprochées : les bouts de mur entre deux portes portent une cloison en leur milieu
        self.assertEqual(sorted(self.r["proches"]["pieces"]),
                         ["Bureau", "Cellier", "Chambre 1", "Chambre 2", "Chambre 3", "Cuisine", "Entrée", "Salle de bain",
                          "Séjour", "WC"])
        self.assertEqual(self.r["proches"]["ouvertures"], 11)       # 9 portes, 1 passage, 1 baie

    def test_sigle_wc(self):
        self.assertEqual(self.r["sigles"], ["WC", "WC", "Sdb + WC", "WC 2"])

    def test_noms_et_types(self):
        self.assertEqual(self.r["noms"], ["Séjour", "Ch.2", None, "S.d.b.", "Dgt", "SDB", "Dégagement", "Chambre 2"])
        self.assertEqual(self.r["types"], ["Séjour", "Chambre", "Salle de bain", "Entrée / couloir", "WC",
                                           "Cellier / buanderie", "Garage / atelier", "Autre"])

    def test_surface_entre_murs(self):
        self.assertAlmostEqual(self.r["sol"], 3.8 * 2.8, places=6)   # 10 cm repris de chaque côté


if __name__ == "__main__":
    unittest.main()
