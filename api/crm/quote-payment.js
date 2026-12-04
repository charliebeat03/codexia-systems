import { createClient } from '@supabase/supabase-js'
const clean=(v,n=1000)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n)
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Authorization')
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Método no permitido.'})}
 const bearer=String(req.headers?.authorization||'').match(/^Bearer\s+(.+)$/i)?.[1]
 if(!bearer)return res.status(401).json({error:'Inicia sesión para registrar un pago.'})
 const url=clean(process.env.SUPABASE_URL,300).replace(/\/$/,'')
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!url||!key)return res.status(503).json({error:'Servicio no configurado.'})
 const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}})
 const {data:auth,error:authError}=await db.auth.getUser(bearer)
 if(authError||!auth.user)return res.status(401).json({error:'La sesión no es válida.'})
 if(!['owner','admin'].includes(auth.user.app_metadata?.role))return res.status(403).json({error:'No tienes permisos para registrar pagos.'})
 const {data:profile,error:profileError}=await db.from('profiles').select('is_active').eq('id',auth.user.id).maybeSingle()
 if(profileError||profile?.is_active!==true)return res.status(403).json({error:'La cuenta no está activa.'})
 let body;try{body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{})}catch{return res.status(400).json({error:'Solicitud no válida.'})}
 const quoteId=clean(body.quoteId,64),amount=Number(body.amount)
 if(!uuid.test(quoteId)||!Number.isFinite(amount)||amount<=0)return res.status(400).json({error:'Indica un presupuesto y un importe válido.'})
 const {data:quote,error:quoteError}=await db.from('crm_quotes').select('id,quote_number,work_case_id').eq('id',quoteId).maybeSingle()
 if(quoteError||!quote)return res.status(404).json({error:'No se encontró el presupuesto.'})
 const {data,error}=await db.rpc('crm_record_quote_payment',{
  p_quote_id:quoteId,p_amount:amount,p_payment_method:clean(body.method,80),
  p_reference:clean(body.reference,160),p_notes:clean(body.notes,1000),p_actor_id:auth.user.id
 })
 if(error){
  const msg=error.message||''
  if(msg.includes('QUOTE_NOT_FOUND'))return res.status(404).json({error:'No se encontró el presupuesto.'})
  if(msg.includes('QUOTE_NOT_ACCEPTED'))return res.status(409).json({error:'Solo se registran pagos de presupuestos aceptados.'})
  if(msg.includes('PAYMENT_EXCEEDS_BALANCE'))return res.status(422).json({error:'El importe supera el saldo pendiente. Actualiza el CRM y vuelve a comprobarlo.'})
  return res.status(500).json({error:'No se pudo registrar el pago confirmado.'})
 }
 if(quote.work_case_id) await db.from('work_case_events').insert({case_id:quote.work_case_id,actor_id:auth.user.id,event_type:'quote_payment_recorded',summary:data.payment_status==='paid'?'Se registró el pago completo de la propuesta #'+quote.quote_number+'.':'Se registró un pago parcial de la propuesta #'+quote.quote_number+'.',metadata:{quote_id:quote.id,amount,payment_status:data.payment_status}})
 return res.status(200).json({ok:true,paymentStatus:data.payment_status,totalPaid:data.total_paid,balance:data.balance,message:data.payment_status==='paid'?'Pago completo registrado como confirmado.':'Pago parcial registrado como confirmado.'})
}
