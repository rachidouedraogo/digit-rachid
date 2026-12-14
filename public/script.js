/* =========================================================
   API (connexion au serveur / base de données)
   ========================================================= */
const API = {
  formations: "/api/formations",
  parametres: "/api/parametres",
};

const CLE_PANIER = "dip_panier"; // le panier reste local au visiteur, c'est normal
const ETIQUETTES_TYPE = { pdf: "📄 PDF", ebook: "📘 E-book", video: "🎥 Vidéo complète" };

async function chargerFormations() {
  const reponse = await fetch(API.formations);
  if (!reponse.ok) throw new Error("Impossible de charger les formations depuis le serveur.");
  return await reponse.json();
}

async function chargerParametres() {
  const reponse = await fetch(API.parametres);
  if (!reponse.ok) throw new Error("Impossible de charger les paramètres depuis le serveur.");
  return await reponse.json();
}

function formaterPrix(montant) {
  return Math.round(montant).toLocaleString("fr-FR") + " FCFA";
}

/* =========================================================
   ÉTAT GLOBAL
   ========================================================= */
let TOUTES_LES_FORMATIONS = [];
let PARAMETRES = null;
let PANIER = JSON.parse(localStorage.getItem(CLE_PANIER) || "[]");
let REDUCTION_APPLIQUEE = null;

function sauvegarderPanier() {
  localStorage.setItem(CLE_PANIER, JSON.stringify(PANIER));
}

/* =========================================================
   AFFICHAGE DU CATALOGUE
   ========================================================= */
function creerCarteFormation(formation) {
  const carte = document.createElement("div");
  carte.className = "formation-carte";
  carte.innerHTML = `
    <div class="formation-image-bloc">
      <img src="${formation.image}" alt="${formation.titre}"
           onerror="this.src='https://via.placeholder.com/480x300/10163a/ffffff?text=${encodeURIComponent(formation.titre)}'" />
      <span class="etiquette-type">${ETIQUETTES_TYPE[formation.type] || formation.type}</span>
    </div>
    <div class="formation-info">
      <span class="formation-categorie">${formation.categorie || ""}</span>
      <h3 class="formation-titre">${formation.titre}</h3>
      <p class="formation-meta">${formation.niveau || ""} · ${formation.duree || ""}</p>
      <p class="formation-description">${formation.description || ""}</p>
      <div class="formation-bas">
        <span class="formation-prix">${formaterPrix(formation.prix)}</span>
        <button class="bouton-ajout-rapide">Ajouter</button>
      </div>
    </div>
  `;

  carte.querySelector(".bouton-ajout-rapide").addEventListener("click", (e) => {
    e.stopPropagation();
    ajouterAuPanier(formation.id, 1);
    ouvrirPanier();
  });

  carte.addEventListener("click", () => ouvrirModalFormation(formation));
  return carte;
}

function afficherFormations(formations) {
  const conteneur = document.getElementById("liste-formations");
  conteneur.innerHTML = "";
  if (formations.length === 0) {
    conteneur.innerHTML = `<p class="chargement">Aucune formation ne correspond à votre recherche.</p>`;
    return;
  }
  formations.forEach((f) => conteneur.appendChild(creerCarteFormation(f)));
}

function remplirFiltreCategories(formations) {
  const select = document.getElementById("categorie-filtre");
  const categories = [...new Set(formations.map((f) => f.categorie).filter(Boolean))];
  categories.forEach((cat) => {
    const option = document.createElement("option");
    option.value = cat;
    option.textContent = cat;
    select.appendChild(option);
  });
}

function appliquerFiltres() {
  const texte = document.getElementById("recherche").value.toLowerCase();
  const type = document.getElementById("type-filtre").value;
  const categorie = document.getElementById("categorie-filtre").value;
  const tri = document.getElementById("tri-formations").value;

  let resultat = TOUTES_LES_FORMATIONS.filter((f) => {
    const okNom = f.titre.toLowerCase().includes(texte);
    const okType = !type || f.type === type;
    const okCategorie = !categorie || f.categorie === categorie;
    return okNom && okType && okCategorie;
  });

  if (tri === "prix-asc") resultat.sort((a, b) => a.prix - b.prix);
  if (tri === "prix-desc") resultat.sort((a, b) => b.prix - a.prix);
  if (tri === "nom") resultat.sort((a, b) => a.titre.localeCompare(b.titre));

  afficherFormations(resultat);
}

/* =========================================================
   FENÊTRE DE DÉTAIL FORMATION
   ========================================================= */
let FORMATION_MODAL = null;

