from unittest.mock import patch

import pymupdf
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase

from .views import User, Mcq, COACH, CodingTask, token_for


class PracticeTests(TestCase):
    def setUp(self):
        user = User.objects.create_user("learner")
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + token_for(user)

    def upload(self, data):
        return self.client.post("/api/mcq/pdf/", {
            "area": "General", "file": SimpleUploadedFile("practice.pdf", data), "ai_solve": "0",
        })

    def test_book_and_invalid_replacement(self):
        with pymupdf.open() as doc:
            for i in range(1, 2001):
                doc.new_page().insert_text((40, 50), f"{i}. Is {i} positive? A) Yes B) No Answer: A")
            self.assertEqual(self.upload(doc.tobytes()).json()["added"], 2000)
        self.assertEqual(self.upload(b"invalid").status_code, 400)
        self.assertEqual(Mcq.objects.count(), 2000)

    @patch("sheet.ai.ask", return_value="Example response")
    def test_coach(self, ask):
        task = CodingTask.objects.create(title="Example", tests=[["1","hidden-output"]])
        for mode in COACH:
            res = self.client.post(f"/api/coding/{task.id}/coach/", {"mode": mode, "hinglish": True}, content_type="application/json")
            self.assertEqual(res.json()["reply"], "Example response")
            self.assertNotIn("hidden-output", ask.call_args.args[0])
            self.assertIn("Hinglish", ask.call_args.args[0])


class ExamTests(TestCase):
    def setUp(self):
        user = User.objects.create_user("exam")
        self.client.defaults["HTTP_AUTHORIZATION"] = "Bearer " + token_for(user)

    def post(self, data):
        return self.client.post("/api/study/", data, content_type="application/json").json()

    def test_builtins(self):
        from .exams import PACKS
        for name in PACKS:
            pack = self.post({"name": name})
            self.assertTrue(pack["source"].startswith("https://"))
            pdf = self.client.post("/api/study/pdf/", pack, content_type="application/json")
            with pymupdf.open(stream=pdf.content, filetype="pdf") as doc:
                self.assertGreater(len(doc), 0)
                self.assertIn("EXAM DESK", doc[0].get_text())

    @patch("sheet.exams.free_books", return_value=[["Book", "https://books.google.com/"]])
    @patch("sheet.exams.discover", return_value=([["Official", "https://example.org/"]], ["Ratios"]))
    @patch("sheet.ai.ask", return_value='{"notes":[["Math","Divide the amounts."]]}')
    def test_search(self, ask, discover, books):
        pack = self.post({"name":"Mock aptitude test"})
        self.assertIn("Ratios", ask.call_args.args[0])
        self.assertEqual(pack["books"][0][0],"Book")
        self.assertEqual(pack["notes"][0][0],"Math")


class ClassroomTests(TestCase):
    def setUp(self):
        self.client.defaults["HTTP_AUTHORIZATION"]="Bearer "+token_for(User.objects.create_user("viewer"))

    def test_syllabus(self):
        from .management.commands.seed import parse,HERE
        rows=(HERE/"mcq_data.txt").read_text(encoding="utf8").splitlines()
        topics={line.split(" | ")[1] for line in rows if line.strip()}
        noncoding=[t for m,s,t,l in parse((HERE/"nqt_data.txt").read_text(encoding="utf8")) if "Coding Skills" not in m]
        self.assertTrue(set(noncoding)<=topics)
        for line in rows:
            if not line.strip():
                continue
            _,_,q,answers,key,_=line.split(" | ")
            self.assertIn(key,"ABCD")
            self.assertEqual(len(answers.split(" ; ")),4,q)

    def test_numbered_and_key(self):
        from .pdfquiz import parse
        rows=parse("Q.1. Find the sum of 3 and 4. (1) 2 (2) 7 (3) 6 (4) 10\nAnswer Key\n1-B")
        self.assertEqual(rows[0]["answer"],1)
        self.assertEqual(rows[0]["options"][1],"7")

    def test_password_and_columns(self):
        with pymupdf.open() as doc:
            doc.new_page()
            pg=doc.new_page()
            for x,n in [(20,1),(315,2)]:
                pg.insert_text((x,70),f"{n}. Pick an even number.\n(a) 7 (b) 6 (c) 1 (d) 9\nAns. (b)")
            payload=doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256,owner_pw="creator",user_pw="open")
        def upload(pw):
            return self.client.post("/api/mcq/pdf/",{"file":SimpleUploadedFile("chapter.pdf",payload),"area":"Maths",
                "columns":"1","start":"2","end":"2","password":pw})
        self.assertEqual(upload("").status_code,400)
        self.assertEqual(upload("open").json()["added"],2)

    def test_ocr(self):
        import shutil
        if not shutil.which("tesseract"):
            self.skipTest("Tesseract not installed")
        with pymupdf.open() as src, pymupdf.open() as scan:
            pg=src.new_page()
            pg.insert_text((55,80),"1. What is the sum of 7 and 3?\n(A) 12    (B) 10    (C) 14    (D) 21\nAnswer: B",fontsize=18)
            scan.new_page().insert_image(pg.rect,stream=pg.get_pixmap(dpi=200).tobytes("png"))
            res=self.client.post("/api/mcq/pdf/",{"area":"Maths","file":SimpleUploadedFile("scan.pdf",scan.tobytes()),"mode":"auto"})
            self.assertEqual(res.status_code,200,res.content)
            self.assertEqual(Mcq.objects.get().answer,1)

    @patch("sheet.ai.ask",return_value='{"lesson":"Solve the equation","book":"Algebra","video":"linear equations"}')
    def test_lesson(self,ask):
        r=self.client.post("/api/study/tutor/",{"name":"SSC CGL","topic":"Algebra"},content_type="application/json")
        self.assertEqual(r.json()["book"],"Algebra")

    def test_languages(self):
        from . import runner
        samples={"Python":("print(42)","if True"),"C":('#include <stdio.h>\nint main(){printf("42");}',"int main(){return unknown;}"),
            "C++":('#include <iostream>\nint main(){std::cout<<42;}',"int main(){return unknown;}"),
            "Java":("public class Main { public static void main(String[] args){System.out.println(42);} }","public class Main {int x=;}"),
            "JavaScript":("console.log(42)","let x=;")}
        for lang in runner.available():
            valid,invalid=samples[lang]
            with self.subTest(lang=lang):
                self.assertEqual(runner.diagnose(lang,valid),[])
                self.assertEqual(runner.diagnose(lang,invalid)[0]["line"],1)
                self.assertEqual(runner.run(lang,valid,"")["stdout"].strip(),"42")
