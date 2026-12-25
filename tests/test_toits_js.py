"""Toits des parties que le toit principal ne couvre pas (page/geometrie.js), vérifiés avec Node quand il est installé."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

MODULE = (Path(__file__).resolve().parents[1] / "ostal_plan" / "page" / "geometrie.js").as_uri()

SCRIPT = """
import { toitsSecondaires, mursFusionnes, hauteursMur } from "%s";
const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const plan = { niveaux: [{ id: "n0", altitude: 0, hauteur: 2.5 }, { id: "cb", nom: "Combles", altitude: 2.7, hauteur: 2.5 }],
  pieces: [
    { nom: "Séjour", niveau: "n0", points: sq(0, 0, 10, 8) },
    { nom: "Combles", niveau: "cb", points: sq(0, 0, 10, 8) },
    { nom: "Cellier", niveau: "n0", points: sq(-2.6, 5, 0, 8) },
    { nom: "Véranda", niveau: "n0", veranda: true, points: sq(0, -3, 6, 0) },
    { nom: "Réserve", niveau: "n0", points: sq(-20, 0, -17, 7) },
    { nom: "Sport", niveau: "n0", points: sq(-17, 0, -10, 7) },
    { nom: "Atelier", niveau: "n0", hauteur: 4, points: sq(-27, 0, -20, 7) }] };
const t = toitsSecondaires(plan, [0, 0, 10, 8], "cb");
const res = t.map((z) => [z.pieces.sort().join("+"), z.accole, z.x0, z.x1, z.base]);
console.log(JSON.stringify(res));
const attendu = JSON.stringify([["Cellier", true, -2.6, 0, 2.5], ["Réserve+Sport", false, -20, -10, 2.5]]);
const trie = JSON.stringify(res.sort((a, b) => a[0].localeCompare(b[0])));
if (trie !== attendu) { console.log("ECHEC", trie); process.exit(1); }
if (toitsSecondaires(plan, [-30, -5, 12, 9], "cb").length !== 0) { console.log("ECHEC tout couvert"); process.exit(1); }
// mur sud commun atelier (4 m) + réserve + sport : 4 m seulement le long de l'atelier
const sud = mursFusionnes({ pieces: plan.pieces.filter((p) => p.niveau === "n0" && p.points[0][0] < -5) })
  .find((m) => Math.abs(m.a[1]) < 1e-6 && Math.abs(m.b[1]) < 1e-6);
const hs = hauteursMur(plan, sud, 2.5).map((x) => x.map((v) => Math.round(v * 100) / 100));
if (JSON.stringify(hs) !== JSON.stringify([[-27, -20, 4], [-20, -10, 2.5]])) { console.log("ECHEC mur", JSON.stringify(hs)); process.exit(1); }
console.log("OK");
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent : test JavaScript ignoré")
class ToitsSecondaires(unittest.TestCase):
    def test_cellier_accole_et_annexe_separee(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "essai.mjs"
            f.write_text(SCRIPT % MODULE, encoding="utf-8")
            r = subprocess.run(["node", str(f)], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("OK", r.stdout)


if __name__ == "__main__":
    unittest.main()
