// ═══════════════════════════════════════════════════════
// CONFIGURACIÓN DE SUPABASE - MILENA MACHADO
// Proyecto: comunidad milena
// ═══════════════════════════════════════════════════════

const SUPABASE_URL = 'https://pdwooahpyustbqlrvlxz.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_3ED52aGMAAPuOTnFGRWM1Q_IHjmgmOp';

// Cliente de Supabase (se inicializa cuando carga la librería)
let sb = null;

// La librería de Supabase vive en nuestro propio sitio (carpeta /vendor),
// en una versión fija. Así no dependemos de un servidor de afuera que,
// si lo atacan, podría meter código en todas las páginas.
const supabaseScript = document.createElement('script');
supabaseScript.src = '/vendor/supabase-2.119.2.js';

function conectarSupabase() {
  if (sb || !window.supabase) return;
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  if (window.onSupabaseReady) window.onSupabaseReady();
}

if (window.supabase && window.supabase.createClient) {
  conectarSupabase();              // la página ya la había cargado
} else {
  supabaseScript.onload = conectarSupabase;
  supabaseScript.onerror = () => {
    console.error('No se pudo cargar Supabase. Revisá tu conexión a internet.');
  };
  document.head.appendChild(supabaseScript);
}


// ═══════════════════════════════════════════════════════
// LECTURAS PROTEGIDAS
// ═══════════════════════════════════════════════════════

// Las clases de un curso. Trae el temario completo; el video y el
// contenido solo vienen si esa persona tiene acceso a la clase.
async function traerClases(cursoId) {
  const r = await sb.rpc('clases_de_curso', { p_curso: cursoId });
  if (!r.error) return r;
  // Por si el SQL de seguridad todavía no se corrió
  return sb.from('clases').select('*').eq('curso_id', cursoId)
    .eq('publicado', true).order('orden', { ascending: true });
}

// Nombre y foto de otras personas (sin email)
async function traerPerfilesPublicos(ids, columnas) {
  const cols = columnas || 'id, nombre, rol, avatar_url, genero, insignia_destacada';
  let r = await sb.from('perfiles_publicos').select(cols).in('id', ids);
  if (r.error) r = await sb.from('perfiles').select(cols).in('id', ids);
  return r;
}

// ═══════════════════════════════════════════════════════
// BONOS POR FECHA
// "Si comprás hasta tal día, te llevás de regalo tal curso."
// Se definen en Admin → Ventas → 🎁 Bonos. Se cierran solos.
// ═══════════════════════════════════════════════════════
async function traerBonosDe(cursoId) {
  try {
    const ahora = new Date().toISOString();
    const { data, error } = await sb.from('bonos')
      .select('id, nombre, texto, hasta, cursos_regalo')
      .eq('curso_id', cursoId).eq('activo', true).eq('mostrar', true)
      .lte('desde', ahora).gte('hasta', ahora)
      .order('hasta', { ascending: true });
    if (error || !data || !data.length) return [];

    const ids = [...new Set(data.flatMap(b => b.cursos_regalo || []))];
    let titulos = {};
    if (ids.length) {
      const { data: cs } = await sb.from('cursos').select('id, titulo').in('id', ids);
      (cs || []).forEach(c => { titulos[c.id] = c.titulo; });
    }
    return data.map(b => Object.assign({}, b, {
      regalos: (b.cursos_regalo || []).map(id => titulos[id]).filter(Boolean)
    })).filter(b => b.regalos.length);
  } catch (e) { return []; }
}

function cuantoFaltaBono(hasta) {
  const ms = new Date(hasta).getTime() - Date.now();
  if (ms <= 0) return '';
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
  if (d >= 2) return 'Quedan ' + d + ' días';
  if (d === 1) return 'Queda 1 día y ' + h + ' h';
  if (h >= 1) return 'Quedan ' + h + ' h ' + m + ' min';
  return 'Quedan ' + Math.max(1, m) + ' min';
}

// Pinta los bonos que están corriendo dentro del elemento con ese id.
// claro = true para fondos claros (el checkout).
async function pintarBonos(cursoId, idElemento, claro) {
  const el = document.getElementById(idElemento);
  if (!el || !cursoId) return;
  const bonos = await traerBonosDe(cursoId);
  if (!bonos.length) { el.style.display = 'none'; el.innerHTML = ''; return; }

  const limpio = t => { const d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; };
  const tinta = claro ? '#4A2B12' : '#FFF5F0';
  const suave = claro ? 'rgba(74,43,18,0.7)' : 'rgba(255,245,240,0.7)';
  const oro = claro ? '#9A6A1C' : '#FAC775';

  el.innerHTML = bonos.map(b => {
    const fin = new Date(b.hasta);
    const hasta = fin.toLocaleDateString('es-PY', { day: 'numeric', month: 'long' }) + ' a las ' +
      fin.toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit', hour12: false });
    return '<div style="margin:14px 0;padding:14px 16px;border-radius:14px;text-align:left;' +
        'background:linear-gradient(135deg,rgba(212,163,86,0.2),rgba(212,163,86,0.07));' +
        'border:1px solid rgba(212,163,86,0.55);color:' + tinta + '">' +
      '<div style="font-size:10px;letter-spacing:.18em;font-weight:700;color:' + oro + '">🎁 BONO POR TIEMPO LIMITADO</div>' +
      '<div style="font-size:14.5px;line-height:1.5;margin-top:6px">' +
        (b.texto ? limpio(b.texto) : 'Comprando ahora te llevás de regalo:') + '</div>' +
      '<ul style="margin:8px 0 0;padding-left:18px;font-size:14px;line-height:1.6">' +
        b.regalos.map(r => '<li><b>' + limpio(r) + '</b></li>').join('') + '</ul>' +
      '<div style="font-size:12px;margin-top:9px;color:' + suave + '">Hasta el ' + limpio(hasta) +
        ' · <b style="color:' + oro + '">' + cuantoFaltaBono(b.hasta) + '</b></div>' +
    '</div>';
  }).join('');
  el.style.display = '';
}

