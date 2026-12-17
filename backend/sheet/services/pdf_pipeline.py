"""Disk-backed PDF ingestion. The source PDF is never edited.

The extraction and parsing stages intentionally retain raw page text, even for
front matter and uncertain pages. OCR and AI results are not ground truth.
"""
import io
import json
import os
import re
import shutil
import sqlite3
import subprocess
import unicodedata
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image, ImageOps, ImageFilter

DATA = Path(__file__).resolve().parents[1] / "tessdata"
Q_START = re.compile(r"(?im)^[ \t]*(?:[|¦]\s*)?(?:Q(?:uestion)?\.?\s*)?(\d{1,6})\s*[.):\-]\s*(?=\S)")
OPT = re.compile(r"(?i)(?<!\w)(?:\(([a-e1-5])\)|([a-e])[.)])\s*")
ANSWER = re.compile(r"(?i)\b(?:correct\s+(?:option|answer)|ans(?:wer)?)\.?\s*[:=\-]?\s*\(?([a-e1-5])\)?(?!\w)")
EXPLANATION = re.compile(r"(?i)\b(?:explanation|solution|reason)\s*[:\-]\s*")
KEY_HEAD = re.compile(r"(?im)^\s*(?:answer\s*key|correct\s*answers|answers|solutions?(?:\s*key)?)\s*[:\-]?\s*$")
KEY_PAIR = re.compile(r"(?i)(?<!\w)(\d{1,6})(?:\s*[.):\-]\s*|\s+|(?=\())\(?([a-e])\)?(?=\s|[,;]|$)")
SOLUTION = re.compile(r"(?im)^\s*(\d{1,6})\s*[.):\-]\s*\(([a-e])\)\s*")
CHAPTER = re.compile(r"(?im)^\s*(?:[|¦]\s*)?chapter\s*[-–:]?\s*(\d{1,3})\s*[:.\-–]?\s*([^\n]{0,100})")
INDEX_RANGE = re.compile(r"(?m)^\s*(?:\d{1,3}[.)]?\s+)?([^\n\d][^\n]{2,100}?)\s+(\d{1,4})\s*[-–—]\s*(\d{1,4})\s*$")
WATERMARK = re.compile(r"(?im)^\s*[#@*| ]{0,8}join\s*@?\s*cg\s+current\s+and\s+gs\s+for\s+notes\s*$")


def clean(s):
    return re.sub(r"\s+", " ", s).strip()


def normalize(s):
    # Deliberately do not rewrite fractions, decimal points or math symbols.
    s = unicodedata.normalize("NFC", s).replace("\r", "").replace("\u00a0", " ")
    s = s.replace("（", "(").replace("）", ")").replace("\u00ad", "")
    s = WATERMARK.sub("", s)
    return s


def meaningful(s):
    return len(clean(normalize(s))) >= 100 and len(re.findall(r"\b[A-Za-z]{2,}\b", normalize(s))) >= 12


def option_index(s):
    return int(s)-1 if s.isdigit() else "abcde".index(s.lower())


def image_for(page, dpi=300):
    scale = min(dpi / 72, 4400 / max(page.rect.width, page.rect.height, 1))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
    return Image.frombytes("RGB", (pix.width, pix.height), pix.samples)


def preprocess(im):
    gray = ImageOps.grayscale(im)
    # Conservative contrast adjustment; avoid aggressively destroying small fractions.
    return ImageOps.autocontrast(gray, cutoff=0.5).filter(ImageFilter.SHARPEN)


