(() => {
  const $ = (id) => document.getElementById(id);
  const el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
  async function api(url, { method = 'GET', body, type } = {}) {
    const r = await fetch(url, { method, body, cache: 'no-store', headers: { 'x-mot-de-passe': motDePasseActuel(), ...(type && { 'Content-Type': type }) } });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erreur);
    return d;
  }
  const json = (url, method, corps) => api(url, { method, body: JSON.stringify(corps), type: 'application/json' });
  const essayer = (statut, f) => async () => {
    $(statut).textContent = 'Patientez…';
    try { await f(); $(statut).textContent = 'Enregistré.'; } catch (e) { $(statut).textContent = e.message; }
  };
  async function televerser(f) {
    if (f.type === 'video/mp4') return (await api('/api/medias', { method: 'POST', body: f, type: f.type })).chemin;
    const corps = new FormData(); corps.append('image', f);
    return (await api('/api/upload', { method: 'POST', body: corps })).chemin;
  }

  $('video-envoyer').onclick = essayer('video-statut', async () => {
    const f = $('video-fichier').files[0];
    if (!f) throw new Error('Choisissez d’abord une vidéo.');
    await api('/api/video', { method: 'POST', body: f, type: 'video/mp4' });
  });
  $('video-retirer').onclick = essayer('video-statut', () => api('/api/video', { method: 'DELETE' }));

  for (const [cle, champ, liste] of [['diaporama', 'diapo-fichiers', 'diapo-liste'], ['imagesFixes', 'fixes-fichiers', 'fixes-liste']]) {
    const lire = async () => (await api('/api/parametres'))[cle] || [];
    const enregistrer = async (v) => { await json('/api/parametres', 'PUT', { [cle]: v }); afficher(v); };
    const afficher = (v) => $(liste).replaceChildren(...v.map((c) => el('div', {},
      el(c.endsWith('.mp4') ? 'video' : 'img', { src: '/' + c, width: 120 }),
      el('button', { type: 'button', textContent: 'Retirer', onclick: essayer('diapo-statut', async () => enregistrer((await lire()).filter((x) => x !== c))) }))));
    $(champ).onchange = essayer('diapo-statut', async () => {
      const v = await lire();
      for (const f of [...$(champ).files].slice(0, 8 - v.length)) v.push(await televerser(f));
      await enregistrer(v); $(champ).value = '';
    });
    fetch('/api/parametres').then((r) => r.json()).then((p) => afficher(p[cle] || []));
  }

  async function chargerAcces() {
    const formations = await api('/api/admin/formations'), comptes = await api('/api/admin/utilisateurs');
    $('acces-liste').replaceChildren(...formations.map((f) => {
      const type = el('select', {}, ...[['gratuit', 'Gratuit'], ['payant', 'Payant (achat unique)'], ['mensuel', 'Abonnement mensuel'], ['annuel', 'Abonnement annuel']].map(([value, textContent]) => el('option', { value, textContent })));
      type.value = f.acces || 'payant';
      const prix = el('input', { type: 'number', min: 0, value: f.prix }), lien = el('input', { type: 'url', value: f.videoDesc || '' }), contenu = el('input', { type: 'url', value: f.contenu || '' }), fichier = el('input', { type: 'file', accept: 'video/mp4' });
      const sauver = el('button', { type: 'button', className: 'bouton bouton-plein', textContent: 'Enregistrer', onclick: essayer('acces-statut', async () => {
        if (fichier.files[0]) lien.value = await televerser(fichier.files[0]);
        await json('/api/formations/' + f.id, 'PUT', { acces: type.value, prix: type.value === 'gratuit' ? 0 : Number(prix.value), videoDesc: lien.value, contenu: contenu.value });
      }) });
      lien.type = 'text';
      return el('div', { className: 'admin-carte' }, el('strong', { textContent: f.titre }), el('label', {}, 'Accès', type), el('label', {}, 'Prix (FCFA)', prix),
        el('label', {}, 'Vidéo de description : lien d’intégration YouTube', lien), el('label', {}, 'ou fichier MP4 (50 Mo max.)', fichier), el('label', {}, 'Lien privé du contenu (https)', contenu), sauver);
    }));
    $('comptes-liste').replaceChildren(...comptes.map((u) => {
      const choix = el('select', {}, ...formations.map((f) => el('option', { value: f.id, textContent: f.titre + (u.acces?.[f.id] ? ' ✔' : '') })));
      const agir = (retirer) => essayer('acces-statut', async () => { await json('/api/admin/acces', 'POST', { email: u._id, formationId: choix.value, retirer }); await chargerAcces(); });
      return el('div', { className: 'admin-carte' }, el('strong', { textContent: u.nom + ' — ' + u._id }), choix,
        el('button', { type: 'button', textContent: 'Activer / renouveler', onclick: agir(false) }), el('button', { type: 'button', textContent: 'Retirer', onclick: agir(true) }));
    }));
  }
  $('acces-actualiser').onclick = essayer('acces-statut', chargerAcces);
})();
