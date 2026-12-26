<p align="center"><img src="ostal_plan/page/icone.svg" width="96" height="96" alt="Icône Ostal Plan"></p>

# Ostal Plan (version 0.36.2)

Le plan de la maison, en 2D et en 3D, relié à **Ostal Tableau** dans les deux sens. Tout reste sur ce PC
(serveur local `http://localhost:5260`, aucune donnée en ligne).


> ⚠️ **Avertissement** : Ostal est une aide pour préparer un projet de maison et d'installation électrique.
> Il ne remplace ni un électricien, ni la norme NF C 15-100, ni l'attestation Consuel. Faites vérifier les résultats
> par un professionnel avant tous travaux. Logiciel fourni « tel quel », sans garantie.

## Installation (Windows)

1. Dézipper dans `C:\Projets` : le dossier doit être `C:\Projets\ostal-plan` (à côté de `ostal-tableau`).
2. Dans PowerShell :
   ```powershell
   cd C:\Projets\ostal-plan
   powershell -ExecutionPolicy Bypass -File .\installer.ps1
   ```
3. Double-clic sur `lancer.bat` (sans fenêtre noire, le navigateur s'ouvre) ; `arreter.bat` pour arrêter.
   Avec le correctif du portail, la tuile « Ostal Plan » fait la même chose.

Python 3.11 ou plus, sans aucune bibliothèque à installer.

## Dessiner

- **Pièce** (cliquer-glisser un rectangle) ou **Pièce libre** (un clic par angle, double-clic pour fermer) :
  les murs sont dessinés autour, la surface et les cotes sont calculées. Les pièces voisines partagent leur mur.
- **Mur** seul, **Porte**, **Fenêtre**, **Baie vitrée** coulissante (clic sur un mur), **Mesure**.
- **Symboles** : prises, prises 20 A, plan de travail, points lumineux, appliques, gros électroménager, radiateurs
  (puissance), VMC, volets, prise extérieure, recharge de véhicule, pompe à chaleur, RJ45, TV, PoE, tableau
  électrique, coffret de communication, interrupteurs.
- **Sélection** : modifier à droite (nom, type, largeur, profondeur, circuit…), glisser pour déplacer, tirer les coins
  d'une pièce ; Suppr pour effacer ; Ctrl+Z / Ctrl+Y ; molette = zoom, clic droit ou Espace + glisser = déplacement.
- **Fond de plan** : photo ou scan, « Mettre à l'échelle » (deux points + distance réelle), opacité, puis décalquer.
- **Import DXF** : un plan DXF (AutoCAD, LibreCAD, architecte) se pose en fond **directement à la bonne échelle**, avec le choix des calques à afficher. Le DWG doit être enregistré en DXF avant.
- **Vue 3D** : murs à la hauteur sous plafond, portes et fenêtres découpées, symboles à leur hauteur de pose.
- **Exporter** : PNG, SVG, impression / PDF.

## Nouveautés 0.3.4 : retours d'utilisation

- Les noms et surfaces des pièces passent au-dessus des cercles Ø 1,50 m (plus pâles, placés loin du nom) ; cotes plus grandes.
- Accessibilité : « Demi-tour impossible » affiché dans chaque pièce concernée (WC compris, avec la largeur qui manque),
  et alerte « Aucune porte » pour une pièce sans porte.
- Bouton « ⤢ Ajuster à l'écran » (touche F) ; la vue reste centrée quand la fenêtre change de taille.
- Panneau de droite en deux onglets : « Propriétés » (sélection, accessibilité, pièces) et « ⚙ Réglages » (plan,
  affichage, niveau, toit, fond).
- Palette repliable ; électricité rangée par catégories (prises, éclairage, électroménager, chauffage, véhicule) ;
  plus de barres de défilement horizontales.

## Nouveautés 0.3.3 : surfaces gardées (🔒)

- Les pièces créées par surface (« Pièce par surface », « Maison par surfaces ») gardent leur surface : quand un mur change
  leur largeur, leur profondeur s'adapte (ou l'inverse). Le mur qui compense est pris côté couloir / pièce libre, sinon la
  pièce avance seule vers l'extérieur ; si toutes les voisines sont gardées, le mouvement est refusé avec un message.
- Case « 🔒 Garder cette surface » dans les propriétés d'une pièce ; bouton « 🔒 Garder les surfaces actuelles » (ou
  « 🔓 Libérer ») sous la liste des pièces. Couloirs et dégagements ne sont jamais gardés : ils servent d'ajustement.
- Une pièce dont la surface réelle s'écarte de sa surface gardée s'affiche en orange « réelle / voulue ».
- Aimant : un mur tiré se colle contre le mur d'une pièce voisine à moins de 15 cm.

## Nouveautés 0.3.1 : murs liés

- **🔗 Murs liés** (panneau Plan, coché par défaut) : sélectionne une pièce et tire la poignée carrée au milieu d'un côté ;
  les murs alignés des pièces collées suivent, sans trou ni chevauchement (l'une grandit, l'autre rétrécit, total
  inchangé). Un mur extérieur tiré agrandit toute la façade. Les coins bougent les deux murs. Alt = cette pièce seule.
- « Surface voulue », largeur et profondeur passent par le même mécanisme : on bouge de préférence un mur intérieur, pour
  garder le contour de la maison.
- Une pièce lâchée **sur une autre** échange sa place avec elle (meubles et symboles suivent) ; lâchée **à cheval** sur ses
  voisines, elle revient à sa place ; posée à l'écart, elle reste où elle est. Les pièces qui se chevauchent sont en rouge.

## Nouveautés 0.3