def detect_columns(im, override="auto"):
    w, h = im.size
    if override in ("single", "double", "triple", "0", "1"):
        n = {"single": 1, "double": 2, "triple": 3, "0": 1, "1": 2}[override]
        return [(round(w*i/n), 0, round(w*(i+1)/n), h) for i in range(n)]
    # Identify narrow whitespace gutters or printed vertical divider lines.
    small = im.resize((min(w, 1250), max(1, round(h*min(w,1250)/w))))
    a = np.asarray(small.convert("L"))
    hh, ww = a.shape
    density = (a[int(hh*.12):int(hh*.90)] < 155).mean(axis=0)
    smooth = np.convolve(density, np.ones(5)/5, mode="same")
    baseline = float(np.median(smooth[int(ww*.15):int(ww*.85)]))
    if baseline < .015:
        return [(0,0,w,h)]
    def gutter(target, radius):
        l, r = int(ww*(target-radius)), int(ww*(target+radius))
        # A thin dark divider surrounded by white margins is a good boundary.
        for x in sorted(range(l,r), key=lambda x: abs(x/ww-target)):
            if density[x] > .40 and x>12 and x+12<ww:
                if min(np.mean(density[x-12:x-4]), np.mean(density[x+4:x+12])) < baseline*.30:
                    return x
        runs = []
        start = None
        for x in range(l,r+1):
            low = x<r and smooth[x] < max(.006, baseline*.27)
            if low and start is None: start=x
            if not low and start is not None:
                if x-start >= max(4,ww*.004): runs.append((start,x))
                start=None
        if not runs: return None
        left,right=max(runs,key=lambda z: (z[1]-z[0])/(1+8*abs((z[0]+z[1])/2/ww-target)))
        return (left+right)//2
    first, second = gutter(1/3,.075), gutter(2/3,.075)
    middle = gutter(.5,.065)
    cuts = [first,second] if first is not None and second is not None else [middle] if middle is not None else []
    boundaries = [0] + [round(x*w/ww) for x in cuts] + [w]
    return [(a,0,b,h) for a,b in zip(boundaries,boundaries[1:])]


def _ocr_image(im, psm=6):
    """Use installed Tesseract or PyMuPDF's bundled OCR with local language data."""
    cmd = os.environ.get("TESSERACT_CMD") or shutil.which("tesseract")
    windows = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
    if not cmd and os.name=="nt" and windows.is_file(): cmd=str(windows)
    buf=io.BytesIO()
    # RGB explicitly avoids the empty grayscale pixmap result seen on Windows.
    im.convert("RGB").save(buf,format="PNG")
    data=buf.getvalue()
    if cmd:
        args=[cmd,"stdin","stdout","-l","eng","--psm",str(psm),"--dpi","300"]
        if (DATA/"eng.traineddata").is_file(): args+=["--tessdata-dir",str(DATA)]
        try:
            proc=subprocess.run(args,input=data,capture_output=True,timeout=120,check=True)
            result=proc.stdout.decode("utf-8","replace").strip()
            if result: return result
        except (OSError, subprocess.SubprocessError):
            pass
    # An RGB image inserted into a new PDF uses the verified page OCR path.
    with pymupdf.open() as tmp:
        pg=tmp.new_page(width=im.width*72/300,height=im.height*72/300)
        pg.insert_image(pg.rect,stream=data)
        kwargs={"tessdata":str(DATA)} if (DATA/"eng.traineddata").is_file() else {}
        tp=pg.get_textpage_ocr(language="eng",dpi=300,full=True,**kwargs)
        return pg.get_text(textpage=tp,sort=True).strip()


