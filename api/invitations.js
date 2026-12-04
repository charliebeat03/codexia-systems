import { createClient } from '@supabase/supabase-js'
import { createHash, randomBytes } from 'node:crypto'

const clean = (value, max = 500) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
const escapeLike = value => String(value ?? '').replace(/[\\%_]/g, character => '\\' + character)
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const hash = value => createHash('sha256').update(value).digest('hex')
const tokenPattern = /^[a-f0-9]{64}$/

function adminClient() {
  const url = clean(process.env.SUPABASE_URL, 300).replace(/\/$/, '')
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try { return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } }) }
  catch { return null }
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
      method:'POST', headers:{ Authorization:'Basic '+credentials, 'Content-Type':'application/json', accept:'application/json' },
      body:JSON.stringify({ Messages:[{ From:from, To:[{Email:to}], Subject:subject, HTMLPart:html, TextPart:text, CustomID:customId }] }),
      signal:AbortSignal.timeout(15000),
    })
    const result = await response.json().catch(()=>null)
    const message = result?.Messages?.[0]
    return { ok:response.ok && message?.Status==='success', messageId:message?.To?.[0]?.MessageID, messageUuid:message?.To?.[0]?.MessageUUID, error:response.ok?null:'Mailjet HTTP '+response.status }
  } catch { return { ok:false, error:'Error de conexión con Mailjet' } }
}

async function findAuthUser(admin, email) {
  for (let page=1; page<=20; page++) {
    const {data,error}=await admin.auth.admin.listUsers({page,perPage:1000})
    if(error) throw error
    const users=data?.users||[]
    const match=users.find(user=>(user.email||'').toLowerCase()===email)
    if(match) return match
    if(users.length<1000) return null
  }
  throw new Error('No se pudo completar la comprobación de cuentas existentes.')
}


