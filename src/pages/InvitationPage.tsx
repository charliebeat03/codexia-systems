import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, CircleAlert, LoaderCircle, ShieldCheck, XCircle, Eye, EyeOff } from 'lucide-react'
import { SiteFooter, SiteHeader } from '../components/SiteShell'
import { supabase } from '../lib/supabase'

type InvitationInfo = { displayName:string; email:string; role:'admin'|'team'|'client'; expiresAt:string }
export default function InvitationPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') || ''
  const action = params.get('action') || ''
  const [invitation,setInvitation] = useState<InvitationInfo|null>(null)
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [password,setPassword] = useState('')
  const [confirmation,setConfirmation] = useState('')
  const [showPassword,setShowPassword] = useState(false)
  const [completed,setCompleted] = useState(false)

  useEffect(() => {
    let alive=true
    async function inspect(){
      if(!/^[a-f0-9]{64}$/.test(token)||!['accept','reject'].includes(action)){
        setError('El enlace no es válido o está incompleto. Solicita una nueva invitación al equipo.')
        setLoading(false);return
      }
      try{
        const response=await fetch('/api/invitations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'inspect',token})})
        const result=await response.json()
        if(!response.ok) throw new Error(result.error||'No se pudo verificar la invitación.')
        if(alive) setInvitation(result.invitation)
      }catch(cause){if(alive)setError(cause instanceof Error?cause.message:'No se pudo verificar la invitación.')}
      finally{if(alive)setLoading(false)}
    }
    void inspect()
    return()=>{alive=false}
  },[token,action])

  async function respond(event:FormEvent){
    event.preventDefault()
    if(!invitation||busy)return
    if(action==='accept'){
      if(password.length<10){setError('La contraseña debe tener al menos 10 caracteres.');return}
      if(password!==confirmation){setError('Las contraseñas no coinciden.');return}
    }
    setBusy(true);setError('');setMessage('')
    try{
      const response=await fetch('/api/invitations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token,...(action==='accept'?{password}:{})})})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error||'No se pudo procesar la invitación.')
      if(action==='reject'){
        setCompleted(true)
        setMessage('La invitación ha sido rechazada correctamente. Ya puedes cerrar esta pestaña.')
        return
      }
      if(!supabase)throw new Error('La cuenta se creó, pero el acceso no está configurado en este navegador. Entra desde la página de acceso.')
      const {error:loginError}=await supabase.auth.signInWithPassword({email:result.email||invitation.email,password})
      if(loginError)throw new Error('La cuenta fue activada, pero no pudimos iniciar la sesión automáticamente. Entra desde Acceso con tu correo y la contraseña que acabas de crear.')
      setCompleted(true)
      setMessage('Tu cuenta está activa. Abriendo tu espacio privado…')
      window.setTimeout(()=>navigate('/panel',{replace:true}),900)
    }catch(cause){setError(cause instanceof Error?cause.message:'No se pudo procesar la invitación.')}
    finally{setBusy(false)}
  }

  const roleLabel=invitation?.role==='admin'?'Administrador':invitation?.role==='team'?'Miembro del equipo':'Cliente'
  return <><SiteHeader/><main className="section-wrap" style={{maxWidth:680,minHeight:'55vh',paddingTop:'4rem',paddingBottom:'5rem'}}>
    <div className="section-kicker">CODEXIA SYSTEMS / INVITACIÓN</div>
    {loading?<div className="portal-empty"><LoaderCircle className="spin" size={26}/><strong>Verificando tu invitación…</strong></div>:completed?<section className="portal-empty" role="status"><CheckCircle2 size={42} color="var(--success,#16845b)"/><h1 className="internal-title">{action==='reject'?'Invitación rechazada':'¡Bienvenido al equipo!'}</h1><p>{message}</p>{action==='accept'&&<Link to="/panel" className="button button-primary">Ir a mi espacio</Link>}</section>:<>
      <h1 className="internal-title">{action==='accept'?'Activa tu acceso':'Rechazar invitación'}</h1>
      {invitation&&<><p className="internal-intro">Hola {invitation.displayName}. Has recibido una invitación a Codexia Systems como <strong>{roleLabel}</strong>.</p><div className="portal-alert"><ShieldCheck size={17}/><span>{invitation.email}</span></div></>}
      {error&&<div className="portal-alert error" role="alert"><CircleAlert size={17}/>{error}</div>}
      {invitation&&action==='accept'&&<form className="portal-editor" onSubmit={respond}>
        <p>Configura tu contraseña para crear y activar tu cuenta. No tendrás que esperar otro correo.</p>
        <label>Nueva contraseña<div style={{display:'flex',gap:8}}><input style={{flex:1}} type={showPassword?'text':'password'} autoComplete="new-password" required minLength={10} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo 10 caracteres"/><button type="button" className="copy-button" aria-label={showPassword?'Ocultar contraseña':'Mostrar contraseña'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>
        <label>Confirmar contraseña<input type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
        <button className="button button-primary" disabled={busy||password.length<10||password!==confirmation}><ShieldCheck size={16}/>{busy?'Activando cuenta…':'Aceptar invitación y crear mi cuenta'}</button>
      </form>}
      {invitation&&action==='reject'&&<form className="portal-editor" onSubmit={respond}><p>Si rechazas la invitación, no se creará ninguna cuenta ni se habilitará el acceso a Codexia Systems.</p><button className="copy-button" disabled={busy}><XCircle size={16}/>{busy?'Registrando rechazo…':'Confirmar rechazo'}</button></form>}
      <p className="portal-muted" style={{marginTop:24}}>El enlace es personal, de un solo uso y tiene una fecha de vencimiento.</p>
    </>}
    <Link to="/" className="copy-button">Volver a Codexia Systems</Link>
  </main><SiteFooter/></>
}