// El canal de YouTube de Milena. Si la tarjeta del canal no tiene enlace
// cargado en el panel, igual lleva ahí (antes no llevaba a ningún lado).
const CANAL_YOUTUBE = 'https://www.youtube.com/@milenamachadocmm';
function completarEnlaceCanal(curso) {
  if (!curso || curso.enlace_externo) return curso;
  const t = String(curso.titulo || '');
  if ((curso.tipo === 'canal' && /youtube/i.test(t)) || /^\s*(canal\s+(de\s+)?)?youtube\s*$/i.test(t)) {
    curso.enlace_externo = CANAL_YOUTUBE;
  }
  return curso;
}

// Solo deja pasar direcciones http(s): nada de javascript: ni comillas
function urlSegura(u) {
  const t = String(u || '').trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(t) ? t : '';
}


// ═══════════════════════════════════════════════════════
// CACHÉ DE SESIÓN  (elimina el parpadeo "ENTRAR → avatar")
// Guarda nombre/rol/avatar para pintar el header al instante,
// sin esperar a que cargue Supabase desde el CDN.
// ═══════════════════════════════════════════════════════

const CACHE_SESION = 'cmm_sesion';

function guardarCacheSesion(datos) {
  try { localStorage.setItem(CACHE_SESION, JSON.stringify(datos)); } catch(e){}
}

function leerCacheSesion() {
  try {
    const raw = localStorage.getItem(CACHE_SESION);
    return raw ? JSON.parse(raw) : null;
  } catch(e){ return null; }
}

function limpiarCacheSesion() {
  try { localStorage.removeItem(CACHE_SESION); } catch(e){}
}

// Refresca el caché con los datos reales del perfil
async function refrescarCacheSesion() {
  if (!sb) return null;
  const { data: { user } } = await sb.auth.getUser();
  if (!user) { limpiarCacheSesion(); return null; }

  const { data: perfil } = await sb
    .from('perfiles')
    .select('nombre, email, rol, avatar_url')
    .eq('id', user.id)
    .maybeSingle();

  const datos = {
    id: user.id,
    email: perfil?.email || user.email,
    nombre: perfil?.nombre || user.email.split('@')[0],
    rol: perfil?.rol || 'alumna',
    avatar_url: perfil?.avatar_url || null
  };
  guardarCacheSesion(datos);
  return datos;
}

// ═══════════════════════════════════════════════════════
// FUNCIONES DE AUTENTICACIÓN
// ═══════════════════════════════════════════════════════

// REGISTRO de nueva alumna
async function registrarse(email, password, nombre) {
  if (!sb) return { exito: false, error: 'Supabase no está conectado todavía' };
  const { data, error } = await sb.auth.signUp({
    email: email,
    password: password,
    options: {
      data: { nombre: nombre }
    }
  });
  if (error) return { exito: false, error: error.message };
  return { exito: true, data: data };
}

// LOGIN con email y contraseña
async function iniciarSesion(email, password) {
  if (!sb) return { exito: false, error: 'Supabase no está conectado todavía' };
  const { data, error } = await sb.auth.signInWithPassword({
    email: email,
    password: password
  });
  if (error) return { exito: false, error: error.message };
  return { exito: true, data: data };
}

// LOGOUT
async function cerrarSesion() {
  limpiarCacheSesion();
  if (!sb) return { exito: false, error: 'Supabase no está conectado' };
  const { error } = await sb.auth.signOut();
  if (error) return { exito: false, error: error.message };
  window.location.href = '/';
  return { exito: true };
}

// VERIFICAR si hay sesión activa
async function obtenerUsuario() {
  if (!sb) return null;
  const { data: { user } } = await sb.auth.getUser();
  return user;
}

// OBTENER perfil completo desde la tabla perfiles
async function obtenerPerfil() {
  if (!sb) return null;
  const user = await obtenerUsuario();
  if (!user) return null;
  const { data, error } = await sb
    .from('perfiles')
    .select('*')
    .eq('id', user.id)
    .single();
  if (error) return null;
  return data;
}

// RECUPERAR contraseña por email
async function recuperarPassword(email) {
  if (!sb) return { exito: false, error: 'Supabase no está conectado' };
  const { data, error } = await sb.auth.resetPasswordForEmail(email);
  if (error) return { exito: false, error: error.message };
  return { exito: true };
}

// REDIRIGIR si NO está logueado (usar en páginas privadas)
async function requerirLogin() {
  const user = await obtenerUsuario();
  if (!user) {
    window.location.href = '/login';
    return null;
  }
  return user;
}

