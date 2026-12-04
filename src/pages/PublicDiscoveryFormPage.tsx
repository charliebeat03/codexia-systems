import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, CircleAlert, FileText, LoaderCircle, Send } from 'lucide-react'
import { SiteFooter, SiteHeader } from '../components/SiteShell'
import { supabase } from '../lib/supabase'
import type { DiscoveryForm, DiscoveryQuestion } from '../lib/discovery-form-parser.js'
import './discovery-form-page.css'

type PublicForm = { id:string; title:string; description:string; version:number; schema:DiscoveryForm }
type Submission = { id:string; status:'draft'|'submitted'; respondent_name:string|null; submitted_at:string|null }
type InspectResult = { form:PublicForm; submission:Submission|null; answers:Record<string,unknown>; canEdit:boolean }

function isVisible(question:DiscoveryQuestion, answers:Record<string,unknown>) {
  if (!question.condition) return true
  const value=answers[question.condition.questionId || '']
  if (Array.isArray(value)) return value.includes(question.condition.equals)
  return String(value ?? '')===question.condition.equals
}

function QuestionField({question,value,disabled,onChange,onUpload,uploading}:{question:DiscoveryQuestion;value:unknown;disabled:boolean;onChange:(value:unknown)=>void;onUpload?:(file:File)=>void;uploading?:boolean}) {
  const [other,setOther]=useState(typeof value==='string'&&value.startsWith('Otro:')?value.slice(5).trim():'')
  const [otherSelected,setOtherSelected]=useState(typeof value==='string'&&value.startsWith('Otro:'))
  const [otherMultiple,setOtherMultiple]=useState(Array.isArray(value)?String((value as string[]).find(item=>item.startsWith('Otro:'))||'').slice(5).trim():'')
  if(question.type==='short_text'||question.type==='email'||question.type==='number'||question.type==='date') {
    return <input type={question.type==='short_text'?'text':question.type==='email'?'email':question.type==='number'?'number':'date'} maxLength={question.type==='short_text'?500:undefined} aria-label={question.title} value={String(value??'')} disabled={disabled} onChange={event=>onChange(event.target.value)} />
  }
  if(question.type==='long_text') return <textarea aria-label={question.title} rows={4} maxLength={10000} value={String(value??'')} disabled={disabled} onChange={event=>onChange(event.target.value)} />
  if(question.type==='yes_no') return <div className="discovery-choice" role="group" aria-label={question.title}>{['Sí','No'].map(option=><label key={option}><input type="radio" name={question.id} checked={value===option} disabled={disabled} onChange={()=>onChange(option)}/>{option}</label>)}</div>
  if(question.type==='single_choice') return <><select aria-label={question.title} value={otherSelected?'__other__':String(value??'')} disabled={disabled} onChange={event=>{if(event.target.value==='__other__'){setOtherSelected(true);onChange('Otro: '+other)}else{setOtherSelected(false);setOther('');onChange(event.target.value)}}}><option value="">Selecciona una opción</option>{question.options.map(option=><option key={option} value={option}>{option}</option>)}{question.allowOther&&<option value="__other__">Otra opción</option>}</select>{otherSelected&&<input aria-label={'Otra opción para '+question.title} className="discovery-other" placeholder="Escribe tu opción" value={other} disabled={disabled} onChange={event=>{setOther(event.target.value);onChange('Otro: '+event.target.value)}}/>}</>
  if(question.type==='multiple_choice') {
    const selected=Array.isArray(value)?value as string[]:[]
    return <div className="discovery-choice-list" role="group" aria-label={question.title}>{question.options.map(option=><label key={option}><input type="checkbox" checked={selected.includes(option)} disabled={disabled} onChange={event=>onChange(event.target.checked?[...selected,option]:selected.filter(item=>item!==option))}/>{option}</label>)}{question.allowOther&&<label><input type="checkbox" checked={selected.some(item=>item.startsWith('Otro:'))} disabled={disabled} onChange={event=>onChange(event.target.checked?[...selected,'Otro: '+otherMultiple]:selected.filter(item=>!item.startsWith('Otro:')))}/>Otra opción</label>}{question.allowOther&&selected.some(item=>item.startsWith('Otro:'))&&<input className="discovery-other" placeholder="Escribe tu opción" value={otherMultiple} disabled={disabled} onChange={event=>{setOtherMultiple(event.target.value);onChange([...selected.filter(item=>!item.startsWith('Otro:')),'Otro: '+event.target.value])}}/>}</div>
  }
  if(question.type==='file') {
    const files=Array.isArray(value)?value as Array<{id:string;name:string;size:number}>:[]
    return <div className="discovery-file-upload"><input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.zip,application/pdf,image/jpeg,image/png,image/webp,text/plain,application/zip" disabled={disabled||uploading||files.length>=5} onChange={event=>{const selected=event.target.files?.[0];if(selected)onUpload?.(selected);event.target.value=''}}/><small>PDF, JPG, PNG, WEBP, TXT o ZIP. Máximo 10 MB por archivo y cinco archivos por pregunta.</small>{uploading&&<p className="discovery-file-note">Subiendo archivo de forma segura…</p>}{files.length>0&&<ul>{files.map(file=><li key={file.id}><FileText size={14}/>{file.name} <small>{(file.size/1024/1024).toFixed(2)} MB</small></li>)}</ul>}</div>
  }
  return null
}

