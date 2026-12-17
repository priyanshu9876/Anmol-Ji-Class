import {useEffect,useRef,useState} from 'react'
import {BookOpen,Library,GraduationCap,FileCheck2,CodeXml,BrainCircuit,Landmark,FileUp,ArrowUpRight,ArrowLeft,LayoutDashboard,LogOut,Menu,X} from 'lucide-react'
import {ThemeToggle} from './theme'
import {auth} from './api'

export const routes=[
 ['desk','Exam Desk',GraduationCap,'Syllabus, study notes and reading lists','#7759ea'],
 ['ssc','SSC CGL',Landmark,'Maths, reasoning, English and general awareness','#dc7843'],
 ['aptitude','NQT Aptitude',BrainCircuit,'Quantitative, verbal and logical practice','#138b87'],
 ['syllabus','NQT Syllabus',FileCheck2,'Track each topic and open its questions','#356bcc'],
 ['coding','Coding Lab',CodeXml,'Write, run and test code against hidden cases','#a250aa'],
 ['quiz','PDF Quiz',FileUp,'Turn a book or scanned paper into a quiz','#b04c66'],
 ['dsa','DSA Sheet',BookOpen,'Follow the algorithm learning path','#387fc7'],
 ['bank','Problem Bank',Library,'Browse 4,143 linked challenges','#397957']
]
export function Orbit({variant=0}){
 const ref=useRef()
 useEffect(()=>{
  const c=ref.current,ctx=c.getContext('2d'),tau=Math.PI*2
  let id
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  function paint(ms){
   const t=ms/3700+variant*.8
   ctx.clearRect(0,0,660,520)
   for(let i=0;i<55;i++){
    const u=i*tau/55,r=143+23*Math.cos(3*u+t)
    ctx.beginPath()
    for(let j=0;j<=48;j++){
     const v=j*tau/48, a=58*Math.cos(v),b=58*Math.sin(v)
     const x=(r+a)*Math.cos(u), y=(r+a)*Math.sin(u),z=b+50*Math.sin(3*u+t)
     const dy=y*Math.cos(t*.4+.85)-z*Math.sin(t*.4+.85),dz=y*Math.sin(t*.4+.85)+z*Math.cos(t*.4+.85)
     const k=620/(650-dz)
     ctx.lineTo(330+(x*.89+dy*.45)*k,260+(dy*.89-x*.45)*k)
    }
    ctx.strokeStyle='hsla('+(176+65*(1+Math.sin(u+t)))+',100%,79%,.88)'
    ctx.lineWidth=2.6;ctx.stroke()
   }
   if(!reduced.matches)id=requestAnimationFrame(paint)
  }
  paint(0);return ()=>cancelAnimationFrame(id)
 },[variant])
 return <canvas className="orbit" ref={ref} width="660" height="520" aria-hidden="true"/>
}
export function Brand(){return <span className="ajbrand"><img src="/logo.png" alt=""/>Anmol_Ji_Class</span>}
export function Side({page,go,back,logout,theme,toggleTheme}){
 const [open,show]=useState(false)
 function visit(k){show(false);go(k)}
 return <>
  <div className="wall"/>
  <aside className={'rail '+(open?'expanded':'')}>
   <button className="brandButton" onClick={()=>visit('home')}><Brand/></button>
   <nav aria-label="Pages">
    {[[ 'home','Overview',LayoutDashboard],...routes].map(([k,n,Icon],i)=><div key={k}>
      {[1,5].includes(i)&&<small>{i===1?'EXAM PREP':'PRACTICE'}</small>}
      <button aria-current={k===page?'page':undefined} onClick={()=>visit(k)}><Icon size={19}/>{n}</button></div>)}
   </nav>
   <div className="account"><b>{auth.user()?.[0]?.toUpperCase()}</b><span>{auth.user()}</span><button title="Log out" aria-label="Log out" onClick={logout}><LogOut size={18}/></button></div>
  </aside>
  {open&&<button className="scrim" aria-label="Close navigation" onClick={()=>show(false)}/>}
  <div className="strip">
    <button className="menu8" aria-label="Menu" onClick={()=>show(!open)}>{open?<X/>:<Menu/>}</button>
    {page!=='home'?<button className="back8" onClick={back}><ArrowLeft size={17}/> Back</button>:<b>My classroom</b>}
    <ThemeToggle theme={theme} toggle={toggleTheme}/>
  </div>
 </>
}
export function Banner({page,title,children}){
 const index=routes.findIndex(r=>r[0]===page),r=routes[index]
 return <header className={'banner '+page} style={{'--tone':r?.[4]||'#6947df'}}>
 <Orbit variant={index+1}/><div><small>{page==='home'?'ANMOL_JI_CLASS   /   STUDENT SPACE':index<4?'EXAM PREP':'PRACTICE'}</small>
 <h1>{title}</h1><p>{r?.[3]||'Choose a study path or jump into a timed challenge.'}</p>{children}</div></header>
}
export function Home({go,data}){
 const rows=(data?.modules||[]).filter(m=>!m.name.startsWith('LeetCode')).flatMap(m=>m.sections.flatMap(s=>s.problems))
 const done=rows.filter(q=>q.solved).length
 return <main className="wide">
  <Banner page="home" title={'Welcome, '+auth.user()}><button onClick={()=>go('desk')}>Open Exam Desk <ArrowUpRight size={17}/></button></Banner>
  <div className="row section8"><h2>Study spaces</h2><span className="muted">{done} / {rows.length} sheet items complete</span></div>
  <div className="spaces">{routes.map(([k,n,Icon,hue,color])=><button key={k} style={{'--tone':color}} onClick={()=>go(k)}>
   <div className="row"><i><Icon size={24}/></i><ArrowUpRight size={18}/></div><strong>{n}</strong><span>{hue}</span>
  </button>)}</div>
 </main>
}