// REDIRIGIR si YA está logueado (usar en login/registro)
async function redirigirSiLogueado() {
  const user = await obtenerUsuario();
  if (user) {
    window.location.href = '/';
  }
}


// ═══════════════════════════════════════════════════════
// SUBIR IMÁGENES AL STORAGE
// ═══════════════════════════════════════════════════════

// Achica una imagen en el navegador antes de subirla: máximo 1920 px y WebP.
// Una foto de 5 MB queda en ~200-400 KB y se ve igual. Si no conviene, devuelve la original.
async function comprimirImagen(archivo, maxLado, calidad) {
  maxLado = maxLado || 1920; calidad = calidad || 0.82;
  try {
    if (!archivo || !/^image\/(jpeg|png|webp)$/i.test(archivo.type || '')) return archivo;
    const bmp = await createImageBitmap(archivo);
    const esc = Math.min(1, maxLado / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * esc), h = Math.round(bmp.height * esc);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    try { bmp.close(); } catch (e) {}
    const blob = await new Promise(r => cv.toBlob(r, 'image/webp', calidad));
    if (!blob || blob.type !== 'image/webp' || blob.size >= archivo.size) return archivo;
    const nombre = (archivo.name || 'imagen').replace(/\.[a-z0-9]+$/i, '') + '.webp';
    return new File([blob], nombre, { type: 'image/webp' });
  } catch (e) { return archivo; }
}

// Subir una imagen al bucket "imagenes"
async function subirImagen(archivo, carpeta) {
  if (!sb) return { exito: false, error: 'Supabase no conectado' };
  if (!archivo) return { exito: false, error: 'No hay archivo' };

  // Las fotos grandes se achican antes de subir (el sitio carga mucho más rápido)
  if (carpeta !== 'documentos' && carpeta !== 'materiales') archivo = await comprimirImagen(archivo);

  // Generar nombre único
  const ext = archivo.name.split('.').pop().toLowerCase();
  const nombreUnico = `${carpeta || 'general'}/${Date.now()}-${Math.random().toString(36).substr(2, 9)}.${ext}`;

  const { data, error } = await sb.storage
    .from('imagenes')
    .upload(nombreUnico, archivo, {
      cacheControl: '31536000',   // el nombre es único: se puede guardar en el celular por un año
      upsert: false
    });

  if (error) return { exito: false, error: error.message };

  // Obtener URL pública
  const { data: urlData } = sb.storage
    .from('imagenes')
    .getPublicUrl(nombreUnico);

  return { exito: true, url: urlData.publicUrl, path: nombreUnico };
}

// Borrar una imagen del storage
async function borrarImagen(path) {
  if (!sb || !path) return { exito: false };
  const { error } = await sb.storage.from('imagenes').remove([path]);
  return { exito: !error, error: error?.message };
}


// ═══════════════════════════════════════════════════════
// LLAMAR A LA FUNCIÓN DE ADMINISTRACIÓN
// Supabase asigna nombres al azar, así que la buscamos
// y recordamos la que responde.
// ═══════════════════════════════════════════════════════

const CANDIDATAS_FUNC_ADM = [
  'clever-processor',                 // FUNCION-ADM en este proyecto
  'Edge-function-admin-miembros',
  'admin-miembros', 'clever-process', 'clever-proc',
  'clever-service', 'clever-worker', 'clever-endpoint', 'clever-api',
  'clever-responder', 'clever-function', 'clever-handler'
];

function urlFuncionGuardada() {
  try { return localStorage.getItem('cmm_func_admin'); } catch(e) { return null; }
}

function guardarUrlFuncion(nombre) {
  try { localStorage.setItem('cmm_func_admin', nombre); } catch(e) {}
}

let _nombreFuncAdmin = null;

async function nombreFuncionAdmin() {
  if (_nombreFuncAdmin) return _nombreFuncAdmin;
  try {
    const { data } = await sb.from('ajustes').select('valor').eq('clave', 'func_admin').maybeSingle();
    if (data && data.valor) { _nombreFuncAdmin = data.valor.trim(); return _nombreFuncAdmin; }
  } catch(e) {}
  return urlFuncionGuardada();
}

async function llamarFuncionAdmin(cuerpo) {
  if (!sb) return { ok: false, status: 0, datos: {}, noEncontrada: true };

  const { data: { session } } = await sb.auth.getSession();
  const cabeceras = {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + (session?.access_token || SUPABASE_ANON_KEY),
    'apikey': SUPABASE_ANON_KEY
  };

  const guardada = await nombreFuncionAdmin();
  const lista = guardada
    ? [guardada, ...CANDIDATAS_FUNC_ADM.filter(x => x !== guardada)]
    : CANDIDATAS_FUNC_ADM;

  for (const nombre of lista) {
    try {
      const r = await fetch(SUPABASE_URL + '/functions/v1/' + nombre, {
        method: 'POST', headers: cabeceras, body: JSON.stringify(cuerpo)
      });

      if (r.status === 404) continue;

      let d = {};
      try { d = await r.json(); } catch(e) {}

      guardarUrlFuncion(nombre);
      return { ok: r.ok, status: r.status, datos: d };
    } catch(e) {}
  }

  return { ok: false, status: 404, datos: {}, noEncontrada: true };
}