- **Couloir** dans « 🏠 Maison par surfaces » (coché par défaut, largeur 1,20 m) : les pièces sont réparties des deux côtés
  d'un couloir qui traverse la maison ; chaque pièce reçoit une porte sur le couloir (les petites pièces se rangent le
  long du couloir, la grande pièce de la colonne prend une forme en L), plus une porte d'entrée au bout du couloir.
- **♿ Accessibilité fauteuil roulant** (panneau de droite) : vérifie les portes (0,80 m, entrée 0,90 m, 0,90 m conseillé),
  la largeur des couloirs (0,90 m, 1,20 m conseillé), le cercle de rotation Ø 1,50 m libre de meubles (séjour, cuisine,
  salle d'eau, une chambre), 0,90 m de passage autour du lit, la place de transfert à côté des WC, et sur plusieurs
  niveaux les pièces indispensables de plain-pied. Les cercles et les problèmes s'affichent sur le plan ; un clic dans
  la liste montre l'endroit. Une porte peut être marquée « Porte d'entrée ». Repères indicatifs, pas une attestation.
- **Sélection multiple** : glisser sur une zone vide trace un cadre ; Maj+clic ajoute ou retire un élément ; glisser l'un
  d'eux déplace tout le groupe ; flèches du clavier = 5 cm (Maj + flèche = 50 cm) ; Suppr efface la sélection.
  La vue se déplace avec le clic droit, le clic molette ou Espace + glisser.

## Surfaces (0.2.1)

- **Surface voulue** d'une pièce (panneau de droite) : la pièce s'ajuste en gardant ses proportions, sa largeur ou sa
  profondeur (forme libre : agrandie ou réduite).
- **➕ Pièce par surface** : nom, type, surface, largeur facultative ; posée contre les pièces existantes.
- **🏠 Maison par surfaces** : liste des pièces et surface totale facultative (le reste devient un dégagement) ; les pièces
  sont rangées en rectangles accolés, aux surfaces exactes, sur le niveau affiché.

## Nouveautés 0.2

- **Étages** : barre « Niveau » au-dessus du plan (➕ Étage, ➕ Sous-sol, renommer, supprimer), hauteur et altitude de
  chaque niveau ; le niveau du dessous apparaît en transparence ; **escalier** (repères) avec largeur, longueur, sens ; **trappe de combles** (échelle escamotable) posée au plafond du niveau où elle s'ouvre, son arrivée en pointillés au niveau du dessus.
  En 3D, les niveaux sont empilés avec leurs dalles et les escaliers montent au niveau suivant.
- **Câbles** : outil « Câble » pour tracer le chemin d'un circuit depuis le tableau ; il se relie tout seul à l'appareil
  d'arrivée (ou à son circuit). La longueur mesurée (chemin + montée + descente + changement d'étage) remplace
  l'estimation envoyée à Ostal Tableau.
- **Interrupteurs** reliés aux lumières (« Relier des lumières ») ; deux interrupteurs sur une lumière = va-et-vient.
- **Meubles et équipements** (lits, armoire, canapé, table, cuisine, frigo, sanitaires, voiture, établi…) : rotation
  (touche R), dimensions ; rendus en 3D.
- **Toit** en 3D : deux pentes, quatre pentes ou plat, pente réglable ; portes en 3D (vantail entrouvert).
- Options de la vue 3D : toit, tous les niveaux ou seulement jusqu'au niveau affiché, meubles, prises et lumières.

## Lien avec Ostal Tableau (bouton « ⚡ Synchroniser avec Tableau »)

Fusion à trois voies, à partir de la dernière synchronisation :

- ce qui a changé **sur le plan** part dans Ostal Tableau (lignes d'appareils par pièce et par circuit, prises
  réseau, pièces avec type et surface, **longueurs de câble estimées** depuis le symbole « Tableau électrique ») ;
- ce qui a changé **dans Ostal Tableau** revient sur le plan : symboles **orange « à placer »** au centre de la pièce
  (ou à gauche du plan si la pièce n'est pas encore dessinée), ou symboles retirés ;
- ce qui a changé **des deux côtés** est un conflit : tu choisis qui a raison ;
- les appareils qu'Ostal Plan ne connaît pas (« Autre appareil »…) et les réglages d'Ostal Tableau (puissance,
  tableau divisionnaire) sont conservés.

Le champ **Circuit** d'un symbole correspond à la colonne Circuit d'Ostal Tableau. Avant chaque échange, l'ancien
projet d'Ostal Tableau est copié dans `ostal-tableau\projets\_avant_synchro`. Dans Ostal Tableau, rouvrir le projet
(Ouvrir) pour voir les changements.

## Données

- Plans : `donnees\plans\*.json` ; copie datée à chaque enregistrement (30 gardées) dans
  `<dossier>\Ostal-Plan` si la variable `OSTAL_SAUVEGARDE_DISQUE` indique un dossier de sauvegarde.
- Projets d'Ostal Tableau : `..\ostal-tableau\projets` (ou variable `OSTAL_TABLEAU_PROJETS`).

## Sécurité

Le serveur n'écoute que `127.0.0.1` ; il refuse toute adresse non locale, et toute écriture sans l'en-tête `X-Ostal: 1`
ou venant d'une autre page web. Content-Security-Policy stricte (aucun script ni style d'ailleurs).

## Tests

`.venv\Scripts\python -m pip install pytest` (une seule fois), puis `.venv\Scripts\python -m pytest tests`

`unittest discover` ne suffit pas : il oublie, sans le dire, les tests écrits en simples fonctions.

## Nouveautés 0.36.2 : la surface sur la même ligne

