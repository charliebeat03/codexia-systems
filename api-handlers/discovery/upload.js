import { createClient } from '@supabase/supabase-js'
import { createHash, randomBytes } from 'node:crypto'

const clean = (value, max = 300) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const bucket = 'project-documents'
const maxBytes = 10 * 1024 * 1024
const allowedTypes = new Set(['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/zip'])
const send = (res, status, payload) => res.status(status).json(payload)
const hashToken = token => createHash('sha256').update(token).digest('hex')

function adminClient() {
  const url = clean(process.env.SUPABASE_URL, 300).replace(/\/$/, '')
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    if (new URL(url).protocol !== 'https:' && new URL(url).hostname !== 'localhost') return null
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } })
  } catch { return null }
}

async function resolveForm(db, token) {
  if (!/^[0-9a-f]{64}$/i.test(token)) return { error: 'El enlace no es válido.', status: 404 }
  const { data: link, error } = await db.from('discovery_form_links').select('id,form_version_id,recipient_email,expires_at,revoked_at').eq('token_hash', hashToken(token)).maybeSingle()
  if (error || !link) return { error: 'No se encontró el formulario o el enlace ya no es válido.', status: 404 }
  if (link.revoked_at) return { error: 'Este enlace fue revocado.', status: 410 }
  if (new Date(link.expires_at).getTime() <= Date.now()) return { error: 'Este enlace ha caducado.', status: 410 }
  const { data: version, error: versionError } = await db.from('discovery_form_versions').select('id,form_id,schema').eq('id', link.form_version_id).maybeSingle()
  if (versionError || !version) return { error: 'No se pudo cargar el formulario.', status: 404 }
  const { data: form, error: formError } = await db.from('discovery_forms').select('id,case_id,status').eq('id', version.form_id).maybeSingle()
  if (formError || !form || ['revoked','completed'].includes(form.status)) return { error: 'Este formulario ya no está disponible.', status: 410 }
  return { link, version, form }
}

function findQuestion(schema, questionId) {
  return (schema?.sections || []).flatMap(section => section.questions || []).find(question => question.id === questionId)
}

function safeExtension(name, mime) {
  const allowedByType = { 'application/pdf':['pdf'], 'image/jpeg':['jpg','jpeg'], 'image/png':['png'], 'image/webp':['webp'], 'text/plain':['txt'], 'application/zip':['zip'] }
  const extension = String(name).split('.').pop()?.toLowerCase()
  const compatible = allowedByType[mime] || []
  return compatible.includes(extension) ? extension : (String(name).includes('.') ? null : compatible[0] || null)
}

