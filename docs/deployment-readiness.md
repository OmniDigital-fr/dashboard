# Préparation du déploiement — control.omnidigital.fr

État au 17 novembre 2026 : **Bloqué pour vérification de l’hébergement**, aucune installation distante ni modification DNS effectuée.

## Constats vérifiés

- Branche de travail : `feat/control-center-foundation`, dépôt propre au début de l’inspection.
- Application React/Vite et API Fastify ; Node.js 24 requis par le manifeste.
- PostgreSQL requis par Prisma et les migrations. Une base MySQL seule ne convient pas ; aucune conversion n’est décidée.
- Le build actuel produit le frontend dans `dist/` et vérifie les types ; il ne compile pas le backend. Le projet n’a pas de commande `start` de production.
- Le proxy `/api` de Vite ne concerne que le développement. La production doit servir le frontend et l’API sous la même origine, avec un serveur de fichiers statiques ou un reverse proxy adapté à l’offre réelle.
- Aucun worker ni ordonnanceur de publications n’est implémenté. Les possibilités de cron restent à vérifier sur le plan Hostinger, sans activer de tâches fictives.
- Aucun outil Hostinger n’était connecté. Le serveur officiel `https://mcp.hostinger.com` a été ajouté à la configuration MCP, mais l’authentification échoue à la découverte OAuth ; une requête de diagnostic reçoit HTTP 403 du proxy cloud.
- La requête HTTPS au domaine est également refusée par le proxy avant toute réponse du site. Cela ne prouve ni une panne du site ni l’absence de certificat. DNS et HTTPS sont **non vérifiés**.

## Configuration cible à préparer après lecture du compte

| Élément                | Valeur ou condition                                                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domaine                | `control.omnidigital.fr`                                                                                                                                       |
| Runtime                | Node.js 24 compatible avec l’offre choisie                                                                                                                     |
| `NODE_ENV`             | `production`                                                                                                                                                   |
| `APP_ORIGIN`           | `https://control.omnidigital.fr`                                                                                                                               |
| `PORT`                 | Port injecté ou imposé par l’hébergement, à lire avant configuration                                                                                           |
| `DATABASE_URL`         | URL PostgreSQL réelle, fournie via paramètres sécurisés ; TLS vérifié si service distant                                                                       |
| Administrateur initial | `ADMIN_EMAIL`, `ADMIN_PASSWORD` (14 caractères minimum), `ADMIN_NAME` uniquement pendant le seed initial ; retirer ensuite les identifiants de provisionnement |
| Sessions               | Cookie Secure/HttpOnly/SameSite Strict, base PostgreSQL persistante                                                                                            |
| Frontend/API           | Même origine ; ne pas utiliser `vite dev` comme serveur de production                                                                                          |
| Proxy                  | Déterminer les proxys de confiance réels avant configuration des adresses IP et limites de connexion                                                           |

Les valeurs de développement ne seront pas copiées vers le serveur. Aucun secret ne doit figurer dans le dépôt, Notion ou le chat. La gestion Hostinger des variables peut remplacer l’ensemble des variables : préserver les clés existantes et ne jamais réinjecter une valeur masquée.

## Points restant à vérifier dans Hostinger

1. Liste des plans, sites et éventuels VPS ; identifier la cible exacte du sous-domaine sans choisir arbitrairement un plan.
2. Versions Node disponibles, mémoire, processus persistants, ports, répertoire racine et commandes build/start configurables.
3. PostgreSQL disponible sur l’infrastructure réelle, ou nécessité d’une base distante / d’un VPS. Le workflow de bases de données de l’hébergement web décrit par le connecteur fournit du MySQL ; il ne permet pas à lui seul de conclure à une offre PostgreSQL.
4. Cron, limites de durée/fréquence et future stratégie des tâches de publication.
5. Certificat HTTPS, redirection, DNS existants et préservation de tous les enregistrements mail et vérification. Pas de changement DNS tant que ce n’est pas autorisé.
6. Sauvegardes des fichiers et de PostgreSQL, rétention, chiffrement, procédure et essai de restauration, stockage et coût éventuel.
7. Contenu déjà présent sur le site, sauvegarde et procédure de retour arrière avant tout écrasement.

## Séquence de livraison proposée

Après authentification : lire les capacités et produire une configuration exacte pour la cible retenue. Préparer ensuite le démarrage backend de production, le service des fichiers Vite, les migrations et les vérifications en environnement isolé ; présenter le résultat et les changements distants précis pour accord avant déploiement.

Après accord : sauvegarde, provisionnement sécurisé, migration, initialisation administrateur, démarrage, puis tests de connexion/déconnexion, isolation par marque et persistance sur HTTPS. Aucun achat, création de base distante, changement serveur ou DNS n’est autorisé par ce document.
