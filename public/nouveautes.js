// Côté client : comptes, types d'accès, vidéo de description
(() => {
  const CLE = "bdl_jeton", $ = (s) => document.querySelector(s);
  const el = (t, props = {}, ...enfants) => { const e = Object.assign(document.createElement(t), props); e.append(...enfants); return e; };
  const prix = (f) => f.acces === "gratuit" ? "Gratuit" : formaterPrix(f.prix) + ({ mensuel: " / mois", annuel: " / an" }[f.acces] || "");
  const lecteur = (url) => url.startsWith("media/") ? el("video", { src: "/" + url, controls: true, playsInline: true }) : el("iframe", { src: url, allowFullscreen: true, title: "Vidéo" });

  const carteBase = creerCarteFormation, modalBase = ouvrirModalFormation;
  creerCarteFormation = (f) => {
    const c = carteBase(f), b = c.querySelector(".bouton-ajout-rapide");
    c.querySelector(".formation-prix").textContent = prix(f);
    if (f.acces === "gratuit") { const g = b.cloneNode(); g.textContent = "Accéder"; g.onclick = (e) => { e.stopPropagation(); ouvrirCompte(); }; b.replaceWith(g); }
    return c;
  };
  ouvrirModalFormation = (f) => {
    modalBase(f);
    $("#modal-prix").textContent = prix(f);
    if (f.videoDesc) $("#modal-media").replaceChildren(lecteur(f.videoDesc));
    $("#modal-ajouter").hidden = f.acces === "gratuit";
  };

  const fond = el("div", { className: "modal cache" }), boite = el("div", { className: "modal-contenu compte" });
  fond.append(boite); document.body.append(fond);
  const bouton = el("button", { type: "button", className: "bouton bouton-contour bouton-compte", textContent: "Mon compte", onclick: () => ouvrirCompte() });
  $("#bouton-panier").before(bouton);
  const fermer = () => el("button", { className: "bouton-fermer", textContent: "×", ariaLabel: "Fermer", onclick: () => { fond.classList.add("cache"); boite.replaceChildren(); } });

  async function ouvrirCompte(inscription = false) {
    fond.classList.remove("cache");
    const jeton = localStorage.getItem(CLE);
    if (jeton) {
      const r = await fetch("/api/moi", { headers: { Authorization: "Bearer " + jeton } });
      if (r.ok) {
        const { nom, formations } = await r.json();
        const liste = formations.map((f) => el("p", {}, /^https:\/\//.test(f.contenu) ? el("a", { href: f.contenu, target: "_blank", rel: "noopener", textContent: f.titre }) : f.titre + " (contenu bientôt disponible)",
          f.fin > 1 ? " — jusqu’au " + new Date(f.fin).toLocaleDateString("fr-FR") : ""));
        return boite.replaceChildren(fermer(), el("h2", { textContent: "Bonjour " + nom }), ...(liste.length ? liste : [el("p", { textContent: "Aucune formation débloquée pour le moment." })]),
          el("button", { className: "bouton bouton-contour", textContent: "Se déconnecter", onclick: () => { localStorage.removeItem(CLE); ouvrirCompte(); } }));
      }
      if (r.status === 401) localStorage.removeItem(CLE);
    }
    const champ = (name, type, placeholder) => el("input", { name, type, placeholder, ariaLabel: placeholder, required: true });
    const message = el("p", { role: "status" });
    const form = el("form", {}, ...(inscription ? [champ("nom", "text", "Nom complet")] : []), champ("email", "email", "Email"), champ("motDePasse", "password", "Mot de passe (8 caractères minimum)"),
      el("button", { className: "bouton bouton-plein bouton-large", textContent: inscription ? "Créer mon compte" : "Se connecter" }), message);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const r = await fetch(inscription ? "/api/inscription" : "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      const d = await r.json();
      if (!r.ok) return (message.textContent = d.erreur);
      localStorage.setItem(CLE, d.jeton); ouvrirCompte();
    };
    boite.replaceChildren(fermer(), el("h2", { textContent: inscription ? "Inscription" : "Connexion" }), form,
      el("button", { className: "bouton bouton-texte", textContent: inscription ? "J’ai déjà un compte" : "Nouveau ? Créer un compte", onclick: () => ouvrirCompte(!inscription) }));
  }
})();
