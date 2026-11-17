# Sécurité et préparation de production

Sessions : jeton aléatoire de 256 bits, condensat SHA-256 stocké en base, expiration absolue de 8 heures, rotation à la connexion et révocation à la déconnexion. Cookie HttpOnly, SameSite Strict, Secure en production. Mot de passe haché avec scrypt (N=131072, r=8, p=1), sel aléatoire et comparaison à durée constante ; aucune clé côté navigateur. Les requêtes mutantes exigent l’origine exacte `APP_ORIGIN`. Pas de CORS permissif.

Chaque accès aux tâches et activités vérifie l’adhésion côté serveur. Chaque mutation de tâche filtre à la fois son identifiant et sa marque. La création et la modification sont journalisées dans la même transaction. Les autres modules ne proposent aucune action externe. Les journaux serveur masquent cookies et autorisation et ne consignent pas les mots de passe.

Avant production : audit indépendant des permissions, MFA et récupération sécurisée, invitations, politique de conservation des activités et sessions, procédure RGPD d’export/effacement, surveillance, CSP sur les fichiers statiques, terminaison HTTPS, sauvegardes chiffrées et restauration testée. L’application n’est pas annoncée prête pour la production. Les droits d’administration sont actuellement accordés par marque ; une politique de provisionnement globale devra être validée avant extension.
