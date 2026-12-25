"""Coin de jeu en mousse (jeux.js) : plancher ≤ 60 cm, tapis autour, rien de dur à côté, toboggan collé et dégagé (Node.js)."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

PAGE = Path(__file__).resolve().parent.parent / "ostal_plan" / "page" / "jeux.js"

SCRIPT = """
import { verifierJeux, versPlan } from "%s";
const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const CAT = { plateforme_jeu: { nom: "Plate-forme de jeu en mousse (…)", hauteur: 0.5, jeu: true },
  escalier_jeu: { nom: "Escalier en mousse (…)", hauteur: 0.5, jeu: true },
  toboggan_jeu: { nom: "Toboggan en mousse à rebords", hauteur: 0.5, jeu: true },
  tapis_jeu: { nom: "Tapis amortissant (…)", hauteur: 0.04, jeu: true },
  armoire: { nom: "Armoire", hauteur: 2 } };
const base = () => ({ niveaux: [{ id: "n0" }], pieces: [{ id: "c", nom: "Chambre Léa", points: sq(0, 0, 4, 4.5) }], meubles: [
  { id: "p", genre: "plateforme_jeu", x: 1.2, y: 1.0, largeur: 1.4, profondeur: 1.2, angle: 0 },
  { id: "e", genre: "escalier_jeu", x: 0.8, y: 2.0, largeur: 0.6, profondeur: 0.8, angle: 0 },
  { id: "t", genre: "toboggan_jeu", x: 1.6, y: 2.35, largeur: 0.6, profondeur: 1.5, angle: 0 },
  { id: "m", genre: "tapis_jeu", x: 1.25, y: 1.85, largeur: 2.5, profondeur: 3.6, angle: 0 }] });
const etat = (plan, sujet) => verifierJeux(plan, "n0", CAT).filter((r) => r.sujet.startsWith(sujet)).map((r) => r.etat);
const echec = (m) => { console.log("ECHEC", m); process.exit(1); };

// bien installé : tout est bon
let r = verifierJeux(base(), "n0", CAT);
if (r.some((x) => x.etat !== "ok")) echec("installation correcte : " + JSON.stringify(r));
// plancher trop haut
let plan = base(); plan.meubles[0].hauteur = 0.8;
if (!etat(plan, "Plate-forme").includes("probleme")) echec("plancher 80 cm");
// sans tapis
plan = base(); plan.meubles.pop();
if (etat(plan, "Toboggan").filter((x) => x === "attention").length < 1) echec("sans tapis");
// toboggan décollé de la plate-forme
plan = base(); plan.meubles[2].y = 2.7;
if (!verifierJeux(plan, "n0", CAT).some((x) => x.sujet.startsWith("Toboggan") && x.texte.includes("collé"))) echec("toboggan décollé");
// armoire juste à côté
plan = base(); plan.meubles.push({ id: "a", genre: "armoire", x: 2.6, y: 0.6, largeur: 0.6, profondeur: 0.6, angle: 0 });
if (!verifierJeux(plan, "n0", CAT).some((x) => x.texte.startsWith("Armoire"))) echec("armoire trop près");
// arrivée du toboggan contre le mur
plan = base(); plan.pieces[0].points = sq(0, 0, 4, 3.4);
if (!verifierJeux(plan, "n0", CAT).some((x) => x.texte.includes("arrivée"))) echec("arrivée contre le mur");
// plate-forme et escalier contre les murs, tapis qui s'arrête aux murs : rien à signaler côté mur
plan = base(); plan.pieces[0].points = sq(0.5, 0.4, 4, 4.5);
plan.meubles[0] = { id: "p", genre: "plateforme_jeu", x: 1.1, y: 1.0, largeur: 1.2, profondeur: 1.2, angle: 0 };
plan.meubles[1] = { id: "e", genre: "escalier_jeu", x: 0.8, y: 2.0, largeur: 0.6, profondeur: 0.8, angle: 0 };
plan.meubles[2] = { id: "t", genre: "toboggan_jeu", x: 1.4, y: 2.35, largeur: 0.6, profondeur: 1.5, angle: 0 };
plan.meubles[3] = { id: "m", genre: "tapis_jeu", x: 1.3, y: 2.05, largeur: 1.6, profondeur: 3.3, angle: 0 };
r = verifierJeux(plan, "n0", CAT);
if (r.some((x) => x.etat !== "ok")) echec("contre les murs : " + JSON.stringify(r));
// rotation : le côté avant d'un meuble tourné de 90° est à gauche (x négatifs)
const q = versPlan({ x: 0, y: 0, angle: 90 }, 0, 1);
if (Math.abs(q[0] + 1) > 1e-9 || Math.abs(q[1]) > 1e-9) echec("rotation " + q);
console.log("OK");
"""


@unittest.skipUnless(shutil.which("node"), "Node.js absent : test JavaScript ignoré")
class CoinDeJeu(unittest.TestCase):
    def test_regles(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "essai.mjs"
            f.write_text(SCRIPT % PAGE.as_uri(), encoding="utf-8")
            r = subprocess.run(["node", str(f)], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("OK", r.stdout)


if __name__ == "__main__":
    unittest.main()
