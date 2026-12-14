// Vidéo d'accueil, défilement images/vidéos et images fixes
(() => {
  const video = document.getElementById('video-accueil'), son = document.getElementById('son');
  video.muted = true;
  video.addEventListener('loadedmetadata', () => { video.hidden = false; son.hidden = false; video.play().catch(() => {}); });
  son.onclick = () => { video.muted = false; video.currentTime = 0; video.play(); son.hidden = true; };
  video.src = '/video';

  fetch('/api/parametres').then((r) => r.json()).then(({ diaporama = [], imagesFixes = [] }) => {
    const zone = document.getElementById('diaporama');
    let i = 0, minuteur;
    const montrer = (n) => {
      clearTimeout(minuteur);
      i = (n + diaporama.length) % diaporama.length;
      const estVideo = diaporama[i].endsWith('.mp4');
      const m = document.createElement(estVideo ? 'video' : 'img');
      m.src = '/' + diaporama[i];
      if (estVideo) { Object.assign(m, { muted: true, autoplay: true, controls: true, playsInline: true }); m.onended = () => montrer(i + 1); }
      else { m.alt = 'Nos formations en images'; if (diaporama.length > 1) minuteur = setTimeout(() => montrer(i + 1), 4000); }
      document.getElementById('diapo').replaceChildren(m);
    };
    if (diaporama.length) {
      zone.hidden = false; montrer(0);
      document.getElementById('precedent').onclick = () => montrer(i - 1);
      document.getElementById('suivant').onclick = () => montrer(i + 1);
    }
    document.getElementById('images-fixes').append(...imagesFixes.map((c) => Object.assign(new Image(), { src: '/' + c, alt: '', loading: 'lazy' })));
  }).catch(() => {});
})();
