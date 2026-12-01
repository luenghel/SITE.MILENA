// ═══════════════════════════════════════════════════════════════════
// POPUP DE LOS BONOS DE CMM (inicio y cursos)
// Al tocar CMM, Stories que Conectan y Venden o Presets Millonarios,
// en vez de ir directo al curso se abre la arte del bono y, abajo,
// el botón para registrarse gratis en la comunidad.
// Para sumar otro curso: agregá su slug y su imagen en BONOS.
// ═══════════════════════════════════════════════════════════════════
(function(){
  const BONOS = {
    cmm:                { img: '/img/bonos/cmm.webp',                alt: 'Clase en vivo gratuita · Jornada de una profesional con más facturación y crecimiento · 04/01 19:30' },
    stories:            { img: '/img/bonos/stories.webp',            alt: 'Bono de CMM: Stories que Conectan y Venden' },
    presetsmillonarios: { img: '/img/bonos/presetsmillonarios.webp', alt: 'Bono de CMM: Presets Millonarios' },
    mentoriaonline:     { img: '/img/bonos/mentoriaonline.webp',     alt: 'Incluido en CMM: Clases en vivo, 6 clases de acompañamiento' },
    luenyofinanciero:   { img: '/img/bonos/luenyofinanciero.webp',   alt: 'Bono de CMM del 04/01 al 07/01: Ecosistema Financiero' }
  };

  function slugDe(href){
    try{
      const u = new URL(href, location.origin);
      if(u.origin !== location.origin) return '';
      if(/\/curso-detalle(\.html)?$/.test(u.pathname)) return u.searchParams.get('id') || '';
      if(/\/login(\.html)?$/.test(u.pathname)) return u.searchParams.get('curso') || '';
    }catch(e){}
    return '';
  }

  function conSesion(){
    try{ const c = (typeof leerCacheSesion === 'function') ? leerCacheSesion() : null; return !!(c && (c.id || c.email || c.user)); }catch(e){ return false; }
  }

  let caja = null, ultimoFoco = null, timerCierre = 0;
  function armar(){
    const css = document.createElement('style');
    css.textContent =
      '.bono-fondo{position:fixed;inset:0;z-index:9999;background:rgba(10,4,8,.82);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
        'display:flex;align-items:center;justify-content:center;padding:16px;opacity:0;transition:opacity .22s}' +
      '.bono-fondo[hidden]{display:none !important}.bono-fondo{pointer-events:none}.bono-fondo.ver{opacity:1;pointer-events:auto}' +
      '.bono-caja{position:relative;width:100%;max-width:440px;max-height:calc(100vh - 32px);overflow:auto;border-radius:20px;' +
        'background:#1A0A12;border:1px solid rgba(212,163,86,.35);box-shadow:0 30px 90px rgba(0,0,0,.6);transform:translateY(14px);transition:transform .25s}' +
      '.bono-fondo.ver .bono-caja{transform:none}' +
      '.bono-caja img{display:block;width:100%;height:auto;border-radius:20px 20px 0 0}' +
      '.bono-pie{padding:16px 16px 18px}' +
      '.bono-btn{display:flex;align-items:center;justify-content:center;width:100%;padding:17px 20px;border-radius:14px;border:none;cursor:pointer;' +
        'font:700 13.5px/1.2 Inter,system-ui,sans-serif;letter-spacing:.12em;color:#3A1608;text-decoration:none;text-align:center;' +
        'background:linear-gradient(135deg,#F7CD7C,#DDA63F);box-shadow:0 10px 30px rgba(221,166,63,.35),inset 0 1px 0 rgba(255,255,255,.5)}' +
      '.bono-nota{margin-top:10px;font:12.5px/1.4 Inter,system-ui,sans-serif;color:rgba(255,245,240,.6);text-align:center}' +
      '.bono-nota a{color:#FAC775}' +
      '.bono-x{position:absolute;top:10px;right:10px;width:38px;height:38px;border-radius:50%;border:none;cursor:pointer;' +
        'background:rgba(20,9,15,.7);color:#FFF5F0;font-size:22px;line-height:38px;text-align:center}';
    document.head.appendChild(css);
    caja = document.createElement('div');
    caja.className = 'bono-fondo';
    caja.hidden = true;
    caja.setAttribute('role', 'dialog');
    caja.setAttribute('aria-modal', 'true');
    caja.innerHTML = '<div class="bono-caja"><button class="bono-x" type="button" aria-label="Cerrar">×</button>' +
      '<img alt=""><div class="bono-pie"></div></div>';
    caja.addEventListener('click', e => { if(e.target === caja || e.target.closest('.bono-x')) cerrar(); });
    document.addEventListener('keydown', e => { if(e.key === 'Escape' && caja && !caja.hidden) cerrar(); });
    document.body.appendChild(caja);
  }

  function abrir(slug, href){
    if(!caja) armar();
    const b = BONOS[slug];
    const img = caja.querySelector('img');
    img.src = b.img; img.alt = b.alt;
    caja.querySelector('.bono-pie').innerHTML = conSesion()
      ? '<a class="bono-btn" href="' + href + '">VER EL CURSO</a>' +
        '<div class="bono-nota">✓ Ya sos parte de la comunidad</div>'
      : '<a class="bono-btn" href="/login?registro=1" data-metrica="Popup bono: registrarse (' + slug + ')">REGISTRATE GRATIS EN LA COMUNIDAD</a>' +
        '<div class="bono-nota">¿Ya tenés cuenta? <a href="/login">Entrá acá</a></div>';
    ultimoFoco = document.activeElement;
    clearTimeout(timerCierre);
    caja.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => caja.classList.add('ver'));
    setTimeout(() => { const x = caja.querySelector('.bono-x'); if(x) x.focus(); }, 50);
    try{ if(typeof anotarEvento === 'function') anotarEvento('clic', { detalle: 'Abrió el popup del bono: ' + slug }); }catch(e){}
  }

  function cerrar(){
    caja.classList.remove('ver');
    document.body.style.overflow = '';
    clearTimeout(timerCierre);
    timerCierre = setTimeout(() => { caja.hidden = true; }, 220);
    try{ if(ultimoFoco) ultimoFoco.focus(); }catch(e){}
  }

  // Un solo escuchador para todas las tarjetas (también las que se pintan después)
  document.addEventListener('click', e => {
    if(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest && e.target.closest('a[href]');
    if(!a || (caja && caja.contains(a))) return;
    const slug = slugDe(a.getAttribute('href'));
    if(!slug || !BONOS[slug]) return;
    e.preventDefault();
    abrir(slug, a.getAttribute('href').replace(/"/g, '&quot;'));
  });
})();
