/**
 * Serveur de Digital Intelligency Product — version simple, sans base de
 * données externe. Toutes les données sont stockées dans data/db.json,
 * sur le disque du serveur.
 *
 * ⚠️ Sur l'offre gratuite de Render, ce fichier peut être réinitialisé à
 * chaque redéploiement (le disque n'est pas garanti permanent). Pour une
 * activité qui grandit, on pourra migrer vers une vraie base hébergée
 * (MongoDB Atlas, etc.) sans tout reconstruire.
 */

try { require("dotenv").config(); } catch (e) { /* dotenv non installé : on utilise les valeurs par défaut */ }

const express = require("express");
const fs = require("fs");
const path = require("path");
const multer = require("multer");

const app = express();
const PORT = process.env.PORT || 3000;
const crypto = require("crypto");
const MOT_DE_PASSE_ADMIN = process.env.ADMIN_PASSWORD || "";
if (MOT_DE_PASSE_ADMIN.length < 14) {
  console.error("Définissez ADMIN_PASSWORD (14 caractères minimum).");
  process.exit(1);
}
const PROD = process.env.NODE_ENV === "production";
const DONNEES = process.env.DATA_DIR || path.join(__dirname, "data");
const empreinte = (s) => crypto.createHash("sha256").update(String(s || "")).digest();
const bonMotDePasse = (s) => crypto.timingSafeEqual(empreinte(s), empreinte(MOT_DE_PASSE_ADMIN));
const essais = new Map();
setInterval(() => essais.clear(), 15 * 60 * 1000).unref();
const texte = (v) => String(v || "").replace(/'/g, "’").replace(/[<>"`&]/g, "").trim().slice(0, 200);

const CHEMIN_BASE = path.join(DONNEES, "db.json");
const CHEMIN_SEED_FORMATIONS = path.join(__dirname, "data", "seed-formations.json");
const CHEMIN_SEED_PARAMETRES = path.join(__dirname, "data", "seed-parametres.json");
const DOSSIER_IMAGES = path.join(DONNEES, "images");

fs.mkdirSync(DONNEES, { recursive: true });
if (!fs.existsSync(CHEMIN_BASE)) fs.copyFileSync(path.join(__dirname, "data", "db.json"), CHEMIN_BASE);
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.set({
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; frame-src https:; media-src 'self' https:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  if (PROD) {
    res.set("Strict-Transport-Security", "max-age=31536000");
    if (!req.secure) return res.redirect(308, "https://" + req.headers.host + req.originalUrl);
  }
  next();
});
app.use(express.json({ limit: "200kb" }));
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.use("/images", express.static(DOSSIER_IMAGES));

// Vidéo de présentation, conservée dans MongoDB (GridFS)
const videos = () => new GridFSBucket(db, { bucketName: "videos" });
const derniereVideo = async () => (await videos().find().sort({ uploadDate: -1 }).limit(1).toArray())[0];

app.get("/video", async (req, res) => {
  try {
    const v = await derniereVideo();
    if (!v) return res.sendStatus(404);
    let debut = 0, fin = v.length - 1;
    const plage = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ""); // indispensable sur iPhone
    if (plage) {
      debut = Number(plage[1]);
      if (plage[2]) fin = Math.min(Number(plage[2]), fin);
      if (debut > fin) return res.status(416).set("Content-Range", "bytes */" + v.length).end();
      res.status(206).set("Content-Range", `bytes ${debut}-${fin}/${v.length}`);
    }
    res.set({ "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Content-Length": fin - debut + 1, "Cache-Control": "no-cache" });
    videos().openDownloadStream(v._id, { start: debut, end: fin + 1 }).on("error", () => res.destroy()).pipe(res);
  } catch {
    res.sendStatus(503);
  }
});

app.post("/api/video", verifierMotDePasse, async (req, res) => {
  const MAX = 50 * 1024 * 1024;
  try {
    const morceaux = [];
    let taille = 0;
    for await (const m of req) {
      taille += m.length;
      if (taille > MAX) return res.status(413).json({ erreur: "Vidéo trop lourde (50 Mo maximum)." });
      morceaux.push(m);
    }
    const data = Buffer.concat(morceaux);
    if (data.toString("latin1", 4, 8) !== "ftyp") return res.status(400).json({ erreur: "Choisissez une vidéo MP4." });
    const envoi = videos().openUploadStream("accueil.mp4");
    await new Promise((ok, ko) => envoi.on("finish", ok).on("error", ko).end(data));
    for (const v of await videos().find({ _id: { $ne: envoi.id } }).toArray()) await videos().delete(v._id);
    res.json({ succes: true });
  } catch {
    res.status(503).json({ erreur: "Vidéo non enregistrée. Réessayez." });
  }
});

