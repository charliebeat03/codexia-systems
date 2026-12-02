import { createClient } from '@supabase/supabase-js'
import { parseDiscoveryForm } from '../../src/lib/discovery-form-parser.js'

const clean = (value, max = 300) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const send = (res, status, payload) => res.status(status).json(payload)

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
    if (form.status === 'revoked' || form.status === 'completed') return send(res, 409, { error: 'Este formulario está cerrado y no puede modificarse.' })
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
