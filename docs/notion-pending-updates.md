# Mises à jour Notion en attente — 17 novembre 2026

Statut de synchronisation : **Bloqué**. Aucun outil Notion disponible dans cette session. Les deux pages demandées répondent par un refus HTTP 403 du proxy. Le cahier Notion et le guide 0.0.6 n’ont pas pu être lus. Aucun contenu ni décision Notion n’est supposé. Aucun appel MCP Notion ni écriture effectué.

Source de travail : cahier des charges fourni directement dans la conversation et le fichier joint. À confronter à Notion avant validation de la phase.

## Phase 1 — socle

Modules : authentification, multimarques, dashboard, tâches et activité.

Changements : structure React/Fastify/Prisma/PostgreSQL, migration initiale, administrateur par initialisation sécurisée, quatre marques, sessions, accès par adhésion, tâches et historique persistants, navigation responsive et états explicites pour les modules futurs.

Décisions techniques : monolithe modulaire ; API REST de même origine ; sessions en PostgreSQL ; client Prisma via adaptateur pg ; migrations SQL transactionnelles avec registre et vérification SHA-256. Le moteur JS expérimental de migration Prisma 6 rencontre une erreur sur le type PostgreSQL `name`, le téléchargement du moteur natif est bloqué. Aucune vérification TLS ou checksum contournée. Revoir le choix du runner lors de la revue technique.

Statut réel : **Testé** sur la tranche livrée (16 tests serveur et 1 parcours navigateur réussis). Commits fonctionnels : `7a88599` (API), `00f6703` (interface). Résultats des vérifications : voir `docs/validation.md` (résultats de cette session).

Référence : branche `feat/control-center-foundation`, commits de livraison consultables dans Git ; PR préparée dans `docs/pull-request.md`. Identifiant de PR à ajouter seulement après création vérifiée.

À faire : confronter les choix au cahier Notion, puis importer cette entrée sans écraser l’historique et vérifier la lecture après écriture. Invitations, MFA, médias, calendrier éditorial, approbations, Notion, Meta, IA et hébergement restent à faire. Aucune phase n’est déclarée « Validé ».

## Préparation hébergement — 17 novembre 2026

Statut : **Bloqué** pour lecture du compte Hostinger. Demande utilisateur : vérifier l’hébergement et préparer la configuration avant toute modification distante.

Le connecteur officiel Hostinger a été ajouté mais sa découverte OAuth est refusée par le proxy cloud (403). Le domaine public est également inaccessible depuis ce cloud ; aucune conclusion sur sa disponibilité ou son certificat. Node.js 24 et PostgreSQL requis ; commande de production et service frontend/API à préparer selon l’offre réelle. Rapport : `docs/deployment-readiness.md`. Build Vite/TypeScript relancé avec succès. Aucun serveur, DNS, hébergement, achat ou donnée distante modifié. Notion reste non synchronisé.

Brouillon réseau : ajout de `mcp.hostinger.com` et `control.omnidigital.fr`, en conservant `api.github.com` et les groupes existants. Sauvegarder le brouillon ne modifie pas le réseau de cette instance. Prochaine étape : appliquer ces paramètres via l’interface cloud et connecter Hostinger, puis lire les capacités du compte avant toute proposition finale de déploiement.
