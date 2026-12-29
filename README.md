# Pudush IA Vidéo

Plateforme web francophone de préparation et de suivi de créations vidéo par IA.

## Architecture actuelle
- **Frontend** : application statique responsive dans `frontend/`, servie par Render Static Site.
- **API** : Node.js 20+ / Express dans `backend/`.
- **Données** : PostgreSQL (comptes, sessions et historique des demandes).
- **Moteur vidéo** : adaptateur vers un service GPU propriétaire compatible Wan 2.2. Aucun fournisseur vidéo commercial n'est requis.

## Déploiement
### Frontend
Render Static Site : Root Directory `frontend`, Build Command `echo 'Pudush frontend ready'`, Publish Directory `.`.

### API
Render Web Service : Root Directory `backend`, Build Command `npm install`, Start Command `npm start`, Health Check Path `/health`.

Variables requises sur l'API :
- `NODE_ENV=production`
- `FRONTEND_ORIGIN=https://pudush-ia-video-site.onrender.com`
- `DATABASE_URL` : URL PostgreSQL interne Render
- `JWT_ACCESS_SECRET` et `JWT_REFRESH_SECRET` : deux secrets aléatoires distincts, au moins 32 caractères.

Variables facultatives pour le moteur propriétaire :
- `VIDEO_ENGINE_URL` : URL du serveur GPU Wan.
- `VIDEO_ENGINE_TOKEN` : jeton d'accès privé au serveur GPU.

Au démarrage, l'API crée la table des générations si elle n'existe pas. Les tables utilisateurs et sessions restent définies dans `backend/db/schema.sql`.

## Contrat du moteur Wan 2.2
L'API appelle `POST /v1/generations` sur `VIDEO_ENGINE_URL`, avec un JSON contenant `id`, `prompt`, `aspect_ratio`, `duration_seconds`, `quality` et `model`. Le moteur peut répondre avec `job_id` (ou `id`), `status` et `output_url`. Les états reconnus sont `queued`, `processing`, `completed` et `failed`.

L'API expose :
- `GET /health`
- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`
- `GET /api/v1/me`
- `POST /api/v1/generations`
- `GET /api/v1/generations` et `GET /api/v1/generations/:id`

## État et limites
Le frontend et l'API peuvent être hébergés séparément. La génération vidéo n'est pas active tant qu'un serveur GPU compatible n'est pas provisionné et configuré. Render Free n'est pas un environnement d'exécution GPU pour Wan 2.2. Les offres gratuites de base de données peuvent être temporaires ; prévoir une base durable et des sauvegardes avant toute commercialisation.

Avant ouverture publique : vérifier les secrets, l'origine CORS, le schéma SQL initial (`backend/db/schema.sql`), les règles de sécurité, la gestion des quotas, le paiement, la vérification e-mail, la politique de confidentialité, les tests automatisés et le monitoring.
