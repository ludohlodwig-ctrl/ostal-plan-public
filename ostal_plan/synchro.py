"""Synchronisation dans les deux sens entre un plan d'Ostal Plan et un projet d'Ostal Tableau.

Principe (fusion à trois voies) : pour chaque « clé » (pièce, appareil, circuit) on compare
  P = nombre de symboles sur le plan, T = quantité dans Ostal Tableau, S = valeur à la dernière synchronisation.
  - seul le plan a changé (P ≠ S, T = S)      → Ostal Tableau prend P ;
  - seul Ostal Tableau a changé (T ≠ S, P = S) → le plan s'ajuste : symboles « à placer » ajoutés, ou retirés ;
  - les deux ont changé différemment         → conflit, tranché par la priorité choisie (plan ou tableau).
Le plan donne aussi les pièces (type, surface) et des longueurs de câble estimées depuis le tableau électrique.
Avant toute écriture, l'ancien projet d'Ostal Tableau est copié dans projets/_avant_synchro.
"""
from __future__ import annotations

import json
import math
import secrets
from datetime import datetime
from pathlib import Path

from .geometrie import aire, centre, dans
from .stockage import copies_datees

# genre de symbole → appareil d'Ostal Tableau (nom exact de tableau/regles.json)
CATALOGUE = [
    # électricité
    {"genre": "prise", "nom": "Prise de courant", "famille": "elec", "appareil": "Prises 16 A (1,5 mm²)", "partage": True, "hauteur": 0.3},
    {"genre": "prise20", "nom": "Prise (circuit 20 A)", "famille": "elec", "appareil": "Prises 20 A (2,5 mm²)", "partage": True, "hauteur": 0.3},
    {"genre": "prise_plan", "nom": "Prise plan de travail", "famille": "elec", "appareil": "Prises plan de travail cuisine", "partage": True, "hauteur": 1.1},
    {"genre": "lumiere", "nom": "Point lumineux (plafond)", "famille": "elec", "appareil": "Éclairage", "partage": True, "hauteur": None},
    {"genre": "applique", "nom": "Applique murale", "famille": "elec", "appareil": "Éclairage", "partage": True, "hauteur": 1.8},
    {"genre": "balisage", "nom": "Balisage lumineux (veilleuse basse)", "famille": "elec", "appareil": "Éclairage", "partage": True, "hauteur": 0.3},
    {"genre": "plaque", "nom": "Plaque de cuisson", "famille": "elec", "appareil": "Plaque de cuisson / cuisinière", "hauteur": 0.9},
    {"genre": "plaque_tri", "nom": "Plaque de cuisson triphasée", "famille": "elec", "appareil": "Plaque de cuisson triphasée", "hauteur": 0.9},
    {"genre": "four", "nom": "Four", "famille": "elec", "appareil": "Four", "hauteur": 0.6},
    {"genre": "lave_linge", "nom": "Lave-linge", "famille": "elec", "appareil": "Lave-linge", "hauteur": 0.6},
    {"genre": "lave_vaisselle", "nom": "Lave-vaisselle", "famille": "elec", "appareil": "Lave-vaisselle", "hauteur": 0.6},
    {"genre": "seche_linge", "nom": "Sèche-linge", "famille": "elec", "appareil": "Sèche-linge", "hauteur": 0.6},
    {"genre": "chauffe_eau", "nom": "Chauffe-eau", "famille": "elec", "appareil": "Chauffe-eau électrique", "hauteur": 1.5},
    {"genre": "congelateur", "nom": "Congélateur", "famille": "elec", "appareil": "Congélateur", "hauteur": 0.6},
    {"genre": "radiateur", "nom": "Radiateur", "famille": "elec", "appareil": "Chauffage électrique (radiateurs)", "hauteur": 0.4, "puissance": 1500},
    {"genre": "vmc", "nom": "VMC", "famille": "elec", "appareil": "VMC", "hauteur": None},
    {"genre": "volet", "nom": "Volet roulant motorisé", "famille": "elec", "appareil": "Volets roulants", "partage": True, "hauteur": 2.2},
    {"genre": "prise_ext", "nom": "Prise extérieure", "famille": "elec", "appareil": "Prise extérieure", "hauteur": 0.5},
    {"genre": "prise_ve", "nom": "Prise véhicule 3,7 kW", "famille": "elec", "appareil": "Prise renforcée véhicule électrique (3,7 kW)", "hauteur": 1.0},
    {"genre": "borne_ve", "nom": "Borne de recharge 7,4 kW", "famille": "elec", "appareil": "Borne de recharge 7,4 kW", "hauteur": 1.2},
    {"genre": "pac", "nom": "Pompe à chaleur (groupe extérieur)", "famille": "elec", "appareil": "Pompe à chaleur / climatisation", "hauteur": 0.5},
    {"genre": "ascenseur", "nom": "Ascenseur / plateforme", "famille": "elec", "appareil": "Ascenseur / plateforme élévatrice", "hauteur": 2.3},
    {"genre": "centrale_aspi", "nom": "Centrale d'aspiration", "famille": "elec", "appareil": "Aspiration centralisée", "hauteur": 0.6},
    {"genre": "serveur", "nom": "Serveur informatique (NAS) + onduleur", "famille": "elec", "appareil": "Serveur informatique (NAS) + onduleur", "hauteur": 1.0},
    {"genre": "pont_elevateur", "nom": "Pont élévateur (coffret moteur)", "famille": "elec", "appareil": "Pont élévateur 2 colonnes (230 V)", "hauteur": 1.4},
    {"genre": "compresseur", "nom": "Compresseur d'air (prise dédiée)", "famille": "elec", "appareil": "Compresseur d'air (230 V)", "hauteur": 1.0},
    {"genre": "prise32", "nom": "Prise 32 A (poste à souder)", "famille": "elec", "appareil": "Prise 32 A (poste à souder)", "hauteur": 1.0},
    {"genre": "portail", "nom": "Portail motorisé (moteur)", "famille": "elec", "appareil": "Portail motorisé", "hauteur": 0.5},
    {"genre": "onduleur_pv", "nom": "Onduleur photovoltaïque", "famille": "elec", "appareil": "Onduleur photovoltaïque", "hauteur": 1.5},
    {"genre": "centrale_pluie", "nom": "Centrale eau de pluie (pompe + bascule eau de ville)", "famille": "elec", "appareil": "Récupération d'eau de pluie (pompe)", "hauteur": 0.6},
    # réseau
    {"genre": "rj45", "nom": "Prise RJ45", "famille": "reseau", "colonne": "RJ45", "hauteur": 0.3},
    {"genre": "tv", "nom": "Prise TV", "famille": "reseau", "colonne": "TV", "hauteur": 0.3},
    {"genre": "poe", "nom": "Caméra / borne Wi-Fi (PoE)", "famille": "reseau", "colonne": "PoE", "hauteur": 2.3},
    # repères (non synchronisés)
    {"genre": "compteur", "nom": "Compteur électrique (Linky)", "famille": "repere", "hauteur": 1.4},
    {"genre": "tableau", "nom": "Tableau électrique", "famille": "repere", "hauteur": 1.4},
    {"genre": "tableau_div", "nom": "Tableau divisionnaire (d'un niveau)", "famille": "repere", "hauteur": 1.4},
    {"genre": "coffret_com", "nom": "Coffret de communication", "famille": "repere", "hauteur": 1.4},
    {"genre": "interrupteur", "nom": "Interrupteur", "famille": "repere", "hauteur": 1.1},
    {"genre": "araignee", "nom": "Araignée (boîte de dérivation)", "famille": "repere", "hauteur": 0.1},
    {"genre": "thermostat", "nom": "Thermostat de pièce", "famille": "repere", "hauteur": 1.1},
    {"genre": "module_pac", "nom": "Module intérieur PAC (chauffage)", "famille": "repere", "hauteur": 1.2},
    {"genre": "collecteur", "nom": "Collecteur plancher chauffant", "famille": "repere", "hauteur": 0.4},
    {"genre": "gainable", "nom": "Clim gainable (unité intérieure)", "famille": "repere", "hauteur": 0.3},
    {"genre": "bouche_clim", "nom": "Bouche de clim (plafond)", "famille": "repere", "hauteur": None},
    {"genre": "bouche_vmc", "nom": "Bouche d'extraction VMC (plafond, pièce humide)", "famille": "repere", "hauteur": None},
    {"genre": "daaf", "nom": "Détecteur de fumée (DAAF)", "famille": "repere", "hauteur": None},
    {"genre": "tirette_appel", "nom": "Tirette ou bouton d'appel (malaise, chute)", "famille": "repere", "hauteur": 0.9},
    {"genre": "detecteur_presence", "nom": "Détecteur de présence (allume la lumière)", "famille": "repere", "hauteur": None},
    {"genre": "extincteur", "nom": "Extincteur (CO₂ 2 kg près du tableau)", "famille": "repere", "hauteur": 1.2},
    {"genre": "grille_aeration", "nom": "Grille d'aération (haute ou basse)", "famille": "repere", "hauteur": 0.2},
    {"genre": "visiophone", "nom": "Visiophone (écran intérieur)", "famille": "repere", "hauteur": 1.2},
    {"genre": "platine", "nom": "Platine de rue (sonnette, caméra)", "famille": "repere", "hauteur": 1.2},
    # plomberie (non synchronisée avec Ostal Tableau)
    {"genre": "eau", "nom": "Arrivée d'eau (froide + chaude)", "famille": "plomberie", "hauteur": 0.5},
    {"genre": "evacuation", "nom": "Évacuation (eaux usées)", "famille": "plomberie", "hauteur": 0.0},
    {"genre": "detecteur_fuite", "nom": "Détecteur de fuite d'eau (au sol)", "famille": "plomberie", "hauteur": 0.0},
    {"genre": "siphon_sol", "nom": "Siphon de sol / caniveau (douche plain-pied)", "famille": "plomberie", "hauteur": 0.0},
    {"genre": "nourrice", "nom": "Nourrice (collecteur d'eau froide et chaude)", "famille": "plomberie", "hauteur": 1.2},
    {"genre": "sortie_eu", "nom": "Sortie des eaux usées (vers le tout-à-l'égout)", "famille": "plomberie", "hauteur": 0.0},
    {"genre": "cuve_pluie", "nom": "Cuve d'eau de pluie (enterrée)", "famille": "plomberie", "hauteur": 0.0},
    {"genre": "point_pluie", "nom": "Point d'eau de pluie (WC, lave-linge, robinet extérieur)", "famille": "plomberie", "hauteur": 0.5},
    {"genre": "filtre_eau", "nom": "Filtre à sédiments (entrée d'eau, après le compteur)", "famille": "plomberie", "hauteur": 1.2},
    {"genre": "adoucisseur", "nom": "Adoucisseur d'eau (résine + bac à sel)", "famille": "plomberie", "hauteur": 0.0},
    {"genre": "eau_brute", "nom": "Robinet d'eau non adoucie (à boire, à l'évier)", "famille": "plomberie", "hauteur": 0.9},
    # aspiration centralisée (réseau de tubes, non synchronisé : seule la centrale a un circuit électrique)
    {"genre": "prise_aspi", "nom": "Prise d'aspiration (murale)", "famille": "aspiration", "hauteur": 0.3},
    {"genre": "plinthe_aspi", "nom": "Plinthe d'aspiration (ramasse-miettes)", "famille": "aspiration", "hauteur": 0.05},
    {"genre": "rejet_aspi", "nom": "Rejet d'air extérieur (aspiration)", "famille": "aspiration", "hauteur": 0.3},
    # solaire (non synchronisé : seul l'onduleur a un circuit dans Ostal Tableau)
    {"genre": "champ_pv", "nom": "Panneaux solaires (champ)", "famille": "solaire", "hauteur": None, "largeur": 5.16, "longueur": 5.65},
    {"genre": "routeur_pv", "nom": "Routeur solaire (surplus vers le chauffe-eau)", "famille": "solaire", "hauteur": 1.5},
    {"genre": "coffret_pv", "nom": "Coffret de protection solaire (DC/AC, à côté de l'onduleur)", "famille": "solaire", "hauteur": 1.5},
    {"genre": "tracker_pv", "nom": "Tracker solaire (panneaux qui pivotent, au sol)", "famille": "solaire", "hauteur": 0.0},
    {"genre": "nord", "nom": "Flèche du nord", "famille": "repere", "hauteur": None},
    {"genre": "escalier", "nom": "Escalier", "famille": "repere", "hauteur": 0, "largeur": 0.9, "longueur": 3.0},
    {"genre": "trappe", "nom": "Trappe de combles (échelle)", "famille": "repere", "hauteur": None, "largeur": 0.7, "longueur": 1.2},
]