app.delete("/api/video", verifierMotDePasse, async (req, res) => {
  try {
    for (const v of await videos().find().toArray()) await videos().delete(v._id);
    res.json({ succes: true });
  } catch {
    res.status(503).json({ erreur: "Suppression impossible." });
  }
});
app.get("/images/:nom", async (req, res) => {
  try {
    const image = await db.collection("images").findOne({ _id: req.params.nom });
    if (!image) return res.sendStatus(404);
    res.type(image.type).send(image.data.buffer);
  } catch {
    res.sendStatus(503);
  }
});
app.use(express.static(path.join(__dirname, "public")));

/* =========================================================
   UPLOAD D'IMAGES (espace gérant)
   ========================================================= */
if (!fs.existsSync(DOSSIER_IMAGES)) fs.mkdirSync(DOSSIER_IMAGES, { recursive: true });

const stockageImages = multer.diskStorage({
  destination: (req, file, callback) => callback(null, DOSSIER_IMAGES),
  filename: (req, file, callback) => callback(null, crypto.randomUUID() + "." + file.mimetype.split("/")[1]),
});
const uploadImage = multer({
  storage: stockageImages,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 Mo maximum
  fileFilter: (req, file, callback) => {
    if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) callback(null, true);
    else callback(new Error("Format d'image non supporté (jpg, png, webp ou gif uniquement)."));
  },
});

/* =========================================================
   ACCÈS À LA BASE DE DONNÉES (fichier JSON)
   ========================================================= */
// MongoDB : la copie en mémoire est chargée au démarrage, chaque écriture part dans la base
const { MongoClient, GridFSBucket } = require("mongodb");
if (!process.env.MONGODB_URI) {
  console.error("Définissez MONGODB_URI dans le fichier .env (ou sur Render).");
  process.exit(1);
}
const client = new MongoClient(process.env.MONGODB_URI);
const db = client.db("burkina_digital_learning");
let memoire, file = Promise.resolve();
const lireBase = () => structuredClone(memoire);

function ecrireBase(donnees) {
  const anciennes = new Map((memoire?.commandes || []).map((c) => [c.id, JSON.stringify(c)]));
  memoire = structuredClone(donnees);
  const { commandes = [], ...reste } = structuredClone(donnees);
  const ecriture = file.then(async () => {
    for (const c of commandes)
      if (anciennes.get(c.id) !== JSON.stringify(c)) await db.collection("commandes").replaceOne({ id: c.id }, c, { upsert: true });
    await db.collection("contenu").replaceOne({ _id: "base" }, reste, { upsert: true });
  });
  file = ecriture.catch((e) => console.error("Écriture MongoDB impossible :", e.message));
  return ecriture;
}

async function chargerBase() {
  await client.connect();
  const contenu = await db.collection("contenu").findOne({ _id: "base" }, { projection: { _id: 0 } });
  if (contenu) {
    memoire = { ...contenu, commandes: await db.collection("commandes").find({}, { projection: { _id: 0 } }).toArray() };
  } else {
    // premier démarrage : on importe le fichier existant, commandes comprises
    await ecrireBase(JSON.parse(fs.readFileSync(CHEMIN_BASE, "utf-8")));
  }
}

/* =========================================================
   PROTECTION DES ROUTES D'ADMINISTRATION
   ========================================================= */
function verifierMotDePasse(req, res, next) {
  const rates = essais.get(req.ip) || 0;
  if (rates >= 5) return res.status(429).json({ erreur: "Trop de tentatives. Réessayez dans 15 minutes." });
  if (!bonMotDePasse(req.headers["x-mot-de-passe"])) {
    essais.set(req.ip, rates + 1);
    return res.status(401).json({ erreur: "Mot de passe administrateur incorrect." });
  }
  next();
}

const api = express.Router();

/* =========================================================
   CONNEXION ADMIN
   ========================================================= */
api.post("/connexion", (req, res) => {
  req.headers["x-mot-de-passe"] = (req.body || {}).motDePasse;
  verifierMotDePasse(req, res, () => res.json({ succes: true }));
});

/* =========================================================
   FORMATIONS
   ========================================================= */
api.get("/formations", (req, res) => {
  res.json(lireBase().formations.map(({ contenu, ...f }) => f));
});

