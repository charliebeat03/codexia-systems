import { createClient } from '@supabase/supabase-js'

const clean=(value,max=500)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max)
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const send=(res,status,payload)=>res.status(status).json(payload)

function adminClient(){
  const url=clean(process.env.SUPABASE_URL,300).replace(/\/$/,'')
  const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!url||!key)return null
  try{if(new URL(url).protocol!=='https:'&&new URL(url).hostname!=='localhost')return null;return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}})}catch{return null}
}

function repoIdentity(value){
  try{
    const url=new URL(value)
    if(url.protocol!=='https:'||url.hostname.toLowerCase()!=='github.com')return null
    const parts=url.pathname.split('/').filter(Boolean)
    if(parts.length!==2)return null
    return {owner:parts[0],repo:parts[1].replace(/\.git$/i,'')}
  }catch{return null}
}

function parseReference(value,kind,identity){
  try{
    const url=new URL(value)
    if(url.protocol!=='https:'||url.hostname.toLowerCase()!=='github.com')return null
    const parts=url.pathname.split('/').filter(Boolean)
    if(parts.length<4||parts[0].toLowerCase()!==identity.owner.toLowerCase()||parts[1].replace(/\.git$/i,'').toLowerCase()!==identity.repo.toLowerCase())return null
    if(kind==='issue'&&parts[2]==='issues'&&/^\d+$/.test(parts[3]))return {api:'/issues/'+parts[3],url:url.href}
    if(kind==='pull_request'&&parts[2]==='pull'&&/^\d+$/.test(parts[3]))return {api:'/pulls/'+parts[3],url:url.href}
    if(kind==='milestone'&&parts[2]==='milestones'&&/^\d+$/.test(parts[3]))return {api:'/milestones/'+parts[3],url:url.href}
    if(kind==='release'&&parts[2]==='releases'&&parts[3]==='tag'&&parts[4])return {api:'/releases/tags/'+encodeURIComponent(parts.slice(4).join('/')),url:url.href}
    if(kind==='release'&&parts[2]==='releases'&&/^\d+$/.test(parts[3]))return {api:'/releases/'+parts[3],url:url.href}
    return null
  }catch{return null}
}

async function githubGet(path,token){
  const response=await fetch('https://api.github.com'+path,{headers:{
    Accept:'application/vnd.github+json',
    Authorization:'Bearer '+token,
    'X-GitHub-Api-Version':'2022-11-28',
    'User-Agent':'Codexia-Systems-Delivery-Sync',
  }})
  const payload=await response.json().catch(()=>({}))
  if(!response.ok){
    const message=response.status===404?'No se encontró el recurso o el token no tiene acceso al repositorio.':response.status===401||response.status===403?'GitHub rechazó el token o alcanzó el límite de solicitudes.':'GitHub respondió '+response.status+'.'
    throw new Error(message)
  }
  return payload
}

function normalizeSignal(kind,payload,url){
  let status='unknown'
  if(kind==='pull_request')status=payload.merged?'merged':payload.state==='closed'?'closed':'open'
  else if(kind==='issue'||kind==='milestone')status=payload.state==='closed'?'closed':'open'
  else if(kind==='release')status=payload.draft?'draft':payload.published_at?'published':'unpublished'
  return {kind,status,title:clean(payload.title||payload.name||payload.tag_name||kind,180),number:payload.number||null,url}
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Vary','Authorization')
  if(req.method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{error:'Método no permitido.'})}
  let body
  try{body=typeof req.body==='string'?JSON.parse(req.body):(req.body||{})}catch{return send(res,400,{error:'Solicitud no válida.'})}
  const projectId=clean(body.projectId,64)
  if(!uuid.test(projectId))return send(res,400,{error:'Proyecto no válido.'})
  const token=String(req.headers?.authorization||'').match(/^Bearer\s+(.+)$/i)?.[1]
  if(!token)return send(res,401,{error:'Debes iniciar sesión.'})
  const db=adminClient()
  if(!db)return send(res,503,{error:'El servicio de proyectos no está configurado.'})
  const {data:auth,error:authError}=await db.auth.getUser(token)
  if(authError||!auth.user)return send(res,401,{error:'La sesión no es válida.'})
  if(!['owner','admin'].includes(auth.user.app_metadata?.role))return send(res,403,{error:'Solo propietario y administrador pueden sincronizar referencias GitHub.'})
  const {data:profile,error:profileError}=await db.from('profiles').select('is_active').eq('id',auth.user.id).maybeSingle()
  if(profileError||profile?.is_active!==true)return send(res,403,{error:'La cuenta no está activa.'})
  const githubToken=clean(process.env.GITHUB_TOKEN,500)
  if(!githubToken)return send(res,503,{error:'Falta configurar GITHUB_TOKEN en Vercel. Usa un token de solo lectura para el repositorio.'})
  const {data:project,error:projectError}=await db.from('projects').select('id,github_repo_url').eq('id',projectId).maybeSingle()
  if(projectError||!project)return send(res,404,{error:'No se encontró el proyecto.'})
  const identity=repoIdentity(project.github_repo_url)
  if(!identity)return send(res,422,{error:'Vincula primero una URL válida de github.com al proyecto.'})
  const {data:deliverables,error:deliverablesError}=await db.from('project_deliverables')
    .select('id,title,github_issue_url,github_pull_request_url,github_milestone_url,github_release_url')
    .eq('project_id',projectId).limit(50)
  if(deliverablesError)return send(res,502,{error:'No se pudieron cargar los entregables.'})
  const checkedAt=new Date().toISOString()
  let updated=0
  const failures=[]
  const items=deliverables||[]
  for(let offset=0;offset<items.length;offset+=10){
    const batch=items.slice(offset,offset+10)
    await Promise.all(batch.map(async item=>{
      try{
        const references=[
          ['issue',item.github_issue_url],
          ['pull_request',item.github_pull_request_url],
          ['milestone',item.github_milestone_url],
          ['release',item.github_release_url],
        ].filter(([,value])=>Boolean(value))
        const signals=await Promise.all(references.map(async ([kind,value])=>{
          const reference=parseReference(value,kind,identity)
          if(!reference)throw new Error('Una referencia GitHub no pertenece al repositorio vinculado o no tiene un formato admitido.')
          const payload=await githubGet('/repos/'+encodeURIComponent(identity.owner)+'/'+encodeURIComponent(identity.repo)+reference.api,githubToken)
          return normalizeSignal(kind,payload,reference.url)
        }))
        const {error:updateError}=await db.from('project_deliverables').update({github_signals:signals,github_signal_checked_at:checkedAt}).eq('id',item.id).eq('project_id',projectId)
        if(updateError)throw new Error('No se pudieron guardar las señales para '+item.title+'.')
        updated+=1
      }catch(error){failures.push(error instanceof Error?error.message:'Error consultando un entregable.')}
    }))
  }
  if(failures.length)return send(res,502,{error:failures[0],updated,failed:failures.length})
  const {data:workCase}=await db.from('work_cases').select('id').eq('project_id',projectId).maybeSingle()
  if(workCase) await db.from('work_case_events').insert({case_id:workCase.id,actor_id:auth.user.id,event_type:'github_signals_synced',summary:'Se actualizaron las señales de Issues, Pull Requests, Milestones y Releases.',metadata:{project_id:projectId,updated}})
  return send(res,200,{ok:true,checkedAt,updated,repo:project.github_repo_url,message:'Se actualizaron las señales de GitHub. Los estados de entrega no se modificaron automáticamente.'})
}