# meubles et équipements : largeur × profondeur × hauteur (m), couleur en 3D
MEUBLES = [
    {"genre": "lit_double", "nom": "Lit double", "largeur": 1.6, "profondeur": 2.0, "hauteur": 0.5, "couleur": "#c9b79c", "piece": "Chambre"},
    {"genre": "lit_simple", "nom": "Lit simple", "largeur": 0.9, "profondeur": 1.9, "hauteur": 0.5, "couleur": "#c9b79c", "piece": "Chambre"},
    {"genre": "chevet", "nom": "Table de chevet (appareil de nuit, chargeur)", "largeur": 0.45, "profondeur": 0.4, "hauteur": 0.55, "couleur": "#b8976f", "piece": "Chambre"},
    {"genre": "rangement_jouets", "nom": "Rangement bas à jouets (fixé au mur, angles arrondis)", "largeur": 1.0, "profondeur": 0.35, "hauteur": 0.8, "couleur": "#8fb8a0", "piece": "Chambre"},
    {"genre": "etageres", "nom": "Étagères (rangement ouvert, garde-manger)", "largeur": 1.0, "profondeur": 0.4, "hauteur": 2.0, "couleur": "#c2a77f", "piece": "Cellier / buanderie"},
    {"genre": "banc", "nom": "Banc d'entrée (rangement à chaussures dessous)", "largeur": 1.0, "profondeur": 0.4, "hauteur": 0.45, "couleur": "#b8976f", "piece": "Entrée / couloir"},
    {"genre": "tapis_entree", "nom": "Tapis gratte-pieds encastré (au ras du sol)", "largeur": 0.9, "profondeur": 0.6, "hauteur": 0.01, "couleur": "#6b6257", "piece": "Entrée / couloir"},
    {"genre": "concentrateur_o2", "nom": "Concentrateur d'oxygène (15 cm des murs, loin de la chaleur)", "largeur": 0.4, "profondeur": 0.35, "hauteur": 0.65, "couleur": "#e4e9ee", "piece": "Chambre"},
    {"genre": "bouteille_o2", "nom": "Bouteille d'oxygène de secours (debout, attachée)", "largeur": 0.25, "profondeur": 0.25, "hauteur": 0.9, "couleur": "#f2f2f2", "piece": "Chambre"},
    {"genre": "table_dessin", "nom": "Table à dessin réglable (hauteur et inclinaison)", "largeur": 1.0, "profondeur": 0.7, "hauteur": 0.9, "couleur": "#cbb89a", "piece": "Chambre"},
    {"genre": "machine_coudre", "nom": "Machine à coudre (posée sur la table)", "largeur": 0.45, "profondeur": 0.25, "hauteur": 0.32, "z": 0.75, "couleur": "#f0ece4", "piece": "Bureau"},
    {"genre": "surjeteuse", "nom": "Surjeteuse (posée sur la table)", "largeur": 0.35, "profondeur": 0.3, "hauteur": 0.3, "z": 0.75, "couleur": "#e6e1d6", "piece": "Bureau"},
    {"genre": "meuble_tiroirs", "nom": "Meuble à tiroirs (fils, aiguilles, accessoires)", "largeur": 0.8, "profondeur": 0.45, "hauteur": 1.0, "couleur": "#c9b08a", "piece": "Bureau"},
    {"genre": "armoire", "nom": "Armoire", "largeur": 1.2, "profondeur": 0.6, "hauteur": 2.0, "couleur": "#a8865f", "piece": "Chambre"},
    {"genre": "bureau", "nom": "Bureau", "largeur": 1.2, "profondeur": 0.6, "hauteur": 0.75, "couleur": "#b08d68", "piece": "Bureau"},
    {"genre": "canape", "nom": "Canapé", "largeur": 2.2, "profondeur": 0.9, "hauteur": 0.85, "couleur": "#7d8fa3", "piece": "Séjour"},
    {"genre": "table", "nom": "Table", "largeur": 1.6, "profondeur": 0.9, "hauteur": 0.75, "couleur": "#a8865f", "piece": "Séjour"},
    {"genre": "table_extensible", "nom": "Table extensible (rallonges en tirets, 6 à 10 places)", "largeur": 1.6, "profondeur": 0.9, "hauteur": 0.75, "allonge": 0.8, "couleur": "#a8865f", "piece": "Séjour"},
    {"genre": "chaise", "nom": "Chaise", "largeur": 0.45, "profondeur": 0.5, "hauteur": 0.9, "couleur": "#8c6c4f", "piece": "Séjour"},
    {"genre": "meuble_tv", "nom": "Meuble TV", "largeur": 1.6, "profondeur": 0.45, "hauteur": 0.5, "couleur": "#5b5b5b", "piece": "Séjour"},
    {"genre": "cuisine", "nom": "Meuble de cuisine (60 cm)", "largeur": 0.6, "profondeur": 0.6, "hauteur": 0.9, "couleur": "#e8e3da", "piece": "Cuisine"},
    {"genre": "meuble_haut_motorise", "nom": "Meuble haut motorisé (descend de 50 cm)", "largeur": 0.6, "profondeur": 0.35, "hauteur": 0.7, "z": 1.45, "couleur": "#e8e3da", "piece": "Cuisine"},
    {"genre": "meuble_haut_panier", "nom": "Meuble haut à panier escamotable (descend à la main)", "largeur": 0.6, "profondeur": 0.35, "hauteur": 0.7, "z": 1.45, "couleur": "#efeae2", "piece": "Cuisine"},
    {"genre": "plan_reglable", "nom": "Plan de travail réglable motorisé (70 à 110 cm, vide dessous)", "largeur": 1.2, "profondeur": 0.65, "hauteur": 0.9, "couleur": "#d9cdb8", "piece": "Cuisine"},
    {"genre": "evier", "nom": "Évier", "largeur": 1.2, "profondeur": 0.6, "hauteur": 0.9, "couleur": "#d5dade", "piece": "Cuisine"},
    {"genre": "frigo", "nom": "Réfrigérateur", "largeur": 0.6, "profondeur": 0.65, "hauteur": 1.8, "couleur": "#eeeeee", "piece": "Cuisine"},
    {"genre": "douche", "nom": "Douche", "largeur": 0.9, "profondeur": 0.9, "hauteur": 0.1, "couleur": "#cfe3ef", "piece": "Salle de bain"},
    {"genre": "douche_italienne", "nom": "Douche à l'italienne (plain-pied)", "largeur": 1.4, "profondeur": 1.2, "hauteur": 0.02, "couleur": "#bcd8e8", "piece": "Salle de bain"},
    {"genre": "baignoire", "nom": "Baignoire", "largeur": 1.7, "profondeur": 0.75, "hauteur": 0.55, "couleur": "#f4f6f8", "piece": "Salle de bain"},
    {"genre": "lavabo", "nom": "Lavabo / meuble vasque", "largeur": 0.8, "profondeur": 0.5, "hauteur": 0.85, "couleur": "#f4f6f8", "piece": "Salle de bain"},
    {"genre": "wc", "nom": "WC", "largeur": 0.4, "profondeur": 0.65, "hauteur": 0.4, "couleur": "#f4f6f8", "piece": "WC"},
    {"genre": "lave_mains", "nom": "Lave-mains", "largeur": 0.45, "profondeur": 0.3, "hauteur": 0.8, "couleur": "#f4f6f8", "piece": "WC"},
    # aides : repliées ou fixées au mur, elles ne gênent pas le passage du fauteuil
    {"genre": "siege_douche", "nom": "Siège de douche relevable (renforcé, avec pieds)", "largeur": 0.5, "profondeur": 0.48, "hauteur": 0.48, "couleur": "#8aa4b8", "piece": "Salle de bain", "aide": True},
    {"genre": "barre_appui", "nom": "Barre d'appui murale", "largeur": 0.6, "profondeur": 0.08, "hauteur": 0.8, "couleur": "#8f969c", "piece": "Salle de bain", "aide": True},
    {"genre": "barre_wc", "nom": "Barre relevable de WC", "largeur": 0.75, "profondeur": 0.08, "hauteur": 0.75, "couleur": "#8f969c", "piece": "WC", "aide": True},
    {"genre": "renfort_mural", "nom": "Renfort dans la cloison (bois 18 mm)", "largeur": 1.2, "profondeur": 0.05, "hauteur": 0.0, "couleur": "#d98b2b", "piece": "Salle de bain", "aide": True},
    # coin de jeu en mousse (modules de motricité) : plate-forme basse, escalier, toboggan, tapis ; "hauteur" = plancher,
    # réglable par meuble ; vérifié par jeux.js (60 cm au plus, tapis tout autour, rien de dur à côté)
    {"genre": "plateforme_jeu", "nom": "Plate-forme de jeu en mousse (muret rembourré, panneaux transparents)", "largeur": 1.4, "profondeur": 1.2, "hauteur": 0.5, "couleur": "#e9b65c", "piece": "Chambre", "jeu": True},
    {"genre": "escalier_jeu", "nom": "Escalier en mousse (main courante)", "largeur": 0.6, "profondeur": 0.8, "hauteur": 0.5, "couleur": "#6fb3a8", "piece": "Chambre", "jeu": True},
    {"genre": "toboggan_jeu", "nom": "Toboggan en mousse à rebords", "largeur": 0.6, "profondeur": 1.5, "hauteur": 0.5, "couleur": "#e07a5f", "piece": "Chambre", "jeu": True},
    {"genre": "tapis_jeu", "nom": "Tapis amortissant (dalles en mousse)", "largeur": 2.6, "profondeur": 3.0, "hauteur": 0.04, "couleur": "#9db7d6", "piece": "Chambre", "jeu": True},
    {"genre": "cabane_toile", "nom": "Cabane au sol (toit en toile suspendu au plafond)", "largeur": 1.4, "profondeur": 1.4, "hauteur": 1.5, "couleur": "#c7a6d9", "piece": "Chambre", "jeu": True},
    {"genre": "etendoir_plafond", "nom": "Étendoir à linge au plafond (barres à poulies)", "largeur": 1.6, "profondeur": 0.55, "hauteur": 0.05, "couleur": "#d8d2c4", "piece": "Cellier / buanderie"},
    {"genre": "pont_2_colonnes", "nom": "Pont élévateur 2 colonnes (3,8 m sous plafond)", "largeur": 3.4, "profondeur": 0.6, "hauteur": 3.7, "couleur": "#c0392b", "piece": "Garage / atelier"},
    {"genre": "demonte_pneu", "nom": "Démonte-pneu", "largeur": 1.0, "profondeur": 0.8, "hauteur": 1.0, "couleur": "#c0392b", "piece": "Garage / atelier"},
    {"genre": "equilibreuse", "nom": "Équilibreuse de roues", "largeur": 1.1, "profondeur": 0.8, "hauteur": 1.2, "couleur": "#c0392b", "piece": "Garage / atelier"},
    {"genre": "poste_souder", "nom": "Poste à souder (sur chariot)", "largeur": 0.5, "profondeur": 0.9, "hauteur": 0.9, "couleur": "#2e6da4", "piece": "Garage / atelier"},
    {"genre": "servante", "nom": "Servante d'atelier (outils)", "largeur": 0.7, "profondeur": 0.45, "hauteur": 1.0, "couleur": "#c0392b", "piece": "Garage / atelier"},
    {"genre": "compresseur_cuve", "nom": "Compresseur (cuve 100 à 200 L)", "largeur": 1.3, "profondeur": 0.5, "hauteur": 0.9, "couleur": "#e67e22", "piece": "Garage / atelier"},
    {"genre": "rack_pneus", "nom": "Rack à pneus (2 jeux de roues)", "largeur": 1.2, "profondeur": 0.5, "hauteur": 2.0, "couleur": "#4a4a4a", "piece": "Garage / atelier"},
    {"genre": "armoire_produits", "nom": "Armoire à produits (huiles, solvants, aérosols) avec bac de rétention", "largeur": 0.9, "profondeur": 0.5, "hauteur": 1.8, "couleur": "#f1c40f", "piece": "Garage / atelier"},
    {"genre": "tapis_course_adapte", "nom": "Tapis de marche adapté (mains courantes longues, départ à 0,5 km/h, clé d'arrêt)", "largeur": 0.95, "profondeur": 2.2, "hauteur": 1.4, "couleur": "#34495e", "piece": "Autre"},
    {"genre": "tapis_course", "nom": "Tapis de course", "largeur": 0.9, "profondeur": 2.0, "hauteur": 1.4, "couleur": "#34495e", "piece": "Autre"},
    {"genre": "velo", "nom": "Vélo d'appartement", "largeur": 1.1, "profondeur": 0.6, "hauteur": 1.3, "couleur": "#5d6d7e", "piece": "Autre"},
    {"genre": "velo_semi_allonge", "nom": "Vélo semi-allongé (assis, dossier)", "largeur": 1.6, "profondeur": 0.7, "hauteur": 1.2, "couleur": "#5d6d7e", "piece": "Autre"},
    {"genre": "elliptique", "nom": "Vélo elliptique", "largeur": 2.0, "profondeur": 0.7, "hauteur": 1.7, "couleur": "#5d6d7e", "piece": "Autre"},
    {"genre": "rameur", "nom": "Rameur", "largeur": 2.4, "profondeur": 0.6, "hauteur": 0.5, "couleur": "#5d6d7e", "piece": "Autre"},
    {"genre": "cage_musculation", "nom": "Cage de musculation (squat, tractions, sécurités)", "largeur": 1.4, "profondeur": 1.4, "hauteur": 2.3, "couleur": "#2c3e50", "piece": "Autre"},
    {"genre": "banc_musculation", "nom": "Banc de musculation réglable", "largeur": 1.3, "profondeur": 0.6, "hauteur": 0.45, "couleur": "#2c3e50", "piece": "Autre"},
    {"genre": "station_poulies", "nom": "Station de musculation à poulies", "largeur": 2.0, "profondeur": 1.1, "hauteur": 2.1, "couleur": "#2c3e50", "piece": "Autre"},
    {"genre": "rack_halteres", "nom": "Rack à haltères", "largeur": 1.2, "profondeur": 0.5, "hauteur": 1.0, "couleur": "#2c3e50", "piece": "Autre"},
    {"genre": "support_disques", "nom": "Support à disques et barre olympique", "largeur": 0.6, "profondeur": 0.6, "hauteur": 1.2, "couleur": "#2c3e50", "piece": "Autre"},
    {"genre": "tapis_sol", "nom": "Tapis de sol (étirements, abdos)", "largeur": 2.0, "profondeur": 1.5, "hauteur": 0.01, "couleur": "#16a085", "piece": "Autre"},
    {"genre": "voiture", "nom": "Voiture", "largeur": 1.8, "profondeur": 4.3, "hauteur": 1.5, "couleur": "#6d7f91", "piece": "Garage / atelier"},
    {"genre": "etabli", "nom": "Établi", "largeur": 1.5, "profondeur": 0.7, "hauteur": 0.9, "couleur": "#9a7b55", "piece": "Garage / atelier"},
    {"genre": "evier_atelier", "nom": "Lavabo d'atelier (inox)", "largeur": 0.6, "profondeur": 0.5, "hauteur": 0.9, "couleur": "#c9cfd4", "piece": "Garage / atelier"},
]
PAR_GENRE = {c["genre"]: c for c in CATALOGUE}
# appareil d'Ostal Tableau → genre à poser sur le plan (le premier du catalogue)
GENRE_PAR_APPAREIL: dict[str, str] = {}
for _c in CATALOGUE:
    if _c.get("appareil"):
        GENRE_PAR_APPAREIL.setdefault(_c["appareil"], _c["genre"])
