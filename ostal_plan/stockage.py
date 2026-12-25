"""Plans enregistrés en JSON, avec une copie datée dans le dossier de sauvegarde (variable OSTAL_SAUVEGARDE_DISQUE)."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

from . import config

GARDER = 30
TAILLE_MAX = 25 * 1024 * 1024        # fond de plan compris


class PlanExistant(Exception):
    """Enregistrer écraserait un autre plan, ou une version plus récente : la page demande confirmation."""


def nom_fichier(nom: str) -> str:
    return re.sub(r"[^\w\- ]", "", str(nom or "")).strip().replace(" ", "_") or "plan"


def plan_vide(nom: str = "Ma maison") -> dict:
    return {"version": 2, "nom": nom, "hauteur_plafond": 2.5,
            "niveaux": [{"id": "n0", "nom": "Rez-de-chaussée", "altitude": 0.0, "hauteur": 2.5}],
            "pieces": [], "murs": [], "ouvertures": [], "symboles": [], "meubles": [], "cables": [],
            "fond": None, "toit": {"forme": "aucun", "pente": 35}, "lien_tableau": "", "sync": {}}


def lister() -> list[dict]:
    sortie = []
    for f in sorted(config.dossier_plans().glob("*.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            sortie.append({"id": f.stem, "nom": d.get("nom", f.stem), "modifie": datetime.fromtimestamp(f.stat().st_mtime).isoformat(timespec="minutes"),
                           "pieces": len(d.get("pieces") or [])})
        except (OSError, ValueError):
            continue
    return sortie


def chemin(ident: str) -> Path:
    ident = nom_fichier(ident)
    return config.dossier_plans() / f"{ident}.json"


def lire(ident: str) -> dict:
    return json.loads(chemin(ident).read_text(encoding="utf-8"))



def mettre_a_la_corbeille(ident: str) -> Path:
    """Déplace un plan dans le sous-dossier « corbeille » (rien n'est effacé ; les copies datées restent aussi sur D:)."""
    c = chemin(ident)
    if not c.is_file():
        raise ValueError("Plan introuvable.")
    dossier = config.dossier_plans() / "corbeille"
    dossier.mkdir(parents=True, exist_ok=True)
    cible = dossier / f"{c.stem}_{datetime.now():%Y-%m-%d_%H%M%S}.json"
    c.replace(cible)
    return cible

LISTES = ("pieces", "murs", "ouvertures", "symboles", "meubles", "cables")


def terrain_valide(t) -> dict | None:
    """Terrain (rectangle de la parcelle) : x, y = coin en haut à gauche, largeur et profondeur en mètres."""
    if not isinstance(t, dict):
        return None
    try:
        r = {k: round(float(t[k]), 3) for k in ("x", "y", "largeur", "profondeur")}
    except (KeyError, TypeError, ValueError):
        return None
    if not (1 <= r["largeur"] <= 2000 and 1 <= r["profondeur"] <= 2000):
        return None
    return r


def descente_valide(d) -> dict | None:
    """Descente de garage : x, y = milieu du seuil de la porte, dx, dy = direction vers l'extérieur (unitaire),
    largeur, pente (%), palier (m de plat devant la porte), bas = altitude du sous-sol (négative), virage (aucun,
    gauche ou droite en sortant du garage, à 90° juste après le plat) et rayon du virage sur l'axe."""
    if not isinstance(d, dict):
        return None
    try:
        r = {k: round(float(d[k]), 3) for k in ("x", "y", "dx", "dy", "largeur", "pente", "palier", "bas")}
    except (KeyError, TypeError, ValueError):
        return None
    n = (r["dx"] ** 2 + r["dy"] ** 2) ** 0.5
    if n < 0.5 or not (2 <= r["largeur"] <= 10 and 3 <= r["pente"] <= 30 and 0 <= r["palier"] <= 20 and -10 <= r["bas"] < 0):
        return None
    r["dx"], r["dy"] = round(r["dx"] / n, 4), round(r["dy"] / n, 4)
    r["virage"] = d.get("virage") if d.get("virage") in ("gauche", "droite") else "aucun"
    try:
        r["rayon"] = min(max(round(float(d.get("rayon", 7.5)), 2), 3.0), 30.0)
    except (TypeError, ValueError):
        r["rayon"] = 7.5
    return r


ISOLATIONS = ("rt2012", "bonne", "moyenne", "mauvaise")
CLIMATS = ("doux", "tempere", "froid")


def parois_valide(p) -> dict | None:
    """Isolation détaillée des parois : on garde seulement des textes courts et des nombres raisonnables."""
    if not isinstance(p, dict):
        return None
    def propre(d, cles):
        r = {}
        for k in cles:
            v = d.get(k)
            if isinstance(v, str) and len(v) <= 30:
                r[k] = v
            elif isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 100:
                r[k] = round(float(v), 1)
        return r
    sortie = propre(p, ("projet", "menuiseries", "porte", "ventilation", "ponts", "temperature"))
    for k, cles in (("mur", ("support", "isolant", "epaisseur", "pose")), ("toit", ("type", "isolant", "epaisseur")),
                    ("sol", ("support", "isolant", "epaisseur"))):
        if isinstance(p.get(k), dict):
            sortie[k] = propre(p[k], cles)
    return sortie


def valider(plan: dict) -> dict:
    """Garde-fous de forme et mise à niveau des anciens plans (sans étages)."""
    if not isinstance(plan, dict):
        raise ValueError("Plan illisible.")
    base = plan_vide(str(plan.get("nom") or "Ma maison")[:80])
    for k in LISTES:
        v = plan.get(k)
        base[k] = [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []
    for k in ("hauteur_plafond", "fond", "lien_tableau", "sync", "toit"):
        if k in plan and plan[k] is not None or k == "fond":
            base[k] = plan.get(k, base[k])
    try:
        base["hauteur_plafond"] = min(max(float(base["hauteur_plafond"]), 2.0), 5.0)
    except (TypeError, ValueError):
        base["hauteur_plafond"] = 2.5
    niveaux = [n for n in plan.get("niveaux") or [] if isinstance(n, dict) and n.get("id")]
    if not niveaux:
        niveaux = [{"id": "n0", "nom": "Rez-de-chaussée", "altitude": 0.0, "hauteur": base["hauteur_plafond"]}]
    for n in niveaux:
        n["nom"] = str(n.get("nom") or "Niveau")[:40]
        try:
            n["altitude"] = float(n.get("altitude") or 0)
            n["hauteur"] = min(max(float(n.get("hauteur") or base["hauteur_plafond"]), 1.8), 6.0)
        except (TypeError, ValueError):
            n["altitude"], n["hauteur"] = 0.0, base["hauteur_plafond"]
    base["niveaux"] = niveaux
    ids = {n["id"] for n in niveaux}
    for k in LISTES:
        for x in base[k]:
            if x.get("niveau") not in ids:
                x["niveau"] = niveaux[0]["id"]
    base["accessible"] = bool(plan.get("accessible", False))
    if plan.get("volumes_sdb") is False:                  # volumes de la salle de bain : affichés sauf si on les a décochés
        base["volumes_sdb"] = False
    if plan.get("isolation") in ISOLATIONS:
        base["isolation"] = plan["isolation"]
    if plan.get("climat") in CLIMATS:
        base["climat"] = plan["climat"]
    try:
        latitude = float(plan.get("latitude"))
        if 41 <= latitude <= 52:
            base["latitude"] = latitude
    except (TypeError, ValueError):
        pass
    parois = parois_valide(plan.get("parois"))
    if parois is not None:
        base["parois"] = parois
    base["terrain"] = terrain_valide(plan.get("terrain"))
    base["descente"] = descente_valide(plan.get("descente"))
    if not isinstance(base["toit"], dict):
        base["toit"] = {"forme": "aucun", "pente": 35}
    return base


def copies_datees(dossier: Path, ident: str) -> list[Path]:
    """Copies « ident_AAAA-MM-JJ_HHMMSS.json » de ce nom exact, de la plus ancienne à la plus récente.
    « Ma_maison » ne doit pas ramasser les copies de « Ma_maison_plain-pied »."""
    motif = re.compile(re.escape(ident) + r"_\d{4}-\d{2}-\d{2}_\d{6}\.json")
    return sorted(f for f in dossier.iterdir() if motif.fullmatch(f.name))


def copier_sur_disque(ident: str, texte: str, nom_dossier: str = config.NOM_SAUVEGARDE) -> tuple[Path | None, str]:
    """Copie datée sur le disque de sauvegarde ; renvoie (copie ou None, alerte à montrer ou texte vide)."""
    if not config.sauvegarde_prevue():
        return None, ""
    dossier = config.dossier_sauvegardes(nom_dossier)
    if dossier is None:
        return None, "disque de sauvegarde absent, aucune copie datée n'a été faite"
    try:
        dossier.mkdir(parents=True, exist_ok=True)
        copie = dossier / f"{ident}_{datetime.now():%Y-%m-%d_%H%M%S}.json"
        tmp = copie.with_suffix(".tmp")
        tmp.write_text(texte, encoding="utf-8")
        tmp.replace(copie)
    except OSError:
        return None, "copie impossible sur le disque de sauvegarde (plein ou débranché ?)"
    try:
        for vieux in copies_datees(dossier, ident)[:-GARDER]:
            vieux.unlink(missing_ok=True)
    except OSError:
        pass                                # la copie du jour est faite ; le ménage attendra la prochaine fois
    return copie, ""


def signature(ident: str) -> str | None:
    """Empreinte du plan enregistré sous ce nom (None s'il n'existe pas) : dit s'il a changé depuis son ouverture."""
    try:
        return hashlib.sha256(chemin(ident).read_bytes()).hexdigest()[:16]
    except FileNotFoundError:
        return None


def verifier_ecrasement(nom: str, ouvert) -> None:
    """Refuse d'écraser sans accord un plan que la page n'a pas ouvert, ou qui a changé depuis son ouverture.
    ``ouvert`` = {id, signature, ecraser}, donné par la page."""
    ouvert = ouvert if isinstance(ouvert, dict) else {}
    ident = nom_fichier(nom)
    actuelle = signature(ident)
    if actuelle is None or ouvert.get("ecraser") is True:
        return
    if ouvert.get("id") != ident:
        raise PlanExistant(f"Un autre plan s'appelle déjà « {nom} ».")
    if ouvert.get("signature") != actuelle:
        raise PlanExistant(f"Le plan « {nom} » a été enregistré ailleurs depuis que tu l'as ouvert (autre onglet ou téléphone).")


def enregistrer(plan: dict) -> tuple[str, Path | None, str]:
    """Écrit le plan ; renvoie (identifiant, copie datée ou None, alerte de sauvegarde ou texte vide)."""
    plan = valider(plan)
    texte = json.dumps(plan, ensure_ascii=False, indent=1)
    if len(texte.encode("utf-8")) > TAILLE_MAX:
        raise ValueError("Plan trop volumineux (fond de plan trop lourd ?).")
    ident = nom_fichier(plan["nom"])
    c = chemin(ident)
    tmp = c.with_suffix(".tmp")
    tmp.write_text(texte, encoding="utf-8")
    tmp.replace(c)
    copie, alerte = copier_sur_disque(ident, texte)
    return ident, copie, alerte
