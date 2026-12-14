// Comptes utilisateurs, droits d'accès et vidéos
const crypto = require("crypto");
const { GridFSBucket, ObjectId } = require("mongodb");
module.exports = (app, { db, lireBase, verifierMotDePasse, essais }) => {
  const users = () => db.collection("utilisateurs"), bucket = () => new GridFSBucket(db, { bucketName: "medias" });
  const signer = (s) => crypto.createHmac("sha256", "session:" + process.env.ADMIN_PASSWORD).update(s).digest("hex");
  const hacher = (mdp, sel) => crypto.scryptSync(String(mdp), sel, 32).toString("hex");
  const jeton = (email) => { const c = Buffer.from(JSON.stringify([email, Date.now() + 7 * 864e5])).toString("base64url"); return c + "." + signer(c); };
  const route = (f) => (req, res) => f(req, res).catch(() => res.status(503).json({ erreur: "Service indisponible. Réessayez." }));
  async function membre(req) {
    const [c, s] = String(req.headers.authorization || "").replace("Bearer ", "").split(".");
    if (!c || s !== signer(c)) return null;
    const [email, fin] = JSON.parse(Buffer.from(c, "base64url"));
    return fin > Date.now() ? users().findOne({ _id: email }) : null;
  }
  const ouvert = (u, f) => f.acces === "gratuit" || u.acces?.[f.id] === true || u.acces?.[f.id] > Date.now();
  const limiter = (req, res, next) => {
    const k = "u:" + req.ip; essais.set(k, (essais.get(k) || 0) + 1);
    essais.get(k) > 20 ? res.status(429).json({ erreur: "Trop de tentatives. Réessayez dans 15 minutes." }) : next();
  };

  app.post("/api/inscription", limiter, route(async (req, res) => {
    const { nom, email, motDePasse } = req.body || {}, id = String(email || "").trim().toLowerCase();
    if (!nom || !/^\S+@\S+\.\S+$/.test(id) || String(motDePasse || "").length < 8) return res.status(400).json({ erreur: "Nom, email valide et mot de passe de 8 caractères minimum." });
    if (await users().findOne({ _id: id })) return res.status(409).json({ erreur: "Ce compte existe déjà : connectez-vous." });
    const sel = crypto.randomBytes(16).toString("hex");
    await users().insertOne({ _id: id, nom: String(nom).slice(0, 80), sel, mdp: hacher(motDePasse, sel), acces: {} });
    res.json({ jeton: jeton(id) });
  }));
  app.post("/api/login", limiter, route(async (req, res) => {
    const u = await users().findOne({ _id: String(req.body?.email || "").trim().toLowerCase() });
    if (!u || hacher(req.body.motDePasse, u.sel) !== u.mdp) return res.status(401).json({ erreur: "Email ou mot de passe incorrect." });
    res.json({ jeton: jeton(u._id) });
  }));
  app.get("/api/moi", route(async (req, res) => {
    const u = await membre(req);
    if (!u) return res.status(401).json({ erreur: "Connectez-vous." });
    const formations = lireBase().formations.filter((f) => ouvert(u, f)).map((f) => ({ id: f.id, titre: f.titre, contenu: f.contenu || "", fin: u.acces?.[f.id] }));
    res.json({ nom: u.nom, formations });
  }));

  app.get("/api/admin/formations", verifierMotDePasse, (req, res) => res.json(lireBase().formations));
  app.get("/api/admin/utilisateurs", verifierMotDePasse, route(async (req, res) =>
    res.json(await users().find({}, { projection: { sel: 0, mdp: 0 } }).toArray())));
  app.post("/api/admin/acces", verifierMotDePasse, route(async (req, res) => {
    const { email, formationId, retirer } = req.body, f = lireBase().formations.find((x) => x.id === formationId);
    const u = await users().findOne({ _id: email });
    if (!f || !u) return res.status(404).json({ erreur: "Compte ou formation introuvable." });
    const jours = { mensuel: 30, annuel: 365 }[f.acces];
    const fin = jours ? Math.max(Date.now(), u.acces?.[f.id] || 0) + jours * 864e5 : true;
    await users().updateOne({ _id: email }, retirer ? { $unset: { ["acces." + f.id]: "" } } : { $set: { ["acces." + f.id]: fin } });
    res.json({ succes: true });
  }));

  app.post("/api/medias", verifierMotDePasse, route(async (req, res) => {
    const morceaux = []; let taille = 0;
    for await (const m of req) { if ((taille += m.length) > 50 * 1024 * 1024) return res.status(413).json({ erreur: "50 Mo maximum." }); morceaux.push(m); }
    const data = Buffer.concat(morceaux);
    if (data.toString("latin1", 4, 8) !== "ftyp") return res.status(400).json({ erreur: "Choisissez une vidéo MP4." });
    const envoi = bucket().openUploadStream("video.mp4");
    await new Promise((ok, ko) => envoi.on("finish", ok).on("error", ko).end(data));
    res.json({ chemin: "media/" + envoi.id + ".mp4" });
  }));
  app.get("/media/:nom", route(async (req, res) => {
    const id = req.params.nom.replace(".mp4", "");
    const v = ObjectId.isValid(id) && (await bucket().find({ _id: new ObjectId(id) }).next());
    if (!v) return res.sendStatus(404);
    const p = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    const debut = p ? Number(p[1]) : 0, fin = p?.[2] ? Math.min(Number(p[2]), v.length - 1) : v.length - 1;
    if (debut > fin) return res.sendStatus(416);
    if (p) res.status(206).set("Content-Range", `bytes ${debut}-${fin}/${v.length}`);
    res.set({ "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Content-Length": fin - debut + 1 });
    bucket().openDownloadStream(v._id, { start: debut, end: fin + 1 }).pipe(res);
  }));
};
