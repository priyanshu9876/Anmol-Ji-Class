import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api.js";

const SUBJECTS = ["Numerical Ability", "Verbal Ability", "Reasoning Ability", "DSA / Technical", "Maths", "General"];
const letter = (i) => String.fromCharCode(65 + i);

function Upload({ onDone }) {
  const [file, setFile] = useState(null);
  const [area, setArea] = useState(SUBJECTS[0]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);
  const [pct, progress] = useState(0);
  const [solve, setSolve] = useState(true);
  const [opts,options]=useState({start:1,end:"",mode:"auto",layout:"auto",kind:"auto",keys:"",password:"",label:""})
  const [raw,edit]=useState("")
  const [jobs,setJobs]=useState([]);
  const [useEdited,setUseEdited]=useState(false);
  const notified=useRef(new Set());
  const doneRef=useRef(onDone);
  doneRef.current=onDone;
  const field=k=>({value:opts[k],disabled:busy,onChange:e=>options({...opts,[k]:e.target.value})})
  const input = useRef(null);

  useEffect(()=>{
    let live=true;
    const refresh=async()=>{
      try {
        const r=await api.pdfJobs();
        if(!live)return;
        setJobs(r.jobs);
        for(const j of r.jobs) {
          if(["completed","needs_review"].includes(j.status)&&!notified.current.has(j.id)){
            notified.current.add(j.id);
            if(j.added) doneRef.current(j);
          }
        }
      } catch(e){if(live)setErr(e.message);}
    };
    refresh();
    const timer=setInterval(refresh,2500);
    return()=>{live=false;clearInterval(timer)};
  },[]);

  function pick(f) {
    if (!f || busy) return;
    setFile(null);edit("");setUseEdited(false);
    if (f.size > 2**31) return setErr("Choose a file up to 2 GB.");
    if (!f.name.toLowerCase().endsWith(".pdf")) { setErr("Please choose a PDF file."); return; }
    setErr(""); setFile(f);options({...opts,label:f.name,password:"",keys:""});
  }
  async function go(preview=false) {
    progress(0); setBusy(true); setErr("");
    try {
      if(preview){
        const first=Number(opts.start)||1;
        const last=Math.min(Number(opts.end)||first+2,first+2);
        const r=await api.mcqPdf(file,area,progress,false,{...opts,start:first,end:last,columns:opts.layout==="double"?"1":"0",preview:"1"});
        edit(r.preview);setUseEdited(false);
        if(r.truncated)setErr("Preview truncated. Complete PDF is still used unless you explicitly select edited text.");
        return;
      }
      const chosen=(!file||useEdited)?raw:"";
      const r=await api.pdfCreate(chosen?null:file,area,progress,solve,{...opts,raw:chosen});
      setJobs(prev=>[r,...prev.filter(x=>x.id!==r.id)]);
      edit("");setUseEdited(false);options({...opts,label:"",password:"",keys:""});
      setFile(null);
    } catch (e) { setErr(e.message); }
    finally {setBusy(false);}
  }

  async function resume(id){
    try {const j=await api.pdfResume(id);setJobs(old=>old.map(x=>x.id===id?j:x));}
    catch(e){setErr(e.message);}
  }
  async function download(id,kind){try{await api.pdfDownload(id,kind)}catch(e){setErr(e.message)}}

  return (
    <section className="card">
      <h2>Make a quiz from a PDF</h2>
      <p className="muted">
        Upload a complete notes, question-bank or mixed PDF once. A background worker processes all selected pages. Book answers take priority; AI creates questions from notes and fills missing answers.
      </p>
      <div
        className={"drop" + (over ? " over" : "") + (file ? " has" : "")}
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}
        role="button" tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
      >
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => {pick(e.target.files[0]); e.target.value="";}} />
        {file ? <strong>{file.name} · {(file.size/1048576).toFixed(1)} MB</strong> : <><strong>Drop a PDF here</strong><span className="muted">or click to browse (up to 2 GB)</span></>}
      </div>
      <div className="fields8">
        <label>First page<input type="number" min="1" {...field("start")}/></label>
        <label>Last page<input type="number" min="1" placeholder="Last" {...field("end")}/></label>
        <label>Extraction<select {...field("mode")}><option value="auto">Auto OCR</option><option value="ocr">Force OCR</option><option value="text">Text only</option></select></label>
        <label>Layout<select {...field("layout")}><option value="auto">Automatic</option><option value="single">Single column</option><option value="double">Two columns</option><option value="triple">Three columns</option></select></label>
        <label>Content<select {...field("kind")}><option value="auto">Detect notes / MCQs</option><option value="mcq">Question bank only</option><option value="notes">Notes and questions</option></select></label>
        <label>Quiz name<input {...field("label")} placeholder="Chapter name"/></label>
        <label>PDF password<input type="password" autoComplete="off" placeholder="If locked" {...field("password")}/></label>
      </div>
      <button className="plain" disabled={!file||busy} onClick={()=>go(true)}>Preview first 3 selected pages</button>
      <details open={!!raw}><summary>Review text or paste questions</summary><p>A preview is only a sample. The full PDF will be processed unless you explicitly choose to use edited text.</p>
      <textarea className="code" value={raw} disabled={busy} maxLength={90000} onChange={e=>edit(e.target.value)} placeholder="Paste notes or numbered questions here."/><label><input type="checkbox" checked={useEdited} disabled={busy||!raw.trim()} onChange={e=>setUseEdited(e.target.checked)}/> Use edited text instead of complete PDF</label></details>
      <label>Optional answer key<input style={{width:"100%",margin:"8px 0 16px"}} {...field("keys")} placeholder="1-B 2-D 3-C"/></label>
      {busy && <progress style={{width:"100%"}} max="100" value={pct}/> }
      <div className="row" style={{ justifyContent: "flex-start" }}>
        <label className="muted" htmlFor="subject">Subject</label>
        <select disabled={busy} id="subject" value={area} onChange={(e) => setArea(e.target.value)}>
          {SUBJECTS.map((s) => <option key={s}>{s}</option>)}
        </select>
        <label><input type="checkbox" disabled={busy} checked={solve} onChange={e=>setSolve(e.target.checked)}/> AI fills all missing answers and explanations</label>
        <button className="solid" disabled={(!file&&!raw.trim()) || busy} onClick={()=>go()}>{busy ? (pct===100 ? "Queuing document…" : pct+"% uploaded") : "Create quiz"}</button>
      </div>
      {err && <p className="error">{err}</p>}
      {jobs.length>0&&<div style={{marginTop:16}}>
        <h3>PDF processing jobs</h3>
        {jobs.map(j=><article className="card" key={j.id} style={{margin:"10px 0"}}>
          <div className="row"><strong>{j.filename}</strong><span className="badge Core">{j.status.replaceAll("_"," ")}</span></div>
          <p className="muted">{j.stage} · {j.processed_pages}/{j.total_pages} pages · {j.progress}%</p>
          <progress style={{width:"100%"}} max="100" value={j.progress}/>
          {j.status==="queued"&&<p className="muted">Waiting for python manage.py quiz_worker</p>}
          {j.error&&<p className="error">{j.error}</p>}
          {j.status==="failed"&&<button className="plain" onClick={()=>resume(j.id)}>Resume from checkpoint</button>}
          {["completed","needs_review"].includes(j.status)&&<>
            <p>{j.added} questions saved · {j.skipped} unresolved · {j.report?.review_issues||0} review items</p>
            <div className="row" style={{justifyContent:"flex-start"}}>
              <button className="plain" onClick={()=>download(j.id,"notes")}>Download study notes</button>
              <button className="plain" onClick={()=>download(j.id,"report")}>Coverage report</button>
              <button className="plain" onClick={()=>download(j.id,"review")}>Review items</button>
              <button className="plain" onClick={()=>download(j.id,"raw")}>Raw extracted pages</button>
              <button className="plain" onClick={()=>download(j.id,"manifest")}>Question source details</button>
            </div>
          </>}
        </article>)}
      </div>}
      <details className="muted">
        <summary>How should the PDF look?</summary>
        <pre className="text">{`1. What is 15% of 240?
A) 24   B) 30   C) 36   D) 40
Answer: C
Explanation: 0.15 x 240 = 36.

...or put an answer key at the end:
Answer Key
1-C  2-B  3-A`}</pre>
        <p>The background worker handles complete PDFs up to 2 GB without manual page batches. Notes generation needs Ollama. OCR and AI can make mistakes; inspect the review report.</p>
      </details>
    </section>
  );
}

