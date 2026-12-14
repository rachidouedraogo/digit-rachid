/**
 * Service worker de Burkina Digital Learning.
 * - Met en cache les fichiers de base (HTML, CSS, JS, icônes) pour un chargement
 *   plus rapide et un minimum de fonctionnement hors-ligne.
 * - Les appels à l'API (/api/...) ne sont jamais mis en cache : le catalogue de
 *   formations et les paramètres doivent toujours venir du serveur, à jour.
 */

const NOM_CACHE = "bdl-cache-v6";

const FICHIERS_A_METTRE_EN_CACHE = [
  "/",
  "/index.html",
  "/style.css",
  "/script.js",
  "/installer.js",
  "/video.js",
  "/nouveautes.js",
  "/manifest.json",
  "/icones/icone-192.png",
  "/icones/icone-512.png",
];

self.addEventListener("install", (evenement) => {
  evenement.waitUntil(
    caches.open(NOM_CACHE).then((cache) => cache.addAll(FICHIERS_A_METTRE_EN_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (evenement) => {
  evenement.waitUntil(
    caches.keys().then((cles) =>
      Promise.all(cles.filter((cle) => cle !== NOM_CACHE).map((cle) => caches.delete(cle)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (evenement) => {
  const url = new URL(evenement.request.url);

  // Jamais de cache pour l'API ni l'administration
  if (evenement.request.method !== "GET" || url.pathname.startsWith("/api/") || url.pathname.startsWith("/admin") || url.pathname === "/video" || url.pathname.startsWith("/media/")) return;

  // Réseau d'abord (contenu à jour), copie locale si hors connexion
  evenement.respondWith(
    fetch(evenement.request).then((reponse) => {
      if (reponse.ok) {
        const copie = reponse.clone();
        caches.open(NOM_CACHE).then((cache) => cache.put(evenement.request, copie));
      }
      return reponse;
    }).catch(() => caches.match(evenement.request).then((r) => r || caches.match("/index.html")))
  );
});