PARTAGE = {c["appareil"] for c in CATALOGUE if c.get("partage")}
GENRE_PAR_COLONNE = {c["colonne"]: c["genre"] for c in CATALOGUE if c.get("colonne")}

TYPES_PIECES = ["Séjour", "Chambre", "Bureau", "Salle à manger", "Cuisine", "Salle de bain", "WC", "Entrée / couloir",
                "Garage / atelier", "Cellier / buanderie", "Extérieur", "Gaine / sans exigence", "Autre"]
EXTERIEUR = "Extérieur"
COLONNES_BESOINS = ["Tableau", "Pièce", "Appareil", "Quantité", "Circuit", "Puissance (W)", "Longueur (m)"]


def cle(texte) -> str:
    return " ".join(str(texte or "").lower().split())


def _k(*parts) -> str:
    return json.dumps([cle(p) for p in parts], ensure_ascii=False)


def _nombre(v, defaut=0.0) -> float:
    try:
        f = float(v)
        return defaut if math.isnan(f) else f
    except (TypeError, ValueError):
        return defaut


# ---------------------------------------------------------------- lecture du plan

def niveaux(plan: dict) -> dict[str, dict]:
    ns = [n for n in plan.get("niveaux") or [] if isinstance(n, dict) and n.get("id")]
    if not ns:
        ns = [{"id": "n0", "nom": "Rez-de-chaussée", "altitude": 0.0, "hauteur": float(plan.get("hauteur_plafond") or 2.5)}]
    return {n["id"]: n for n in ns}