// Aviso de seguridad al cambiar la contraseña.
// Supabase ya lo manda solo con su plantilla "Password Changed",
// así que acá no hacemos nada (si no, llegarían dos emails).
// Si algún día se apaga esa opción, cambiar false por true.
const AVISO_PASSWORD_PROPIO = false;

async function avisarCambioPassword(detalle) {
  if (!AVISO_PASSWORD_PROPIO) return;
  try {
    await llamarFuncionAdmin({ accion: 'aviso-seguridad', detalle: detalle || null });
  } catch(e) {}
}


// ═══════════════════════════════════════════════════════════
// LIBERACIÓN DE CLASES
//
// Cada módulo decide UNA de dos cosas:
//   'modulo' → se libera entero, cuando diga el módulo
//   'clase'  → cada clase tiene su propia fecha
//
// Nunca se suman. Lo que diga el módulo manda.
// ═══════════════════════════════════════════════════════════

// Cuándo se libera esta clase. null = todavía no se inscribió
function fechaLiberacion(clase, modulo, curso, compra) {
  // De regalo: siempre disponible
  if ((modulo && modulo.gratis) || (clase && clase.gratis)) return 0;

  const tipo = (modulo && modulo.tipo_liberacion) || 'modulo';

  // Si el módulo se libera entero, manda el módulo. Si no, la clase.
  const cuando = (tipo === 'modulo')
    ? ((modulo && modulo.cuando_libera) || 'inmediata')
    : ((clase && clase.cuando_libera) || 'inmediata');

  const dias = (tipo === 'modulo')
    ? ((modulo && modulo.dias_liberacion) || 0)
    : ((clase && clase.dias_liberacion) || 0);

  const fechaFija = (tipo === 'modulo')
    ? (modulo && modulo.fecha_apertura)
    : (clase && clase.fecha_apertura);

  const inscripcion = compra && compra.pagado_en ? new Date(compra.pagado_en).getTime() : null;
  const lanzamiento = curso && curso.fecha_lanzamiento
    ? new Date(curso.fecha_lanzamiento).getTime()
    : (curso && curso.creado_en ? new Date(curso.creado_en).getTime() : Date.now());

  // Fecha exacta: la misma para todas
  if (cuando === 'fecha') {
    return fechaFija ? new Date(fechaFija).getTime() : Date.now();
  }

  if (cuando === 'inmediata') return inscripcion || Date.now();

  if (cuando === 'inscripcion') {
    if (!inscripcion) return null;
    return inscripcion + dias * 86400000;
  }

  if (cuando === 'lanzamiento') {
    return lanzamiento + dias * 86400000;
  }

  return inscripcion || Date.now();
}

// ¿Ya está disponible?
function claseDisponible(clase, curso, compra, todasLasClases, modulos) {
  const modulo = (modulos || []).find(m => m.id === clase.modulo_id) || null;
  const cuando = fechaLiberacion(clase, modulo, curso, compra);

  if (cuando === null) {
    return { libre: false, dias: 0, fecha: null, sinInscripcion: true };
  }

  // Contamos días de calendario, no bloques de 24 horas.
  // Si no, "en 3 horas" podía decir "mañana".
  const hoy = new Date(); hoy.setHours(0,0,0,0);
  const dia = new Date(cuando); dia.setHours(0,0,0,0);
  const faltan = Math.round((dia.getTime() - hoy.getTime()) / 86400000);

  return {
    libre: Date.now() >= cuando,
    dias: Math.max(0, faltan),
    horas: Math.max(0, Math.ceil((cuando - Date.now()) / 3600000)),
    fecha: new Date(cuando)
  };
}

// ¿Esta clase se puede ver sin comprar el curso?
function esDeRegalo(clase, modulos) {
  if (clase && clase.gratis) return true;
  const m = (modulos || []).find(x => x.id === clase.modulo_id);
  return !!(m && m.gratis);
}

function textoEspera(info) {
  if (info.libre) return '';
  if (info.sinInscripcion) return 'Anotate para desbloquearla';

  if (info.fecha) {
    const f = info.fecha;
    const hora = f.toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit' });
    const tieneHora = (f.getHours() !== 0 || f.getMinutes() !== 0);

    if (info.dias <= 0) {
      if (info.horas && info.horas <= 6) {
        return info.horas === 1 ? 'Se abre en 1 hora' : 'Se abre en ' + info.horas + ' horas';
      }
      return tieneHora ? 'Se abre hoy a las ' + hora : 'Se abre hoy';
    }
    if (info.dias === 1) return tieneHora ? 'Se abre mañana a las ' + hora : 'Se abre mañana';

    return 'Se abre el ' + f.toLocaleDateString('es-PY', { day: 'numeric', month: 'long' }) +
           (tieneHora ? ' a las ' + hora : '');
  }

  if (info.dias <= 0) return 'Se abre hoy';
  if (info.dias === 1) return 'Se abre mañana';
  return 'Se abre en ' + info.dias + ' días';
}

// El precio que le corresponde a esta persona
function precioParaVos(curso, esPremium) {
  if (esPremium && curso.precio_premium_gs) {
    return {
      precio: curso.precio_premium_gs,
      normal: curso.precio_gs,
      conDescuento: true
    };
  }
  return { precio: curso.precio_gs, normal: null, conDescuento: false };
}