- **Zonage et noir et blanc** : quand le nom et la surface ne tiennent pas l'un sous l'autre, ils s'écrivent sur une seule
  ligne (« Couloir · 6,0 m² »), à l'horizontale ou à la verticale. La surface n'est retirée que si cela ne tient toujours pas.

## Nouveautés 0.36.1 : textes et nord des deux dessins

- **Noms des pièces** (zonage et noir et blanc) : le texte reste toujours dans sa pièce, en largeur comme en hauteur. S'il ne
  tient pas, la zone disparaît, puis la surface, puis le nom rapetisse. Dans une pièce étroite et haute, il s'écrit à la verticale ;
  une gaine trop petite pour un mot reste sans texte.
- **Flèche du nord** : le « N » reste dans la feuille et à l'endroit, quel que soit l'angle.
- **Zonage en A3** : choix du papier dans « Exporter », pour les grands plans ou un bâtiment séparé.

## Nouveautés 0.36.0 : zonage jour/nuit et plan noir et blanc

- **Zonage jour/nuit** (Réglages → Plan et affichage) : pièces colorées en jour, nuit, services et circulations, avec un motif
  et le nom de la zone. Classement d'après le type de pièce, modifiable par « Zone » dans les propriétés et enregistré avec
  le plan. Tableau des m² et pourcentages par niveau et au total ; export PDF, une page par niveau.
- **Plan noir et blanc** (Exporter, PDF ou SVG) : murs pleins, pièces en blanc, extérieur tramé, sans prises, câbles ni cotes.
  Au choix : noms et surfaces, meubles, papier A4 ou A3. Échelle ronde, barre d'échelle et flèche du nord si elle est posée.

## Nouveautés 0.35.1 : import DXF plus précis

- DXF / PDF → murs : un petit bout de mur est gardé seulement si une vraie cloison s'appuie dessus. Les petits meubles
  dessinés en T ne sont plus pris pour des murs.
- Noms des pièces : « WC » reste toujours en capitales, même écrit « wc 1,8 m2 » ou « WC 2 » sur le plan.
- Tests : ils passent sous Windows sans réglage particulier.

## Nouveautés 0.35.0 (déjà dans la 0.33.1) : sauvegardes plus sûres

- Le ménage des copies datées ne confond plus deux noms qui commencent pareil (« Ma maison » et « Ma maison plain-pied ») :
  30 copies sont gardées pour chaque plan.
- « Synchroniser avec Tableau » fait aussi une copie datée du projet d'Ostal Tableau (dossier `Ostal-Tableau`, à côté de `Ostal-Plan`).
- Enregistrer un plan qui porte le nom d'un autre, ou qui a été enregistré ailleurs entre-temps (autre onglet, téléphone),
  demande confirmation au lieu de l'écraser.
- Si la copie datée ne peut pas se faire (disque absent, plein…), le message d'enregistrement le dit.

## Nouveautés 0.34.4

- DXF / PDF → murs : un petit bout de mur entre une porte et une cloison en T n'est plus perdu (la porte ne devenait plus un grand passage).
- Noms des pièces : sigles gardés en capitales (SDB, WC) et accents remis (DEGAGEMENT → Dégagement).

## Nouveautés 0.34.2

- Export DXF : les caractères absents des DXF classiques sont simplifiés au lieu de devenir « ? » (CO₂ → CO2).

## Nouveautés 0.34.1 : export DXF plus propre

- Fenêtres et baies dessinées comme sur un plan d'architecte : appuis de part et d'autre et double trait de vitrage
  dans l'épaisseur du mur (le mur ne paraît plus troué).
- Portes : vantail ouvert à 90° et arc de battement, sans trait en travers du passage.
- Symboles nommés en clair (« Prise (circuit 20 A) », « Coffret de communication »…) au lieu du nom interne.
- Plus aucun trait de mur écrit deux fois (murs partagés par deux pièces).

## Nouveautés 0.34.0 : PDF en murs, export DXF

- **PDF dessiné en traits** (export d'un logiciel d'architecte, pas un scan) : bouton « 🧱 Transformer les traits en
  murs et pièces » dans « Fond de plan », comme pour un DXF (murs, pièces nommées, portes et baies).
- **Exporter → Plan DXF (AutoCAD)** : le plan en DXF, en millimètres, calques MURS (deux faces, ouvertures
  libres), OUVERTURES, PIECES, TEXTES et SYMBOLES, un niveau à côté de l'autre. Lisible par AutoCAD, LibreCAD,
  DraftSight… et réimportable dans Ostal Plan. Accents en Windows-1252 (comme les DXF classiques).
- Détection des murs : les traits qui dépassent un peu dans le mur rejoint (fréquent dans les DXF) sont raccordés.

## Nouveautés 0.33.0 : pièces et portes trouvées dans le DXF

- Le bouton devient **🧱 Transformer les traits en murs et pièces** : en plus des murs, chaque zone fermée par les
  murs devient une pièce, nommée d'après le texte écrit dedans (« SEJOUR 42 m2 » → Séjour, type Séjour ;
  « CH. 1 » → Chambre ; SDB, WC, DGT, CELLIER… reconnus), sinon « Pièce 1, 2… ».
- Les trous entre deux murs alignés deviennent des ouvertures : porte jusqu'à 1,30 m, baie au-delà en façade,
  passage sans porte au-delà à l'intérieur.
- Les pièces tracées à la main sur cet étage sont gardées (pas de doublon).
- Propriétés d'une pièce : en plus de la surface à l'axe des murs, la **surface au sol entre les murs**.

## Nouveautés 0.32.0 : plan PDF en fond

