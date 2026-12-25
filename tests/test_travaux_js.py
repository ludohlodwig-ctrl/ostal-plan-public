"""Volumes de la salle de bain, hauteurs de pose, métrés, chauffage et soleil (page/travaux.js), vérifiés avec Node."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

MODULE = (Path(__file__).resolve().parents[1] / "ostal_plan" / "page" / "travaux.js").as_uri()

SCRIPT = """
import { verifierVolumes, verifierHauteurs, metres, csvMetres, htmlMetres, chauffage, htmlChauffage, soleil, directionSoleil } from "%s";
const GENRES = { prise: { nom: "Prise de courant", hauteur: 0.3 }, interrupteur: { nom: "Interrupteur", hauteur: 1.1 },
  applique: { nom: "Applique murale", hauteur: 1.8 }, radiateur: { nom: "Radiateur", hauteur: 0.4 }, tableau: { nom: "Tableau électrique", hauteur: 1.4 } };
const sdb = { id: "sdb", nom: "Salle de bain", type: "Salle de bain", niveau: "n0", points: [[0, 0], [4, 0], [4, 3], [0, 3]] };
const ch = { id: "ch", nom: "Chambre", type: "Chambre", niveau: "n0", points: [[4, 0], [8, 0], [8, 3], [4, 3]] };
const plan = { niveaux: [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0, hauteur: 2.5 }], pieces: [sdb, ch],
  meubles: [{ id: "b", genre: "baignoire", x: 1, y: 0.5, largeur: 1.7, profondeur: 0.75, niveau: "n0" },
            { id: "d", genre: "douche_italienne", x: 3, y: 2, largeur: 1.4, profondeur: 1.2, niveau: "n0" }],
  ouvertures: [{ genre: "porte", x1: 4, y1: 1, x2: 4, y2: 1.83, niveau: "n0" }, { genre: "fenetre", x1: 5, y1: 0, x2: 6, y2: 0, niveau: "n0" }],
  symboles: [
    { id: "p1", genre: "prise", x: 1, y: 0.5, niveau: "n0" },          // dans la baignoire : volume 1
    { id: "p2", genre: "prise", x: 1, y: 1.3, niveau: "n0" },          // 0,425 m du bord : volume 2
    { id: "p3", genre: "prise", x: 0.5, y: 2.9, niveau: "n0" },        // hors volume
    { id: "a1", genre: "applique", x: 3, y: 0.9, niveau: "n0" },       // 1,1 m de l'arrivée d'eau de la douche : volume 1
    { id: "r1", genre: "radiateur", x: 3, y: 0.35, niveau: "n0" },     // 1,65 m : volume 2
    { id: "p4", genre: "prise", x: 4.3, y: 2, niveau: "n0" },          // chambre voisine, à 1,3 m : derrière le mur
    { id: "i1", genre: "interrupteur", x: 4.3, y: 1.0, niveau: "n0" },
    { id: "p5", genre: "prise", x: 4.3, y: 1.2, niveau: "n0", hauteur: 1.1 },
    { id: "t1", genre: "tableau", x: 7, y: 2, niveau: "n0" },
    { id: "rc", genre: "radiateur", x: 6, y: 2, niveau: "n0", puissance: 1000 }] };
