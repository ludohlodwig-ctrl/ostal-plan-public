// Dossier électrique : la page d'Ostal Plan qui l'a ouvert prépare le contenu (window.__ostalDossier),
// celle-ci l'affiche puis ouvre l'impression (« Enregistrer au format PDF »).
"use strict";
(() => {
  const d = window.opener && window.opener.__ostalDossier;
  if (!d) return;
  document.title = d.titre;
  document.body.innerHTML = d.html;
  window.opener.__ostalDossier = null;
  const imprimer = () => setTimeout(() => window.print(), 300);
  if (d.format !== "a3") return imprimer();
  const l = document.createElement("link");              // papier A3 : la taille de page est dans une feuille de style à part
  l.rel = "stylesheet"; l.href = "dossier-a3.css"; l.onload = l.onerror = imprimer;
  document.head.appendChild(l);
})();