function ouvrirModalFormation(formation) {
  FORMATION_MODAL = formation;

  const media = document.getElementById("modal-media");
  if (formation.apercu) {
    media.innerHTML = `<iframe src="${formation.apercu}" allowfullscreen title="Aperçu de ${formation.titre}"></iframe>`;
  } else {
    media.innerHTML = `<img src="${formation.image}" alt="${formation.titre}"
      onerror="this.src='https://via.placeholder.com/480x300/10163a/ffffff?text=${encodeURIComponent(formation.titre)}'" />`;
  }

  document.getElementById("modal-type").textContent = ETIQUETTES_TYPE[formation.type] || formation.type;
  document.getElementById("modal-titre").textContent = formation.titre;
  document.getElementById("modal-meta").textContent = `${formation.categorie || ""} · ${formation.niveau || ""} · ${formation.duree || ""}`;
  document.getElementById("modal-description").textContent = formation.description || "";
  document.getElementById("modal-prix").textContent = formaterPrix(formation.prix);

  const modules = document.getElementById("modal-modules");
  if (Array.isArray(formation.modules) && formation.modules.length > 0) {
    modules.innerHTML = formation.modules.map((m) => `<p>✔ ${m}</p>`).join("");
  } else {
    modules.innerHTML = "";
  }

  document.getElementById("modal-formation").classList.remove("cache");
}

function fermerModalFormation() {
  document.getElementById("modal-formation").classList.add("cache");
  document.getElementById("modal-media").innerHTML = "";
}

/* =========================================================
   GESTION DU PANIER (toujours local au navigateur du visiteur)
   ========================================================= */
function ajouterAuPanier(idFormation, quantite) {
  const existant = PANIER.find((l) => l.id === idFormation);
  if (existant) {
    existant.quantite += quantite;
  } else {
    PANIER.push({ id: idFormation, quantite });
  }
  sauvegarderPanier();
  actualiserAffichagePanier();
}

function modifierQuantitePanier(idFormation, delta) {
  const ligne = PANIER.find((l) => l.id === idFormation);
  if (!ligne) return;
  ligne.quantite += delta;
  if (ligne.quantite <= 0) PANIER = PANIER.filter((l) => l.id !== idFormation);
  sauvegarderPanier();
  actualiserAffichagePanier();
}

function retirerDuPanier(idFormation) {
  PANIER = PANIER.filter((l) => l.id !== idFormation);
  sauvegarderPanier();
  actualiserAffichagePanier();
}

function detailsPanier() {
  return PANIER.map((ligne) => {
    const formation = TOUTES_LES_FORMATIONS.find((f) => f.id === ligne.id);
    return formation ? { ...ligne, formation } : null;
  }).filter(Boolean);
}

function totalPanier() {
  return detailsPanier().reduce((total, l) => total + l.formation.prix * l.quantite, 0);
}

function actualiserAffichagePanier() {
  const conteneur = document.getElementById("panier-lignes");
  const details = detailsPanier();
  const badge = document.getElementById("badge-panier");
  const nombreArticles = details.reduce((n, l) => n + l.quantite, 0);

  if (nombreArticles > 0) {
    badge.textContent = nombreArticles;
    badge.classList.remove("cache");
  } else {
    badge.classList.add("cache");
  }

  document.getElementById("bouton-commander").disabled = details.length === 0;

  if (details.length === 0) {
    conteneur.innerHTML = `<p class="panier-vide">Votre panier est vide pour le moment.</p>`;
  } else {
    conteneur.innerHTML = "";
    details.forEach((ligne) => {
      const div = document.createElement("div");
      div.className = "ligne-panier";
      div.innerHTML = `
        <img src="${ligne.formation.image}" alt="${ligne.formation.titre}"
             onerror="this.src='https://via.placeholder.com/100x100/10163a/ffffff?text=DIP'" />
        <div>
          <p class="ligne-panier-nom">${ligne.formation.titre}</p>
          <p class="ligne-panier-type">${ETIQUETTES_TYPE[ligne.formation.type] || ""}</p>
          <div class="ligne-panier-controles">
            <button class="bouton-quantite" data-action="moins">−</button>
            <span>${ligne.quantite}</span>
            <button class="bouton-quantite" data-action="plus">+</button>
          </div>
        </div>
        <div class="ligne-panier-droite">
          <strong>${formaterPrix(ligne.formation.prix * ligne.quantite)}</strong>
          <button class="bouton-retirer">Retirer</button>
        </div>
      `;
      div.querySelector('[data-action="moins"]').addEventListener("click", () => modifierQuantitePanier(ligne.id, -1));
      div.querySelector('[data-action="plus"]').addEventListener("click", () => modifierQuantitePanier(ligne.id, 1));
      div.querySelector(".bouton-retirer").addEventListener("click", () => retirerDuPanier(ligne.id));
      conteneur.appendChild(div);
    });
  }

  document.getElementById("panier-sous-total").textContent = formaterPrix(totalPanier());
}

