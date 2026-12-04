import formsHandler from '../../api-handlers/discovery/forms.js'
import respondHandler from '../../api-handlers/discovery/respond.js'
import reviewHandler from '../../api-handlers/discovery/review.js'
import uploadHandler from '../../api-handlers/discovery/upload.js'

export default async function handler(req,res){
  const action=Array.isArray(req.query?.action)?req.query.action[0]:String(req.query?.action||'')
  if(action==='forms')return formsHandler(req,res)
  if(action==='respond')return respondHandler(req,res)
  if(action==='review')return reviewHandler(req,res)
  if(action==='upload')return uploadHandler(req,res)
  return res.status(404).json({error:'Ruta de descubrimiento no encontrada.'})
}
