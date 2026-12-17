const API_BASE = import.meta.env.VITE_API_URL || "";
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } },
};

export const auth = {
  token: () => store.get("token"),
  user: () => store.get("username"),
  set(token, username) { store.set("token", token); store.set("username", username); },
  clear() { store.del("token"); store.del("username"); },
};

async function call(path, method = "GET", body) {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const headers = { Authorization: "Bearer " + (auth.token() || "") };
  if (!isForm) headers["Content-Type"] = "application/json";
  const res = await fetch(API_BASE + "/api" + path, {
    method,
    headers,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && auth.token()) {
    auth.clear();
    window.dispatchEvent(new Event("logout"));
  }
  if (!res.ok) {
    const e = new Error(data.error || `Request failed (${res.status})`);
    e.status = res.status;
    throw e;
  }
  return data;
}

export const api = {
  tutor: data => call("/study/tutor/", "POST", data),
  study: data => call("/study/", "POST", data),
  login: (username, password) => call("/login/", "POST", { username, password }),
  register: (username, password) => call("/register/", "POST", { username, password }),
  sheet: () => call("/sheet/"),
  toggle: (id) => call(`/problems/${id}/toggle/`, "POST"),
  detail: (id) => call(`/problems/${id}/`),
  question: (id, regenerate = false) => call(`/problems/${id}/question/`, "POST", { regenerate }),
  notes: (id) => call(`/problems/${id}/notes/`, "POST"),
  submit: (id, code, language) => call(`/problems/${id}/submit/`, "POST", { code, language }),
  suggest: (module, topic) => call("/suggest/", "POST", { module, topic }),
  addProblem: (q) => call("/problems/add/", "POST", q),
  languages: () => call("/languages/"),
  diagnose: (language,code) => call("/diagnose/", "POST", {language,code}),
  run: (language, code, stdin) => call("/run/", "POST", { language, code, stdin }),
  coding: () => call("/coding/"),
  codingSubmit: (id, language, code) => call(`/coding/${id}/submit/`, "POST", { language, code }),
  mcqs: () => call("/mcq/"),
  mcqAnswer: (id, choice) => call(`/mcq/${id}/answer/`, "POST", { choice }),
  coach: (id, data) => call(`/coding/${id}/coach/`, "POST", data),
  mcqPdf: (file, area, progress, solve, settings={}) => {
    const f = new FormData();
    if(file) f.append("file", file);
    Object.entries(settings).forEach(([k,v])=>f.append(k,v));
    f.append("area", area);
    f.append("ai_solve", solve ? "1" : "0");
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open("POST", API_BASE + "/api/mcq/pdf/");
      x.setRequestHeader("Authorization", "Bearer " + auth.token());
      x.responseType = "json";
      x.upload.onprogress = e => e.lengthComputable && progress(Math.floor(100*e.loaded/e.total));
      x.onerror = () => reject(new Error("Upload interrupted. Check the server and retry."));
      x.onload = () => x.status === 200 && (x.response?.added || x.response?.preview) ? resolve(x.response)
        : reject(new Error(x.response?.error || "Upload failed (" + x.status + ")"));
      x.send(f);
    });
  },
  pdfJobs: () => call("/mcq/pdf/jobs/"),
  pdfJob: id => call("/mcq/pdf/jobs/"+id+"/"),
  pdfResume: id => call("/mcq/pdf/jobs/"+id+"/resume/", "POST", {}),
  pdfCreate: (file, area, progress, solve, settings={}) => {
    const f = new FormData();
    if (file) f.append("file",file);
    Object.entries(settings).forEach(([k,v])=>f.append(k,v));
    f.append("area",area); f.append("ai_solve",solve?"1":"0");
    return new Promise((resolve,reject)=>{
      const x=new XMLHttpRequest();
      x.open("POST",API_BASE + "/api/mcq/pdf/jobs/create/");
      x.setRequestHeader("Authorization","Bearer "+auth.token());
      x.responseType="json";
      x.upload.onprogress=e=>e.lengthComputable&&progress(Math.floor(100*e.loaded/e.total));
      x.onerror=()=>reject(new Error("Upload interrupted. Check backend and retry."));
      x.onload=()=>x.status===202&&x.response?.id?resolve(x.response):reject(new Error(x.response?.error||"Upload failed ("+x.status+")"));
      x.send(f);
    });
  },
  pdfDownload: async (id,kind) => {
    const res=await fetch(API_BASE + "/api/mcq/pdf/jobs/"+id+"/download/"+kind+"/",{headers:{Authorization:"Bearer "+auth.token()}});
    if(!res.ok) throw new Error("Export is not available yet.");
    const url=URL.createObjectURL(await res.blob());
    const a=document.createElement("a");
    a.href=url; a.download={notes:"study_notes.jsonl",review:"review.jsonl",report:"report.json",raw:"raw_pages.jsonl",manifest:"question_manifest.jsonl"}[kind];
    a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  },
  mcqDeleteSet: (source) => call("/mcq/source/delete/", "POST", { source }),
  mcqGenerate: (area, topic, ssc) => call("/mcq/generate/", "POST", { area, topic, ssc }),
};