def _niveau(x: dict, plan: dict) -> str:
    ns = niveaux(plan)
    return x.get("niveau") if x.get("niveau") in ns else next(iter(ns))


def pieces_du_plan(plan: dict) -> list[dict]:
    out = []
    for p in plan.get("pieces") or []:
        pts = [(float(x), float(y)) for x, y in p.get("points") or []]
        if len(pts) >= 3 and str(p.get("nom") or "").strip():
            out.append({"id": p.get("id"), "nom": str(p["nom"]).strip(), "type": p.get("type") or "Autre",
                        "points": pts, "surface": round(aire(pts), 1), "niveau": _niveau(p, plan)})
    return out


def piece_du_symbole(s: dict, pieces: list[dict], plan: dict | None = None) -> str:
    if s.get("a_placer") and s.get("piece_attendue"):
        return s["piece_attendue"]
    pt = (float(s.get("x", 0)), float(s.get("y", 0)))
    niv = _niveau(s, plan) if plan is not None else None
    for p in pieces:
        if (niv is None or p["niveau"] == niv) and dans(pt, p["points"]):
            return p["nom"]
    return EXTERIEUR


def hauteur_symbole(s: dict, plan: dict) -> float:
    """Hauteur absolue du symbole (altitude du niveau + hauteur de pose)."""
    n = niveaux(plan)[_niveau(s, plan)]
    c = PAR_GENRE.get(s.get("genre"), {})
    h = c.get("hauteur")
    plafond = float(n["hauteur"])
    if h is None:                                   # au plafond : celui de la pièce si elle a sa propre hauteur
        for p in plan.get("pieces") or []:
            if _niveau(p, plan) == _niveau(s, plan) and isinstance(p.get("hauteur"), (int, float)) \
                    and len(p.get("points") or []) >= 3 and dans((s.get("x", 0), s.get("y", 0)), p["points"]):
                plafond = float(p["hauteur"])
                break
    return float(n["altitude"]) + (plafond - 0.05 if h is None else float(h))


def compter_plan(plan: dict) -> tuple[dict, dict, dict, dict]:
    """→ (elec {clé: n}, réseau {clé: n}, positions {clé: [(x, y, z)]}, libellés {clé: (pièce, appareil/colonne, circuit)})."""
    pieces = pieces_du_plan(plan)
    elec, reseau, pos, lib = {}, {}, {}, {}
    for s in plan.get("symboles") or []:
        c = PAR_GENRE.get(s.get("genre"))
        if not c or c["famille"] not in ("elec", "reseau"):
            continue
        piece = piece_du_symbole(s, pieces, plan)
        if c["famille"] == "elec":
            circuit = str(s.get("circuit") or "").strip()
            k = _k(piece, c["appareil"], circuit)
            elec[k] = elec.get(k, 0) + 1
            lib[k] = (piece, c["appareil"], circuit)
        else:
            k = _k(piece, c["colonne"])
            reseau[k] = reseau.get(k, 0) + 1
            lib[k] = (piece, c["colonne"], "")
        pos.setdefault(k, []).append((float(s.get("x", 0)), float(s.get("y", 0)), hauteur_symbole(s, plan)))
    return elec, reseau, pos, lib


