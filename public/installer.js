// Bouton permanent « Installer sur votre mobile »
(() => {
  const bouton = document.getElementById('installer-mobile'), aide = document.getElementById('aide-installation');
  const dejaInstallee = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let invite = null;
  bouton.hidden = !!dejaInstallee;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; });
  addEventListener('appinstalled', () => { bouton.hidden = true; aide.textContent = 'Application installée.'; });
  bouton.addEventListener('click', async () => {
    const courante = invite;
    invite = null;
    try {
      if (courante) { await courante.prompt(); return; }
    } catch { /* invitation déjà utilisée par le bandeau */ }
    aide.textContent = ios
      ? 'Sur iPhone : ouvrez ce site dans Safari, touchez Partager, puis « Sur l’écran d’accueil ».'
      : 'Ouvrez le menu ⋮ du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
  });
})();
