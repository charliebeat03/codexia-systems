import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { parseDiscoveryForm, type DiscoveryForm } from '../lib/discovery-form-parser.js'
import { Activity, ArrowDownToLine, BriefcaseBusiness, CheckCircle2, CircleAlert, FileText, FolderKanban, KeyRound, LogOut, Plus, RefreshCw, Send, ShieldCheck, Trash2, Users } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { SiteFooter, SiteHeader } from '../components/SiteShell'
import { useAuth } from '../auth/AuthProvider'
import { isAdminRole, isStaffRole, supabase } from '../lib/supabase'
import type { TableRow } from '../lib/database.types'

type Lead = Omit<TableRow<'leads'>, 'status'> & { status: 'new'|'reviewing'|'proposal'|'won'|'closed'|'rejected' }
type Project = Omit<TableRow<'projects'>, 'status'> & { status: 'planning'|'active'|'paused'|'completed'|'archived'; github_repo_url?:string|null; github_repo_visibility?:'private'|'public' }
type Profile = { id:string; email:string; display_name:string; role:string; is_active:boolean; deactivated_at:string|null }
type WorkCase = { id:string; lead_id:string; project_id:string|null; client_id:string|null; title:string; status:string; created_at:string }
type ProjectRequirement = { id:string; case_id:string; project_id:string|null; requirement_type:'functional'|'non_functional'|'business_rule'|'constraint'; title:string; description:string; acceptance_criteria:string; priority:string; status:'not_started'|'in_progress'|'completed'|'blocked'; weight:number; visibility:'internal'|'client'; created_at:string }
type ProjectDeliverable = { id:string; case_id:string; project_id:string|null; title:string; description:string; status:'planned'|'in_progress'|'review'|'accepted'|'blocked'; weight:number; visibility:'internal'|'client'; due_at:string|null; github_issue_url:string|null; github_pull_request_url:string|null; github_milestone_url:string|null; github_release_url:string|null; github_signals:Array<{kind:string;status:string;title:string;number:number|null;url:string}>; github_signal_checked_at:string|null; created_at:string }
type DeliveryProgress = { project_id:string; calculated_progress:number; tracked_items:number }
type DiscoveryFormRecord = { id:string; case_id:string; title:string; description:string; status:string; current_version:number; created_at:string; updated_at:string }
type DiscoveryReview = { workCase:{id:string;title:string;status:string}; events:Array<{id:string;event_type:string;summary:string;created_at:string}>; submissions:Array<{id:string;status:string;respondent_name:string|null;respondent_email:string|null;submitted_at:string|null;created_at:string;updated_at:string;answers:Array<{question_id:string;question_title?:string;answer:unknown}>;documents:Array<{id:string;file_name:string;content_type:string|null;file_size:number;downloadUrl:string|null}>}>; documents:Array<{id:string;file_name:string;content_type:string|null;file_size:number;downloadUrl:string|null}> }
type Invitation = { id:string; email:string; display_name:string; role:'client'|'team'|'admin'; status:'pending'|'accepted'|'rejected'|'expired'|'revoked'; created_at:string; expires_at:string; responded_at:string|null; email_status:string; email_attempted_at:string|null; email_event_at:string|null; email_detail:string|null }
type Update = Omit<TableRow<'project_updates'>, 'visibility'> & { visibility: 'internal'|'client' }
type DocumentRow = Omit<TableRow<'project_documents'>, 'visibility'> & { visibility: 'internal'|'client' }
const leadStatuses = [{value:'new',label:'Nueva'},{value:'reviewing',label:'En revisión'},{value:'proposal',label:'Propuesta'},{value:'won',label:'Convertida'},{value:'closed',label:'Cerrada'},{value:'rejected',label:'Rechazada'}]
const projectStatuses = [{value:'planning',label:'Planificación'},{value:'active',label:'Activo'},{value:'paused',label:'Pausado'},{value:'completed',label:'Completado'},{value:'archived',label:'Archivado'}]
const dateLabel = (value:string) => new Intl.DateTimeFormat('es',{dateStyle:'medium'}).format(new Date(value))

