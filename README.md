# Pudush IA Vidéo

SaaS de création vidéo assistée par IA : interface web responsive, API Node.js indépendante et intégration de fournisseurs vidéo.

## État de cette première version
- Interface responsive en français : studio, paramètres et activité locale.
- Workflow GitHub Actions pour GitHub Pages.
- API Express : santé, inscription, connexion, renouvellement et révocation de session.
- PostgreSQL : utilisateurs et sessions de renouvellement.
- Endpoint de génération protégé par authentification.

**La génération vidéo réelle n'est pas encore activée.** Il faut choisir un fournisseur, adapter son contrat API et renseigner ses secrets côté serveur. Sans fournisseur, l'API répond volontairement 503. Le formulaire de démonstration ne prétend pas créer une vidéo.

## Architecture
```
Navigateur / GitHub Pages
  -> Frontend statique (index.html, styles.css, app.js)
  -> API Node.js / Express (backend/)
  -> PostgreSQL (users, refresh_sessions)
  -> Adaptateur fournisseur vidéo (à finaliser)
```

## Déploiement frontend
Dans GitHub : Settings > Pages > Build and deployment > Source : GitHub Actions. Le workflow `.github/workflows/pages.yml` déploie le contenu du dépôt à chaque push sur main.

URL Pages probable : `https://desalo.github.io/pudush-ia-video.GITHUB.IO/` (à confirmer dans Settings > Pages).

## Backend
Prérequis : Node.js 20+ et PostgreSQL.

```bash
cd backend
cp .env.example .env
npm install
psql "$DATABASE_URL" -f db/schema.sql
npm run dev
```

Renseigne dans `.env` : `DATABASE_URL`, `FRONTEND_ORIGIN`, deux secrets JWT différents d'au moins 32 caractères aléatoires, puis les paramètres du fournisseur vidéo quand il sera choisi. Déploie le backend sur un hébergeur Node séparé de GitHub Pages.

## Sécurité et tâches restantes avant production
- HTTPS et CORS limité à l'origine réelle.
- Ajouter une stratégie CSRF adaptée au mécanisme de renouvellement de session.
- Ajouter vérification e-mail, récupération de mot de passe, quotas/crédits, paiements et administration.
- Ajouter stockage des jobs vidéo, traitement asynchrone, polling et webhooks.
- Transférer et stocker les images de référence de manière sécurisée (non implémenté).
- L'interface d'inscription/connexion est présente. Les jetons sont conservés en mémoire dans le navigateur uniquement : une reconnexion est nécessaire après rechargement. Avant production, déplacer le refresh token vers un cookie HttpOnly Secure avec protection CSRF et compléter la rotation/révocation.
- Ajouter tests automatisés, migrations DB, monitoring et sauvegardes.
- Ne jamais placer de clés API dans le frontend ni committer un vrai fichier .env.

## Arborescence
```
index.html
styles.css
app.js
.github/workflows/pages.yml
backend/
  .env.example
  package.json
  db/schema.sql
  src/server.js
```
