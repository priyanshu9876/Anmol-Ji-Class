import {Side,Brand,Home,Banner,Orbit,routes} from './Studio'
import ExamDesk from "./ExamDesk.jsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, auth } from "./api.js";
import { Aptitude, Coding, Compiler, TEMPLATES } from "./Nqt.jsx";
import { PdfQuiz } from "./Quiz.jsx";
import { ThemeToggle, useTheme } from "./theme.jsx";

const LEVELS = ["All", "Basic", "Core", "Pro", "Theory"];
// Theory topics open a question + compiler workspace, so they are shown as "Practice"
const LABEL = { Theory: "Practice" };
const label = (l) => LABEL[l] || l;
const PAGES = [["dsa", "DSA Sheet"], ["bank", "Problem Bank"], ["desk", "Exam Desk"], ["syllabus", "NQT Syllabus"], ["aptitude", "NQT Aptitude"], ["coding", "Coding Lab"], ["quiz", "PDF Quiz"]];
const LANGS = ["C++", "Java", "Python", "JavaScript"];

function Auth({ onDone, theme, toggle }) {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ username: "", password: "" });
  const [err, setErr] = useState("");

  async function submit(e) {
    e.preventDefault();
    setErr("");
    try {
      const r = await api[mode](f.username, f.password);
      auth.set(r.token, r.username);
      onDone();
    } catch (x) {
      setErr(x.message);
    }
  }

  return (
    <form className="auth card" onSubmit={submit}>
      <div className="auth-theme"><ThemeToggle theme={theme} toggle={toggle} /></div>
      <Brand/><div className="loginArt"><Orbit/></div>
      <p className="muted">{mode === "login" ? "Log in to continue your progress." : "Create a student account."}</p>
      <input placeholder="Username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
      <input type="password" placeholder="Password (6+ characters)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {err && <p className="error">{err}</p>}
      <button className="solid">{mode === "login" ? "Log in" : "Create account"}</button>
      <button type="button" className="plain" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "New here? Create an account" : "Have an account? Log in"}
      </button>
    </form>
  );
}

