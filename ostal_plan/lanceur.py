"""Démarre ou arrête Ostal Plan sans fenêtre, comme les autres logiciels Ostal.

    python -m ostal_plan.lanceur                     démarre (si besoin) puis ouvre le navigateur
    python -m ostal_plan.lanceur --no-browser        démarre seulement (utilisé par le portail Ostal)
    python -m ostal_plan.lanceur --stop              arrête
    --port 5260                                         port (5260 par défaut)

Le serveur tourne en arrière-plan, n'écoute que sur 127.0.0.1, et son numéro de
processus est noté dans .ostal_plan.pid pour pouvoir l'arrêter proprement.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import signal
import socket
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
FICHIER_PID = RACINE / ".ostal_plan.pid"
JOURNAL = RACINE / "journal" / "ostal-plan.log"
PORT_DEFAUT = 5260
DELAI_DEMARRAGE = 20.0
DELAI_ARRET = 10.0
WINDOWS = os.name == "nt"


def en_marche(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def _attendre(condition, delai: float) -> bool:
    fin = time.monotonic() + delai
    while time.monotonic() < fin:
        if condition():
            return True
        time.sleep(0.3)
    return condition()


def _lancer(commande: list[str]) -> subprocess.Popen:
    JOURNAL.parent.mkdir(parents=True, exist_ok=True)
    options: dict = {"cwd": str(RACINE), "stdin": subprocess.DEVNULL}
    if WINDOWS:
        options["creationflags"] = 0x08000000 | 0x00000200      # CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP
    else:
        options["start_new_session"] = True
    with JOURNAL.open("a", encoding="utf-8") as journal:
        return subprocess.Popen(commande, stdout=journal, stderr=subprocess.STDOUT, **options)


def _lire_pid() -> dict:
    try:
        d = json.loads(FICHIER_PID.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def demarrer(port: int) -> int:
    infos = _lire_pid()
    if en_marche(port):
        print(f"Ostal Plan est déjà en marche sur le port {port}.")
        return 0
    processus = _lancer([sys.executable, "-m", "ostal_plan.serveur", "--port", str(port)])
    infos.update(pid=processus.pid, port=port)
    FICHIER_PID.write_text(json.dumps(infos), encoding="utf-8")
    if not _attendre(lambda: en_marche(port) or processus.poll() is not None, DELAI_DEMARRAGE) or not en_marche(port):
        print(f"Ostal Plan n'a pas démarré (voir {JOURNAL}).", file=sys.stderr)
        return 1
    print(f"Ostal Plan démarré sur http://localhost:{port}")
    return 0


def pids_dans_netstat(sortie: str, port: int) -> list[int]:
    """Processus qui écoutent sur le port, d'après « netstat -ano ». On ne lit pas le mot « LISTENING », qui change
    avec la langue de Windows : une socket en écoute est celle dont l'adresse distante est 0.0.0.0:0 (ou [::]:0)."""
    pids = []
    for ligne in sortie.splitlines():
        m = re.match(rf"\s*TCP\s+(?:127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):{port}\s+(?:0\.0\.0\.0:0|\[::\]:0)\s+.*?\s(\d+)\s*$", ligne)
        if m and int(m.group(1)) not in pids and m.group(1) != "0":
            pids.append(int(m.group(1)))
    return pids


def _pids_sur_le_port(port: int) -> list[int]:
    """Windows : processus qui écoutent sur le port (fichier pid perdu ou périmé)."""
    if not WINDOWS:
        return []
    try:
        sortie = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, timeout=10,
                                creationflags=0x08000000).stdout
        pids = pids_dans_netstat(sortie, port)
    except (OSError, subprocess.SubprocessError):
        pids = []
    if pids:
        return pids
    try:                                    # second avis, indépendant de la langue de netstat
        sortie = subprocess.run(["powershell", "-NoProfile", "-Command",
                                 f"(Get-NetTCPConnection -LocalPort {port} -State Listen -ErrorAction SilentlyContinue).OwningProcess"],
                                capture_output=True, text=True, timeout=20, creationflags=0x08000000).stdout
        return [int(x) for x in dict.fromkeys(sortie.split()) if x.isdigit() and x != "0"]
    except (OSError, subprocess.SubprocessError):
        return []


def _tuer(pid: int) -> None:
    if WINDOWS:
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, timeout=15,
                       creationflags=0x08000000)
    else:
        try:
            os.killpg(os.getpgid(pid), signal.SIGTERM)
        except (ProcessLookupError, PermissionError, OSError):
            try:
                os.kill(pid, signal.SIGTERM)
            except (ProcessLookupError, OSError):
                pass


def _arreter_un(pid: int | None, port: int) -> bool:
    """Arrête le processus noté, puis, si le port répond encore (numéro périmé, processus relancé ailleurs ou figé),
    celui qui écoute réellement sur le port."""
    if pid is not None:
        _tuer(pid)
        if not port or _attendre(lambda: not en_marche(port), 3.0):
            return True
    if port and en_marche(port):
        for autre in _pids_sur_le_port(port):
            _tuer(autre)
    return not port or _attendre(lambda: not en_marche(port), DELAI_ARRET)


def arreter(port: int) -> int:
    infos = _lire_pid()
    pid = int(infos["pid"]) if infos.get("port") == port and infos.get("pid") else None
    ok = _arreter_un(pid, port)
    FICHIER_PID.unlink(missing_ok=True)
    if ok:
        print("Ostal Plan est arrêté.")
        return 0
    print(f"Le port {port} répond encore : Ostal Plan n'a pas pu être arrêté.", file=sys.stderr)
    return 1


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="ostal_plan.lanceur", description="Démarre ou arrête Ostal Plan.")
    p.add_argument("--port", type=int, default=int(os.environ.get("PORT", PORT_DEFAUT)))
    p.add_argument("--no-browser", action="store_true", help="ne pas ouvrir le navigateur")
    p.add_argument("--stop", action="store_true", help="arrêter Ostal Plan")
    a = p.parse_args(argv)
    if a.stop:
        return arreter(a.port)
    code = demarrer(a.port)
    if code == 0 and not a.no_browser:
        webbrowser.open(f"http://localhost:{a.port}")
    return code


if __name__ == "__main__":
    sys.exit(main())
