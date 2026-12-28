// ═══════════════════════════════════════════════════════════════
// INSTAGRAM — comentario (o mensaje) con palabra clave → mensaje privado
//
//   GET  → verificación del webhook que pide Meta
//   POST con firma de Meta (X-Hub-Signature-256) → comentarios y mensajes
//   POST { accion } con la sesión de alguien del equipo → panel de administración
//
// JWT: apagado (Meta no manda uno). La función se protege sola:
// los avisos llevan firma y las acciones exigen sesión del equipo.
// ═══════════════════════════════════════════════════════════════
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Apps nuevas (inicio de sesión unificado): token EAA… → graph.facebook.com
// Apps con inicio de sesión de Instagram: token IG… → graph.instagram.com
const esTokenIG = (t: string) => t.startsWith('IG')
const api = (t: string) => esTokenIG(t) ? 'https://graph.instagram.com/v25.0' : 'https://graph.facebook.com/v26.0'
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

// El sitio abre con y sin www: se permiten los dos
const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': 'https://www.milenacmm.com',
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// ── Palabras: sin tildes, sin mayúsculas, sin signos ni emojis
const limpiar = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
type Regla = { id: string; nombre: string; palabras: string[]; mensaje: string; respuestas_publicas: string[]; media_id: string | null; boton_texto: string | null; boton_url: string | null }

function elegirRegla(reglas: Regla[], texto: string, media?: string | null): Regla | null {
  const t = ` ${limpiar(texto)} `
  const sirve = (r: Regla) => r.palabras.some(p => { const l = limpiar(p); return l && t.includes(` ${l} `) })
  // primero las reglas de esa publicación puntual, después las generales
  return reglas.find(r => r.media_id && r.media_id === media && sirve(r)) || reglas.find(r => !r.media_id && sirve(r)) || null
}
const traerReglas = async () => {
  const { data, error } = await db.from('ig_reglas').select('id,nombre,palabras,mensaje,respuestas_publicas,media_id,boton_texto,boton_url').eq('activa', true).order('orden')
  if (error) throw error
  return (data || []) as Regla[]
}

async function secreto(nombre: string): Promise<string> {
  const { data, error } = await db.rpc('ig_leer_secreto', { p_nombre: nombre })
  if (error) throw error
  return data || ''
}

async function graph(metodo: string, ruta: string, token: string, cuerpo?: unknown) {
  const r = await fetch(api(token) + ruta, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.error) throw Object.assign(new Error(`${d.error?.message || 'Error de Meta'} (código ${d.error?.code ?? r.status}${d.error?.error_subcode ? '/' + d.error.error_subcode : ''})`), { codigo: d.error?.code })
  return d
}

async function firmaValida(crudo: string, cabecera: string | null, clave: string) {
  if (!cabecera?.startsWith('sha256=') || !clave) return false
  const hex = cabecera.slice(7)
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', k, Uint8Array.from(hex.match(/../g)!.map(x => parseInt(x, 16))), new TextEncoder().encode(crudo))
}

// ── Mensaje con botón (hasta 640 letras). Si Meta rechaza el formato, va como texto con el link
async function mandar(igId: string, token: string, recipient: unknown, r: Regla) {
  const ruta = `/${igId}/messages`
  const texto = r.boton_url ? `${r.mensaje}\n\n${r.boton_url}` : r.mensaje
  if (r.boton_url && r.boton_texto && r.mensaje.length <= 640) {
    try {
      return await graph('POST', ruta, token, { recipient, message: { attachment: { type: 'template', payload: {
        template_type: 'button', text: r.mensaje, buttons: [{ type: 'web_url', url: r.boton_url, title: r.boton_texto }],
      } } } })
    } catch (e) {
      // 100 = formato no aceptado: no salió nada, se puede mandar como texto sin duplicar
      if ((e as { codigo?: number }).codigo !== 100) throw e
      console.warn('botón rechazado', (e as Error).message)
    }
  }
  return await graph('POST', ruta, token, { recipient, message: { text: texto } })
}

