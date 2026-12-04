import staffQuoteHandler from '../api-handlers/quote.js'
import publicDecisionHandler from '../api-handlers/quote-decision.js'

export default async function handler(req,res){
  const mode=String(req.query?.handler||'staff')
  if(mode==='decision')return publicDecisionHandler(req,res)
  if(mode==='staff')return staffQuoteHandler(req,res)
  return res.status(400).json({error:'Acción de presupuesto no válida.'})
}
