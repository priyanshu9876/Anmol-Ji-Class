import {Run} from "./Quiz"
import {lazy,Suspense} from "react"
const CodeWindow=lazy(()=>import("./Editor"))
function Editor(props){return <Suspense fallback={<p>Loading code editor…</p>}><CodeWindow {...props}/></Suspense>}
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";

const AREAS = ["Numerical Ability", "Verbal Ability", "Reasoning Ability"];

const sscMap={"Numerical Ability":"Maths","Verbal Ability":"English","Reasoning Ability":"Reasoning","SSC Maths":"Maths","SSC English":"English","SSC Reasoning":"Reasoning",Geography:"Geography",Economics:"Economics",History:"History"};
export function Aptitude({ssc=false,initial=""}) {
  const subjects=ssc?["Maths","Reasoning","English","Geography","History","Economics"]:AREAS;
  const subject=q=>ssc?sscMap[q.area]:q.area;
  const [quiz,setQuiz]=useState(null)
  function mixed(){
    const pick=[]
    for(const subjectName of subjects){
      const pool=all.filter(q=>subject(q)===subjectName)
      for(let n=0;n<5&&pool.length;n++)pick.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0])
    }
    if(pick.length)setQuiz(pick)
  }
  const [topic,setTopic]=useState(initial);
  const [page,setPage]=useState(0);
  const [missed,setMissed]=useState(false);
  const [qs, setQs] = useState(null);
  const [area, setArea] = useState("All");
  const [err, setErr] = useState("");
  const [gen, setGen] = useState({ area: subjects[0], topic: initial });
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.mcqs().then((d) => setQs(d.questions.filter(q=>!q.source&&subjects.includes(subject(q))))).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function pick(q, choice) {
    try {
      const attempt = await api.mcqAnswer(q.id, choice);
      setQs((all) => all.map((x) => (x.id === q.id ? { ...x, attempt } : x)));
    } catch (e) { setErr(e.message); }
  }
  const retry = (q) => setQs((all) => all.map((x) => (x.id === q.id ? { ...x, attempt: null } : x)));

  async function generate() {
    setBusy(true); setErr("");
    try {
      const a=ssc&&["English","Maths","Reasoning"].includes(gen.area)?"SSC "+gen.area:gen.area
      await api.mcqGenerate(a, gen.topic,ssc); await load();
      setArea(gen.area);setTopic(gen.topic.trim()||"AI practice");setPage(0);setMissed(false)
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  const all = qs || [];
  useEffect(()=>{
    const match=qs?.find(q=>q.topic===initial);
    if(match){setArea(subject(match));setGen({area:subject(match),topic:initial})}
  },[!!qs,initial]);
  const pool = all.filter(q=>area==="All"||subject(q)===area).sort((a,b)=>Number(b.ai)-Number(a.ai));
  const shown=pool.filter(q=>(!topic||q.topic===topic)&&(!missed||q.attempt?.correct===false));
  const index=Math.min(page,Math.max(0,Math.ceil(shown.length/15)-1));
  if(quiz)return <Run title={ssc?"SSC CGL mixed practice":"NQT mixed practice"} questions={quiz} onExit={()=>{setQuiz(null);load()}}/>
  const right = (list) => list.filter((q) => q.attempt?.correct).length;

  return (
    <>
      <div className="row"><p className="count">{right(all)} / {all.length} correct</p>
        <button className="solid" disabled={!all.length} onClick={mixed}>Mixed quiz · 5 per subject</button></div>
      <p className="muted">{subjects.map((a) => { const l = all.filter((q) => subject(q) === a); return `${a} ${right(l)} / ${l.length}`; }).join("   ·   ")}</p>
      <div className="chips">
        {["All", ...subjects].map((a) => <button key={a} className={a === area ? "on" : ""} onClick={() => {setArea(a);setGen({area:a==="All"?subjects[0]:a,topic:""});setTopic("");setPage(0)}}>{a}</button>)}
      </div>

      <section className="suggest" style={{ margin: "16px 0" }}>
        <strong>AI: make 3 more questions</strong>
        <div className="row">
          <select value={gen.area} onChange={(e) => setGen({ ...gen, area: e.target.value })}>{subjects.map((a) => <option key={a}>{a}</option>)}</select>
          <input placeholder="Topic, e.g. Time and Work" value={gen.topic} onChange={(e) => setGen({ ...gen, topic: e.target.value })} />
          <button className="solid" disabled={busy} onClick={generate}>{busy ? "Writing…" : "Generate"}</button>
        </div>
        <p className="muted">AI-made questions are marked "AI". A small local model can get an answer wrong, so check the explanation.</p>
      </section>

      {err && <p className="error">{err}</p>}
      {!qs && !err && <p className="muted">Loading…</p>}
      <div className="row">
        <select style={{maxWidth:"100%"}} aria-label="Practice topic" value={topic} onChange={e=>{setTopic(e.target.value);setGen({...gen,topic:e.target.value,area:area==="All"?subject(all.find(q=>q.topic===e.target.value)||{})||subjects[0]:area});setPage(0)}}>
          <option value="">All topics</option>
          {[...new Set(pool.map(q=>q.topic))].sort().map(t=><option key={t}>{t}</option>)}
        </select>
        <label><input type="checkbox" checked={missed} onChange={e=>{setMissed(e.target.checked);setPage(0)}}/> Review mistakes</label>
        <span>{shown.length} questions · Page {index+1}</span>
        <button className="plain" disabled={!index} onClick={()=>setPage(index-1)}>Previous</button>
        <button className="plain" disabled={(index+1)*15>=shown.length} onClick={()=>setPage(index+1)}>Next</button>
      </div>
      {topic&&<h2>{topic}</h2>}
      {qs&&!shown.length&&<p className="notice">{missed?"No mistakes to review here.":"No saved questions here. Select another topic or generate a set."}</p>}
      {shown.slice(index*15,index*15+15).map((q, n) => {
        const a = q.attempt;
        return (
          <div className="mcq" key={q.id}>
            {(n === 0 || shown[index*15+n - 1].topic !== q.topic) && <h3>{subject(q)} · {q.topic}</h3>}
            <p>{a?.correct ? "✓ " : ""}{q.question} {q.ai && <span className="badge Theory">AI</span>}</p>
            {q.options.map((o, i) => {
              const cls = "opt" + (a && i === a.answer ? " right" : "") + (a && i === a.choice && !a.correct ? " wrong" : "");
              return (
                <button key={i} className={cls} disabled={!!a} onClick={() => pick(q, i)}>
                  {String.fromCharCode(65 + i)}. {o}{a && i === a.answer ? "  ✓" : ""}{a && i === a.choice && !a.correct ? "  ✗" : ""}
                </button>
              );
            })}
            {a && <p className="muted">{a.explanation} <button className="plain" onClick={() => {setMissed(false);setTopic(q.topic);setArea(subject(q));setPage(0);retry(q)}}>Try again</button></p>}
          </div>
        );
      })}
    </>
  );
}

export const TEMPLATES = {
  Python: "n = int(input())\nprint(n)\n",
  JavaScript: "const lines = require('fs').readFileSync(0, 'utf8').split('\\n');\nconsole.log(lines[0]);\n",
  "C++": "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n",
  C: "#include <stdio.h>\n\nint main() {\n    \n    return 0;\n}\n",
  Java: "import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        \n    }\n}\n",
};

export function Compiler({ code, setCode, lang, setLang, input, setInput, onCheck, checking }) {
  const [langs, setLangs] = useState([]);
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { api.languages().then((d) => setLangs(d.languages)).catch(() => {}); }, []);

  async function run() {
    if(code.length>20000)return setErr("Maximum 20,000 characters.");
    setBusy(true); setErr(""); setOut(null);
    try { setOut(await api.run(lang, code, input)); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <div>
      <div className="row">
        <select value={lang} disabled={!!busy} onChange={(e) => {setLang(e.target.value);setOut(null)}} aria-label="Language">
          {(langs.length ? langs : [lang]).map((l) => <option key={l}>{l}</option>)}
        </select>
        <span className="muted">Reads standard input, prints standard output.</span>
      </div>
      <Editor lang={lang} value={code} issues={out?.issues} change={v=>{setOut(null);setCode(v)}} run={()=>!busy&&run()}/>
      <label className="muted">Input</label>
      <textarea className="code small" spellCheck="false" value={input} onChange={(e) => setInput(e.target.value)} />
      <div className="row">
        <button className="plain" disabled={busy} onClick={run}>{busy ? "Running…" : "Run"}</button>
        {onCheck && <button className="solid" disabled={checking} onClick={onCheck}>{checking ? "Reviewing…" : "Check with AI"}</button>}
      </div>
      {err && <p className="error">{err}</p>}
      {out && (out.compile_error
        ? <pre className="text">Compile error:{"\n"}{out.compile_error}</pre>
        : <><pre className="text">{out.stdout || "(no output)"}</pre>{out.stderr && <pre className="text">{out.stderr}</pre>}<p className="muted">{out.timed_out ? "Time limit exceeded (5 s)" : `Finished in ${out.ms} ms`}</p></>)}
    </div>
  );
}

export function Coding({ embedded = false }) {
  const [topic, setTopic] = useState("All topics");
  const [filter, setFilter] = useState("");
  const [reply, setReply] = useState("");
  const [hinglish, setHinglish] = useState(true);
  const [tasks, setTasks] = useState(null);
  const [langs, setLangs] = useState([]);
  const [i, setI] = useState(0);
  const [lang, setLang] = useState("Python");
  const [codes, setCodes] = useState({});
  const [stdin, setStdin] = useState(null); // null = use the sample input of the current question
  const [out, setOut] = useState(null);
  const [sub, setSub] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [free,setFree]=useState(false);
  const [mock,setMock]=useState(null);
  const [scores,setScores]=useState({});
  const [left, setLeft] = useState(null);

  useEffect(() => {
    api.coding().then((d) => setTasks(d.tasks)).catch((e) => setErr(e.message));
    api.languages().then((d) => { setLangs(d.languages); setLang(d.languages[0]); }).catch(() => {});
  }, []);
  useEffect(() => {
    if(!mock || mock.finished)return;
    const tick=()=> {
      const remaining=Math.max(0,Math.ceil((mock.end-Date.now())/1000));
      setLeft(remaining);
      if(!remaining)setMock({...mock,finished:true});
    };
    tick();
    const timer=setInterval(tick,500);
    return ()=>clearInterval(timer);
  },[mock]);
  function choose(index){
    setI(index);setOut(null);setSub(null);setStdin(null);setReply("");setErr("");
  }
  function start(){
    const pick=pool=>pool[Math.floor(Math.random()*pool.length)];
    const pair=[pick(tasks.slice(0,7)),pick(tasks.filter(t=>t.statement.includes(" / Pro")))];
    setMock({pair,end:Date.now()+5400000});setLeft(5400);setScores({});
    setLang(langs[0]||"Python");choose(tasks.indexOf(pair[0]));
  }
  const task = tasks?.[i];
  if (!task) return err ? <p className="error">{err}</p> : <p className="muted">Loading…</p>;
  const group = t => t.statement.split("\n")[0].split(" / ").length===2 ? t.statement.split(" / ")[0] : "NQT essentials";
  const matches = tasks.filter(t=>(topic==="All topics" || group(t)===topic) && t.title.toLowerCase().includes(filter.trim().toLowerCase()));
  async function consult(mode) {
    setBusy(mode); setReply(""); setErr("");
    try { setReply((await api.coach(task.id,{mode,lang,code,hinglish})).reply); }
    catch(e) { setErr(e.message); }
    finally { setBusy(""); }
  }
  const input = stdin ?? task.sample_input;
  const key = `${mock?.end||0}:${task.id}:${lang}`;
  const code = codes[key] ?? TEMPLATES[lang] ?? "";

  async function go(kind) {
    if(code.length>20000)return setErr("Maximum 20,000 characters.");
    if(mock && (mock.finished||Date.now()>=mock.end))return;
    if(busy)return;
    setBusy(kind); setErr("");setOut(null);setSub(null);
    try {
      if (kind === "run") { setOut(await api.run(lang, code, input)); }
      else {
        const r = await api.codingSubmit(task.id, lang, code);
        setSub(r);
        if(mock)setScores(old=>({...old,[task.id]:Math.max(old[task.id]||0,r.solved?100:Math.floor(100*r.passed/r.total)||0)}));
        if (r.solved) setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, solved: true } : t)));
      }
    } catch (e) { setErr(e.message); }
    setBusy("");
  }
  const clock = left === null ? "" : left <= 0 ? "Time is up" : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  return (
    <>
      <div className="row">
        {mock ? <>
          <strong>Advanced coding · {mock.finished?"Finished":clock}</strong>
          {mock.pair.map((t,n)=><button key={t.id} className={task===t?"solid":"plain"} disabled={!!busy} onClick={()=>choose(tasks.indexOf(t))}>Q{n+1} · {scores[t.id]||0}%</button>)}
          <button className="plain" disabled={!!busy} onClick={()=>{
            if(mock.finished){setMock(null);setLeft(null);choose(i)}
            else if(window.confirm("Finish and lock this practice attempt?"))setMock({...mock,finished:true})
          }}>{mock.finished?"Return to practice":"Finish mock"}</button>
        </> : <>
        <button className="plain" disabled={!!busy} onClick={()=>{setFree(!free);setOut(null);setSub(null)}}>{free?"Back to challenges":"Free playground"}</button>
        {!free&&<><strong>{tasks.filter(t=>t.solved).length} / {tasks.length} solved</strong>
        <input type="search" placeholder="Find a challenge" value={filter} onChange={e=>setFilter(e.target.value)}/>
        <select aria-label="Topic" value={topic} onChange={e=>setTopic(e.target.value)}>
          {["All topics", ...new Set(tasks.map(group))].map(g=><option key={g}>{g}</option>)}
        </select>
        <select aria-label="Challenge" style={{maxWidth:"100%"}} disabled={!!busy || !matches.length} value={matches.includes(task)?i:""} onChange={e=>{
          setI(+e.target.value); setOut(null); setSub(null); setStdin(null); setReply(""); setErr("");
        }}>
          <option disabled value="">{matches.length ? "Select a challenge" : "No matches"}</option>
          {matches.map(t=><option key={t.id} value={tasks.indexOf(t)}>{t.solved?"✓ ":""}{t.title}</option>)}
        </select>
        {!embedded && <button className="solid" disabled={!!busy||!tasks.some(t=>t.statement.includes(" / Pro"))} onClick={start}>Start 90 min NQT mock</button>}</>}
        </>}
      </div>
      {mock && <section className="mentor">{mock.finished?<strong>Practice score · {mock.pair.reduce((v,t)=>v+(scores[t.id]||0),0)}/200</strong>:"Two tasks · Submit before time runs out. Best test pass percentage per task counts. Stay on this tab. Leaving Coding Lab ends this local session."}</section>}
      {err && <p className="error">{err}</p>}
      {free?<Playground/>:<div className="cols" key={task.id}>
        <div>
          <h2>{task.title} {task.solved && "✓"}</h2>
          <pre className="text">{task.statement}</pre>
          <h3>Sample input</h3><pre className="text">{task.sample_input}</pre>
          <h3>Sample output</h3><pre className="text">{task.sample_output}</pre>
          <p className="muted">Submit checks your code on hidden test cases, like the real exam. Read from standard input and print to standard output.</p>
          {!mock && <section className="mentor">
            <div className="row"><strong>AI coach</strong><label><input type="checkbox" checked={hinglish} onChange={e=>setHinglish(e.target.checked)}/> Hinglish</label></div>
            <p className="muted">Uses your current code and sample with Ollama. Verify suggestions before submitting.</p>
            <div className="chips">{["Hint","Dry run","Debug","Complexity","Edge cases","Editorial","Interview","Review"].map(mode=>
              <button key={mode} disabled={!!busy} onClick={()=>consult(mode)}>{busy===mode?"Thinking…":mode}</button>)}</div>
            {reply && <pre className="text" aria-live="polite">{reply}</pre>}
          </section>}
        </div>
        <div>
          <div className="row">
            <select value={lang} disabled={!!busy} onChange={(e) => {setLang(e.target.value);setOut(null);setSub(null);setReply("")}}>{(langs.length ? langs : ["Python"]).map((l) => <option key={l}>{l}</option>)}</select>
            <span className="muted">Missing a language? Install its compiler (g++, JDK) and restart Django.</span>
          </div>
          <Editor key={key} locked={mock?.finished} lang={lang} value={code} issues={sub?.issues||out?.issues} change={v=>{setSub(null);setOut(null);setCodes(old=>({...old,[key]:v}))}} run={()=>!busy&&go("run")}/>
          {busy&&<div className="running8" role="status">{busy==="run"?"Executing code…":busy==="submit"?"Running test cases…":"Preparing AI response…"}</div>}
          <label className="muted">Custom input</label>
          <textarea readOnly={mock?.finished} className="code small" spellCheck="false" value={input} onChange={(e) => setStdin(e.target.value)} />
          <div className="row">
            <button className="plain" disabled={!!busy||mock?.finished} onClick={() => go("run")}>{busy === "run" ? "Running…" : "Run"}</button>
            <button className="solid" disabled={!!busy||mock?.finished} onClick={() => go("submit")}>{busy === "submit" ? "Checking…" : "Submit"}</button>
          </div>
          {out && (out.compile_error
            ? <pre className="text">Compile error:{"\n"}{out.compile_error}</pre>
            : <><pre className="text">{out.stdout || "(no output)"}</pre>{out.stderr && <pre className="text">{out.stderr}</pre>}<p className="muted">{out.timed_out ? "Time limit exceeded (5 s)" : `Finished in ${out.ms} ms`}</p></>)}
          {out && input===task.sample_input && !out.exit && !out.timed_out && !out.compile_error &&
            <div className={"feedback "+(out.stdout.trim()===task.sample_output.trim()?"ok":"bad")}>
            {out.stdout.trim()===task.sample_output.trim()?"Sample passed":"Sample mismatch · Expected "+task.sample_output}</div>}
          {sub && (sub.compile_error
            ? <pre className="text">Compile error:{"\n"}{sub.compile_error}</pre>
            : <div className="text result8"><strong>{sub.solved ? "All tests passed ✓" : `Passed ${sub.passed} of ${sub.total}`}</strong>{sub.results.map((r, n) => <div key={n} className={r==="Passed"?"pass8":"fail8"} style={{animationDelay:n*50+"ms"}}>Test {n + 1} · {r}</div>)}</div>)}
        </div>
      </div>}
    </>
  );
}

function Playground(){
 const [lang,setLang]=useState('Python'),[codes,setCodes]=useState({}),[stdin,setInput]=useState('')
 return <section className="card"><h2>Free playground</h2><p className="muted">Experiment with a snippet and custom input. Run trusted code only on your own computer.</p>
 <Compiler lang={lang} setLang={setLang} code={codes[lang]??TEMPLATES[lang]} setCode={v=>setCodes(old=>({...old,[lang]:v}))} input={stdin} setInput={setInput}/></section>
}
