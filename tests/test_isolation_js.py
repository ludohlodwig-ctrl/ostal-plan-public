"""Isolation des parois (page/isolation.js) : R et U, murs donnant dehors, pertes de chaleur, quantités, vérifiés avec Node."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

from ostal_plan.stockage import valider

MODULE = (Path(__file__).resolve().parents[1] / "ostal_plan" / "page" / "isolation.js").as_uri()

SCRIPT = """
import * as I from "%s";
const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const plan = { climat: "froid", toit: { forme: "deux_pentes", pente: 35 },
  niveaux: [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0, hauteur: 2.5 }, { id: "n1", nom: "Combles", altitude: 2.7, hauteur: 2.2 }],
  pieces: [{ id: "s", nom: "Séjour", type: "Séjour", niveau: "n0", points: R(0, 0, 8, 5) },
           { id: "c", nom: "Chambre", type: "Chambre", niveau: "n0", points: R(8, 0, 12, 5) },
           { id: "g", nom: "Garage", type: "Garage / atelier", niveau: "n0", points: R(12, 0, 18, 5) },
           { id: "k", nom: "Grenier", type: "Autre", niveau: "n1", points: R(0, 0, 12, 5) }],
  ouvertures: [{ genre: "baie", x1: 2, y1: 5, x2: 4.4, y2: 5, niveau: "n0" }, { genre: "fenetre", x1: 9, y1: 0, x2: 10.2, y2: 0, niveau: "n0" },
               { genre: "porte", x1: 0, y1: 2, x2: 0, y2: 2.9, niveau: "n0" }, { genre: "porte", x1: 8, y1: 2, x2: 8, y2: 2.83, niveau: "n0" }],
  symboles: [], meubles: [] };
const g = I.geometrie(plan);
const d = I.deperditions(plan);
const mieux = I.deperditions({ ...plan, parois: { menuiseries: "triple", mur: { epaisseur: 24 } } });
const ancien = I.deperditions({ ...plan, parois: { projet: "renovation", menuiseries: "simple", ventilation: "naturelle", ponts: "courants",
  mur: { isolant: "aucun", epaisseur: 0 }, toit: { epaisseur: 10 }, sol: { isolant: "aucun" } } });
const garageIsole = I.geometrie({ ...plan, pieces: plan.pieces.map((p) => p.id === "g" ? { ...p, plancher_chauffant: true } : p) });
const exception = I.deperditions({ ...plan, pieces: plan.pieces.map((p) => p.id === "c" ? { ...p, isolation_murs: "aucun" } : p) });
const q = I.quantites(plan);
const c = I.chauffageParParois(plan);
const f = I.fiches(plan);
console.log(JSON.stringify({
  pieces: g.map((x) => x.piece.nom),
  murs: Object.fromEntries(g.map((x) => [x.piece.nom, x.murs.map((m) => [m.cote, +m.L.toFixed(2), m.ouvertures.map((o) => o.genre)])])),
  plafond: g.map((x) => x.plafond), sol: g.map((x) => x.sol.cote),
  total: Math.round(d.total), dT: d.dT, mieux: Math.round(mieux.total), ancien: Math.round(ancien.total),
  garage: garageIsole.map((x) => x.piece.nom),
  chambreNue: Math.round(exception.pieces.find((p) => p.nom === "Chambre").total), chambre: Math.round(d.pieces.find((p) => p.nom === "Chambre").total),
  rMur: +f.mur.r.toFixed(2), uMur: +f.mur.U.toFixed(3), etatToit: f.toit.etat, etatFenetre: f.fenetre.etat,
  postes: q.lignes.map((l) => [l.poste, +l.surface.toFixed(1)]), cout: Math.round(q.total),
  chauffage: c.pieces.map((p) => [p.nom, p.etat]), methode: c.methode,
  html: I.htmlIsolation(plan, (t) => t).includes("pertes de chaleur"), mention: I.htmlIsolation(plan, (t) => t).includes("à titre indicatif"), csv: I.csvIsolation(plan).split("\\r\\n").length }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class Isolation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r = json.loads(subprocess.run(["node", "--input-type=module", "-e", SCRIPT % MODULE], capture_output=True, text=True, encoding="utf-8",
                                          check=True, timeout=30).stdout)

    def test_pieces_chauffees(self):
        # le garage et le grenier (combles non aménagés) ne sont pas chauffés
        self.assertEqual(self.r["pieces"], ["Séjour", "Chambre"])
        self.assertEqual(self.r["garage"], ["Séjour", "Chambre", "Garage"])     # un garage chauffé compte

    def test_murs_qui_donnent_dehors(self):
        m = self.r["murs"]
        # le séjour touche la chambre (cloison sans perte) ; la porte entre eux n'est pas comptée
        self.assertEqual(m["Séjour"], [["exterieur", 8, []], ["exterieur", 8, ["baie"]], ["exterieur", 5, ["porte"]]])
        # la chambre a un mur contre le garage, non chauffé
        self.assertEqual(m["Chambre"], [["exterieur", 4, ["fenetre"]], ["non_chauffe", 5, []], ["exterieur", 4, []]])

    def test_plafond_et_sol(self):
        self.assertEqual(self.r["plafond"], [40, 20])               # sous des combles perdus
        self.assertEqual(self.r["sol"], ["terrain", "terrain"])

    def test_resistance_et_repere(self):
        self.assertAlmostEqual(self.r["rMur"], 4.0, places=2)         # 14 cm de laine de verre à 0,035
        self.assertAlmostEqual(self.r["uMur"], 1 / (0.17 + 0.23 + 4.0), places=3)
        self.assertEqual(self.r["etatToit"], "ok")                     # 32 cm : R 9,1 ≥ 8
        self.assertEqual(self.r["etatFenetre"], "ok")

    def test_pertes(self):
        r = self.r
        self.assertEqual(r["dT"], 28)
        self.assertTrue(1500 < r["total"] < 2300, r["total"])       # ≈ 30 W/m² pour 60 m² bien isolés
        self.assertLess(r["mieux"], r["total"])
        self.assertGreater(r["ancien"], r["total"] * 4)               # maison ancienne non isolée
        self.assertGreater(r["chambreNue"], r["chambre"])             # exception : murs de la chambre non isolés

    def test_quantites_et_dossier(self):
        r = self.r
        self.assertEqual([p for p, _ in r["postes"]], ["Murs", "Combles perdus", "Sol"])
        self.assertEqual(dict(r["postes"])["Sol"], 60.0)
        self.assertGreater(r["cout"], 1000)
        self.assertEqual(r["methode"], "parois")
        self.assertEqual(r["chauffage"], [["Séjour", "attention"], ["Chambre", "attention"], ["Garage", "info"]])
        self.assertTrue(r["html"])
        self.assertTrue(r["mention"])     # rapport : mention « à titre indicatif »
        self.assertEqual(r["csv"], 4)


class Enregistrement(unittest.TestCase):
    def test_parois_gardees_et_nettoyees(self):
        p = valider({"nom": "T", "parois": {"projet": "renovation", "mur": {"isolant": "pir", "epaisseur": 10, "pirate": "x"},
                                            "temperature": 20, "menuiseries": "x" * 200, "sol": "pas un dict"}})
        self.assertEqual(p["parois"], {"projet": "renovation", "temperature": 20.0, "mur": {"isolant": "pir", "epaisseur": 10.0}})
        self.assertNotIn("parois", valider({"nom": "T"}))


if __name__ == "__main__":
    unittest.main()
