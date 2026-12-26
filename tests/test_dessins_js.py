"""Zonage jour/nuit et plan noir et blanc (page/dessins.js), vérifiés avec Node ; la zone choisie est enregistrée."""

import json
import math
import re
import shutil
import subprocess
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from ostal_plan import stockage, synchro

ICI = Path(__file__).resolve().parent
PAGE = ICI.parent / "ostal_plan" / "page"

SCRIPT = """
import * as Z from "%s";
import * as D from "%s";
import * as P from "%s";
import fs from "fs";
const c = (x, y, l, h) => [[x, y], [x + l, y], [x + l, y + h], [x, y + h]];
// maison d'exemple de la démo (10 pièces, 122 m2), lue depuis le DXF
const lu = D.lireDxf(fs.readFileSync(%s, "utf8")), f = lu.facteur;
const r = P.piecesDepuisMurs(D.detecterMurs(lu), lu.textes.map((t) => ({ x: t.x * f, y: t.y * f, texte: t.texte })));
const demo = { nom: "Exemple", niveaux: [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0, hauteur: 2.5 }], murs: [], symboles: [], meubles: [],
               pieces: r.pieces.map((p, i) => ({ id: "p" + i, ...p })), ouvertures: r.ouvertures.map((o, i) => ({ id: "o" + i, ...o })) };
const etages = { nom: "A & B <1>", niveaux: [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0 }, { id: "n1", nom: "Étage", altitude: 2.8 }, { id: "n2", nom: "Combles", altitude: 5.6 }],
  pieces: [{ id: "a", nom: "Séjour", type: "Séjour", niveau: "n0", points: [[0, 0], [7, 0], [7, 3], [3, 3], [3, 8], [0, 8]] },
           { id: "t", nom: "Terrasse", type: "Extérieur", niveau: "n0", points: c(0, 8, 7, 3) },
           { id: "b", nom: "Chambre", type: "Chambre", niveau: "n1", points: c(0, 0, 4, 5) }, { id: "d", nom: "Chambre d'amis", type: "Chambre", zone: "jour", niveau: "n1", points: c(4, 0, 2, 5) },
           { id: "e", nom: "Truc", type: "Autre", niveau: "n1", points: c(0, 5, 2, 5) }, { id: "g", nom: "Grenier", type: "Autre", niveau: "n2", points: c(0, 0, 7, 8) }],
  murs: [{ id: "m1", a: [8, 0], b: [10, 0], epaisseur: 0.2, niveau: "n0" }], cables: [{ id: "k", niveau: "n0", points: [[0, 0], [3, 3]], circuit: "CIRCUIT-X" }],
  ouvertures: [{ id: "o", genre: "porte", x1: 1, y1: 0, x2: 1.8, y2: 0, niveau: "n0" }],
  symboles: [{ id: "n", genre: "nord", x: 0, y: 0, angle: 30, niveau: "n0" }, { id: "s", genre: "prise", circuit: "CIRCUIT-X", x: 1, y: 1, niveau: "n0" }],
  meubles: [{ id: "l", genre: "lit_double", x: 2, y: 2, largeur: 1.6, profondeur: 2, niveau: "n1" }] };
const ancien = { nom: "Ancien", niveaux: [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0 }], murs: [], ouvertures: [],
                 pieces: [{ id: "a", nom: "Salon", type: "Séjour", points: c(0, 0, 5, 4) }, { id: "b", nom: "Truc", points: c(5, 0, 3, 4) }] };
const mur = (x) => ({ niveaux: [{ id: "n0" }], pieces: [], murs: [{ a: [0, 0], b: [5, 0] }, { a: [8, 0], b: [12, 0] }], ouvertures: x });
// couloir de 1,20 m entre deux rangées de pièces, dans un plan assez long pour être au 1/300 sur A4
const rangees = (nord) => ({ nom: "Rangées", niveaux: [{ id: "n0", nom: "Rez-de-chaussée", altitude: 0 }], murs: [], ouvertures: [], meubles: [],
  symboles: nord === undefined ? [] : [{ id: "n", genre: "nord", x: 0, y: 0, angle: nord, niveau: "n0" }],
  pieces: [...["Chambre des parents", "Salle de bain", "Dressing", "WC", "Cellier / buanderie", "Bureau"].flatMap((nom, i) => [0, 5.2].map((y) =>
             ({ id: `r${i}${y}`, nom, type: "Chambre", points: c([0, 5, 8, 9.5, 11, 14][i], y, [5, 3, 1.5, 1.5, 3, 4][i], 4) }))),
           { id: "couloir", nom: "Couloir de distribution", type: "Entrée / couloir", points: c(0, 4, 18, 1.2) },
           { id: "gaine", nom: "Gaine technique", type: "Gaine / sans exigence", points: c(18, 4, 0.4, 0.4) },
           { id: "enL", nom: "Salle de jeux", type: "Séjour", points: [[24, 0], [30, 0], [30, 1.5], [25.5, 1.5], [25.5, 9], [24, 9]] },
           { id: "loin", nom: "Atelier", type: "Garage / atelier", points: c(42, 0, 4, 5) }] });
const lum = (h) => { const [a, b, d] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.299 * a + 0.587 * b + 0.114 * d; };
console.log(JSON.stringify({
  types: Object.fromEntries(%s.map((t) => [t, Z.zoneDuType(t)])),
  speciales: [Z.zoneDe({}), Z.zoneDe({ type: "Chambre", zone: "jour" }), Z.zoneDe({ type: "Chambre", zone: "bidon" }), Z.zoneDe({ type: "constructor", zone: "toString" })],
  demo: Z.bilanZones(demo), etages: Z.bilanZones(etages), ancien: Z.bilanZones(ancien), vide: Z.bilanZones({ niveaux: [{ id: "n0" }], pieces: [] }).maison.total,
  gris: ["jour", "nuit", "services", "a_classer"].map((z) => lum(Z.ZONES[z].couleur)), motifs: ["nuit", "services", "a_classer"].map((z) => Z.ZONES[z].motif),
  tableaux: Z.tableauxZones(Z.bilanZones(etages)).split("<table").length - 1,
  zonage: Z.htmlZonage(etages), zonageAncien: Z.htmlZonage(ancien), zonageDemo: Z.htmlZonage(demo),
  nb: Z.feuillesNoirBlanc(etages, { noms: true, meubles: false }), nbMeubles: Z.feuillesNoirBlanc(etages, { noms: false, meubles: true, format: "a3" }),
  nbAncien: Z.feuillesNoirBlanc(ancien), nbDemo: Z.feuillesNoirBlanc(demo),
  murs: Z.mursPleins(mur([{ x1: 9, y1: 0, x2: 10, y2: 0 }])).map((q) => [q[0][0], q[1][0]]),
  rangees: rangees().pieces, zonageRangees: Z.htmlZonage(rangees()), zonageRangeesA3: Z.htmlZonage(rangees(), { format: "a3" }),
  nbRangees: Z.feuillesNoirBlanc(rangees())[0].svg,
  nords: Object.fromEntries([0, 90, 180, 270, 45, -30].map((a) => [a, [Z.htmlZonage(rangees(a)), Z.htmlZonage(rangees(a), { format: "a3" }),
    Z.feuillesNoirBlanc(rangees(a))[0].svg, Z.feuillesNoirBlanc(rangees(a), { format: "a3" })[0].svg]])),
  enL: Z.pointEtiquette([[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10]]),
}));
"""