export function Run({ title, questions, onExit }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState({}); // question id -> attempt
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const q = questions[i];
  const a = q && picked[q.id];

  const choose = useCallback(async (c) => {
    if (!q || picked[q.id] || !Number.isInteger(c) || c<0 || c>=q.options.length) return;
    setErr("");
    try {
      const attempt = await api.mcqAnswer(q.id, c);
      setPicked((p) => ({ ...p, [q.id]: attempt }));
    } catch (e) { setErr(e.message); }
  }, [q, picked]);

  const next = useCallback(() => {
    if (i + 1 >= questions.length) setDone(true); else setI(i + 1);
  }, [i, questions.length]);

  useEffect(() => {
    function key(e) {
      if (e.target.closest("input, textarea, select")) return;
      const k = e.key.toUpperCase();
      if (!a && q && k.length===1 && k >= "A" && k < letter(q.options.length)) choose(k.charCodeAt(0) - 65);
      else if (a && (e.key === "Enter" || e.key === "ArrowRight")) next();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [a, q, choose, next]);

  const score = Object.values(picked).filter((x) => x.correct).length;

  if (done) {
    const pct = Math.round((score / questions.length) * 100);
    const wrong = questions.filter((x) => picked[x.id] && !picked[x.id].correct);
    return (
      <section className="card result">
        <div className="ring" style={{ "--p": pct }}><span>{pct}%</span></div>
        <h2>{pct === 100 ? "Perfect score! 🎉" : pct >= 60 ? "Well done!" : "Keep practising"}</h2>
        <p className="count">{score} / {questions.length} correct</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="solid" onClick={() => { setPicked({}); setI(0); setDone(false); }}>Restart</button>
          <button className="plain" onClick={onExit}>Back to sets</button>
        </div>
        {wrong.length > 0 && (
          <div className="review">
            <h3>Review your mistakes</h3>
            {wrong.map((w) => (
              <div className="mistake" key={w.id}>
                <p>{w.question}</p>
                <p className="muted">You chose <strong>{letter(picked[w.id].choice)}. {w.options[picked[w.id].choice]}</strong> · Correct: <strong className="ok-text">{letter(picked[w.id].answer)}. {w.options[picked[w.id].answer]}</strong></p>
                {picked[w.id].explanation && <p className="muted">{picked[w.id].explanation}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="card quiz">
      <div className="row">
        <button className="plain" onClick={onExit}>← Back</button>
        <span className="muted">{title}</span>
        <strong>{score} correct</strong>
      </div>
      <div className="bar"><span style={{ width: (i / questions.length) * 100 + "%" }} /></div>
      <p className="muted">Question {i + 1} of {questions.length} {q.ai && <span className="badge Theory">AI answer</span>}</p>
      <h2 className="qtext">{q.question}</h2>
      <div role="group" aria-label="Options">
        {q.options.map((o, n) => {
          const cls = "opt" + (a && n === a.answer ? " right" : "") + (a && n === a.choice && !a.correct ? " wrong" : "");
          return (
            <button key={n} className={cls} disabled={!!a} onClick={() => choose(n)}>
              <span className="key">{letter(n)}</span>
              <span className="otext">{o}</span>
              {a && n === a.answer && <span className="mark">✓</span>}
              {a && n === a.choice && !a.correct && <span className="mark">✗</span>}
            </button>
          );
        })}
      </div>
      {err && <p className="error">{err}</p>}
      {a && (
        <div className={"feedback " + (a.correct ? "ok" : "bad")} role="status">
          <strong>{a.correct ? "🎉 Congratulations! Correct answer." : "Not quite. The correct answer is " + letter(a.answer) + ". " + q.options[a.answer]}</strong>
          {a.explanation && <p>{a.explanation}</p>}
          <button className="solid" onClick={next} autoFocus>{i + 1 >= questions.length ? "See result" : "Next question →"}</button>
        </div>
      )}
      {!a && <p className="muted hint">Tip: press A, B, C or D on your keyboard.</p>}
    </section>
  );
}

export function PdfQuiz() {
  const [all, setAll] = useState(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [run, setRun] = useState(null);

  const load = useCallback(() => api.mcqs().then((d) => setAll(d.questions.filter((q) => q.source))).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const sets = useMemo(() => {
    const m = new Map();
    (all || []).forEach((q) => {
      if (!m.has(q.source)) m.set(q.source, { source: q.source, area: q.area, qs: [] });
      m.get(q.source).qs.push(q);
    });
    return [...m.values()].reverse();
  }, [all]);

  async function remove(s) {
    if (!window.confirm(`Delete "${s.source}" and its ${s.qs.length} questions?`)) return;
    try { await api.mcqDeleteSet(s.source); await load(); } catch (e) { setErr(e.message); }
  }

  if (run) return <Run title={run.title} questions={run.qs} onExit={() => { setRun(null); load(); }} />;

  return (
    <>
      <Upload onDone={(r) => { setNote(`Added ${r.added} questions from ${r.source}${r.skipped ? ` (${r.skipped} skipped: no answer found)` : ""}.`); load(); }} />
      {note && <p className="notice">{note}</p>}
      {err && <p className="error">{err}</p>}
      {!all && !err && <p className="muted">Loading…</p>}
      {all && !sets.length && <p className="muted">No quizzes yet. Upload a PDF above to start.</p>}
      <div className="sets">
        {sets.map((s) => {
          const tried = s.qs.filter((q) => q.attempt).length;
          const right = s.qs.filter((q) => q.attempt?.correct).length;
          return (
            <article className="card set" key={s.source}>
              <div>
                <h3>{s.source}</h3>
                <span className="badge Core">{s.area}</span>{" "}
                <span className="muted">{s.qs.length} questions · {tried ? `${right} / ${tried} correct so far` : "not attempted"}</span>
              </div>
              <div className="row">
                <button className="solid" onClick={() => setRun({ title: s.source, qs: s.qs })}>{tried ? "Practise again" : "Start quiz"}</button>
                <button className="plain" onClick={() => remove(s)}>Delete</button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