// ═══════════════════════════════════════════════════════════
// EL CAMINO DE CADA PERSONA
// Anota los pasos para saber quién se interesó y no compró
// ═══════════════════════════════════════════════════════════


// ═══════════════════════════════════════════════════════════
// DATOS A MEDIAS: lo que la persona va escribiendo, aunque no
// termine. Se guarda en el servidor (registros_borrador) para
// el panel "Sin terminar". Espera un poco antes de mandar.
// ═══════════════════════════════════════════════════════════
const __borradorEspera = {};
function enviarBorrador(origen, d, inmediato) {
  try {
    if (!origen || !d) return;
    const tieneAlgo = (d.nombre && String(d.nombre).trim().length > 1) || /@.+\./.test(d.email || '') || String(d.whatsapp || '').replace(/\D/g, '').length >= 6;
    if (!tieneAlgo) return;
    const mandar = () => {
      if (typeof sb === 'undefined' || !sb) return;
      const datos = Object.assign({}, d.datos || {});
      sb.rpc('guardar_borrador', { p_datos: {
        visitante: codigoVisitante(), origen: origen,
        nombre: d.nombre || '', email: d.email || '', whatsapp: d.whatsapp || '', rubro: d.rubro || '',
        paso: d.paso != null ? d.paso : null, total: d.total != null ? d.total : null, datos: datos
      } }).then(() => {}, () => {});
    };
    clearTimeout(__borradorEspera[origen]);
    if (inmediato) mandar(); else __borradorEspera[origen] = setTimeout(mandar, 1200);
  } catch (e) {}
}
// Páginas de captura, /aula y /md: cualquier formulario de registro con email
(function vigilarFormulariosRegistro() {
  if (typeof document === 'undefined') return;
  const origenDePagina = () => {
    const p = location.pathname.replace(/\/+$/, '');
    let m;
    if ((m = p.match(/^\/c\/([^/]+)/))) return 'captura:' + m[1];
    if ((m = p.match(/^\/aula(?:\/([^/]+))?/))) return 'aula:' + (m[1] || new URLSearchParams(location.search).get('rubro') || 'general');
    if ((m = p.match(/^\/md(?:\/([^/]+))?/))) return 'md:' + (m[1] || 'general');
    if (/^\/captura/.test(p)) return 'captura:' + (new URLSearchParams(location.search).get('p') || 'general');
    return '';
  };
  const alCambiar = (ev, inmediato) => {
    const f = ev.target && ev.target.form;
    if (!f || !f.querySelector('input[name="email"]')) return;
    if (!/registrar/.test(f.getAttribute('onsubmit') || '')) return;
    const origen = origenDePagina();
    if (!origen) return;
    const v = n => { const c = f.querySelector('[name="' + n + '"]'); return c ? String(c.value || '').trim() : ''; };
    const rubroSel = f.querySelector('[name="rubro"]:checked');
    enviarBorrador(origen, { nombre: v('nombre'), email: v('email'), whatsapp: v('whatsapp'),
      rubro: rubroSel ? rubroSel.value : v('rubro') }, inmediato);
  };
  document.addEventListener('change', e => alCambiar(e, true), true);
  document.addEventListener('input', e => alCambiar(e, false), true);
})();

// ─── Quién es, cuando todavía no tiene cuenta ───
// Un código al azar guardado en su navegador. No dice quién es
// ni de dónde es: solo sirve para no contar diez veces a la misma.
function codigoVisitante() {
  try {
    let v = localStorage.getItem('cmm_visitante');
    if (!v) {
      v = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('cmm_visitante', v);
    }
    return v;
  } catch (e) {
    // Navegador en privado: usamos uno que dura lo que dura la pestaña
    if (!window.__visitanteTemp) {
      window.__visitanteTemp = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
    return window.__visitanteTemp;
  }
}

function queDispositivo() {
  const a = navigator.userAgent || '';
  if (navigator.webdriver || /bot|crawl|spider|slurp|preview|lighthouse|headless|facebookexternalhit|whatsapp\/|telegrambot/i.test(a)) return 'bot';
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(a)) return 'tablet';
  if (/Mobi|Android|iPhone|iPod|Windows Phone/i.test(a)) return 'celular';
  return 'computadora';
}

// ─── De qué anuncio vino (utm_source, fbclid...) ───
// Se guarda para toda la visita, aunque después cambie de página.
function queCampana() {
  try {
    const p = new URLSearchParams(location.search);
    let c = '';
    if (p.get('utm_source') || p.get('utm_campaign')) {
      c = [p.get('utm_source'), p.get('utm_medium'), p.get('utm_campaign')]
        .filter(Boolean).join(' · ');
    } else if (p.get('fbclid')) c = 'facebook · anuncio';
    else if (p.get('gclid')) c = 'google · anuncio';
    else if (p.get('ttclid')) c = 'tiktok · anuncio';
    if (c) sessionStorage.setItem('cmm_campana', c.slice(0, 120));
    return sessionStorage.getItem('cmm_campana') || '';
  } catch (e) { return ''; }
}