function validFileSignature(buffer, mime) {
  if (mime === 'application/pdf') return buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))
  if (mime === 'image/jpeg') return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  if (mime === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
  if (mime === 'image/webp') return buffer.length >= 12 && buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP'
  if (mime === 'application/zip') return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && [0x03,0x05,0x07].includes(buffer[2]) && [0x04,0x06,0x08].includes(buffer[3])
  if (mime === 'text/plain') {
    try { const value = new TextDecoder('utf-8',{fatal:true}).decode(buffer); return !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) }
    catch { return false }
  }
  return false
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return send(res, 405, { error: 'Método no permitido.' })
  }
  let body
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {})
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 12000) return send(res, 413, { error: 'Solicitud demasiado grande.' })
  } catch { return send(res, 400, { error: 'Solicitud no válida.' }) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'Solicitud no válida.' })
  const db = adminClient()
  if (!db) return send(res, 503, { error: 'El servicio de archivos no está configurado.' })
  const token = clean(body.token, 64)
  const resolved = await resolveForm(db, token)
  if (resolved.error) return send(res, resolved.status, { error: resolved.error })
  const { link, version, form } = resolved
  const action = clean(body.action, 20)
  const questionId = clean(body.questionId, 120)
  const question = findQuestion(version.schema, questionId)
  if (!question || question.type !== 'file') return send(res, 400, { error: 'La pregunta no admite archivos.' })

  let submissionId = clean(body.submissionId, 64)
  if (submissionId && !uuid.test(submissionId)) return send(res, 400, { error: 'Respuesta no válida.' })
  if (!submissionId) {
    const { data: existing, error } = await db.from('discovery_submissions').select('id,status').eq('form_link_id', link.id).maybeSingle()
    if (error) return send(res, 502, { error: 'No se pudo recuperar el borrador.' })
    if (existing?.status === 'submitted') return send(res, 409, { error: 'Este formulario ya fue enviado.' })
    if (existing) submissionId = existing.id
    else {
      const { data: created, error: createError } = await db.from('discovery_submissions').insert({
        form_link_id: link.id, case_id: form.case_id, status: 'draft', respondent_email: link.recipient_email,
      }).select('id').single()
      if (createError || !created) return send(res, 502, { error: 'No se pudo preparar el borrador para adjuntar archivos.' })
      submissionId = created.id
    }
  }
  const { data: submission, error: submissionError } = await db.from('discovery_submissions').select('id,status').eq('id', submissionId).eq('form_link_id', link.id).maybeSingle()
  if (submissionError || !submission) return send(res, 404, { error: 'No se encontró el borrador de este enlace.' })
  if (submission.status !== 'draft') return send(res, 409, { error: 'Las respuestas ya fueron enviadas y no se pueden modificar.' })

  if (action === 'prepare') {
    const fileName = clean(body.fileName, 180)
    const contentType = clean(body.contentType, 100).toLowerCase()
    const fileSize = Number(body.fileSize)
    if (!fileName || !allowedTypes.has(contentType) || !Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > maxBytes) {
      return send(res, 422, { error: 'Archivo no permitido. Usa PDF, JPG, PNG, WEBP, TXT o ZIP de hasta 10 MB.' })
    }
    const extension = safeExtension(fileName, contentType)
    if (!extension) return send(res, 422, { error: 'La extensión del archivo no coincide con un formato permitido.' })
    const { data: answerRow, error: answerError } = await db.from('discovery_answers').select('answer').eq('submission_id', submissionId).eq('question_id', questionId).maybeSingle()
    if (answerError) return send(res, 502, { error: 'No se pudo comprobar la cantidad de archivos.' })
    const current = Array.isArray(answerRow?.answer) ? answerRow.answer : []
    if (current.length >= 5) return send(res, 422, { error: 'Puedes adjuntar como máximo cinco archivos por pregunta.' })
    const objectName = randomBytes(18).toString('hex') + '.' + extension
    const path = form.case_id + '/' + submissionId + '/' + objectName
    const { data: signed, error: signedError } = await db.storage.from(bucket).createSignedUploadUrl(path, { upsert: false })
    if (signedError || !signed?.token) return send(res, 502, { error: 'No se pudo preparar la carga segura.' })
    return send(res, 200, { ok: true, submissionId, path, uploadToken: signed.token, bucket, fileName, contentType, fileSize })
  }

  if (action === 'finalize') {
    const path = clean(body.path, 500)
    const fileName = clean(body.fileName, 180)
    const contentType = clean(body.contentType, 100).toLowerCase()
    const fileSize = Number(body.fileSize)
    const prefix = form.case_id + '/' + submissionId + '/'
    if (!path.startsWith(prefix) || path.slice(prefix.length).includes('/') || !/^[a-f0-9]{36}\.(pdf|jpg|jpeg|png|webp|txt|zip)$/i.test(path.slice(prefix.length))) {
      return send(res, 400, { error: 'La ruta del archivo no es válida.' })
    }
    if (!fileName || !allowedTypes.has(contentType) || safeExtension(fileName,contentType)!==path.slice(path.lastIndexOf('.')+1).toLowerCase() || !Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > maxBytes) {
      return send(res, 422, { error: 'Los datos del archivo no son válidos o su extensión no coincide con el tipo.' })
    }
    const folder = path.slice(0, path.lastIndexOf('/'))
    const objectName = path.slice(path.lastIndexOf('/') + 1)
    const { data: objects, error: listError } = await db.storage.from(bucket).list(folder, { search: objectName, limit: 10 })
    const object = (objects || []).find(item => item.name === objectName)
    if (listError || !object?.id) return send(res, 409, { error: 'La carga no se ha completado. Inténtalo de nuevo.' })
    const actualSize = Number(object.metadata?.size)
    const actualType = String(object.metadata?.mimetype || object.metadata?.contentType || '')
    if (!Number.isSafeInteger(actualSize) || actualSize !== fileSize || actualSize > maxBytes || (actualType && actualType !== contentType)) {
      await db.storage.from(bucket).remove([path])
      return send(res, 422, { error: 'El archivo recibido no coincide con los datos declarados.' })
    }
    const { data: fileBlob, error: downloadError } = await db.storage.from(bucket).download(path)
    if (downloadError || !fileBlob) return send(res, 502, { error: 'No se pudo verificar el archivo subido.' })
    const fileBuffer = Buffer.from(await fileBlob.arrayBuffer())
    if (fileBuffer.length !== actualSize || !validFileSignature(fileBuffer, contentType)) {
      await db.storage.from(bucket).remove([path])
      return send(res, 422, { error: 'El contenido del archivo no coincide con su formato declarado.' })
    }
    const { data: answerRow, error: answerError } = await db.from('discovery_answers').select('answer').eq('submission_id', submissionId).eq('question_id', questionId).maybeSingle()
    if (answerError) return send(res, 502, { error: 'No se pudo recuperar la lista de archivos.' })
    const current = Array.isArray(answerRow?.answer) ? answerRow.answer : []
    if (current.length >= 5) {
      await db.storage.from(bucket).remove([path])
      return send(res, 422, { error: 'Puedes adjuntar como máximo cinco archivos por pregunta.' })
    }
    const { data: document, error: documentError } = await db.from('work_case_documents').insert({
      case_id: form.case_id, submission_id: submissionId, uploaded_by: null,
      storage_path: path, file_name: fileName, content_type: contentType,
      file_size: actualSize, visibility: 'internal',
    }).select('id,file_name,content_type,file_size').single()
    if (documentError || !document) {
      await db.storage.from(bucket).remove([path])
      return send(res, 502, { error: 'El archivo se subió, pero no se pudo asociar al expediente.' })
    }
    const next = [...current, { id: document.id, name: document.file_name, contentType: document.content_type, size: document.file_size }]
    const { error: saveError } = await db.from('discovery_answers').upsert({
      submission_id: submissionId, question_id: questionId, answer: next, updated_at: new Date().toISOString(),
    }, { onConflict: 'submission_id,question_id' })
    if (saveError) {
      await db.from('work_case_documents').delete().eq('id', document.id)
      await db.storage.from(bucket).remove([path])
      return send(res, 502, { error: 'No se pudo guardar la referencia del archivo. Se revirtió la carga.' })
    }
    return send(res, 200, { ok: true, submissionId, document: next[next.length - 1] })
  }

  return send(res, 400, { error: 'Acción no válida.' })
}
