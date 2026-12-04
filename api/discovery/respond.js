import { createClient } from '@supabase/supabase-js'
import { createHash } from 'node:crypto'

const clean = (value, max = 5000) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)
const send = (res, status, payload) => res.status(status).json(payload)
const hashToken = (token) => createHash('sha256').update(token).digest('hex')

function adminClient() {
  const url = clean(process.env.SUPABASE_URL, 300)
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    if (new URL(url).protocol !== 'https:' && new URL(url).hostname !== 'localhost') return null
    return createClient(url, key, { auth: { autoRefreshToken:false, persistSession:false, detectSessionInUrl:false } })
  } catch { return null }
}

function flattenQuestions(schema) {
  return (schema?.sections || []).flatMap((section) => section.questions || [])
}

function isVisible(question, answers, byId) {
  if (!question.condition) return true
  const controller = byId.get(question.condition.questionId)
  const value = answers[question.condition.questionId]
  if (controller?.type === 'multiple_choice') return Array.isArray(value) && value.some((item) => String(item) === question.condition.equals)
  return String(value ?? '') === question.condition.equals
}

function validateValue(question, value) {
  if (value === undefined || value === null || value === '') return null
  const invalid = 'La respuesta de "' + question.title + '" no tiene un formato válido.'
  if (question.type === 'short_text' || question.type === 'long_text') return typeof value === 'string' && value.length <= (question.type === 'short_text' ? 500 : 10000) ? null : invalid
  if (question.type === 'email') return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : invalid
  if (question.type === 'number') return (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) ? null : invalid
  if (question.type === 'date') return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value + 'T00:00:00.000Z').toISOString().slice(0,10) === value ? null : invalid
  if (question.type === 'single_choice') {
    const allowed = question.options.includes(value) || (question.allowOther && typeof value === 'string' && value.startsWith('Otro:') && value.slice(5).trim().length > 0)
    return allowed ? null : invalid
  }
  if (question.type === 'multiple_choice') {
    return Array.isArray(value) && value.length <= 30 && value.every((item) => question.options.includes(item) || (question.allowOther && typeof item === 'string' && item.startsWith('Otro:') && item.slice(5).trim().length > 0)) ? null : invalid
  }
  if (question.type === 'yes_no') return value === 'Sí' || value === 'No' || value === true || value === false ? null : invalid
  if (question.type === 'file') return Array.isArray(value) && value.length <= 5 && value.every(file => file && typeof file === 'object' && /^[0-9a-f-]{36}$/i.test(String(file.id || '')) && typeof file.name === 'string' && file.name.length <= 180 && Number.isSafeInteger(Number(file.size)) && Number(file.size) > 0 && Number(file.size) <= 10 * 1024 * 1024) ? null : invalid
  return invalid
}

