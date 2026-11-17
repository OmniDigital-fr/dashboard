# Omni Digital Control Center

Première tranche du monolithe modulaire, en français : authentification, espaces par marque, tâches persistantes et historique. Les modules à venir sont clairement identifiés dans l’interface. Aucune intégration externe n’est activée.

## Développement

Prérequis : Node.js 24, npm et PostgreSQL 17 (ou Docker pour la base locale).

```sh
npm ci
./scripts/dev-db.sh
npm run db:generate
npm run db:migrate
# Initialisation unique, valeurs fournies de façon sécurisée dans votre terminal :
read -r -p 'Email administrateur : ' ADMIN_EMAIL
read -r -s -p 'Mot de passe (14 caractères minimum) : ' ADMIN_PASSWORD
export ADMIN_EMAIL ADMIN_PASSWORD
npm run db:seed
unset ADMIN_EMAIL ADMIN_PASSWORD
npm run dev
```

Avec une base existante, créer `.env` à partir de `.env.example` plutôt que lancer le script Docker. Ne pas exposer PostgreSQL sur Internet. `.env` est ignoré ; ne jamais le committer. Le script local crée un mot de passe aléatoire et un volume Docker persistant. Aucun compte ou mot de passe prédéfini. Le seed refuse de réinitialiser un système contenant déjà un utilisateur.

Vite : port 5173 ; API : port 3001. Vite transmet `/api` au backend ; cookies et interface partagent la même origine. `APP_ORIGIN` doit correspondre exactement à l’origine utilisée par le navigateur. L’API ne fait pas confiance aux en-têtes de proxy par défaut. En production, prévoir un proxy HTTPS de même origine et une configuration explicite des proxys de confiance avant d’activer la limitation par adresse IP derrière un proxy.

## Vérifications

```sh
npm run db:generate
npm run build
npm test
npm run test:e2e
npm audit --audit-level=high
```

Les tests utilisent la base configurée, créent leurs propres utilisateurs/marques uniques et les nettoient. Le compte PostgreSQL de test doit pouvoir créer des schémas et une base temporaire (test du seed). Ne pas utiliser une base de production. Les tests navigateur utilisent Chromium système s’il est disponible ; sinon `npx playwright install --with-deps chromium`. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` permet un chemin explicite.

## Structure

- `apps/web` : React/TypeScript/Vite/Tailwind, composants UI suivant les conventions shadcn (Radix Slot/CVA), icônes Lucide.
- `apps/api` : Fastify, authentification, contrôles d’accès, validation Zod et Prisma.
- `prisma` : schéma et migrations SQL versionnées.
- `scripts/migrate.ts` : exécution transactionnelle des migrations PostgreSQL, verrou de concurrence et registre `omni_migrations` avec SHA-256. Une migration appliquée est immuable. Ne pas mélanger ce registre avec `prisma migrate deploy`.
- `docs` : décisions, sécurité, suivi Notion en attente et description de PR.

Le client Prisma utilise l’adaptateur PostgreSQL sans moteur Rust. La génération s’appuie sur la configuration JS de Prisma 6. Les migrations SQL sont générées depuis le schéma (`prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script` pour la première uniquement), puis exécutées par le runner local : le CLI de migration JS de cette version présente une incompatibilité avec le type système PostgreSQL `name`. Le CLI natif est par ailleurs bloqué par la politique réseau du cloud. Les contrôles d’intégrité ne sont pas désactivés. Les versions sont verrouillées dans `package-lock.json` ; les corrections transitives de `deepmerge-ts` et `effect` sont explicites dans `overrides`.

## Limites de cette tranche

Gestion initiale : administrateur, quatre marques, ajout de marques par administrateur, accès par adhésion. Les rôles initiaux sont ADMIN et MEMBER ; tous deux peuvent gérer les tâches de leurs espaces. Pas encore d’invitations, changement de rôles, MFA, récupération de mot de passe, import de médias, publications, approbations ni connexion Notion/Meta/IA. Les métriques affichent les tâches chargées (100 dernières) et les activités les plus récentes (20). Pas de chiffres fictifs.

Aucun déploiement réalisé. Hostinger, PostgreSQL hébergé, tâches planifiées, HTTPS, sauvegardes et restauration restent à vérifier avant préproduction. DNS et serveurs existants ne sont pas modifiés.
