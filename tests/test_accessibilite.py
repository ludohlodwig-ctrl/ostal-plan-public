"""Vérifications d'accessibilité (accessibilite.js), exécutées avec Node.js s'il est installé."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

PAGE = Path(__file__).resolve().parent.parent / "ostal_plan" / "page" / "accessibilite.js"

SCRIPT = """
import { verifier, cercleLibre } from "%s";
const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const plan = { niveaux: [{ id: "n0", altitude: 0 }], pieces: [
  { id: "a", nom: "Chambre 1", type: "Chambre", points: sq(0, 0, 3, 3) },
  { id: "b", nom: "Couloir", type: "Entrée / couloir", points: sq(0, 3, 6, 3.85) },
  { id: "c", nom: "WC", type: "WC", points: sq(3, 0, 4, 1.5) },
  { id: "v", nom: "Véranda", type: "Autre", points: sq(0, -3, 3, 0) }],
  ouvertures: [{ id: "o", genre: "porte", x1: 1, y1: 3, x2: 1.73, y2: 3 },
               { id: "e", genre: "porte", entree: true, x1: 0, y1: 3, x2: 0, y2: 3.83 },
               { id: "b", genre: "baie", mode: "pliante", x1: 0.5, y1: 0, x2: 2.5, y2: 0 }],
  meubles: [{ id: "l", genre: "lit_double", x: 1.5, y: 1.0, largeur: 1.6, profondeur: 2.0, angle: 0 }] };
const r = verifier(plan, "n0", {});
const etats = Object.fromEntries(r.resultats.map((x) => [x.sujet, x.etat]));
const attendu = { "Porte (Chambre 1 / Couloir)": "probleme", "Porte d'entrée (Couloir)": "probleme", "Couloir": "probleme",
                  "Chambres": "probleme", "Lit (Chambre 1)": "attention", "WC": "probleme" };
for (const [k, v] of Object.entries(attendu)) if (etats[k] !== v) { console.log("ECHEC", k, etats[k]); process.exit(1); }
if (!cercleLibre({ points: sq(0, 0, 3, 3) }, [])) { console.log("ECHEC cercle 3x3"); process.exit(1); }
if (cercleLibre({ points: sq(0, 0, 1.4, 3) }, [])) { console.log("ECHEC cercle 1,4 m"); process.exit(1); }
const sansPorte = r.resultats.filter((x) => x.texte.startsWith("aucune porte")).map((x) => x.sujet);
if (sansPorte.includes("Véranda")) { console.log("ECHEC véranda par une baie"); process.exit(1); }
console.log("OK");
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent : test JavaScript ignoré")
class Accessibilite(unittest.TestCase):
    def test_regles(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "essai.mjs"
            f.write_text(SCRIPT % PAGE.as_uri(), encoding="utf-8")
            r = subprocess.run(["node", str(f)], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("OK", r.stdout)


if __name__ == "__main__":
    unittest.main()
