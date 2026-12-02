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
 let body;try{body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{})}catch{return res.status(400).json({error:'Solicitud no válida.'})}
 const quoteId=clean(body.quoteId,64),amount=Number(body.amount),method=clean(body.method,80),reference=clean(body.reference,160),notes=clean(body.notes,1000)
 if(!uuid.test(quoteId)||!Number.isFinite(amount)||amount<=0)return res.status(400).json({error:'Indica un presupuesto y un importe válido.'})
 const {data:quote,error:qError}=await db.from('crm_quotes').select('id,quote_number,status,total,currency').eq('id',quoteId).maybeSingle()
 if(qError||!quote)return res.status(404).json({error:'No se encontró el presupuesto.'})
 if(quote.status!=='accepted')return res.status(409).json({error:'Solo se registran pagos de presupuestos aceptados.'})
 const {data:prior,error:pError}=await db.from('crm_quote_payments').select('amount').eq('quote_id',quoteId)
 if(pError)return res.status(500).json({error:'No se pudo consultar el historial de pagos.'})
 const paid=(prior||[]).reduce((sum,row)=>sum+Number(row.amount),0)
 const next=Number((paid+amount).toFixed(2))
 if(next>Number(quote.total)+0.005)return res.status(422).json({error:'El pago supera el saldo pendiente ('+Number(Math.max(0,quote.total-paid).toFixed(2))+' '+quote.currency+').'})
 const {error:insertError}=await db.from('crm_quote_payments').insert({quote_id:quoteId,amount,currency:quote.currency,payment_method:method||null,reference:reference||null,notes:notes||null,confirmed_by:auth.user.id,confirmed_at:new Date().toISOString()})
 if(insertError)return res.status(500).json({error:'No se pudo guardar la confirmación de pago.'})
 const status=next>=Number(quote.total)-0.005?'paid':'partial'
 const {error:updateError}=await db.from('crm_quotes').update({payment_status:status}).eq('id',quoteId).eq('status','accepted')
 if(updateError)return res.status(500).json({error:'El pago quedó registrado, pero no se pudo actualizar el resumen. Actualiza el CRM y revisa el historial.'})
 await db.from('activity_log').insert({actor_id:auth.user.id,entity_type:'quote',entity_id:quoteId,action:'payment_manually_confirmed',summary:'Pago externo confirmado manualmente para presupuesto #'+quote.quote_number+': '+amount+' '+quote.currency+'. Total confirmado: '+next+'.'})
 return res.status(200).json({ok:true,paymentStatus:status,totalPaid:next,balance:Number(Math.max(0,quote.total-next).toFixed(2)),message:status==='paid'?'Pago completo registrado como confirmado.':'Pago parcial registrado como confirmado.'})
}
