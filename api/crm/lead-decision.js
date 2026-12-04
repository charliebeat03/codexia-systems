import { Buffer } from 'node:buffer'
import { createClient } from '@supabase/supabase-js'

const clean = (value, max = 2000) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)
const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
}
function getAdminClient() {
  const url = clean(process.env.SUPABASE_URL, 300).replace(/\/$/, '')
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') return null
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } })
  } catch { return null }
}

async function sendDecisionEmail({ lead, type, reason }) {
  const sender = clean(process.env.CONTACT_FROM_EMAIL, 240)
  const match = sender.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/)
  const fromEmail = match ? match[2].trim() : sender
  if (!process.env.MAILJET_API_KEY || !process.env.MAILJET_SECRET_KEY || !emailPattern.test(fromEmail) || !emailPattern.test(String(lead.email || ''))) {
    return { sent: false, error: 'Mailjet, remitente o correo del cliente no configurado correctamente.' }
  }

  const templates = {
    reject: {
      subject: 'Actualización sobre tu solicitud · Codexia Systems',
      heading: 'Actualización de tu solicitud',
      intro: 'Gracias por contactar con Codexia Systems y compartir tu proyecto con nosotros. Después de revisar la información recibida, lamentamos informarte que no podremos aceptar esta solicitud en las condiciones actuales.',
      label: 'Motivo',
      closing: 'Si deseas aclarar algún punto o explorar una alternativa, puedes responder a este correo.',
      accent: '#d45b68',
      customId: lead.id,
    },
    accept: {
      subject: 'Tu solicitud ha sido aceptada · Codexia Systems',
      heading: '¡Hemos aceptado tu solicitud!',
      intro: 'Nos alegra informarte que, después de revisar la información de tu proyecto, hemos aceptado tu solicitud. Nuestro equipo dará seguimiento y se pondrá en contacto contigo para coordinar los próximos pasos, aclarar el alcance y definir los detalles del trabajo.',
      label: '',
      closing: 'Esta confirmación comunica la aceptación de tu solicitud y el inicio de la coordinación. Los entregables, plazos y condiciones finales se concretarán por escrito antes de comenzar el trabajo.',
      accent: '#159b82',
      customId: 'lead-acceptance:' + lead.id,
    },
    revoke: {
      subject: 'Corrección importante sobre tu solicitud · Codexia Systems',
      heading: 'Corrección sobre la aceptación de tu solicitud',
      intro: 'Debemos corregir una comunicación anterior: tu solicitud fue marcada como aceptada por error. Hemos anulado esa aceptación y lamentamos la confusión ocasionada.',
      label: 'Motivo de la corrección',
      closing: 'Si necesitas alguna aclaración, puedes responder directamente a este correo.',
      accent: '#d28a36',
      customId: 'lead-reversal:' + lead.id,
    },
    cancel: {
      subject: 'Actualización sobre tu proyecto · Codexia Systems',
      heading: 'Actualización del estado de tu proyecto',
      intro: 'Te informamos que el proceso asociado a la solicitud previamente aceptada ha sido cancelado. Lamentamos cualquier inconveniente y agradecemos tu comprensión.',
      label: 'Motivo de la cancelación',
      closing: 'Si necesitas aclarar algún punto, puedes responder directamente a este correo.',
      accent: '#d28a36',
      customId: 'lead-reversal:' + lead.id,
    },
  }
  const template = templates[type]
  const name = escapeHtml(clean(lead.name, 160))
  const reasonBlock = template.label
    ? '<div style="padding:15px 17px;border-left:3px solid ' + template.accent + ';background:#f8fafc;border-radius:8px"><b>' + template.label + ':</b><p style="white-space:pre-wrap;margin:8px 0 0">' + escapeHtml(reason) + '</p></div>'
    : ''
  const html = '<div style="font-family:Arial,sans-serif;line-height:1.7;color:#263447;max-width:640px;margin:auto"><div style="padding:24px 26px;background:#0d1930;color:#eef5ff;border-radius:14px 14px 0 0"><div style="font-size:12px;letter-spacing:2px;color:#7ee6f7;font-weight:700">CODEXIA SYSTEMS</div><h1 style="font-size:23px;margin:12px 0 0">' + template.heading + '</h1></div><div style="padding:25px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 14px 14px"><p>Hola ' + name + ',</p><p>' + template.intro + '</p>' + reasonBlock + '<p>' + template.closing + '</p><p>Saludos,<br><b>Equipo de Codexia Systems</b><br>Transformamos Procesos en Soluciones.</p><hr style="border:0;border-top:1px solid #e5eaf0"><small style="color:#748196">Comunicación oficial de Codexia Systems</small></div></div>'
  const textReason = template.label ? '\n\n' + template.label + ': ' + reason : ''
  const textBody = 'Hola ' + clean(lead.name, 160) + ',\n\n' + template.intro + textReason + '\n\n' + template.closing + '\n\nSaludos,\nEquipo de Codexia Systems\nTransformamos Procesos en Soluciones.'
  const credentials = Buffer.from(process.env.MAILJET_API_KEY + ':' + process.env.MAILJET_SECRET_KEY).toString('base64')
  try {
    const response = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + credentials, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ Messages: [{
        From: { Email: fromEmail, Name: 'Contact · Codexia Systems' },
        To: [{ Email: lead.email, Name: lead.name }],
        CustomID: template.customId,
        ReplyTo: { Email: fromEmail, Name: 'Contact · Codexia Systems' },
        Subject: template.subject,
        TextPart: textBody,
        HTMLPart: html,
      }] }),
      signal: AbortSignal.timeout(15000),
    })
    const raw = await response.text()
    let result = null
    try { result = raw ? JSON.parse(raw) : null } catch { result = null }
    if (!response.ok) {
      const providerError = result?.Messages?.[0]?.Errors?.map(item => clean(item?.ErrorMessage || item?.ErrorIdentifier || item?.StatusCode || '', 240)).filter(Boolean).join(' | ')
        || clean(result?.ErrorMessage || result?.message || raw, 300)
      console.error('[crm-lead-decision] Mailjet rejected message:', JSON.stringify({ httpStatus: response.status, providerError: providerError || 'No response details' }))
      return { sent: false, error: 'Mailjet rechazó el mensaje (HTTP ' + response.status + '). ' + (providerError || 'Revisa el remitente, destinatario y la actividad de Mailjet.') }
    }
    const message = result?.Messages?.[0]
    if (message?.Status !== 'success') {
      const providerError = message?.Errors?.map(item => clean(item?.ErrorMessage || item?.ErrorIdentifier || '', 240)).filter(Boolean).join(' | ')
      return { sent: false, error: 'Mailjet no aceptó el mensaje. ' + (providerError || 'Consulta la actividad de Mailjet.') }
    }
    const recipient = message?.To?.[0] || {}
    return {
      sent: true,
      messageUuid: clean(recipient.MessageUUID || '', 100) || null,
      messageId: recipient.MessageID == null ? null : String(recipient.MessageID),
      delivery: 'accepted_by_provider',
    }
  } catch (error) {
    const detail = error instanceof Error ? error.name : 'UnknownError'
    console.error('[crm-lead-decision] Mailjet connection failed:', detail)
    return { sent: false, error: 'No se pudo conectar con Mailjet (' + detail + ').' }
  }
}

