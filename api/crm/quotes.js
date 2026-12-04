import decisionHandler from '../../api-handlers/crm/quote-decision.js'
import paymentHandler from '../../api-handlers/crm/quote-payment.js'

export default async function handler(req,res){
  if(req.method==='POST'){
    let body=req.body
    if(typeof body==='string'){try{body=JSON.parse(body)}catch{return res.status(400).json({error:'Solicitud no válida.'})}}
    if(body&&typeof body==='object'&&!Array.isArray(body)&&['reject','notify'].includes(String(body.action||'')))return decisionHandler(req,res)
    return paymentHandler(req,res)
  }
  res.setHeader('Allow','POST')
  return res.status(405).json({error:'Método no permitido.'})
}