api.post("/formations", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  const nouvelle = {
    id: "f" + Date.now(),
    titre: "Nouvelle formation",
    type: "pdf",
    prix: 0,
    niveau: "",
    categorie: "",
    duree: "",
    image: "",
    apercu: "",
    description: "",
    modules: [],
    ...req.body,
  };
  base.formations.push(nouvelle);
  ecrireBase(base);
  res.status(201).json(nouvelle);
});

api.put("/formations/:id", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  const index = base.formations.findIndex((f) => f.id === req.params.id);
  if (index === -1) return res.status(404).json({ erreur: "Formation introuvable." });
  base.formations[index] = { ...base.formations[index], ...req.body, id: req.params.id };
  ecrireBase(base);
  res.json(base.formations[index]);
});

api.delete("/formations/:id", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  base.formations = base.formations.filter((f) => f.id !== req.params.id);
  ecrireBase(base);
  res.json({ succes: true });
});

api.post("/formations/reinitialiser", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  base.formations = JSON.parse(fs.readFileSync(CHEMIN_SEED_FORMATIONS, "utf-8"));
  ecrireBase(base);
  res.json(base.formations);
});

/* =========================================================
   PARAMÈTRES
   ========================================================= */
api.get("/parametres", (req, res) => {
  res.json(lireBase().parametres);
});

api.put("/parametres", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  base.parametres = { ...base.parametres, ...req.body };
  ecrireBase(base);
  res.json(base.parametres);
});

api.post("/parametres/reinitialiser", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  base.parametres = JSON.parse(fs.readFileSync(CHEMIN_SEED_PARAMETRES, "utf-8"));
  ecrireBase(base);
  res.json(base.parametres);
});

/* =========================================================
   COMMANDES
   ========================================================= */
api.get("/commandes", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  const commandes = [...(base.commandes || [])].sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json(commandes);
});

// les prix sont recalculés ici : on ne fait jamais confiance au navigateur
api.post("/commandes", async (req, res) => {
  const cle = "cmd:" + req.ip;
  essais.set(cle, (essais.get(cle) || 0) + 1);
  if (essais.get(cle) > 10) return res.status(429).json({ erreur: "Trop de commandes. Réessayez plus tard." });
  const base = lireBase();
  const recu = req.body || {};
  const lignes = (Array.isArray(recu.lignes) ? recu.lignes.slice(0, 30) : []).flatMap((l) => {
    const f = base.formations.find((x) => x.id === l?.id);
    const quantite = Math.min(20, Math.max(1, parseInt(l?.quantite, 10) || 1));
    return f ? [{ id: f.id, nom: f.titre, type: f.type, prixUnitaire: Number(f.prix) || 0, quantite }] : [];
  });
  if (!lignes.length) return res.status(400).json({ erreur: "Panier vide ou invalide." });
  const sousTotal = lignes.reduce((t, l) => t + l.prixUnitaire * l.quantite, 0);
  const promo = (base.codesPromo || []).find((c) => c.actif && c.code === String(recu.codePromo || "").toUpperCase());
  const reduction = promo ? Math.min(sousTotal, promo.type === "montant" ? promo.valeur : Math.round((sousTotal * promo.valeur) / 100)) : 0;
  const commande = {
    id: "cmd" + crypto.randomUUID(),
    numero: "CMD-" + Date.now().toString().slice(-6),
    date: new Date().toISOString(),
    statut: "en_attente",
    client: Object.fromEntries(Object.entries(recu.client || {}).slice(0, 8).map(([k, v]) => [texte(k), texte(v)])),
    lignes, sousTotal, reduction,
    codePromo: promo ? promo.code : null,
    moyenPaiement: texte(recu.moyenPaiement),
    total: sousTotal - reduction,
  };
  (base.commandes ||= []).push(commande);
  try {
    await ecrireBase(base);
  } catch {
    memoire.commandes = memoire.commandes.filter((c) => c.id !== commande.id);
    return res.status(503).json({ erreur: "Commande non enregistrée. Réessayez." });
  }
  res.status(201).json(commande);
});

api.put("/commandes/:id", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  const index = (base.commandes || []).findIndex((c) => c.id === req.params.id);
  if (index === -1) return res.status(404).json({ erreur: "Commande introuvable." });
  base.commandes[index] = { ...base.commandes[index], ...req.body, id: req.params.id };
  ecrireBase(base);
  res.json(base.commandes[index]);
});

/* =========================================================
   CODES PROMO
   ========================================================= */
api.get("/codes-promo", verifierMotDePasse, (req, res) => {
  res.json(lireBase().codesPromo || []);
});

