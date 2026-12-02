import { createClient } from '@supabase/supabase-js'
import { createHash, randomBytes } from 'node:crypto'
import { parseDiscoveryForm } from '../../src/lib/discovery-form-parser.js'

const clean = (value, max = 300) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const send = (res, status, payload) => res.status(status).json(payload)

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[character]))

async function sendMail({ to, subject, html, text, customId }) {
  if (!process.env.MAILJET_API_KEY || !process.env.MAILJET_SECRET_KEY || !process.env.CONTACT_FROM_EMAIL) {
    return { ok:false, error:'Mailjet no está configurado.' }
  }
  const sender = String(process.env.CONTACT_FROM_EMAIL).trim()
  const angleStart = sender.lastIndexOf('<')
  const angleEnd = sender.lastIndexOf('>')
  const hasNamedSender = angleStart >= 0 && angleEnd > angleStart
  const from = {
    Email: hasNamedSender ? sender.slice(angleStart + 1, angleEnd).trim() : sender,
    Name: hasNamedSender ? sender.slice(0, angleStart).replace(/^["']|["']$/g, '').trim() : 'Codexia Systems',
  }
  const credentials = Buffer.from(process.env.MAILJET_API_KEY + ':' + process.env.MAILJET_SECRET_KEY).toString('base64')
  try {
    const response = await fetch('https://api.mailjet.com/v3.1/send', {
      method:'POST',
      headers:{ Authorization:'Basic '+credentials, 'Content-Type':'application/json', accept:'application/json' },
      body:JSON.stringify({ Messages:[{ From:from, To:[{Email:to}], Subject:subject, HTMLPart:html, TextPart:text, CustomID:customId }] }),
      signal:AbortSignal.timeout(15000),
    })
    const result = await response.json().catch(()=>null)
    const message = result?.Messages?.[0]
    return {
      ok:response.ok && message?.Status==='success',
      messageId:message?.To?.[0]?.MessageID,
      messageUuid:message?.To?.[0]?.MessageUUID,
      error:response.ok ? null : 'Mailjet HTTP '+response.status,
    }
  } catch { return { ok:false, error:'Error de conexión con Mailjet.' } }
}

function adminClient() {
  const url = clean(process.env.SUPABASE_URL, 300).replace(/\/$/, '')
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    if (new URL(url).protocol !== 'https:' && new URL(url).hostname !== 'localhost') return null
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } })
  } catch { return null }
}

