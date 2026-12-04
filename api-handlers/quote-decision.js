import { createHash, randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const clean=(v,n=1200)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n)
const escapeLike = value => String(value ?? '').replace(/[\\%_]/g, character => '\\' + character)
const hash=v=>createHash('sha256').update(v).digest('hex')
const escapeHtml=v=>String(v).replace(/[&<>"']/g,c=>c==='&'?'&amp;':c==='<'?'&lt;':c==='>'?'&gt;':c==='"'?'&quot;':'&#39;')
function client(){
 const url=clean(process.env.SUPABASE_URL,300).replace(/\/$/,'')
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 return url&&key?createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}):null
}
async function notify(to,subject,heading,bodyText,customId,htmlOverride){
 if(!process.env.MAILJET_API_KEY||!process.env.MAILJET_SECRET_KEY||!process.env.CONTACT_FROM_EMAIL)return false
 const sender=clean(process.env.CONTACT_FROM_EMAIL,240)
 const match=sender.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/)
 const from={Email:match?match[2].trim():sender,Name:match?match[1].replace(/^["']|["']$/g,'').trim():'Codexia Systems'}
 const auth=Buffer.from(process.env.MAILJET_API_KEY+':'+process.env.MAILJET_SECRET_KEY).toString('base64')
 const html='<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#243247;line-height:1.7"><h2>'+escapeHtml(heading)+'</h2><p>'+escapeHtml(bodyText)+'</p><p>Codexia Systems · Transformamos Procesos en Soluciones.</p></div>'
 try{
  const r=await fetch('https://api.mailjet.com/v3.1/send',{method:'POST',headers:{Authorization:'Basic '+auth,'Content-Type':'application/json'},body:JSON.stringify({Messages:[{From:from,To:[{Email:to}],Subject:subject,HTMLPart:htmlOverride||html,TextPart:bodyText,CustomID:customId}]}),signal:AbortSignal.timeout(12000)})
  const data=await r.json().catch(()=>null)
  return r.ok&&data?.Messages?.[0]?.Status==='success'
 }catch{return false}
}
async function inviteClientIfNeeded(db,email,name,quoteId){
 const {data:profile}=await db.from('profiles').select('id,role').ilike('email', escapeLike(email)).maybeSingle()
 if(profile)return profile.role==='client'?{sent:false,alreadyActive:true}:{sent:false,error:'El correo ya está asociado a una cuenta interna. El propietario debe revisar el acceso del cliente.'}
 const {data:pending}=await db.from('account_invitations').select('id').eq('status','pending').ilike('email', escapeLike(email)).maybeSingle()
 if(pending)return {sent:false,alreadyInvited:true}
 const {data:owner}=await db.from('profiles').select('id').eq('role','owner').order('created_at',{ascending:true}).limit(1).maybeSingle()
 if(!owner)return {sent:false,error:'No se encontró el propietario para generar la invitación.'}
 const token=requireToken()
 const origin=clean(process.env.PUBLIC_SITE_URL,300).replace(/\/$/,'')
 if(!/^https:\/\//i.test(origin))return {sent:false,error:'PUBLIC_SITE_URL no está configurado.'}
 const expires=new Date(Date.now()+7*86400000).toISOString()
 const {data:invite,error}=await db.from('account_invitations').insert({email,display_name:name,role:'client',token_hash:hash(token),status:'pending',created_by:owner.id,expires_at:expires}).select('id').single()
 if(error||!invite)return {sent:false,error:'No se pudo crear la invitación de acceso.'}
 const accept=origin+'/invitacion?token='+token+'&action=accept'
 const reject=origin+'/invitacion?token='+token+'&action=reject'
 const html='<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#17221f;line-height:1.6"><h2>Activa tu espacio de cliente · Codexia Systems</h2><p>Hola '+name.replace(/[&<>"]/g,'')+'.</p><p>Tu propuesta fue aceptada y ya hemos creado el proyecto. Para consultar avances y documentos, activa tu cuenta de cliente desde este enlace seguro:</p><p><a href="'+accept+'">Activar mi cuenta</a></p><p>Si no deseas crear el acceso, puedes <a href="'+reject+'">rechazar la invitación</a>. El enlace caduca en siete días.</p><p>Codexia Systems</p></div>'
 const sent=await notify(email,'Activa tu espacio de cliente · Codexia Systems','Tu proyecto ya está en marcha','Tu propuesta fue aceptada. Activa tu espacio privado para consultar avances y documentos: '+accept,'client-activation:'+invite.id,html)
 if(!sent){await db.from('account_invitations').delete().eq('id',invite.id);return {sent:false,error:'No se pudo enviar el enlace de activación.'}}
 await db.from('account_invitations').update({email_status:'sent',email_attempted_at:new Date().toISOString(),email_custom_id:'client-activation:'+invite.id}).eq('id',invite.id)
 await db.from('activity_log').insert({actor_id:owner.id,entity_type:'invitation',entity_id:invite.id,action:'client_invited_after_quote_acceptance',summary:'Invitación de cliente generada tras aceptar el presupuesto #'+quoteId+'.'})
 return {sent:true}
}
function requireToken(){return randomBytes(32).toString('hex')}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Método no permitido.'})}
 const db=client()
 if(!db)return res.status(503).json({error:'Servicio no configurado.'})
 let body
 try{body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{})}catch{return res.status(400).json({error:'Solicitud no válida.'})}
 const token=clean(body.token,100),name=clean(body.name,160),email=clean(body.email,160).toLowerCase(),action=clean(body.action,20),reason=clean(body.reason,1200)
 if(!/^[a-f0-9]{64}$/.test(token)||name.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!['accept','reject'].includes(action))return res.status(400).json({error:'Comprueba tu nombre, correo y decisión.'})
 const rpc=action==='accept'?'crm_accept_public_quote':'crm_reject_public_quote'
 const args=action==='accept'
  ?{p_token_hash:hash(token),p_approver_name:name,p_approver_email:email}
  :{p_token_hash:hash(token),p_approver_name:name,p_approver_email:email,p_reason:reason||null}
 const {data,error}=await db.rpc(rpc,args)
 if(error){
  const message=error.message||''
  const map=[
   ['QUOTE_LINK_EXPIRED','El enlace ha vencido. Contacta con Codexia Systems para solicitar una nueva propuesta.'],
   ['QUOTE_LINK_USED_OR_INVALID','Este enlace ya fue utilizado o no es válido.'],
   ['QUOTE_VERSION_SUPERSEDED','Esta versión fue sustituida por una propuesta más reciente.'],
   ['QUOTE_EMAIL_MISMATCH','El correo debe coincidir con el destinatario de la propuesta.'],
   ['QUOTE_NOT_OPEN','La propuesta ya recibió una respuesta o dejó de estar disponible.'],
   ['QUOTE_EXPIRED','La vigencia de la propuesta terminó.'],
   ['QUOTE_APPROVER_INVALID','Comprueba tu nombre y correo electrónico.']
  ]
  const found=map.find(([key])=>message.includes(key))
  return res.status(message.includes('NOT_FOUND')?404:message.includes('MISMATCH')?403:409).json({error:found?.[1]||'No se pudo registrar la decisión. Actualiza la página o contacta con Codexia Systems.'})
 }
 const accepted=action==='accept'
 const subject=accepted?'Confirmación de aceptación · Codexia Systems':'Hemos registrado tu respuesta · Codexia Systems'
 const bodyText=accepted
  ?'Hola '+name+', hemos registrado tu aceptación del presupuesto #'+data.quote_number+'. El proyecto '+data.project_id+' ya fue creado y figura En curso. El pago permanece pendiente de confirmación manual y no se considera realizado por aceptar la propuesta.'
  :'Hola '+name+', hemos registrado tu respuesta sobre el presupuesto #'+data.quote_number+'. Gracias por informarnos. Si deseas conversar sobre ajustes, responde a este correo.'
 const emailSent=await notify(email,subject,accepted?'Tu propuesta ha sido aceptada':'Respuesta registrada',bodyText,'quote-decision:'+data.quote_id+':'+action)
 const activation=accepted?await inviteClientIfNeeded(db,email,name,data.quote_id):null
 const activationMessage=activation?.sent?' Te enviamos otro correo para activar tu espacio de cliente.':activation?.alreadyActive?' Si ya tienes una cuenta de cliente, podrás consultar el proyecto al iniciar sesión.':activation?.alreadyInvited?' Ya existe una invitación pendiente para activar tu cuenta.':activation?.error?' La aceptación quedó registrada, pero el acceso al portal requiere revisión: '+activation.error:''
 const message=accepted?'Aceptación registrada. El proyecto se creó automáticamente y está En curso. El pago sigue pendiente de confirmación externa.'+activationMessage:'Hemos registrado el rechazo de la propuesta.'
 return res.status(200).json({ok:true,decision:action,projectId:data.project_id||null,quoteNumber:data.quote_number,paymentStatus:accepted?'unpaid':null,emailSent,activationInviteSent:activation?.sent||false,activationNotice:activation?.alreadyActive?'Ya tienes una cuenta de cliente.':activation?.alreadyInvited?'Ya existe una invitación pendiente para activar tu cuenta.':activation?.error||null,message})
}
