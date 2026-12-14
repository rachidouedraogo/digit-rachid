/* =========================================================
   CONNEXION ADMIN
   ========================================================= */
const CLE_SESSION = "dip_mdp_admin";

function motDePasseActuel() {
  return sessionStorage.getItem(CLE_SESSION);
}

async function tenterConnexion(motDePasse) {
  const reponse = await fetch("/api/connexion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ motDePasse }),
  });
  return reponse.ok;
}

function afficherEspaceAdmin() {
  document.getElementById("ecran-connexion").classList.add("cache");
  document.getElementById("contenu-admin").classList.remove("cache");
  initialiserAdmin();
}

document.getElementById("formulaire-connexion").addEventListener("submit", async (e) => {
  e.preventDefault();
  const motDePasse = document.getElementById("mot-de-passe").value;
  const ok = await tenterConnexion(motDePasse);
  if (ok) {
    sessionStorage.setItem(CLE_SESSION, motDePasse);
    afficherEspaceAdmin();
  } else {
    const erreur = document.getElementById("erreur-connexion");
    erreur.textContent = "Mot de passe incorrect, réessayez.";
    erreur.classList.remove("cache");
  }
});

document.addEventListener("DOMContentLoaded", () => {
  // Si un mot de passe est déjà en mémoire pour cette session de navigateur, on saute l'écran de connexion
  const memorise = motDePasseActuel();
  if (memorise) {
    tenterConnexion(memorise).then((ok) => {
      if (ok) afficherEspaceAdmin();
      else sessionStorage.removeItem(CLE_SESSION);
    });
  }
});

/* =========================================================
   APPELS API PROTÉGÉS (nécessitent le mot de passe)
   ========================================================= */
async function appelAdmin(url, methode, corps) {
  const reponse = await fetch(url, {
    method: methode,
    headers: {
      "Content-Type": "application/json",
      "x-mot-de-passe": motDePasseActuel(),
    },
    body: corps ? JSON.stringify(corps) : undefined,
  });

  if (reponse.status === 401) {
    alert("Votre session a expiré ou le mot de passe est incorrect. Merci de vous reconnecter.");
    sessionStorage.removeItem(CLE_SESSION);
    location.reload();
    throw new Error("Non autorisé");
  }

  return reponse.json();
}

/* =========================================================
   ÉTAT LOCAL DE L'ADMIN
   ========================================================= */
let formationsAdmin = [];
let parametresAdmin = null;

async function initialiserAdmin() {
  formationsAdmin = await chargerFormations();
  parametresAdmin = await chargerParametres();

  afficherCartesAdmin();
  afficherFormulaireParametres();
  chargerEtAfficherCommandes();
  chargerEtAfficherPromo();
  chargerEtAfficherStatistiques();

  document.getElementById("ajouter-formation").addEventListener("click", ajouterNouvelleFormation);
  document.getElementById("reinitialiser-formations").addEventListener("click", reinitialiserFormations);
  document.getElementById("enregistrer-parametres").addEventListener("click", enregistrerParametres);
  document.getElementById("reinitialiser-parametres").addEventListener("click", reinitialiserParametres);
  document.getElementById("formulaire-promo").addEventListener("submit", creerCodePromo);
  document.getElementById("bouton-deconnexion").addEventListener("click", (e) => {
    e.preventDefault();
    sessionStorage.removeItem(CLE_SESSION);
    location.reload();
  });

  document.querySelectorAll(".admin-onglet").forEach((bouton) => {
    bouton.addEventListener("click", () => {
      basculerOnglet(bouton.dataset.onglet);
      if (bouton.dataset.onglet === "commandes") chargerEtAfficherCommandes();
      if (bouton.dataset.onglet === "tableau-de-bord") chargerEtAfficherStatistiques();
    });
  });
}

function basculerOnglet(nom) {
  document.querySelectorAll(".admin-onglet").forEach((b) => b.classList.toggle("actif", b.dataset.onglet === nom));
  document.getElementById("panneau-formations").classList.toggle("cache", nom !== "formations");
  document.getElementById("panneau-commandes").classList.toggle("cache", nom !== "commandes");
  document.getElementById("panneau-promo").classList.toggle("cache", nom !== "promo");
  document.getElementById("panneau-tableau-de-bord").classList.toggle("cache", nom !== "tableau-de-bord");
  document.getElementById("panneau-parametres").classList.toggle("cache", nom !== "parametres");
}