function ouvrirPanier() {
  document.getElementById("panier").classList.remove("cache");
  document.getElementById("voile").classList.remove("cache");
}
function fermerPanier() {
  document.getElementById("panier").classList.add("cache");
  document.getElementById("voile").classList.add("cache");
}

/* =========================================================
   TUNNEL DE COMMANDE
   ========================================================= */
function construireListeMoyensPaiement() {
  const conteneur = document.getElementById("liste-moyens-paiement");
  conteneur.innerHTML = "";
  const moyensActifs = (PARAMETRES.moyensPaiement || []).filter((m) => m.actif);

  moyensActifs.forEach((moyen, index) => {
    const label = document.createElement("label");
    label.className = "moyen-paiement";
    label.innerHTML = `<input type="radio" name="moyen-paiement" value="${moyen.id}" ${index === 0 ? "checked" : ""} /><span>${moyen.nom}</span>`;
    conteneur.appendChild(label);
  });
}

function calculerReduction(sousTotal) {
  if (!REDUCTION_APPLIQUEE) return 0;
  if (REDUCTION_APPLIQUEE.type === "pourcentage") return Math.round((sousTotal * REDUCTION_APPLIQUEE.valeur) / 100);
  return Math.min(REDUCTION_APPLIQUEE.valeur, sousTotal);
}

async function appliquerCodePromo() {
  const champCode = document.getElementById("code-promo");
  const messageEl = document.getElementById("message-code-promo");
  const code = champCode.value.trim();
  if (!code) return;

  try {
    const reponse = await fetch("/api/codes-promo/verifier", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const resultat = await reponse.json();
    if (resultat.valide) {
      REDUCTION_APPLIQUEE = resultat;
      messageEl.textContent = `Code "${resultat.code}" appliqué ✅`;
      messageEl.style.color = "var(--indigo)";
    } else {
      REDUCTION_APPLIQUEE = null;
      messageEl.textContent = resultat.erreur || "Code promo invalide.";
      messageEl.style.color = "var(--alerte)";
    }
  } catch (e) {
    REDUCTION_APPLIQUEE = null;
    messageEl.textContent = "Impossible de vérifier ce code pour le moment.";
    messageEl.style.color = "var(--alerte)";
  }

  messageEl.classList.remove("cache");
  actualiserRecapCommande();
}

function actualiserRecapCommande() {
  const sousTotal = totalPanier();
  const reduction = calculerReduction(sousTotal);
  const total = Math.max(0, sousTotal - reduction);
  document.getElementById("recap-commande").innerHTML = `
    <div><span>Sous-total</span><span>${formaterPrix(sousTotal)}</span></div>
    ${reduction > 0 ? `<div><span>Réduction</span><span>− ${formaterPrix(reduction)}</span></div>` : ""}
    <div class="total-final"><span>Total</span><span>${formaterPrix(total)}</span></div>
  `;
}

function ouvrirModalCommande() {
  if (detailsPanier().length === 0) return;
  REDUCTION_APPLIQUEE = null;
  document.getElementById("code-promo").value = "";
  document.getElementById("message-code-promo").classList.add("cache");
  construireListeMoyensPaiement();
  actualiserRecapCommande();
  document.getElementById("etape-informations").classList.remove("cache");
  document.getElementById("etape-confirmation").classList.add("cache");
  document.getElementById("modal-commande").classList.remove("cache");
}

function fermerModalCommande() {
  document.getElementById("modal-commande").classList.add("cache");
}

function genererMessageCommande(commande, moyenPaiement) {
  const lignesTexte = commande.lignes
    .map((l) => `• ${l.nom} (${ETIQUETTES_TYPE[l.type] || l.type}) x${l.quantite} — ${formaterPrix(l.prixUnitaire * l.quantite)}`)
    .join("\n");

  let message = `Bonjour, je souhaite acheter la commande n°${commande.numero} :\n\n`;
  message += `${lignesTexte}\n\n`;
  message += `Sous-total : ${formaterPrix(commande.sousTotal)}\n`;
  if (commande.reduction > 0) message += `Réduction (${commande.codePromo}) : − ${formaterPrix(commande.reduction)}\n`;
  message += `Total à payer : ${formaterPrix(commande.total)}\n\n`;
  message += `Moyen de paiement choisi : ${moyenPaiement.nom}\n\n`;
  message += `Nom : ${commande.client.nom}\n`;
  message += `Téléphone : ${commande.client.telephone}\n`;
  message += `Email : ${commande.client.email}\n`;
  if (commande.client.note) message += `Note : ${commande.client.note}\n`;

  return message;
}

async function enregistrerCommandeSurLeServeur(client, moyenPaiement) {
  const details = detailsPanier();
  const sousTotal = totalPanier();
  const reduction = calculerReduction(sousTotal);
  const total = Math.max(0, sousTotal - reduction);

  const corps = {
    client,
    lignes: details.map((l) => ({ id: l.formation.id, nom: l.formation.titre, type: l.formation.type, prixUnitaire: l.formation.prix, quantite: l.quantite })),
    sousTotal,
    reduction,
    codePromo: REDUCTION_APPLIQUEE ? REDUCTION_APPLIQUEE.code : null,
    moyenPaiement: moyenPaiement.nom,
    total,
  };

  const reponse = await fetch("/api/commandes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corps),
  });
  if (!reponse.ok) throw new Error("Impossible d'enregistrer la commande sur le serveur.");
  return await reponse.json();
}

