import json
import math
import unittest
from pathlib import Path

from ostal_plan import synchro
from ostal_plan.geometrie import aire, dans, longueur_cable


def plan_base():
    return {"nom": "Maison", "hauteur_plafond": 2.5, "murs": [], "ouvertures": [], "sync": {},
            "pieces": [{"id": "p1", "nom": "Chambre 1", "type": "Chambre", "points": [[0, 0], [4, 0], [4, 3], [0, 3]]},
                       {"id": "p2", "nom": "Séjour", "type": "Séjour", "points": [[4, 0], [10, 0], [10, 5], [4, 5]]}],
            "symboles": [{"id": "t", "genre": "tableau", "x": 9.8, "y": 4.8},
                         {"id": "a", "genre": "prise", "x": 0.2, "y": 1},
                         {"id": "b", "genre": "prise", "x": 3.8, "y": 1},
                         {"id": "c", "genre": "prise", "x": 2, "y": 2.8},
                         {"id": "d", "genre": "lumiere", "x": 2, "y": 1.5},
                         {"id": "e", "genre": "radiateur", "x": 2, "y": 0.2, "puissance": 1000},
                         {"id": "f", "genre": "rj45", "x": 5, "y": 1}, {"id": "g", "genre": "rj45", "x": 5.3, "y": 1}]}


class Geometrie(unittest.TestCase):
    def test_bases(self):
        self.assertEqual(aire([(0, 0), (4, 0), (4, 3), (0, 3)]), 12)
        self.assertTrue(dans((1, 1), [(0, 0), (4, 0), (4, 3), (0, 3)]))
        self.assertFalse(dans((5, 1), [(0, 0), (4, 0), (4, 3), (0, 3)]))
        self.assertEqual(longueur_cable((0, 0), [(3, 4)], 2.5), 11)   # (7 × 1,15) + 2,5 = 10,55 → 11