// ─── De dónde vino ───
// Instagram y Facebook abren el sitio en su propio navegador y casi
// nunca dicen de dónde venís: lo sacamos del navegador mismo.
function queReferencia() {
  const r = document.referrer || '';
  if (r && !/milenacmm\.com|vercel\.app|localhost/i.test(r)) return r;
  const a = navigator.userAgent || '';
  if (/Instagram/i.test(a)) return 'instagram-app';
  if (/FBAN|FBAV|FB_IAB/i.test(a)) return 'facebook-app';
  if (/musical_ly|TikTok|BytedanceWebview/i.test(a)) return 'tiktok-app';
  return r;
}

// La página, sin los códigos de los anuncios
function rutaLimpia() {
  try {
    const p = new URLSearchParams(location.search);
    ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid','gclid','ttclid','igshid','mibextid']
      .forEach(k => p.delete(k));
    const q = p.toString();
    return (location.pathname + (q ? '?' + q : '')).slice(0, 180);
  } catch (e) { return location.pathname; }
}

function esPanel() { return /^\/admin/.test(location.pathname); }

// ═══════════════════════════════════════════════════════════
// ANOTAR CUALQUIER COSA
// Funciona con cuenta y sin cuenta. Nunca frena nada:
// no esperamos la respuesta y si falla, seguimos igual.
// El panel de admin no se cuenta.
// ═══════════════════════════════════════════════════════════
function anotarEvento(tipo, opciones) {
  const o = opciones || {};
  if (esPanel()) return;
  const disp = queDispositivo();
  if (disp === 'bot') return;
  (async function () {
    try {
      if (typeof sb === 'undefined' || !sb) return;
      await sb.rpc('anotar_evento', {
        p_tipo: tipo,
        p_visitante: codigoVisitante(),
        p_curso: o.curso || null,
        p_detalle: o.detalle || null,
        p_ruta: o.ruta || rutaLimpia(),
        p_referencia: o.referencia !== undefined ? o.referencia : queReferencia(),
        p_dispositivo: disp,
        p_campana: queCampana()
      });
    } catch (e) { /* seguimos igual */ }
  })();
  try { pixelDeEvento(tipo, o); } catch (e) {}
}


// ═══════════════════════════════════════════════════════════
// EMAIL CON ERROR DE TIPEO (gmail.coml, gmial.com, hotmail.con…)
// Devuelve el email corregido, o '' si parece estar bien.
// ═══════════════════════════════════════════════════════════
function sugerirEmail(email) {
  const v = String(email || '').trim().toLowerCase();
  const at = v.lastIndexOf('@');
  if (at < 1) return '';
  const usuario = v.slice(0, at), dominio = v.slice(at + 1);
  const BIEN = ['gmail.com','hotmail.com','outlook.com','yahoo.com','icloud.com','live.com','hotmail.es','outlook.es',
    'yahoo.es','yahoo.com.ar','hotmail.com.ar','live.com.ar','yahoo.com.br','hotmail.com.br','outlook.com.br','live.com.br',
    'yahoo.com.py','me.com','msn.com','protonmail.com','proton.me'];
  if (BIEN.includes(dominio)) return '';
  const partes = dominio.split('.');
  const nombre = partes[0], resto = partes.slice(1).join('.');
  const TLD_OK = ['com','es','com.ar','com.br','com.py'];
  function dist(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1),
        (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) ? d[i-2][j-2] + 1 : 99);
    return d[a.length][b.length];
  }
  const PROV = { gmail: 2, hotmail: 2, outlook: 2, yahoo: 1, icloud: 2, live: 0 };
  for (const p in PROV) {
    if (dist(nombre, p) <= PROV[p]) {
      const tld = (p === 'gmail' || p === 'icloud') ? 'com' : (TLD_OK.includes(resto) ? resto : 'com');
      const nuevo = usuario + '@' + p + '.' + tld;
      return nuevo !== v ? nuevo : '';
    }
  }
  // Cualquier otro dominio: .con, .coml, .comm, .cmo… → .com
  const ult = partes[partes.length - 1];
  if (['con','cmo','comm','coml','comn','vom','xom','cim','ocm','cpm','clm','coom','cpom','comk'].includes(ult)) {
    partes[partes.length - 1] = 'com';
    return usuario + '@' + partes.join('.');
  }
  return '';
}
// Si el email del campo tiene un tipeo, lo corrige y devuelve el aviso para mostrar
function corregirEmailCampo(input) {
  if (!input) return '';
  const s = sugerirEmail(input.value);
  if (!s) return '';
  const antes = input.value.trim();
  input.value = s;
  try { anotarError('email-corregido', antes + ' → ' + s); } catch (e) {}
  return 'Corregimos tu email a ' + s + '. Si está bien, tocá de nuevo para seguir.';
}

// Un error que vio la persona (para saber dónde se traban)
function anotarError(donde, mensaje) {
  try { anotarEvento('error', { detalle: String((donde ? donde + ': ' : '') + (mensaje || '')).slice(0, 200), referencia: '' }); } catch (e) {}
}
// Que el error se vea aunque el teclado tape la pantalla
function mostrarErrorVisible(el) {
  if (!el) return;
  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260 });
    if (navigator.vibrate) navigator.vibrate(60);
  } catch (e) {}
}