// ── Manda la respuesta de un evento ya guardado
async function responder(ev: any, regla: Regla, igId: string) {
  const token = await secreto('ig_token')
  const destinatario = ev.origen === 'comentario' ? { comment_id: ev.origen_id } : { id: ev.autor_id }
  try {
    if (!token) throw new Error('Falta conectar el Instagram')
    await mandar(igId, token, destinatario, regla)
  } catch (e) {
    await db.from('ig_eventos').update({ estado: 'error', error: String((e as Error).message).slice(0, 500), regla_id: regla.id, regla_nombre: regla.nombre, intentos: ev.intentos + 1 }).eq('id', ev.id)
    return false
  }
  // Se anota enviado enseguida: pase lo que pase con la respuesta pública, no se manda dos veces
  await db.from('ig_eventos').update({ estado: 'enviado', error: null, regla_id: regla.id, regla_nombre: regla.nombre, intentos: ev.intentos + 1, enviado_en: new Date().toISOString() }).eq('id', ev.id)
  if (ev.origen === 'comentario' && regla.respuestas_publicas?.length) {
    const frase = regla.respuestas_publicas[Math.floor(Math.random() * regla.respuestas_publicas.length)]
    try {
      await graph('POST', `/${ev.origen_id}/replies`, token, { message: frase })
      await db.from('ig_eventos').update({ publica_ok: true }).eq('id', ev.id)
    } catch (e) {
      await db.from('ig_eventos').update({ publica_ok: false, error: 'Mensaje enviado; falló el comentario público: ' + String((e as Error).message).slice(0, 400) }).eq('id', ev.id)
    }
  }
  return true
}

async function atender(cfg: any, reglas: Regla[], e: { origen: string; origen_id: string; media_id?: string; autor_id?: string; autor_usuario?: string; texto: string }) {
  // Lo que escribe la propia cuenta no cuenta (si no, se contestaría a sí misma)
  if (e.autor_id && e.autor_id === cfg.ig_id) return
  if (cfg.usuario && e.autor_usuario?.toLowerCase() === cfg.usuario.toLowerCase()) return

  const regla = elegirRegla(reglas, e.texto, e.media_id)
  // Los mensajes privados sin palabra clave son conversación: no se guardan
  if (e.origen === 'mensaje' && (!cfg.responder_dm || !regla)) return

  const esPrueba = (cfg.usuarios_prueba || []).some((u: string) => u.replace('@', '').trim().toLowerCase() === (e.autor_usuario || '').toLowerCase())
  const prendido = cfg.modo === 'activo' || (cfg.modo === 'prueba' && esPrueba)

  // origen_id es único: si Meta manda el mismo aviso dos veces, el segundo no entra
  const { data: ev, error } = await db.from('ig_eventos').insert({
    ...e, texto: e.texto.slice(0, 1000), regla_id: regla?.id, regla_nombre: regla?.nombre,
    estado: !regla ? 'sin_regla' : !prendido ? 'apagado' : 'recibido',
  }).select().single()
  if (error) { if (error.code !== '23505') console.error('ig_eventos', error.message); return }
  if (!regla || !prendido) return

  // Misma persona, misma palabra, en la última hora → una sola respuesta
  if (e.autor_id) {
    const { count } = await db.from('ig_eventos').select('id', { count: 'exact', head: true })
      .eq('autor_id', e.autor_id).eq('regla_id', regla.id).in('estado', ['enviado', 'recibido']).lt('id', ev.id)
      .gte('creado_en', new Date(Date.now() - 3600e3).toISOString())
    if (count) { await db.from('ig_eventos').update({ estado: 'repetido' }).eq('id', ev.id); return }
  }
  await responder(ev, regla, cfg.ig_id)
}

