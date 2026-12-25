import http.client
import json
import os
import socket
import tempfile
import threading
import unittest
from pathlib import Path


def port_libre():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Serveur(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        base = Path(cls.tmp.name)
        (base / "tab").mkdir()
        os.environ["OSTAL_PLAN_DONNEES"] = str(base / "plan")
        os.environ["OSTAL_TABLEAU_PROJETS"] = str(base / "tab")
        os.environ["OSTAL_SAUVEGARDE_DISQUE"] = str(base / "absent")
        from ostal_plan import serveur
        cls.port = port_libre()
        cls.srv = serveur.ThreadingHTTPServer(("127.0.0.1", cls.port), serveur.Gestionnaire)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.base = base

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.tmp.cleanup()

    def req(self, methode, chemin, corps=None, entetes=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        h = {"Content-Type": "application/json"}
        h.update(entetes or {})
        c.request(methode, chemin, body=json.dumps(corps) if corps is not None else None, headers=h)
        r = c.getresponse()
        return r.status, r.read(), dict(r.getheaders())

    def test_page_et_csp(self):
        code, corps, h = self.req("GET", "/")
        self.assertEqual(code, 200)
        self.assertIn(b"Ostal Plan", corps)
        self.assertIn("script-src 'self'", h["Content-Security-Policy"])
        self.assertEqual(self.req("GET", "/app.js")[0], 200)
        self.assertEqual(self.req("GET", "/vendor/three.module.min.js")[0], 200)
        self.assertEqual(self.req("GET", "/../serveur.py")[0], 404)

    def test_securite(self):
        plan = {"nom": "Test", "pieces": []}
        self.assertEqual(self.req("POST", "/api/plan", plan)[0], 403)                                     # sans X-Ostal
        self.assertEqual(self.req("POST", "/api/plan", plan, {"X-Ostal": "1", "Origin": "http://exemple.fr"})[0], 403)
        self.assertEqual(self.req("GET", "/api/plans", entetes={"Host": "exemple.fr"})[0], 403)

    def test_acces_par_tailscale(self):
        ts = {"Host": "pc-exemple.tail1234.ts.net:8447", "Tailscale-User-Login": "utilisateur@exemple.fr"}
        self.assertEqual(self.req("GET", "/api/plans", entetes=ts)[0], 200)
        self.assertEqual(self.req("GET", "/manifest.webmanifest", entetes=ts)[0], 200)
        # sans l'identité ajoutée par Tailscale, le nom .ts.net seul ne suffit pas
        self.assertEqual(self.req("GET", "/api/plans", entetes={"Host": "pc-exemple.tail1234.ts.net"})[0], 403)
        plan = {"nom": "Essai tel", "pieces": []}
        ok = {**ts, "X-Ostal": "1", "Origin": "https://pc-exemple.tail1234.ts.net:8447"}
        self.assertEqual(self.req("POST", "/api/plan", plan, ok)[0], 200)
        self.assertEqual(self.req("POST", "/api/plan", plan, {**ok, "Origin": "https://autre.tail1234.ts.net"})[0], 403)
        self.assertEqual(self.req("POST", "/api/plan", plan, {**ok, "Origin": "http://pc-exemple.tail1234.ts.net:8447"})[0], 403)

    def test_enregistrer_lire_synchroniser(self):
        plan = {"nom": "Ma maison", "pieces": [{"id": "p", "nom": "Chambre", "type": "Chambre",
                                                "points": [[0, 0], [3, 0], [3, 3], [0, 3]]}],
                "symboles": [{"id": "s", "genre": "prise", "x": 1, "y": 1}, {"id": "t", "genre": "tableau", "x": 0.2, "y": 0.2}]}
        code, corps, _ = self.req("POST", "/api/plan", plan, {"X-Ostal": "1"})
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(corps)["id"], "Ma_maison")
        code, corps, _ = self.req("GET", "/api/plan?id=Ma_maison")
        self.assertEqual(json.loads(corps)["pieces"][0]["nom"], "Chambre")
        fichier = json.loads(corps)["_fichier"]
        code, corps, _ = self.req("POST", "/api/synchro/apercu", {"plan": plan, "tableau": "Ma_maison"}, {"X-Ostal": "1"})
        r = json.loads(corps)
        self.assertFalse(r["tableau_existe"]); self.assertEqual(r["vers_tableau"], 1)
        code, corps, _ = self.req("POST", "/api/synchro/appliquer", {"plan": plan, "tableau": "Ma_maison", "_fichier": fichier}, {"X-Ostal": "1"})
        self.assertEqual(code, 200)
        projet = json.loads((self.base / "tab" / "Ma_maison.json").read_text(encoding="utf-8"))
        self.assertEqual(projet["besoins"][0]["Quantité"], 1)
        code, corps, _ = self.req("GET", "/api/tableau/projets")
        self.assertIn("Ma_maison", json.loads(corps)["projets"])

    def test_corbeille(self):
        self.assertEqual(self.req("POST", "/api/plan", {"nom": "Vieux plan", "pieces": []}, {"X-Ostal": "1"})[0], 200)
        self.assertEqual(self.req("POST", "/api/plan/corbeille", {"id": "Vieux_plan"})[0], 403)         # sans X-Ostal
        code, corps, _ = self.req("POST", "/api/plan/corbeille", {"id": "Vieux_plan"}, {"X-Ostal": "1"})
        self.assertEqual(code, 200)
        ids = [p["id"] for p in json.loads(self.req("GET", "/api/plans")[1])["plans"]]
        self.assertNotIn("Vieux_plan", ids)
        rangés = list((self.base / "plan" / "plans" / "corbeille").glob("Vieux_plan_*.json")) or \
            list((self.base / "plan").rglob("corbeille/Vieux_plan_*.json"))
        self.assertEqual(len(rangés), 1)                                                            # déplacé, pas effacé
        self.assertEqual(self.req("POST", "/api/plan/corbeille", {"id": "Vieux_plan"}, {"X-Ostal": "1"})[0], 400)
        self.assertEqual(self.req("POST", "/api/plan/corbeille", {"id": "../serveur"}, {"X-Ostal": "1"})[0], 400)


if __name__ == "__main__":
    unittest.main()


class ReglagesEtape(unittest.TestCase):
    def test_reglages_chauffage_soleil_et_volumes_gardes(self):
        from ostal_plan.stockage import valider
        p = valider({"nom": "Test", "volumes_sdb": False, "isolation": "moyenne", "climat": "tempere", "latitude": 46.5,
                     "symboles": [{"id": "s", "genre": "prise", "x": 0, "y": 0, "hauteur": 1.1}]})
        self.assertEqual((p["volumes_sdb"], p["isolation"], p["climat"], p["latitude"]), (False, "moyenne", "tempere", 46.5))
        self.assertEqual(p["symboles"][0]["hauteur"], 1.1)
        q = valider({"nom": "Test", "volumes_sdb": True, "isolation": "x", "climat": None, "latitude": 80})
        self.assertNotIn("volumes_sdb", q)
        self.assertNotIn("isolation", q)
        self.assertNotIn("latitude", q)
