"""Emplacements et réglages d'Ostal Plan."""
from __future__ import annotations

import os
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
PORT = 5260
NOM_SAUVEGARDE = "Ostal-Plan"
NOM_SAUVEGARDE_TABLEAU = "Ostal-Tableau"


def dossier_plans() -> Path:
    d = Path(os.environ.get("OSTAL_PLAN_DONNEES") or RACINE / "donnees") / "plans"
    d.mkdir(parents=True, exist_ok=True)
    return d


def dossier_sauvegardes(nom: str = NOM_SAUVEGARDE) -> Path | None:
    """Copies datées : seulement si la variable OSTAL_SAUVEGARDE_DISQUE donne un dossier existant."""
    racine = os.environ.get("OSTAL_SAUVEGARDE_DISQUE")
    if not racine:
        return None
    base = Path(racine)
    return base / nom if base.exists() else None


def sauvegarde_prevue() -> bool:
    """Une copie datée est attendue seulement si la variable OSTAL_SAUVEGARDE_DISQUE est réglée."""
    return bool(os.environ.get("OSTAL_SAUVEGARDE_DISQUE"))


def dossier_projets_tableau() -> Path | None:
    """Projets d'Ostal Tableau : variable OSTAL_TABLEAU_PROJETS, sinon …\\ostal-tableau\\projets à côté d'Ostal Plan."""
    env = os.environ.get("OSTAL_TABLEAU_PROJETS")
    d = Path(env) if env else RACINE.parent / "ostal-tableau" / "projets"
    return d if d.is_dir() else None
