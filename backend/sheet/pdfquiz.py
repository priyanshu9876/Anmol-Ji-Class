"""Pull multiple-choice questions out of a PDF (text or OCR).

Understands the usual layouts:
    1. Question text?            Q1) Question text?
    A) one  B) two  C) three  D) four     (options inline or one per line)
    Answer: B                    Ans - (c)           Correct option: C
    Explanation: ...             Solution: ...
and an answer key at the end:    1-B 2-C 3-A      or      1. B   2. C
"""
import re
import os
import shutil
import subprocess

OPT_SPLIT = re.compile(r"(?:(?<=\s)|^)\(?([A-Ea-e])[.)]\s+")
Q_START = re.compile(r"^\s*(?:Q(?:uestion)?\.?\s*)?(\d{1,7})\s*[.):\-]\s+(?=\S)", re.I | re.M)
ANS = re.compile(r"(?:correct\s+(?:answer|option)|answer|ans)\s*[:\-=]?\s*\(?([A-Ea-e])\b\)?", re.I)
EXPL = re.compile(r"(?:explanation|solution|sol|reason)\s*[:\-]\s*", re.I)
KEY_HEAD = re.compile(r"^\s*(?:answer\s*key|answers?|solutions?\s*key)\s*:?\s*$", re.I | re.M)
KEY_PAIR = re.compile(r"(\d{1,7})\s*[.):\-]*\s*\(?([A-Ea-e])\)?(?=\s|,|;|$)")


from threading import Lock

_pdf_lock = Lock()


class TextLimit(Exception):
    pass


class ImportIssue(Exception):
    pass


def _ocr(page, clip):
    from .services.pdf_pipeline import _ocr_image, preprocess
    import pymupdf
    from PIL import Image
    scale = min(300/72, 4400/max(clip.width,clip.height,1))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale,scale),clip=clip,colorspace=pymupdf.csRGB,alpha=False)
    image = Image.frombytes("RGB", (pix.width,pix.height), pix.samples)
    return _ocr_image(preprocess(image),3)


def pdf_text(file_obj, start=1, end=None, mode="text", columns=False, password=""):
    import pymupdf
    from io import StringIO
    with _pdf_lock, pymupdf.open(file_obj.temporary_file_path()) as doc:
        if not doc.is_pdf:
            raise ImportIssue("Select a valid PDF.")
        if doc.needs_pass and (not password or not doc.authenticate(password)):
            raise ImportIssue("Locked PDF. Enter the document password and try again.")
        end = doc.page_count if end is None else min(end,doc.page_count)
        if not 1 <= start <= end:
            raise ImportIssue(f"Select pages between 1 and {doc.page_count}.")
        buf = StringIO()
        scans = 0
        for i in range(start-1,end):
            page = doc[i]
            rect = page.rect
            clips = [rect]
            if columns:
                clips = [pymupdf.Rect(0,0,rect.width/2,rect.height),
                         pymupdf.Rect(rect.width/2,0,rect.width,rect.height)]
            parts = [page.get_text(clip=clip,sort=True) for clip in clips]
            if mode=="ocr" or (mode=="auto" and len("".join(parts).strip())<45 and page.get_images()):
                scans += 1
                if scans>20:
                    raise ImportIssue("More than 20 scanned pages. Select a chapter range of up to 20 pages per OCR import.")
                from .services.pdf_pipeline import extract_page
                parts = [extract_page(page,"ocr","double" if columns else "auto")["text"]]
            buf.write("\n".join(parts)+"\n")
            if buf.tell()>8_000_000:
                raise TextLimit()
        return buf.getvalue()


def normalize(text):
    text = text.replace("\r","").replace("\u00a0"," ").replace("（","(").replace("）",")")
    text = re.sub(r"(?im)^\s*(?:Q(?:uestion)?\.?\s*)?(\d{1,6})\s*[.):]\s*(?=[^\s\d])",r"\n\1. ",text)
    text = re.sub(r"(?i)\b(?:ans(?:wer)?|correct option)\.?\s*[:.\-=]?\s*\(?([a-e1-5])\)?(?!\w)",
        lambda m:"Answer: "+("ABCDE"[int(m[1])-1] if m[1].isdigit() else m[1].upper())+" ",text)
    text = re.sub(r"(?<!\S)\(([1-5])\)\s*", lambda m:"("+ "ABCDE"[int(m[1])-1]+") ", text)
    text = re.sub(r"(?<!\S)\(([A-Ea-e])\)(?=\S)",r"(\1) ",text)
    return text


def _clean(s):
    return re.sub(r"\s+", " ", s).strip()


def _answer_key(text):
    """Returns (text_without_key, {number: letter_index})."""
    heads = list(KEY_HEAD.finditer(text))
    if not heads:
        return text, {}
    h = heads[-1]
    tail = text[h.end():]
    pairs = KEY_PAIR.findall(tail)
    # only trust it if it looks like a key (several pairs) and sits in the last part of the file
    if pairs and h.start() > 0:
        return text[:h.start()], {int(n): "abcde".index(l.lower()) for n, l in pairs}
    return text, {}


def parse(text):
    """Returns a list of dicts: question, options, answer (index or None), explanation."""
    text = normalize(text)
    text, key = _answer_key(text)
    marks = list(Q_START.finditer(text))
    out = []
    for i, m in enumerate(marks):
        block = text[m.end(): marks[i + 1].start() if i + 1 < len(marks) else len(text)]
        number = int(m.group(1))

        explanation = ""
        e = EXPL.search(block)
        if e:
            explanation, block = _clean(block[e.end():]), block[:e.start()] + " "

        answer = None
        a = ANS.search(block)
        if a:
            answer = "abcde".index(a.group(1).lower())
            block = block[:a.start()] + " " + block[a.end():]
        elif number in key:
            answer = key[number]

        parts = OPT_SPLIT.split(block)
        # parts = [question, 'A', textA, 'B', textB, ...]
        if len(parts) < 5 or len(parts)>11:
            continue
        question = _clean(parts[0])
        letters, opts = parts[1::2], [_clean(o) for o in parts[2::2]]
        if [l.upper() for l in letters][:len(opts)] != list("ABCDE")[:len(opts)] or len(opts) < 2:
            continue
        if not question or any(not o for o in opts):
            continue
        out.append({"number": number, "question": question[:500], "options": [o[:200] for o in opts],
                    "answer": answer, "explanation": explanation[:800]})
    return out