async function afficherEtapeConfirmation(client, moyenPaiement) {
  const boutonValider = document.querySelector("#formulaire-commande button[type=submit]");
  boutonValider.disabled = true;
  boutonValider.textContent = "Enregistrement de la commande...";

  let commande;
  try {
    commande = await enregistrerCommandeSurLeServeur(client, moyenPaiement);
  } catch (erreur) {
    alert("Une erreur est survenue lors de l'enregistrement de votre commande. Merci de réessayer.");
    boutonValider.disabled = false;
    boutonValider.textContent = "Voir le récapitulatif";
    return;
  }

  const message = genererMessageCommande(commande, moyenPaiement);
  document.getElementById("recap-final").textContent = message;

  const blocInstructions = document.getElementById("bloc-instructions-paiement");
  if (moyenPaiement.numero) {
    blocInstructions.classList.remove("cache");
    blocInstructions.innerHTML = `
      <strong>Avant d'envoyer votre commande</strong>
      Envoyez ${formaterPrix(commande.total)} au ${moyenPaiement.numero} via ${moyenPaiement.nom},
      puis cliquez sur le bouton ci-dessous — vos formations vous seront envoyées dès réception du paiement.
    `;
  } else {
    blocInstructions.classList.add("cache");
    blocInstructions.innerHTML = "";
  }

  const lienWhatsApp = document.getElementById("lien-whatsapp-commande");
  lienWhatsApp.href = `https://wa.me/${PARAMETRES.whatsappNumero}?text=${encodeURIComponent(message)}`;

  PANIER = [];
  sauvegarderPanier();
  actualiserAffichagePanier();

  boutonValider.disabled = false;
  boutonValider.textContent = "Voir le récapitulatif";

  document.getElementById("etape-informations").classList.add("cache");
  document.getElementById("etape-confirmation").classList.remove("cache");
}

/* =========================================================
   ACCORDÉON FAQ
   ========================================================= */
function initialiserAccordeon() {
  document.querySelectorAll(".accordeon-question").forEach((bouton) => {
    bouton.addEventListener("click", () => {
      bouton.closest(".accordeon-item").classList.toggle("ouvert");
    });
  });
}

/* =========================================================
   INITIALISATION DE LA PAGE D'ACCUEIL
   ========================================================= */
