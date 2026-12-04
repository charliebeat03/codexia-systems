import decisionHandler from '../../api-handlers/crm/quote-decision.js'
import paymentHandler from '../../api-handlers/crm/quote-payment.js'

export default async function handler(req,res){
  const mode=String(req.query?.handler||'decision')
  if(mode==='payment')return paymentHandler(req,res)
  if(mode==='decision')return decisionHandler(req,res)
  return res.status(400).json({error:'Acción de presupuesto CRM no válida.'})
}
