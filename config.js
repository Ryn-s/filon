/* Filon — réglage du serveur. Vide : l'écran marche seul, rien ne sort du navigateur.
   En ligne : l'adresse du Worker (serveur/LISEZMOI.md, étape 5), par exemple 'https://filon.<compte>.workers.dev'.
   Essai en local : lancer « node ventures/16-alternance/serveur/outils/local.mjs », puis ouvrir l'écran avec ?serveur=local. */
window.FILON_SERVEUR = /[?&]serveur=local\b/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:4950' : '';