function Panel({ p, onClose, onSolved }) {
  const [tab, setTab] = useState("practice");
  const [d, setD] = useState(null);
  const [code, setCode] = useState("");
  const [lang, setLang] = useState("C++");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function run(kind, fn) {
    setBusy(kind); setErr("");
    try {
      const x = await fn();
      setD(x);
      if (kind === "question") setInput(x.question?.sample_input || "");
      if (kind === "feedback") onSolved();
    } catch (e) {
      setErr(e.message);
    }
    setBusy("");
  }

  useEffect(() => {
    let live = true;
    setD(null); setErr(""); setTab("practice"); setInput("");
    api.detail(p.id)
      .then((x) => {
        if (!live) return;
        setD(x); setLang(x.language || "C++");
        setCode(x.code || TEMPLATES[x.language || "C++"] || "");
        setInput(x.question?.sample_input || "");
        if (!x.question) run("question", () => api.question(p.id)); // write the question the first time
      })
      .catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function changeLang(l) {
    // swap the starter template only if the student has not typed their own code
    if (!code.trim() || Object.values(TEMPLATES).includes(code)) setCode(TEMPLATES[l] || "");
    setLang(l);
  }
  const q = d?.question;

  return (
    <aside className="panel wide">
      <div className="panel-head">
        <div>
          <h2>{p.title}</h2>
          <span className={"badge " + p.level}>{label(p.level)}</span>{" "}
          <a href={p.url} target="_blank" rel="noreferrer">Search this problem online</a>
        </div>
        <button className="plain" onClick={onClose} aria-label="Close">← Back</button>
      </div>
      <div className="tabs">
        <button className={tab === "practice" ? "on" : ""} onClick={() => setTab("practice")}>Question + Compiler</button>
        <button className={tab === "notes" ? "on" : ""} onClick={() => setTab("notes")}>AI notes</button>
      </div>
      {err && <p className="error">{err}</p>}
      {!d && !err && <p className="muted">Loading…</p>}

      {d && tab === "practice" && (
        <div className="cols">
          <div>
            {busy === "question" && <p className="muted">The AI is writing the question. This can take a minute the first time.</p>}
            {q ? (
              <>
                <pre className="text">{q.statement}</pre>
                {q.input_format && <><h3>Input</h3><pre className="text">{q.input_format}</pre></>}
                {q.output_format && <><h3>Output</h3><pre className="text">{q.output_format}</pre></>}
                {q.constraints && <><h3>Constraints</h3><pre className="text">{q.constraints}</pre></>}
                <h3>Sample input</h3><pre className="text">{q.sample_input}</pre>
                <h3>Sample output</h3><pre className="text">{q.sample_output}</pre>
                {q.hint && <details className="muted"><summary>Hint</summary>{q.hint}</details>}
                <p className="muted">
                  The AI writes this question and can make mistakes.{" "}
                  <button className="plain" disabled={!!busy} onClick={() => run("question", () => api.question(p.id, true))}>New question</button>
                </p>
              </>
            ) : !busy && (
              <button className="solid" onClick={() => run("question", () => api.question(p.id))}>Generate question with AI</button>
            )}
            {d.feedback && <><h3>AI feedback</h3><pre className="text">{d.feedback}</pre></>}
          </div>
          <Compiler
            code={code} setCode={setCode} lang={lang} setLang={changeLang} input={input} setInput={setInput}
            checking={busy === "feedback"}
            onCheck={() => run("feedback", () => api.submit(p.id, code, lang))}
          />
        </div>
      )}

      {d && tab === "notes" && (
        <>
          <button className="solid" disabled={busy} onClick={() => run("notes", () => api.notes(p.id))}>
            {busy === "notes" ? "Writing notes…" : d.notes ? "Regenerate notes" : "Generate notes with AI"}
          </button>
          {busy === "notes" && <p className="muted">The local model is working. This can take a minute.</p>}
          {d.notes ? <pre className="text">{d.notes}</pre> : !busy && <p className="muted">No notes yet. Generate them when you want a summary.</p>}
        </>
      )}
    </aside>
  );
}

function Suggest({ modules, onAdded, onClose }) {
  const [module, setModule] = useState(modules[0]);
  const [topic, setTopic] = useState("");
  const [items, setItems] = useState([]);
  const [added, setAdded] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function go() {
    setBusy(true); setErr(""); setItems([]);
    try { setItems((await api.suggest(module, topic)).questions); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  async function add(q) {
    try {
      await api.addProblem({ module, ...q });
      setAdded([...added, q.title]);
      onAdded();
    } catch (e) { setErr(e.message); }
  }

  return (
    <section className="suggest">
      <div className="row">
        <strong>AI question suggestions</strong>
        <button className="plain" onClick={onClose}>Close</button>
      </div>
      <div className="row">
        <select value={module} onChange={(e) => setModule(e.target.value)}>
          {modules.map((m) => <option key={m}>{m}</option>)}
        </select>
        <input placeholder="Focus (optional), e.g. two pointers" value={topic} onChange={(e) => setTopic(e.target.value)} />
        <button className="solid" disabled={busy} onClick={go}>{busy ? "Thinking…" : "Suggest 5 questions"}</button>
      </div>
      {err && <p className="error">{err}</p>}
      {items.map((q) => (
        <div className="row item" key={q.title}>
          <span>{q.title} <span className={"badge " + q.level}>{q.level}</span> <span className="muted">{q.section}</span></span>
          <button className="plain" disabled={added.includes(q.title)} onClick={() => add(q)}>
            {added.includes(q.title) ? "Added" : "Add to sheet"}
          </button>
        </div>
      ))}
    </section>
  );
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(!!auth.token());
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [level, setLevel] = useState("All");
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState({});
  const [sel, setSel] = useState(null);
  const [showAI, setShowAI] = useState(false);
  const [trail,setTrail]=useState([{page:"home"}]);
  const {page,target}=trail.at(-1);
  const setPage=(next,target="")=>{
    setTrail(prev=>next==="home"?[{page:"home"}]:[...prev.slice(-25),{page:next,target}]);
    setQuery("");setLevel("All");setShowAI(false);setSel(null);window.scrollTo(0,0);
  };
  function back(){ setTrail(p=>p.length>1?p.slice(0,-1):[{page:"home"}]);setQuery("");setLevel("All");setSel(null);setShowAI(false);window.scrollTo(0,0) }
  const [theme, toggleTheme] = useTheme();

  useEffect(() => {
    const out = () => { setLoggedIn(false); setData(null); };
    window.addEventListener("logout", out);
    return () => window.removeEventListener("logout", out);
  }, []);

  const load = useCallback(() => {
    api.sheet().then(setData).catch((e) => e.status !== 401 && setErr(e.message));
  }, []);
  useEffect(() => { if (loggedIn) load(); }, [loggedIn, load]);

  const modules = useMemo(
    () => (data?.modules || []).filter((m) => (m.name.startsWith("LeetCode · ") ? "bank" : m.name.startsWith("NQT") ? "syllabus" : "dsa") === page),
    [data, page]
  );

  const stats = useMemo(() => {
    const s = { all: [0, 0] };
    modules.forEach((m) => m.sections.forEach((sec) => sec.problems.forEach((p) => {
      s[p.level] = s[p.level] || [0, 0];
      [s.all, s[p.level]].forEach((x) => { x[1] += 1; x[0] += p.solved ? 1 : 0; });
    })));
    return s;
  }, [modules]);

  async function toggle(id) {
    const flip = (fn) => setData((d) => ({ modules: d.modules.map((m) => ({ ...m, sections: m.sections.map((s) => ({ ...s, problems: s.problems.map(fn) })) })) }));
    flip((p) => (p.id === id ? { ...p, solved: !p.solved } : p));
    try { await api.toggle(id); } catch (e) { setErr(e.message); load(); }
  }

  if (!loggedIn) return <Auth onDone={() => setLoggedIn(true)} theme={theme} toggle={toggleTheme} />;

  const logout = () => { auth.clear(); setLoggedIn(false); setData(null); };
  const topbar=<Side page={page} go={setPage} back={back} logout={()=>{setPage("home");logout()}} theme={theme} toggleTheme={toggleTheme}/>;
  if(page==="home")return <>{topbar}<Home go={setPage} data={data}/></>
  const titles = { ssc:"SSC CGL", desk: "Exam Desk", aptitude: "NQT Aptitude Practice", coding: "Coding Lab", quiz: "PDF Quiz" };
  if (titles[page]) {
    return (
      <>
        {topbar}
        <main className="wide" key={page}>
          <Banner page={page} title={titles[page]}/>
          {page === "desk" ? <ExamDesk navigate={setPage} /> : page === "coding" ? <Coding /> : page === "quiz" ? <PdfQuiz /> : <Aptitude key={page+target} ssc={page==="ssc"} initial={target} />}
        </main>
      </>
    );
  }

  const q = query.trim().toLowerCase();
  const [done, total] = stats.all;
  return (
    <>
    {topbar}
    <main>
      <header>
        <Banner page={page} title={routes.find(r=>r[0]===page)[1]}/>
        {page==="bank" && <p className="muted">Open a range or search by title or number. Links open LeetCode. Premium questions require access there.</p>}
        <p className="count">{done} / {total} solved</p>
        <div className="bar"><span style={{ width: (total ? (done / total) * 100 : 0) + "%" }} /></div>
        {page === "dsa" && (
          <p className="muted">
            {["Basic", "Core", "Pro"].map((l) => `${l} ${(stats[l] || [0, 0]).join(" / ")}`).join("   ·   ")}
          </p>
        )}
      </header>

      <div className="row controls">
        <input type="search" placeholder="Search problems" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="chips">
          {page==="syllabus"&&<button onClick={()=>setPage("aptitude")}>Start MCQs →</button>}
          {page!=="syllabus"&&LEVELS.map((l) => <button key={l} className={l === level ? "on" : ""} onClick={() => setLevel(l)}>{label(l)}</button>)}
        </div>
        {page!=="syllabus"&&<button className="solid" onClick={() => setShowAI(!showAI)}>AI suggestions</button>}
      </div>

      {showAI && data && <Suggest modules={modules.map((m) => m.name)} onAdded={load} onClose={() => setShowAI(false)} />}
      {err && <p className="error">{err}</p>}
      {!data && !err && <p className="muted">Loading…</p>}

      {modules.map((m) => {
        const sections = m.sections
          .map((s) => ({ ...s, shown: s.problems.filter((p) => (level === "All" || p.level === level) && p.title.toLowerCase().includes(q)) }))
          .filter((s) => s.shown.length);
        if (!sections.length) return null;
        const all = m.sections.flatMap((s) => s.problems);
        const open = !(closed[m.name] ?? (page === "bank" && !q));
        return (
          <section key={m.name} className="module">
            <button className="module-head" aria-expanded={open} onClick={() => setClosed({ ...closed, [m.name]: open })}>
              <span>{m.name}</span>
              <span className="muted">{all.filter((p) => p.solved).length} / {all.length}</span>
            </button>
            {open && sections.map((s) => (
              <div key={s.name}>
                <h3>{s.name}</h3>
                <table><tbody>
                  {s.shown.map((p) => (
                    <tr key={p.id} className={p.solved ? "solved" : ""}>
                      <td className="check"><input type="checkbox" checked={p.solved} onChange={() => toggle(p.id)} aria-label={`Mark ${p.title} as solved`} /></td>
                      <td>{page==="bank" && <a href={p.url} target="_blank" rel="noreferrer" aria-label={"Open "+p.title} style={{color:"var(--accent)"}}>↗ </a>}<button className="link" onClick={() => page!=="syllabus"?setSel(p):m.name.includes("Coding Skills")?setPage("coding"):setPage("aptitude",p.title)}>{p.title}</button>{p.custom && <span className="muted"> (AI added)</span>}</td>
                      <td className="lv"><span className={"badge " + p.level}>{page==="syllabus"?(m.name.includes("Coding Skills")?"Code":"MCQ"):label(p.level)}</span></td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            ))}
          </section>
        );
      })}

      {sel && <Panel p={sel} onClose={() => setSel(null)} onSolved={load} />}
    </main>
    </>
  );
}
