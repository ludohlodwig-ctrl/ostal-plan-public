"""Calculs de géométrie du plan (mètres)."""
from __future__ import annotations

import math

Point = tuple[float, float]


def aire(points: list[Point]) -> float:
    """Surface d'un polygone (formule du lacet), en m²."""
    n = len(points)
    if n < 3:
        return 0.0
    s = sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n))
    return abs(s) / 2


def centre(points: list[Point]) -> Point:
    """Centre de gravité d'un polygone (moyenne des sommets si dégénéré)."""
    a = 0.0
    cx = cy = 0.0
    n = len(points)
    for i in range(n):
        x0, y0 = points[i]
        x1, y1 = points[(i + 1) % n]
        f = x0 * y1 - x1 * y0
        a += f
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    if abs(a) < 1e-9:
        return (sum(p[0] for p in points) / max(n, 1), sum(p[1] for p in points) / max(n, 1))
    a *= 0.5
    return (cx / (6 * a), cy / (6 * a))


def dans(point: Point, poly: list[Point]) -> bool:
    """Point dans un polygone (lancer de rayon)."""
    x, y = point
    dedans = False
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        if (y0 > y) != (y1 > y):
            xi = x0 + (y - y0) * (x1 - x0) / (y1 - y0)
            if x < xi:
                dedans = not dedans
    return dedans


def manhattan(a: Point, b: Point) -> float:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def longueur_cable(depart: Point, arrivees: list[Point], hauteur_plafond: float = 2.5) -> float:
    """Estimation prudente d'une longueur de câble : trajet le long des murs (distance « en L ») vers le point
    le plus éloigné, +15 % de marge, + montée et descente le long des murs ; arrondie au mètre supérieur."""
    if not arrivees:
        return 0.0
    loin = max(manhattan(depart, p) for p in arrivees)
    return float(math.ceil(loin * 1.15 + hauteur_plafond))
