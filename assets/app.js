// Fotos oficiais da Expo-Hospital Brasil 2026 (as mesmas do site da Expo-Hospital),
  // cada uma abre a galeria completa no Epics, igual ao site da Hospital.
  const GALERIA = 'https://epics.io/c5szkt';
  const FOTOS = Array.from({length:20}, (_, i) => `https://expohospitalbrasil.com.br/assets/epics-2026/foto-${i + 1}.jpg`);
  const ft = document.getElementById('fotosTrack');
  [...FOTOS, ...FOTOS].forEach((src, i) => {
    const a = document.createElement('a');
    a.href = GALERIA; a.target = '_blank'; a.rel = 'noopener';
    a.title = 'Ver galeria completa da Expo-Hospital Brasil 2026 (Fotos: Fly Uai)';
    a.setAttribute('aria-label', 'Foto oficial do evento ' + (i % FOTOS.length + 1) + ' - abrir a galeria completa em nova aba');
    const img = document.createElement('img');
    img.src = src; img.alt = 'Foto oficial da Expo-Hospital Brasil ' + (i % FOTOS.length + 1); img.loading = 'lazy';
    a.appendChild(img); ft.appendChild(a);
  });

  // Faixa de palavras
  const PAL = ['Conexões','Networking','Posicionamento','Visibilidade','Oportunidades','Congressos'];
  const pt = document.getElementById('palavrasTrack');
  [...PAL, ...PAL, ...PAL, ...PAL].forEach(p => {
    const s = document.createElement('span');
    s.textContent = p; const d = document.createElement('i'); d.textContent = '◆'; s.appendChild(d);
    pt.appendChild(s);
  });

  // Nav + barra de progresso
  const nav = document.getElementById('nav'), bar = document.getElementById('progress');
  function onScroll(){
    nav.classList.toggle('scrolled', scrollY > 30);
    const h = document.documentElement.scrollHeight - innerHeight;
    bar.style.height = (h > 0 ? scrollY / h * 100 : 0) + 'vh';
  }
  addEventListener('scroll', onScroll, {passive:true}); onScroll();
  document.querySelectorAll('#menu a').forEach(a => a.addEventListener('click', () => document.getElementById('menu').classList.remove('open')));

  // Animação ao rolar + contadores
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('on');
    e.target.querySelectorAll('.count').forEach(c => {
      if (c.dataset.done) return; c.dataset.done = 1;
      const to = +c.dataset.to, t0 = performance.now();
      (function step(t){ const k = Math.min((t - t0) / 1600, 1); c.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); })(t0);
    });
    io.unobserve(e.target);
  }), {threshold:.15});
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));

  // Menu mobile
  document.getElementById('burger').addEventListener('click', () => document.getElementById('menu').classList.toggle('open'));

  // Formulário: salva no banco do site (volume da Railway)
  const FORM_ENDPOINT = '/api/contato';
  const form = document.getElementById('formContato');
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    if (!d.nome.trim() || !/^\S+@\S+\.\S+$/.test(d.email) || !d.assunto) { alert('Preencha nome, e-mail válido e assunto.'); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Enviando...';
    try {
      const r = await fetch(FORM_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.erro || 'Falha no envio');
      document.getElementById('msgOk').style.display = 'block';
      form.reset();
    } catch (e) {
      alert((e && e.message && e.message !== 'Failed to fetch' ? e.message : 'Não foi possível enviar agora.') + ' Se preferir, fale conosco pelo WhatsApp (31) 3568-3350.');
    } finally {
      btn.disabled = false; btn.textContent = 'Enviar mensagem →';
    }
  });
