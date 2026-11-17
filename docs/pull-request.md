# feat: première version du Control Center Omni Digital

Le dépôt initial était vide. Cette PR apporte une première application de développement : connexion sécurisée, espaces isolés par marque, tableau de bord responsive, création et clôture de tâches avec activité persistante. Les modules non développés affichent leur indisponibilité.

React/TypeScript/Vite/Tailwind et Fastify/Prisma/PostgreSQL. Initialisation administrateur sans identifiants prédéfinis, migration SQL versionnée et procédure d’installation documentées. Tests API sur PostgreSQL et parcours navigateur fournis ; résultats effectifs dans `docs/validation.md`.

À examiner : runner transactionnel de migrations et configuration JS Prisma 6, contrôle d’accès initial par adhésion, périmètre volontairement limité à la première tranche. MFA, invitations, intégrations externes et production restent à faire. Notion inaccessible : documentation de suivi en attente dans `docs/notion-pending-updates.md`.

Le dépôt initial était sans branche principale. Un commit racine vide fournit désormais la base `main` ; aucune application n’est directement intégrée à cette branche. Les deux branches sont publiées. La création de la PR via `gh` est bloquée par un refus de l’API GitHub (`Forbidden`). Comparaison prête : https://github.com/OmniDigital-fr/dashboard/compare/main...feat/control-center-foundation?expand=1