def repere(plan: dict, genre: str) -> tuple[float, float, float] | None:
    s = next((s for s in plan.get("symboles") or [] if s.get("genre") == genre and not s.get("a_placer")), None)
    return (float(s["x"]), float(s["y"]), hauteur_symbole(s, plan)) if s else None


def estimer_longueur(depart, arrivees, plan: dict) -> float:
    """Trajet « en L » au plafond vers le point le plus éloigné (+15 %), montée depuis le tableau, descente vers
    l'appareil et changement d'étage ; arrondi au mètre supérieur."""
    if not depart or not arrivees:
        return 0.0
    loin = max(arrivees, key=lambda p: abs(p[0] - depart[0]) + abs(p[1] - depart[1]) + abs(p[2] - depart[2]))
    horizontal = (abs(loin[0] - depart[0]) + abs(loin[1] - depart[1])) * 1.15
    plafond_d = _plafond_au_dessus(depart[2], plan)
    plafond_a = _plafond_au_dessus(loin[2], plan)
    vertical = (plafond_d - depart[2]) + abs(plafond_a - plafond_d) + (plafond_a - loin[2])
    return float(math.ceil(horizontal + vertical))


RESERVE_BOITE = 0.3     # m de fil laissés dans chaque boîte pour raccorder
RESERVE_TABLEAU = 0.5   # m laissés dans le tableau


def _ordre_le_plus_court(depart, points: list) -> list:
    """Ordre de passage « plus proche voisin » depuis ``depart`` (distance en équerre, étages compris)."""
    restants, ordre, ici = list(points), [], depart
    while restants:
        p = min(restants, key=lambda q: abs(q[0] - ici[0]) + abs(q[1] - ici[1]) + abs(q[2] - ici[2]))
        restants.remove(p)
        ordre.append(p)
        ici = p
    return ordre


def longueur_chainee(depart, arrivees, plan: dict, araignee=None) -> float:
    """Longueur réelle d'un circuit qui passe d'un point à l'autre (prises d'une pièce, lumières d'une araignée…).

    Sans araignée : montée du tableau au plafond de son niveau, trajet « en L » (+15 %) jusqu'au premier point avec la
    descente dans la cloison, puis d'un point au suivant à leur hauteur (+15 %, plus l'écart de hauteur).
    Avec araignée : tableau → araignée comme avant, puis l'araignée dessert chaque point par sa propre descente.
    Plus 30 cm de réserve par boîte et 50 cm dans le tableau ; arrondi au mètre supérieur.
    """
    if not depart or not arrivees:
        return 0.0
    reserve = RESERVE_TABLEAU + RESERVE_BOITE * len(arrivees)
    if araignee:
        aller = (abs(araignee[0] - depart[0]) + abs(araignee[1] - depart[1])) * 1.15 + abs(araignee[2] - depart[2])
        total = aller
        for p in _ordre_le_plus_court(araignee, arrivees):
            total += (abs(p[0] - araignee[0]) + abs(p[1] - araignee[1])) * 1.15 + max(0.0, araignee[2] - p[2])
        return float(math.ceil(total + reserve))
    ordre = _ordre_le_plus_court(depart, arrivees)
    premier = ordre[0]
    total = estimer_longueur(depart, [premier], plan)
    for a, b in zip(ordre, ordre[1:]):
        if abs(a[2] - b[2]) > 1.5:                     # autre étage : on repasse par les plafonds
            total += estimer_longueur(a, [b], plan)
        else:
            total += (abs(b[0] - a[0]) + abs(b[1] - a[1])) * 1.15 + abs(b[2] - a[2])
    return float(math.ceil(total + reserve))


def araignee_du_circuit(plan: dict, circuit: str) -> tuple[float, float, float] | None:
    """Araignée (boîte de dérivation des combles) qui porte le nom du circuit, s'il y en a une."""
    if not str(circuit or "").strip():
        return None
    s = next((s for s in plan.get("symboles") or [] if s.get("genre") == "araignee" and cle(s.get("circuit")) == cle(circuit)), None)
    return (float(s["x"]), float(s["y"]), hauteur_symbole(s, plan)) if s else None


def longueur_par_araignee(depart, araignee, arrivees, plan: dict) -> float:
    """Tableau → araignée (montée jusqu'aux combles puis trajet « en L »), puis araignée → point le plus éloigné
    (trajet « en L » dans les combles et descente à travers le plafond), +15 % sur l'horizontal ; arrondi au mètre."""
    if not depart or not araignee or not arrivees:
        return 0.0
    aller = (abs(araignee[0] - depart[0]) + abs(araignee[1] - depart[1])) * 1.15 + abs(araignee[2] - depart[2])
    loin = max(arrivees, key=lambda p: abs(p[0] - araignee[0]) + abs(p[1] - araignee[1]))
    descente = max(0.0, araignee[2] - loin[2])
    retour = (abs(loin[0] - araignee[0]) + abs(loin[1] - araignee[1])) * 1.15 + descente
    return float(math.ceil(aller + retour))


def _plafond_au_dessus(z: float, plan: dict) -> float:
    for n in sorted(niveaux(plan).values(), key=lambda n: n["altitude"]):
        if n["altitude"] - 0.01 <= z <= n["altitude"] + n["hauteur"] + 0.01:
            return n["altitude"] + n["hauteur"]
    return z + 0.5


def longueurs_cables(plan: dict) -> dict[str, float]:
    """Longueurs mesurées sur les câbles dessinés, par clé (pièce, appareil, circuit) : le chemin dessiné au plafond,
    plus la montée depuis le tableau, la descente vers l'appareil le plus bas et les changements d'étage."""
    pieces = pieces_du_plan(plan)
    symboles = {s.get("id"): s for s in plan.get("symboles") or []}
    tableau = next((s for s in symboles.values() if s.get("genre") == "tableau"), None)
    z_tab = hauteur_symbole(tableau, plan) if tableau else None
    resultat: dict[str, float] = {}
    for c in plan.get("cables") or []:
        pts = [(float(x), float(y)) for x, y in c.get("points") or []]
        if len(pts) < 2:
            continue
        chemin = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        cible = c.get("cible") or {}
        if cible.get("type") == "symbole" and cible.get("id") in symboles:
            vises = [symboles[cible["id"]]]
        elif cible.get("type") == "circuit" and str(cible.get("nom") or "").strip():
            vises = [s for s in symboles.values() if cle(s.get("circuit")) == cle(cible["nom"])]
        else:
            continue
        vises = [s for s in vises if PAR_GENRE.get(s.get("genre"), {}).get("famille") == "elec"]
        if not vises:
            continue
        niv = niveaux(plan)[_niveau(c, plan)]
        plafond = niv["altitude"] + niv["hauteur"]
        z_min = min(hauteur_symbole(s, plan) for s in vises)
        montee = (plafond - z_tab) if z_tab is not None and z_tab <= plafond else (abs(z_tab - plafond) if z_tab is not None else 0)
        total = math.ceil(chemin + montee + max(0.0, plafond - z_min) + 0.5)   # +0,5 m de raccordement
        for s in vises:
            cat = PAR_GENRE[s["genre"]]
            k = _k(piece_du_symbole(s, pieces, plan), cat["appareil"], str(s.get("circuit") or "").strip())
            resultat[k] = max(resultat.get(k, 0), float(total))
    return resultat


# ---------------------------------------------------------------- lecture d'Ostal Tableau

def compter_tableau(projet: dict) -> tuple[dict, dict, dict]:
    elec, reseau, lib = {}, {}, {}
    for r in projet.get("besoins") or []:
        app = str(r.get("Appareil") or "")
        if app not in GENRE_PAR_APPAREIL:
            continue                           # appareil non géré par le plan : laissé tel quel
        piece = str(r.get("Pièce") or "").strip() if str(r.get("Pièce")) != "nan" else ""
        circuit = str(r.get("Circuit") or "").strip() if str(r.get("Circuit")) not in ("nan", "None") else ""
        k = _k(piece, app, circuit)
        n = int(_nombre(r.get("Quantité"), 1) or 1) if app in PARTAGE else 1
        elec[k] = elec.get(k, 0) + n
        lib[k] = (piece, app, circuit)
    for r in projet.get("reseau") or []:
        piece = str(r.get("Pièce") or "").strip()
        if not piece or piece == "nan":
            continue
        for col in ("RJ45", "TV", "PoE"):
            n = int(_nombre(r.get(col)))
            k = _k(piece, col)
            reseau[k] = reseau.get(k, 0) + n
            lib[k] = (piece, col, "")
    return elec, reseau, lib