function emailColumns(type, email) {
  const prefix = type === 'reject' ? 'rejection' : type === 'accept' ? 'acceptance' : 'reversal'
  return {
    [prefix + '_email_sent_at']: email.sent ? new Date().toISOString() : undefined,
    [prefix + '_email_message_uuid']: email.sent ? email.messageUuid : undefined,
    [prefix + '_email_message_id']: email.sent ? email.messageId : undefined,
    [prefix + '_email_delivery_status']: email.sent ? 'accepted_by_mailjet' : undefined,
    [prefix + '_email_event_at']: email.sent ? null : undefined,
    [prefix + '_email_delivery_detail']: email.sent ? null : undefined,
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Authorization')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Método no permitido.' }) }
  const token = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return res.status(401).json({ error: 'Debes iniciar sesión.' })
  const admin = getAdminClient()
  if (!admin) return res.status(503).json({ error: 'El servicio CRM no está configurado.' })
  const { data: authData, error: authError } = await admin.auth.getUser(token)
  if (authError || !authData.user) return res.status(401).json({ error: 'La sesión no es válida o ha caducado.' })
  const { data: actorProfile, error: actorProfileError } = await admin.from('profiles').select('is_active').eq('id', authData.user.id).maybeSingle()
  if (actorProfileError || actorProfile?.is_active !== true) return res.status(403).json({ error: 'La cuenta no está activa.' })
  const role = authData.user.app_metadata?.role
  if (role !== 'owner' && role !== 'admin') return res.status(403).json({ error: 'Solo el propietario o un administrador puede gestionar el ciclo de vida de las solicitudes.' })

  let body
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}) } catch { return res.status(400).json({ error: 'Solicitud no válida.' }) }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body), 'utf8') > 5 * 1024) return res.status(400).json({ error: 'Solicitud no válida.' })
  const leadId = clean(body.leadId, 64)
  const action = clean(body.action, 30)
  const reason = clean(body.reason, 1200)
  const phone = clean(body.phone, 40)
  if (body.phone != null && phone && (!/^[+0-9().\\-\\s]+$/.test(phone) || phone.replace(/\\D/g,'').length < 5 || phone.replace(/\\D/g,'').length > 20)) return res.status(400).json({ error: 'El teléfono debe contener entre 5 y 20 dígitos y solo caracteres habituales de un número telefónico.' })
  const actions = ['approve','reject','notify','revoke_acceptance','cancel','resend_acceptance','resend_reversal']
  if (!uuidPattern.test(leadId) || !actions.includes(action)) return res.status(400).json({ error: 'Indica una solicitud y una acción válidas.' })
  if (['reject','revoke_acceptance','cancel'].includes(action) && reason.length < 8) return res.status(400).json({ error: 'Indica un motivo de al menos 8 caracteres.' })

  const { data: lead, error: leadError } = await admin.from('leads')
    .select('id,name,email,service,status,organization,budget,timing,details,features,contact_id,contact_created_by_acceptance,rejection_reason,rejection_email_sent_at,rejection_email_delivery_status,acceptance_email_sent_at,acceptance_email_delivery_status,reversal_email_sent_at,reversal_email_delivery_status')
    .eq('id', leadId).maybeSingle()
  if (leadError || !lead) return res.status(404).json({ error: 'No se encontró la solicitud.' })
  if (!emailPattern.test(String(lead.email || ''))) return res.status(422).json({ error: 'La solicitud no tiene un correo válido. No se modificó para evitar dejar al cliente sin notificación.' })

  const resendMap = {
    notify: { type: 'reject', allowed: lead.status === 'rejected', sentAt: lead.rejection_email_sent_at, delivery: lead.rejection_email_delivery_status, action: 'resend_rejection' },
    resend_acceptance: { type: 'accept', allowed: lead.status === 'accepted', sentAt: lead.acceptance_email_sent_at, delivery: lead.acceptance_email_delivery_status, action: 'resend_acceptance' },
    resend_reversal: { type: lead.status === 'cancelled' ? 'cancel' : 'revoke', allowed: ['acceptance_revoked','cancelled'].includes(lead.status), sentAt: lead.reversal_email_sent_at, delivery: lead.reversal_email_delivery_status, action: 'resend_reversal' },
  }
  let emailType
  let historyAction = action
  let nextStatus = lead.status
  let decisionReason = reason
  let decisionHistoryId = null
  let resultingContactId = lead.contact_id

  if (resendMap[action]) {
    const retry = resendMap[action]
    if (!retry.allowed) return res.status(409).json({ error: 'El estado actual de la solicitud no permite reenviar este correo.' })
    if (retry.sentAt && !['bounced','blocked','spam','deferred'].includes(retry.delivery || '')) {
      return res.status(409).json({ error: 'Mailjet ya aceptó este correo. Solo se permite reintentar si el envío falló o fue rechazado por el servidor destinatario.' })
    }
    emailType = retry.type
    historyAction = retry.action
    decisionReason = action === 'notify' ? clean(lead.rejection_reason,1200) : action === 'resend_reversal' ? 'Reenvío de notificación de anulación o cancelación.' : ''
    if (action === 'resend_reversal') {
      const { data: priorDecision } = await admin.from('crm_lead_status_history').select('reason,action').eq('lead_id', lead.id).in('action', ['revoke_acceptance','cancel']).order('created_at',{ascending:false}).limit(1).maybeSingle()
      if (priorDecision?.reason) decisionReason = priorDecision.reason
    }
  } else {
    const { data: applied, error: applyError } = await admin.rpc('crm_apply_lead_decision', {
      p_lead_id: lead.id,
      p_action: action,
      p_reason: reason || null,
      p_actor_id: authData.user.id,
    })
    if (applyError) {
      const code = applyError.message || ''
      if (code.includes('LEAD_NOT_FOUND')) return res.status(404).json({ error: 'No se encontró la solicitud.' })
      if (code.includes('STATUS_CONFLICT')) return res.status(409).json({ error: 'La solicitud cambió de estado. Actualiza el CRM e inténtalo de nuevo.' })
      if (code.includes('REASON_REQUIRED')) return res.status(400).json({ error: 'El motivo debe contener al menos 8 caracteres.' })
      console.error('[crm-lead-decision] Could not apply decision:', applyError.code || 'unknown')
      return res.status(500).json({ error: 'No se pudo guardar la decisión. ' + clean(applyError.message,240) })
    }
    nextStatus = applied?.status || lead.status
    decisionHistoryId = applied?.history_id || null
    resultingContactId = applied?.contact_id || null
    emailType = action === 'approve' ? 'accept' : action === 'reject' ? 'reject' : action === 'revoke_acceptance' ? 'revoke' : 'cancel'
  }

  const email = await sendDecisionEmail({ lead, type: emailType, reason: decisionReason })
  const columns = emailColumns(emailType, email)
  const definedColumns = Object.fromEntries(Object.entries(columns).filter(([,value]) => value !== undefined))
  if (email.sent) {
    const { error: stampError } = await admin.from('leads').update(definedColumns).eq('id', lead.id)
    if (stampError) console.error('[crm-lead-decision] Email accepted but tracking could not be saved:', stampError.code || 'unknown')
  }

  if (resendMap[action]) {
    const { error: historyError } = await admin.from('crm_lead_status_history').insert({
      lead_id: lead.id, from_status: lead.status, to_status: lead.status,
      action: historyAction, reason: decisionReason || null, actor_id: authData.user.id,
      contact_id: lead.contact_id, email_status: email.sent ? 'accepted_by_mailjet' : 'failed',
      email_message_uuid: email.messageUuid || null, email_message_id: email.messageId || null,
    })
    if (historyError) console.error('[crm-lead-decision] Could not log resend:', historyError.code || 'unknown')
  } else if (decisionHistoryId) {
    const { error: historyError } = await admin.from('crm_lead_status_history').update({
      email_status: email.sent ? 'accepted_by_mailjet' : 'failed',
      email_message_uuid: email.messageUuid || null,
      email_message_id: email.messageId || null,
    }).eq('id', decisionHistoryId)
    if (historyError) console.error('[crm-lead-decision] Could not update decision history:', historyError.code || 'unknown')
  }

  const summary = {
    approve: 'Solicitud aceptada.',
    reject: 'Solicitud rechazada.',
    revoke_acceptance: 'Aceptación anulada.',
    cancel: 'Solicitud aceptada y posteriormente cancelada.',
    notify: 'Correo de rechazo reenviado.',
    resend_acceptance: 'Correo de aceptación reenviado.',
    resend_reversal: 'Correo de actualización reenviado.',
  }[action]
  return res.status(200).json({
    ok: true,
    status: nextStatus,
    contactId: action === 'approve' ? resultingContactId : undefined,
    emailSent: email.sent,
    deliveryStatus: email.sent ? 'accepted_by_provider' : 'failed',
    message: email.sent ? summary + ' Mailjet aceptó el correo para su envío.' : summary + ' No se pudo enviar el correo: ' + (email.error || 'error desconocido'),
    emailError: email.sent ? null : email.error,
    messageUuid: email.messageUuid || null,
    messageId: email.messageId || null,
  })
}
