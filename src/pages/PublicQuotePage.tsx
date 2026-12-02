import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, CircleAlert, FileText, LoaderCircle, ShieldCheck } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { SiteFooter, SiteHeader } from '../components/SiteShell'

type PublicQuote = { quote_number:number; status:string; currency:string; subtotal:number; discount:number; total:number; valid_until:string|null; notes:string|null }
type Snapshot = { version_number:number; contact:{display_name:string;organization_name:string|null;email:string}; items:{description:string;quantity:number;unit_price:number;line_total:number}[]; notes:string|null; valid_until:string|null; currency:string; subtotal:number; discount:number; total:number }
const money=(value:number,currency:string)=>new Intl.NumberFormat('es',{style:'currency',currency,maximumFractionDigits:2}).format(Number(value||0))
export default function PublicQuotePage(){
 const [params]=useSearchParams()
 const token=params.get('token')||''
 const [quote,setQuote]=useState<PublicQuote|null>(null)
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
 const [name,setName]=useState('')
 const [email,setEmail]=useState('')
 const [reason,setReason]=useState('')
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [success,setSuccess]=useState('')
 useEffect(()=>{
  let active=true
  if(!/^[a-f0-9]{64}$/.test(token)){setError('El enlace no es válido.');setLoading(false);return}
  fetch('/api/quote?token='+encodeURIComponent(token)).then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error||'No se pudo cargar la propuesta.');return data})
   .then(data=>{if(!active)return;setQuote(data.quote);setSnapshot(data.version);setName(data.version.contact?.display_name||'');setEmail(data.version.contact?.email||'')})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:'No se pudo cargar la propuesta.')})
   .finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[token])
 async function decide(action:'accept'|'reject',event:FormEvent){
  event.preventDefault();if(busy)return
  if(!name.trim()||!email.trim()){setError('Completa tu nombre y correo.');return}
  if(!window.confirm(action==='accept'?'¿Confirmas que aceptas esta propuesta y sus condiciones?':'¿Confirmas que deseas rechazar esta propuesta?'))return
  setBusy(true);setError('')
  try{
   const r=await fetch('/api/quote-decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,name,email,action,reason})})
   const data=await r.json().catch(()=>({}))
   if(!r.ok||!data.ok)throw new Error(data.error||'No se pudo registrar tu respuesta.')
   setSuccess(data.message)
  }catch(e){setError(e instanceof Error?e.message:'No se pudo registrar tu respuesta.')}
  finally{setBusy(false)}
 }
 return <><SiteHeader/><main id="contenido" className="section-wrap editorial-page public-quote-page"><div className="section-kicker">CODEXIA SYSTEMS / PROPUESTA COMERCIAL</div>
 {loading?<div className="public-quote-state"><LoaderCircle className="spin"/><p>Cargando tu propuesta privada…</p></div>:success?<section className="public-quote-state success"><CheckCircle2 size={38}/><h1>Respuesta registrada</h1><p>{success}</p><small>Conserva este mensaje como confirmación de tu decisión.</small></section>:error&&!snapshot?<section className="public-quote-state"><CircleAlert size={38}/><h1>Propuesta no disponible</h1><p>{error}</p><small>Si necesitas ayuda, responde al correo original de Codexia Systems.</small></section>:snapshot&&quote?<><h1 className="internal-title">Tu propuesta <em>#{quote.quote_number}</em></h1><p className="internal-intro">Revisa cuidadosamente el alcance, las partidas y las condiciones. Esta página está vinculada a una versión concreta del presupuesto.</p><div className="public-quote-layout"><section className="public-quote-document"><div className="public-quote-document-head"><div><strong>CODEXIA SYSTEMS</strong><p>Transformamos Procesos en Soluciones</p></div><span>VERSIÓN {snapshot.version_number}</span></div><h2>{snapshot.contact.display_name}</h2>{snapshot.contact.organization_name&&<p>{snapshot.contact.organization_name}</p>}<p className="public-quote-meta">Presupuesto #{quote.quote_number} · Válido hasta {snapshot.valid_until||'fecha por confirmar'}</p><div className="public-quote-table"><div className="public-quote-row header"><span>Concepto</span><span>Cantidad</span><span>Precio</span><span>Importe</span></div>{snapshot.items.map((item,i)=><div className="public-quote-row" key={i}><span>{item.description}</span><span>{item.quantity}</span><span>{money(item.unit_price,snapshot.currency)}</span><strong>{money(item.line_total,snapshot.currency)}</strong></div>)}</div><div className="public-quote-totals"><p>Subtotal <strong>{money(snapshot.subtotal,snapshot.currency)}</strong></p><p>Descuento <strong>{money(snapshot.discount,snapshot.currency)}</strong></p><h2>Total <strong>{money(snapshot.total,snapshot.currency)}</strong></h2></div>{snapshot.notes&&<section className="public-quote-terms"><h3>Alcance y condiciones</h3><p>{snapshot.notes}</p></section>}<div className="public-quote-payment-note"><ShieldCheck size={18}/><p>La aceptación confirma el acuerdo comercial, pero no registra ningún pago. Los pagos se confirmarán por separado cuando Codexia Systems verifique la recepción externa.</p></div></section><form className="public-quote-response" onSubmit={e=>void decide('accept',e)}><h2>Registrar tu decisión</h2><p>Para dejar constancia, confirma tu identidad con el correo al que se envió esta propuesta.</p><label>Nombre completo<input required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label><label>Correo electrónico<input required type="email" maxLength={160} value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Comentario (opcional)<textarea rows={3} maxLength={1200} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Puedes añadir una observación o motivo si lo deseas."/></label>{error&&<p className="form-feedback" role="alert">{error}</p>}<button className="button button-primary" disabled={busy} type="submit">{busy?'Registrando…':'Aceptar propuesta'} <CheckCircle2 size={16}/></button><button className="public-quote-reject" disabled={busy} type="button" onClick={e=>void decide('reject',({preventDefault:()=>{}} as FormEvent))}>Rechazar propuesta</button><small>La decisión quedará asociada a esta versión, con fecha y hora del servidor.</small></form></div></>:null}</main><SiteFooter/></>
}