async function procesar(cuerpo: any) {
  const { data: cfg } = await db.from('ig_config').select('*').eq('id', 1).single()
  await db.from('ig_config').update({ ultimo_aviso_en: new Date().toISOString() }).eq('id', 1)
  const reglas = await traerReglas()
  for (const bloque of Array.isArray(cuerpo) ? cuerpo : [cuerpo]) {
    if (bloque?.object !== 'instagram') continue
    for (const en of bloque.entry || []) {
      if (cfg.ig_id && String(en.id) !== cfg.ig_id) { console.warn('aviso de otra cuenta', en.id); continue }
      // Meta documenta dos formas: con "changes" o con field/value directo
      const cambios = en.changes || (en.field ? [{ field: en.field, value: en.value }] : [])
      for (const c of cambios) {
        if (c.field !== 'comments' || !c.value) continue
        const v = c.value, id = v.id || v.comment_id
        if (!id || !v.text) continue
        await atender(cfg, reglas, { origen: 'comentario', origen_id: String(id), media_id: v.media?.id, autor_id: v.from?.id, autor_usuario: v.from?.username, texto: v.text })
      }
      for (const m of en.messaging || []) {
        if (!m.message?.text || m.message.is_echo || !m.message.mid) continue
        await atender(cfg, reglas, { origen: 'mensaje', origen_id: String(m.message.mid), autor_id: m.sender?.id, texto: m.message.text })
      }
    }
  }
  await renovarToken(cfg)
}

