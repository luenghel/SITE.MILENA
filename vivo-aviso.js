// ═══════════════════════════════════════════════════════════════════
// AVISO DE LA CLASE EN VIVO (Movimiento Directo · 04/01 19:30)
//   cmmVivo.cuadrito(contenedor, antesDe)  → cuadrito fijo arriba a la derecha
//   cmmVivo.aviso()                        → tarjetita mientras mira la clase
// Se apaga solo cuando termina el vivo. Para otra fecha, cambiá VIVO y FIN.
// ═══════════════════════════════════════════════════════════════════
(function(){
  const VIVO = new Date('2027-01-04T19:30:00-03:00').getTime();
  const FIN  = new Date('2027-01-04T21:30:00-03:00').getTime();
  const ENLACE = '/md/vivo?origen=AULA';
  const CALENDARIO = 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    '&text=' + encodeURIComponent('Clase en vivo con Milena Machado · Movimiento Directo') +
    '&dates=20270104T223000Z/20270105T003000Z' +
    '&details=' + encodeURIComponent('Entrá por acá: https://www.milenacmm.com/md/vivo');
  const CURSOS = ['abo', 'arqui', 'conta', 'empre', 'este', 'nutri', 'pasi', 'servi'];
  const ESPERA = 45000;   // aparece a los 45 segundos de clase
  let reloj = null;

  const vigente = () => Date.now() < FIN;
  const enVivo = () => Date.now() >= VIVO && vigente();
  const anotar = d => { try{ if(typeof anotarEvento === 'function') anotarEvento('clic', { detalle: d }); }catch(e){} };

  function estilos(){
    if(document.getElementById('cmmVivoCss')) return;
    const s = document.createElement('style');
    s.id = 'cmmVivoCss';
    s.textContent =
      '.cv-cuadro{display:inline-flex;align-items:center;gap:9px;padding:7px 12px;border-radius:11px;flex-shrink:0;text-decoration:none;' +
        'background:rgba(255,95,110,.1);border:1px solid rgba(255,95,110,.5);color:#FFF5F0;font-family:Inter,system-ui,sans-serif;line-height:1.25;text-align:left}' +
      '.cv-cuadro:hover{background:rgba(255,95,110,.18)}' +
      '.cv-cuadro:focus-visible,.cv-aviso a:focus-visible,.cv-aviso button:focus-visible{outline:2px solid #FAC775;outline-offset:2px}' +
      '.cv-cuadro small{display:block;font-size:9.5px;letter-spacing:.1em;font-weight:600;color:rgba(255,245,240,.75)}' +
      '.cv-cuadro b{display:block;font-size:12.5px;font-weight:700;white-space:nowrap}' +
      '.cv-punto{width:8px;height:8px;border-radius:50%;background:#FF5F6E;flex-shrink:0;animation:cvLate 1.8s infinite}' +
      '@keyframes cvLate{0%{box-shadow:0 0 0 0 rgba(255,95,110,.55)}70%{box-shadow:0 0 0 8px rgba(255,95,110,0)}100%{box-shadow:0 0 0 0 rgba(255,95,110,0)}}' +
      '.cv-aviso{position:fixed;right:20px;bottom:20px;z-index:400;width:340px;max-width:calc(100vw - 24px);padding:20px;border-radius:18px;' +
        'background:#24101A;border:1px solid rgba(212,163,86,.55);box-shadow:0 24px 60px rgba(0,0,0,.6);color:#FFF5F0;font-family:Inter,system-ui,sans-serif;' +
        'animation:cvSube .35s ease-out}' +
      '@keyframes cvSube{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}' +
      '.cv-aviso h3{font-family:"Cormorant Garamond",Georgia,serif;font-size:25px;font-weight:600;line-height:1.1;margin:0 34px 8px 0}' +
      '.cv-aviso p{font-size:14px;line-height:1.5;color:rgba(255,245,240,.8);margin:0 0 16px}' +
      '.cv-aviso p b{color:#FAC775}' +
      '.cv-x{position:absolute;top:8px;right:8px;width:40px;height:40px;border:none;background:none;color:rgba(255,245,240,.7);font-size:24px;line-height:1;cursor:pointer}' +
      '.cv-botones{display:flex;gap:8px;flex-wrap:wrap}' +
      '.cv-botones a{flex:1;min-width:130px;padding:13px 12px;border-radius:11px;text-align:center;text-decoration:none;font-size:13px;font-weight:700}' +
      '.cv-si{background:linear-gradient(135deg,#F7CD7C,#DDA63F);color:#3A1608}' +
      '.cv-agenda{border:1px solid rgba(255,245,240,.3);color:#FFF5F0}' +
      '@media (max-width:560px){.cv-aviso{right:12px;left:12px;bottom:12px;width:auto;max-width:none}.cv-cuadro{padding:6px 10px;gap:7px}.cv-cuadro small{font-size:9px;letter-spacing:.06em}.cv-cuadro b{font-size:12px}}' +
      '@media (prefers-reduced-motion:reduce){.cv-punto,.cv-aviso{animation:none}}';
    document.head.appendChild(s);
  }

  function cuadrito(contenedor, antesDe){
    if(!contenedor || !vigente() || contenedor.querySelector('.cv-cuadro')) return;
    estilos();
    const a = document.createElement('a');
    a.className = 'cv-cuadro';
    a.href = ENLACE; a.target = '_blank'; a.rel = 'noopener';
    a.innerHTML = '<span class="cv-punto"></span><span><small>' + (enVivo() ? 'ESTAMOS EN VIVO' : 'CLASE EN VIVO') + '</small><b>' + (enVivo() ? 'Entrá ahora' : '04/01 · 19:30') + '</b></span>';
    a.setAttribute('aria-label', 'Clase en vivo el 4 de enero a las 19:30, hora de Paraguay. Se abre en otra pestaña');
    a.onclick = () => anotar('Tocó el cuadrito del vivo');
    contenedor.insertBefore(a, antesDe || null);
  }

  function cerrar(){ const c = document.querySelector('.cv-aviso'); if(c) c.remove(); }
  function mostrar(){
    if(!vigente() || document.querySelector('.cv-aviso')) return;
    try{ sessionStorage.setItem('cmm_vivo_visto', '1'); }catch(e){}
    estilos();
    const d = document.createElement('div');
    d.className = 'cv-aviso';
    d.setAttribute('role', 'status');
    d.innerHTML =
      '<button type="button" class="cv-x" aria-label="Cerrar">×</button>' +
      (enVivo()
        ? '<h3>¡Estamos en vivo!</h3><p>Milena ya empezó la clase en vivo. Entrá ahora.</p>'
        : '<h3>Esto sigue en vivo</h3><p>El <b>lunes 04/01 a las 19:30</b> Milena te espera en la clase en vivo, donde va más a fondo.</p>') +
      '<div class="cv-botones"><a class="cv-si" href="' + ENLACE + '" target="_blank" rel="noopener">' + (enVivo() ? 'Entrar al vivo' : 'Reservar mi lugar') + '</a>' +
        (enVivo() ? '' : '<a class="cv-agenda" href="' + CALENDARIO + '" target="_blank" rel="noopener">Agendar</a>') + '</div>';
    d.querySelector('.cv-x').onclick = () => { cerrar(); anotar('Cerró el aviso del vivo'); };
    d.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { anotar(a.className === 'cv-si' ? 'Aviso del vivo: reservar' : 'Aviso del vivo: agenda'); setTimeout(cerrar, 300); }));
    document.body.appendChild(d);
    anotar('Vio el aviso del vivo');
  }
  // Una vez por visita, a los 45 segundos de estar en la clase
  function aviso(){
    clearTimeout(reloj);
    let visto = false;
    try{ visto = sessionStorage.getItem('cmm_vivo_visto') === '1'; }catch(e){}
    if(!visto && vigente()) reloj = setTimeout(mostrar, ESPERA);
  }

  window.cmmVivo = { cuadrito, aviso, mostrar, vigente, esCurso: s => CURSOS.includes(String(s || '').toLowerCase()) };
})();