const pieceDe = (p) => plan.pieces.find((x) => p[0] >= x.points[0][0] && p[0] <= x.points[1][0] && p[1] >= 0 && p[1] <= 3);
const v = verifierVolumes(plan, "n0", GENRES, pieceDe);
const h = verifierHauteurs(plan, "n0", GENRES);
const m = metres(plan);
const c = chauffage(plan, "bonne", "froid");
const midi = soleil(46.5, 172, 12), matin = soleil(46.5, 172, 8), hiver = soleil(46.5, 355, 12), nuit = soleil(46.5, 355, 6);
const sud = directionSoleil({ hauteur: 0, azimut: 180 }, 0), sudTourne = directionSoleil({ hauteur: 0, azimut: 180 }, 90);
console.log(JSON.stringify({
  zones: v.zones.length, vol: v.resultats.map((r) => [r.id, r.etat, r.sujet.includes("volume 1") ? 1 : 2]),
  hauteurs: h.map((r) => [r.sujet, r.etat]),
  sdb: m.niveaux[0].pieces.find((p) => p.nom === "Salle de bain"), chambre: m.niveaux[0].pieces.find((p) => p.nom === "Chambre"),
  csv: csvMetres(m).split("\\r\\n").length, html: htmlMetres(m, (t) => t).includes("à acheter"),
  chauffage: c.pieces.map((p) => [p.nom, Math.round(p.besoin), p.etat]), coef: c.coef, htmlc: htmlChauffage(c, (t) => t).includes("Total"),
  midi: [Math.round(midi.hauteur), Math.round(midi.azimut)], matin: Math.round(matin.azimut), hiver: Math.round(hiver.hauteur), nuit: nuit.hauteur < 0,
  sud: [Math.round(sud.x * 100), Math.round(sud.y * 100)], sudTourne: [Math.round(sudTourne.x * 100), Math.round(sudTourne.y * 100)] }));
"""


@unittest.skipUnless(shutil.which("node"), "Node n'est pas installé")
class Travaux(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r = json.loads(subprocess.run(["node", "--input-type=module", "-e", SCRIPT % MODULE], capture_output=True, text=True, encoding="utf-8",
                                          check=True, timeout=30).stdout)

    def test_volumes_de_la_salle_de_bain(self):
        r = self.r
        self.assertEqual(r["zones"], 2)
        self.assertEqual(sorted(r["vol"]), sorted([["p1", "probleme", 1], ["p2", "probleme", 2], ["a1", "attention", 1], ["r1", "attention", 2]]))
        # p3 hors volume, p4 dans la chambre voisine : rien

    def test_hauteurs_de_pose(self):
        r = dict((s, e) for s, e in self.r["hauteurs"])
        self.assertEqual(r["Tableau électrique (Chambre)"], "attention")          # 1,40 m > 1,30 m
        self.assertEqual(r["Chambre"], "ok")                                     # prise à 1,10 m à 20 cm de l'interrupteur
        self.assertNotIn("Interrupteur (Chambre)", r)                            # 1,10 m : bien placé

    def test_metres(self):
        sdb, ch = self.r["sdb"], self.r["chambre"]
        self.assertAlmostEqual(sdb["sol"], 12)
        self.assertAlmostEqual(sdb["murs"], 14 * 2.5 - 0.83 * 2.04, places=2)    # porte partagée avec la chambre
        self.assertAlmostEqual(sdb["plinthes"], 14 - 0.83, places=2)
        self.assertAlmostEqual(ch["murs"], 14 * 2.5 - 0.83 * 2.04 - 1.25, places=2)
        self.assertAlmostEqual(ch["plinthes"], 14 - 0.83, places=2)              # la fenêtre ne coupe pas la plinthe
        self.assertEqual(self.r["csv"], 4)                                       # en-tête, 2 pièces, total
        self.assertTrue(self.r["html"])

    def test_chauffage(self):
        self.assertEqual(self.r["coef"], 40)                                     # bonne isolation, climat froid
        self.assertEqual(self.r["chauffage"], [["Salle de bain", 1200, "ok"], ["Chambre", 1200, "attention"]])   # 30 m³ × 40 ; sèche-serviettes 1 500 W ; chambre 1 000 W < 1 200
        self.assertTrue(self.r["htmlc"])

    def test_soleil(self):
        self.assertEqual(self.r["midi"], [67, 180])                              # 21 juin, 46,5° N : 90 − 46,5 + 23,4
        self.assertLess(self.r["matin"], 120)                                    # le matin, à l'est
        self.assertEqual(self.r["hiver"], 20)                                    # 21 décembre
        self.assertTrue(self.r["nuit"])
        self.assertEqual(self.r["sud"], [0, 100])                                # nord en haut : le sud est en bas du plan
        self.assertEqual(self.r["sudTourne"], [-100, 0])                         # nord tourné de 90° vers la droite : le sud à gauche