// ═══════════════════════════════════════════════════════════
// CADA CLIC: qué tocó y en qué página
// Botones, enlaces y tarjetas. No guarda lo que escribe.
// Para ponerle un nombre fijo a algo: data-metrica="Comprar CMM"
// ═══════════════════════════════════════════════════════════
(function () {
  if (esPanel()) return;
  document.addEventListener('click', function (ev) {
    try {
      const el = ev.target.closest('[data-metrica],a,button,[onclick],[role="button"],summary');
      if (!el) return;
      if (el.matches('input,textarea,select')) return;

      let que = el.getAttribute('data-metrica') || el.getAttribute('aria-label') || '';
      if (!que) que = (el.innerText || '').replace(/\s+/g, ' ').trim();
      if (!que) { const img = el.querySelector('img[alt]'); if (img) que = img.alt; }
      if (!que) que = el.getAttribute('title') || '';
      if (!que && el.tagName === 'A') que = (el.getAttribute('href') || '').slice(0, 60);
      if (!que) que = '(' + el.tagName.toLowerCase() + ')';
      que = que.slice(0, 70);

      let destino = '';
      const a = el.tagName === 'A' ? el : el.closest('a');
      if (a && a.getAttribute('href')) {
        try {
          const u = new URL(a.getAttribute('href'), location.href);
          destino = u.host === location.host ? u.pathname + u.search : u.host + u.pathname;
        } catch (e) { destino = a.getAttribute('href'); }
      }

      anotarEvento('clic', { detalle: que, referencia: destino.slice(0, 180) });
    } catch (e) {}
  }, true);
})();

// Lo de antes, para no romper lo que ya estaba escrito

// ═══════════════════════════════════════════════════════════
// META PIXEL (Facebook / Instagram)
//
// El número del pixel se pone en Admin → Métricas → 🎯 Meta Pixel.
// Sin número, no carga nada. El panel de admin nunca lo carga.
//
// Eventos que mandamos solos:
//   PageView              cada página
//   Lead                  al enviar un formulario  (content_name = nicho)
//   CompleteRegistration  al crear la cuenta
//   ViewContent           al ver un curso o la Premium
//   AddToCart             al tocar "comprar"
//   InitiateCheckout      al llegar al checkout
//   AddPaymentInfo        al generar el pedido
//   Contact               al tocar WhatsApp
//   Purchase              la primera vez que entra a un curso que compró
//
// Desde cualquier página: pixel('Lead', { content_name: 'nicho-x' })
// ═══════════════════════════════════════════════════════════
const CMM_PX = { id: null, listo: false, cola: [] };
const PX_ESTANDAR = ['PageView','Lead','CompleteRegistration','ViewContent','AddToCart','InitiateCheckout',
  'AddPaymentInfo','Purchase','Contact','Subscribe','Search','Schedule','StartTrial','SubmitApplication'];

function pixel(evento, datos, opciones) {
  if (esPanel()) return;
  if (!CMM_PX.listo) { CMM_PX.cola.push([evento, datos, opciones]); return; }
  try {
    const params = Object.assign({}, datos || {});
    Object.keys(params).forEach(k => { if (params[k] === null || params[k] === undefined || params[k] === '') delete params[k]; });
    window.fbq(PX_ESTANDAR.includes(evento) ? 'track' : 'trackCustom', evento, params, opciones || {});
  } catch (e) {}
}

// Para Lead y registro: Meta usa el email (cifrado) para encontrar a la persona
function pixelPersona(email, nombre) {
  if (!CMM_PX.listo || !email) return;
  try {
    const d = { em: String(email).trim().toLowerCase() };
    if (nombre) d.fn = String(nombre).trim().split(' ')[0].toLowerCase();
    window.fbq('init', CMM_PX.id, d);
  } catch (e) {}
}

// El código base ya está en el <head> de cada página (window.__cmmPx):
// solo lo usamos, sin volver a iniciarlo ni repetir el PageView.
function pxDelHead() {
  if (!window.__cmmPx || typeof window.fbq !== 'function' || CMM_PX.listo) return false;
  CMM_PX.id = window.__cmmPx;
  CMM_PX.listo = true;
  const cola = CMM_PX.cola.splice(0);
  cola.forEach(c => pixel(c[0], c[1], c[2]));
  return true;
}

function pxCargar(id) {
  if (pxDelHead()) return;
  if (CMM_PX.id || !id) return;
  CMM_PX.id = id;
  /* eslint-disable */
  !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
  n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
  document,'script','https://connect.facebook.net/en_US/fbevents.js');
  /* eslint-enable */
  window.fbq('init', id);
  window.fbq('track', 'PageView');
  CMM_PX.listo = true;
  const cola = CMM_PX.cola.splice(0);
  cola.forEach(c => pixel(c[0], c[1], c[2]));
}

(function arrancarPixel() {
  if (esPanel()) return;
  if (pxDelHead()) return;
  if (queDispositivo() === 'bot') return;
  let guardado = '';
  try { guardado = localStorage.getItem('cmm_px_id') || ''; } catch (e) {}
  if (guardado) pxCargar(guardado);

  // Leemos el número sin esperar a que cargue Supabase
  fetch(SUPABASE_URL + '/rest/v1/ajustes?clave=eq.meta_pixel_id&select=valor', {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY }
  }).then(r => r.ok ? r.json() : []).then(filas => {
    const id = String((filas && filas[0] && filas[0].valor) || '').replace(/\D/g, '');
    try { id ? localStorage.setItem('cmm_px_id', id) : localStorage.removeItem('cmm_px_id'); } catch (e) {}
    if (id) pxCargar(id);
  }).catch(() => {});
})();

