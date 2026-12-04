import { createHash, randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const clean = (v, n=2000) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n)
const hash = value => createHash('sha256').update(value).digest('hex')
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function dbClient() {
  const url=clean(process.env.SUPABASE_URL,300).replace(/\/$/,'')
  const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!key)return null
  return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}})
}
function response(res,status,payload){return res.status(status).json(payload)}
async function mail({to,subject,html,text,customId}) {
  if(!process.env.MAILJET_API_KEY||!process.env.MAILJET_SECRET_KEY||!process.env.CONTACT_FROM_EMAIL)return {ok:false,error:'Mailjet no está configurado.'}
  const sender=clean(process.env.CONTACT_FROM_EMAIL,240)
  const match=sender.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/)
  const from={Email:match?match[2].trim():sender,Name:match?match[1].replace(/^["']|["']$/g,'').trim():'Codexia Systems'}
  const auth=Buffer.from(process.env.MAILJET_API_KEY+':'+process.env.MAILJET_SECRET_KEY).toString('base64')
  try {
    const r=await fetch('https://api.mailjet.com/v3.1/send',{method:'POST',headers:{Authorization:'Basic '+auth,'Content-Type':'application/json',accept:'application/json'},body:JSON.stringify({Messages:[{From:from,To:[{Email:to}],Subject:subject,HTMLPart:html,TextPart:text,CustomID:customId}]}),signal:AbortSignal.timeout(15000)})
    const data=await r.json().catch(()=>null)
    return {ok:r.ok&&data?.Messages?.[0]?.Status==='success',error:r.ok?null:'Mailjet HTTP '+r.status,messageId:data?.Messages?.[0]?.To?.[0]?.MessageID,messageUuid:data?.Messages?.[0]?.To?.[0]?.MessageUUID}
  } catch {return {ok:false,error:'No se pudo conectar con Mailjet.'}}
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  const db=dbClient()
  if(!db)return response(res,503,{error:'El servicio de presupuestos no está configurado.'})

  if(req.method==='POST') {
    const bearer=String(req.headers?.authorization||'').match(/^Bearer\s+(.+)$/i)?.[1]
    if(!bearer)return response(res,401,{error:'Debes iniciar sesión.'})
    const {data:auth,error:authError}=await db.auth.getUser(bearer)
    if(authError||!auth.user)return response(res,401,{error:'La sesión no es válida.'})
    if(!['owner','admin'].includes(auth.user.app_metadata?.role))return response(res,403,{error:'No tienes permisos para enviar presupuestos.'})
    const {data:profile,error:profileError}=await db.from('profiles').select('is_active').eq('id',auth.user.id).maybeSingle()
    if(profileError||profile?.is_active!==true)return response(res,403,{error:'La cuenta no está activa.'})
    let body
    try{body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{})}catch{return response(res,400,{error:'Solicitud no válida.'})}
    const quoteId=clean(body.quoteId,64)
    if(!uuid.test(quoteId))return response(res,400,{error:'Presupuesto no válido.'})
    const {data:quote,error:qError}=await db.from('crm_quotes').select('*').eq('id',quoteId).maybeSingle()
    if(qError||!quote)return response(res,404,{error:'No se encontró el presupuesto.'})
    if(!['draft','sent'].includes(quote.status))return response(res,409,{error:'Solo se pueden enviar borradores o nuevas versiones de presupuestos abiertos.'})
    const [{data:contact,error:cError},{data:items,error:iError}]=await Promise.all([
      db.from('crm_contacts').select('id,display_name,organization_name,email,phone').eq('id',quote.contact_id).maybeSingle(),
      db.from('crm_quote_items').select('description,quantity,unit_price,line_total,sort_order').eq('quote_id',quote.id).order('sort_order')
    ])
    if(cError||!contact)return response(res,404,{error:'No se encontró el contacto.'})
    if(iError)return response(res,500,{error:'No se pudieron cargar las partidas.'})
    if(!contact.email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))return response(res,422,{error:'El contacto necesita un correo válido antes de enviar el presupuesto.'})
    if(!items?.length)return response(res,422,{error:'El presupuesto no tiene partidas.'})
    if(quote.valid_until&&new Date(quote.valid_until+'T23:59:59Z')<new Date())return response(res,422,{error:'La vigencia del presupuesto ya terminó.'})

    const {data:priorVersions,error:priorVersionError}=await db.from('crm_quote_versions').select('version_number').eq('quote_id',quote.id).order('version_number',{ascending:false}).limit(1)
    if(priorVersionError)return response(res,500,{error:'No se pudo calcular la siguiente versión.'})
    const versionNumber=Number(priorVersions?.[0]?.version_number||0)+1
    const snapshot={quote_number:quote.quote_number,version_number:versionNumber,created_at:new Date().toISOString(),valid_until:quote.valid_until,currency:quote.currency,subtotal:quote.subtotal,discount:quote.discount,total:quote.total,notes:quote.notes,scope:[quote.notes,...items.map(item=>'- '+item.description+' ('+item.quantity+' × '+item.unit_price+' '+quote.currency+')')].filter(Boolean).join('\\n'),contact:{display_name:contact.display_name,organization_name:contact.organization_name,email:contact.email},items:items.map(({description,quantity,unit_price,line_total})=>({description,quantity,unit_price,line_total}))}
    const {data:version,error:vError}=await db.from('crm_quote_versions').insert({quote_id:quote.id,version_number:versionNumber,snapshot,created_by:auth.user.id}).select('id').single()
    if(vError)return response(res,500,{error:'No se pudo guardar la versión inmutable del presupuesto: '+vError.message})
    const rawToken=randomBytes(32).toString('hex')
    const expiresAt=quote.valid_until?new Date(quote.valid_until+'T23:59:59.999Z').toISOString():new Date(Date.now()+14*86400000).toISOString()
    const {data:link,error:linkError}=await db.from('crm_quote_access_tokens').insert({quote_id:quote.id,version_id:version.id,token_hash:hash(rawToken),expires_at:expiresAt}).select('id').single()
    if(linkError)return response(res,500,{error:'No se pudo crear el enlace privado.'})
    const origin=clean(process.env.PUBLIC_SITE_URL,300).replace(/\/$/,'')
    if(!/^https:\/\//i.test(origin)){await db.from('crm_quote_access_tokens').update({revoked_at:new Date().toISOString()}).eq('id',link.id);return response(res,503,{error:'PUBLIC_SITE_URL no está configurado.'})}
    const url=origin+'/propuesta?token='+rawToken
    const customId='quote:'+quote.id+':v'+versionNumber
    const attemptedAt=new Date().toISOString()
    const {error:trackingStartError}=await db.from('crm_quotes').update({status:'sent',current_version:versionNumber,sent_at:attemptedAt,email_status:'sending',email_attempted_at:attemptedAt,email_custom_id:customId,email_detail:null}).eq('id',quote.id).eq('current_version',quote.current_version).in('status',['draft','sent'])
    if(trackingStartError){await db.from('crm_quote_access_tokens').delete().eq('id',link.id);await db.from('crm_quote_versions').delete().eq('id',version.id);return response(res,409,{error:'El presupuesto cambió mientras se preparaba el envío. Recarga y vuelve a intentarlo.'})}
    const html='<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;color:#243247;line-height:1.7"><h2>Tu propuesta de Codexia Systems</h2><p>Hola '+escapeHtml(contact.display_name)+',</p><p>Hemos preparado el presupuesto <b>#'+quote.quote_number+'</b> (versión '+versionNumber+').</p><p><b>Total: '+escapeHtml(String(quote.total))+' '+escapeHtml(quote.currency)+'</b></p><p>Revisa las partidas, el alcance y las condiciones desde el enlace privado. Desde esa página podrás aceptar o rechazar esta versión.</p><p><a href="'+url+'" style="display:inline-block;background:#087b68;color:white;padding:13px 20px;border-radius:8px;text-decoration:none">Revisar propuesta</a></p><p>El enlace vence el '+escapeHtml(expiresAt.slice(0,10))+'. Si necesitas cambios, responde a este correo.</p><p>Codexia Systems · Transformamos Procesos en Soluciones.</p></div>'
    const sent=await mail({to:contact.email,subject:'Tu presupuesto #'+quote.quote_number+' · Codexia Systems',html,text:'Hola '+contact.display_name+'. Revisa tu presupuesto #'+quote.quote_number+' por '+quote.total+' '+quote.currency+': '+url+' (vence '+expiresAt.slice(0,10)+').',customId})
    if(!sent.ok){await db.from('crm_quote_access_tokens').delete().eq('id',link.id);await db.from('crm_quote_versions').delete().eq('id',version.id);await db.from('crm_quotes').update({status:quote.status,current_version:quote.current_version,sent_at:quote.sent_at||null,email_status:'failed',email_detail:sent.error||'Mailjet no aceptó el envío.',email_custom_id:null}).eq('id',quote.id).eq('email_custom_id',customId);return response(res,502,{error:'No se pudo enviar el presupuesto. No se activó el enlace. '+(sent.error||'')})}
    await db.from('crm_quote_access_tokens').update({revoked_at:new Date().toISOString()}).eq('quote_id',quote.id).neq('id',link.id).is('used_at',null)
    const {error:updateError}=await db.from('crm_quotes').update({status:'sent',current_version:versionNumber,sent_at:attemptedAt,email_message_id:sent.messageId||null,email_message_uuid:sent.messageUuid||null}).eq('id',quote.id).eq('email_custom_id',customId).in('status',['draft','sent'])
    if(updateError)return response(res,500,{error:'El correo salió y el enlace ya está activo, pero no se pudo actualizar el registro de envío. Revisa el presupuesto antes de reenviar.'})
    await db.from('crm_quotes').update({email_status:'accepted_by_mailjet'}).eq('id',quote.id).eq('email_custom_id',customId).eq('email_status','sending')
    await db.from('activity_log').insert({actor_id:auth.user.id,entity_type:'quote',entity_id:quote.id,action:'quote_sent_to_customer',summary:'Presupuesto #'+quote.quote_number+' versión '+versionNumber+' enviado a '+contact.email+'.'})
    if(quote.work_case_id) await db.from('work_case_events').insert({case_id:quote.work_case_id,actor_id:auth.user.id,event_type:'quote_sent',summary:'Se envió la propuesta #'+quote.quote_number+' versión '+versionNumber+'.',metadata:{quote_id:quote.id,version:versionNumber,email_status:'accepted_by_mailjet'}})
    return response(res,200,{ok:true,message:'Presupuesto enviado. El cliente recibió un enlace privado para revisar y responder.'})
  }

  if(req.method==='GET') {
    const token=clean(req.query?.token,100)
    if(!/^[a-f0-9]{64}$/.test(token))return response(res,400,{error:'El enlace no es válido.'})
    const {data:link,error:lError}=await db.from('crm_quote_access_tokens').select('id,quote_id,version_id,expires_at,used_at,revoked_at').eq('token_hash',hash(token)).maybeSingle()
    if(lError||!link||link.used_at||link.revoked_at)return response(res,404,{error:'Este enlace ya fue utilizado o no está disponible.'})
    if(new Date(link.expires_at)<=new Date())return response(res,410,{error:'El enlace ha vencido. Contacta con Codexia Systems para solicitar una nueva versión.'})
    const [{data:quote,error:qError},{data:version,error:vError}]=await Promise.all([
      db.from('crm_quotes').select('id,quote_number,status,current_version,valid_until,currency,subtotal,discount,total,notes').eq('id',link.quote_id).maybeSingle(),
      db.from('crm_quote_versions').select('id,version_number,snapshot').eq('id',link.version_id).maybeSingle()
    ])
    if(qError||vError||!quote||!version)return response(res,404,{error:'No se encontró la propuesta.'})
    if(quote.status!=='sent'||version.version_number!==quote.current_version)return response(res,409,{error:'Esta propuesta fue sustituida o ya recibió una respuesta.'})
    return response(res,200,{quote,version:version.snapshot,expiresAt:link.expires_at})
  }
  res.setHeader('Allow','GET, POST')
  return response(res,405,{error:'Método no permitido.'})
}
