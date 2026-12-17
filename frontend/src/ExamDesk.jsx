import {useEffect,useState} from "react";
import {api,auth} from "./api.js";

export default function ExamDesk({navigate}) {
  const key = "exam-v7-"+auth.user();
  const [saved,setSaved]=useState(()=>JSON.parse(localStorage.getItem(key)||"{}"));
  const [exam,setExam]=useState(localStorage.getItem(key+"-active")||"TCS NQT");
  const [names,setNames]=useState([]);
  const [pack,setPack]=useState(null);
  const [name,setName]=useState("");
  const [text,setText]=useState("");
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    setPack(null);setError("");
    localStorage.setItem(key+"-active",exam);
    api.study({name:saved[exam] || exam==="+" ? "TCS NQT":exam}).then(d=>{
      if(!active)return;
      setNames(d.names);
      if(exam!=="+")setPack(saved[exam]||d);
    }).catch(e=>active&&setError(e.message));
    return ()=>{active=false};
  },[exam,saved]);
  async function generate(){
    setBusy("Making notes…");setError("");
    try{
      const data=new FormData();
      data.append("name",name.trim()); data.append("text",text);
      if(file)data.append("file",file);
      if(names.includes(name.trim())||["+", "constructor","__proto__","toString"].includes(name.trim()))throw Error("Choose a distinct name, e.g. add the year.");
      const d=await api.study(data);
      const next={...saved,[d.name]:d};
      localStorage.setItem(key,JSON.stringify(next));setSaved(next);setExam(d.name);
    }catch(e){setError(e.message)}finally{setBusy("")}
  }
  async function download(){
    setBusy("Preparing PDF…");setError("");
    try{
      const res=await fetch("/api/study/pdf/",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+auth.token()},body:JSON.stringify(pack)});
      if(!res.ok)throw Error("Could not export this study pack.");
      const link=document.createElement("a");link.href=URL.createObjectURL(await res.blob());
      link.download=pack.name.replace(/[^a-z0-9]+/gi,"-")+"-notes.pdf";link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }catch(e){setError(e.message)}finally{setBusy("")}
  }
  return <div className="desk">
    <section className="mentor">
      <div className="row"><strong>Study for</strong>
      <select aria-label="Choose exam" value={exam} disabled={!!busy} onChange={e=>setExam(e.target.value)}>
        {[...names,...Object.keys(saved)].map(n=><option key={n}>{n}</option>)}<option value="+">+ Another exam</option>
      </select>
      {pack&&<button className="solid" disabled={!!busy} onClick={download}>Download notes PDF</button>}</div>
      {exam==="+"&&<div className="createPack">
        <input maxLength={90} placeholder="Exam name and year" value={name} onChange={e=>setName(e.target.value)}/>
        <textarea rows={5} placeholder="Optional syllabus or selected chapters" value={text} onChange={e=>setText(e.target.value)}/>
        <input type="file" accept=".pdf" onChange={e=>setFile(e.target.files[0])}/>
        <small>PDF takes priority. Uses the first 12,000 characters. Custom exam names are sent to Google Books for free titles. Without material, syllabus search uses your exam name if Brave Search is configured. Ollama writes the notes. Packs are saved in this browser.</small>
        <button className="solid" onClick={generate} disabled={!name.trim()||!!busy}>Create study pack</button>
      </div>}
      {error&&<p className="error">{error}</p>}{busy&&<p role="status">{busy}</p>}
    </section>
    {pack&&<Course key={exam} pack={pack} navigate={navigate}/>}
  </div>
}

function Course({pack,navigate}){
 const {name,notes,source}=pack
 const groups=pack.sections||{Topics:notes.map(n=>n[0])}
 const remember="lesson8-"+auth.user()+"-"+name
 const previous=JSON.parse(sessionStorage.getItem(remember)||"{}")
 const [subject,subjectTo]=useState(Object.hasOwn(groups,previous.subject)?previous.subject:Object.keys(groups)[0])
 const [topic,topicTo]=useState(groups[subject].includes(previous.topic)?previous.topic:groups[subject][0])
 useEffect(()=>{sessionStorage.setItem(remember,JSON.stringify({topic,subject}))},[topic,subject])
 const [lessons,save]=useState({})
 const [loading,wait]=useState(false)
 const [error,fail]=useState("")
 const note=notes.find(n=>n[0]===topic)?.[1]||""
 const lesson=lessons[topic]
 const isNqt=name==="TCS NQT",isSSC=name==="SSC CGL"
 const query=name+" "+topic
 function select(group){subjectTo(group);topicTo(groups[group][0]);fail("")}
 async function teach(){
  wait(true);fail("")
  try{const result=await api.tutor({name,topic,note});save(old=>({...old,[topic]:result}))}
  catch(e){fail(e.message)}finally{wait(false)}
 }
 return <>
 <div className="pair8">
  <article><small>OFFICIAL SYLLABUS</small><h2>{name}</h2>
   <p>{source?(isSSC?"SSC combined graduate level notice · 2026. See the indicative syllabus for each tier.":isNqt?"TCS hiring test structure, section timings and eligibility.":"Open the original exam authority document."):"No verified authority link for this custom exam."}</p>
   <a href={source||"https://www.google.com/search?q="+encodeURIComponent(name+" official syllabus")} target="_blank" rel="noreferrer">{source?"Open official source":"Search exam authority"} ↗</a>
  </article>
  <article><small>EXAM-WISE SYLLABUS</small><h2>Study plan</h2>
   <p>{pack.status||"Select a subject to change the study notes below. This is a practice outline."}</p>
   <div className="chips">{Object.keys(groups).map(k=><button className={k===subject?"on":""} key={k} onClick={()=>select(k)}>{k}</button>)}</div>
  </article>
 </div>
 <section className="card notes8">
  <div className="row"><h2>Topic notes</h2><select aria-label="Study topic" value={topic} onChange={e=>{topicTo(e.target.value);fail("")}}>{groups[subject].map(t=><option key={t}>{t}</option>)}</select></div>
  <h3>{topic}</h3><p key={topic}>{note}</p>
  <div className="row">
   <button className="solid" disabled={loading} onClick={teach}>{loading?"Writing lesson…":"AI lesson & sources"}</button>
   {(isNqt||isSSC)&&<button className="plain" onClick={()=>navigate(isNqt?"aptitude":"ssc",topic)}>Practise this topic →</button>}
   {isNqt&&<button className="plain" onClick={()=>navigate("syllabus")}>Full NQT tracker</button>}
  </div>
  {error&&<p className="error">{error}</p>}
  {lesson&&<><h3>AI explanation · check against the source</h3><p>{lesson.lesson}</p></>}
 </section>
 <section className="card"><h2>Books, notes & videos</h2>
  {lesson?.book&&<p>AI reading suggestion · {lesson.book}</p>}
  <div className="source8">
   {[...(pack.books||[]),...(pack.links||[]),["Search Google Books","https://books.google.com/books?q="+encodeURIComponent(lesson?.book||query)],["YouTube lessons","https://www.youtube.com/results?search_query="+encodeURIComponent(lesson?.video||query+" concept explained")],["Find university notes","https://www.google.com/search?q="+encodeURIComponent(topic+" notes filetype:pdf site:ac.in")]].map(([label,url],i)=><a href={url} key={i} target="_blank" rel="noreferrer">{label} ↗</a>)}
  </div>
  <p className="muted">AI suggestions and search results need verification. The official link is listed separately.</p>
 </section></>
}