/* =========================================================
   GESTION DES FORMATIONS
   ========================================================= */
function afficherCartesAdmin() {
  const conteneur = document.getElementById("liste-admin");
  const modele = document.getElementById("modele-carte-admin");
  conteneur.innerHTML = "";

  formationsAdmin.forEach((formation) => {
    const carte = modele.content.cloneNode(true).querySelector(".admin-carte");
    carte.dataset.id = formation.id;

    carte.querySelector(".champ-titre").value = formation.titre || "";
    carte.querySelector(".champ-type").value = formation.type || "pdf";
    carte.querySelector(".champ-prix").value = formation.prix || 0;
    carte.querySelector(".champ-niveau").value = formation.niveau || "";
    carte.querySelector(".champ-categorie").value = formation.categorie || "";
    carte.querySelector(".champ-duree").value = formation.duree || "";
    carte.querySelector(".champ-image").value = formation.image || "";
    carte.querySelector(".champ-apercu").value = formation.apercu || "";
    carte.querySelector(".champ-description").value = formation.description || "";
    carte.querySelector(".champ-modules").value = (formation.modules || []).join("\n");

    // On enregistre au moment où l'utilisateur quitte le champ (pas à chaque lettre tapée)
    carte.querySelectorAll("input:not(.champ-upload-image), textarea, select").forEach((champ) => {
      champ.addEventListener("change", () => enregistrerModificationFormation(carte));
    });

    const champUpload = carte.querySelector(".champ-upload-image");
    const statutUpload = carte.querySelector(".statut-upload");
    champUpload.addEventListener("change", async () => {
      const fichier = champUpload.files[0];
      if (!fichier) return;
      statutUpload.textContent = "Envoi en cours...";
      statutUpload.className = "statut-upload";
      try {
        const resultat = await televerserImage(fichier);
        carte.querySelector(".champ-image").value = resultat.chemin;
        statutUpload.textContent = "Image envoyée ✅";
        statutUpload.className = "statut-upload succes";
        enregistrerModificationFormation(carte);
      } catch (erreur) {
        statutUpload.textContent = erreur.message || "Échec de l'envoi.";
        statutUpload.className = "statut-upload erreur";
      }
    });

    carte.querySelector(".bouton-supprimer").addEventListener("click", () => {
      if (confirm(`Supprimer "${formation.titre}" ?`)) supprimerFormation(formation.id);
    });

    conteneur.appendChild(carte);
  });
}

async function televerserImage(fichier) {
  const donnees = new FormData();
  donnees.append("image", fichier);
  const reponse = await fetch("/api/upload", {
    method: "POST",
    headers: { "x-mot-de-passe": motDePasseActuel() },
    body: donnees,
  });
  if (reponse.status === 401) {
    alert("Votre session a expiré. Merci de vous reconnecter.");
    sessionStorage.removeItem(CLE_SESSION);
    location.reload();
    throw new Error("Non autorisé");
  }
  const resultat = await reponse.json();
  if (!reponse.ok) throw new Error(resultat.erreur || "Échec de l'envoi.");
  return resultat;
}

async function enregistrerModificationFormation(carte) {
  const id = carte.dataset.id;
  const formation = formationsAdmin.find((f) => f.id === id);
  if (!formation) return;

  formation.titre = carte.querySelector(".champ-titre").value;
  formation.type = carte.querySelector(".champ-type").value;
  formation.prix = Number(carte.querySelector(".champ-prix").value) || 0;
  formation.niveau = carte.querySelector(".champ-niveau").value;
  formation.categorie = carte.querySelector(".champ-categorie").value;
  formation.duree = carte.querySelector(".champ-duree").value;
  formation.image = carte.querySelector(".champ-image").value;
  formation.apercu = carte.querySelector(".champ-apercu").value;
  formation.description = carte.querySelector(".champ-description").value;
  formation.modules = carte.querySelector(".champ-modules").value
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  await appelAdmin(`/api/formations/${id}`, "PUT", formation);
}

