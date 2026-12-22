// Dossier électrique : la page d'Ostal Plan qui l'a ouvert prépare le contenu (window.__ostalDossier),
// celle-ci l'affiche puis ouvre l'impression (« Enregistrer au format PDF »).
"use strict";
(() => {
  const d = window.opener && window.opener.__ostalDossier;
  if (!d) return;
  document.title = d.titre;
  document.body.innerHTML = d.html;
  window.opener.__ostalDossier = null;
  setTimeout(() => window.print(), 300);
})();