def texte_svg(svg):
    return " ".join("".join(t.itertext()) for t in ET.fromstring(svg).iter("{http://www.w3.org/2000/svg}text"))


SVG = "{http://www.w3.org/2000/svg}"


def dessin(doc):
    """Le plan d'un document (le zonage est une page HTML : seul son dessin est lu)."""
    return ET.fromstring(re.search(r'<svg xmlns.*?</svg>', doc, re.S).group(0))


def largeur(t, taille):
    """Largeur d'un texte gras en Arial, par lettre."""
    return taille * sum(0.28 if c in " .,/'\u00a0" else 0.28 if c in "ilj" else 0.33 if c in "²ftr·" else 0.89 if c in "mM" else 0.95 if c == "W"
                        else 0.72 if c.isupper() else 0.6 for c in t)


def textes_places(svg):
    """[(texte, x0, y0, x1, y1, à la verticale)] pour les étiquettes des pièces."""
    out = []
    groupe = next(g for g in svg.iter(SVG + "g") if g.get("paint-order") == "stroke")
    for bloc in groupe:
        tourne = bloc.tag == SVG + "g"
        cx, cy = map(float, re.match(r"translate\((.+?),(.+?)\) rotate\(-90\)", bloc.get("transform")).groups()) if tourne else (0, 0)
        for t in bloc if tourne else [bloc]:
            x, y, c = (float(t.get(a)) for a in ("x", "y", "font-size"))
            ecrit = "".join(t.itertext())
            l = largeur(ecrit, c)
            x0, y0, x1, y1 = x - l / 2, y - 0.73 * c, x + l / 2, y + 0.21 * c
            out.append((ecrit, *((cx + y0, cy - x1, cx + y1, cy - x0) if tourne else (x0, y0, x1, y1)), tourne))
    return out