async function parseBody(req) {
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > 70000) throw new Error('La solicitud supera el tamaño permitido.')
    return JSON.parse(req.body)
  }
  const body = req.body ?? {}
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 70000) throw new Error('La solicitud supera el tamaño permitido.')
  return body
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Authorization')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return send(res, 405, { error: 'Método no permitido.' })
  }

  let body
  try { body = await parseBody(req) } catch (error) {
    return send(res, 400, { error: error instanceof Error ? error.message : 'Solicitud no válida.' })
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'Solicitud no válida.' })

  const token = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return send(res, 401, { error: 'Debes iniciar sesión.' })
  const db = adminClient()
  if (!db) return send(res, 503, { error: 'El servicio de formularios no está configurado.' })

  const { data: auth, error: authError } = await db.auth.getUser(token)
  if (authError || !auth.user) return send(res, 401, { error: 'La sesión no es válida o ha caducado.' })
  const actor = auth.user
  const role = actor.app_metadata?.role
  if (!['owner','admin'].includes(role)) return send(res, 403, { error: 'Solo el propietario o un administrador pueden gestionar formularios.' })
  const { data: profile, error: profileError } = await db.from('profiles').select('is_active').eq('id', actor.id).maybeSingle()
  if (profileError || profile?.is_active !== true) return send(res, 403, { error: 'La cuenta no está activa o no tiene un perfil válido.' })

  const action = clean(body.action, 20)
  if (action === 'list') {
    const caseId = clean(body.caseId, 64)
    if (!uuid.test(caseId)) return send(res, 400, { error: 'Expediente no válido.' })
    const { data, error } = await db.from('discovery_forms')
      .select('id,case_id,title,description,status,current_version,created_at,updated_at')
      .eq('case_id', caseId).order('created_at', { ascending: false })
    if (error) return send(res, 502, { error: 'No se pudieron cargar los formularios.' })
    return send(res, 200, { forms: data || [] })
  }

  if (action === 'create') {
    const caseId = clean(body.caseId, 64)
    if (!uuid.test(caseId)) return send(res, 400, { error: 'Expediente no válido.' })
    let parsed
    try { parsed = parseDiscoveryForm(body.sourceText) } catch (error) {
      return send(res, 422, { error: error instanceof Error ? error.message : 'El formato del formulario no es válido.' })
    }
    const { data: workCase, error: caseError } = await db.from('work_cases').select('id').eq('id', caseId).maybeSingle()
    if (caseError || !workCase) return send(res, 404, { error: 'No se encontró el expediente.' })
    const { data: form, error: formError } = await db.from('discovery_forms').insert({
      case_id: caseId, title: parsed.title, description: parsed.description, status: 'draft',
      current_version: 1, created_by: actor.id,
    }).select('id,case_id,title,description,status,current_version,created_at,updated_at').single()
    if (formError || !form) return send(res, 502, { error: 'No se pudo guardar el formulario.' })
    const { error: versionError } = await db.from('discovery_form_versions').insert({
      form_id: form.id, version: 1, source_text: body.sourceText, schema: parsed, created_by: actor.id,
    })
    if (versionError) {
      await db.from('discovery_forms').delete().eq('id', form.id)
      return send(res, 502, { error: 'No se pudo guardar la primera versión. No se conservó un formulario incompleto.' })
    }
    await db.from('work_case_events').insert({
      case_id: caseId, actor_id: actor.id, event_type: 'discovery_form_created',
      summary: 'Se creó un formulario de descubrimiento: ' + parsed.title,
      metadata: { form_id: form.id, version: 1 },
    })
    return send(res, 201, { ok: true, form })
  }

  if (action === 'revise') {
    const formId = clean(body.formId, 64)
    if (!uuid.test(formId)) return send(res, 400, { error: 'Formulario no válido.' })
    let parsed
    try { parsed = parseDiscoveryForm(body.sourceText) } catch (error) {
      return send(res, 422, { error: error instanceof Error ? error.message : 'El formato del formulario no es válido.' })
    }
    const { data: form, error: formError } = await db.from('discovery_forms')
      .select('id,case_id,status,current_version').eq('id', formId).maybeSingle()
    if (formError || !form) return send(res, 404, { error: 'No se encontró el formulario.' })
    if (form.status !== 'draft') return send(res, 409, { error: 'Solo se pueden editar borradores. Para pedir información adicional, crea un formulario complementario y conserva las respuestas anteriores.' })
    const nextVersion = Number(form.current_version) + 1
    const { error: versionError } = await db.from('discovery_form_versions').insert({
      form_id: form.id, version: nextVersion, source_text: body.sourceText, schema: parsed, created_by: actor.id,
    })
    if (versionError) return send(res, 409, { error: 'No se pudo crear la nueva versión. Puede que otra edición se haya guardado al mismo tiempo.' })
    const { data: updated, error: updateError } = await db.from('discovery_forms').update({
      title: parsed.title, description: parsed.description, status: 'draft',
      current_version: nextVersion, updated_at: new Date().toISOString(),
    }).eq('id', form.id).eq('current_version', form.current_version)
      .select('id,case_id,title,description,status,current_version,created_at,updated_at').maybeSingle()
    if (updateError || !updated) return send(res, 409, { error: 'La versión se guardó, pero el formulario cambió simultáneamente. Recarga y revisa la versión actual antes de continuar.' })
    await db.from('work_case_events').insert({
      case_id: form.case_id, actor_id: actor.id, event_type: 'discovery_form_revised',
      summary: 'Se creó la versión ' + nextVersion + ' de un formulario de descubrimiento.',
      metadata: { form_id: form.id, version: nextVersion },
    })
    return send(res, 200, { ok: true, form: updated })
  }

  if (action === 'publish') {
    const formId = clean(body.formId, 64)
    const recipientEmail = clean(body.recipientEmail, 160).toLowerCase()
    const atIndex = recipientEmail.indexOf('@')
    const domain = recipientEmail.slice(atIndex + 1)
    if (!uuid.test(formId) || recipientEmail.length > 254 || atIndex < 1 || atIndex !== recipientEmail.lastIndexOf('@') || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || recipientEmail.includes(' ')) {
      return send(res, 400, { error: 'Formulario o correo destinatario no válido.' })
    }
    const { data: form, error: formError } = await db.from('discovery_forms')
      .select('id,case_id,title,status,current_version').eq('id', formId).maybeSingle()
    if (formError || !form) return send(res, 404, { error: 'No se encontró el formulario.' })
    if (form.status !== 'draft') return send(res, 409, { error: 'Solo se pueden publicar borradores. Este formulario ya fue publicado o cerrado.' })
    const { data: version, error: versionError } = await db.from('discovery_form_versions')
      .select('id').eq('form_id', form.id).eq('version', form.current_version).maybeSingle()
    if (versionError || !version) return send(res, 409, { error: 'No se encontró la versión actual del formulario.' })
    const originValue = clean(process.env.PUBLIC_SITE_URL, 300)
    let origin
    try {
      const parsedOrigin = new URL(originValue)
      if (parsedOrigin.protocol !== 'https:') return send(res, 503, { error: 'PUBLIC_SITE_URL debe usar HTTPS.' })
      origin = parsedOrigin.origin
    } catch { return send(res, 503, { error: 'Falta configurar PUBLIC_SITE_URL.' }) }
    const rawToken = randomBytes(32).toString('hex')
    const tokenHash = createHash('sha256').update(rawToken).digest('hex')
    const days = Math.min(30, Math.max(1, Number(body.expiresInDays) || 14))
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString()
    const { data: link, error: linkError } = await db.from('discovery_form_links').insert({
      form_version_id:version.id, token_hash:tokenHash, recipient_email:recipientEmail,
      expires_at:expiresAt, created_by:actor.id, email_status:'sending',
      email_attempted_at:new Date().toISOString(),
    }).select('id').single()
    if (linkError || !link) return send(res, 502, { error: 'No se pudo crear el enlace seguro.' })
    const formUrl = origin + '/formulario?token=' + rawToken
    const safeName = escapeHtml(form.title)
    const html = '<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#17221f"><h2>Formulario de descubrimiento</h2><p>Te compartimos un formulario para conocer mejor tu necesidad y preparar una propuesta adecuada.</p><p><strong>'+safeName+'</strong></p><p><a href="'+formUrl+'" style="display:inline-block;padding:12px 18px;background:#147e6b;color:#fff;text-decoration:none;border-radius:8px">Completar formulario</a></p><p>Podrás guardar tus respuestas y continuar más tarde desde el mismo enlace. El enlace caduca el '+new Date(expiresAt).toLocaleDateString('es')+'.</p><p>Si no esperabas este mensaje, puedes ignorarlo.</p><p>Codexia Systems</p></div>'
    const text = 'Te compartimos el formulario "'+form.title+'". Completa tus respuestas aquí: '+formUrl+' Puedes guardar y continuar más tarde. El enlace caduca el '+new Date(expiresAt).toLocaleDateString('es')+'.'
    const mailResult = await sendMail({to:recipientEmail,subject:'Formulario de descubrimiento | Codexia Systems',html,text,customId:'discovery-form:'+link.id})
    const { error: trackingError } = await db.from('discovery_form_links').update({
      email_status:mailResult.ok?'accepted_by_mailjet':'failed',
      email_message_id:mailResult.messageId||null,
      email_message_uuid:mailResult.messageUuid||null,
      email_detail:mailResult.error||null,
    }).eq('id',link.id)
    await db.from('discovery_forms').update({status:'published',updated_at:new Date().toISOString()}).eq('id',form.id)
    await db.from('work_case_events').insert({
      case_id:form.case_id,actor_id:actor.id,event_type:'discovery_form_link_created',
      summary:'Se creó un enlace de formulario de descubrimiento para '+recipientEmail+'.',
      metadata:{form_id:form.id,form_version:form.current_version,link_id:link.id,email_status:mailResult.ok?'accepted_by_mailjet':'failed'},
    })
    return send(res, mailResult.ok && !trackingError ? 200 : 502, {
      ok:!trackingError,
      emailAccepted:mailResult.ok,
      message:trackingError
        ? 'El enlace se creó, pero no se pudo guardar el seguimiento del correo.'
        : mailResult.ok
          ? 'Mailjet aceptó el envío. Esto no confirma que el mensaje haya llegado a la bandeja del destinatario.'
          : 'El enlace se creó, pero Mailjet no aceptó el envío. Puedes copiar el enlace y compartirlo manualmente.',
      url:formUrl,
      expiresAt,
      emailError:mailResult.error||null,
    })
  }

  if (action === 'revoke') {
    const formId = clean(body.formId, 64)
    if (!uuid.test(formId)) return send(res, 400, { error: 'Formulario no válido.' })
    const { data: form, error: formError } = await db.from('discovery_forms').select('id,case_id').eq('id', formId).maybeSingle()
    if (formError || !form) return send(res, 404, { error: 'No se encontró el formulario.' })
    const { data: versions, error: versionsError } = await db.from('discovery_form_versions').select('id').eq('form_id', formId)
    if (versionsError) return send(res, 502, { error: 'No se pudieron revisar los enlaces del formulario.' })
    const versionIds = (versions || []).map((item) => item.id)
    if (versionIds.length) {
      const { error: revokeLinksError } = await db.from('discovery_form_links').update({ revoked_at: new Date().toISOString() }).in('form_version_id', versionIds).is('revoked_at', null)
      if (revokeLinksError) return send(res, 502, { error: 'No se pudieron revocar todos los enlaces. El formulario no se marcó como cerrado.' })
    }
    const { error: updateError } = await db.from('discovery_forms').update({ status: 'revoked', updated_at: new Date().toISOString() }).eq('id', formId)
    if (updateError) return send(res, 502, { error: 'No se pudo cerrar el formulario.' })
    await db.from('work_case_events').insert({
      case_id: form.case_id, actor_id: actor.id, event_type: 'discovery_form_revoked',
      summary: 'Se revocó un formulario de descubrimiento.',
      metadata: { form_id: form.id },
    })
    return send(res, 200, { ok: true, message: 'Formulario cerrado y enlaces revocados.' })
  }

  return send(res, 400, { error: 'Acción no válida.' })
}