export default function PortalPage() {
  const { user, session, role, loading, configured, signOut } = useAuth()
  const staff = isStaffRole(role)
  const admin = isAdminRole(role)
  const [leads,setLeads] = useState<Lead[]>([])
  const [projects,setProjects] = useState<Project[]>([])
  const [workCases,setWorkCases] = useState<WorkCase[]>([])
  const [discoveryCaseId,setDiscoveryCaseId] = useState('')
  const [discoveryForms,setDiscoveryForms] = useState<DiscoveryFormRecord[]>([])
  const [discoveryReview,setDiscoveryReview] = useState<DiscoveryReview|null>(null)
  const [reviewLoading,setReviewLoading] = useState(false)
  const [discoveryRecipientEmail,setDiscoveryRecipientEmail] = useState('')
  const [discoveryLinkUrl,setDiscoveryLinkUrl] = useState('')
  const [publishingFormId,setPublishingFormId] = useState('')
  const [profiles,setProfiles] = useState<Profile[]>([])
  const [invitations,setInvitations] = useState<Invitation[]>([])
  const [updates,setUpdates] = useState<Update[]>([])
  const [documents,setDocuments] = useState<DocumentRow[]>([])
  const [requirements,setRequirements] = useState<ProjectRequirement[]>([])
  const [deliverables,setDeliverables] = useState<ProjectDeliverable[]>([])
  const [deliveryProgress,setDeliveryProgress] = useState<DeliveryProgress[]>([])
  const [selectedProject,setSelectedProject] = useState('')
  const [repoUrl,setRepoUrl] = useState('')
  const [githubSyncBusy,setGithubSyncBusy] = useState(false)
  const [busy,setBusy] = useState(false)
  const [feedback,setFeedback] = useState('')
  const [error,setError] = useState('')
  const [tab,setTab] = useState<'overview'|'leads'|'projects'|'updates'|'users'|'discovery'>('overview')
  const [discoverySource,setDiscoverySource] = useState('# Formulario: Descubrimiento inicial\nDescripción: Ayúdanos a comprender tu negocio y lo que necesitas resolver.\n\n## Sobre tu necesidad\n**¿Qué problema deseas resolver?** [RESPUESTA LARGA] [OBLIGATORIA]\nAyuda: Cuéntanoslo con tus propias palabras. No necesitas conocer términos técnicos.\n**¿Qué tipo de solución imaginas?** [SELECCIÓN ÚNICA] [OBLIGATORIA] [OTRO]\n- Una página o sitio web\n- Una aplicación\n- Un sistema de gestión\n- Automatizar una tarea\n**¿Ya tienes una solución funcionando?** [SÍ/NO]\n**Cuéntanos qué herramientas utilizas actualmente** [RESPUESTA LARGA]\nMostrar si: "¿Ya tienes una solución funcionando?" = "Sí"\n\n## Material de referencia\n**Adjunta documentos, imágenes o ejemplos** [ARCHIVOS OPCIONALES] [OPCIONAL]')
  const [discoveryPreview,setDiscoveryPreview] = useState<DiscoveryForm|null>(null)
  const [showProjectForm,setShowProjectForm] = useState(false)
  const [projectForm,setProjectForm] = useState({name:'',summary:'',client_id:'',target_date:''})
  const [updateForm,setUpdateForm] = useState({title:'',body:'',visibility:'client' as 'client'|'internal'})
  const [requirementForm,setRequirementForm] = useState({requirement_type:'functional' as ProjectRequirement['requirement_type'],title:'',description:'',acceptance_criteria:'',priority:'normal',weight:'1',visibility:'internal' as 'client'|'internal'})
  const [deliverableForm,setDeliverableForm] = useState({title:'',description:'',weight:'1',visibility:'client' as 'client'|'internal',due_at:'',github_issue_url:'',github_pull_request_url:'',github_milestone_url:'',github_release_url:''})
  const [file,setFile] = useState<File|null>(null)
  const [fileVisibility,setFileVisibility] = useState<'client'|'internal'>('client')
  const [inviteForm,setInviteForm] = useState({displayName:'',email:'',role:'client' as 'client'|'team'|'admin'})
  const [inviteBusy,setInviteBusy] = useState(false)
  const [showInactiveUsers,setShowInactiveUsers] = useState(false)
  const [passwordForm,setPasswordForm] = useState({password:'',confirmation:''})

  const load = useCallback(async () => {
    if (!supabase || !user) return
    setBusy(true); setError('')
    try {
      const projectQuery = supabase.from('projects').select('*').order('created_at',{ascending:false})
      const [projectResult, leadResult, profileResult, caseResult] = await Promise.all([
        projectQuery,
        staff ? supabase.from('leads').select('*').order('created_at',{ascending:false}).limit(100) : Promise.resolve({data:[],error:null} as any),
        staff ? (supabase as any).from('profiles').select('id,email,display_name,role,is_active,deactivated_at').order('display_name') : Promise.resolve({data:[],error:null} as any),
        staff ? (supabase as any).from('work_cases').select('id,lead_id,project_id,client_id,title,status,created_at').order('created_at',{ascending:false}) : Promise.resolve({data:[],error:null} as any),
      ])
      if (projectResult.error) throw projectResult.error
      if (leadResult.error) throw leadResult.error
      if (profileResult.error) throw profileResult.error
      if (caseResult.error) throw caseResult.error
      const projectRows = (projectResult.data || []) as Project[]
      setProjects(projectRows); setLeads((leadResult.data || []) as Lead[]); setProfiles((profileResult.data || []) as Profile[]); setWorkCases((caseResult.data || []) as WorkCase[])
      if (!discoveryCaseId && caseResult.data?.[0]?.id) setDiscoveryCaseId(caseResult.data[0].id)
      if (session && staff) {
        const invitationResponse = await fetch('/api/invitations', { method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token}, body:JSON.stringify({action:'list'}) })
        const invitationPayload = await invitationResponse.json()
        if (!invitationResponse.ok) throw new Error(invitationPayload.error || 'No se pudieron cargar las invitaciones.')
        setInvitations((invitationPayload.invitations || []) as Invitation[])
      }
      const ids = projectRows.map(project=>project.id)
      if (ids.length) {
        const [updatesResult,documentsResult,requirementsResult,deliverablesResult,progressResult] = await Promise.all([
          supabase.from('project_updates').select('*').in('project_id',ids).order('created_at',{ascending:false}),
          supabase.from('project_documents').select('*').in('project_id',ids).order('created_at',{ascending:false}),
          (supabase as any).from('project_requirements').select('*').in('project_id',ids).order('created_at',{ascending:false}),
          (supabase as any).from('project_deliverables').select('*').in('project_id',ids).order('created_at',{ascending:false}),
          (supabase as any).from('project_delivery_progress').select('*').in('project_id',ids),
        ])
        if (updatesResult.error) throw updatesResult.error
        if (documentsResult.error) throw documentsResult.error
        if (requirementsResult.error) throw requirementsResult.error
        if (deliverablesResult.error) throw deliverablesResult.error
        if (progressResult.error) throw progressResult.error
        setUpdates((updatesResult.data || []) as Update[]); setDocuments((documentsResult.data || []) as DocumentRow[])
        setRequirements((requirementsResult.data || []) as ProjectRequirement[]); setDeliverables((deliverablesResult.data || []) as ProjectDeliverable[]); setDeliveryProgress((progressResult.data || []) as DeliveryProgress[])
      } else { setUpdates([]); setDocuments([]); setRequirements([]); setDeliverables([]); setDeliveryProgress([]) }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los datos del portal.')
    } finally { setBusy(false) }
  },[user,staff,session,discoveryCaseId])

  useEffect(()=>{ if (user && configured) void load() },[user,configured,load])
  useEffect(()=>{ if (tab==='discovery' && discoveryCaseId && session) { void loadDiscoveryForms(discoveryCaseId); void loadDiscoveryReview(discoveryCaseId) } },[tab,discoveryCaseId,session])
  useEffect(()=>{
    if (!admin || !session) return
    const refreshInvitations = async () => {
      try {
        const response = await fetch('/api/invitations', { method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token}, body:JSON.stringify({action:'list'}) })
        if (response.ok) {
          const payload = await response.json()
          const next = (payload.invitations || []) as Invitation[]
          const beforeRejected = invitations.filter(invitation=>invitation.status==='rejected').length
          const afterRejected = next.filter(invitation=>invitation.status==='rejected').length
          if (afterRejected > beforeRejected) setFeedback('Notificación: una persona ha rechazado una invitación.')
          setInvitations(next)
        }
      } catch { /* The next refresh or manual reload can recover transient network errors. */ }
    }
    const timer = window.setInterval(()=>void refreshInvitations(), 20000)
    return ()=>window.clearInterval(timer)
  },[admin,session,invitations])
  useEffect(()=>{ if (!selectedProject && projects[0]) setSelectedProject(projects[0].id) },[projects,selectedProject])
  const selected = useMemo(()=>projects.find(project=>project.id===selectedProject) || projects[0] || null,[projects,selectedProject])
  useEffect(()=>{ setRepoUrl(selected?.github_repo_url||'') },[selected?.id,selected?.github_repo_url])
  const visibleUpdates = useMemo(()=>updates.filter(update=>update.project_id===selected?.id),[updates,selected])
  const visibleDocuments = useMemo(()=>documents.filter(document=>document.project_id===selected?.id),[documents,selected])
  const visibleRequirements = useMemo(()=>requirements.filter(item=>item.project_id===selected?.id),[requirements,selected])
  const visibleDeliverables = useMemo(()=>deliverables.filter(item=>item.project_id===selected?.id),[deliverables,selected])
  const selectedProgress = useMemo(()=>deliveryProgress.find(item=>item.project_id===selected?.id)||null,[deliveryProgress,selected])
  const selectedCase = useMemo(()=>workCases.find(item=>item.project_id===selected?.id)||null,[workCases,selected])
  const progressForProject = (project:Project) => { const item=deliveryProgress.find(entry=>entry.project_id===project.id); return item&&item.tracked_items>0?item.calculated_progress:project.progress }
  const selectedProgressValue = selected ? progressForProject(selected) : 0
  const profileName = profiles.find(profile=>profile.id===user?.id)?.display_name?.trim() || user?.user_metadata?.full_name?.trim() || 'Usuario'

  async function logActivity(entityType:string,entityId:string,action:string,summary:string) {
    if (!supabase || !user) return
    const { error:logError } = await supabase.from('activity_log').insert({actor_id:user.id,entity_type:entityType,entity_id:entityId,action,summary})
    if (logError) console.warn('No se pudo registrar la actividad',logError.message)
  }

  async function updateLeadStatus(lead:Lead,status:Lead['status']) {
    if (!supabase || !admin) return
    setError(''); setFeedback('')
    const {error:changeError} = await supabase.from('leads').update({status}).eq('id',lead.id)
    if (changeError) {setError(changeError.message);return}
    await logActivity('lead',lead.id,'status_changed',`Estado de consulta actualizado: ${status}`)
    setFeedback('Estado de la consulta actualizado.'); await load()
  }

  async function createProject(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !user || !admin) return
    setBusy(true); setError(''); setFeedback('')
    const {data,error:createError} = await supabase.from('projects').insert({name:projectForm.name.trim(),summary:projectForm.summary.trim(),client_id:projectForm.client_id || null,target_date:projectForm.target_date || null,status:'planning',progress:0}).select().single()
    if (createError) {setError(createError.message);setBusy(false);return}
    await logActivity('project',data.id,'created',`Proyecto creado: ${data.name}`)
    setProjectForm({name:'',summary:'',client_id:'',target_date:''});setShowProjectForm(false);setSelectedProject(data.id);setFeedback('Proyecto creado correctamente.');await load()
  }

  async function syncGithubSignals() {
    if(!session?.access_token||!selected)return
    setGithubSyncBusy(true);setError('');setFeedback('')
    try{
      const response=await fetch('/api/github/sync-deliverables',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({projectId:selected.id})})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error||'No se pudieron actualizar las señales de GitHub.')
      setFeedback(result.message||'Se actualizaron las señales de GitHub.')
      await load()
    }catch(cause){setError(cause instanceof Error?cause.message:'No se pudieron actualizar las señales de GitHub.')}
    finally{setGithubSyncBusy(false)}
  }

  async function saveProjectRepository(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(!supabase||!selected||!admin)return
    const value=repoUrl.trim()
    if(value){
      try{
        const parsed=new URL(value)
        const parts=parsed.pathname.split('/').filter(Boolean)
        if(parsed.protocol!=='https:'||parsed.hostname.toLowerCase()!=='github.com'||parts.length!==2||!parts.every(part=>/^[A-Za-z0-9_.-]+$/.test(part))){setError('Introduce un enlace HTTPS válido de un repositorio GitHub.');return}
      }catch{setError('Introduce un enlace HTTPS válido de un repositorio GitHub.');return}
    }
    const {error:saveError}=await (supabase as any).from('projects').update({github_repo_url:value||null}).eq('id',selected.id)
    if(saveError){setError(saveError.message);return}
    if(selectedCase&&user) await (supabase as any).from('work_case_events').insert({case_id:selectedCase.id,actor_id:user.id,event_type:'github_repository_linked',summary:value?'Se vinculó un repositorio GitHub al proyecto.':'Se quitó el enlace al repositorio GitHub.',metadata:{project_id:selected.id}})
    setFeedback('Repositorio GitHub vinculado al proyecto.')
    await load()
  }

  async function changeProjectStatus(status:Project['status']) {
    if (!supabase || !selected || !staff) return
    const {error:changeError} = await supabase.from('projects').update({status}).eq('id',selected.id)
    if (changeError) {setError(changeError.message);return}
    if(selectedCase) await (supabase as any).from('work_cases').update({status:status==='completed'||status==='archived'?'closed':'active',updated_at:new Date().toISOString()}).eq('id',selectedCase.id)
    if(selectedCase&&user) await (supabase as any).from('work_case_events').insert({case_id:selectedCase.id,actor_id:user.id,event_type:'project_status_changed',summary:'El estado del proyecto cambió a '+status+'.',metadata:{project_id:selected.id,status}})
    await logActivity('project',selected.id,'status_changed',`Estado del proyecto actualizado: ${status}`)
    setFeedback('Estado del proyecto actualizado.'); await load()
  }

  async function changeProgress(value:number) {
    if (!supabase || !selected || !staff) return
    const {error:changeError} = await supabase.from('projects').update({progress:value}).eq('id',selected.id)
    if (changeError) {setError(changeError.message);return}
    if(selectedCase&&user) await (supabase as any).from('work_case_events').insert({case_id:selectedCase.id,actor_id:user.id,event_type:'manual_progress_estimate',summary:'Se actualizó la estimación manual de progreso a '+value+'%.',metadata:{project_id:selected.id,progress:value}})
    await logActivity('project',selected.id,'progress_changed',`Progreso actualizado a ${value}%`)
    setFeedback('Progreso actualizado.'); await load()
  }

  async function createUpdate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !user || !selected || !staff) return
    setBusy(true);setError('');setFeedback('')
    const {data,error:createError} = await supabase.from('project_updates').insert({project_id:selected.id,author_id:user.id,title:updateForm.title.trim(),body:updateForm.body.trim(),visibility:updateForm.visibility}).select().single()
    if (createError) {setError(createError.message);setBusy(false);return}
    await logActivity('project_update',data.id,'created',`Actualización publicada: ${data.title}`)
    setUpdateForm({title:'',body:'',visibility:'client'});setFeedback('Actualización publicada.');await load()
  }

  async function createRequirement(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !user || !selected || !selectedCase || !admin) return
    const weight=Number(requirementForm.weight)
    if (!Number.isFinite(weight) || weight<=0 || weight>1000) { setError('El peso debe estar entre 0 y 1000.'); return }
    setBusy(true);setError('');setFeedback('')
    const {error:createError}=await (supabase as any).from('project_requirements').insert({
      case_id:selectedCase.id,project_id:selected.id,requirement_type:requirementForm.requirement_type,
      title:requirementForm.title.trim(),description:requirementForm.description.trim(),
      acceptance_criteria:requirementForm.acceptance_criteria.trim(),priority:requirementForm.priority,
      weight,visibility:requirementForm.visibility,created_by:user.id,
    })
    if(createError){setError(createError.message);setBusy(false);return}
    setRequirementForm({requirement_type:'functional',title:'',description:'',acceptance_criteria:'',priority:'normal',weight:'1',visibility:'internal'})
    await (supabase as any).from('work_case_events').insert({case_id:selectedCase.id,actor_id:user.id,event_type:'requirement_created',summary:'Se añadió un requisito: '+requirementForm.title.trim()+'.',metadata:{project_id:selected.id,requirement_type:requirementForm.requirement_type}})
    setFeedback('Requisito añadido al alcance del proyecto.');await load()
  }

  async function updateRequirementStatus(item:ProjectRequirement,status:ProjectRequirement['status']) {
    if(!supabase||!staff)return
    const {error:updateError}=await (supabase as any).from('project_requirements').update({status}).eq('id',item.id)
    if(updateError){setError(updateError.message);return}
    if(selectedCase&&user) await (supabase as any).from('work_case_events').insert({case_id:selectedCase.id,actor_id:user.id,event_type:'requirement_status_changed',summary:'Se actualizó el estado del requisito: '+item.title+'.',metadata:{requirement_id:item.id,status}})
    setFeedback('Estado del requisito actualizado.');await load()
  }

  async function createDeliverable(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !user || !selected || !selectedCase || !admin) return
    const weight=Number(deliverableForm.weight)
    if (!Number.isFinite(weight) || weight<=0 || weight>1000) { setError('El peso debe estar entre 0 y 1000.'); return }
    for(const value of [deliverableForm.github_issue_url,deliverableForm.github_pull_request_url,deliverableForm.github_milestone_url,deliverableForm.github_release_url]) if(value.trim()){try{const url=new URL(value.trim());if(url.protocol!=='https:'||url.hostname!=='github.com'||url.pathname.split('/').filter(Boolean).length<2){setError('Las referencias GitHub deben ser enlaces HTTPS de github.com.');return}}catch{setError('Una referencia GitHub no tiene un enlace válido.');return}}
    setBusy(true);setError('');setFeedback('')
    const {error:createError}=await (supabase as any).from('project_deliverables').insert({
      case_id:selectedCase.id,project_id:selected.id,title:deliverableForm.title.trim(),
      description:deliverableForm.description.trim(),weight,visibility:deliverableForm.visibility,
      due_at:deliverableForm.due_at||null,github_issue_url:deliverableForm.github_issue_url.trim()||null,github_pull_request_url:deliverableForm.github_pull_request_url.trim()||null,github_milestone_url:deliverableForm.github_milestone_url.trim()||null,github_release_url:deliverableForm.github_release_url.trim()||null,created_by:user.id,
    })
    if(createError){setError(createError.message);setBusy(false);return}
    setDeliverableForm({title:'',description:'',weight:'1',visibility:'client',due_at:'',github_issue_url:'',github_pull_request_url:'',github_milestone_url:'',github_release_url:''})
    await (supabase as any).from('work_case_events').insert({case_id:selectedCase.id,actor_id:user.id,event_type:'deliverable_created',summary:'Se añadió un entregable: '+deliverableForm.title.trim()+'.',metadata:{project_id:selected.id}})
    setFeedback('Entregable añadido al proyecto.');await load()
  }

  async function updateDeliverableStatus(item:ProjectDeliverable,status:ProjectDeliverable['status']) {
    if(!supabase||!staff)return
    const {error:updateError}=await (supabase as any).from('project_deliverables').update({status,completed_at:status==='accepted'?new Date().toISOString():null}).eq('id',item.id)
    if(updateError){setError(updateError.message);return}
    if(selectedCase&&user) await (supabase as any).from('work_case_events').insert({case_id:selectedCase.id,actor_id:user.id,event_type:'deliverable_status_changed',summary:'Se actualizó el estado del entregable: '+item.title+'.',metadata:{deliverable_id:item.id,status}})
    setFeedback('Estado del entregable actualizado.');await load()
  }

  async function uploadDocument(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!supabase || !user || !selected || !staff || !file) return
    if (file.size > 10*1024*1024) {setError('El archivo supera el límite de 10 MB.');return}
    const allowed = ['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/zip']
    if (!allowed.includes(file.type)) {setError('Tipo de archivo no permitido.');return}
    setBusy(true);setError('');setFeedback('')
    const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g,'-').slice(-100) || 'archivo'
    const storagePath = `${selected.id}/${crypto.randomUUID()}-${safeName}`
    const {error:uploadError} = await supabase.storage.from('project-documents').upload(storagePath,file,{contentType:file.type,upsert:false})
    if (uploadError) {setError(uploadError.message);setBusy(false);return}
    const {data,error:metadataError} = await supabase.from('project_documents').insert({project_id:selected.id,uploaded_by:user.id,storage_path:storagePath,file_name:file.name,content_type:file.type,visibility:fileVisibility}).select().single()
    if (metadataError) {
      await supabase.storage.from('project-documents').remove([storagePath])
      setError(`El archivo se subió pero no se pudo registrar. Se intentó revertir la carga: ${metadataError.message}`);setBusy(false);return
    }
    await logActivity('project_document',data.id,'uploaded',`Documento añadido: ${file.name}`)
    setFile(null);setFeedback('Documento añadido al proyecto.');await load()
  }

  async function openDocument(document:DocumentRow) {
    if (!supabase) return
    const {data,error:downloadError} = await supabase.storage.from('project-documents').createSignedUrl(document.storage_path,60)
    if (downloadError || !data?.signedUrl) {setError(downloadError?.message || 'No se pudo generar el enlace privado.');return}
    window.open(data.signedUrl,'_blank','noopener,noreferrer')
  }

  async function changeOwnPassword(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !user) return
    if (passwordForm.password.length < 10) { setError('La contraseña debe tener al menos 10 caracteres.'); return }
    if (passwordForm.password !== passwordForm.confirmation) { setError('Las contraseñas no coinciden.'); return }
    setInviteBusy(true); setError(''); setFeedback('')
    const { error:passwordError } = await supabase.auth.updateUser({ password: passwordForm.password })
    setInviteBusy(false)
    if (passwordError) { setError(passwordError.message); return }
    setPasswordForm({password:'',confirmation:''})
    setFeedback('Tu contraseña se actualizó correctamente.')
  }

  function previewDiscoveryForm() {
    try {
      const parsed = parseDiscoveryForm(discoverySource)
      setDiscoveryPreview(parsed)
      setError('')
      setFeedback('Formulario interpretado correctamente. Esta vista previa todavía no lo guarda ni lo envía.')
    } catch (err) {
      setDiscoveryPreview(null)
      setError(err instanceof Error ? err.message : 'No se pudo interpretar el formulario.')
      setFeedback('')
    }
  }

  async function loadDiscoveryForms(caseId:string) {
    if (!session || !caseId) { setDiscoveryForms([]); return }
    try {
      const response=await fetch('/api/discovery/forms',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'list',caseId})})
      const result=await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudieron cargar los formularios.')
      setDiscoveryForms((result.forms || []) as DiscoveryFormRecord[])
    } catch(err) { setError(err instanceof Error?err.message:'No se pudieron cargar los formularios.') }
  }

  async function loadDiscoveryReview(caseId:string) {
    if (!session || !caseId) { setDiscoveryReview(null); return }
    setReviewLoading(true)
    try {
      const response=await fetch('/api/discovery/review',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({caseId})})
      const result=await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudieron cargar las respuestas del expediente.')
      setDiscoveryReview(result as DiscoveryReview)
    } catch(err) { setError(err instanceof Error?err.message:'No se pudieron cargar las respuestas.') }
    finally { setReviewLoading(false) }
  }

  async function publishDiscoveryForm(form:DiscoveryFormRecord) {
    if (!session || !discoveryRecipientEmail.trim()) { setError('Indica el correo del destinatario.'); return }
    setPublishingFormId(form.id);setError('');setFeedback('');setDiscoveryLinkUrl('')
    try {
      const response=await fetch('/api/discovery/forms',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'publish',formId:form.id,recipientEmail:discoveryRecipientEmail})})
      const result=await response.json()
      if (result.url) setDiscoveryLinkUrl(result.url)
      if (!response.ok) throw new Error(result.message || result.error || 'No se pudo enviar el formulario.')
      setFeedback(result.message || 'Enlace creado.')
      await loadDiscoveryForms(discoveryCaseId)
    } catch(err) { setError(err instanceof Error?err.message:'No se pudo enviar el formulario.') }
    finally { setPublishingFormId('') }
  }

  async function revokeDiscoveryForm(form:DiscoveryFormRecord) {
    if (!session || !window.confirm('¿Cerrar "'+form.title+'" y revocar todos sus enlaces activos?')) return
    setInviteBusy(true);setError('');setFeedback('')
    try {
      const response=await fetch('/api/discovery/forms',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'revoke',formId:form.id})})
      const result=await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo cerrar el formulario.')
      setFeedback(result.message || 'Formulario cerrado.')
      await loadDiscoveryForms(discoveryCaseId)
    } catch(err) { setError(err instanceof Error?err.message:'No se pudo cerrar el formulario.') }
    finally { setInviteBusy(false) }
  }

  async function saveDiscoveryDraft() {
    if (!session || !discoveryCaseId || !discoveryPreview) return
    setInviteBusy(true);setError('');setFeedback('')
    try {
      const response=await fetch('/api/discovery/forms',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'create',caseId:discoveryCaseId,sourceText:discoverySource})})
      const result=await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo guardar el borrador.')
      setFeedback('Formulario guardado como borrador. Todavía no se ha enviado al cliente.')
      await loadDiscoveryForms(discoveryCaseId)
    } catch(err) { setError(err instanceof Error?err.message:'No se pudo guardar el formulario.') }
    finally { setInviteBusy(false) }
  }

  async function inviteUser(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!session || !admin) return
    setInviteBusy(true);setError('');setFeedback('')
    try {
      const response = await fetch('/api/invitations',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:'invite',email:inviteForm.email,displayName:inviteForm.displayName,role:inviteForm.role})})
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo enviar la invitación.')
      setInviteForm({displayName:'',email:'',role:'client'});setFeedback(result.message || 'Invitación enviada.');await load()
    } catch(err) { setError(err instanceof Error?err.message:'No se pudo invitar al usuario.') }
    finally {setInviteBusy(false)}
  }

  async function deleteProject(project:Project) {
    if (!session || !admin) return
    const confirmed = window.confirm('¿Eliminar definitivamente “' + project.name + '”? Se borrarán sus actualizaciones y documentos asociados. Esta acción no se puede deshacer.')
    if (!confirmed) return
    setBusy(true);setError('');setFeedback('')
    try {
      const response = await fetch('/api/admin/projects',{method:'DELETE',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({projectId:project.id})})
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo eliminar el proyecto.')
      setSelectedProject('')
      setFeedback(result.message || 'Proyecto eliminado.')
      await load()
    } catch(err) { setError(err instanceof Error?err.message:'No se pudo eliminar el proyecto.') }
    finally { setBusy(false) }
  }

  async function deleteUser(profile:Profile) {
    if (!session || !admin || profile.id===user?.id || profile.role==='owner' || profile.is_active===false) return
    if (role!=='owner' && profile.role!=='client') return
    const confirmed = window.confirm(
      '¿Retirar el acceso de ' + (profile.display_name || profile.email) + '? La cuenta quedará bloqueada, pero se conservarán sus documentos, proyectos e historial. Si tiene tareas pendientes o en curso, se reasignarán a tu cuenta. Esta acción puede revertirse desde Usuarios inactivos.'
    )
    if (!confirmed) return
    setInviteBusy(true);setError('');setFeedback('')
    try {
      const response = await fetch('/api/admin/users',{method:'DELETE',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({userId:profile.id,reassignTasks:true})})
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo retirar el acceso.')
      setFeedback(result.message || 'Acceso retirado. El historial se conservó.')
      await load()
    } catch(err) { setError(err instanceof Error?err.message:'No se pudo retirar el acceso.') }
    finally { setInviteBusy(false) }
  }

  async function reactivateUser(profile:Profile) {
    if (!session || role!=='owner' || profile.is_active!==false || profile.role==='owner') return
    if (!window.confirm('¿Reactivar el acceso de ' + (profile.display_name || profile.email) + '? La persona deberá iniciar sesión nuevamente.')) return
    setInviteBusy(true);setError('');setFeedback('')
    try {
      const response = await fetch('/api/admin/users',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({action:'reactivate',userId:profile.id})})
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo reactivar la cuenta.')
      setFeedback(result.message || 'Cuenta reactivada.')
      await load()
    } catch(err) { setError(err instanceof Error?err.message:'No se pudo reactivar la cuenta.') }
    finally { setInviteBusy(false) }
  }

  async function changeUserRole(profile:Profile,nextRole:'client'|'team'|'admin') {
    if (!session || !admin) return
    setError('');setFeedback('')
    try {
      const response = await fetch('/api/admin/users',{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({userId:profile.id,role:nextRole})})
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo cambiar el rol.')
      setFeedback(result.message || 'Rol actualizado.');await load()
    } catch(err) {setError(err instanceof Error?err.message:'No se pudo cambiar el rol.')}
  }

  if (loading) return <><SiteHeader/><main className="section-wrap portal-loading"><RefreshCw className="spin"/> Preparando tu espacio…</main><SiteFooter/></>
  if (!user) return <Navigate to="/acceso" replace/>
  if (!configured || !supabase) return <><SiteHeader/><main className="section-wrap portal-loading"><CircleAlert/> La conexión con la plataforma todavía no está configurada. <Link to="/acceso">Volver al acceso</Link></main><SiteFooter/></>

  return <><SiteHeader/><main id="contenido" className="section-wrap portal-page">
    <div className="portal-top"><div><div className="section-kicker">CODEXIA SYSTEMS / ÁREA PRIVADA</div><h1 className="internal-title">Hola, <em>{String(profileName).split(' ')[0]}.</em></h1><p className="internal-intro">{staff?'Gestiona consultas, proyectos y comunicación con clientes.':'Aquí puedes seguir el estado de tus proyectos y consultar sus documentos.'}</p></div><div className="portal-top-actions"><span className="role-pill"><ShieldCheck size={14}/>{role==='owner'?'Propietario':role==='admin'?'Administrador':role==='team'?'Equipo':'Cliente'}</span>{staff&&<Link className="copy-button" to="/panel/crm"><BriefcaseBusiness size={15}/> Abrir CRM</Link>}<button className="copy-button" onClick={()=>void signOut()}><LogOut size={15}/> Cerrar sesión</button></div></div>
    {error&&<div className="portal-alert error" role="alert"><CircleAlert size={17}/>{error}</div>}{feedback&&<div className="portal-alert success" role="status"><CheckCircle2 size={17}/>{feedback}</div>}
    <details className="portal-section"><summary style={{cursor:'pointer',fontWeight:700}}><KeyRound size={16} style={{display:'inline',verticalAlign:'middle',marginRight:8}}/>Seguridad de mi cuenta</summary><form className="portal-editor" onSubmit={changeOwnPassword}><p className="portal-muted">Cambia tu contraseña cuando lo necesites. Usa una contraseña única de al menos 10 caracteres.</p><div className="form-row"><label>Nueva contraseña<input type="password" required minLength={10} autoComplete="new-password" value={passwordForm.password} onChange={e=>setPasswordForm(old=>({...old,password:e.target.value}))}/></label><label>Confirmar contraseña<input type="password" required minLength={10} autoComplete="new-password" value={passwordForm.confirmation} onChange={e=>setPasswordForm(old=>({...old,confirmation:e.target.value}))}/></label></div><button className="button button-primary" disabled={inviteBusy}><KeyRound size={15}/>Actualizar contraseña</button></form></details>
    {staff&&<div className="portal-stats"><article><span><Users size={16}/> Consultas</span><strong>{leads.length}</strong><small>{leads.filter(lead=>lead.status==='new').length} nuevas</small></article><article><span><FolderKanban size={16}/> Proyectos</span><strong>{projects.length}</strong><small>{projects.filter(project=>project.status==='active').length} activos</small></article><article><span><Activity size={16}/> Actualizaciones</span><strong>{updates.length}</strong><small>En todos los proyectos</small></article></div>}
    {staff&&<nav className="portal-tabs" aria-label="Secciones del panel">{([{id:'overview',label:'Resumen'},{id:'leads',label:'Solicitudes'},{id:'projects',label:'Proyectos'},{id:'updates',label:'Actualizaciones'},...(admin?[{id:'users',label:'Equipo'} as const,{id:'discovery',label:'Formularios'} as const]:[])] as const).map(item=><button type="button" key={item.id} aria-pressed={tab===item.id} className={tab===item.id?'active':''} onClick={()=>setTab(item.id)}>{item.label}</button>)}</nav>}
    {(!staff||tab==='overview'||tab==='projects'||tab==='updates')&&<section className="portal-section"><div className="portal-section-heading"><div><div className="section-kicker">{staff?'SEGUIMIENTO':'TU ESPACIO'}</div><h2>{staff&&tab==='overview'?'Proyectos recientes':staff&&tab==='updates'?'Comunicación de proyectos':'Tus proyectos'}</h2></div>{staff&&admin&&<button className="button button-primary" onClick={()=>setShowProjectForm(!showProjectForm)}><Plus size={16}/> Nuevo proyecto</button>}</div><p className="portal-muted">Los proyectos completados o archivados permanecen en el historial. Eliminar es definitivo y también retira sus documentos.</p>
      {showProjectForm&&<form className="portal-editor" onSubmit={createProject}><div className="form-row"><label>Nombre del proyecto *<input required maxLength={120} value={projectForm.name} onChange={e=>setProjectForm(old=>({...old,name:e.target.value}))}/></label><label>Cliente<select value={projectForm.client_id} onChange={e=>setProjectForm(old=>({...old,client_id:e.target.value}))}><option value="">Sin asignar</option>{profiles.filter(profile=>profile.role==='client').map(profile=><option key={profile.id} value={profile.id}>{profile.display_name||profile.id}</option>)}</select></label></div><label>Resumen<textarea rows={3} maxLength={1000} value={projectForm.summary} onChange={e=>setProjectForm(old=>({...old,summary:e.target.value}))}/></label><label>Fecha objetivo<input type="date" value={projectForm.target_date} onChange={e=>setProjectForm(old=>({...old,target_date:e.target.value}))}/></label><div className="portal-form-actions"><button className="button button-primary" disabled={busy}>Crear proyecto</button><button type="button" className="copy-button" onClick={()=>setShowProjectForm(false)}>Cancelar</button></div></form>}
      {projects.length===0?<div className="portal-empty"><BriefcaseBusiness size={25}/><strong>Aún no hay proyectos asignados.</strong><p>Cuando se cree o asigne un proyecto, aparecerá aquí.</p></div>:<div className="portal-project-layout"><div className="portal-project-list">{projects.map(project=><button type="button" key={project.id} aria-pressed={selected?.id===project.id} className={`portal-project-item ${selected?.id===project.id?'selected':''}`} onClick={()=>setSelectedProject(project.id)}><span className="project-item-top"><strong>{project.name}</strong><small>{progressForProject(project)}%</small></span><span className="project-progress"><i style={{width:`${progressForProject(project)}%`}}/></span><small>{projectStatuses.find(status=>status.value===project.status)?.label || project.status}</small></button>)}</div>
      {selected&&<article className="portal-project-detail"><div className="portal-project-detail-top"><div><span className="project-status-dot"/>{projectStatuses.find(status=>status.value===selected.status)?.label}</div><div className="portal-top-actions">{staff&&<select aria-label="Estado del proyecto" value={selected.status} onChange={e=>void changeProjectStatus(e.target.value as Project['status'])}>{projectStatuses.map(status=><option key={status.value} value={status.value}>{status.label}</option>)}</select>}{admin&&<button type="button" className="copy-button" disabled={busy} onClick={()=>void deleteProject(selected)}><Trash2 size={15}/> Eliminar</button>}</div></div><h3>{selected.name}</h3><p>{selected.summary||'No se ha añadido un resumen para este proyecto.'}</p>{selected.github_repo_url&&<p><a href={selected.github_repo_url} target="_blank" rel="noreferrer">Abrir repositorio en GitHub</a></p>}{admin&&<form className="portal-editor compact" onSubmit={saveProjectRepository}><label>Repositorio GitHub<input type="url" value={repoUrl} onChange={e=>setRepoUrl(e.target.value)} placeholder="https://github.com/organizacion/repositorio"/></label><button className="button button-secondary" disabled={busy}>Guardar enlace del repositorio</button><p className="portal-muted">Codexia guarda el enlace, pero no concede permisos sobre el código. Los repositorios privados siguen protegidos por los permisos configurados en GitHub.</p></form>}<div className="portal-progress-label"><span>Progreso</span><strong>{selectedProgressValue}%</strong></div><div className="portal-progress-large"><i style={{width:`${selectedProgressValue}%`}}/></div>{selectedProgress&&selectedProgress.tracked_items>0?<p className="portal-muted">Calculado automáticamente a partir de {selectedProgress.tracked_items} requisitos y entregables ponderados.</p>:<>{staff&&<label className="progress-control">Estimación manual (hasta registrar requisitos y entregables) <input type="range" min="0" max="100" step="5" value={selected.progress} onChange={e=>void changeProgress(Number(e.target.value))}/></label>}<p className="portal-muted">El progreso ponderado aparecerá cuando se registren los primeros requisitos o entregables.</p></>}<div className="portal-project-dates"><span>Inicio: {selected.start_date?dateLabel(selected.start_date):'Por definir'}</span><span>Objetivo: {selected.target_date?dateLabel(selected.target_date):'Por definir'}</span></div>
        <div className="portal-subsection"><h4>Requisitos y alcance</h4>{visibleRequirements.length?visibleRequirements.map(item=><article className="portal-update-card" key={item.id}><div><strong>{item.title}</strong><small>{item.requirement_type==='functional'?'Funcional':item.requirement_type==='non_functional'?'No funcional':item.requirement_type==='business_rule'?'Regla de negocio':'Restricción'} · Prioridad {item.priority} · Peso {item.weight}</small></div>{item.description&&<p>{item.description}</p>}{item.acceptance_criteria&&<p><strong>Criterios de aceptación:</strong> {item.acceptance_criteria}</p>}<div className="portal-top-actions"><span>{item.visibility==='client'?'Visible para cliente':'Interno'}</span>{staff&&<select aria-label={'Estado del requisito '+item.title} value={item.status} onChange={e=>void updateRequirementStatus(item,e.target.value as ProjectRequirement['status'])}><option value="not_started">Sin comenzar</option><option value="in_progress">En curso</option><option value="completed">Completado</option><option value="blocked">Bloqueado</option></select>}</div></article>):<p className="portal-muted">Aún no se han definido requisitos para este proyecto.</p>}{admin&&selectedCase&&<form className="portal-editor compact" onSubmit={createRequirement}><h4>Añadir requisito</h4><label>Tipo<select value={requirementForm.requirement_type} onChange={e=>setRequirementForm(old=>({...old,requirement_type:e.target.value as ProjectRequirement['requirement_type']}))}><option value="functional">Funcional</option><option value="non_functional">No funcional</option><option value="business_rule">Regla de negocio</option><option value="constraint">Restricción</option></select></label><label>Título *<input required maxLength={180} value={requirementForm.title} onChange={e=>setRequirementForm(old=>({...old,title:e.target.value}))}/></label><label>Descripción<textarea rows={2} maxLength={2000} value={requirementForm.description} onChange={e=>setRequirementForm(old=>({...old,description:e.target.value}))}/></label><label>Criterios de aceptación<textarea rows={2} maxLength={2000} value={requirementForm.acceptance_criteria} onChange={e=>setRequirementForm(old=>({...old,acceptance_criteria:e.target.value}))}/></label><div className="form-row"><label>Prioridad<select value={requirementForm.priority} onChange={e=>setRequirementForm(old=>({...old,priority:e.target.value}))}><option value="low">Baja</option><option value="normal">Normal</option><option value="high">Alta</option><option value="critical">Crítica</option></select></label><label>Peso<input type="number" min="0.01" max="1000" step="0.01" value={requirementForm.weight} onChange={e=>setRequirementForm(old=>({...old,weight:e.target.value}))}/></label></div><label>Visibilidad<select value={requirementForm.visibility} onChange={e=>setRequirementForm(old=>({...old,visibility:e.target.value as 'client'|'internal'}))}><option value="internal">Solo equipo</option><option value="client">Visible para cliente</option></select></label><button className="button button-secondary" disabled={busy}><Plus size={15}/> Añadir requisito</button></form>}{staff&&!selectedCase&&<p className="portal-muted">Este proyecto todavía no está vinculado a un expediente unificado. Los requisitos se habilitarán al enlazarlo.</p>}</div>
        <div className="portal-subsection"><div className="portal-section-heading"><h4>Entregables</h4>{admin&&selected.github_repo_url&&<button type="button" className="copy-button" disabled={githubSyncBusy} onClick={()=>void syncGithubSignals()}><RefreshCw size={15}/>{githubSyncBusy?'Consultando GitHub…':'Actualizar señales GitHub'}</button>}</div>{visibleDeliverables.length?visibleDeliverables.map(item=><article className="portal-update-card" key={item.id}><div><strong>{item.title}</strong><small>Peso {item.weight} · {item.visibility==='client'?'Visible para cliente':'Interno'}{item.due_at?' · Fecha objetivo '+dateLabel(item.due_at):''}</small></div>{item.description&&<p>{item.description}</p>}{item.github_signals?.length>0&&<div className="portal-top-actions">{item.github_signals.map((signal,index)=><a key={signal.kind+index} href={signal.url} target="_blank" rel="noreferrer">{signal.kind==='pull_request'?'PR':signal.kind==='milestone'?'Milestone':signal.kind==='release'?'Release':'Issue'}: {signal.status}</a>)}</div>}{(item.github_issue_url||item.github_pull_request_url||item.github_milestone_url||item.github_release_url)&&<div className="portal-top-actions">{item.github_issue_url&&<a href={item.github_issue_url} target="_blank" rel="noreferrer">Issue</a>}{item.github_pull_request_url&&<a href={item.github_pull_request_url} target="_blank" rel="noreferrer">Pull request</a>}{item.github_milestone_url&&<a href={item.github_milestone_url} target="_blank" rel="noreferrer">Milestone</a>}{item.github_release_url&&<a href={item.github_release_url} target="_blank" rel="noreferrer">Release</a>}</div>}{staff&&<div className="portal-top-actions"><select aria-label={'Estado del entregable '+item.title} value={item.status} onChange={e=>void updateDeliverableStatus(item,e.target.value as ProjectDeliverable['status'])}><option value="planned">Planificado</option><option value="in_progress">En curso</option><option value="review">En revisión</option><option value="accepted">Aceptado</option><option value="blocked">Bloqueado</option></select></div>}</article>):<p className="portal-muted">Todavía no hay entregables definidos.</p>}{admin&&selectedCase&&<form className="portal-editor compact" onSubmit={createDeliverable}><h4>Añadir entregable</h4><label>Título *<input required maxLength={180} value={deliverableForm.title} onChange={e=>setDeliverableForm(old=>({...old,title:e.target.value}))}/></label><label>Descripción<textarea rows={2} maxLength={2000} value={deliverableForm.description} onChange={e=>setDeliverableForm(old=>({...old,description:e.target.value}))}/></label><div className="form-row"><label>Peso<input type="number" min="0.01" max="1000" step="0.01" value={deliverableForm.weight} onChange={e=>setDeliverableForm(old=>({...old,weight:e.target.value}))}/></label><label>Fecha objetivo<input type="date" value={deliverableForm.due_at} onChange={e=>setDeliverableForm(old=>({...old,due_at:e.target.value}))}/></label></div><div className="form-row"><label>Issue GitHub (opcional)<input type="url" value={deliverableForm.github_issue_url} onChange={e=>setDeliverableForm(old=>({...old,github_issue_url:e.target.value}))}/></label><label>Pull request (opcional)<input type="url" value={deliverableForm.github_pull_request_url} onChange={e=>setDeliverableForm(old=>({...old,github_pull_request_url:e.target.value}))}/></label></div><div className="form-row"><label>Milestone (opcional)<input type="url" value={deliverableForm.github_milestone_url} onChange={e=>setDeliverableForm(old=>({...old,github_milestone_url:e.target.value}))}/></label><label>Release (opcional)<input type="url" value={deliverableForm.github_release_url} onChange={e=>setDeliverableForm(old=>({...old,github_release_url:e.target.value}))}/></label></div><label>Visibilidad<select value={deliverableForm.visibility} onChange={e=>setDeliverableForm(old=>({...old,visibility:e.target.value as 'client'|'internal'}))}><option value="client">Visible para cliente</option><option value="internal">Solo equipo</option></select></label><button className="button button-secondary" disabled={busy}><Plus size={15}/> Añadir entregable</button></form>}{admin&&selected.github_repo_url&&<p className="portal-muted">Las señales se consultan en modo solo lectura. Para repositorios privados, configura un token GitHub de solo lectura en GITHUB_TOKEN dentro de Vercel.</p>}</div>
        <div className="portal-subsection"><h4>Actualizaciones</h4>{visibleUpdates.length?visibleUpdates.map(update=><article className="portal-update-card" key={update.id}><div><strong>{update.title}</strong><small>{dateLabel(update.created_at)} · {update.visibility==='client'?'Visible para cliente':'Interna'}</small></div><p>{update.body}</p></article>):<p className="portal-muted">Todavía no hay actualizaciones para este proyecto.</p>}</div>
        {staff&&<form className="portal-editor compact" onSubmit={createUpdate}><h4>Publicar actualización</h4><label>Título *<input required maxLength={120} value={updateForm.title} onChange={e=>setUpdateForm(old=>({...old,title:e.target.value}))}/></label><label>Mensaje *<textarea required minLength={3} maxLength={2000} rows={3} value={updateForm.body} onChange={e=>setUpdateForm(old=>({...old,body:e.target.value}))}/></label><label>Visibilidad<select value={updateForm.visibility} onChange={e=>setUpdateForm(old=>({...old,visibility:e.target.value as 'client'|'internal'}))}><option value="client">Visible para el cliente</option><option value="internal">Solo equipo</option></select></label><button className="button button-primary" disabled={busy}><Send size={15}/> Publicar</button></form>}
        <div className="portal-subsection"><h4>Documentos</h4>{visibleDocuments.length?visibleDocuments.map(document=><div className="portal-document" key={document.id}><span><FileText size={17}/><span><strong>{document.file_name}</strong><small>{document.visibility==='client'?'Compartido con cliente':'Interno'} · {dateLabel(document.created_at)}</small></span></span><button className="copy-button" onClick={()=>void openDocument(document)}><ArrowDownToLine size={15}/> Abrir</button></div>):<p className="portal-muted">No hay documentos compartidos.</p>}{staff&&<form className="portal-upload" onSubmit={uploadDocument}><label>Adjuntar documento (máx. 10 MB)<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.zip" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><label>Visibilidad<select value={fileVisibility} onChange={e=>setFileVisibility(e.target.value as 'client'|'internal')}><option value="client">Visible para el cliente</option><option value="internal">Solo equipo</option></select></label><button className="button button-secondary" disabled={!file||busy}><Plus size={15}/> Subir documento</button></form>}</div>
      </article>}</div>}
    </section>}
    {staff&&tab==='leads'&&<section className="portal-section"><div className="portal-section-heading"><div><div className="section-kicker">CRM / ENTRADAS</div><h2>Consultas recibidas</h2></div><button className="copy-button" onClick={()=>void load()}><RefreshCw size={15}/> Actualizar</button></div>{leads.length===0?<div className="portal-empty"><Users size={25}/><strong>No hay consultas registradas.</strong></div>:<div className="portal-leads">{leads.map(lead=><article className="portal-lead-card" key={lead.id}><div className="portal-lead-top"><div><strong>{lead.name}</strong><a href={`mailto:${lead.email}`}>{lead.email}</a></div><small>{dateLabel(lead.created_at)}</small></div><div className="portal-lead-tags"><span>{lead.service}</span>{lead.budget&&<span>{lead.budget}</span>}{lead.organization&&<span>{lead.organization}</span>}</div><p>{lead.details}</p>{lead.features&&<p><strong>Necesidades:</strong> {lead.features}</p>}<div className="portal-lead-bottom"><span>{lead.timing||'Sin plazo indicado'}</span><select aria-label={`Estado de consulta de ${lead.name}`} value={lead.status} disabled={!admin} onChange={e=>void updateLeadStatus(lead,e.target.value as Lead['status'])}>{leadStatuses.map(status=><option key={status.value} value={status.value}>{status.label}</option>)}</select></div></article>)}</div>}</section>}
    {staff&&tab==='updates'&&<section className="portal-section"><div className="portal-section-heading"><div><div className="section-kicker">HISTORIAL</div><h2>Actividad reciente</h2></div></div>{updates.length?updates.map(update=><article className="portal-update-card" key={update.id}><div><strong>{update.title}</strong><small>{projects.find(project=>project.id===update.project_id)?.name||'Proyecto'} · {dateLabel(update.created_at)}</small></div><p>{update.body}</p></article>):<div className="portal-empty"><Activity size={25}/><strong>Sin actualizaciones todavía.</strong></div>}</section>}
    {staff&&admin&&tab==='discovery'&&<section className="portal-section"><div className="portal-section-heading"><div><div className="section-kicker">DESCUBRIMIENTO / FORMULARIOS</div><h2>Preparar un formulario para el cliente</h2></div></div><p className="portal-muted">Redacta el formulario con ChatGPT fuera de Codexia y pega aquí el formato estructurado. Codexia solo interpreta las etiquetas definidas, no genera preguntas con IA ni envía nada automáticamente.</p><label>Expediente<select value={discoveryCaseId} onChange={event=>{setDiscoveryCaseId(event.target.value);setDiscoveryPreview(null);setDiscoveryLinkUrl('');setDiscoveryReview(null);if(event.target.value)void loadDiscoveryReview(event.target.value)}}><option value="">Selecciona una solicitud</option>{workCases.map(item=><option key={item.id} value={item.id}>{item.title} · {item.status}</option>)}</select></label>{workCases.length===0&&<p className="portal-muted">Todavía no hay expedientes. Las solicitudes existentes aparecerán aquí después de aplicar la migración del expediente unificado.</p>}<div className="portal-editor"><label>Texto del formulario<textarea value={discoverySource} onChange={event=>{setDiscoverySource(event.target.value);setDiscoveryPreview(null)}} rows={16} maxLength={60000} spellCheck={false} placeholder="# Formulario: título&#10;Descripción: ...&#10;## Sección&#10;**Pregunta** [RESPUESTA CORTA] [OBLIGATORIA]"/></label><div className="portal-top-actions"><button type="button" className="button button-primary" onClick={previewDiscoveryForm}>Validar y previsualizar</button><button type="button" className="button button-secondary" disabled={!discoveryPreview||!discoveryCaseId||inviteBusy} onClick={()=>void saveDiscoveryDraft()}>{inviteBusy?'Guardando…':'Guardar borrador'}</button><span className="portal-muted">{discoverySource.length.toLocaleString('es')} / 60 000 caracteres</span></div></div>{discoveryForms.length>0&&<div className="portal-user-list"><h4>Formularios guardados para este expediente</h4><label>Correo del cliente<input type="email" value={discoveryRecipientEmail} onChange={event=>setDiscoveryRecipientEmail(event.target.value)} placeholder="cliente@correo.com"/></label>{discoveryForms.map(item=><article className="portal-user-row" key={item.id}><div><strong>{item.title}</strong><small>Versión {item.current_version} · {item.status==='draft'?'Borrador':item.status==='published'?'Publicado':item.status==='revoked'?'Revocado':'Completado'} · {dateLabel(item.updated_at)}</small></div><div className="portal-top-actions">{item.status==='draft'&&<button type="button" className="copy-button" disabled={publishingFormId===item.id||!discoveryRecipientEmail.trim()} onClick={()=>void publishDiscoveryForm(item)}>{publishingFormId===item.id?'Enviando…':'Enviar enlace'}</button>}{item.status!=='revoked'&&item.status!=='completed'&&<button type="button" className="copy-button" disabled={inviteBusy} onClick={()=>void revokeDiscoveryForm(item)}>Revocar</button>}</div></article>)}</div>}{discoveryLinkUrl&&<div className="portal-alert" role="status"><div><strong>Enlace seguro del formulario</strong><p>{discoveryLinkUrl}</p><button type="button" className="copy-button" onClick={()=>void navigator.clipboard?.writeText(discoveryLinkUrl)}>Copiar enlace</button></div></div>}{discoveryPreview&&<div className="portal-user-list"><div className="portal-section-heading"><div><h3>{discoveryPreview.title}</h3>{discoveryPreview.description&&<p className="portal-muted">{discoveryPreview.description}</p>}</div><span className="role-pill">{discoveryPreview.sections.reduce((total,section)=>total+section.questions.length,0)} preguntas</span></div>{discoveryPreview.sections.map(section=><section className="portal-editor" key={section.id}><h4>{section.title}</h4>{section.questions.map((question,index)=><article className="portal-user-row" key={question.id}><div><strong>{index+1}. {question.title} {question.required&&<span aria-label="Obligatoria">*</span>}</strong><small>{({short_text:'Respuesta corta',long_text:'Respuesta larga',email:'Correo electrónico',number:'Número',date:'Fecha',single_choice:'Selección única',multiple_choice:'Selección múltiple',yes_no:'Sí o no',file:'Archivos'} as Record<string,string>)[question.type]}{question.allowOther?' · Permite otra opción':''}{question.condition?' · Condicional: '+question.condition.questionTitle+' = '+question.condition.equals:''}</small>{question.help&&<p className="portal-muted">{question.help}</p>}{question.options.length>0&&<ul>{question.options.map(option=><li key={option}>{option}</li>)}{question.allowOther&&<li>Otra opción</li>}</ul>}</div></article>)}</section>)}</div>}<div className="portal-user-list discovery-review-list"><div className="portal-section-heading"><div><h3>Historial del expediente</h3><p className="portal-muted">Decisiones, formularios y cambios importantes.</p></div></div>{discoveryReview?.events?.length?discoveryReview.events.map(event=><article className="portal-user-row" key={event.id}><div><strong>{event.summary}</strong><small>{event.event_type.replace(/_/g,' ')} · {dateLabel(event.created_at)}</small></div></article>):<p className="portal-muted">Todavía no hay movimientos registrados.</p>}</div>
      <div className="portal-user-list discovery-review-list"><div className="portal-section-heading"><div><h3>Respuestas recibidas</h3><p className="portal-muted">Consulta los borradores y las respuestas enviadas por el cliente para este expediente.</p></div><button type="button" className="copy-button" disabled={reviewLoading||!discoveryCaseId} onClick={()=>void loadDiscoveryReview(discoveryCaseId)}><RefreshCw size={15}/>{reviewLoading?'Actualizando…':'Actualizar'}</button></div>{reviewLoading?<p className="portal-muted">Cargando respuestas…</p>:!discoveryReview?.submissions.length?<div className="portal-empty"><FileText size={22}/><strong>Aún no hay respuestas.</strong><p>Cuando el cliente guarde o envíe un formulario, aparecerá aquí.</p></div>:discoveryReview.submissions.map(submission=><article className="portal-user-row discovery-response-card" key={submission.id}><div><strong>{submission.respondent_name||'Respuesta del cliente'}</strong><small>{submission.respondent_email||'Correo no disponible'} · {submission.status==='submitted'?'Enviada':'Borrador'} · {dateLabel(submission.submitted_at||submission.updated_at)}</small><div className="discovery-response-answers">{submission.answers.map(answer=><div key={answer.question_id}><strong>{answer.question_title||answer.question_id}</strong><p>{Array.isArray(answer.answer)?answer.answer.join(', '):typeof answer.answer==='object'?JSON.stringify(answer.answer):String(answer.answer??'')}</p></div>)}</div>{submission.documents.map(document=><p key={document.id}><FileText size={14}/> {document.file_name} {document.downloadUrl&&<a href={document.downloadUrl} target="_blank" rel="noreferrer">Abrir archivo</a>}</p>)}</div></article>)}</div></section>}
    {staff&&admin&&tab==='users'&&<section className="portal-section"><div className="portal-section-heading"><div><div className="section-kicker">ACCESOS / EQUIPO Y CLIENTES</div><h2>Administrar usuarios</h2></div></div><form className="portal-editor" onSubmit={inviteUser}><h4>Invitar una cuenta</h4><div className="form-row"><label>Nombre *<input required minLength={2} maxLength={100} value={inviteForm.displayName} onChange={e=>setInviteForm(old=>({...old,displayName:e.target.value}))}/></label><label>Correo electrónico *<input required type="email" maxLength={160} value={inviteForm.email} onChange={e=>setInviteForm(old=>({...old,email:e.target.value}))}/></label></div><label>Rol inicial<select value={inviteForm.role} onChange={e=>setInviteForm(old=>({...old,role:e.target.value as 'client'|'team'|'admin'}))}><option value="client">Cliente</option><option value="team">Equipo</option>{role==='owner'&&<option value="admin">Administrador</option>}</select></label><button className="button button-primary" disabled={inviteBusy}><Send size={15}/>{inviteBusy?'Enviando invitación…':'Enviar invitación'}</button><p className="portal-muted">La invitación no crea una cuenta todavía. La persona recibirá un enlace para aceptar o rechazar. Si acepta, configurará y confirmará su contraseña en ese mismo enlace.</p></form><div className="portal-user-list"><div className="portal-section-heading"><h4>{showInactiveUsers?'Usuarios inactivos':'Usuarios activos'}</h4><button type="button" className="copy-button" onClick={()=>setShowInactiveUsers(value=>!value)}>{showInactiveUsers?'Ver activos':'Ver inactivos'}</button></div>{profiles.filter(profile=>(profile.is_active!==false)===!showInactiveUsers).length===0?<p className="portal-muted">{showInactiveUsers?'No hay usuarios inactivos.':'No hay usuarios activos.'}</p>:profiles.filter(profile=>(profile.is_active!==false)===!showInactiveUsers).map(profile=><article className="portal-user-row" key={profile.id}><div><strong>{profile.display_name||'Usuario sin nombre'}</strong><small>{profile.email || profile.id} · {profile.role==='owner'?'Propietario':profile.role==='admin'?'Administrador':profile.role==='team'?'Equipo':'Cliente'}{profile.is_active===false?' · Acceso retirado':''}</small></div><div className="portal-top-actions">{profile.is_active!==false?<><select aria-label={`Rol de ${profile.display_name||profile.id}`} value={profile.role} disabled={profile.id===user?.id || profile.role==='owner' || (profile.role==='admin' && role!=='owner')} onChange={e=>void changeUserRole(profile,e.target.value as 'client'|'team'|'admin')}><option value="client">Cliente</option><option value="team">Equipo</option>{role==='owner'&&<option value="admin">Administrador</option>}{profile.role==='owner'&&<option value="owner">Propietario</option>}</select>{profile.id!==user?.id && profile.role!=='owner' && (role==='owner' || profile.role==='client') && <button type="button" className="copy-button" disabled={inviteBusy} onClick={()=>void deleteUser(profile)}><ShieldCheck size={14}/> Retirar acceso</button>}</>:role==='owner'&&<button type="button" className="copy-button" disabled={inviteBusy} onClick={()=>void reactivateUser(profile)}><RefreshCw size={14}/> Reactivar</button>}</div></article>)}</div><div className="portal-user-list"><h4>Invitaciones enviadas</h4>{invitations.some(invitation=>invitation.status==='rejected')&&<div className="portal-alert" role="status"><CircleAlert size={17}/>Una o más personas han rechazado una invitación. Revisa el estado en esta lista.</div>}{invitations.length===0?<p className="portal-muted">Todavía no hay invitaciones registradas.</p>:invitations.map(invitation=><article className="portal-user-row" key={invitation.id}><div><strong>{invitation.display_name} · {invitation.email}</strong><small>{invitation.role==='admin'?'Administrador':invitation.role==='team'?'Equipo':'Cliente'} · Enviada {dateLabel(invitation.created_at)}{invitation.status==='pending'?' · Caduca '+dateLabel(invitation.expires_at):invitation.responded_at?' · Respondida '+dateLabel(invitation.responded_at):''}</small></div><span className={'role-pill'}>{invitation.status==='pending'?'Pendiente':invitation.status==='accepted'?'Aceptada':invitation.status==='rejected'?'Rechazada':invitation.status==='expired'?'Caducada':'Revocada'}</span></article>)}</div></section>}
    <div className="portal-bottom-note"><ShieldCheck size={16}/> El acceso a consultas, proyectos y documentos se controla mediante políticas de seguridad en la base de datos. <Link to="/privacidad">Privacidad</Link></div>
  </main><SiteFooter/></>
}
