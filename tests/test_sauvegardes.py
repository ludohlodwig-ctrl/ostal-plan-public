"""Copies datées, plan de même nom, alerte quand la copie manque."""
import http.client
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from ostal_plan import config, serveur, stockage, synchro

X = {"X-Ostal": "1", "Content-Type": "application/json"}


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.disque = self.base / "disque"
        self.disque.mkdir()
        self.tableau = self.base / "tableau"
        self.tableau.mkdir()
        env = mock.patch.dict(os.environ, {"OSTAL_PLAN_DONNEES": str(self.base / "plan"),
                                           "OSTAL_TABLEAU_PROJETS": str(self.tableau),
                                           "OSTAL_SAUVEGARDE_DISQUE": str(self.disque)})
        env.start()
        self.addCleanup(env.stop)


class Copies(Base):
    def remplir(self, dossier, nom, nombre):
        dossier.mkdir(parents=True, exist_ok=True)
        for i in range(nombre):
            (dossier / f"{nom}_2026-01-{1 + i // 20:02d}_{100000 + i}.json").write_text("{}", encoding="utf-8")

    def test_un_nom_court_ne_touche_pas_aux_noms_plus_longs(self):
        d = self.disque / "Ostal-Plan"
        self.remplir(d, "Ma_maison", 29)
        self.remplir(d, "Ma_maison_plain-pied", 28)
        self.remplir(d, "Ma_maison_plain-pied_variante", 3)
        _, copie, alerte = stockage.enregistrer(stockage.plan_vide("Ma maison"))
        self.assertTrue(copie.exists())
        self.assertEqual(alerte, "")
        self.assertEqual([len(stockage.copies_datees(d, n)) for n in
                          ("Ma_maison", "Ma_maison_plain-pied", "Ma_maison_plain-pied_variante")], [30, 28, 3])

    def test_trente_copies_gardees_les_plus_recentes(self):
        d = self.disque / "Ostal-Plan"
        self.remplir(d, "Ma_maison", 34)
        _, copie, _ = stockage.enregistrer(stockage.plan_vide("Ma maison"))
        restantes = stockage.copies_datees(d, "Ma_maison")
        self.assertEqual(len(restantes), 30)
        self.assertEqual(restantes[-1], copie)
        self.assertEqual(restantes[0].name, "Ma_maison_2026-01-01_100005.json")

    def test_avant_synchro_ne_melange_pas_les_noms(self):
        d = self.tableau / "_avant_synchro"
        self.remplir(d, "Maison", 10)
        self.remplir(d, "Maison_bis", 10)
        (self.tableau / "Maison.json").write_text("{}", encoding="utf-8")
        copie = synchro.ecrire_projet_tableau(self.tableau, "Maison", {})
        self.assertTrue(copie.exists())
        self.assertEqual([len(stockage.copies_datees(d, n)) for n in ("Maison", "Maison_bis")], [10, 10])

    def test_alerte_si_disque_absent_ou_copie_impossible(self):
        (self.disque / "Ostal-Plan").write_text("pas un dossier", encoding="utf-8")
        ident, copie, alerte = stockage.enregistrer(stockage.plan_vide("Essai"))
        self.assertIsNone(copie)
        self.assertIn("copie impossible", alerte)
        self.assertEqual(stockage.lire(ident)["nom"], "Essai")            # le plan, lui, est bien enregistré
        with mock.patch.dict(os.environ, {"OSTAL_SAUVEGARDE_DISQUE": str(self.base / "absent")}):
            self.assertIn("absent", stockage.enregistrer(stockage.plan_vide("Essai"))[2])

    def test_pas_d_alerte_si_aucun_disque_n_est_regle(self):
        with mock.patch.dict(os.environ):
            del os.environ["OSTAL_SAUVEGARDE_DISQUE"]
            self.assertEqual(stockage.enregistrer(stockage.plan_vide("Essai"))[1:], (None, ""))


class MemeNom(Base):
    def setUp(self):
        super().setUp()
        srv = serveur.Serveur(("127.0.0.1", 0), serveur.Gestionnaire)
        self.port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)

    def req(self, methode, chemin, corps=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            c.request(methode, chemin, body=None if corps is None else json.dumps(corps), headers=X)
            r = c.getresponse()
            return r.status, json.loads(r.read())
        finally:
            c.close()

    def plan(self, piece):
        return {"nom": "Nouveau plan", "pieces": [{"id": "p", "nom": piece, "type": "Chambre",
                                                   "points": [[0, 0], [3, 0], [3, 3], [0, 3]]}]}

    def piece(self):
        return self.req("GET", "/api/plan?id=Nouveau_plan")[1]["pieces"][0]["nom"]

    def test_un_autre_plan_du_meme_nom_n_est_pas_ecrase(self):
        self.assertEqual(self.req("POST", "/api/plan", self.plan("Premier"))[0], 200)
        code, r = self.req("POST", "/api/plan", self.plan("Second"))
        self.assertEqual((code, r["existe"], self.piece()), (409, True, "Premier"))
        self.assertEqual(self.req("POST", "/api/plan", {**self.plan("Second"), "_fichier": {"ecraser": True}})[0], 200)
        self.assertEqual(self.piece(), "Second")

    def test_enregistrer_plusieurs_fois_puis_change_ailleurs(self):
        _, r = self.req("POST", "/api/plan", self.plan("A"))
        ouvert = self.req("GET", "/api/plan?id=Nouveau_plan")[1]["_fichier"]
        self.assertEqual(ouvert, {"id": r["id"], "signature": r["signature"]})
        code, r2 = self.req("POST", "/api/plan", {**self.plan("B"), "_fichier": ouvert})
        self.assertEqual(code, 200)
        self.assertEqual(self.req("POST", "/api/plan", {**self.plan("C"), "_fichier": ouvert})[0], 409)    # autre onglet
        self.assertEqual(self.piece(), "B")
        ouvert = {"id": r2["id"], "signature": r2["signature"]}
        self.assertEqual(self.req("POST", "/api/plan", {**self.plan("C"), "_fichier": ouvert})[0], 200)
        self.assertNotIn("_fichier", stockage.lire("Nouveau_plan"))

    def test_synchro_refusee_sans_rien_ecrire_puis_copiee_sur_le_disque(self):
        _, r = self.req("POST", "/api/plan", self.plan("A"))
        demande = {"plan": self.plan("B"), "tableau": "Maison"}
        self.assertEqual(self.req("POST", "/api/synchro/appliquer", demande)[0], 409)
        self.assertFalse((self.tableau / "Maison.json").exists())
        demande["_fichier"] = {"id": r["id"], "signature": r["signature"]}
        code, r = self.req("POST", "/api/synchro/appliquer", demande)
        self.assertEqual((code, r["alerte"]), (200, ""))
        copies = stockage.copies_datees(self.disque / "Ostal-Tableau", "Maison")
        self.assertEqual(len(copies), 1)
        self.assertEqual(copies[0].read_bytes(), (self.tableau / "Maison.json").read_bytes())
        self.assertEqual(r["signature"], stockage.signature("Nouveau_plan"))
        self.assertEqual(config.dossier_sauvegardes().name, "Ostal-Plan")


if __name__ == "__main__":
    unittest.main()
