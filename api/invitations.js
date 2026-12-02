import { createClient } from '@supabase/supabase-js'
import { createHash, randomBytes } from 'node:crypto'

const clean = (value, max = 160) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const hash = value => createHash('sha256').update(value).digest('hex')

function adminClient() {
  const url = clean(process.env.SUPABASE_URL, 300).replace(/\/$/, '')
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } })
}
function send(res, status, payload) { return res.status(status).json(payload) }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])) }

async function mail({to, subject, html, text, customId}) {
  if (!process.env.MAILJET_API_KEY || !process.env.MAILJET_SECRET_KEY || !process.env.CONTACT_FROM_EMAIL) return { ok:false, error:'Mailjet no configurado' }
  const match = String(process.env.CONTACT_FROM_EMAIL).match(/^\s*(.*?)\s*<([^<>]+)>\s*$/)
  const from = { Email: match ? match[2].trim() : String(process.env.CONTACT_FROM_EMAIL).trim(), Name: match ? match[1].replace(/^["']|["']$/g, '').trim() : 'Codexia Systems' }
  const credentials = Buffer.from(process.env.MAILJET_API_KEY + ':' + process.env.MAILJET_SECRET_KEY).toString('base64')
  try {
    const response = await fetch('https://api.mailjet.com/v3.1/send', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + credentials, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ Messages: [{ From: from, To: [{ Email: to }], Subject: subject, HTMLPart: html, TextPart: text, CustomID: customId }] }),
    })
    if (!response.ok) return { ok:false, error:'Mailjet HTTP '+response.status }
    const result = await response.json()
    const message=result?.Messages?.[0]
    return { ok:message?.Status==='success', messageId:message?.To?.[0]?.MessageID, messageUuid:message?.To?.[0]?.MessageUUID, error:message?.Status==='success'?null:'Mailjet no confirmó el envío' }
  } catch { return { ok:false, error:'Error de conexión con Mailjet' } }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Authorization')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { error: 'Método no permitido.' }) }
  let body
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}) } catch { return send(res, 400, { error: 'Solicitud no válida.' }) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'Solicitud no válida.' })
  const action = clean(body.action, 20)
  const admin = adminClient()
  if (!admin) return send(res, 503, { error: 'El servicio de invitaciones no está configurado.' })

  if (action === 'invite' || action === 'list') {
    const bearer = String(req.headers?.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1]
    if (!bearer) return send(res, 401, { error: 'Inicia sesión para administrar invitaciones.' })
    const { data: auth, error: authError } = await admin.auth.getUser(bearer)
    if (authError || !auth.user) return send(res, 401, { error: 'La sesión no es válida.' })
    const actor = auth.user
    const actorRole = actor.app_metadata?.role
    if (!['owner','admin'].includes(actorRole)) return send(res, 403, { error: 'No tienes permisos para administrar invitaciones.' })

    if (action === 'list') {
      const { data, error } = await admin.from('account_invitations')
        .select('id,email,display_name,role,status,created_at,expires_at,responded_at,email_status,email_attempted_at,email_event_at,email_detail')
        .order('created_at', { ascending: false }).limit(100)
      if (error) return send(res, 502, { error: 'No se pudieron cargar las invitaciones.' })
      return send(res, 200, { invitations: data || [] })
    }

    const email = clean(body.email, 160).toLowerCase()
    const displayName = clean(body.displayName, 100)
    const role = clean(body.role, 20)
    if (!emailPattern.test(email) || displayName.length < 2 || !['client','team','admin'].includes(role)) return send(res, 400, { error: 'Indica nombre, correo y rol válidos.' })
    if (role === 'admin' && actorRole !== 'owner') return send(res, 403, { error: 'Solo el propietario puede invitar administradores.' })
    const { data: existing } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
    if (existing?.users?.some(user => user.email?.toLowerCase() === email)) return send(res, 409, { error: 'Ya existe una cuenta con ese correo.' })
    const token = randomBytes(32).toString('hex')
    const origin = clean(process.env.PUBLIC_SITE_URL, 300).replace(/\/$/, '')
    if (!/^https:\/\//i.test(origin)) return send(res, 503, { error: 'Falta configurar PUBLIC_SITE_URL.' })
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    const { data: invitation, error: insertError } = await admin.from('account_invitations').insert({
      email, display_name: displayName, role, token_hash: hash(token), status: 'pending', created_by: actor.id, expires_at: expiresAt,
    }).select('id').single()
    if (insertError || !invitation) return send(res, 409, { error: insertError?.code === '23505' ? 'Ya existe una invitación pendiente para ese correo.' : 'No se pudo registrar la invitación.' })

    const acceptUrl = origin + '/invitacion?token=' + token + '&action=accept'
    const rejectUrl = origin + '/invitacion?token=' + token + '&action=reject'
    const name = escapeHtml(displayName)
    const roleLabel = role === 'admin' ? 'administrador' : role === 'team' ? 'miembro del equipo' : 'cliente'
    const purpose = role === 'client'
      ? 'Con tu cuenta podrás consultar tus proyectos, avances y documentos compartidos desde tu espacio privado.'
      : role === 'team'
        ? 'Con tu cuenta podrás colaborar en los proyectos y utilizar las herramientas internas que correspondan a tu función.'
        : 'Con este acceso podrás administrar usuarios, equipo y operaciones internas. Es un rol con permisos elevados.'
    const html = '<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#17221f;line-height:1.6"><h2>Invitación a Codexia Systems</h2><p>Hola ' + name + '.</p><p>Has recibido una invitación para incorporarte a Codexia Systems como <b>' + roleLabel + '</b>.</p><p>' + purpose + '</p><p><b>La cuenta no se creará ni tendrá acceso hasta que aceptes.</b></p><p><a href="' + acceptUrl + '" style="display:inline-block;background:#087b68;color:white;padding:12px 20px;border-radius:8px;text-decoration:none">Aceptar invitación</a></p><p>Si no deseas incorporarte, puedes <a href="' + rejectUrl + '">rechazar la invitación</a>.</p><p>Este enlace caduca en 7 días. Si no solicitaste esta invitación, ignora este correo.</p><p>Codexia Systems</p></div>'
    const text = 'Hola ' + displayName + '. Te invitaron a Codexia Systems como ' + roleLabel + '. ' + purpose + ' La cuenta solo se crea si aceptas. Aceptar: ' + acceptUrl + '\nRechazar: ' + rejectUrl + '\nEl enlace caduca en 7 días.'
    const customId = 'account-invitation:' + invitation.id
    const mailResult = await mail({ to: email, subject: 'Invitación a Codexia Systems', html, text, customId })
    await admin.from('account_invitations').update({ email_status: mailResult.ok ? 'sent' : 'failed', email_attempted_at: new Date().toISOString(), email_detail: mailResult.error, email_message_id: mailResult.messageId || null, email_message_uuid: mailResult.messageUuid || null, email_custom_id: customId }).eq('id', invitation.id)
    if (!mailResult.ok) {
      await admin.from('activity_log').insert({ actor_id: actor.id, entity_type: 'invitation', entity_id: invitation.id, action: 'email_failed', summary: 'Falló el envío de invitación a ' + email })
      return send(res, 502, { error: 'La invitación quedó registrada, pero el correo falló. Revisa su estado y reintenta desde el panel.' })
    }
    await admin.from('activity_log').insert({ actor_id: actor.id, entity_type: 'invitation', entity_id: invitation.id, action: 'invited', summary: 'Invitación enviada a ' + email + ' (' + role + ')' })
    return send(res, 201, { ok: true, message: 'Invitación enviada. La cuenta solo aparecerá cuando la persona la acepte.' })
  }

  if (action !== 'accept' && action !== 'reject') return send(res, 400, { error: 'Acción no válida.' })
  const token = clean(body.token, 100)
  if (!/^[a-f0-9]{64}$/.test(token)) return send(res, 400, { error: 'El enlace de invitación no es válido.' })
  const { data: invitation, error: lookupError } = await admin.from('account_invitations').select('*').eq('token_hash', hash(token)).eq('status','pending').maybeSingle()
  if (lookupError || !invitation) return send(res, 404, { error: 'La invitación ya fue utilizada, cancelada o no existe.' })
  if (new Date(invitation.expires_at).getTime() <= Date.now()) {
    await admin.from('account_invitations').update({ status: 'expired', responded_at: new Date().toISOString() }).eq('id', invitation.id)
    return send(res, 410, { error: 'La invitación ha caducado. Solicita una nueva al equipo.' })
  }

  const claimedTokenHash = invitation.token_hash
  const { data: claimed, error: claimError } = await admin.from('account_invitations').update({ status: 'processing', token_hash: hash(randomBytes(32).toString('hex')) }).eq('id', invitation.id).eq('status', 'pending').select('id').maybeSingle()
  if (claimError || !claimed) return send(res, 409, { error: 'Esta invitación ya está siendo procesada o fue respondida.' })
  const restorePending = async () => { await admin.from('account_invitations').update({ status: 'pending', token_hash: claimedTokenHash }).eq('id', invitation.id).eq('status', 'processing') }

  if (action === 'reject') {
    const { error } = await admin.from('account_invitations').update({ status: 'rejected', responded_at: new Date().toISOString() }).eq('id', invitation.id).eq('status','processing')
    if (error) { await restorePending(); return send(res, 502, { error: 'No se pudo registrar el rechazo.' }) }
    await admin.from('activity_log').insert({ actor_id: invitation.created_by, entity_type: 'invitation', entity_id: invitation.id, action: 'rejected', summary: 'La invitación de ' + invitation.email + ' fue rechazada.' })
    return send(res, 200, { ok: true, message: 'Has rechazado la invitación. No se creó ninguna cuenta.' })
  }

  const temporaryPassword = randomBytes(48).toString('base64url') + 'aA1!'
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: invitation.email, password: temporaryPassword, email_confirm: true,
    user_metadata: { full_name: invitation.display_name },
    app_metadata: { role: invitation.role },
  })
  if (createError || !created.user) { await restorePending(); return send(res, 502, { error: /already|registered|exists/i.test(createError?.message || '') ? 'Ya existe una cuenta con ese correo. Contacta con el equipo.' : 'No se pudo crear la cuenta.' }) }

  const { error: profileError } = await admin.from('profiles').upsert({
    id: created.user.id, email: invitation.email, display_name: invitation.display_name, role: invitation.role,
  }, { onConflict: 'id' })
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id)
    await restorePending()
    return send(res, 502, { error: 'No se pudo preparar el perfil. Inténtalo de nuevo.' })
  }

  if (invitation.role === 'client') {
    const { data: matchingContacts } = await admin.from('crm_contacts').select('id').ilike('email', invitation.email)
    const contactIds = (matchingContacts || []).map(row => row.id)
    if (contactIds.length) {
      const { data: acceptedQuotes } = await admin.from('crm_quotes').select('id').in('contact_id', contactIds).eq('status', 'accepted')
      const quoteIds = (acceptedQuotes || []).map(row => row.id)
      if (quoteIds.length) {
        const { error: projectLinkError } = await admin.from('projects').update({ client_id: created.user.id }).in('quote_id', quoteIds).is('client_id', null)
        if (projectLinkError) console.error('[invitations] Client account created but accepted quote projects could not be linked:', projectLinkError.code || 'unknown')
      }
    }
  }

  const origin = clean(process.env.PUBLIC_SITE_URL, 300).replace(/\/$/, '')
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: 'recovery', email: invitation.email, options: { redirectTo: origin + '/acceso?recuperar=1' },
  })
  const setupLink = linkData?.properties?.action_link
  if (linkError || !setupLink) {
    await admin.auth.admin.deleteUser(created.user.id)
    await restorePending()
    return send(res, 502, { error: 'La cuenta no pudo terminar de configurarse. Inténtalo de nuevo.' })
  }
  const setupHtml = '<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#17221f;line-height:1.6"><h2>Tu cuenta está preparada</h2><p>Hola ' + escapeHtml(invitation.display_name) + '.</p><p>Tu invitación fue aceptada y tu cuenta ya está preparada. Tu usuario es tu correo electrónico:</p><p><b>' + escapeHtml(invitation.email) + '</b></p><p>Para crear tu contraseña personal, abre este enlace seguro de un solo uso:</p><p><a href="' + setupLink + '">Crear mi contraseña y activar el acceso</a></p><p>No compartas este enlace. Después podrás cambiar tu contraseña desde tu cuenta y recuperar el acceso mediante tu correo.</p><p>Codexia Systems</p></div>'
  const setupText = 'Hola ' + invitation.display_name + '. Tu usuario es ' + invitation.email + '. Crea tu contraseña desde este enlace seguro de un solo uso: ' + setupLink + '. No compartas el enlace.'
  const sent = await mail({ to: invitation.email, subject: 'Tu acceso a Codexia Systems', html: setupHtml, text: setupText })
  if (!sent.ok) {
    await admin.auth.admin.deleteUser(created.user.id)
    await restorePending()
    return send(res, 502, { error: 'No se pudo enviar el correo de activación. La cuenta fue revertida; contacta con quien te invitó.' })
  }

  const { error: updateError } = await admin.from('account_invitations').update({
    status: 'accepted', accepted_user_id: created.user.id, responded_at: new Date().toISOString(), token_hash: hash(randomBytes(32).toString('hex')),
  }).eq('id', invitation.id).eq('status','processing')
  if (updateError) {
    await admin.auth.admin.deleteUser(created.user.id)
    await restorePending()
    return send(res, 502, { error: 'No se pudo cerrar el registro de invitación. La cuenta fue revertida.' })
  }
  await admin.from('activity_log').insert({ actor_id: invitation.created_by, entity_type: 'invitation', entity_id: invitation.id, action: 'accepted', summary: invitation.email + ' aceptó la invitación.' })
  return send(res, 200, { ok: true, message: 'Invitación aceptada. Revisa tu correo para crear tu contraseña y acceder.' })
}