async function linkAcceptedProjects(admin, email, userId) {
  const emailPattern = String(email).replace(/[\\%_]/g, character => '\\' + character)
  const { data: contacts, error: contactsError } = await admin.from('crm_contacts').select('id').ilike('email', emailPattern)
  if (contactsError) return { quoteIds: [], error: contactsError }
  const contactIds = (contacts || []).map(item => item.id)
  if (!contactIds.length) return { quoteIds: [], error: null }
  const { data: acceptedQuotes, error: quotesError } = await admin.from('crm_quotes').select('id').in('contact_id', contactIds).eq('status', 'accepted')
  if (quotesError) return { quoteIds: [], error: quotesError }
  const quoteIds = (acceptedQuotes || []).map(item => item.id)
  if (!quoteIds.length) return { quoteIds: [], error: null }
  const { error: linkError } = await admin.from('projects').update({ client_id: userId }).in('quote_id', quoteIds).is('client_id', null)
  return { quoteIds, error: linkError || null }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Vary','Authorization')
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{error:'Método no permitido.'})}
  let body
  try { body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{}) } catch { return send(res,400,{error:'Solicitud no válida.'}) }
  if(!body || typeof body!=='object' || Array.isArray(body)) return send(res,400,{error:'Solicitud no válida.'})
  const action=clean(body.action,20)
  const admin=adminClient()
  if(!admin) return send(res,503,{error:'El servicio de invitaciones no está configurado.'})

  if(['invite','list'].includes(action)){
    const bearer=String(req.headers?.authorization||'').match(/^Bearer\s+(.+)$/i)?.[1]
    if(!bearer) return send(res,401,{error:'Inicia sesión para administrar invitaciones.'})
    const {data:auth,error:authError}=await admin.auth.getUser(bearer)
    if(authError||!auth.user) return send(res,401,{error:'La sesión no es válida.'})
    const actor=auth.user, actorRole=actor.app_metadata?.role
    const {data:actorProfile,error:actorProfileError}=await admin.from('profiles').select('is_active').eq('id',actor.id).maybeSingle()
    if(actorProfileError||actorProfile?.is_active!==true) return send(res,403,{error:'La cuenta no está activa.'})
    if(!['owner','admin'].includes(actorRole)) return send(res,403,{error:'No tienes permisos para administrar invitaciones.'})
    if(action==='list'){
      const {data,error}=await admin.from('account_invitations').select('id,email,display_name,role,status,created_at,expires_at,responded_at,email_status,email_attempted_at,email_event_at,email_detail').order('created_at',{ascending:false}).limit(100)
      if(error) return send(res,502,{error:'No se pudieron cargar las invitaciones.'})
      return send(res,200,{invitations:data||[]})
    }
    const email=clean(body.email,160).toLowerCase(), displayName=clean(body.displayName,100), role=clean(body.role,20)
    if(!emailPattern.test(email)||displayName.length<2||!['client','team','admin'].includes(role)) return send(res,400,{error:'Indica nombre, correo y rol válidos.'})
    if(role==='admin'&&actorRole!=='owner') return send(res,403,{error:'Solo el propietario puede invitar administradores.'})
    const {data:profile}=await admin.from('profiles').select('id').ilike('email', escapeLike(email)).maybeSingle()
    if(profile) return send(res,409,{error:'Ya existe un perfil asociado a ese correo.'})

    const {data:oldInvites,error:oldError}=await admin.from('account_invitations').select('id,status,expires_at,processing_started_at,display_name,role').ilike('email', escapeLike(email)).in('status',['pending','processing'])
    if(oldError) return send(res,502,{error:'No se pudieron revisar las invitaciones anteriores.'})
    const now=new Date()
    for(const old of oldInvites||[]){
      if(old.status==='processing') {
        const started=old.processing_started_at ? new Date(old.processing_started_at).getTime() : 0
        if(started && Date.now()-started < 15*60*1000) return send(res,409,{error:'Ya se está procesando una respuesta para este correo. Espera unos minutos y vuelve a intentarlo.'})
        let acceptedUser=null
        try { acceptedUser=await findAuthUser(admin,email) } catch { return send(res,503,{error:'No se pudo recuperar una invitación interrumpida. Inténtalo más tarde.'}) }
        if(acceptedUser?.app_metadata?.invitation_id===old.id) {
          const {error:profileRecoveryError}=await admin.from('profiles').upsert({id:acceptedUser.id,email,display_name:old.display_name,role:old.role},{onConflict:'id'})
          if(profileRecoveryError) return send(res,502,{error:'Se encontró una cuenta creada durante una invitación interrumpida, pero no se pudo recuperar su perfil. Contacta con el propietario.'})
          if(old.role==='client'){
            const linked=await linkAcceptedProjects(admin,email,acceptedUser.id)
            if(linked.error) return send(res,502,{error:'Se recuperó la cuenta, pero no se pudieron vincular los proyectos aceptados. La invitación seguirá pendiente de recuperación.'})
          }
          const {error:acceptRecoveryError}=await admin.from('account_invitations').update({status:'accepted',accepted_user_id:acceptedUser.id,responded_at:now.toISOString()}).eq('id',old.id).eq('status','processing')
          if(acceptRecoveryError) return send(res,502,{error:'La cuenta existe, pero no se pudo finalizar su invitación interrumpida. Contacta con el propietario.'})
          continue
        }
        const {error:staleError}=await admin.from('account_invitations').update({status:'expired',responded_at:now.toISOString(),token_hash:hash(randomBytes(32).toString('hex'))}).eq('id',old.id).eq('status','processing')
        if(staleError) return send(res,409,{error:'No se pudo cerrar una invitación interrumpida. No se creó una nueva.'})
        continue
      }
      const nextStatus=new Date(old.expires_at).getTime()<=now.getTime()?'expired':'revoked'
      const {error}=await admin.from('account_invitations').update({status:nextStatus,responded_at:now.toISOString(),token_hash:hash(randomBytes(32).toString('hex'))}).eq('id',old.id).eq('status','pending')
      if(error) return send(res,409,{error:'No se pudo invalidar una invitación anterior. No se creó una nueva.'})
    }

    let existingUser
    try { existingUser=await findAuthUser(admin,email) } catch { return send(res,503,{error:'No se pudo comprobar si ya existe una cuenta para ese correo.'}) }
    if(existingUser) return send(res,409,{error:'Ya existe una cuenta de acceso con ese correo. Cambia su rol desde Usuarios o solicita la baja antes de invitarlo nuevamente.'})

    const token=randomBytes(32).toString('hex'), origin=clean(process.env.PUBLIC_SITE_URL,300).replace(/\/$/,'')
    if(!/^https:\/\//i.test(origin)) return send(res,503,{error:'Falta configurar PUBLIC_SITE_URL.'})
    const expiresAt=new Date(Date.now()+7*86400000).toISOString()
    const {data:invitation,error:insertError}=await admin.from('account_invitations').insert({email,display_name:displayName,role,token_hash:hash(token),status:'pending',created_by:actor.id,expires_at:expiresAt}).select('id').single()
    if(insertError||!invitation) return send(res,409,{error:insertError?.code==='23505'?'Ya existe una invitación que se está procesando para ese correo.':'No se pudo registrar la invitación.'})
    const acceptUrl=origin+'/invitacion?token='+token+'&action=accept', rejectUrl=origin+'/invitacion?token='+token+'&action=reject'
    const roleLabel=role==='admin'?'administrador':role==='team'?'miembro del equipo':'cliente'
    const purpose=role==='client'?'Podrás consultar tus proyectos, avances y documentos compartidos desde tu espacio privado.':role==='team'?'Podrás colaborar en proyectos y utilizar las herramientas internas que correspondan a tu función.':'Podrás administrar usuarios, equipo y operaciones internas.'
    const name=escapeHtml(displayName)
    const html='<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#17221f;line-height:1.6"><h2>Invitación a Codexia Systems</h2><p>Hola '+name+'.</p><p>Has recibido una invitación para incorporarte como <b>'+roleLabel+'</b>.</p><p>'+purpose+'</p><p>La cuenta se creará únicamente cuando aceptes y configures tu contraseña en esta misma invitación.</p><p><a href="'+acceptUrl+'">Aceptar invitación</a></p><p>Si no deseas incorporarte, puedes <a href="'+rejectUrl+'">rechazar la invitación</a>.</p><p>Este enlace caduca en siete días.</p><p>Codexia Systems</p></div>'
    const text='Hola '+displayName+'. Te invitaron a Codexia Systems como '+roleLabel+'. '+purpose+' Configura tu contraseña al aceptar: '+acceptUrl+'\nRechazar: '+rejectUrl+'\nEl enlace caduca en siete días.'
    const customId='account-invitation:'+invitation.id
    const result=await mail({to:email,subject:'Invitación a Codexia Systems',html,text,customId})
    const {error:trackingError}=await admin.from('account_invitations').update({email_status:result.ok?'sent':'failed',email_attempted_at:new Date().toISOString(),email_detail:result.error,email_message_id:result.messageId||null,email_message_uuid:result.messageUuid||null,email_custom_id:customId}).eq('id',invitation.id)
    if(trackingError) return send(res,502,{error:'La invitación fue creada, pero no se pudo guardar el seguimiento del correo. Revisa el registro antes de reenviar.'})
    if(!result.ok) return send(res,502,{error:'La invitación quedó registrada, pero Mailjet no aceptó el envío. Revisa el motivo antes de reintentar.'})
    await admin.from('activity_log').insert({actor_id:actor.id,entity_type:'invitation',entity_id:invitation.id,action:'invited',summary:'Invitación enviada a '+email+' ('+role+').'})
    return send(res,201,{ok:true,message:'Invitación enviada. La cuenta se creará cuando la persona acepte y configure su contraseña.'})
  }

  const token=clean(body.token,100)
  if(!tokenPattern.test(token)) return send(res,400,{error:'El enlace de invitación no es válido.'})
  const tokenHash=hash(token)
  const {data:invitation,error:lookupError}=await admin.from('account_invitations').select('id,email,display_name,role,status,expires_at,created_by').eq('token_hash',tokenHash).maybeSingle()
  if(lookupError||!invitation) return send(res,404,{error:'La invitación no existe o el enlace ya fue utilizado.'})
  if(invitation.status!=='pending') return send(res,409,{error:'Esta invitación ya fue respondida, revocada o está siendo procesada.'})
  if(new Date(invitation.expires_at).getTime()<=Date.now()){
    await admin.from('account_invitations').update({status:'expired',responded_at:new Date().toISOString(),token_hash:hash(randomBytes(32).toString('hex'))}).eq('id',invitation.id).eq('status','pending')
    return send(res,410,{error:'La invitación ha caducado. Solicita una nueva al equipo.'})
  }
  if(action==='inspect') return send(res,200,{invitation:{displayName:invitation.display_name,email:invitation.email,role:invitation.role,expiresAt:invitation.expires_at}})
  if(!['accept','reject'].includes(action)) return send(res,400,{error:'Acción no válida.'})

  const {data:claimed,error:claimError}=await admin.from('account_invitations').update({status:'processing',processing_started_at:new Date().toISOString(),token_hash:hash(randomBytes(32).toString('hex'))}).eq('id',invitation.id).eq('status','pending').eq('token_hash',tokenHash).select('id').maybeSingle()
  if(claimError||!claimed) return send(res,409,{error:'La invitación ya está siendo procesada o fue respondida.'})
  const restore=async()=>{await admin.from('account_invitations').update({status:'pending',token_hash:tokenHash}).eq('id',invitation.id).eq('status','processing')}
  if(action==='reject'){
    const {error}=await admin.from('account_invitations').update({status:'rejected',responded_at:new Date().toISOString()}).eq('id',invitation.id).eq('status','processing')
    if(error){await restore();return send(res,502,{error:'No se pudo registrar el rechazo.'})}
    await admin.from('activity_log').insert({actor_id:invitation.created_by,entity_type:'invitation',entity_id:invitation.id,action:'rejected',summary:'La invitación de '+invitation.email+' fue rechazada.'})
    return send(res,200,{ok:true,decision:'rejected',message:'Invitación rechazada correctamente. Ya puedes cerrar esta pestaña.'})
  }
  const password=String(body.password||'')
  if(password.length<10||password.length>128){await restore();return send(res,400,{error:'La contraseña debe tener entre 10 y 128 caracteres.'})}
  let existingUser
  try { existingUser=await findAuthUser(admin,invitation.email) } catch { await restore();return send(res,503,{error:'No se pudo comprobar si ya existe una cuenta para este correo.'}) }
  if(existingUser){await restore();return send(res,409,{error:'Ya existe una cuenta con este correo. Contacta con el propietario para recuperar el acceso en lugar de crear otra.'})}
  const {data:created,error:createError}=await admin.auth.admin.createUser({email:invitation.email,password,email_confirm:true,user_metadata:{full_name:invitation.display_name},app_metadata:{role:invitation.role,invitation_id:invitation.id}})
  if(createError||!created.user){await restore();return send(res,502,{error:/already|registered|exists/i.test(createError?.message||'')?'Ya existe una cuenta con ese correo. Solicita al propietario que revise el acceso.':'No se pudo crear la cuenta. La invitación sigue disponible para reintentar.'})}
  const {error:profileError}=await admin.from('profiles').upsert({id:created.user.id,email:invitation.email,display_name:invitation.display_name,role:invitation.role},{onConflict:'id'})
  if(profileError){await admin.auth.admin.deleteUser(created.user.id);await restore();return send(res,502,{error:'No se pudo preparar el perfil. La operación fue revertida.'})}
  let linkedQuoteIds=[]
  if(invitation.role==='client'){
    const linked=await linkAcceptedProjects(admin,invitation.email,created.user.id)
    if(linked.error){
      await admin.from('profiles').delete().eq('id',created.user.id)
      await admin.auth.admin.deleteUser(created.user.id)
      await restore()
      return send(res,502,{error:'No se pudieron vincular los proyectos aceptados. La operación fue revertida para proteger el acceso.'})
    }
    linkedQuoteIds=linked.quoteIds
  }
  const {error:finishError}=await admin.from('account_invitations').update({status:'accepted',accepted_user_id:created.user.id,responded_at:new Date().toISOString(),token_hash:hash(randomBytes(32).toString('hex'))}).eq('id',invitation.id).eq('status','processing')
  if(finishError){
    const cleanupErrors=[]
    if(linkedQuoteIds.length){
      const {error:unlinkError}=await admin.from('projects').update({client_id:null}).in('quote_id',linkedQuoteIds).eq('client_id',created.user.id)
      if(unlinkError) cleanupErrors.push('proyectos')
    }
    const {error:profileCleanupError}=await admin.from('profiles').delete().eq('id',created.user.id)
    if(profileCleanupError) cleanupErrors.push('perfil')
    const {error:userCleanupError}=await admin.auth.admin.deleteUser(created.user.id)
    if(userCleanupError) cleanupErrors.push('cuenta de acceso')
    await restore()
    if(cleanupErrors.length) return send(res,502,{error:'No se pudo finalizar la invitación y la reversión requiere revisión manual: '+cleanupErrors.join(', ')+'. No vuelvas a invitar ese correo hasta revisar el registro.'})
    return send(res,502,{error:'No se pudo finalizar la invitación. La cuenta y los vínculos provisionales fueron revertidos; puedes intentarlo de nuevo.'})
  }
  await admin.from('activity_log').insert({actor_id:invitation.created_by,entity_type:'invitation',entity_id:invitation.id,action:'accepted',summary:invitation.email+' aceptó la invitación y configuró su contraseña.'})
  return send(res,200,{ok:true,email:invitation.email,message:'Invitación aceptada. Tu cuenta está activa; te estamos llevando a tu espacio privado.'})
}