# ---------------------------------------------------------------- même nom de pièce des deux côtés

def renommages(plan: dict) -> dict[str, str]:
    """Pièces renommées dans le plan depuis le dernier échange : {ancien nom: nouveau nom} (suivi par identifiant)."""
    noms = (plan.get("sync") or {}).get("noms") or {}
    actuels = {p["id"]: p["nom"] for p in pieces_du_plan(plan) if p.get("id")}
    return {noms[i]: n for i, n in actuels.items() if i in noms and cle(noms[i]) != cle(n)}


def renommer_projet(projet: dict, ren: dict[str, str]) -> dict:
    """Applique les renommages à toutes les rubriques d'un projet d'Ostal Tableau (copie)."""
    projet = json.loads(json.dumps(projet))
    if not ren:
        return projet
    par_cle = {cle(a): n for a, n in ren.items()}
    for rubrique in ("besoins", "reseau", "pieces"):
        for r in projet.get(rubrique) or []:
            if cle(r.get("Pièce")) in par_cle:
                r["Pièce"] = par_cle[cle(r.get("Pièce"))]
    for r in ((projet.get("diagnostic") or {}).get("circuits") or []):
        if isinstance(r, dict) and cle(r.get("Pièce")) in par_cle:
            r["Pièce"] = par_cle[cle(r.get("Pièce"))]
    pos = projet.get("positions") or {}
    if pos:
        nouv = {}
        for k, v in pos.items():
            tete, sep, reste = k.partition("|")
            nouv[(cle(par_cle[tete]) + sep + reste) if sep and tete in par_cle else k] = v
        projet["positions"] = nouv
    vus, pieces = set(), []                       # deux pièces fusionnées : on garde la première fiche
    for r in projet.get("pieces") or []:
        if cle(r.get("Pièce")) not in vus:
            vus.add(cle(r.get("Pièce"))); pieces.append(r)
    if "pieces" in projet:
        projet["pieces"] = pieces
    return projet


def _sync_renomme(sync: dict, ren: dict[str, str]) -> dict:
    """Les clés de la dernière synchro commencent par le nom de la pièce : on les renomme aussi."""
    if not ren:
        return sync
    par_cle = {cle(a): n for a, n in ren.items()}
    sortie = dict(sync)
    for dom in ("elec", "reseau"):
        nouv = {}
        for k, v in (sync.get(dom) or {}).items():
            parts = json.loads(k)
            if parts and parts[0] in par_cle:
                k = _k(par_cle[parts[0]], *parts[1:])
            nouv[k] = nouv.get(k, 0) + v
        sortie[dom] = nouv
    return sortie


def _preparer(plan: dict, projet: dict) -> tuple[dict, dict]:
    ren = renommages(plan)
    if not ren:
        return plan, projet
    plan = dict(plan)
    plan["sync"] = _sync_renomme(plan.get("sync") or {}, ren)
    return plan, renommer_projet(projet, ren)


# ---------------------------------------------------------------- fusion à trois voies

def comparer(plan: dict, projet: dict, priorite: str = "plan") -> list[dict]:
    """Liste des décisions : {domaine, cle, piece, objet, circuit, P, T, S, final, sens}."""
    p_e, p_r, _, lib_p = compter_plan(plan)
    t_e, t_r, lib_t = compter_tableau(projet)
    sync = plan.get("sync") or {}
    if sync.get("tableau") and projet.get("_id") and sync.get("tableau") != projet.get("_id"):
        sync = {}                                # plan relié à un autre projet : on repart de zéro
    decisions = []
    for domaine, P_, T_, S_ in (("elec", p_e, t_e, sync.get("elec") or {}), ("reseau", p_r, t_r, sync.get("reseau") or {})):
        for k in sorted(set(P_) | set(T_) | set(S_)):
            p, t, s = P_.get(k, 0), T_.get(k, 0), S_.get(k, 0)
            if p == t:
                final, sens = p, "egal"
            elif t == s:
                final, sens = p, "vers_tableau"
            elif p == s:
                final, sens = t, "vers_plan"
            else:
                final = p if priorite == "plan" else t
                sens = "conflit"
            piece, objet, circuit = lib_p.get(k) or lib_t.get(k) or (json.loads(k)[0], json.loads(k)[1], "")
            decisions.append({"domaine": domaine, "cle": k, "piece": piece, "objet": objet, "circuit": circuit,
                              "P": p, "T": t, "S": s, "final": final, "sens": sens})
    return decisions


# ---------------------------------------------------------------- application

def batiments(plan: dict, niveau: str) -> list[tuple[float, float, float, float]]:
    """Bâtiments d'un niveau : les pièces qui se touchent forment un même bâtiment (cadre x0, y0, x1, y1)."""
    cadres = []
    for p in plan.get("pieces") or []:
        if p.get("points") and _niveau(p, plan) == niveau:
            xs, ys = [q[0] for q in p["points"]], [q[1] for q in p["points"]]
            cadres.append([min(xs), min(ys), max(xs), max(ys)])
    groupes: list[list[float]] = []
    for c in cadres:
        touches = [g for g in groupes if c[0] <= g[2] + 0.05 and g[0] <= c[2] + 0.05 and c[1] <= g[3] + 0.05 and g[1] <= c[3] + 0.05]
        for g in touches:
            groupes.remove(g)
            c = [min(c[0], g[0]), min(c[1], g[1]), max(c[2], g[2]), max(c[3], g[3])]
        groupes.append(c)
    fusion = True                                       # deux cadres agrandis peuvent se toucher à leur tour
    while fusion:
        fusion = False
        for i, a in enumerate(groupes):
            for b in groupes[i + 1:]:
                if a[0] <= b[2] + 0.05 and b[0] <= a[2] + 0.05 and a[1] <= b[3] + 0.05 and b[1] <= a[3] + 0.05:
                    groupes.remove(b)
                    groupes[i] = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
                    fusion = True
                    break
            if fusion:
                break
    return [tuple(g) for g in groupes]


def _cadre_de(cadres: list, x: float, y: float):
    return next((c for c in cadres if c[0] - 0.2 <= x <= c[2] + 0.2 and c[1] - 0.2 <= y <= c[3] + 0.2), None)


def divisionnaires_du_plan(plan: dict) -> list[dict]:
    """Tableaux divisionnaires posés sur le plan : nom, position et niveau (bornes d'altitude) de chacun.
    Un divisionnaire posé dans un autre bâtiment que le tableau principal (garage, atelier séparé) ne dessert que
    ce bâtiment (« cadre »), et tous ses circuits, gros appareils compris."""
    sortie = []
    principal = next((s for s in plan.get("symboles") or [] if s.get("genre") == "tableau" and not s.get("a_placer")), None)
    for s in plan.get("symboles") or []:
        if s.get("genre") != "tableau_div" or s.get("a_placer"):
            continue
        niv = _niveau(s, plan)
        n = niveaux(plan)[niv]
        alt, h = float(n["altitude"]), float(n["hauteur"])
        # une pièce plus haute que l'étage (atelier à 4 m) garde ses lumières de plafond sur ce niveau
        h = max([h] + [float(p["hauteur"]) for p in plan.get("pieces") or []
                       if _niveau(p, plan) == niv and isinstance(p.get("hauteur"), (int, float))])
        cadres = batiments(plan, niv)
        cadre = _cadre_de(cadres, float(s["x"]), float(s["y"]))
        separe = bool(cadre and principal and _cadre_de(cadres, float(principal["x"]), float(principal["y"])) != cadre)
        sortie.append({"nom": str(s.get("nom") or "").strip() or n.get("nom", "Divisionnaire"),
                       "pos": (float(s["x"]), float(s["y"]), hauteur_symbole(s, plan)), "bas": alt - 0.01, "haut": alt + h + 0.01,
                       "cadre": cadre if separe else None})
    sortie.sort(key=lambda d: d["cadre"] is None)        # un bâtiment séparé passe avant la règle « tout le niveau »
    return sortie


