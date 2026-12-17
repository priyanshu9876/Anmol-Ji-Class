"""Runs student code on THIS computer. Only use it locally: it is not a security sandbox."""
import os
import shutil
import subprocess
import sys
import tempfile
import time
from functools import lru_cache


@lru_cache(maxsize=1)
def java_compiler():
    if shutil.which("javac"):
        return ["javac"]
    if shutil.which("java"):
        cmd=["java","-m","jdk.compiler/com.sun.tools.javac.Main"]
        try:
            if subprocess.run(cmd+["-version"],capture_output=True,timeout=5).returncode==0:
                return cmd
        except (OSError, subprocess.TimeoutExpired):
            pass
    return []



def available():
    langs = ["Python"]
    if shutil.which("node"):
        langs.append("JavaScript")
    if shutil.which("g++"):
        langs.append("C++")
    if shutil.which("gcc"):
        langs.append("C")
    if shutil.which("java") and java_compiler():
        langs.append("Java")
    return langs


def _spec(lang, d):
    exe = os.path.join(d, "main.exe" if os.name == "nt" else "main")
    return {
        "Python": ("main.py", None, [sys.executable, "main.py"]),
        "JavaScript": ("main.js", None, ["node", "main.js"]),
        "C++": ("main.cpp", ["g++", "-O2", "-o", "main", "main.cpp"], [exe]),
        "C": ("main.c", ["gcc", "-O2", "-o", "main", "main.c"], [exe]),
        "Java": ("Main.java", java_compiler()+["-proc:none","-encoding","UTF-8","Main.java"], ["java", "Main"]),
    }[lang]


def _sub(cmd, d, stdin, timeout):
    return subprocess.run(cmd, cwd=d, input=stdin, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=timeout, env={**os.environ,"LC_ALL":"C"})


def run_many(lang, code, inputs, timeout=5):
    """Compile once, run once per input. Returns {"compile_error": ...} or {"runs": [...]}."""
    with tempfile.TemporaryDirectory() as d:
        fname, compile_cmd, run_cmd = _spec(lang, d)
        with open(os.path.join(d, fname), "w", encoding="utf-8") as f:
            f.write(code)
        if compile_cmd:
            try:
                c = _sub(compile_cmd, d, "", 60)
            except subprocess.TimeoutExpired:
                return {"compile_error": "Compilation took too long."}
            if c.returncode:
                return {"compile_error": (c.stderr or c.stdout)[:3000]}
        runs = []
        for stdin in inputs:
            start = time.time()
            try:
                p = _sub(run_cmd, d, stdin, timeout)
                runs.append({"stdout": p.stdout[:20000], "stderr": p.stderr[:3000], "exit": p.returncode,
                             "timed_out": False, "ms": int((time.time() - start) * 1000)})
            except subprocess.TimeoutExpired:
                runs.append({"stdout": "", "stderr": "", "exit": None, "timed_out": True, "ms": timeout * 1000})
        return {"runs": runs}


def run(lang, code, stdin=""):
    r = run_many(lang, code, [stdin])
    result = r if "compile_error" in r else r["runs"][0]
    result["issues"] = parse_errors(lang,result.get("compile_error") or (result.get("stderr") if result.get("exit") else ""))
    return result


def parse_errors(lang, message):
    import re
    if not message:
        return []
    found=[]
    def add(line,col,msg,length=0):
        found.append(dict(line=int(line),column=int(col or 0),message=msg.strip()[:500],length=length))
    if lang in ("C","C++"):
        for m in re.finditer(r"main\.c(?:pp)?:(\d+):(\d+): (?:fatal )?error: ([^\n]+)",message):
            add(*m.groups())
    elif lang=="Java":
        for m in re.finditer(r"Main.java:(\d+): error: ([^\n]+)\n[^\n]*\n([ \t]*)\^",message):
            add(m[1],len(m[3])+1,m[2])
        if not found:
            m=re.search(r"\(Main.java:(\d+)\)",message)
            if m:add(m[1],0,message.splitlines()[0])
    elif lang=="Python":
        hits=list(re.finditer(r'File "[^"]*main.py", line (\d+)',message))
        if hits:
            detail=message[hits[-1].end():].splitlines()
            name=re.search(r"name '([^']+)' is not defined",message)
            col=0
            # Traceback lines are stripped of their original indentation.
            if name:
                add(hits[-1][1],0,detail[-1],len(name[1]))
                found[-1]['word']=name[1]
            else:
                add(hits[-1][1],col,detail[-1])
    else:
        m=re.search(r"main\.js:(\d+)(?::(\d+))?",message)
        if m:
            caret=re.search(r"^([ \t]*)\^",message,re.M)
            msg=re.search(r"^\w*Error: .+",message,re.M)
            add(m[1],m[2] or (len(caret[1])+1 if caret else 0),msg[0] if msg else "JavaScript error")
    return found[:12]


def diagnose(lang,code):
    if lang=="Python":
        try:
            compile(code,"main.py","exec")
        except SyntaxError as exc:
            return [dict(line=exc.lineno or 1,column=exc.offset or 0,
                         length=max(0,(exc.end_offset or 0)-(exc.offset or 0)),message=exc.msg)]
        return []
    with tempfile.TemporaryDirectory() as folder:
        fname,cmd,_=_spec(lang,folder)
        with open(os.path.join(folder,fname),"w",encoding="utf8") as f:
            f.write(code)
        if lang in ("C","C++"):
            cmd=[cmd[0],"-fsyntax-only","-fdiagnostics-color=never",fname]
        elif lang=="JavaScript":
            cmd=["node","--check",fname]
        proc=_sub(cmd,folder,"",12)
        if proc.returncode:
            msg=proc.stderr or proc.stdout
            return parse_errors(lang,msg) or [dict(line=0,column=0,message=msg[:400])]
        return []

# Disable local code execution on Render
if os.getenv("RENDER") == "true":

    def available():
        return []

    def run_many(*args, **kwargs):
        return {
            "compile_error": "Online compiler is temporarily disabled."
        }

    def diagnose(*args, **kwargs):
        return []

