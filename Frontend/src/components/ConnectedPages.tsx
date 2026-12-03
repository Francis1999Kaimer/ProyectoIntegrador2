import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowRight, BrainCircuit, ClipboardList, FolderOpen, GraduationCap, Plus, Users } from 'lucide-react'
import { api } from '../api/http'
import { useResource } from '../api/useResource'
import { accountStatusLabels, statusLabels, typeLabel, type Catalog, type Classroom, type ClassroomTeacher, type Project, type Student, type Teacher } from '../api/types'
import { useAuth } from '../auth/AuthProvider'
import { useProjectStore } from '../store/project'
import { ApiMessage, Page } from './AppShell'
import { ClassroomAssignments, PendingPanel } from './Assignments'
import { PasswordReset, StudentForm } from './AccountForms'
import { ClassroomTeachers } from './ClassroomTeachers'

function Paging({offset,count,setOffset}:{offset:number;count:number;setOffset:(value:number)=>void}) {
  return <div className="actions between api-pagination"><button className="secondary" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-25))}>Anterior</button><span>Página {offset/25+1}</span><button className="secondary" disabled={count<25} onClick={()=>setOffset(offset+25)}>Siguiente</button></div>
}
export function Dashboard() {
  const {user}=useAuth(), recent=useResource<Project[]>('/projects?limit=3&offset=0')
  return <Page><section className="hero"><div><span className="eyebrow">TU ESPACIO DE APRENDIZAJE</span><h1>Hola, {user?.display_name}</h1><p>Crea proyectos y continúa con las tareas de tus salones.</p><div className="hero-actions"><Link className="primary button-link" to="/crear"><Plus size={18}/>Crear proyecto</Link><Link className="secondary button-link" to="/salones">Ver salones</Link></div></div><BrainCircuit size={72}/></section>
    {user&&<PendingPanel role={user.role}/>}
    <section className="section-heading"><h2>Proyectos recientes</h2><Link to="/proyectos">Ver todos</Link></section>
    <ApiMessage {...recent} retry={recent.reload}/>
    {recent.data?.length===0&&<section className="panel empty-state"><p>Aún no hay proyectos disponibles para tu cuenta.</p><Link to="/crear">Crea tu primer proyecto</Link></section>}
    <div className="card-grid">{recent.data?.map(p=><Link className="project-card" key={p.id} to={'/crear/continuar?project='+encodeURIComponent(p.id)}><FolderOpen size={24}/><strong>{p.title}</strong><p>{typeLabel(p.project_type)}</p><small>{statusLabels[p.status]??p.status}</small></Link>)}</div>
  </Page>
}
export function ProjectsPage() {
  const {user}=useAuth(), [offset,setOffset]=useState(0), [filter,setFilter]=useState(''), [search,setSearch]=useState('')
  const result=useResource<Project[]>('/projects?limit=25&offset='+offset)
  const visible=result.data?.filter(p=>(!filter||p.status===filter)&&p.title.toLowerCase().includes(search.toLowerCase()))??[]
  return <Page><section className="projects-hero"><div><span className="eyebrow">TU LABORATORIO DE IA</span><h1>Proyectos</h1><p>{user?.role==='student'?'Tus proyectos guardados.':'Tus proyectos y los que puedes consultar según tus permisos.'}</p></div><Link className="primary button-link" to="/crear"><Plus size={18}/>Nuevo proyecto</Link></section>
    <div className="projects-toolbar"><label>Estado en esta página<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todos</option>{Object.entries(statusLabels).filter(([code])=>['draft','active','completed','archived'].includes(code)).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label><label>Buscar en esta página<input type="search" value={search} onChange={e=>setSearch(e.target.value)} /></label></div>
    <ApiMessage {...result} retry={result.reload}/>
    {!result.loading&&!result.error&&!visible.length&&<section className="panel empty-state"><p>No hay proyectos que coincidan en esta página.</p><Link to="/crear">Crear proyecto</Link></section>}
    <section className="projects-grid">{visible.map(p=><article className="project-library-card" key={p.id}><div className="project-cover blue"><FolderOpen size={35}/><strong>{typeLabel(p.project_type)}</strong></div><div className="project-card-body"><span className="project-status">{statusLabels[p.status]??p.status}</span><h2>{p.title}</h2><p>{p.owner_id===user?.id?'Tu proyecto':'Consulta de otro propietario'}</p><small>Actualizado: {new Date(p.updated_at).toLocaleString('es-PE')}</small><div className="project-card-actions"><Link className="secondary button-link" to={'/proyectos/'+p.id}>Abrir proyecto</Link></div></div></article>)}</section>
    {!result.loading&&!result.error&&<Paging offset={offset} count={result.data?.length??0} setOffset={setOffset}/>}</Page>
}
export function ProjectDetail() {
  const {id}=useParams(), {user}=useAuth(), navigate=useNavigate(), result=useResource<Project>(id?'/projects/'+id:null)
  const [title,setTitle]=useState(''), [busy,setBusy]=useState(false), [error,setError]=useState('')
  const project=result.data, owner=project?.owner_id===user?.id
  async function update(body:unknown) { setBusy(true);setError('');try{await api.request('/projects/'+id,{method:'PATCH',body});result.reload();setTitle('')}catch(e){setError((e as Error).message)}finally{setBusy(false)} }
  function open() { if(project){useProjectStore.getState().select(project);navigate('/crear/continuar?project='+encodeURIComponent(project.id))} }
  return <Page><Link className="back-link" to="/proyectos">← Volver a proyectos</Link><ApiMessage {...result} retry={result.reload}/>{project&&<section className="panel resource-detail"><span className="eyebrow">{typeLabel(project.project_type)}</span><h1>{project.title}</h1><p>Estado: {statusLabels[project.status]??project.status}</p><p>{owner?'Este proyecto te pertenece.':'Puedes consultar este proyecto; su propietario conserva los permisos de edición.'}</p>
    <button className="primary" onClick={open}>Continuar proyecto <ArrowRight size={17}/></button>
    {owner&&<><form className="api-form" onSubmit={e=>{e.preventDefault();void update({title:title.trim()})}}><label>Nuevo nombre<input required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/></label><button className="secondary" disabled={busy||!title.trim()}>Guardar nombre</button></form><button className="secondary" disabled={busy} onClick={()=>void update({status:project.status==='archived'?'draft':'archived'})}>{project.status==='archived'?'Reabrir proyecto':'Archivar proyecto'}</button></>}
    <ApiMessage error={error}/></section>}</Page>
}
export function ClassroomsPage() {
  const {user}=useAuth(), [offset,setOffset]=useState(0), result=useResource<Classroom[]>('/classrooms?limit=25&offset='+offset)
  const manage=user?.role!=='student', catalog=useResource<Catalog>(manage?'/catalog':null)
  const teachers=useResource<Teacher[]>(user?.role==='admin'?'/teachers?limit=100&offset=0':null)
  const [name,setName]=useState(''),[level,setLevel]=useState(''),[teacher,setTeacher]=useState(''),[date,setDate]=useState(new Date().toISOString().slice(0,10)),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  async function create(e:FormEvent) {e.preventDefault();if(busy)return;setBusy(true);setError('');try{
    await api.request('/classrooms',{method:'POST',body:{name:name.trim(),level_id:Number(level),academic_year:Number(date.slice(0,4)),course_start_date:date,...(user?.role==='admin'?{teacher_id:teacher.trim()}:{})}})
    setName('');setOffset(0);result.reload()
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <Page><section className="page-title"><div><h1>Salones</h1><p>{manage?'Administra tus salones, alumnos y tareas.':'Consulta los salones donde estás matriculado y sus tareas.'}</p></div></section>
    {manage&&<details className="panel resource-detail"><summary>Crear salón</summary><ApiMessage {...catalog} retry={catalog.reload}/>{user?.role==='admin'&&<ApiMessage {...teachers} retry={teachers.reload}/>}<form className="api-form" onSubmit={create}>
      <label>Nombre<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Nivel<select required value={level} onChange={e=>setLevel(e.target.value)}><option value="">Selecciona un nivel</option>{catalog.data?.levels.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      {user?.role==='admin'&&<label>Docente responsable<select required value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">Selecciona un docente activo</option>{teachers.data?.filter(t=>t.status==='active').map(t=><option key={t.id} value={t.id}>{t.display_name} · {t.username}</option>)}</select></label>}
      <label>Fecha de inicio<input required type="date" min="2000-01-01" max="2100-12-31" value={date} onChange={e=>setDate(e.target.value)}/></label>
      <button className="primary" disabled={busy||!name.trim()||!catalog.data||(user?.role==='admin'&&!teacher)}>{busy?'Creando…':'Crear salón'}</button><ApiMessage error={error}/></form></details>}
    <ApiMessage {...result} retry={result.reload}/>{result.data?.length===0&&<p className="api-message">No hay salones disponibles para tu cuenta.</p>}
    <div className="card-grid">{result.data?.map(r=><Link className="project-card" key={r.id} to={'/salones/'+r.id}><strong>{r.name}</strong><p>Año {r.academic_year}</p><small>{r.status==='active'?'Activo':'Archivado'}</small></Link>)}</div>
    {!result.loading&&!result.error&&<Paging offset={offset} count={result.data?.length??0} setOffset={setOffset}/>}</Page>
}
type RoomTab='tareas'|'docentes'|'alumnos'
const roomTabs:{id:RoomTab;label:string;icon:typeof Users}[]=[{id:'tareas',label:'Tareas',icon:ClipboardList},{id:'docentes',label:'Docentes',icon:Users},{id:'alumnos',label:'Alumnos',icon:GraduationCap}]
export function ClassroomDetail() {
  const {id}=useParams(),{user}=useAuth(), manage=user?.role!=='student'
  const room=useResource<Classroom>(id?'/classrooms/'+id:null), [offset,setOffset]=useState(0)
  const roster=useResource<Student[]>(manage&&id?'/classrooms/'+id+'/students?limit=25&offset='+offset:null)
  const eligible=useResource<Student[]>(manage&&id?'/classrooms/'+id+'/eligible-students?limit=100&offset=0':null)
  // Todos los docentes del salón (responsable y adicionales).
  const staff=useResource<ClassroomTeacher[]>(id?'/classrooms/'+id+'/teachers':null)
  // Se conserva la última lista mientras recarga: la sección no se desmonta ni parpadea.
  const [team,setTeam]=useState<ClassroomTeacher[]|null>(null)
  useEffect(()=>{if(staff.data)setTeam(staff.data)},[staff.data])
  // Pestañas del salón; se abre en Tareas. Los paneles ocultos siguen montados y conservan lo escrito.
  const [tab,setTab]=useState<RoomTab>('tareas')
  const [studentId,setStudentId]=useState(''),[resetting,setResetting]=useState<Student|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
  async function mutation(method:string,path:string,body?:unknown):Promise<boolean> {if(busy)return false;setBusy(true);setError('');setNotice('');try{await api.request(path,{method,body});roster.reload();eligible.reload();room.reload();setNotice('Cambio guardado.');return true}catch(e){setError((e as Error).message);return false}finally{setBusy(false)}}
  async function enroll(e:FormEvent) { e.preventDefault(); if(await mutation('POST','/classrooms/'+id+'/students',{student_id:studentId})) setStudentId('') }
  const isTeacher=!!team?.some(t=>t.id===user?.id), canManage=user?.role==='admin'||isTeacher
  const canAssign=user?.role==='admin'||room.data?.teacher_id===user?.id
  return <Page><Link className="back-link" to="/salones">← Volver a salones</Link><ApiMessage {...room} retry={room.reload}/>{room.data&&<>
    <section className="panel resource-detail"><h1>{room.data.name}</h1><p>Año {room.data.academic_year} · {room.data.status==='active'?'Activo':'Archivado'}</p>
    <p>Docentes: {team?team.map((t,i)=><span key={t.id}>{i?', ':''}<strong>{t.display_name}</strong>{t.responsible?' (responsable)':''}</span>):'Cargando…'}</p>
    {canAssign&&<button className="secondary" disabled={busy} onClick={()=>void mutation('PATCH','/classrooms/'+id,{status:room.data!.status==='active'?'archived':'active'})}>{room.data.status==='active'?'Archivar salón':'Reabrir salón'}</button>}
    <ApiMessage error={error}/>{notice&&<p role="status">{notice}</p>}</section>
    {manage&&<div className="tab-row room-tabs" role="tablist" aria-label="Secciones del salón">{roomTabs.map(({id:key,label,icon:Icon})=><button key={key} type="button" role="tab" id={'room-tab-'+key} aria-controls={'room-panel-'+key} aria-selected={tab===key} className={tab===key?'active':''} onClick={()=>setTab(key)}><Icon size={16}/>{label}</button>)}</div>}
    <div role={manage?'tabpanel':undefined} id="room-panel-tareas" aria-labelledby={manage?'room-tab-tareas':undefined} hidden={manage&&tab!=='tareas'}><ClassroomAssignments classroomId={room.data.id} manage={canManage} active={room.data.status==='active'}/></div>
    {manage&&<div role="tabpanel" id="room-panel-docentes" aria-labelledby="room-tab-docentes" hidden={tab!=='docentes'}>{canManage&&team&&user?<ClassroomTeachers room={room.data} staff={team} reload={staff.reload} userId={user.id} canAssign={canAssign}/>:<ApiMessage {...staff} retry={staff.reload}/>}</div>}
    {manage&&<div role="tabpanel" id="room-panel-alumnos" aria-labelledby="room-tab-alumnos" hidden={tab!=='alumnos'}><section className="panel resource-detail"><h2>Alumnos matriculados</h2>
      {room.data.status==='active'&&<details className="task-create"><summary>Crear alumno en este salón</summary><StudentForm classroomId={room.data.id} onCreated={()=>{roster.reload();eligible.reload()}}/></details>}
      <p>O matricula a un alumno que ya tiene cuenta.</p><ApiMessage {...eligible} retry={eligible.reload}/><form className="api-form" onSubmit={enroll}><label>Alumno<select required value={studentId} onChange={e=>setStudentId(e.target.value)}><option value="">Selecciona un alumno</option>{eligible.data?.map(s=><option key={s.id} value={s.id}>{s.display_name} · {s.username}</option>)}</select></label><button className="primary" disabled={busy||!studentId||room.data.status!=='active'}>Matricular alumno</button></form>
      {eligible.data?.length===0&&<p>No hay otros alumnos activos para matricular.</p>}<ApiMessage {...roster} retry={roster.reload}/><ul className="roster-list">{roster.data?.map(s=><li key={s.id}><span><strong>{s.display_name}</strong><small>{s.username} · {accountStatusLabels[s.status]??s.status}</small></span><div><button className="secondary" disabled={busy} onClick={()=>setResetting(s)}>Restablecer contraseña</button><button className="secondary" disabled={busy} onClick={()=>{if(window.confirm(`¿Retirar a ${s.display_name} de este salón? Dejará de ver sus tareas.`))void mutation('DELETE','/classrooms/'+id+'/students/'+s.id)}}>Retirar matrícula</button></div></li>)}</ul>
      {resetting&&<PasswordReset key={resetting.id} userId={resetting.id} name={resetting.display_name} onClose={()=>setResetting(null)}/>}
      {roster.data?.length===0&&<p>Aún no hay alumnos matriculados.</p>}{!roster.loading&&!roster.error&&<Paging offset={offset} count={roster.data?.length??0} setOffset={setOffset}/>}</section></div>}
  </>}</Page>
}