@unittest.skipUnless(shutil.which("node"), "Node.js absent")
class Dessins(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src = SCRIPT % ((PAGE / "dessins.js").as_uri(), (PAGE / "dxf.js").as_uri(), (PAGE / "pieces_auto.js").as_uri(),
                        json.dumps(str(ICI / "dxf_exemples" / "maison_portes_proches.dxf")), json.dumps(synchro.TYPES_PIECES))
        out = subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, encoding="utf-8", timeout=60)
        if out.returncode:
            raise AssertionError(out.stderr)
        cls.r = json.loads(out.stdout)

    def test_classement(self):
        services = ["Salle de bain", "WC", "Entrée / couloir", "Garage / atelier", "Cellier / buanderie"]
        attendu = {"Chambre": "nuit", "Autre": "a_classer", "Extérieur": "hors", "Gaine / sans exigence": "hors",
                   **{t: "jour" for t in ("Séjour", "Salle à manger", "Cuisine", "Bureau")}, **{t: "services" for t in services}}
        self.assertEqual(self.r["types"], attendu)          # tous les types de pièce sont classés
        self.assertEqual(self.r["speciales"], ["a_classer", "jour", "nuit", "a_classer"])

    def test_maison_exemple(self):
        m = self.r["demo"]["maison"]
        self.assertEqual([round(m["m2"][z], 1) for z in ("jour", "nuit", "services")], [60.0, 36.7, 25.3])
        self.assertAlmostEqual(m["total"], 122.0, places=1)
        self.assertAlmostEqual(sum(m["part"].values()), 100)

    def test_plusieurs_niveaux(self):
        e = self.r["etages"]
        self.assertEqual([n["nom"] for n in e["niveaux"]], ["Combles", "Étage", "Rez-de-chaussée"])
        self.assertEqual(e["niveaux"][1]["m2"], {"jour": 10, "nuit": 20, "services": 0, "a_classer": 10, "hors": 0})
        self.assertEqual((e["niveaux"][2]["total"], e["niveaux"][2]["m2"]["hors"]), (36, 21))      # terrasse hors total
        self.assertEqual((e["maison"]["total"], e["combles"]), (76, 56))                           # combles à part
        self.assertEqual(self.r["tableaux"], 4)
        self.assertEqual(self.r["zonage"].count("<section"), 3)

    def test_ancien_plan(self):
        self.assertEqual(self.r["ancien"]["maison"]["m2"], {"jour": 20, "nuit": 0, "services": 0, "a_classer": 12, "hors": 0})
        self.assertIn("À classer", self.r["zonageAncien"])
        self.assertEqual(len(self.r["nbAncien"]), 1)
        self.assertEqual(self.r["vide"], 0)

    def test_lisible_en_gris(self):
        jour, nuit, services, _ = self.r["gris"]
        self.assertGreater(jour - nuit, 25)
        self.assertGreater(nuit - services, 25)
        self.assertEqual(len(set(self.r["motifs"])), 3)

    def test_noir_et_blanc(self):
        rdc = self.r["nb"][2]["svg"]
        t = texte_svg(rdc)
        for mot in ("A & B <1>", "Rez-de-chaussée", "Séjour", "36,0 m²", "à titre indicatif", "Échelle 1/", "N"):
            self.assertIn(mot, t)
        self.assertIn("rotate(30)", rdc)
        self.assertNotIn("CIRCUIT-X", rdc)                          # ni prises ni câbles
        couleurs = set(re.findall(r'(?:fill|stroke)="(#[0-9a-f]+)"', "".join(f["svg"] for f in self.r["nb"] + self.r["nbMeubles"])))
        self.assertEqual(couleurs, {"#000", "#fff", "#a8a8a8"})
        self.assertEqual(len({f["echelle"] for f in self.r["nb"]}), 1)         # même échelle à tous les niveaux

    def test_cases_a_cocher_et_papier(self):
        self.assertNotIn("meubles-nb", self.r["nb"][1]["svg"])
        avec = self.r["nbMeubles"][1]["svg"]
        self.assertIn("meubles-nb", avec)
        self.assertNotIn("Chambre", texte_svg(avec))
        self.assertIn('width="404mm" height="279mm"', avec)

    def test_documents_propres(self):
        svgs = [f["svg"] for k in ("nb", "nbMeubles", "nbAncien", "nbDemo") for f in self.r[k]]
        for doc in svgs + [self.r["zonage"], self.r["zonageAncien"], self.r["zonageDemo"]]:
            self.assertNotRegex(doc, r"NaN|undefined|Infinity|style=|<script")      # la page refuse les styles en ligne
            self.assertIn("à titre indicatif", doc)
        for s in svgs:
            ET.fromstring(s)

    def test_murs_alignes_mais_separes(self):
        # une porte dans le second mur ne prolonge pas le premier jusqu'à elle
        self.assertEqual([[round(v, 2) for v in q] for q in self.r["murs"]], [[-0.1, 5.1], [7.9, 9], [10, 12.1]])

    def test_nom_dans_une_piece_en_l(self):
        x, y = self.r["enL"]
        self.assertTrue(0 < x < 10 and 0 < y < 1 or 0 < x < 1 and 0 < y < 10)


    def verifier_dans_les_pieces(self, doc, echelle):
        """Chaque texte est entièrement dans la pièce dont il porte le nom ; renvoie les lignes écrites, pièce par pièce."""
        svg, pieces, k = dessin(doc), self.r["rangees"], 1000 / echelle
        # origine du plan sur la feuille : les fonds de pièces sont dessinés dans l'ordre du plan
        fonds = [p for p in svg.iter(SVG + "polygon") if (p.get("fill") or "").startswith("url(#zp-") or p.get("fill") == "#fff"][:len(pieces)]
        coins = [[tuple(map(float, q.split(","))) for q in p.get("points").split()] for p in fonds]
        self.assertAlmostEqual(coins[0][1][0] - coins[0][0][0], 5 * k, places=1)
        lignes = {p["id"]: [] for p in pieces}
        for t, x0, y0, x1, y1, tourne in textes_places(svg):
            dedans = []
            for p, q in zip(pieces, coins):
                xs, ys = [a for a, _ in q], [b for _, b in q]
                rects = [(min(xs), min(ys), max(xs), max(ys))] if p["id"] != "enL" else [(q[0][0], q[0][1], q[2][0], q[2][1]), (q[0][0], q[0][1], q[4][0], q[4][1])]
                if any(x0 >= a and y0 >= b and x1 <= c and y1 <= d for a, b, c, d in rects):
                    dedans.append(p["id"])
            self.assertEqual(len(dedans), 1, f"« {t} » déborde de sa pièce")
            lignes[dedans[0]].append((t, tourne))
        for p in pieces:
            if p["id"] == "gaine" and not lignes["gaine"]:
                continue                                                                # 40 cm : aucun texte n'y tient
            nom = " ".join(t for t, _ in lignes[p["id"]]).replace("\u00a0", " ")
            self.assertTrue(nom.startswith(p["nom"]), f"{p['nom']} : {nom}")
        return {i: ([t for t, _ in v], v[0][1]) for i, v in lignes.items() if v}

    def test_textes_dans_leur_piece(self):
        self.assertIn("1/300 sur papier A4", self.r["zonageRangees"])
        z = self.verifier_dans_les_pieces(self.r["zonageRangees"], 300)
        self.assertEqual(z["r50"][0], ["Bureau", "16,0 m²", "Nuit"])                   # une pièce assez grande garde tout
        self.assertEqual(z["r00"][0], ["Chambre", "des parents", "20,0 m²"])          # quatre lignes ne tiennent pas : la zone part d'abord
        self.assertEqual(z["r20"], (["Dressing"], True))                              # étroite et haute : à la verticale, sans place pour la surface
        self.verifier_dans_les_pieces(self.r["zonageRangeesA3"], 200)

    def test_surface_sur_la_meme_ligne(self):
        """Nom et surface côte à côte quand ils ne tiennent pas l'un sous l'autre ; la surface ne part qu'ensuite."""
        z = self.verifier_dans_les_pieces(self.r["zonageRangees"], 300)
        nb = self.verifier_dans_les_pieces(self.r["nbRangees"], 200)
        for v in (z, nb):
            self.assertEqual(v["couloir"], (["Couloir de distribution · 21,6 m²"], False))          # 1,20 m de large
        self.assertEqual(nb["r20"], (["Dressing · 6,0 m²"], True))                    # la même chose à la verticale
        self.assertEqual(z["r30"], (["WC · 6,0 m²"], True))

    def test_nord_droit_et_dans_la_feuille(self):
        for angle, docs in self.r["nords"].items():
            for doc in docs:
                svg = dessin(doc)
                l, h = map(float, svg.get("viewBox").split()[2:])
                g = next(x for x in svg.iter(SVG + "g") if x.get("class") == "nord-nb")
                self.assertNotIn("rotate", g.get("transform"))                         # le N n'est pas tourné, seulement la flèche
                self.assertEqual(g[0].get("transform"), f"rotate({angle})")
                gx, gy = map(float, re.match(r"translate\((.+),(.+)\)$", g.get("transform")).groups())
                n = g[1]
                self.assertEqual((n.text, n.get("transform")), ("N", None))
                x, y = gx + float(n.get("x")), gy + float(n.get("y"))
                self.assertTrue(1.5 <= x <= l - 1.5 and 2.7 <= y <= h, f"N hors de la feuille à {angle}°")
                a = math.radians(float(angle))                                         # et il est du côté de la pointe
                self.assertAlmostEqual(float(n.get("x")), 6 * math.sin(a), places=2)
                self.assertAlmostEqual(float(n.get("y")) - 1.2, -6 * math.cos(a), places=2)

    def test_zonage_a3(self):
        self.assertIn('width="168mm" height="148mm"', self.r["zonageRangees"])
        self.assertIn('width="290mm" height="234mm"', self.r["zonageRangeesA3"])
        self.assertIn("1/200 sur papier A3", self.r["zonageRangeesA3"])
        page, app = ((PAGE / f).read_text(encoding="utf-8") for f in ("index.html", "app.js"))
        self.assertRegex(page, r'id="zonage-format"><option value="a4">A4</option><option value="a3">A3</option>')
        self.assertIn('htmlZonage(plan, { format: $("#zonage-format").value }), $("#zonage-format").value)', app)


class ZoneEnregistree(unittest.TestCase):
    def test_zone_gardee_et_ancien_plan(self):
        pts = [[0, 0], [4, 0], [4, 3], [0, 3]]
        p = stockage.valider({"nom": "T", "pieces": [{"id": "a", "nom": "Ch", "type": "Chambre", "zone": "jour", "points": pts}, {"id": "b", "nom": "X", "points": pts}]})
        self.assertEqual((p["pieces"][0]["zone"], "zone" in p["pieces"][1]), ("jour", False))
        apres, _ = synchro.synchroniser(p, None, "T", "plan")
        self.assertEqual(apres["pieces"][0]["zone"], "jour")


if __name__ == "__main__":
    unittest.main()