export default function PublicDiscoveryFormPage() {
  const [params]=useSearchParams()
  const token=params.get('token')||''
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [uploadingQuestion,setUploadingQuestion]=useState('')
  const [form,setForm]=useState<PublicForm|null>(null)
  const [answers,setAnswers]=useState<Record<string,unknown>>({})
  const [respondentName,setRespondentName]=useState('')
  const [submitted,setSubmitted]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')

  useEffect(()=>{
    let alive=true
    async function inspect() {
      if(!token){setError('El enlace no contiene un token válido.');setLoading(false);return}
      try {
        const response=await fetch('/api/discovery/respond',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'inspect',token})})
        const result=await response.json()
        if(!response.ok)throw new Error(result.error||'No se pudo abrir el formulario.')
        if(!alive)return
        const data=result as InspectResult
        setForm(data.form);setAnswers(data.answers||{});setRespondentName(data.submission?.respondent_name||'')
        setSubmitted(data.submission?.status==='submitted'||!data.canEdit)
      } catch(cause) {if(alive)setError(cause instanceof Error?cause.message:'No se pudo abrir el formulario.')}
      finally {if(alive)setLoading(false)}
    }
    void inspect()
    return ()=>{alive=false}
  },[token])

  const questions=useMemo(()=>form?.schema.sections.flatMap(section=>section.questions)||[],[form])
  const visibleCount=questions.filter(question=>isVisible(question,answers)).length

  async function uploadDiscoveryFile(question:DiscoveryQuestion,file:File) {
    if(!token||!form||uploadingQuestion)return
    if(!supabase){setError('El servicio de archivos no está disponible en este momento.');return}
    if(file.size<=0||file.size>10*1024*1024){setError('Cada archivo debe pesar más de 0 y hasta 10 MB.');return}
    setUploadingQuestion(question.id);setError('');setMessage('')
    try {
      const details={token,questionId:question.id,fileName:file.name,contentType:file.type,fileSize:file.size}
      const preparedResponse=await fetch('/api/discovery/upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...details,action:'prepare'})})
      const prepared=await preparedResponse.json()
      if(!preparedResponse.ok)throw new Error(prepared.error||'No se pudo preparar la carga.')
      const {error:uploadError}=await supabase.storage.from(prepared.bucket).uploadToSignedUrl(prepared.path,prepared.uploadToken,file,{contentType:file.type})
      if(uploadError)throw new Error('No se pudo subir el archivo: '+uploadError.message)
      const finalResponse=await fetch('/api/discovery/upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...details,action:'finalize',path:prepared.path,submissionId:prepared.submissionId})})
      const finalized=await finalResponse.json()
      if(!finalResponse.ok)throw new Error(finalized.error||'No se pudo asociar el archivo al expediente.')
      setAnswers(old=>({...old,[question.id]:[...(Array.isArray(old[question.id])?old[question.id] as unknown[]:[]),finalized.document]}))
      setMessage('Archivo adjuntado correctamente. Puedes continuar respondiendo y guardar el borrador.')
    } catch(cause) {setError(cause instanceof Error?cause.message:'No se pudo adjuntar el archivo.')}
    finally {setUploadingQuestion('')}
  }

  async function save(action:'save'|'submit') {
    if(!form||saving||submitted||uploadingQuestion)return
    setSaving(true);setError('');setMessage('')
    try {
      const response=await fetch('/api/discovery/respond',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,token,answers,respondentName})})
      const result=await response.json()
      if(!response.ok)throw new Error(result.error||'No se pudieron guardar las respuestas.')
      if(action==='submit')setSubmitted(true)
      setMessage(result.message||'Respuestas guardadas.')
    } catch(cause) {setError(cause instanceof Error?cause.message:'No se pudo completar la operación.')}
    finally {setSaving(false)}
  }

  if(loading)return <><SiteHeader/><main className="discovery-public-shell"><LoaderCircle className="discovery-spin"/> Cargando formulario…</main><SiteFooter/></>
  if(error&&!form)return <><SiteHeader/><main className="discovery-public-shell"><div className="discovery-public-alert"><CircleAlert/>{error}</div><Link to="/" className="discovery-back"><ArrowLeft size={16}/> Volver a Codexia</Link></main><SiteFooter/></>
  if(!form)return <Navigate to="/" replace/>

  return <><SiteHeader/><main className="discovery-public-shell"><Link to="/" className="discovery-back"><ArrowLeft size={16}/> Codexia Systems</Link><header className="discovery-public-heading"><span>DESCUBRIMIENTO / FORMULARIO</span><h1>{form.title}</h1>{form.description&&<p>{form.description}</p>}<small>Versión {form.version} · {visibleCount} preguntas visibles</small></header>
    {submitted&&<div className="discovery-public-success"><CheckCircle2/><div><strong>Respuestas enviadas</strong><p>Gracias. Hemos recibido tus respuestas y el equipo de Codexia podrá revisarlas.</p></div></div>}
    {error&&<div className="discovery-public-alert"><CircleAlert/>{error}</div>}
    {message&&<div className="discovery-public-success"><CheckCircle2/>{message}</div>}
    <form className="discovery-public-form" onSubmit={event=>{event.preventDefault();void save('submit')}}>
      <label className="discovery-respondent">Tu nombre (opcional)<input value={respondentName} disabled={submitted} maxLength={120} onChange={event=>setRespondentName(event.target.value)}/></label>
      {form.schema.sections.map(section=><section className="discovery-public-section" key={section.id}><h2>{section.title}</h2>{section.questions.filter(question=>isVisible(question,answers)).map(question=><div className="discovery-public-question" key={question.id}><span>{question.title}{question.required&&<b aria-label="obligatoria"> *</b>}</span>{question.help&&<small>{question.help}</small>}<QuestionField question={question} value={answers[question.id]} disabled={submitted||saving} uploading={uploadingQuestion===question.id} onUpload={file=>void uploadDiscoveryFile(question,file)} onChange={value=>setAnswers(old=>({...old,[question.id]:value}))}/></div>)}</section>)}
      {!submitted&&<div className="discovery-public-actions"><button type="button" className="discovery-save-button" disabled={saving||Boolean(uploadingQuestion)} onClick={()=>void save('save')}>{saving?'Guardando…':'Guardar borrador'}</button><button type="submit" className="discovery-submit-button" disabled={saving||Boolean(uploadingQuestion)}><Send size={16}/>{saving?'Enviando…':'Enviar respuestas'}</button></div>}
      {submitted&&<p className="discovery-readonly-note">Este formulario está cerrado y tus respuestas ya no se pueden modificar.</p>}
    </form>
    <p className="discovery-privacy-note"><FileText size={14}/> Tus respuestas se utilizarán únicamente para comprender tu solicitud y preparar el trabajo relacionado con ella.</p>
  </main><SiteFooter/></>
}
