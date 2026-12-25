"""Serveur local d'Ostal Plan : la page de dessin et une petite API JSON.

- N'écoute que 127.0.0.1 ; refuse toute adresse Host non locale, sauf le nom Tailscale de ce PC (*.ts.net) quand la
  demande arrive par ``tailscale serve`` (en-tête Tailscale-User-Login, ajouté par Tailscale pour un appareil connecté
  au réseau privé) : c'est l'accès depuis le téléphone, chiffré, sans rien ouvrir sur la box.
- Toute écriture (POST) exige l'en-tête X-Ostal: 1 et l'absence d'en-tête Origin étranger
  (une autre page web ne peut pas les envoyer).
- Content-Security-Policy stricte : aucun script ni style venant d'ailleurs.
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from . import __version__, config, stockage, synchro

PAGE = Path(__file__).with_name("page")
HOTES = {"localhost", "127.0.0.1", "[::1]"}
VERROU = threading.Lock()              # une seule écriture à la fois (vérifier puis écrire)
CORPS_MAX = 30 * 1024 * 1024
CSP = ("default-src 'self'; img-src 'self' data: blob:; script-src 'self'; style-src 'self'; "
       "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/manifest+json", ".webmanifest")


class Gestionnaire(BaseHTTPRequestHandler):
    server_version = "OstalPlan/" + __version__
    protocol_version = "HTTP/1.1"          # connexions gardées ouvertes : moins de connexions pour le proxy Tailscale

    def log_message(self, *_a) -> None:
        pass

    # ---------------------------------------------------------------- outils
    def _envoyer(self, code: int, corps: bytes, type_: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", type_)
        self.send_header("Content-Length", str(len(corps)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        self.wfile.write(corps)

    def _json(self, code: int, valeur) -> None:
        self._envoyer(code, json.dumps(valeur, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _nom_hote(self) -> str:
        entete = self.headers.get("Host") or ""
        return entete.split("]")[0] + "]" if entete.startswith("[") else entete.rsplit(":", 1)[0]

    def _par_tailscale(self) -> bool:
        """Demande venue du téléphone par « tailscale serve » : nom en .ts.net et identité ajoutée par Tailscale."""
        return self._nom_hote().lower().endswith(".ts.net") and bool(self.headers.get("Tailscale-User-Login"))

    def _hote_local(self) -> bool:
        return self._nom_hote() in HOTES or self._par_tailscale()

    def _ecriture_autorisee(self) -> bool:
        origine = self.headers.get("Origin")
        if origine is not None:
            o = urlsplit(origine)
            locale = o.hostname in ("localhost", "127.0.0.1") and o.port == self.server.server_address[1]
            tailscale = self._par_tailscale() and o.scheme == "https" and (o.hostname or "") == self._nom_hote().lower()
            if not (locale or tailscale):
                return False
        return self.headers.get("X-Ostal") == "1"

    def _corps(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if n > CORPS_MAX:
            raise ValueError("Envoi trop volumineux.")
        donnees = json.loads(self.rfile.read(n) or b"{}")
        if not isinstance(donnees, dict):
            raise ValueError("Demande illisible.")
        return donnees

    # ---------------------------------------------------------------- GET
    def do_GET(self) -> None:
        if not self._hote_local():
            return self._json(403, {"erreur": "interdit"})
        url = urlsplit(self.path)
        q = parse_qs(url.query)
        try:
            if url.path == "/api/catalogue":
                return self._json(200, {"catalogue": synchro.CATALOGUE, "meubles": synchro.MEUBLES,
                                        "types_pieces": synchro.TYPES_PIECES, "version": __version__})
            if url.path == "/api/plans":
                return self._json(200, {"plans": stockage.lister(),
                                        "sauvegardes": str(config.dossier_sauvegardes() or "")})
            if url.path == "/api/plan":
                ident = (q.get("id") or [""])[0]
                if not stockage.chemin(ident).exists():
                    return self._json(404, {"erreur": "Plan introuvable."})
                plan = stockage.lire(ident)
                plan["_fichier"] = {"id": stockage.nom_fichier(ident), "signature": stockage.signature(ident)}
                return self._json(200, plan)
            if url.path == "/api/tableau/projets":
                d = config.dossier_projets_tableau()
                projets = [] if d is None else [f.stem for f in sorted(d.glob("*.json")) if f.stem != "prix_personnels"]
                return self._json(200, {"dossier": str(d or ""), "projets": projets})
        except (OSError, ValueError) as e:
            return self._json(400, {"erreur": str(e)})
        return self._statique(url.path)

    def _statique(self, chemin: str) -> None:
        if chemin in ("/", ""):
            chemin = "/index.html"
        fichier = (PAGE / chemin.lstrip("/")).resolve()
        if PAGE.resolve() not in fichier.parents or not fichier.is_file():
            return self._json(404, {"erreur": "introuvable"})
        type_ = mimetypes.guess_type(fichier.name)[0] or "application/octet-stream"
        if type_.startswith("text/") or type_ == "application/javascript":
            type_ += "; charset=utf-8"
        self._envoyer(200, fichier.read_bytes(), type_)

    # ---------------------------------------------------------------- POST
    def do_POST(self) -> None:
        if not self._hote_local() or not self._ecriture_autorisee():
            return self._json(403, {"erreur": "interdit"})
        url = urlsplit(self.path)
        try:
            corps = self._corps()
            if url.path == "/api/plan":
                with VERROU:
                    stockage.verifier_ecrasement(stockage.valider(corps)["nom"], corps.get("_fichier"))
                    ident, copie, alerte = stockage.enregistrer(corps)
                    signature = stockage.signature(ident)
                return self._json(200, {"id": ident, "signature": signature, "copie": str(copie or ""), "alerte": alerte})
            if url.path == "/api/plan/corbeille":
                cible = stockage.mettre_a_la_corbeille(str(corps.get("id") or ""))
                return self._json(200, {"corbeille": str(cible)})
            if url.path in ("/api/synchro/apercu", "/api/synchro/appliquer"):
                return self._synchro(url.path.endswith("appliquer"), corps)
        except stockage.PlanExistant as e:
            return self._json(409, {"erreur": str(e), "existe": True})
        except (ValueError, KeyError, TypeError) as e:
            return self._json(400, {"erreur": str(e)})
        except OSError as e:
            return self._json(500, {"erreur": f"Écriture impossible : {e}"})
        return self._json(404, {"erreur": "inconnu"})

    def _synchro(self, appliquer: bool, corps: dict) -> None:
        d = config.dossier_projets_tableau()
        if d is None:
            return self._json(400, {"erreur": "Dossier des projets d'Ostal Tableau introuvable "
                                              "(attendu à côté d'Ostal Plan : …\\ostal-tableau\\projets)."})
        plan = stockage.valider(corps.get("plan") or {})          # met aussi à niveau les plans sans étages
        ident = stockage.nom_fichier(corps.get("tableau") or plan["nom"])
        priorite = "tableau" if corps.get("priorite") == "tableau" else "plan"
        projet = synchro.lire_projet_tableau(d, ident)
        if not appliquer:
            r = synchro.apercu(plan, dict(projet, _id=ident) if projet else None, priorite)
            if projet:                       # longueurs de câble recalculées (elles ne changent pas les quantités)
                _, essai = synchro.synchroniser(json.loads(json.dumps(plan)), json.loads(json.dumps(projet)), ident, priorite)
                r["longueurs"] = synchro.ecarts_longueurs(projet, essai)
            r["tableau_existe"] = projet is not None
            r["tableau"] = ident
            return self._json(200, r)
        with VERROU:
            stockage.verifier_ecrasement(plan["nom"], corps.get("_fichier"))      # avant de toucher au projet de Tableau
            projet = synchro.lire_projet_tableau(d, ident)
            nouveau_plan, nouveau_projet = synchro.synchroniser(plan, projet, ident, priorite)
            copie = synchro.ecrire_projet_tableau(d, ident, nouveau_projet)
            _, alerte_tableau = stockage.copier_sur_disque(ident, (d / f"{ident}.json").read_text(encoding="utf-8"),
                                                           config.NOM_SAUVEGARDE_TABLEAU)
            ident_plan, _, alerte = stockage.enregistrer(nouveau_plan)
            signature = stockage.signature(ident_plan)
        return self._json(200, {"plan": nouveau_plan, "id": ident_plan, "signature": signature, "tableau": ident,
                                "copie_tableau": str(copie or ""), "alerte": alerte or alerte_tableau})


class Serveur(ThreadingHTTPServer):
    """File d'attente large : par Tailscale (HTTP/2), le téléphone demande tous les fichiers de la page d'un coup ;
    avec la file de 5 par défaut, Windows refusait des connexions (attente de 3 s, puis « 502 » et page vide)."""
    daemon_threads = True
    request_queue_size = 128


def servir(port: int = config.PORT) -> None:
    serveur = Serveur(("127.0.0.1", port), Gestionnaire)
    serveur.serve_forever()


def principal(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="ostal_plan.serveur")
    p.add_argument("--port", type=int, default=config.PORT)
    a = p.parse_args(argv)
    servir(a.port)
    return 0


if __name__ == "__main__":
    sys.exit(principal())