async function ajouterNouvelleFormation() {
  const nouvelle = await appelAdmin("/api/formations", "POST", {
    titre: "Nouvelle formation",
    type: "pdf",
    prix: 0,
    niveau: "",
    categorie: "",
    duree: "",
    image: "images/nouvelle-formation.jpg",
    apercu: "",
    description: "",
    modules: [],
  });
  formationsAdmin.push(nouvelle);
  afficherCartesAdmin();
}

async function supprimerFormation(id) {
  await appelAdmin(`/api/formations/${id}`, "DELETE");
  formationsAdmin = formationsAdmin.filter((f) => f.id !== id);
  afficherCartesAdmin();
}

async function reinitialiserFormations() {
  if (!confirm("Cela va supprimer vos modifications et revenir au catalogue d'origine. Continuer ?")) return;
  formationsAdmin = await appelAdmin("/api/formations/reinitialiser", "POST");
  afficherCartesAdmin();
}

/* =========================================================
   GESTION DES PARAMÈTRES
   ========================================================= */
function afficherFormulaireParametres() {
  document.getElementById("param-nom-site").value = parametresAdmin.nomSite || "";
  document.getElementById("param-accroche").value = parametresAdmin.accroche || "";
  document.getElementById("param-whatsapp").value = parametresAdmin.whatsappNumero || "";

  const conteneur = document.getElementById("liste-moyens-admin");
  conteneur.innerHTML = "";
  (parametresAdmin.moyensPaiement || []).forEach((moyen, index) => {
    const ligne = document.createElement("div");
    ligne.className = "moyen-paiement-ligne";
    ligne.innerHTML = `
      <input type="checkbox" data-index="${index}" data-champ="actif" ${moyen.actif ? "checked" : ""} />
      <span>${moyen.nom}</span>
      <input type="text" data-index="${index}" data-champ="numero" value="${moyen.numero || ""}"
             placeholder="Numéro à afficher au client" />
    `;
    conteneur.appendChild(ligne);
  });
}

async function enregistrerParametres() {
  parametresAdmin.nomSite = document.getElementById("param-nom-site").value.trim();
  parametresAdmin.accroche = document.getElementById("param-accroche").value.trim();
  parametresAdmin.whatsappNumero = document.getElementById("param-whatsapp").value.trim();

  document.querySelectorAll("#liste-moyens-admin [data-champ]").forEach((champ) => {
    const index = Number(champ.dataset.index);
    if (champ.dataset.champ === "actif") {
      parametresAdmin.moyensPaiement[index].actif = champ.checked;
    } else if (champ.dataset.champ === "numero") {
      parametresAdmin.moyensPaiement[index].numero = champ.value.trim();
    }
  });

  parametresAdmin = await appelAdmin("/api/parametres", "PUT", parametresAdmin);
  alert("Paramètres enregistrés sur le serveur ✅");
}

async function reinitialiserParametres() {
  if (!confirm("Cela va supprimer vos paramètres personnalisés et revenir aux valeurs d'origine. Continuer ?")) return;
  parametresAdmin = await appelAdmin("/api/parametres/reinitialiser", "POST");
  afficherFormulaireParametres();
}

/* =========================================================
   COMMANDES
   ========================================================= */
const LIBELLES_STATUT = { en_attente: "En attente", confirmee: "Confirmée", livree: "Livrée", annulee: "Annulée" };

async function chargerEtAfficherCommandes() {
  const commandes = await appelAdmin("/api/commandes", "GET");
  const conteneur = document.getElementById("liste-commandes");
  conteneur.innerHTML = "";

  if (!commandes || commandes.length === 0) {
    conteneur.innerHTML = `<p class="admin-note">Aucune commande reçue pour le moment.</p>`;
    return;
  }

  commandes.forEach((commande) => {
    const carte = document.createElement("div");
    carte.className = "commande-carte";
    const lignesTexte = (commande.lignes || [])
      .map((l) => `<p>${l.nom} × ${l.quantite} — ${formaterPrix(l.prixUnitaire * l.quantite)}</p>`)
      .join("");

    carte.innerHTML = `
      <div class="commande-entete">
        <span class="commande-numero">${commande.numero}</span>
        <span class="commande-date">${new Date(commande.date).toLocaleString("fr-FR")}</span>
      </div>
      <div class="commande-lignes">${lignesTexte}</div>
      <div class="commande-client">
        ${commande.client?.nom || ""} · ${commande.client?.telephone || ""} · ${commande.client?.email || ""}
        ${commande.codePromo ? `<br />Code promo utilisé : ${commande.codePromo}` : ""}
      </div>
      <div class="commande-pied">
        <span class="commande-total">Total : ${formaterPrix(commande.total)} (${commande.moyenPaiement || ""})</span>
        <select class="statut-select statut-${commande.statut}">
          ${Object.entries(LIBELLES_STATUT).map(([valeur, libelle]) =>
            `<option value="${valeur}" ${commande.statut === valeur ? "selected" : ""}>${libelle}</option>`
          ).join("")}
        </select>
      </div>
    `;

    carte.querySelector(".statut-select").addEventListener("change", async (e) => {
      await appelAdmin(`/api/commandes/${commande.id}`, "PUT", { statut: e.target.value });
      e.target.className = `statut-select statut-${e.target.value}`;
    });

    conteneur.appendChild(carte);
  });
}