// Lo que ya anotamos para las métricas, también va al pixel
const PX_DE_EVENTO = {
  vio_curso: 'ViewContent', vio_premium: 'ViewContent', clic_comprar: 'AddToCart',
  vio_checkout: 'InitiateCheckout', pedido: 'AddPaymentInfo', clic_whatsapp: 'Contact'
};
function pixelDeEvento(tipo, o) {
  const ev = PX_DE_EVENTO[tipo];
  if (!ev) return;
  const d = { content_name: o.detalle || '', content_category: tipo === 'vio_premium' ? 'premium' : 'curso' };
  if (o.curso) { d.content_ids = [o.curso]; d.content_type = 'product'; }
  if (tipo === 'pedido') d.content_name = '';       // ahí detalle es el código
  if (tipo === 'clic_comprar') d.content_name = ''; // ahí detalle es el precio
  if (o.valor) { d.value = Number(o.valor); d.currency = 'PYG'; }
  pixel(ev, d);
}

function anotarPaso(tipo, cursoId, detalle) {
  anotarEvento(tipo, { curso: cursoId, detalle: detalle });
}

// ─── La visita a esta página, apenas carga ───
function anotarVisita(detalle) {
  anotarEvento('visita', { detalle: detalle || document.title || '' });
}

// Lo llamamos solo en cuanto la página está lista
(function () {
  function arrancar() { setTimeout(anotarVisita, 800); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', arrancar);
  } else {
    arrancar();
  }
})();


// ═══════════════════════════════════════════════════════════
// CUÁNTO TIEMPO PASÓ MIRANDO
//
// Cuenta mientras la pestaña está a la vista. Si se va a otra
// pestaña o bloquea el celular, el reloj para. Manda lo juntado
// cada 30 segundos y cuando se va de la página.
// ═══════════════════════════════════════════════════════════
function medirTiempo(claseId, cursoId) {
  if (!claseId) return;

  let desde = Date.now();
  let acumulado = 0;
  let mandando = false;

  function juntar() {
    if (desde) {
      acumulado += Math.round((Date.now() - desde) / 1000);
      desde = Date.now();
    }
  }

  async function mandar(final) {
    juntar();
    if (acumulado < 5 || mandando) return;

    const segundos = Math.min(acumulado, 1200);
    acumulado = 0;
    mandando = true;

    try {
      if (typeof sb !== 'undefined' && sb) {
        await sb.rpc('sumar_tiempo', {
          p_clase: claseId,
          p_curso: cursoId || null,
          p_segundos: segundos
        });
      }
    } catch (e) { /* si falla, se pierde ese tramo y ya */ }

    mandando = false;
  }

  // Cada 30 segundos
  const reloj = setInterval(() => { if (!document.hidden) mandar(false); }, 30000);

  // Cuando cambia de pestaña, paramos el reloj
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { juntar(); desde = 0; mandar(false); }
    else { desde = Date.now(); }
  });

  // Cuando se va
  window.addEventListener('pagehide', () => { clearInterval(reloj); mandar(true); });
  window.addEventListener('beforeunload', () => { mandar(true); });

  return { mandar: () => mandar(true), parar: () => clearInterval(reloj) };
}

// Al tocar «¿Olvidaste tu contraseña?» llevamos el email ya escrito y recordamos la clase
document.addEventListener('click', function(ev){
  var a = ev.target && ev.target.closest && ev.target.closest('a[href="/recuperar"]');
  if(!a) return;
  try{
    var i = Array.prototype.find.call(document.querySelectorAll('input[type=email]'), function(x){ return x.value.trim(); });
    if(i) sessionStorage.setItem('cmm_rec_email', i.value.trim().toLowerCase());
    if(/^\/aula\/[a-z]+$/.test(location.pathname)) localStorage.setItem('cmm_rec_volver', location.pathname);
  }catch(e){}
}, true);

// ═══ CUENTA SIN CONTRASEÑA (solo para emails nuevos) ═══
// Devuelve 'lista' (cuenta creada y sesión abierta) · 'existe' (ese email ya tenía cuenta) · '' (no se pudo)
async function crearCuentaSinClave(d){
  try{
    for(let i = 0; i < 40 && (typeof sb === 'undefined' || !sb); i++) await new Promise(r => setTimeout(r, 150));
    const { data, error } = await sb.functions.invoke('crear-cuenta', { body: d });
    if(error || !data) return '';
    if(data.existe) return 'existe';
    if(!data.token_hash) return '';
    const v = await sb.auth.verifyOtp({ token_hash: data.token_hash, type: 'email' });
    if(v.error || !v.data || !v.data.session) return '';
    try{ await refrescarCacheSesion(); }catch(e){}
    try{ pixel('CompleteRegistration', { content_name: d.rubro || d.origen || 'registro', status: 'creada' }); }catch(e){}
    try{ anotarEvento('clic', { detalle: 'Creó su cuenta sin contraseña' }); }catch(e){}
    return 'lista';
  }catch(e){ return ''; }
}