- « Fond de plan » accepte un **PDF** (plan de permis, plan d'architecte). Il est posé à l'échelle écrite sur le
  plan (« Échelle 1/100 », « 1:50 »…) quand Ostal Plan la trouve, sinon à 1/100.
- « Échelle du plan : 1 / … » pour la corriger, « Page du PDF » pour choisir la page (plans de plusieurs pages).
  « Mettre à l'échelle » fonctionne aussi et tient l'échelle à jour.
- L'affichage du PDF utilise pdf.js (Mozilla, licence Apache 2.0), fourni avec Ostal Plan : rien à installer.

## Nouveautés 0.31.0 : les traits du DXF deviennent des murs

- Dans « Fond de plan », après l'import d'un DXF : bouton **🧱 Transformer les traits en murs**. Les murs dessinés en
  double trait (leurs deux faces) deviennent de vrais murs du plan, posés exactement sur le fond, avec leur épaisseur.
- Les portes restent ouvertes, les angles et les cloisons en T sont raccordés, un doublage ou un vitrage dessiné
  dans l'épaisseur est compté avec le mur, un petit élément isolé (meuble) est écarté.
- Ne laisser cochés que les calques des murs avant de cliquer. Un nouvel essai remplace les murs du précédent
  sur cet étage ; Ctrl+Z annule.

## Nouveautés 0.30.1

- Le DXF importé est posé à droite de ce qui est déjà dessiné (2 m d'écart) au lieu de se cacher sous les pièces, et la vue s'ajuste pour montrer les deux.
- Sous le bouton de fichier, « Fond chargé : nom du fichier » indique ce qui est en fond.

## Nouveautés 0.30.0 : import DXF

- **Fond de plan → fichier .dxf** : le dessin est lu dans le navigateur (rien n'est envoyé) et posé à la bonne échelle grâce aux unités du fichier (mm, cm, m…). Si le fichier n'indique pas d'unité, elle est devinée d'après la taille, et un message invite à vérifier une cote.
- Lignes, polylignes (avec arcs), cercles, arcs, ellipses, splines (approchées), textes, blocs (portes, fenêtres…) et cotations. Les hachures, l'espace papier, les calques éteints ou gelés et les traits perdus loin du dessin sont écartés.
- **Liste des calques** sous le fond : décocher les cotes, hachures ou meubles pour y voir clair ; le dessin reste en place.
- DWG et DXF binaire : message expliquant d'enregistrer en DXF texte.
- Étape suivante prévue : transformer les traits du DXF en vrais murs.

## Nouveautés 0.29.1

- Mention « à titre indicatif » sous le panneau 🧱 Isolation des parois et à la fin du rapport Isolation (PDF) :
  les prix, les quantités et les pertes de chaleur sont des estimations, à vérifier avant de commander ; les calculs
  simplifiés ne remplacent pas une étude thermique, un DPE ou l'avis d'un professionnel.

## Nouveautés 0.29.0 : isolation des parois

- **Réglages → 🧱 Isolation des parois** : mur porteur, isolant et épaisseur des murs extérieurs (doublage ou ITE), du toit
  (combles perdus, rampants, toit plat) et du sol (terre-plein, vide sanitaire, sous-sol), fenêtres, porte d'entrée,
  ventilation, ponts thermiques et température voulue. Pour chaque paroi : R de l'isolant, U de la paroi et repère
  (maison neuve RE 2020 performante, ou seuils des aides à la rénovation : murs R 3,7, combles R 7, rampants R 6, sol R 3).
- Une pièce peut avoir un autre isolant de murs (garage non isolé, extension) : propriétés de la pièce.
- **Pertes de chaleur pièce par pièce** : murs donnant dehors ou sur une pièce non chauffée, fenêtres et portes, plafond
  sous le toit, sol, renouvellement d'air et ponts thermiques. Dès qu'un réglage d'isolation est fait, « Chauffage par
  pièce » utilise ce calcul au lieu de la règle rapide du volume (bouton « Revenir à la règle rapide »).
- **Exporter → Isolation (PDF)** : les parois et leurs repères, les pertes par pièce et d'où part la chaleur, les surfaces
  à isoler, le nombre de rouleaux, panneaux ou sacs, pare-vapeur, plaques et un coût indicatif ; **Pertes de chaleur (CSV)**.
- **Vue 3D → 🧱 Isolation** : couches d'isolant contre les murs extérieurs, sur le plafond sous les combles et sur le sol.
- Calcul simplifié pour comparer des choix : il ne remplace ni l'étude thermique RE 2020, ni un audit énergétique.

## Nouveautés 0.28.6

- Réglages → Toit : « Bâtiments séparés (annexe, garage) » = comme la maison ou toit plat (`toit.annexes`).

## Nouveautés 0.28.5

- Vue 3D : un long mur bordé par une pièce haute (atelier à 4 m) puis par des pièces ordinaires ne monte plus à 4 m
  sur toute sa longueur ; la hauteur suit chaque pièce, morceau par morceau (le toit de l'annexe n'est plus caché).

## Nouveautés 0.28.4

- Vue 3D : les pièces que le toit principal ne couvre pas ont maintenant un toit. Une partie accolée qui dépasse (cellier)
  reçoit un toit plat ; un bâtiment séparé (annexe) reçoit son propre toit, de la même forme que la maison. La véranda
  (pergola) et les pièces à hauteur propre (atelier, toit plat à leur hauteur) ne changent pas.

## Nouveautés 0.28.3

- Accessibilité : une pièce qu'on rejoint par une baie vitrée (véranda, porte-fenêtre) n'est plus signalée
  « aucune porte ».

## Nouveautés 0.28.2

- Correction : les lumières d'une pièce plus haute que l'étage (atelier à 4 m) restaient sur le tableau principal au
  lieu du divisionnaire de leur bâtiment, avec une longueur de câble mesurée depuis la maison.

## Nouveautés 0.28.1

- La synchronisation envoie à Ostal Tableau la liste des araignées (circuit et nombre de points desservis, sans les
  interrupteurs) : Tableau compte les boîtes de dérivation et leurs bornes dans le matériel et le chiffrage
  (Ostal Tableau 0.17.2 ou plus).

## Nouveautés 0.28.0

- **Plomberie à plusieurs nourrices** : une nourrice dans un bâtiment séparé (annexe) est alimentée depuis la principale
  (celle du filtre ou de l'adoucisseur) par un tube PE Ø25 enterré à 80 cm, compté dans le matériel ; chaque point d'eau
  part de la nourrice la plus proche de son bâtiment (pièces qui se touchent), jamais d'un tuyau qui traverserait le
  jardin ; le dossier indique laquelle.
- **Petit chauffe-eau sur place** (à 1,5 m au plus d'un point d'eau, sous un évier ou un lave-mains) : ce point n'a plus
  de tuyau d'eau chaude depuis la nourrice.

## Nouveautés 0.27.4

- **Plaque de cuisson triphasée** (symboles, Électroménager) : pour une maison en triphasé, envoyée à Ostal Tableau comme
  « Plaque de cuisson triphasée » (répartie sur les 3 phases au lieu de 7 kW sur une seule).

## Nouveautés 0.27.3

- **Corbeille des plans** (fenêtre « Ouvrir », bouton 🗑 devant chaque plan sauf celui ouvert) : le plan est déplacé dans
  le sous-dossier `corbeille` du dossier des plans, rien n'est effacé ; les copies datées restent aussi sur D:.
  Le projet Ostal Tableau lié n'est pas touché.

## Nouveautés 0.27.2

- **Salle de sport** : tapis de marche adapté (mains courantes longues), tapis de course, vélo d'appartement, vélo
  semi-allongé, elliptique, rameur, cage de musculation, banc réglable, station à poulies, rack à haltères, support à disques et tapis de sol
  (ignoré par la vérification fauteuil roulant).

## Nouveautés 0.27.1

- **Réserve d'atelier** : meubles « Rack à pneus (2 jeux de roues) » et « Armoire à produits (huiles, solvants,
  aérosols) avec bac de rétention ».

## Nouveautés 0.27.0

- **Hauteur sous plafond par pièce** (propriétés d'une pièce, vide = celle du niveau) : pour un atelier avec pont
  élévateur, un garage haut… Les murs qui bordent la pièce montent à sa hauteur, la pièce a son toit plat à part en 3D
  (hors du grand toit), et les symboles au plafond (lumières, détecteurs) y sont posés pour les longueurs de câble.
- **Atelier** : meubles « Pont élévateur 2 colonnes » (colonnes limitées au plafond de la pièce en 3D, bras en tirets
  sur le plan), « Démonte-pneu », « Équilibreuse de roues », « Poste à souder », « Servante d'atelier », « Compresseur » ;
  symboles électriques « Pont élévateur », « Compresseur d'air », « Prise 32 A (poste à souder) » (groupe Atelier),
  envoyés à Ostal Tableau 0.17.0.

## Nouveautés 0.26.4

- **Table à dessin réglable (hauteur et inclinaison)** (meubles, chambre) : plateau incliné sur un pied central en 3D.

## Nouveautés 0.26.3

- **Coin couture** : meubles « Machine à coudre » et « Surjeteuse » (posées sur la table, à 0,75 m en 3D) et « Meuble à
  tiroirs (fils, aiguilles, accessoires) ».

## Nouveautés 0.26.2

- **Tirette ou bouton d'appel** (repères) : à côté d'une douche, d'un WC ou d'un lit, pour appeler en cas de malaise ou
  de chute (alarme sans fil, rien n'est envoyé à Ostal Tableau).

## Nouveautés 0.26.1

- **Table extensible** (meubles, séjour) : 1,60 × 0,90 m fermée, rallonges de 0,80 m dessinées en tirets de part et
  d'autre (champ `allonge` du meuble, modifiable).

## Nouveautés 0.26.0

- **Cuisine à hauteur variable** : meubles « Meuble haut motorisé (descend de 50 cm) », « Meuble haut à panier
  escamotable » (posés au mur à 1,45 m en 3D, en tirets sur le plan) et « Plan de travail réglable motorisé (70 à
  110 cm, vide dessous) ». Ces trois meubles ne gênent pas la vérification fauteuil roulant. Nouveau champ `z` du
  catalogue des meubles : hauteur de pose au-dessus du sol.

## Nouveautés 0.25.6

- **Chambre avec appareils médicaux** : meubles « Concentrateur d'oxygène » et « Bouteille d'oxygène de secours »,
  symbole « Balisage lumineux (veilleuse basse) » (Éclairage, envoyé à Ostal Tableau comme un point d'éclairage).

## Nouveautés 0.25.5

- **Entrée** : meubles « Banc d'entrée (rangement à chaussures dessous) » et « Tapis gratte-pieds encastré » (ignoré par
  la vérification fauteuil roulant : il est au ras du sol), repère « Détecteur de présence (allume la lumière) ».

## Nouveautés 0.25.4

- **Étagères** (meubles, cellier / buanderie) : rangement ouvert de 1,00 × 0,40 m, 2 m de haut ; tablettes visibles
  sur le plan et en 3D.

## Nouveautés 0.25.3

- **Local technique** : nouveaux symboles « Extincteur (CO₂ 2 kg près du tableau) » et « Grille d'aération (haute ou
  basse) » (repères), « Détecteur de fuite d'eau (au sol) » (plomberie) et « Coffret de protection solaire (DC/AC) »
  (solaire). Repères seulement : rien n'est envoyé à Ostal Tableau.

## Nouveautés 0.25.2

- **Bouche d'extraction VMC** (repères) : bouche ronde au plafond des pièces humides (cuisine, salle de bain, WC,
  buanderie), en plus du caisson VMC déjà présent.

## Nouveautés 0.25.1

- **Étendoir à linge au plafond** (meubles, buanderie) : barres à poulies remontées sous le plafond ; en tirets sur le plan,
  à 30 cm sous le plafond en 3D, et ignoré par la vérification fauteuil roulant (il ne gêne pas le passage).

## Nouveautés 0.25.0

- **Véranda** (propriétés d'une pièce : « 🌤 Véranda : toit en pergola bioclimatique ») : en 3D, poteaux et cadre alu avec
  lames orientables (« Lames ouvertes » pour les voir ouvertes) ; la véranda n'est pas comptée sous le toit de la maison.
- **Baie pliante en accordéon** (propriétés d'une baie vitrée : Ouverture) : vantaux d'environ 1 m en zigzag sur le plan,
  montants entre les vantaux en 3D ; seuil plat.

## Nouveautés 0.24.2

- Meubles de chambre : **table de chevet** (pour un appareil de nuit et un chargeur) et **rangement bas à jouets** (fixé au
  mur, angles arrondis).

## Nouveautés 0.24.0

- **Coin de jeu en mousse** (Meubles et équipements, pièce Chambre) : plate-forme de jeu en mousse (muret rembourré et
  panneaux transparents sur trois côtés, avant ouvert), escalier en mousse avec main courante, toboggan en mousse à rebords,
  tapis amortissant, cabane au sol avec toit en toile suspendu. Hauteur du plancher réglable ; en 2D et en 3D.
- Bloc **🧸 Coin de jeu en mousse** (quand il y en a un) : plancher à 60 cm au plus, tapis qui dépasse d'au moins 30 cm
  tout autour, rien de dur à moins de 50 cm, escalier et toboggan collés à la plate-forme, arrivée du toboggan dégagée
  sur 1 m (`page/jeux.js`) ; contre un mur, le tapis n'a pas à dépasser de ce côté (0.24.1). Indicatif : à faire valider
  par les soignants selon l'enfant.

## Nouveautés 0.23.1

- Synchronisation avec Ostal Tableau : les prises réseau des pièces d'un **autre bâtiment** que le coffret de
  communication (atelier, garage séparé) sont marquées « Bâtiment séparé » ; Ostal Tableau les dessert alors par une
  seule liaison (fibre, Ethernet extérieur ou pont Wi-Fi) et un switch local. Un autre étage du même bâtiment n'est pas
  « séparé ».

## Nouveautés 0.23.0

- **⚡ Volumes de la salle de bain** (Propriétés) : volumes 1 et 2 de la NF C 15-100 dessinés autour de chaque baignoire et
  douche (bac : volume 1 au-dessus, volume 2 sur 0,60 m ; douche à l'italienne : 1,20 m autour de l'arrivée d'eau, prise au
  centre de la douche dessinée, puis 0,60 m). Prises, interrupteurs, thermostat et gros appareils dans un volume : interdit ;
  luminaires, sèche-serviettes, VMC et chauffe-eau : précaution rappelée (TBTS, classe II, IPX4). Un mur arrête les volumes.
- **Hauteurs de pose** (♿ Accessibilité) : champ « Hauteur de pose » sur chaque symbole (repris en 3D) ; commandes,
  thermostat et visiophone entre 0,90 et 1,30 m, tableau entre 0,75 et 1,30 m, et une prise entre 0,90 et 1,30 m à côté de
  l'interrupteur dans chaque pièce de l'unité de vie (arrêté du 24 décembre 2015).
- **Métrés de finition** (Exporter, PDF et CSV) : sol, plafond, murs à peindre (portes, fenêtres et baies déduites) et
  plinthes par pièce et par niveau, et quantités à acheter avec 10 % de chute.
- **Chauffage par pièce** (Exporter) : puissance conseillée = volume × W/m³ selon l'isolation et le climat (Réglages →
  Chauffage et soleil), comparée aux radiateurs posés ; total des pièces chauffées par la PAC. Estimation rapide, pas une
  étude thermique.
- **☀ Soleil réel en 3D** : latitude (Réglages), mois et heure solaire ; l'ombre suit la flèche du nord.

## Nouveautés 0.22.0

- Tableau divisionnaire dans un bâtiment séparé (garage, atelier) : les pièces qui se touchent forment un bâtiment ;
  un divisionnaire posé dans un autre bâtiment que le tableau principal ne reçoit que les circuits de ce bâtiment,
  gros appareils compris, au lieu de tout le niveau.

## Nouveautés 0.21.1

- Barres de défilement horizontale et verticale sur le plan 2D (PC) dès que le zoom ne montre plus toute la maison :
  faire glisser le curseur, ou cliquer de part et d'autre pour avancer d'un écran.

## Nouveautés 0.21.0

- Traitement de l'eau (groupe Plomberie) : filtre à sédiments, adoucisseur (dureté réglable, repère de résine et de
  sel par an) et robinet d'eau non adoucie pour boire. Le dossier plomberie gagne le schéma « Traitement de l'eau »
  (by-pass, piquage de l'eau non adoucie, évacuation avec garde d'air) et le matériel ; alertes s'il manque la prise,
  l'évacuation ou le robinet d'eau à boire près de l'adoucisseur.

## Nouveautés 0.20.2

- Au doigt, le plan se consulte sans rien bouger : glisser déplace la vue, toucher sélectionne (« 📋 Détails » pour
  voir ou changer). Le bouton « ✏️ Modifier » permet de déplacer pièces et symboles au doigt.

## Nouveautés 0.20.0

- Sur le téléphone : accès par Tailscale (`tailscale serve --bg --https=8447 5260`, une fois sur le PC), page
  installable comme une application (manifeste, icônes, service worker qui ne garde que les fichiers de la page).
  Le serveur accepte le nom Tailscale du PC (*.ts.net) seulement avec l'identité ajoutée par Tailscale.
- Écran étroit : le plan en plein écran, la palette (« Outils ») et les propriétés (« Détails ») en volets, barre de
  boutons en bas (✏️ Modifier, 3D, ajuster) ; deux doigts pour zoomer et déplacer le plan.

## Nouveautés 0.19.0

- Dossier électrique, page « Circuits spécialisés » : du tableau à chaque appareil (four, plaque, chauffe-eau par le
  contacteur heures creuses, lave-linge, lave-vaisselle, sèche-linge, congélateur, VMC, volets avec leur interrupteur et
  les fils du moteur, radiateurs et fil pilote, pompe à chaleur et son interrupteur-sectionneur, portail, ascenseur,
  aspiration, serveur, eau de pluie, onduleur photovoltaïque) : disjoncteur, organe de commande, prise ou sortie de câble,
  bornes et câble. Les volets et radiateurs d'un même circuit n'ont qu'un schéma.
- Dossier plomberie : schéma de la nourrice (arrivée, réducteur, clapet, chaque départ d'eau froide et d'eau chaude avec
  sa vanne et sa longueur, chauffe-eau) et fiche de chaque appareil (robinets d'arrêt, tuyaux, siphon, évacuation et
  pente ; chauffe-eau avec groupe de sécurité et raccords diélectriques).

## Nouveautés 0.18.2

- Dossier électrique : chaque circuit de prises dessiné du tableau à la dernière prise, dans l'ordre le plus court
  (bornes L, N et terre de chaque prise, repiquage par les bornes doubles, distance entre deux prises, câble et
  disjoncteur, alerte au-delà de 8 prises en 16 A, 12 en 20 A, 6 sur le plan de travail). Page « Branchement de chaque
  appareil » : prise, interrupteur simple, va-et-vient, bouton-poussoir et point lumineux DCL, borne par borne.

## Nouveautés 0.18.1

- Dossier électrique : un schéma de montage par commande de chaque araignée. Bornes à levier dessinées (une case par
  fil, nombre et taille des bornes), arrivée du tableau, chaque fil en couleur jusqu'à la borne de l'interrupteur
  (L/1, C/1/2 en va-et-vient avec les navettes, poussoirs et télérupteur au tableau) ou du point lumineux (L, N, terre),
  et le contenu de chaque gaine ICTA.

## Nouveautés 0.18.0

- Récupération d'eau de pluie : symboles « Cuve d'eau de pluie », « Point d'eau de pluie » (Plomberie) et « Centrale eau
  de pluie » (pompe + bascule automatique sur l'eau de ville, circuit envoyé à Ostal Tableau). Le dossier plomberie
  calcule l'eau récupérable (toiture × pluie de l'année, réglable sur la cuve avec le nombre de personnes), les besoins
  (WC, lave-linge, dehors), la part couverte, la cuve conseillée (trois semaines), les tuyaux du réseau séparé et le
  matériel. Rappelle les règles (arrêté du 12 juillet 2024) : jamais pour boire, cuisiner, la vaisselle ni la toilette ;
  lave-linge déclaré au préfet ; un point d'eau de pluie près d'une douche, d'un lavabo ou d'un évier est signalé.

## Nouveautés 0.17.2

- Vue 3D : se déplacer dans la maison zoomée. Case « ✋ Déplacer » (clic gauche ou un doigt pour glisser la vue),
  clic droit ou Maj + clic, flèches du clavier (Maj : plus vite) ; le déplacement suit le sol et la molette zoome vers
  l'endroit visé.

## Nouveautés 0.17.1

- Descente de garage en virage : à 90°, à gauche ou à droite en sortant du garage, juste après le plat, rayon réglable
  sur l'axe. Le virage descend à 12 % au plus, puis la pente choisie reprend. Prévient si le virage est serré (moins
  de 5 m à l'intérieur) ou étroit (moins de 4 m de large) ; donne la distance prise depuis le mur. Dessinée en 2D et en
  3D (dalle et murs courbes).

## Nouveautés 0.17.0

- Descente de garage (Réglages) : rampe du terrain jusqu'à une porte du sous-sol qui donne dehors (les vantaux côte à
  côte comptent pour une seule porte). Largeur, pente et plat devant la porte réglables ; le calcul ajoute 2 m à
  demi-pente en haut et en bas au-delà de 12 % pour ne pas racler, et donne la longueur depuis la maison. Points
  d'attention : pente au-delà de 18 %, moins de 3 m de large, descente qui sort du terrain, caniveau et pompe de
  relevage en bas, murs de soutènement et garde-corps. Dessinée au rez-de-chaussée et au sous-sol, et en 3D (dalle en
  pente, murs, terrain percé).
- Porte de garage sectionnelle (Ouverture d'une porte) : tablier au nu du mur, rails dessinés dans le garage.

## Nouveautés 0.16.2

- Vue 3D : toit décoché, les combles disparaissent aussi pour montrer les pièces ; avec « Tous les niveaux » décoché
  et le sous-sol choisi, le terrain descend sous le sous-sol pour qu'on le voie.

## Nouveautés 0.16.0

- **Vue 3D : combles sous le toit** : si le niveau le plus haut s'appelle « Combles », le toit part de son plancher
  et ses murs ne sont plus dessinés (on ne voit plus un étage de plus) ; les panneaux solaires sont posés sur le pan
  du toit ; avec le toit affiché, les noms des pièces sont cachés.

## Nouveautés 0.15.0

- **Aides à la salle de bain et aux WC** (meubles) : siège de douche relevable renforcé avec pieds d'appui, barre
  d'appui murale, barre relevable de WC et renfort dans la cloison (bois 18 mm, en pointillés orange) ; dessinés en
  2D et en 3D, ils ne comptent pas comme obstacles dans le contrôle d'accessibilité (repliés ou fixés au mur).

## Nouveautés 0.14.0

- **Tableau divisionnaire** (repère « TD », avec un nom) : les circuits du niveau où il est posé partent de lui
  (sauf l'extérieur), avec des longueurs plus courtes ; Ostal Tableau le reçoit comme tableau divisionnaire, avec la
  distance qui le sépare du tableau principal.

## Nouveautés 0.13.0

- **Portes coulissantes et passages sans porte** : une porte a maintenant un réglage « Ouverture » (battante,
  coulissante à galandage ou en applique, passage sans porte), dessiné en 2D et en 3D et repris par le contrôle
  d'accessibilité. Un passage large sert à ouvrir une cuisine sur le séjour.

## Nouveautés 0.12.0

- **Serveur informatique (NAS) + onduleur** : appareil envoyé à Ostal Tableau (circuit dédié), à placer près du coffret de communication.

## Nouveautés 0.11.0

- **Fiches de câblage des araignées** dans le dossier électrique (Exporter → Dossier électrique) : pour chaque
  araignée, l'arrivée du tableau, les points lumineux par pièce, le type de commande (simple allumage, va-et-vient,
  télérupteur), les fils qui partent de l'araignée avec leurs couleurs et les bornes à prévoir (neutre, terre, phase,
  retours). Les liens interrupteur → lumières viennent de l'outil Interrupteur.
- **Dossier plomberie** (Exporter) : un tuyau d'eau froide et d'eau chaude par point d'eau depuis la **nourrice**
  (nouveau symbole), longueur de chaque tuyau, évacuations PVC par appareil (Ø32 à Ø100) jusqu'au collecteur et à la
  **sortie des eaux usées** (nouveau symbole), liste du matériel (nourrices, couronnes, barres de PVC, raccords) ;
  avertissement pompe de relevage pour les évacuations du sous-sol.

## Nouveautés 0.9.0

- **Terrain** (Réglages) : largeur et profondeur de la parcelle, recul de la maison depuis la limite de gauche et du
  haut ; dessiné en pointillés verts au rez-de-chaussée, en pelouse dans la vue 3D.
- **Longueurs de câble point par point** envoyées à Ostal Tableau : le circuit passe d'un point à l'autre dans l'ordre
  le plus court (et non plus jusqu'au seul point le plus éloigné), un circuit nommé est mesuré sur toutes ses pièces,
  30 cm de réserve par boîte et 50 cm dans le tableau.

## Nouveautés 0.8.0

- **Portail motorisé** : appareil envoyé à Ostal Tableau (circuit dédié, longueur de câble calculée jusqu'au portail).

## Nouveautés 0.7.0

- **Solaire** (nouvelle famille) : champ de panneaux à l'échelle (une case par panneau de 1,13 × 1,72 m, nombre
  et kWc affichés, puissance d'un panneau réglable, incliné de la pente du toit en 3D), routeur solaire, tracker au sol ;
  l'**onduleur photovoltaïque** est un appareil envoyé à Ostal Tableau (circuit de production).
- **Flèche du nord** (repère) : 0° = nord en haut du plan.

## Nouveautés 0.6.0

- **Aspiration centralisée** (nouvelle famille de symboles) : prise d'aspiration murale, plinthe ramasse-miettes,
  rejet d'air extérieur ; la **centrale d'aspiration** est un appareil électrique envoyé à Ostal Tableau (circuit
  dédié 16 A). Les prises ne sont pas synchronisées : elles ne demandent qu'un fil basse tension vers la centrale.

## Nouveautés 0.5.0

- **Plomberie** (nouvelle famille de symboles, non envoyée à Ostal Tableau) : arrivée d'eau froide + chaude,
  évacuation, siphon de sol pour douche de plain-pied.
- **Repères** : détecteur de fumée (DAAF), visiophone, platine de rue ; **appareil** ascenseur / plateforme (circuit dédié).
- **Meubles** : douche à l'italienne (plain-pied, ne gêne pas le cercle de rotation du fauteuil), lave-mains, lavabo d'atelier.
- **Volets roulants motorisés** regroupés par circuit (une ligne par pièce dans Ostal Tableau).
- **Éclairage par les araignées** : si une araignée des combles porte le nom d'un circuit, la longueur de câble passe
  par elle (tableau → araignée, puis araignée → point le plus éloigné).
- **Dossier électrique (PDF)** dans « Exporter » : une page par niveau avec la légende et le nombre de chaque symbole.
- **3D** : sols chauffants légèrement orangés, bouches de clim, détecteurs et points d'eau visibles.

## Licence

Ostal est distribué sous la licence **PolyForm Noncommercial 1.0.0** (fichier `LICENSE`) : vous pouvez l'utiliser,
le modifier et le partager gratuitement pour un usage **non commercial**. Toute utilisation commerciale demande
l'accord de l'auteur. Les bibliothèques fournies gardent leur propre licence (par exemple three.js, sous licence MIT).