/* =========================================================
   CODES PROMO
   ========================================================= */
async function chargerEtAfficherPromo() {
  const codes = await appelAdmin("/api/codes-promo", "GET");
  const conteneur = document.getElementById("liste-promo");
  conteneur.innerHTML = "";

  if (!codes || codes.length === 0) {
    conteneur.innerHTML = `<p class="admin-note">Aucun code promo créé pour le moment.</p>`;
    return;
  }

  codes.forEach((code) => {
    const carte = document.createElement("div");
    carte.className = "promo-carte";
    const valeurTexte = code.type === "pourcentage" ? `${code.valeur}%` : formaterPrix(code.valeur);
    carte.innerHTML = `
      <div>
        <span class="promo-code">${code.code}</span>
        <span class="promo-details"> — Réduction de ${valeurTexte}</span>
      </div>
      <div class="promo-actions">
        <label style="display:flex; align-items:center; gap:6px; font-size:0.85rem;">
          <input type="checkbox" class="promo-actif" ${code.actif ? "checked" : ""} /> Actif
        </label>
        <button class="bouton-supprimer">🗑</button>
      </div>
    `;

    carte.querySelector(".promo-actif").addEventListener("change", async (e) => {
      await appelAdmin(`/api/codes-promo/${code.id}`, "PUT", { actif: e.target.checked });
    });

    carte.querySelector(".bouton-supprimer").addEventListener("click", async () => {
      if (!confirm(`Supprimer le code "${code.code}" ?`)) return;
      await appelAdmin(`/api/codes-promo/${code.id}`, "DELETE");
      chargerEtAfficherPromo();
    });

    conteneur.appendChild(carte);
  });
}

async function creerCodePromo(e) {
  e.preventDefault();
  const code = document.getElementById("nouveau-code").value.trim();
  const type = document.getElementById("nouveau-type-promo").value;
  const valeur = Number(document.getElementById("nouvelle-valeur-promo").value) || 0;
  if (!code || valeur <= 0) return;

  await appelAdmin("/api/codes-promo", "POST", { code, type, valeur, actif: true });
  document.getElementById("formulaire-promo").reset();
  chargerEtAfficherPromo();
}

/* =========================================================
   TABLEAU DE BORD
   ========================================================= */
async function chargerEtAfficherStatistiques() {
  const stats = await appelAdmin("/api/statistiques", "GET");

  document.getElementById("cartes-stats").innerHTML = `
    <div class="carte-stat"><div class="valeur">${formaterPrix(stats.chiffreAffaires)}</div><div class="libelle">Chiffre d'affaires</div></div>
    <div class="carte-stat"><div class="valeur">${stats.nombreCommandes}</div><div class="libelle">Commandes reçues</div></div>
    <div class="carte-stat"><div class="valeur">${stats.commandesEnAttente}</div><div class="libelle">En attente</div></div>
  `;

  const listeVentes = document.getElementById("liste-meilleures-ventes");
  listeVentes.innerHTML = stats.meilleuresVentes.length
    ? stats.meilleuresVentes.map((v) => `<div class="ligne-classement"><span>${v.nom}</span><strong>${v.quantite} vendu(s)</strong></div>`).join("")
    : `<p class="admin-note">Pas encore assez de données.</p>`;
}
