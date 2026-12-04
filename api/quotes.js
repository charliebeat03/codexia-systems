import staffQuoteHandler from '../api-handlers/quote.js'
import publicDecisionHandler from '../api-handlers/quote-decision.js'

export default async function handler(req,res){
  if(req.method==='GET')return staffQuoteHandler(req,res)
  if(req.method==='POST'){
    let body=req.body
    if(typeof body==='string'){try{body=JSON.parse(body)}catch{return res.status(400).json({error:'Solicitud no válida.'})}}
    if(body&&typeof body==='object'&&!Array.isArray(body)&&typeof body.token==='string'&&['accept','reject'].includes(String(body.action||'')))return publicDecisionHandler(req,res)
    return staffQuoteHandler(req,res)
  }
  res.setHeader('Allow','GET, POST')
  return res.status(405).json({error:'Método no permitido.'})
}
