import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, CircleAlert, ShieldCheck, XCircle } from 'lucide-react'
import { SiteFooter, SiteHeader } from '../components/SiteShell'

export default function InvitationPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const action = params.get('action') || ''
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function respond(nextAction: 'accept'|'reject') {
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/invitations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: nextAction, token }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo procesar la invitación.')
      setMessage(result.message || 'Respuesta registrada.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo procesar la invitación.')
    } finally { setBusy(false) }
  }
  const valid = /^[a-f0-9]{64}$/.test(token) && ['accept','reject'].includes(action)
  return <><SiteHeader/><main className="section-wrap" style={{maxWidth:680,minHeight:'55vh',paddingTop:'5rem',paddingBottom:'5rem'}}>
    <div className="section-kicker">CODEXIA SYSTEMS / INVITACIÓN</div>
    <h1 className="internal-title">Tu invitación <em>te espera.</em></h1>
    <p className="internal-intro">Confirma si deseas incorporarte a Codexia Systems. La cuenta solo se crea cuando aceptas.</p>
    {!valid && <div className="portal-alert error"><CircleAlert size={17}/>El enlace no es válido o está incompleto.</div>}
    {error && <div className="portal-alert error" role="alert"><CircleAlert size={17}/>{error}</div>}
    {message && <div className="portal-alert success" role="status"><CheckCircle2 size={17}/>{message}</div>}
    {valid && !message && <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:24}}>
      <button className="button button-primary" disabled={busy} onClick={()=>void respond('accept')}><ShieldCheck size={16}/>{busy&&action==='accept'?'Procesando…':'Aceptar invitación'}</button>
      <button className="copy-button" disabled={busy} onClick={()=>void respond('reject')}><XCircle size={16}/>{busy&&action==='reject'?'Procesando…':'Rechazar invitación'}</button>
    </div>}
    <p className="portal-muted" style={{marginTop:24}}>Si aceptas, recibirás otro correo con tu dirección de acceso y un enlace seguro para crear tu contraseña. Si rechazas, no se creará ninguna cuenta.</p>
    <Link to="/" className="copy-button">Volver a Codexia Systems</Link>
  </main><SiteFooter/></>
}