// El permiso dura 60 días: se renueva solo cuando faltan menos de 20
async function renovarToken(cfg: any) {
  if (!cfg.token_vence) return
  const falta = new Date(cfg.token_vence).getTime() - Date.now()
  if (falta > 20 * 864e5 || falta < 0) return
  try {
    const t = await secreto('ig_token')
    if (!esTokenIG(t)) return
    const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(t)}`)
    const d = await r.json()
    if (!d.access_token) throw new Error(d.error?.message || 'sin token')
    const { error } = await db.rpc('ig_guardar_secreto', { p_nombre: 'ig_token', p_valor: d.access_token })
    if (error) throw error
    await db.from('ig_config').update({ token_vence: new Date(Date.now() + d.expires_in * 1000).toISOString() }).eq('id', 1)
  } catch (e) { console.error('renovar token', (e as Error).message) }
}

// ── Acciones del panel
async function accion(req: Request, b: any) {
  const jwt = (req.headers.get('Authorization') || '').replace('Bearer ', '')
  const { data: u } = await db.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'Entrá con tu cuenta' }, 401)
  const { data: p } = await db.from('perfiles').select('rol').eq('id', u.user.id).maybeSingle()
  if (!p || !['admin', 'fundadora'].includes(p.rol)) return json({ error: 'Sin permiso' }, 403)

  const { data: cfg } = await db.from('ig_config').select('*').eq('id', 1).single()

  if (b.accion === 'estado') {
    await renovarToken(cfg)
    return json({ tiene_token: !!(await secreto('ig_token')), tiene_clave: !!(await secreto('ig_app_secret')) })
  }

  if (b.accion === 'guardar_clave') {
    const v = String(b.valor || '').trim()
    if (!/^[0-9a-f]{32}$/i.test(v)) return json({ error: 'Esa clave no parece correcta: son 32 letras y números' }, 400)
    const { error } = await db.rpc('ig_guardar_secreto', { p_nombre: 'ig_app_secret', p_valor: v })
    if (error) return json({ error: error.message }, 500)
    await db.from('ig_config').update({ firma_mala_en: null }).eq('id', 1)
    return json({ ok: true })
  }

  if (b.accion === 'conectar') {
    const token = String(b.valor || '').trim()
    if (token.length < 40) return json({ error: 'Ese token no parece completo' }, 400)
    try {
      let id = '', usuario = ''
      if (esTokenIG(token)) {
        const yo = await graph('GET', '/me?fields=user_id,username', token)
        id = String(yo.user_id || yo.id); usuario = yo.username
      } else {
        const r = await graph('GET', '/me/assigned_instagram_accounts?fields=id,username&limit=50', token)
        const cuentas = (r.data || []) as { id: string; username: string }[]
        const pedido = String(b.usuario || '').replace('@', '').trim().toLowerCase()
        const c = pedido ? cuentas.find(x => x.username?.toLowerCase() === pedido) : cuentas.length === 1 ? cuentas[0] : null
        if (!cuentas.length) return json({ error: 'Ese token no tiene ninguna cuenta de Instagram asignada' }, 400)
        if (!c) return json({ error: 'Ese token tiene varias cuentas: elegí cuál', cuentas: cuentas.map(x => x.username) }, 400)
        id = String(c.id); usuario = c.username
      }
      await graph('POST', `/${id}/subscribed_apps?subscribed_fields=comments,messages`, token)
      const { error } = await db.rpc('ig_guardar_secreto', { p_nombre: 'ig_token', p_valor: token })
      if (error) throw error
      const { error: e2 } = await db.from('ig_config').update({ ig_id: id, usuario, token_vence: esTokenIG(token) ? new Date(Date.now() + 59 * 864e5).toISOString() : null, actualizado_en: new Date().toISOString() }).eq('id', 1)
      if (e2) throw e2
      return json({ ok: true, usuario })
    } catch (e) { return json({ error: (e as Error).message }, 400) }
  }

  if (b.accion === 'simular') {
    const r = elegirRegla(await traerReglas(), String(b.texto || ''))
    return json({ regla: r && { nombre: r.nombre, mensaje: r.mensaje, boton: r.boton_url ? (r.boton_texto || r.boton_url) : null, publica: r.respuestas_publicas?.[0] || null } })
  }

  if (b.accion === 'reintentar') {
    // Solo pasa de error a recibido una vez: dos toques seguidos no mandan dos mensajes
    const { data: ev } = await db.from('ig_eventos').update({ estado: 'recibido' }).eq('id', b.id).eq('estado', 'error').select().maybeSingle()
    if (!ev) return json({ error: 'Ese envío ya no está pendiente' }, 400)
    const regla = elegirRegla(await traerReglas(), ev.texto, ev.media_id)
    if (!regla) {
      await db.from('ig_eventos').update({ estado: 'sin_regla' }).eq('id', ev.id)
      return json({ error: 'Ya no hay una palabra activa para ese comentario' }, 400)
    }
    const ok = await responder(ev, regla, cfg.ig_id)
    return json(ok ? { ok } : { error: 'Volvió a fallar. Mirá el motivo en el historial.' }, ok ? 200 : 400)
  }
  return json({ error: 'Acción desconocida' }, 400)
}

Deno.serve(async (req) => {
  const res = await manejar(req)
  if (req.headers.get('origin') === 'https://milenacmm.com') res.headers.set('Access-Control-Allow-Origin', 'https://milenacmm.com')
  return res
})

async function manejar(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = new URL(req.url)

  if (req.method === 'GET') {
    const { data: cfg } = await db.from('ig_config').select('verify_token').eq('id', 1).single()
    if (url.searchParams.get('hub.mode') === 'subscribe' && cfg && url.searchParams.get('hub.verify_token') === cfg.verify_token) {
      await db.from('ig_config').update({ webhook_verificado_en: new Date().toISOString() }).eq('id', 1)
      return new Response(url.searchParams.get('hub.challenge') || '', { headers: { 'Content-Type': 'text/plain' } })
    }
    return new Response('No autorizado', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('', { status: 405 })

  const crudo = await req.text()
  const firma = req.headers.get('x-hub-signature-256')
  let cuerpo: any
  try { cuerpo = JSON.parse(crudo) } catch { return json({ error: 'Formato inválido' }, 400) }

  try {
    if (!firma) return await accion(req, cuerpo)
    if (!(await firmaValida(crudo, firma, await secreto('ig_app_secret')))) {
      await db.from('ig_config').update({ firma_mala_en: new Date().toISOString() }).eq('id', 1)
      return new Response('Firma inválida', { status: 401 })
    }
  } catch (e) { console.error((e as Error).message); return json({ error: 'Error interno' }, 500) }

  // A Meta se le contesta enseguida; el envío sigue de fondo
  // deno-lint-ignore no-explicit-any
  ;(globalThis as any).EdgeRuntime.waitUntil(procesar(cuerpo).catch(e => console.error('procesar', e.message)))
  return new Response('EVENT_RECEIVED')
}
