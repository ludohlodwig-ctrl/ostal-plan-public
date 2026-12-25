"""Petit bout de mur entre une porte et une cloison en T : gardé (maison d'exemple à 9 pièces)."""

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
const r = P.piecesDepuisMurs(D.detecterMurs(lu, new Set(["A-MURS"])), lu.textes.map((t) => ({ x: t.x * lu.facteur, y: t.y * lu.facteur, texte: t.texte })));
console.log(JSON.stringify({ noms: r.pieces.map((p) => p.nom).sort(), passages: r.ouvertures.filter((o) => o.mode === "passage").length,
                             portes: r.ouvertures.filter((o) => o.genre === "porte").length }));
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class MursCourts(unittest.TestCase):
    def test_maison_exemple(self):
        src = SCRIPT % ((PAGE / "dxf.js").as_uri(), (PAGE / "pieces_auto.js").as_uri(),
                        json.dumps(str(ICI / "dxf_exemples" / "maison_exemple_video.dxf")))
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, encoding="utf-8", timeout=60)
        r = json.loads(out.stdout)
        self.assertEqual(r["noms"], ["Cellier", "Chambre 1", "Chambre 2", "Chambre 3", "Cuisine", "Dégagement", "SDB", "Séjour", "WC"])
        self.assertEqual(r["passages"], 0)       # les portes des chambres ne « mangent » plus le bout de mur voisin
        self.assertEqual(r["portes"], 9)


if __name__ == "__main__":
    unittest.main()