class Synchro(unittest.TestCase):
    def test_premiere_synchro_plan_vers_tableau(self):
        plan, projet = synchro.synchroniser(plan_base(), None, "Maison")
        b = {(r["Pièce"], r["Appareil"]): r for r in projet["besoins"]}
        self.assertEqual(b[("Chambre 1", "Prises 16 A (1,5 mm²)")]["Quantité"], 3)
        self.assertEqual(b[("Chambre 1", "Éclairage")]["Quantité"], 1)
        self.assertEqual(b[("Chambre 1", "Chauffage électrique (radiateurs)")]["Puissance (W)"], 1000)
        self.assertGreater(b[("Chambre 1", "Prises 16 A (1,5 mm²)")]["Longueur (m)"], 10)
        self.assertEqual(projet["reseau"][0]["RJ45"], 2)
        self.assertEqual(projet["reseau"][0]["Type"], "Séjour")
        surfaces = {p["Pièce"]: p["Surface (m²)"] for p in projet["pieces"]}
        self.assertEqual(surfaces, {"Chambre 1": 12.0, "Séjour": 30.0})
        self.assertTrue(plan["sync"]["elec"])
        self.assertEqual(synchro.apercu(plan, dict(projet, _id="Maison"))["changements"], [])

    def test_tableau_vers_plan_puis_suppression_sur_le_plan(self):
        plan, projet = synchro.synchroniser(plan_base(), None, "Maison")
        # dans Ostal Tableau : 2 prises de plus dans la chambre, un four ajouté en cuisine (pièce pas dessinée)
        for r in projet["besoins"]:
            if r["Appareil"] == "Prises 16 A (1,5 mm²)":
                r["Quantité"] = 5
        projet["besoins"].append({"Tableau": "Principal", "Pièce": "Cuisine", "Appareil": "Four", "Quantité": 1,
                                  "Circuit": "", "Puissance (W)": 0, "Longueur (m)": 8})
        projet["besoins"].append({"Tableau": "Principal", "Pièce": "Garage", "Appareil": "Autre appareil (calcul par puissance)",
                                  "Quantité": 1, "Circuit": "", "Puissance (W)": 2000, "Longueur (m)": 8})
        ap = synchro.apercu(plan, dict(projet, _id="Maison"))
        self.assertEqual(ap["vers_plan"], 2)
        self.assertEqual(ap["vers_tableau"], 0)
        plan2, projet2 = synchro.synchroniser(plan, projet, "Maison")
        a_placer = [s for s in plan2["symboles"] if s.get("a_placer")]
        self.assertEqual(sorted(s["genre"] for s in a_placer), ["four", "prise", "prise"])
        four = next(s for s in a_placer if s["genre"] == "four")
        self.assertLess(four["x"], 0)                                     # pièce absente : rangé à gauche
        self.assertTrue(any(r["Appareil"].startswith("Autre") for r in projet2["besoins"]))   # non géré : conservé
        # sur le plan : on supprime une prise de la chambre → Ostal Tableau passe à 4
        plan2["symboles"] = [s for s in plan2["symboles"] if s["id"] != "a"]
        plan3, projet3 = synchro.synchroniser(plan2, projet2, "Maison")
        q = next(r for r in projet3["besoins"] if r["Appareil"] == "Prises 16 A (1,5 mm²)")["Quantité"]
        self.assertEqual(q, 4)

    def test_conflit_et_priorite(self):
        plan, projet = synchro.synchroniser(plan_base(), None, "Maison")
        plan["symboles"].append({"id": "z", "genre": "prise", "x": 1, "y": 1})          # plan : 4 prises
        for r in projet["besoins"]:
            if r["Appareil"] == "Prises 16 A (1,5 mm²)":
                r["Quantité"] = 6                                                   # tableau : 6
        ap = synchro.apercu(plan, dict(projet, _id="Maison"))
        self.assertEqual(ap["conflits"], 1)
        _, p_plan = synchro.synchroniser(plan, projet, "Maison", "plan")
        _, p_tab = synchro.synchroniser(plan, projet, "Maison", "tableau")
        q = lambda p: next(r for r in p["besoins"] if r["Appareil"] == "Prises 16 A (1,5 mm²)")["Quantité"]
        self.assertEqual((q(p_plan), q(p_tab)), (4, 6))

    def test_circuit_et_specialises(self):
        plan = plan_base()
        for s in plan["symboles"]:
            if s["genre"] == "prise":
                s["circuit"] = "Prises chambres"
        plan["symboles"] += [{"id": "o1", "genre": "four", "x": 6, "y": 2}, {"id": "o2", "genre": "four", "x": 7, "y": 2}]
        _, projet = synchro.synchroniser(plan, None, "Maison")
        self.assertEqual(sum(1 for r in projet["besoins"] if r["Appareil"] == "Four"), 2)
        r = next(r for r in projet["besoins"] if r["Appareil"] == "Prises 16 A (1,5 mm²)")
        self.assertEqual(r["Circuit"], "Prises chambres")

    def test_fichiers_et_copie(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            d = Path(t)
            (d / "Maison.json").write_text(json.dumps({"nom": "Maison", "besoins": []}), encoding="utf-8")
            copie = synchro.ecrire_projet_tableau(d, "Maison", {"nom": "Maison", "besoins": [{"x": 1}]})
            self.assertTrue(copie and copie.exists())
            self.assertEqual(synchro.lire_projet_tableau(d, "Maison")["besoins"], [{"x": 1}])

    def test_noms_identiques_a_ostal_tableau(self):
        regles = Path(__file__).resolve().parents[2] / "ostal-tableau" / "tableau" / "regles.json"
        if not regles.exists():
            self.skipTest("Ostal Tableau absent")
        noms = {v["nom"] for v in json.loads(regles.read_text(encoding="utf-8"))["appareils"].values()}
        for c in synchro.CATALOGUE:
            if c.get("appareil"):
                self.assertIn(c["appareil"], noms)


if __name__ == "__main__":
    unittest.main()


class Etages(unittest.TestCase):
    def plan(self):
        p = plan_base()
        p["niveaux"] = [{"id": "n0", "nom": "Rez-de-chaussée", "altitude": 0, "hauteur": 2.5},
                        {"id": "n1", "nom": "Étage", "altitude": 2.7, "hauteur": 2.4}]
        for x in p["pieces"] + p["symboles"]:
            x["niveau"] = "n0"
        p["pieces"].append({"id": "p3", "nom": "Chambre étage", "type": "Chambre", "niveau": "n1",
                            "points": [[0, 0], [4, 0], [4, 3], [0, 3]]})
        p["symboles"].append({"id": "h", "genre": "prise", "x": 1, "y": 1, "niveau": "n1"})
        return p

    def test_piece_du_bon_niveau_et_longueur_avec_etage(self):
        _, projet = synchro.synchroniser(self.plan(), None, "Maison")
        b = {(r["Pièce"], r["Appareil"]): r for r in projet["besoins"]}
        self.assertEqual(b[("Chambre 1", "Prises 16 A (1,5 mm²)")]["Quantité"], 3)
        self.assertEqual(b[("Chambre étage", "Prises 16 A (1,5 mm²)")]["Quantité"], 1)
        rdc = b[("Chambre 1", "Prises 16 A (1,5 mm²)")]["Longueur (m)"]
        etage = b[("Chambre étage", "Prises 16 A (1,5 mm²)")]["Longueur (m)"]
        plan = self.plan()
        meme_point_rdc = synchro.longueur_chainee(synchro.repere(plan, "tableau"), [(1.0, 1.0, 0.3)], plan)
        self.assertGreater(etage, meme_point_rdc)  # même position au sol, mais 2,7 m d'étage en plus
        self.assertGreater(rdc, meme_point_rdc)    # 3 prises reliées l'une à l'autre : plus long qu'une seule

    def test_cable_dessine(self):
        p = self.plan()
        p["cables"] = [{"id": "c1", "niveau": "n0", "points": [[9.8, 4.8], [9.8, 0.5], [3.8, 0.5]],
                        "cible": {"type": "symbole", "id": "e"}}]           # vers le radiateur
        _, projet = synchro.synchroniser(p, None, "Maison")
        r = next(r for r in projet["besoins"] if r["Appareil"] == "Chauffage électrique (radiateurs)")
        # chemin 4,3 + 6 = 10,3 ; montée 2,5 - 1,4 = 1,1 ; descente 2,5 - 0,4 = 2,1 ; +0,5 → 14
        self.assertEqual(r["Longueur (m)"], 14)

    def test_cable_par_circuit(self):
        p = self.plan()
        for s in p["symboles"]:
            if s["genre"] == "prise" and s["niveau"] == "n0":
                s["circuit"] = "Prises chambre"
        p["cables"] = [{"id": "c2", "niveau": "n0", "points": [[9.8, 4.8], [0.2, 4.8], [0.2, 1]],
                        "cible": {"type": "circuit", "nom": "prises chambre"}}]
        _, projet = synchro.synchroniser(p, None, "Maison")
        r = next(r for r in projet["besoins"] if r.get("Circuit") == "Prises chambre")
        self.assertEqual(r["Longueur (m)"], math.ceil(9.6 + 3.8 + 1.1 + 2.2 + 0.5))

    def test_valider_met_a_niveau(self):
        from ostal_plan import stockage
        v = stockage.valider({"nom": "Vieux", "pieces": [{"id": "a", "nom": "X", "points": [[0, 0], [1, 0], [1, 1]]}]})
        self.assertEqual(v["niveaux"][0]["id"], "n0")
        self.assertEqual(v["pieces"][0]["niveau"], "n0")
        self.assertEqual(v["meubles"], [])


def test_trappe_est_un_repere_non_synchronise():
    from ostal_plan import synchro
    assert synchro.PAR_GENRE["trappe"]["famille"] == "repere"
    plan = {"niveaux": [{"id": "n0", "nom": "RDC", "altitude": 0, "hauteur": 2.5}],
            "pieces": [{"id": "p", "nom": "Couloir", "type": "Entrée / couloir", "points": [[0, 0], [4, 0], [4, 2], [0, 2]], "niveau": "n0"}],
            "symboles": [{"id": "t", "genre": "trappe", "x": 1, "y": 1, "niveau": "n0", "largeur": 0.7, "longueur": 1.2}]}
    elec, reseau, _, _ = synchro.compter_plan(plan)
    assert not elec and not reseau


def test_renommer_une_piece_dans_le_plan_la_renomme_dans_ostal_tableau():
    from ostal_plan import synchro
    plan = {"niveaux": [{"id": "n0", "nom": "RDC", "altitude": 0, "hauteur": 2.5}],
            "pieces": [{"id": "pc1", "nom": "Chambre 1", "type": "Chambre", "points": [[0, 0], [4, 0], [4, 3], [0, 3]], "niveau": "n0"}],
            "symboles": [{"id": f"s{i}", "genre": "prise", "x": 1 + i * 0.5, "y": 0.2, "niveau": "n0", "circuit": ""} for i in range(3)]}
    plan, projet = synchro.synchroniser(plan, None, "Essai")
    assert [r["Pièce"] for r in projet["pieces"]] == ["Chambre 1"]
    plan["pieces"][0]["nom"] = "Chambre Emma"
    ap = synchro.apercu(plan, dict(projet, _id="Essai"))
    assert ap["changements"] == []                      # simple renommage : rien à ajouter ni retirer
    plan2, projet2 = synchro.synchroniser(plan, projet, "Essai")
    assert [r["Pièce"] for r in projet2["pieces"]] == ["Chambre Emma"]
    assert {r["Pièce"] for r in projet2["besoins"]} == {"Chambre Emma"}
    assert not any(s.get("a_placer") for s in plan2["symboles"])
    assert plan2["sync"]["noms"] == {"pc1": "Chambre Emma"}


def test_longueur_de_l_eclairage_par_l_araignee_des_combles():
    from ostal_plan import synchro
    niveaux = [{"id": "ss", "nom": "Sous-sol", "altitude": -2.7, "hauteur": 2.5},
               {"id": "n0", "nom": "RDC", "altitude": 0, "hauteur": 2.5},
               {"id": "cb", "nom": "Combles", "altitude": 2.7, "hauteur": 2.5}]
    pieces = [{"id": "p1", "nom": "Chambre", "type": "Chambre", "points": [[10, 0], [14, 0], [14, 4], [10, 4]], "niveau": "n0"},
              {"id": "p2", "nom": "Local", "type": "Autre", "points": [[0, 0], [2, 0], [2, 2], [0, 2]], "niveau": "ss"}]
    symboles = [{"id": "t", "genre": "tableau", "x": 1, "y": 1, "niveau": "ss"},
                {"id": "a", "genre": "araignee", "x": 12, "y": 2, "niveau": "cb", "circuit": "Éclairage nuit"},
                {"id": "l", "genre": "lumiere", "x": 12, "y": 2, "niveau": "n0", "circuit": "Éclairage nuit"},
                {"id": "e", "genre": "eau", "x": 11, "y": 1, "niveau": "n0"}]
    plan = {"niveaux": niveaux, "pieces": pieces, "symboles": symboles}
    elec, reseau, pos, _ = synchro.compter_plan(plan)
    assert len(elec) == 1 and not reseau                      # la plomberie ne part pas vers Ostal Tableau
    k = next(iter(elec))
    ara = synchro.araignee_du_circuit(plan, "éclairage NUIT")
    assert ara[:2] == (12.0, 2.0) and abs(ara[2] - 2.8) < 1e-9
    # tableau (1, 1, -1.3) → araignée : 12 m en L × 1,15 + 4,1 m de montée ; puis 0,35 m de descente
    assert synchro.longueur_par_araignee(synchro.repere(plan, "tableau"), ara, pos[k], plan) == 19
    _, projet = synchro.synchroniser(plan, None, "Essai")
    assert projet["besoins"][0]["Longueur (m)"] == 20          # + 50 cm dans le tableau et 30 cm dans la boîte
    assert projet["boites_derivation"] == [{"Circuit": "Éclairage nuit", "Points": 1}]


def test_boites_de_derivation_pour_ostal_tableau():
    from ostal_plan.synchro import boites_derivation
    plan = {"symboles": [{"genre": "araignee", "circuit": "Éclairage nuit"}, {"genre": "araignee", "circuit": " "},
                         {"genre": "lumiere", "circuit": "éclairage  nuit"}, {"genre": "spot", "circuit": "Éclairage nuit"},
                         {"genre": "interrupteur", "circuit": "Éclairage nuit"},
                         {"genre": "lumiere", "circuit": "Éclairage nuit", "a_placer": True},
                         {"genre": "lumiere", "circuit": "Éclairage jour"}]}
    assert boites_derivation(plan) == [{"Circuit": "Éclairage nuit", "Points": 2}]
    assert boites_derivation({}) == []


def test_camera_exterieure_arrive_avec_le_type_exterieur():
    from ostal_plan import synchro
    plan = {"niveaux": [{"id": "n0", "nom": "RDC", "altitude": 0, "hauteur": 2.5}],
            "pieces": [{"id": "p", "nom": "Séjour", "type": "Séjour", "points": [[0, 0], [4, 0], [4, 4], [0, 4]], "niveau": "n0"}],
            "symboles": [{"id": "c", "genre": "poe", "x": -1, "y": -1, "niveau": "n0"}]}
    _, projet = synchro.synchroniser(plan, None, "Essai")
    assert projet["reseau"] == [{"Pièce": "Extérieur", "Type": "Extérieur", "RJ45": 0, "TV": 0, "PoE": 1, "Longueur (m)": 15}]


def test_aspiration_centralisee_seule_la_centrale_va_dans_ostal_tableau():
    plan = plan_base()
    plan["symboles"] += [{"id": "asp", "genre": "centrale_aspi", "x": 9, "y": 4},
                         {"id": "p1", "genre": "prise_aspi", "x": 2, "y": 0.2},
                         {"id": "p2", "genre": "prise_aspi", "x": 6, "y": 2},
                         {"id": "pl", "genre": "plinthe_aspi", "x": 7, "y": 4.9},
                         {"id": "rj", "genre": "rejet_aspi", "x": 10, "y": 4}]
    _, projet = synchro.synchroniser(plan, None, "Maison")
    appareils = [(r["Pièce"], r["Appareil"], r["Quantité"]) for r in projet["besoins"]]
    assert ("Séjour", "Aspiration centralisée", 1) in appareils
    assert not any("aspiration" in a.lower() and a != "Aspiration centralisée" for _, a, _ in appareils)
    assert {synchro.PAR_GENRE[g]["famille"] for g in ("prise_aspi", "plinthe_aspi", "rejet_aspi")} == {"aspiration"}


def test_solaire_seul_l_onduleur_va_dans_ostal_tableau():
    plan = plan_base()
    plan["symboles"] += [{"id": "ond", "genre": "onduleur_pv", "x": 9.5, "y": 4.5},
                         {"id": "pv", "genre": "champ_pv", "x": 5, "y": 2, "largeur": 5.16, "longueur": 5.65, "angle": 180, "wc": 400},
                         {"id": "rt", "genre": "routeur_pv", "x": 9.6, "y": 4.6},
                         {"id": "nd", "genre": "nord", "x": -1, "y": -1, "angle": 180}]
    _, projet = synchro.synchroniser(plan, None, "Maison")
    appareils = {r["Appareil"] for r in projet["besoins"]}
    assert "Onduleur photovoltaïque" in appareils
    assert synchro.PAR_GENRE["champ_pv"]["famille"] == "solaire" and synchro.PAR_GENRE["nord"]["famille"] == "repere"
    elec, reseau, _, _ = synchro.compter_plan({"symboles": [s for s in plan["symboles"] if s["id"] in ("pv", "rt", "nd")],
                                               "pieces": plan["pieces"]})
    assert not elec and not reseau


def test_portail_motorise_dehors_va_dans_ostal_tableau():
    plan = plan_base()
    plan["symboles"].append({"id": "pt", "genre": "portail", "x": -12, "y": 2})
    _, projet = synchro.synchroniser(plan, None, "Maison")
    assert any(r["Appareil"] == "Portail motorisé" for r in projet["besoins"])


def test_longueur_point_par_point_et_circuit_sur_plusieurs_pieces():
    from ostal_plan import synchro
    plan = plan_base()
    t = synchro.repere(plan, "tableau")
    un = synchro.longueur_chainee(t, [(0.2, 1.0, 0.3)], plan)
    quatre = synchro.longueur_chainee(t, [(0.2, 1.0, 0.3), (3.8, 1.0, 0.3), (2.0, 2.8, 0.3), (0.2, 2.8, 0.3)], plan)
    assert quatre >= un + 4                                    # le tour de la pièce compte, pas seulement la plus loin
    # un circuit nommé « Prises nuit » dans deux pièces : chaque ligne reçoit la longueur de tout le circuit
    for s in plan["symboles"]:
        if s["genre"] == "prise":
            s["circuit"] = "Prises nuit"
    plan["symboles"].append({"id": "z", "genre": "prise", "x": 9, "y": 4, "circuit": "Prises nuit"})
    _, projet = synchro.synchroniser(plan, None, "Maison")
    longueurs = {r["Pièce"]: r["Longueur (m)"] for r in projet["besoins"] if r["Circuit"] == "Prises nuit"}
    assert longueurs["Chambre 1"] == longueurs["Séjour"] > un


def test_terrain_garde_par_la_validation():
    from ostal_plan import stockage
    p = stockage.valider({"nom": "M", "terrain": {"x": -12, "y": -8, "largeur": 30, "profondeur": "25.5"}})
    assert p["terrain"] == {"x": -12.0, "y": -8.0, "largeur": 30.0, "profondeur": 25.5}
    assert stockage.valider({"nom": "M", "terrain": {"x": 0, "y": 0, "largeur": 0, "profondeur": 10}})["terrain"] is None
    assert stockage.valider({"nom": "M"})["terrain"] is None


def test_ecarts_de_longueur_montres_dans_l_apercu():
    from ostal_plan import synchro
    plan, projet = synchro.synchroniser(plan_base(), None, "Maison")
    vieux = json.loads(json.dumps(projet))
    for r in vieux["besoins"]:
        r["Longueur (m)"] = 3
    _, nouveau = synchro.synchroniser(plan, vieux, "Maison")
    ecarts = synchro.ecarts_longueurs(vieux, nouveau)
    assert ecarts and all(e["avant"] == 3 and e["apres"] > 3 for e in ecarts)
    assert synchro.ecarts_longueurs(nouveau, nouveau) == []


def test_serveur_va_dans_ostal_tableau():
    plan = plan_base()
    plan["symboles"].append({"id": "srv", "genre": "serveur", "x": 9.5, "y": 4.5})
    _, projet = synchro.synchroniser(plan, None, "Maison")
    assert any(r["Appareil"] == "Serveur informatique (NAS) + onduleur" for r in projet["besoins"])


def test_tableau_divisionnaire_du_niveau():
    from ostal_plan import synchro
    plan = plan_base()
    plan["symboles"].append({"id": "td", "genre": "tableau_div", "x": 2.0, "y": 2.0, "nom": "RDC"})
    _, sans = synchro.synchroniser(plan_base(), None, "Maison")
    _, avec = synchro.synchroniser(plan, None, "Maison")
    assert avec["divisionnaires"] and avec["divisionnaires"][0]["Nom"] == "RDC" and avec["divisionnaires"][0]["Distance (m)"] > 0
    lignes = [r for r in avec["besoins"] if r["Pièce"] == "Chambre 1"]
    assert {r["Appareil"]: r["Tableau"] for r in lignes} == {"Prises 16 A (1,5 mm²)": "RDC", "Éclairage": "RDC",
                                                            "Chauffage électrique (radiateurs)": "Principal"}  # gros appareil
    lg = lambda p, piece: max(r["Longueur (m)"] for r in p["besoins"] if r["Pièce"] == piece and r["Appareil"] == "Éclairage")
    assert lg(avec, "Chambre 1") < lg(sans, "Chambre 1")       # plus près : câble plus court


def test_descente_garde_par_la_validation():
    """Descente de garage : nombres arrondis, direction remise à l'unité, valeurs folles refusées."""
    from ostal_plan import stockage
    d = {"x": 0, "y": "3", "dx": -2, "dy": 0, "largeur": 3.5, "pente": 15, "palier": 5, "bas": -2.7}
    assert stockage.valider({"nom": "M", "descente": d})["descente"] == {
        "x": 0.0, "y": 3.0, "dx": -1.0, "dy": 0.0, "largeur": 3.5, "pente": 15.0, "palier": 5.0, "bas": -2.7,
        "virage": "aucun", "rayon": 7.5}
    v = stockage.valider({"nom": "M", "descente": {**d, "virage": "gauche", "rayon": "8"}})["descente"]
    assert (v["virage"], v["rayon"]) == ("gauche", 8.0)
    assert stockage.valider({"nom": "M", "descente": {**d, "virage": "travers"}})["descente"]["virage"] == "aucun"
    assert stockage.valider({"nom": "M", "descente": {**d, "pente": 60}})["descente"] is None
    assert stockage.valider({"nom": "M", "descente": {**d, "bas": 0}})["descente"] is None
    assert stockage.valider({"nom": "M"})["descente"] is None


def test_tableau_divisionnaire_d_un_batiment_separe():
    from ostal_plan import synchro
    plan = plan_base()
    plan["pieces"].append({"id": "p3", "nom": "Atelier", "type": "Garage / atelier", "points": [[20, 0], [26, 0], [26, 6], [20, 6]]})
    plan["symboles"] += [{"id": "td", "genre": "tableau_div", "x": 20.2, "y": 1.0, "nom": "Atelier"},
                         {"id": "pa", "genre": "prise", "x": 21, "y": 0.2}, {"id": "pb", "genre": "prise", "x": 23, "y": 0.2},
                         {"id": "la", "genre": "lumiere", "x": 23, "y": 3}, {"id": "pf", "genre": "prise20", "x": 25.8, "y": 3}]
    _, projet = synchro.synchroniser(plan, None, "Maison")
    assert projet["divisionnaires"][0]["Nom"] == "Atelier" and projet["divisionnaires"][0]["Distance (m)"] >= 10
    tab = {(r["Pièce"], r["Appareil"]): r["Tableau"] for r in projet["besoins"]}
    assert {v for (pc, _), v in tab.items() if pc == "Atelier"} == {"Atelier"}        # gros appareil compris
    assert {v for (pc, _), v in tab.items() if pc in ("Chambre 1", "Séjour")} == {"Principal"}   # la maison ne bouge pas
    assert synchro.batiments(plan, synchro._niveau(plan["pieces"][0], plan)) == [(0, 0, 10, 5), (20, 0, 26, 6)]



def test_divisionnaire_d_un_atelier_haut_de_plafond():
    """Atelier à 4 m sous plafond : ses lumières restent sur le divisionnaire de l'atelier (bug réel, déc. 2026)."""
    from ostal_plan import synchro
    plan = plan_base()
    plan["pieces"].append({"id": "p3", "nom": "Atelier", "type": "Garage / atelier", "hauteur": 4.0,
                           "points": [[20, 0], [26, 0], [26, 6], [20, 6]]})
    plan["symboles"] += [{"id": "td", "genre": "tableau_div", "x": 20.2, "y": 1.0, "nom": "Annexe"},
                         {"id": "la", "genre": "lumiere", "x": 23, "y": 3, "circuit": "Éclairage atelier"},
                         {"id": "lb", "genre": "lumiere", "x": 24, "y": 3, "circuit": "Éclairage atelier"}]
    _, projet = synchro.synchroniser(plan, None, "Maison")
    ligne = next(r for r in projet["besoins"] if r["Circuit"] == "Éclairage atelier")
    assert ligne["Tableau"] == "Annexe" and ligne["Longueur (m)"] < 20


def test_reseau_d_un_batiment_separe_coche():
    from ostal_plan import synchro
    plan = plan_base()
    plan["pieces"].append({"id": "p3", "nom": "Atelier", "type": "Garage / atelier", "points": [[20, 0], [26, 0], [26, 6], [20, 6]]})
    plan["symboles"] += [{"id": "cc", "genre": "coffret_com", "x": 1.0, "y": 1.0},
                         {"id": "ra", "genre": "rj45", "x": 22, "y": 0.2}, {"id": "rs", "genre": "rj45", "x": 2, "y": 0.2}]
    _, projet = synchro.synchroniser(plan, None, "Maison")
    sep = {r["Pièce"]: r.get("Bâtiment séparé") for r in projet["reseau"]}
    assert sep["Atelier"] is True
    assert all(v is False for k, v in sep.items() if k != "Atelier")