def tableau_des_points(divs: list[dict], points: list) -> dict | None:
    """Le divisionnaire du bâtiment séparé ou du niveau où se trouvent tous les points d'une ligne (sinon le principal)."""
    for d in divs:
        c = d.get("cadre")
        if points and all(d["bas"] <= p[2] <= d["haut"] for p in points) and (
                c is None or all(c[0] - 0.2 <= p[0] <= c[2] + 0.2 and c[1] - 0.2 <= p[1] <= c[3] + 0.2 for p in points)):
            return d
    return None


def marquer_batiments_separes(reseau: list[dict], plan: dict) -> None:
    """Coche « Bâtiment séparé » sur les lignes réseau des pièces d'un autre bâtiment que le coffret de communication
    (sinon le tableau principal), au même niveau : Ostal Tableau les dessert par une seule liaison et un switch local.
    Une pièce d'un autre étage du même bâtiment n'est pas « séparée » ; une ligne sans pièce dessinée garde sa case."""
    coffret = next((s for s in plan.get("symboles") or [] if s.get("genre") == "coffret_com" and not s.get("a_placer")), None) \
        or next((s for s in plan.get("symboles") or [] if s.get("genre") == "tableau" and not s.get("a_placer")), None)
    if not coffret:
        return
    niv_c = _niveau(coffret, plan)
    cadres = batiments(plan, niv_c)
    cadre_c = _cadre_de(cadres, float(coffret["x"]), float(coffret["y"]))
    if cadre_c is None:
        return
    pieces = {cle(p["nom"]): p for p in pieces_du_plan(plan)}
    for r in reseau:
        p = pieces.get(cle(r.get("Pièce")))
        if not p or p["niveau"] != niv_c:
            continue
        xs, ys = [q[0] for q in p["points"]], [q[1] for q in p["points"]]
        cadre = _cadre_de(cadres, (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)
        r["Bâtiment séparé"] = bool(cadre and cadre != cadre_c)


def _appliquer_tableau(projet: dict, plan: dict, decisions: list[dict], pos: dict) -> dict:
    projet = json.loads(json.dumps(projet))            # copie
    besoins = [dict(r) for r in projet.get("besoins") or []]
    reseau = [dict(r) for r in projet.get("reseau") or []]
    depart = repere(plan, "tableau")
    depart_com = repere(plan, "coffret_com") or depart
    mesures = longueurs_cables(plan)
    divs = divisionnaires_du_plan(plan) if depart else []
    if divs:                                 # chaque divisionnaire est un départ du tableau principal
        liste = [dict(r) for r in projet.get("divisionnaires") or []]
        for d in divs:
            distance = float(math.ceil(estimer_longueur(depart, [d["pos"]], plan) + RESERVE_TABLEAU * 2))
            ligne = next((r for r in liste if cle(r.get("Nom")) == cle(d["nom"])), None)
            if ligne is None:
                liste.append({"Nom": d["nom"], "Distance (m)": distance})
            else:
                ligne["Distance (m)"] = distance
        projet["divisionnaires"] = liste
    # un circuit nommé passe par toutes ses pièces : sa longueur se mesure sur tous ses points
    par_circuit: dict[tuple, list] = {}
    for k, (piece_k, app_k, circuit_k) in compter_plan(plan)[3].items():
        if circuit_k and k in pos:
            par_circuit.setdefault((cle(app_k), cle(circuit_k)), []).extend(pos[k])
    puissances = {}
    for s in plan.get("symboles") or []:
        if s.get("genre") == "radiateur":
            puissances.setdefault("radiateur", []).append(_nombre(s.get("puissance"), 1500))

    for d in decisions:
        if d["domaine"] != "elec" or d["final"] == d["T"] and not ((depart or d["cle"] in mesures) and d["final"]):
            continue
        piece, app, circuit = d["piece"], d["objet"], d["circuit"]
        lignes = [r for r in besoins if str(r.get("Appareil")) == app and cle(r.get("Pièce")) == cle(piece)
                  and cle(r.get("Circuit") if str(r.get("Circuit")) not in ("nan", "None") else "") == cle(circuit)]
        ara = araignee_du_circuit(plan, circuit)
        points = par_circuit.get((cle(app), cle(circuit))) or pos.get(d["cle"])
        # le divisionnaire reçoit les circuits partagés (prises, éclairage, volets…) de son niveau ; les gros appareils
        # (plaque, four, lave-linge, chauffe-eau…) restent sur le tableau principal pour ne pas surcharger son départ
        div = tableau_des_points(divs, points) if cle(piece) != cle(EXTERIEUR) else None
        if div and app not in PARTAGE and not div.get("cadre"):
            div = None                                  # gros appareil : sur le principal, sauf dans un bâtiment séparé
        depart_ligne = div["pos"] if div else depart
        longueur = mesures.get(d["cle"]) or (longueur_chainee(depart_ligne, points, plan, ara) if depart_ligne and points else None)
        if app in PARTAGE:
            if d["final"] <= 0:
                ids = {id(r) for r in lignes}
                besoins = [r for r in besoins if id(r) not in ids]
                continue
            if lignes:
                lignes[0]["Quantité"] = d["final"] - sum(int(_nombre(r.get("Quantité"), 1)) for r in lignes[1:])
                if lignes[0]["Quantité"] <= 0:
                    ids = {id(r) for r in lignes[1:]}
                    besoins = [r for r in besoins if id(r) not in ids]
                    lignes = lignes[:1]
                    lignes[0]["Quantité"] = d["final"]
            else:
                lignes = [{"Tableau": "Principal", "Pièce": piece, "Appareil": app, "Quantité": d["final"],
                           "Circuit": circuit, "Puissance (W)": 0, "Longueur (m)": 15}]
                besoins += lignes
        else:
            manque = d["final"] - len(lignes)
            if manque < 0:
                ids = {id(r) for r in lignes[manque:]}
                besoins = [r for r in besoins if id(r) not in ids]
                lignes = lignes[:manque]
            for _ in range(max(0, manque)):
                p_w = puissances.get("radiateur", [0]).pop(0) if app == "Chauffage électrique (radiateurs)" and puissances.get("radiateur") else 0
                r = {"Tableau": "Principal", "Pièce": piece, "Appareil": app, "Quantité": 1, "Circuit": circuit,
                     "Puissance (W)": p_w, "Longueur (m)": 15}
                besoins.append(r)
                lignes.append(r)
        for r in lignes:
            if longueur:
                r["Longueur (m)"] = longueur
            if depart:
                r["Tableau"] = div["nom"] if div else "Principal"

    # réseau : une ligne par pièce
    types = {cle(p["nom"]): p["type"] for p in pieces_du_plan(plan)}
    for d in decisions:
        if d["domaine"] != "reseau":
            continue
        piece, col = d["piece"], d["objet"]
        ligne = next((r for r in reseau if cle(r.get("Pièce")) == cle(piece)), None)
        if ligne is None:
            if d["final"] <= 0:
                continue
            type_ = EXTERIEUR if cle(piece) == cle(EXTERIEUR) else types.get(cle(piece), "Autre")
            ligne = {"Pièce": piece, "Type": type_, "RJ45": 0, "TV": 0, "PoE": 0, "Longueur (m)": 15}
            reseau.append(ligne)
        ligne[col] = d["final"]
        if depart_com and pos.get(d["cle"]):
            ligne["Longueur (m)"] = max(_nombre(ligne.get("Longueur (m)")) if d["final"] == d["T"] else 0,
                                        estimer_longueur(depart_com, pos[d["cle"]], plan))
    reseau = [r for r in reseau if any(_nombre(r.get(c)) for c in ("RJ45", "TV", "PoE")) or
              not any(d["domaine"] == "reseau" and cle(d["piece"]) == cle(r.get("Pièce")) for d in decisions)]
    marquer_batiments_separes(reseau, plan)

    # pièces : le plan fait référence pour le type et la surface
    # même liste et mêmes noms que le plan, dans le même ordre ; on ne garde en plus que l'extérieur et les pièces
    # encore utilisées par une ligne d'Ostal Tableau (pour ne rien perdre)
    anciens = {cle(r.get("Pièce")): dict(r) for r in projet.get("pieces") or []}
    pieces_t, vus = [], set()
    for p in pieces_du_plan(plan):
        if cle(p["nom"]) in vus:
            continue
        vus.add(cle(p["nom"]))
        r = anciens.get(cle(p["nom"]), {})
        r.update({"Pièce": p["nom"], "Type": p["type"], "Surface (m²)": p["surface"]})
        pieces_t.append(r)
    utilisees = {cle(r.get("Pièce")) for r in besoins + reseau}
    for k, r in anciens.items():
        if k not in vus and (k == cle(EXTERIEUR) or k in utilisees):
            pieces_t.append(r); vus.add(k)

    projet["besoins"], projet["reseau"], projet["pieces"] = besoins, reseau, pieces_t
    projet["boites_derivation"] = boites_derivation(plan)
    projet.pop("_id", None)
    return projet


def boites_derivation(plan: dict) -> list[dict]:
    """Araignées du plan pour le chiffrage d'Ostal Tableau : [{"Circuit": nom, "Points": points desservis}].

    Les points sont les symboles du même circuit, sans l'araignée ni les interrupteurs (leur phase passe par les points
    commandés) ni les symboles encore à placer. Une araignée sans circuit n'est pas comptée."""
    symboles = plan.get("symboles") or []
    boites = []
    for a in symboles:
        circuit = str(a.get("circuit") or "").strip()
        if a.get("genre") != "araignee" or not circuit:
            continue
        points = sum(1 for s in symboles if s.get("genre") not in ("araignee", "interrupteur") and not s.get("a_placer")
                     and cle(s.get("circuit")) == cle(circuit))
        boites.append({"Circuit": circuit, "Points": points})
    return boites


def _appliquer_plan(plan: dict, decisions: list[dict]) -> dict:
    plan = json.loads(json.dumps(plan))
    pieces = pieces_du_plan(plan)
    centres = {cle(p["nom"]): centre(p["points"]) for p in pieces}
    niveau_piece = {cle(p["nom"]): p["niveau"] for p in pieces}
    premier_niveau = next(iter(niveaux(plan)))
    attente = 0
    rangs: dict = {}
    for d in decisions:
        ecart = d["final"] - d["P"]
        if not ecart:
            continue
        if d["domaine"] == "elec":
            genre = GENRE_PAR_APPAREIL.get(d["objet"])
            circuit = d["circuit"]
        else:
            genre = GENRE_PAR_COLONNE.get(d["objet"])
            circuit = ""
        if not genre:
            continue

        def correspond(s):
            c = PAR_GENRE.get(s.get("genre"), {})
            if d["domaine"] == "elec":
                return (c.get("appareil") == d["objet"] and cle(piece_du_symbole(s, pieces, plan)) == cle(d["piece"])
                        and cle(s.get("circuit")) == cle(circuit))
            return c.get("colonne") == d["objet"] and cle(piece_du_symbole(s, pieces, plan)) == cle(d["piece"])

        if ecart > 0:
            cx, cy = centres.get(cle(d["piece"]), (None, None))
            for _ in range(ecart):
                if cx is None:          # pièce pas encore dessinée : symboles rangés à gauche du plan
                    x, y = -2.0 - (attente % 4) * 0.6, 0.6 * (attente // 4)
                    attente += 1
                else:                   # en rangées sous le nom de la pièce, sans se recouvrir
                    i = rangs[cle(d["piece"])] = rangs.get(cle(d["piece"]), -1) + 1
                    x, y = cx + 0.45 * (i % 5) - 0.9, cy + 0.7 + 0.45 * (i // 5)
                plan["symboles"].append({"id": "s" + secrets.token_hex(4), "genre": genre, "x": round(x, 2), "y": round(y, 2),
                                         "circuit": circuit, "a_placer": True, "piece_attendue": d["piece"],
                                         "niveau": niveau_piece.get(cle(d["piece"]), premier_niveau)})
        else:
            a_retirer = -ecart
            # d'abord les symboles encore « à placer », puis les derniers posés
            candidats = [s for s in plan["symboles"] if correspond(s)]
            candidats.sort(key=lambda s: (not s.get("a_placer"),))
            ids = {s["id"] for s in candidats[:a_retirer]}
            plan["symboles"] = [s for s in plan["symboles"] if s.get("id") not in ids]
    return plan


def apercu(plan: dict, projet: dict | None, priorite: str = "plan") -> dict:
    plan, projet = _preparer(plan, projet or {})
    decisions = comparer(plan, projet, priorite)
    changements = [d for d in decisions if d["sens"] != "egal"]
    return {"changements": changements,
            "vers_tableau": sum(1 for d in changements if d["final"] != d["T"]),
            "vers_plan": sum(1 for d in changements if d["final"] != d["P"]),
            "conflits": sum(1 for d in changements if d["sens"] == "conflit")}


def ecarts_longueurs(avant: dict | None, apres: dict) -> list[dict]:
    """Longueurs de câble qui changeraient dans Ostal Tableau (lignes d'appareils et de réseau déjà présentes)."""
    if not avant:
        return []
    sortie = []
    for cle_liste, objet in (("besoins", "Appareil"), ("reseau", None)):
        anciens = {}
        for r in avant.get(cle_liste) or []:
            anciens[(cle(r.get("Pièce")), cle(r.get(objet) if objet else "Réseau"), cle(r.get("Circuit") if objet else ""))] = r
        for r in apres.get(cle_liste) or []:
            k = (cle(r.get("Pièce")), cle(r.get(objet) if objet else "Réseau"), cle(r.get("Circuit") if objet else ""))
            a = anciens.get(k)
            if a is not None and _nombre(a.get("Longueur (m)")) != _nombre(r.get("Longueur (m)")):
                sortie.append({"piece": r.get("Pièce"), "objet": r.get(objet) if objet else "Réseau",
                               "circuit": (r.get("Circuit") or "") if objet else "",
                               "avant": _nombre(a.get("Longueur (m)")), "apres": _nombre(r.get("Longueur (m)"))})
    return sortie


def synchroniser(plan: dict, projet: dict | None, ident_tableau: str, priorite: str = "plan") -> tuple[dict, dict]:
    """→ (nouveau plan, nouveau projet d'Ostal Tableau)."""
    projet = dict(projet or {"nom": plan.get("nom", ident_tableau), "besoins": [], "reseau": [], "pieces": []})
    projet["_id"] = ident_tableau
    plan, projet = _preparer(plan, projet)
    decisions = comparer(plan, projet, priorite)
    _, _, pos, _ = compter_plan(plan)
    nouveau_projet = _appliquer_tableau(projet, plan, decisions, pos)
    nouveau_plan = _appliquer_plan(plan, decisions)
    # nouvelle référence : ce sur quoi les deux sont désormais d'accord
    e, r, _, _ = compter_plan(nouveau_plan)
    nouveau_plan["sync"] = {"tableau": ident_tableau, "quand": datetime.now().isoformat(timespec="seconds"),
                            "elec": {k: v for k, v in e.items() if v}, "reseau": {k: v for k, v in r.items() if v},
                            "noms": {p["id"]: p["nom"] for p in pieces_du_plan(nouveau_plan) if p.get("id")}}
    nouveau_plan["lien_tableau"] = ident_tableau
    return nouveau_plan, nouveau_projet


# ---------------------------------------------------------------- fichiers d'Ostal Tableau

def lire_projet_tableau(dossier: Path, ident: str) -> dict | None:
    f = dossier / f"{ident}.json"
    if not f.exists():
        return None
    return json.loads(f.read_text(encoding="utf-8"))


def ecrire_projet_tableau(dossier: Path, ident: str, projet: dict) -> Path | None:
    """Écrit le projet ; copie d'abord l'ancien dans projets/_avant_synchro (10 gardés)."""
    f = dossier / f"{ident}.json"
    copie = None
    if f.exists():
        d = dossier / "_avant_synchro"
        d.mkdir(exist_ok=True)
        copie = d / f"{ident}_{datetime.now():%Y-%m-%d_%H%M%S}.json"
        copie.write_bytes(f.read_bytes())
        for vieux in copies_datees(d, ident)[:-10]:
            vieux.unlink(missing_ok=True)
    projet.setdefault("nom", ident)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(projet, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(f)
    return copie
