# Vérifications du 17 novembre 2026

Statut : **Testé** pour la tranche livrée, pas « Validé ». L’application n’est pas prête pour la production.

| Vérification exécutée                                                               | Résultat                                                                                                                                                                          |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Installation verrouillée `npm ci --ignore-scripts` puis génération explicite Prisma | Réussie                                                                                                                                                                           |
| `npm run db:generate`                                                               | Client Prisma 6.19.3 généré sans téléchargement de moteur natif                                                                                                                   |
| `npm run db:migrate`, puis répétition                                               | Migration appliquée, puis aucune modification                                                                                                                                     |
| `npm run build`                                                                     | TypeScript et bundle Vite réussis                                                                                                                                                 |
| `npm test`                                                                          | 16 tests réussis, aucun échec ni saut                                                                                                                                             |
| `npm run test:e2e`                                                                  | 1 parcours Chromium réussi : connexion, création, rechargement, clôture, changement de marque, paramètres, module indisponible, mobile sans débordement horizontal et déconnexion |
| `npm audit --audit-level=high`                                                      | 0 vulnérabilité signalée lors de la vérification                                                                                                                                  |
| Démarrage réel `npm run dev`                                                        | API et Vite démarrés ; health API vérifie PostgreSQL et retourne `status: ok`, page Vite reçue                                                                                    |
| Inspection des captures desktop/mobile                                              | Réalisée ; correction du défilement de la navigation et de la décoration superposée au texte                                                                                      |
| Publication Git                                                                     | `main` (commit racine vide) et `feat/control-center-foundation` publiées et références distantes relues                                                                           |
| Création de PR avec `gh pr create --draft`                                          | Bloquée : `Post https://api.github.com/graphql: Forbidden`                                                                                                                        |
| Notion                                                                              | Non lu et non synchronisé : outils indisponibles, accès aux deux pages refusé par le proxy (403)                                                                                  |

Les tests serveur couvrent : mots de passe salés et comparaison, accès anonyme, refus des identifiants erronés, condensat des sessions en base, périmètre des marques, lecture/écriture étrangère refusée, protection d’origine, validation d’entrée et permission de création d’espace, persistance et journalisation des tâches, attaque par identifiant de tâche étrangère, expiration, révocation et limitation de connexion. Les tests de migrations vérifient répétition et refus d’un checksum modifié. Le seed est testé dans une base temporaire distincte : quatre marques et adhésions ADMIN, refus d’une deuxième initialisation.

Les tests nécessitent les droits de création de schéma et de base sur un serveur de développement ; les ressources temporaires sont supprimées à la fin. Aucun compte de démonstration ni administrateur à mot de passe partagé n’a été conservé. L’administrateur réel doit être initialisé par l’utilisateur selon le README.

Deux défauts d’interface détectés par Chromium ont été corrigés : retour immédiat de la case à cocher avec restauration sur erreur, et absence d’en-tête JSON sur la déconnexion sans corps. Les vérifications ont été relancées après correction.

## Limites et prochaines étapes

Le cahier Notion doit être confronté aux choix livrés avant validation. Les versions de Prisma sont verrouillées et le choix du runner local de migrations est à examiner en PR. Le moteur JS de migrations Prisma 6 a échoué sur le type PostgreSQL `name` ; son moteur natif ne pouvait pas être téléchargé (403), sans désactivation des contrôles TLS/checksum.

Gestion complète des utilisateurs, invitations, MFA, médias, calendrier, publications, approbations, intégrations et assistant IA restent à faire. Les tâches affichées sont limitées aux 100 dernières et l’historique aux 20 événements récents. Ni l’infrastructure Hostinger ni les sauvegardes ni la configuration de production n’ont été validées.

Brouillon cloud enregistré : installation, instructions de démarrage et ajout de `api.github.com` à la liste personnalisée des domaines autorisés, en préservant les groupes de domaines existants. Le domaine `binaries.prisma.sh`, ajouté pendant le diagnostic, a été retiré car le workflow livré ne le nécessite plus. Cette sauvegarde n’applique pas les changements réseau et ne publie pas l’environnement. Examiner et enregistrer les paramètres, puis publier l’environnement via l’interface prévue ; une tâche restaurée n’a pas été vérifiée.