async function getLink(db, token) {
  if (!/^[0-9a-f]{64}$/i.test(token)) return { error:'El enlace no es válido.', status:404 }
  const { data: link, error } = await db.from('discovery_form_links')
    .select('id,form_version_id,recipient_email,expires_at,revoked_at')
    .eq('token_hash',hashToken(token)).maybeSingle()
  if (error || !link) return { error:'No se encontró el formulario o el enlace ya no es válido.', status:404 }
  if (link.revoked_at) return { error:'Este enlace fue revocado. Contacta con Codexia si necesitas uno nuevo.', status:410 }
  if (new Date(link.expires_at).getTime() <= Date.now()) return { error:'Este enlace ha caducado. Contacta con Codexia para recibir uno nuevo.', status:410 }
  const { data: version, error: versionError } = await db.from('discovery_form_versions')
    .select('id,form_id,version,schema').eq('id',link.form_version_id).maybeSingle()
  if (versionError || !version) return { error:'No se pudo cargar la versión del formulario.', status:404 }
  const { data: form, error: formError } = await db.from('discovery_forms')
    .select('id,case_id,title,description,status').eq('id',version.form_id).maybeSingle()
  if (formError || !form || form.status === 'revoked') return { error:'Este formulario ya no está disponible.', status:410 }
  return { link, version, form }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control','no-store')
  if (req.method !== 'POST') {
    res.setHeader('Allow','POST')
    return send(res,405,{error:'Método no permitido.'})
  }
  let body
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {})
    if (Buffer.byteLength(JSON.stringify(body),'utf8') > 70000) return send(res,413,{error:'La solicitud supera el tamaño permitido.'})
  } catch { return send(res,400,{error:'Solicitud no válida.'}) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res,400,{error:'Solicitud no válida.'})
  const db = adminClient()
  if (!db) return send(res,503,{error:'El servicio de formularios no está configurado.'})
  const token = clean(body.token,64)
  const result = await getLink(db,token)
  if (result.error) return send(res,result.status,{error:result.error})
  const { link, version, form } = result
  const action = clean(body.action,20)
  const questions = flattenQuestions(version.schema)
  const byId = new Map(questions.map((question) => [question.id,question]))

  const { data: existing, error: existingError } = await db.from('discovery_submissions')
    .select('id,status,respondent_name,respondent_email,submitted_at')
    .eq('form_link_id',link.id).maybeSingle()
  if (existingError) return send(res,502,{error:'No se pudo recuperar el borrador del formulario.'})
  if (form.status === 'completed' && !(action === 'inspect' && existing?.status === 'submitted')) return send(res,410,{error:'Este formulario ya fue completado.'})
  if (existing?.status === 'submitted' && action !== 'inspect') return send(res,409,{error:'Este formulario ya fue enviado. Las respuestas enviadas no se pueden modificar.'})

  if (action === 'inspect') {
    let answers = {}
    if (existing) {
      const { data: rows, error: answerError } = await db.from('discovery_answers').select('question_id,answer').eq('submission_id',existing.id)
      if (answerError) return send(res,502,{error:'No se pudieron cargar las respuestas guardadas.'})
      answers = Object.fromEntries((rows || []).map((row) => [row.question_id,row.answer]))
    }
    return send(res,200,{
      form:{id:form.id,title:form.title,description:form.description,version:version.version,schema:version.schema},
      submission:existing || null,answers,
      canEdit:form.status !== 'completed' && existing?.status !== 'submitted',
    })
  }

  if (!['save','submit'].includes(action)) return send(res,400,{error:'Acción no válida.'})
  const incoming = body.answers
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return send(res,400,{error:'No se recibieron respuestas válidas.'})
  const answers = {}
  if (existing) {
    const { data: saved, error: savedError } = await db.from('discovery_answers').select('question_id,answer').eq('submission_id',existing.id)
    if (savedError) return send(res,502,{error:'No se pudieron recuperar las respuestas anteriores.'})
    for (const row of saved || []) answers[row.question_id] = row.answer
  }
  for (const [questionId,value] of Object.entries(incoming)) {
    const question = byId.get(questionId)
    if (!question) return send(res,400,{error:'El formulario contiene una pregunta desconocida. Recarga el enlace.'})
    const validation = validateValue(question,value)
    if (validation) return send(res,422,{error:validation})
    if (question.type === 'file' && Array.isArray(value) && value.length) {
      if (!existing?.id) return send(res, 422, { error: 'Vuelve a adjuntar los archivos antes de enviar este formulario.' })
      const ids = value.map(file => file.id)
      const { data: storedFiles, error: filesError } = await db.from('work_case_documents')
        .select('id,file_name,file_size,content_type')
        .eq('submission_id', existing.id).in('id', ids)
      if (filesError || (storedFiles || []).length !== ids.length) return send(res, 422, { error: 'Uno de los archivos adjuntos ya no está disponible. Vuelve a adjuntarlo.' })
      const storedById = new Map(storedFiles.map(file => [file.id, file]))
      const normalized = value.map(file => {
        const stored = storedById.get(file.id)
        return { id: stored.id, name: stored.file_name, contentType: stored.content_type, size: Number(stored.file_size) }
      })
      answers[questionId] = normalized
    } else {
      answers[questionId] = value
    }
  }
  const hiddenQuestionIds = questions.filter((question) => !isVisible(question,answers,byId)).map((question) => question.id)
  for (const questionId of hiddenQuestionIds) delete answers[questionId]

  if (action === 'submit') {
    for (const question of questions) {
      if (question.required && isVisible(question,answers,byId) && (answers[question.id] === undefined || answers[question.id] === null || answers[question.id] === '')) {
        return send(res,422,{error:'Completa la pregunta obligatoria: '+question.title})
      }
      if (['multiple_choice','file'].includes(question.type) && question.required && isVisible(question,answers,byId) && Array.isArray(answers[question.id]) && answers[question.id].length === 0) {
        return send(res,422,{error:'Selecciona al menos una opción en: '+question.title})
      }
    }
  }

  let submission = existing
  if (!submission) {
    const { data: created, error: createError } = await db.from('discovery_submissions').insert({
      form_link_id:link.id,case_id:form.case_id,status:'draft',
      respondent_name:clean(body.respondentName,120)||null,
      respondent_email:link.recipient_email,
    }).select('id,status').single()
    if (createError || !created) return send(res,502,{error:'No se pudo crear el borrador. Inténtalo de nuevo.'})
    submission = created
  } else if (body.respondentName) {
    const { error: nameError } = await db.from('discovery_submissions').update({respondent_name:clean(body.respondentName,120),updated_at:new Date().toISOString()}).eq('id',submission.id)
    if (nameError) return send(res,502,{error:'No se pudo actualizar el nombre del borrador.'})
  }

  if (hiddenQuestionIds.length) {
    const { error: hiddenDeleteError } = await db.from('discovery_answers').delete().eq('submission_id',submission.id).in('question_id',hiddenQuestionIds)
    if (hiddenDeleteError) return send(res,502,{error:'No se pudieron actualizar las respuestas condicionales. Inténtalo de nuevo.'})
  }
  const answerRows = Object.entries(answers).filter(([questionId]) => !hiddenQuestionIds.includes(questionId)).map(([question_id,answer]) => ({submission_id:submission.id,question_id,answer,updated_at:new Date().toISOString()}))
  if (answerRows.length) {
    const { error: upsertError } = await db.from('discovery_answers').upsert(answerRows,{onConflict:'submission_id,question_id'})
    if (upsertError) return send(res,502,{error:'No se pudieron guardar todas las respuestas. Puedes volver a intentarlo.'})
  }
  if (action === 'save') {
    const { error: draftUpdateError } = await db.from('discovery_submissions').update({updated_at:new Date().toISOString()}).eq('id',submission.id).eq('status','draft')
    if (draftUpdateError) return send(res,502,{error:'Las respuestas se guardaron, pero no se pudo actualizar la fecha del borrador.'})
  }
  if (action === 'submit') {
    const submittedAt = new Date().toISOString()
    const { error: submitError } = await db.from('discovery_submissions').update({
      status:'submitted',submitted_at:submittedAt,updated_at:submittedAt,
    }).eq('id',submission.id).eq('status','draft')
    if (submitError) return send(res,502,{error:'No se pudo confirmar el envío. Tus respuestas siguen guardadas como borrador.'})
    await db.from('discovery_forms').update({status:'completed',updated_at:submittedAt}).eq('id',form.id)
    await db.from('work_case_events').insert({
      case_id:form.case_id,event_type:'discovery_form_submitted',
      summary:'El cliente envió las respuestas de un formulario de descubrimiento.',
      metadata:{form_id:form.id,form_version:version.version,submission_id:submission.id},
    })
    return send(res,200,{ok:true,status:'submitted',submittedAt,message:'Tus respuestas se enviaron correctamente.'})
  }
  return send(res,200,{ok:true,status:'draft',submissionId:submission.id,message:'Borrador guardado. Puedes volver más tarde usando este mismo enlace.'})
}