api.post("/codes-promo", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  if (!base.codesPromo) base.codesPromo = [];
  const nouveau = {
    id: "promo" + Date.now(),
    code: (req.body.code || "").toUpperCase().trim(),
    type: req.body.type === "montant" ? "montant" : "pourcentage",
    valeur: Number(req.body.valeur) || 0,
    actif: req.body.actif !== false,
  };
  base.codesPromo.push(nouveau);
  ecrireBase(base);
  res.status(201).json(nouveau);
});

api.put("/codes-promo/:id", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  const index = (base.codesPromo || []).findIndex((c) => c.id === req.params.id);
  if (index === -1) return res.status(404).json({ erreur: "Code promo introuvable." });
  base.codesPromo[index] = { ...base.codesPromo[index], ...req.body, id: req.params.id };
  ecrireBase(base);
  res.json(base.codesPromo[index]);
});

api.delete("/codes-promo/:id", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  base.codesPromo = (base.codesPromo || []).filter((c) => c.id !== req.params.id);
  ecrireBase(base);
  res.json({ succes: true });
});

api.post("/codes-promo/verifier", (req, res) => {
  const base = lireBase();
  const codeSaisi = (req.body.code || "").toUpperCase().trim();
  const trouve = (base.codesPromo || []).find((c) => c.code === codeSaisi && c.actif);
  if (!trouve) return res.status(404).json({ valide: false, erreur: "Code promo invalide ou expiré." });
  res.json({ valide: true, type: trouve.type, valeur: trouve.valeur, code: trouve.code });
});

/* =========================================================
   TABLEAU DE BORD
   ========================================================= */
api.get("/statistiques", verifierMotDePasse, (req, res) => {
  const base = lireBase();
  const commandes = base.commandes || [];
  const formations = base.formations || [];

  const commandesValides = commandes.filter((c) => c.statut !== "annulee");
  const chiffreAffaires = commandesValides.reduce((total, c) => total + (c.total || 0), 0);

  const quantitesParFormation = {};
  commandesValides.forEach((c) => {
    (c.lignes || []).forEach((ligne) => {
      quantitesParFormation[ligne.id] = (quantitesParFormation[ligne.id] || 0) + ligne.quantite;
    });
  });
  const meilleuresVentes = Object.entries(quantitesParFormation)
    .map(([id, quantite]) => {
      const formation = formations.find((f) => f.id === id);
      return { nom: formation ? formation.titre : "Formation supprimée", quantite };
    })
    .sort((a, b) => b.quantite - a.quantite)
    .slice(0, 5);

  res.json({
    nombreCommandes: commandes.length,
    commandesEnAttente: commandes.filter((c) => c.statut === "en_attente").length,
    chiffreAffaires,
    meilleuresVentes,
  });
});

/* =========================================================
   UPLOAD D'IMAGE
   ========================================================= */
api.post("/upload", verifierMotDePasse, uploadImage.single("image"), async (req, res) => {
  if (!req.file) return res.status(400).json({ erreur: "Aucun fichier reçu." });
  const tete = fs.readFileSync(req.file.path).subarray(0, 12);
  const image = tete.subarray(0, 3).toString("hex") === "ffd8ff" || tete.toString("hex").startsWith("89504e47") ||
    tete.toString("latin1").startsWith("GIF8") || tete.toString("latin1", 8, 12) === "WEBP";
  if (!image) { fs.unlinkSync(req.file.path); return res.status(400).json({ erreur: "Ce fichier n’est pas une image." }); }
  try {
    await db.collection("images").insertOne({ _id: req.file.filename, type: req.file.mimetype, data: fs.readFileSync(req.file.path) });
  } catch {
    return res.status(503).json({ erreur: "Photo non enregistrée. Réessayez." });
  }
  res.json({ chemin: "images/" + req.file.filename });
});

require("./comptes")(app, { db, lireBase, verifierMotDePasse, essais });
app.use("/api", api);

/* =========================================================
   GESTION DES ERREURS D'UPLOAD
   ========================================================= */
app.use((erreur, req, res, next) => {
  if (erreur) return res.status(400).json({ erreur: erreur.message || "Erreur lors de l'envoi du fichier." });
  next();
});

/* =========================================================
   DÉMARRAGE DU SERVEUR
   ========================================================= */
chargerBase()
  .then(() => app.listen(PORT, () => {
  console.log(`✅ Digital Intelligency Product est en ligne : http://localhost:${PORT}`);
  console.log(`   Espace gérant : http://localhost:${PORT}/admin`);
}))
  .catch((e) => { console.error("Connexion MongoDB impossible :", e.message); process.exit(1); });
