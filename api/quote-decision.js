import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const clean=(v,n=1200)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n)
const hash=v=>createHash('sha256').update(v).digest('hex')
function client(){
 const url=clean(process.env.SUPABASE_URL,300).replace(/\/$/,'')
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 return url&&key?createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}}):null
}
async function notify(to,subject,heading,bodyText,customId){
 if(!process.env.MAILJET_API_KEY||!process.env.MAILJET_SECRET_KEY||!process.env.CONTACT_FROM_EMAIL)return false
 const sender=clean(process.env.CONTACT_FROM_EMAIL,240)
 const match=sender.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/)
 const from={Email:match?match[2].trim():sender,Name:match?match[1].replace(/^["']|["']$/g,'').trim():'Codexia Systems'}
 const auth=Buffer.from(process.env.MAILJET_API_KEY+':'+process.env.MAILJET_SECRET_KEY).toString('base64')
 const html='<div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;color:#243247;line-height:1.7"><h2>'+heading+'</h2><p>'+bodyText+'</p><p>Codexia Systems · Transformamos Procesos en Soluciones.</p></div>'
 try{
  const r=await fetch('https://api.mailjet.com/v3.1/send',{method:'POST',headers:{Authorization:'Basic '+auth,'Content-Type':'application/json'},body:JSON.stringify({Messages:[{From:from,To:[{Email:to}],Subject:subject,HTMLPart:html,TextPart:bodyText,CustomID:customId}]}),signal:AbortSignal.timeout(12000)})
  const data=await r.json().catch(()=>null)
  return r.ok&&data?.Messages?.[0]?.Status==='success'
 }catch{return false}
}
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
 return res.status(200).json({ok:true,decision:action,projectId:data.project_id||null,quoteNumber:data.quote_number,paymentStatus:accepted?'unpaid':null,emailSent,message:accepted?'Aceptación registrada. El proyecto se creó automáticamente y está En curso. El pago sigue pendiente de confirmación externa.':'Hemos registrado el rechazo de la propuesta.'})
}
