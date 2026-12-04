import { createClient } from '@supabase/supabase-js'

const clean = (value, max = 200) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Authorization')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return send(res, 405, { error: 'Método no permitido.' })
  }
  let body
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body ?? {})
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 12000) return send(res, 413, { error: 'Solicitud demasiado grande.' })
  } catch { return send(res, 400, { error: 'Solicitud no válida.' }) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'Solicitud no válida.' })
  const token = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return send(res, 401, { error: 'Debes iniciar sesión.' })
  const db = adminClient()
  if (!db) return send(res, 503, { error: 'El servicio de expedientes no está configurado.' })
  const { data: auth, error: authError } = await db.auth.getUser(token)
  if (authError || !auth.user) return send(res, 401, { error: 'La sesión no es válida o ha caducado.' })
  const role = auth.user.app_metadata?.role
  if (!['owner', 'admin'].includes(role)) return send(res, 403, { error: 'No tienes permiso para revisar respuestas.' })
  const { data: profile, error: profileError } = await db.from('profiles').select('is_active').eq('id', auth.user.id).maybeSingle()
  if (profileError || profile?.is_active !== true) return send(res, 403, { error: 'La cuenta no está activa.' })
  const caseId = clean(body.caseId, 64)
  if (!uuid.test(caseId)) return send(res, 400, { error: 'Expediente no válido.' })
  const { data: workCase, error: caseError } = await db.from('work_cases').select('id,title,status,project_id,client_id,created_at').eq('id', caseId).maybeSingle()
  if (caseError) return send(res, 502, { error: 'No se pudo consultar el expediente.' })
  if (!workCase) return send(res, 404, { error: 'No se encontró el expediente.' })
  const { data: events, error: eventsError } = await db.from('work_case_events').select('id,event_type,summary,metadata,created_at,actor_id').eq('case_id',caseId).order('created_at', { ascending: false }).limit(200)
  if (eventsError) return send(res, 502, { error: 'No se pudo cargar el historial del expediente.' })
  const { data: forms, error: formsError } = await db.from('discovery_forms').select('id,title,status,current_version,created_at,updated_at').eq('case_id', caseId).order('created_at', { ascending: false })
  if (formsError) return send(res, 502, { error: 'No se pudieron consultar los formularios.' })
  const { data: submissions, error: submissionsError } = await db.from('discovery_submissions').select('id,form_link_id,status,respondent_name,respondent_email,submitted_at,created_at,updated_at').eq('case_id', caseId).order('created_at', { ascending: false })
  if (submissionsError) return send(res, 502, { error: 'No se pudieron consultar las respuestas.' })
  const submissionIds = (submissions || []).map(item => item.id)
  const linkIds = [...new Set((submissions || []).map(item => item.form_link_id))]
  let answers = []
  const questionTitles = new Map()
  if (linkIds.length) {
    const { data: links, error: linksError } = await db.from('discovery_form_links').select('id,form_version_id').in('id', linkIds)
    if (linksError) return send(res, 502, { error: 'No se pudo recuperar la versión de los formularios.' })
    const versionIds = [...new Set((links || []).map(item => item.form_version_id))]
    if (versionIds.length) {
      const { data: versions, error: versionsError } = await db.from('discovery_form_versions').select('id,schema').in('id', versionIds)
      if (versionsError) return send(res, 502, { error: 'No se pudo recuperar la estructura de las preguntas.' })
      for (const version of versions || []) {
        for (const section of version.schema?.sections || []) {
          for (const question of section.questions || []) questionTitles.set(version.id + ':' + question.id, question.title)
        }
      }
    }
    const versionByLink = new Map((links || []).map(item => [item.id, item.form_version_id]))
    const versionBySubmission = new Map((submissions || []).map(item => [item.id, versionByLink.get(item.form_link_id)]))
    const result = await db.from('discovery_answers').select('id,submission_id,question_id,answer,updated_at').in('submission_id', submissionIds).order('updated_at')
    if (result.error) return send(res, 502, { error: 'No se pudieron cargar las respuestas.' })
    answers = (result.data || []).map(answer => ({
      ...answer,
      question_title: questionTitles.get(versionBySubmission.get(answer.submission_id) + ':' + answer.question_id) || answer.question_id,
    }))
  }
  const { data: documents, error: documentsError } = await db.from('work_case_documents').select('id,submission_id,storage_path,file_name,content_type,file_size,visibility,created_at').eq('case_id', caseId).order('created_at', { ascending: false })
  if (documentsError) return send(res, 502, { error: 'No se pudieron cargar los documentos del expediente.' })
  const signedDocuments = await Promise.all((documents || []).map(async document => {
    const { data, error } = await db.storage.from('project-documents').createSignedUrl(document.storage_path, 120)
    return { ...document, downloadUrl: error ? null : data?.signedUrl || null }
  }))
  return send(res, 200, {
    workCase, events: events || [], forms: forms || [],
    submissions: (submissions || []).map(submission => ({
      ...submission,
      answers: answers.filter(answer => answer.submission_id === submission.id),
      documents: signedDocuments.filter(document => document.submission_id === submission.id),
    })),
    documents: signedDocuments.filter(document => !document.submission_id),
  })
}