def extract_answer_table(im):
    """Reconstruct a dense answer-key grid, OCR number+letter pairs together.

    No letters are assigned using guessed sequential numbering. Missing cells
    remain missing; duplicate/conflicting readings are preserved for review.
    """
    import cv2
    a=np.array(im.convert("L"));h,w=a.shape
    bw=cv2.adaptiveThreshold(a,255,cv2.ADAPTIVE_THRESH_GAUSSIAN_C,cv2.THRESH_BINARY_INV,31,13)
    horiz=cv2.morphologyEx(bw,cv2.MORPH_OPEN,np.ones((1,max(20,round(w*.014))),np.uint8))
    vert=cv2.morphologyEx(bw,cv2.MORPH_OPEN,np.ones((max(20,round(h*.0095)),1),np.uint8))
    grid=cv2.bitwise_or(horiz,vert)
    _,_,stats,_=cv2.connectedComponentsWithStats(255-grid)
    boxes=[tuple(map(int,(x,y,ww,hh))) for x,y,ww,hh,area in stats[1:]
           if w*.017<ww<w*.08 and h*.009<hh<h*.028 and area>ww*hh*.58]
    if len(boxes)<30: return None
    mw,mh=np.median([b[2:] for b in boxes],axis=0)
    def clusters(vals,tol):
        groups=[]
        for v in sorted(vals):
            if groups and v-np.median(groups[-1])<tol: groups[-1].append(v)
            else: groups.append([v])
        return [(float(np.median(g)),len(g)) for g in groups]
    xs=[v for v,n in clusters([x+ww/2 for x,y,ww,hh in boxes],mw*.46) if n>=5]
    ys=[v for v,n in clusters([y+hh/2 for x,y,ww,hh in boxes],mh*.50) if n>=3]
    if len(xs)<4 or len(xs)%2 or len(ys)<3: return None
    tiles=[]
    for y in ys:
        for j in range(0,len(xs),2):
            tile=Image.new("L",(240,65),255)
            for k,x in enumerate(xs[j:j+2]):
                near=[b for b in boxes if abs(b[0]+b[2]/2-x)<mw*.42 and abs(b[1]+b[3]/2-y)<mh*.40]
                if near:
                    xx,yy,ww,hh=min(near,key=lambda b:abs(b[0]+b[2]/2-x)+abs(b[1]+b[3]/2-y))
                    crop=im.crop((xx+5,yy+5,xx+ww-5,yy+hh-5))
                else:
                    crop=im.crop((int(x-mw*.40),int(y-mh*.36),int(x+mw*.40),int(y+mh*.36)))
                crop=ImageOps.autocontrast(crop,cutoff=1)
                crop.thumbnail((112,56))
                tile.paste(crop,(k*112+3,4))
            tiles.append(tile)
    # OCR bounded groups, not hundreds of independent Tesseract processes.
    sheet=Image.new("L",(5*255,((len(tiles)+4)//5)*70),255)
    for i,tile in enumerate(tiles): sheet.paste(tile,((i%5)*255,(i//5)*70))
    texts=[]
    for y in range(0,sheet.height,1400):
        texts.append(_ocr_image(sheet.crop((0,y,sheet.width,min(y+1400,sheet.height))),6))
    raw="\n".join(texts)
    pairs=sorted({(int(n),option_index(a)) for n,a in KEY_PAIR.findall(raw) if int(n)>0})
    return {"text":raw,"pairs":pairs,"grid_rows":len(ys),"grid_columns":len(xs),"possible_pairs":len(tiles)}


def extract_page(page, mode="auto", layout="auto"):
    native=page.get_text(sort=True)
    # Retain even short native prose for text-only documents; watermark-only
    # native text must not suppress OCR on a scanned page.
    native_ok = meaningful(native) or (bool(clean(native)) and not page.get_images())
    if mode=="text" or (mode=="auto" and native_ok):
        # Use word/line positions for explicitly selected native columns.
        if layout in ("double","triple","1"):
            n=3 if layout=="triple" else 2
            rect=page.rect
            text="\n".join(page.get_text(clip=pymupdf.Rect(rect.x0+i*rect.width/n,rect.y0,rect.x0+(i+1)*rect.width/n,rect.y1),sort=True) for i in range(n))
        else:
            text=native
        return {"text":text,"native":native,"method":"native","columns":n if layout in ("double","triple","1") else 1,"warnings":[]}
    image=image_for(page)
    enhanced=preprocess(image)
    boxes=detect_columns(enhanced,layout)
    parts=[]; warnings=[]
    header=""
    try:
        header=_ocr_image(enhanced.crop((0,0,enhanced.width,max(1,int(enhanced.height*.13)))),6)
    except Exception as exc:
        warnings.append("Header OCR failed: "+str(exc)[:160])
    if re.search(r"(?i)answer\s*key",header):
        try:
            table=extract_answer_table(enhanced)
            if table and len(table["pairs"])>=max(8,table["possible_pairs"]*.20):
                unique=len({n for n,a in table["pairs"]})
                warnings.append(f"Answer table: {unique} unique keys read from approximately {table['possible_pairs']} grid positions; missing/conflicting keys require review.")
                return {"text":header+"\nAnswer Key\n"+table["text"],"header":header,"native":native,
                    "method":"ocr-answer-table","columns":table["grid_columns"],"answer_pairs":table["pairs"],"warnings":warnings}
        except Exception as exc:
            warnings.append("Answer-table recovery failed: "+str(exc)[:160])
    for box in boxes:
        try:
            part=_ocr_image(enhanced.crop(box),6 if len(boxes)>1 else 3)
            if len(clean(part))<20:
                part=_ocr_image(image.crop(box),3 if len(boxes)==1 else 6)
            if not clean(part): warnings.append("Empty OCR region")
            parts.append(part)
        except Exception as exc:
            warnings.append("Region OCR failed: "+str(exc)[:200])
            parts.append("")
    text="\n".join(parts)
    alternate=""
    if not meaningful(text) or any(not clean(p) for p in parts):
        try:
            kwargs={"tessdata":str(DATA)} if (DATA/"eng.traineddata").is_file() else {}
            tp=page.get_textpage_ocr(language="eng",dpi=300,full=True,**kwargs)
            alternate=page.get_text(textpage=tp,sort=True)
            if len(clean(alternate))>len(clean(text)):
                text=alternate
                warnings.append("Used whole-page OCR fallback; inspect reading order")
        except Exception as exc:
            warnings.append("Whole-page OCR failed: "+str(exc)[:200])
    if not clean(text):
        warnings.append("No readable OCR text; page needs review")
    # Some decorative answer-key banners do not OCR correctly on a header
    # crop. Retry grid detection if the complete page looks like an answer key.
    if classify(text)=="answers" or re.search(r"(?i)answer\s*key",text):
        try:
            table=extract_answer_table(enhanced)
            if table and len(table["pairs"])>=max(8,table["possible_pairs"]*.20):
                unique=len({n for n,a in table["pairs"]})
                warnings.append(f"Answer table: {unique} unique keys read from approximately {table['possible_pairs']} grid positions; missing/conflicting keys require review.")
                return {"text":header+"\nAnswer Key\n"+table["text"],"header":header,
                    "native":native,"alternate":text,"regions":parts,"method":"ocr-answer-table",
                    "columns":table["grid_columns"],"answer_pairs":table["pairs"],"warnings":warnings}
        except Exception as exc:
            warnings.append("Answer-table recovery failed: "+str(exc)[:160])
    return {"text":text,"header":header,"native":native,"alternate":alternate,"regions":parts,"method":"ocr","columns":len(boxes),"warnings":warnings}


def parse_block(number, block):
    explanation=""
    ex=EXPLANATION.search(block)
    if ex:
        explanation=clean(block[ex.end():]); block=block[:ex.start()]
    ans=ANSWER.search(block)
    answer=None
    if ans:
        answer=option_index(ans.group(1)); block=block[:ans.start()]+" "+block[ans.end():]
    marks=list(OPT.finditer(block))
    # Require an ordered, contiguous sequence. Extra option markers are
    # ambiguous; preserve the raw block for recovery instead of guessing.
    if len(marks)<2 or len(marks)>5: return None
    ids=[option_index(m.group(1) or m.group(2)) for m in marks]
    if ids!=list(range(len(ids))): return None
    q=clean(block[:marks[0].start()])
    opts=[clean(block[m.end():marks[i+1].start() if i+1<len(marks) else len(block)]) for i,m in enumerate(marks)]
    if not q or any(not o for o in opts) or len(set(o.casefold() for o in opts))!=len(opts):
        return None
    if answer is not None and answer>=len(opts): return None
    return {"number":number,"question":q,"options":opts,"answer":answer,"explanation":explanation,"ai":False,"answer_source":"book" if answer is not None else "missing"}


def classify(text):
    t=normalize(text)
    if not clean(t): return "unreadable"
    head=KEY_HEAD.search(t)
    keys=len(KEY_PAIR.findall(t[head.end():] if head else t))
    sol=len(SOLUTION.findall(t))
    markers=list(Q_START.finditer(t))
    valid=0
    for i,m in enumerate(markers):
        block=t[m.end():markers[i+1].start() if i+1<len(markers) else len(t)]
        if parse_block(int(m.group(1)),block): valid+=1
    if head and valid: return "mixed"
    if (head and (keys or sol)) or (sol>=2 and not valid) or (keys>=5 and not valid): return "answers"
    if valid: return "questions"
    # Numbered study notes often contain lettered labels. Require actual
    # question cues and a plausible sequence of answer option markers.
    for i,m in enumerate(markers):
        block=t[m.end():markers[i+1].start() if i+1<len(markers) else len(t)]
        ids=[option_index(o.group(1) or o.group(2)) for o in OPT.finditer(block)]
        if (0 in ids and 1 in ids and 2 in ids and
            ("?" in block or re.search(r"(?i)\b(?:which|what|find|calculate|how many|choose|select)\b",block))):
            return "question_candidate"
    if len(INDEX_RANGE.findall(t))>=3 or re.search(r"(?im)^\s*(?:index|contents|table of contents)\s*$",t): return "index"
    if len(clean(t))>=60 and len(re.findall(r"\b[A-Za-z]{2,}\b",t))>=8: return "notes"
    return "unknown"


def open_state(folder):
    db=sqlite3.connect(Path(folder)/"pipeline.sqlite3")
    db.row_factory=sqlite3.Row
    db.executescript("""
    CREATE TABLE IF NOT EXISTS pages(page INTEGER PRIMARY KEY, payload TEXT NOT NULL, category TEXT, chapter TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS questions(id INTEGER PRIMARY KEY, number INTEGER, chapter TEXT, first_page INTEGER, last_page INTEGER, payload TEXT, state TEXT DEFAULT 'pending', fingerprint TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS keys_found(chapter TEXT, number INTEGER, answer INTEGER, explanation TEXT, page INTEGER);
    CREATE TABLE IF NOT EXISTS issues(id INTEGER PRIMARY KEY, page INTEGER, kind TEXT, detail TEXT);
    CREATE TABLE IF NOT EXISTS notes(page INTEGER, chunk INTEGER, payload TEXT, PRIMARY KEY(page,chunk));
    CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT);
    """)
    return db


def meta(db,key,default=None):
    row=db.execute("SELECT v FROM meta WHERE k=?",(key,)).fetchone()
    return json.loads(row[0]) if row else default


def set_meta(db,key,value):
    db.execute("INSERT OR REPLACE INTO meta VALUES(?,?)",(key,json.dumps(value,ensure_ascii=False)))


def issue(db,page,kind,detail):
    db.execute("INSERT INTO issues(page,kind,detail) VALUES(?,?,?)",(page,kind,detail))


def chapter_for(text,current,page,bookmarks):
    m=CHAPTER.search(text)
    if m:
        title=clean(m.group(2))
        # Keep title in report, but use stable chapter-number prefix for repeat headers.
        return f"Chapter {int(m.group(1))}"+(f": {title}" if title else "")
    for item in bookmarks:
        if item[2]==page: current=item[1]
    return current


def scope(chapter):
    # Preserve the full title where available; normalize OCR punctuation/case.
    return re.sub(r"[^a-z0-9]+"," ",chapter.lower()).strip()


def fingerprint(q):
    import hashlib
    return hashlib.sha256(clean(q["question"]).casefold().encode()+b"\0"+json.dumps([clean(x).casefold() for x in q["options"]],ensure_ascii=False).encode()).hexdigest()


def save_question(db,q,chapter,first,last):
    q={**q,"chapter":chapter,"source_pages":[first,last]}
    db.execute("INSERT OR IGNORE INTO questions(number,chapter,first_page,last_page,payload,state,fingerprint) VALUES(?,?,?,?,?,?,?)",
        (q["number"],scope(chapter),first,last,json.dumps(q,ensure_ascii=False),"ready" if q["answer"] is not None else "pending",fingerprint(q)))


def extract_keys(db,text,chapter,page):
    found=set()
    marks=list(SOLUTION.finditer(text))
    for i,m in enumerate(marks):
        end=marks[i+1].start() if i+1<len(marks) else len(text)
        n=int(m.group(1)); a=option_index(m.group(2)); why=clean(text[m.end():end])
        # A pure key pair line is not a worked solution.
        why=why if len(why)>15 and not KEY_PAIR.fullmatch(why) else ""
        db.execute("INSERT INTO keys_found VALUES(?,?,?,?,?)",(scope(chapter),n,a,why,page));found.add((n,a))
    for n,a in KEY_PAIR.findall(text):
        pair=(int(n),option_index(a))
        if pair not in found:
            db.execute("INSERT INTO keys_found VALUES(?,?,?,?,?)",(scope(chapter),*pair,"",page));found.add(pair)


def parse_pages(db,mode="auto",bookmarks=(),extra_keys=""):
    # Cheap deterministic phase. All raw OCR pages stay intact across restarts.
    for table in ("questions","keys_found","notes","issues"):
        db.execute("DELETE FROM "+table)
    current=""; pending=None; index=[]; last_number={}
    def flush():
        nonlocal pending
        if pending is None: return
        num,body,chapter,first,last=pending
        q=parse_block(num,body)
        if q:
            sc=scope(chapter)
            prev=last_number.get(sc)
            if prev is not None and num>prev+1:
                issue(db,first,"number_gap",f"Question numbers {prev+1}–{num-1} were not parsed; review source.")
            last_number[sc]=num
            save_question(db,q,chapter,first,last)
        else:
            issue(db,first,"unparsed_question",f"Question marker {num}; also inspect page {last}.")
        pending=None
    for row in db.execute("SELECT * FROM pages ORDER BY page"):
        p=row["page"]; data=json.loads(row["payload"]); text=normalize(data["text"])
        category="answers" if data.get("answer_pairs") else classify(text)
        for w in data.get("warnings",[]): issue(db,p,"ocr",w)
        if category in ("unreadable","unknown"):
            issue(db,p,"unclassified",category)
        if category=="index":
            for title,first,last in INDEX_RANGE.findall(text):
                index.append({"title":clean(title),"printed_start":int(first),"printed_end":int(last),"index_pdf_page":p,"mapping":"unverified"})
        detected=chapter_for(data.get("header","")+"\n"+text,current,p,bookmarks)
        if detected!=current:
            from difflib import SequenceMatcher
            old_num=re.match(r"Chapter (\d+)",current)
            new_num=re.match(r"Chapter (\d+)",detected)
            if old_num and new_num and old_num[1]==new_num[1] and (
                ":" not in detected or SequenceMatcher(None,scope(current),scope(detected)).ratio()>=.72):
                detected=current
            if detected!=current:
                flush()
                current=detected
        db.execute("UPDATE pages SET category=?,chapter=? WHERE page=?",(category,current,p))
        if category in ("answers","index","unreadable"):
            flush()
            if category=="answers":
                if data.get("answer_pairs"):
                    for n,a in data["answer_pairs"]:
                        db.execute("INSERT INTO keys_found VALUES(?,?,?,?,?)",(scope(current),n,a,"",p))
                else: extract_keys(db,text,current,p)
            continue
        head=KEY_HEAD.search(text)
        if head:
            extract_keys(db,text[head.end():],current,p); text=text[:head.start()]
        # Numbered notes do not become question candidates unless option
        # markers are present. Continue incomplete questions across pages.
        candidate=category in ("questions","mixed","question_candidate") or (mode=="mcq" and bool(Q_START.search(text)))
        if not candidate:
            if pending and OPT.search(text):
                previous=parse_block(pending[0],pending[1])
                merged=parse_block(pending[0],pending[1]+"\n"+text)
                if merged and (not previous or len(merged["options"])>len(previous["options"])):
                    pending=(pending[0],pending[1]+"\n"+text,pending[2],pending[3],p)
            flush()
            continue
        marks=list(Q_START.finditer(text))
        if not marks:
            if pending: pending=(pending[0],pending[1]+"\n"+text,pending[2],pending[3],p)
            else: issue(db,p,"unparsed_page","Option markers but no numbered question.")
            continue
        prefix=text[:marks[0].start()]
        if pending:
            # Prefix may contain only the rest of an incomplete question.
            if clean(prefix):
                previous=parse_block(pending[0],pending[1])
                merged=parse_block(pending[0],pending[1]+"\n"+prefix)
                if not previous or (merged and len(merged["options"])>len(previous["options"])):
                    pending=(pending[0],pending[1]+"\n"+prefix,pending[2],pending[3],p)
            flush()
        for i,m in enumerate(marks):
            body=text[m.end():marks[i+1].start() if i+1<len(marks) else len(text)]
            pending=(int(m.group(1)),body,current,p,p)
            if i+1<len(marks): flush()
        if head: flush()
    flush()
    if extra_keys: extract_keys(db,extra_keys,"",0)
    set_meta(db,"index",index)
    # Match only a unique question number in the appropriate chapter; never
    # silently apply a repeated number or conflicting letter.
    for row in db.execute("SELECT * FROM questions"):
        q=json.loads(row["payload"])
        if row["number"] is None: continue
        count=db.execute("SELECT count(*) FROM questions WHERE chapter=? AND number=?",(row["chapter"],row["number"])).fetchone()[0]
        same=db.execute("SELECT * FROM keys_found WHERE chapter=? AND number=?",(row["chapter"],row["number"])).fetchall()
        global_count=db.execute("SELECT count(*) FROM questions WHERE number=?",(row["number"],)).fetchone()[0]
        keys=same if count==1 else []
        if not same and global_count==1:
            keys=db.execute("SELECT * FROM keys_found WHERE number=? AND (chapter='' OR ?='')",(row["number"],row["chapter"])).fetchall()
        answers={k["answer"] for k in keys}
        if len(answers)>1 or (answers and q["answer"] is not None and q["answer"] not in answers):
            issue(db,row["first_page"],"answer_conflict",f"Question {row['number']}: conflicting book answer.")
            db.execute("UPDATE questions SET state='review' WHERE id=?",(row["id"],));continue
        if len(answers)==1:
            a=next(iter(answers))
            if a>=len(q["options"]):
                issue(db,row["first_page"],"invalid_key",f"Question {row['number']}: answer outside option range.")
                db.execute("UPDATE questions SET state='review' WHERE id=?",(row["id"],));continue
            q["answer"]=a;q["answer_source"]="book"
            q["answer_page"]=keys[0]["page"]
            if not q["explanation"]:
                q["explanation"]=max((k["explanation"] for k in keys),key=len,default="")
            db.execute("UPDATE questions SET payload=?,state='ready' WHERE id=?",(json.dumps(q,ensure_ascii=False),row["id"]))
    db.commit()
