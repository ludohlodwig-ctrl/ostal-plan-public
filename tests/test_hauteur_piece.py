"""Hauteur sous plafond propre à une pièce (atelier avec pont élévateur)."""
import unittest

from ostal_plan import synchro


class HauteurPieceTest(unittest.TestCase):
    def plan(self, hauteur=None):
        piece = {"id": "a", "nom": "Atelier", "type": "Garage / atelier", "niveau": "n0",
                 "points": [[0, 0], [6, 0], [6, 7], [0, 7]]}
        if hauteur is not None:
            piece["hauteur"] = hauteur
        return {"niveaux": [{"id": "n0", "nom": "RDC", "altitude": 0.0, "hauteur": 2.5}], "pieces": [piece]}

    def test_lumiere_au_plafond_de_la_piece(self):
        s = {"genre": "lumiere", "x": 3, "y": 3, "niveau": "n0"}
        self.assertAlmostEqual(synchro.hauteur_symbole(s, self.plan()), 2.45)
        self.assertAlmostEqual(synchro.hauteur_symbole(s, self.plan(4.0)), 3.95)

    def test_prise_garde_sa_hauteur(self):
        s = {"genre": "prise", "x": 3, "y": 3, "niveau": "n0"}
        self.assertAlmostEqual(synchro.hauteur_symbole(s, self.plan(4.0)), 0.3)

    def test_symbole_hors_piece(self):
        s = {"genre": "lumiere", "x": 30, "y": 3, "niveau": "n0"}
        self.assertAlmostEqual(synchro.hauteur_symbole(s, self.plan(4.0)), 2.45)


if __name__ == "__main__":
    unittest.main()