async function initialiserPlateforme() {
  const conteneurFormations = document.getElementById("liste-formations");
  if (!conteneurFormations) return; // pas sur la page d'accueil

  try {
    TOUTES_LES_FORMATIONS = await chargerFormations();
    PARAMETRES = await chargerParametres();
  } catch (erreur) {
    conteneurFormations.innerHTML = `<p class="chargement">Impossible de contacter le serveur. Vérifiez qu'il est bien démarré (npm start).</p>`;
    console.error(erreur);
    return;
  }

  remplirFiltreCategories(TOUTES_LES_FORMATIONS);
  afficherFormations(TOUTES_LES_FORMATIONS);
  actualiserAffichagePanier();
  initialiserAccordeon();

  document.getElementById("nom-site").textContent = PARAMETRES.nomSite || "Burkina Digital Learning";
  document.querySelectorAll(".nom-site-pied").forEach((el) => (el.textContent = PARAMETRES.nomSite || "Burkina Digital Learning"));
  document.title = (PARAMETRES.nomSite || "Burkina Digital Learning") + " — Formations digitales";
  const accrocheTitre = document.getElementById("accroche-titre");
  if (accrocheTitre && PARAMETRES.accroche) accrocheTitre.textContent = PARAMETRES.accroche;

  const contactGeneral = document.getElementById("whatsapp-contact-general");
  contactGeneral.href = `https://wa.me/${PARAMETRES.whatsappNumero}?text=${encodeURIComponent(
    "Bonjour, je souhaite avoir des informations sur vos formations."
  )}`;

  const anneeSpan = document.getElementById("annee");
  if (anneeSpan) anneeSpan.textContent = new Date().getFullYear();

  document.getElementById("recherche").addEventListener("input", appliquerFiltres);
  document.getElementById("type-filtre").addEventListener("change", appliquerFiltres);
  document.getElementById("categorie-filtre").addEventListener("change", appliquerFiltres);
  document.getElementById("tri-formations").addEventListener("change", appliquerFiltres);

  document.getElementById("bouton-menu").addEventListener("click", () => {
    document.getElementById("nav-principale").classList.toggle("ouvert");
  });

  document.getElementById("bouton-panier").addEventListener("click", ouvrirPanier);
  document.getElementById("fermer-panier").addEventListener("click", fermerPanier);
  document.getElementById("voile").addEventListener("click", () => {
    fermerPanier();
    fermerModalCommande();
  });

  document.querySelector(".fermer-modal-formation").addEventListener("click", fermerModalFormation);
  document.getElementById("modal-formation").addEventListener("click", (e) => {
    if (e.target.id === "modal-formation") fermerModalFormation();
  });
  document.getElementById("modal-ajouter").addEventListener("click", () => {
    if (FORMATION_MODAL) {
      ajouterAuPanier(FORMATION_MODAL.id, 1);
      fermerModalFormation();
      ouvrirPanier();
    }
  });

  document.getElementById("bouton-commander").addEventListener("click", () => {
    fermerPanier();
    ouvrirModalCommande();
  });
  document.getElementById("appliquer-code-promo").addEventListener("click", appliquerCodePromo);
  document.querySelector(".fermer-modal-commande").addEventListener("click", fermerModalCommande);
  document.getElementById("modal-commande").addEventListener("click", (e) => {
    if (e.target.id === "modal-commande") fermerModalCommande();
  });
  document.getElementById("formulaire-commande").addEventListener("submit", (e) => {
    e.preventDefault();
    const client = {
      nom: document.getElementById("client-nom").value.trim(),
      telephone: document.getElementById("client-telephone").value.trim(),
      email: document.getElementById("client-email").value.trim(),
      note: document.getElementById("client-note").value.trim(),
    };
    const idMoyen = document.querySelector('input[name="moyen-paiement"]:checked').value;
    const moyenPaiement = PARAMETRES.moyensPaiement.find((m) => m.id === idMoyen);
    afficherEtapeConfirmation(client, moyenPaiement);
  });
  document.getElementById("retour-informations").addEventListener("click", () => {
    document.getElementById("etape-confirmation").classList.add("cache");
    document.getElementById("etape-informations").classList.remove("cache");
  });
}

document.addEventListener("DOMContentLoaded", initialiserPlateforme);

/* =========================================================
   APPLICATION INSTALLABLE (PWA)
   ========================================================= */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch((erreur) => {
      console.warn("Le service worker n'a pas pu être installé :", erreur);
    });
  });
}

let evenementInstallationDifferee = null;

window.addEventListener("beforeinstallprompt", (evenement) => {
  evenement.preventDefault();
  evenementInstallationDifferee = evenement;
  const bandeau = document.getElementById("bandeau-installation");
  if (bandeau && !localStorage.getItem("dip_installation_ignoree")) {
    bandeau.classList.remove("cache");
  }
});

document.addEventListener("DOMContentLoaded", () => {
  const boutonInstaller = document.getElementById("bouton-installer");
  const boutonIgnorer = document.getElementById("bouton-ignorer-installation");
  const bandeau = document.getElementById("bandeau-installation");
  if (!boutonInstaller) return;

  boutonInstaller.addEventListener("click", async () => {
    if (!evenementInstallationDifferee) return;
    evenementInstallationDifferee.prompt();
    await evenementInstallationDifferee.userChoice;
    evenementInstallationDifferee = null;
    bandeau.classList.add("cache");
  });

  boutonIgnorer.addEventListener("click", () => {
    bandeau.classList.add("cache");
    localStorage.setItem("dip_installation_ignoree", "1");
  });
});

window.addEventListener("appinstalled", () => {
  const bandeau = document.getElementById("bandeau-installation");
  if (bandeau) bandeau.classList.add("cache");
});
