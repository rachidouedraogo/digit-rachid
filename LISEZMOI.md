# Digital Intelligency Product — Version Render, sans base de données externe

Version simplifiée : plus de Netlify, plus de MongoDB, plus de Cloudinary. Toutes les
données (formations, commandes, codes promo, paramètres) sont stockées dans un simple
fichier `data/db.json`, et les images de couverture sont envoyées directement sur le
serveur — exactement comme pour `forever-serveur`.

## 📁 Structure du projet

```
dip-render/
├── server.js                 → le serveur (Express), sert le site ET l'API
├── package.json
├── .env.example
├── .gitignore
├── data/
│   ├── db.json                  → votre BASE DE DONNÉES
│   ├── seed-formations.json     → catalogue d'origine (pour réinitialiser)
│   └── seed-parametres.json     → paramètres d'origine (pour réinitialiser)
└── public/                   → le site
    ├── index.html
    ├── admin.html
    ├── style.css
    ├── script.js
    ├── admin.js
    ├── manifest.json            → application installable (PWA)
    ├── service-worker.js
    └── icones/
```

## 💻 Tester en local

1. Installez [Node.js](https://nodejs.org) si nécessaire.
2. Dans le dossier `dip-render` :
   ```
   npm install
   cp .env.example .env
   ```
   (sous Windows : `copy .env.example .env`)
3. Ouvrez `.env` et choisissez votre `ADMIN_PASSWORD` (mot de passe de l'espace gérant).
   Aucune autre configuration n'est nécessaire.
4. Lancez :
   ```
   npm start
   ```
5. Ouvrez `http://localhost:3000` (la plateforme) et `http://localhost:3000/admin.html`
   (l'espace gérant, protégé par votre mot de passe).

## 🚀 Déployer sur Render

1. Mettez ce projet sur GitHub.
2. Sur **render.com**, cliquez sur "New" → "Web Service", choisissez ce dépôt.
3. Renseignez :
   - **Root Directory** : laissez vide si `package.json` est à la racine du dépôt
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
4. Dans "Environment Variables", ajoutez uniquement :
   - `ADMIN_PASSWORD` → votre mot de passe administrateur
5. Cliquez sur "Create Web Service". Votre site est en ligne sur une adresse
   `https://votre-site.onrender.com`.

⚠️ Deux points à connaître sur l'offre gratuite Render :
- Le service s'endort après 15 minutes sans visite — la première requête après une pause
  met 30 à 50 secondes à répondre, c'est normal.
- **Le fichier `data/db.json` peut être réinitialisé à chaque redéploiement** (le disque
  n'est pas garanti permanent sur l'offre gratuite). Tant que vous ne redéployez pas
  souvent, vos données restent en place. Si votre activité grandit et que vous voulez une
  garantie de persistance, on pourra migrer vers une vraie base hébergée (MongoDB Atlas,
  par exemple) sans tout reconstruire — dites-le-moi le moment venu.

## 🖼️ Images de couverture

Dans l'espace gérant, chaque formation a un champ **"Envoyer une couverture depuis votre
ordinateur ou votre galerie"** : choisissez simplement la photo, elle est envoyée sur le
serveur (dossier `public/images/`) et reliée à la formation automatiquement — pas besoin
de compte externe ni de lien à copier.

⚠️ Comme pour `data/db.json`, ces images vivent sur le disque du serveur. Sur l'offre
gratuite Render, elles peuvent donc disparaître à un redéploiement, au même titre que le
reste des données. Si besoin d'une garantie de persistance plus tard (Render payant, ou
un hébergement externe des images type Cloudinary), on pourra le mettre en place.

## ⭐ Fonctionnalités incluses

- Catalogue de formations (PDF, e-book, vidéo) avec recherche, filtres, tri
- Panier, tunnel de commande, codes promo
- Historique des commandes avec statuts (En attente → Confirmée → Livrée/Annulée)
- Tableau de bord (chiffre d'affaires, commandes, meilleures ventes)
- Espace gérant protégé par mot de passe
- Application installable sur mobile (PWA)

## 💳 Rappel sur le paiement

Ce site ne débite pas automatiquement un compte Mobile Money — impossible sans un vrai
prestataire de paiement (CinetPay, PayDunya...). Le client voit votre numéro, paie de son
côté, puis confirme sa commande complète par WhatsApp — vous validez dès réception du
paiement.
