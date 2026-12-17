"""New plugin regression tests. All passages/questions are synthetic."""
import json
import tempfile
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
import pymupdf

from .models import Mcq, PdfImportJob
from .views import token_for
from . import pdf_jobs
from .services import pdf_pipeline as pp


class PdfJobTests(TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.settings=override_settings(BASE_DIR=Path(self.temp.name))
        self.settings.enable()
        self.addCleanup(self.settings.disable)
        self.user=User.objects.create_user("pdf_student")
        self.client.defaults["HTTP_AUTHORIZATION"]="Bearer "+token_for(self.user)

    def create(self, raw=None, pdf=None, **opts):
        data={"area":"Maths","kind":"mcq","ai_solve":"0",**opts}
        if raw is not None: data["raw"]=raw
        else: data["file"]=SimpleUploadedFile("test.pdf",pdf,content_type="application/pdf")
        res=self.client.post("/api/mcq/pdf/jobs/create/",data)
        self.assertEqual(res.status_code,202,res.content)
        return PdfImportJob.objects.get(pk=res.json()["id"])

    def test_book_keys_and_existing_quiz_preserved(self):
        old=Mcq.objects.create(owner=self.user,area="Maths",topic="old",source="old",question="Existing",options=["a","b"],answer=0)
        j=self.create(raw="1. What is 2+2? (a) 3 (b) 4 (c) 5 (d) 6\n2. What is 3+3? A) 5 B) 6 C) 7 D) 8\nAnswer Key\n1-B 2-B")
        pdf_jobs.process(j);j.refresh_from_db()
        self.assertEqual(j.added,2)
        self.assertTrue(Mcq.objects.filter(pk=old.pk).exists())
        self.assertEqual(set(Mcq.objects.filter(source=j.source).values_list("answer",flat=True)),{1})
        # Publication is idempotent on restart.
        pdf_jobs.process(j);self.assertEqual(Mcq.objects.filter(source=j.source).count(),2)
        self.assertEqual(self.client.get(f"/api/mcq/pdf/jobs/{j.pk}/download/report/").status_code,200)
        self.client.defaults["HTTP_AUTHORIZATION"]="Bearer "+token_for(User.objects.create_user("other"))
        self.assertEqual(self.client.get(f"/api/mcq/pdf/jobs/{j.pk}/").status_code,404)

    def test_over_15_missing_answers(self):
        j=self.create(raw="\n".join(f"{n}. What is {n}+1? A) {n} B) {n+1} C) {n+2} D) {n+3}" for n in range(1,20)),ai_solve="1")
        def fake(prompt,as_json=False):
            data=json.loads(prompt.split("Data:\n",1)[1])
            return json.dumps({"answers":[{"id":q["id"],"answer":1,"explanation":"Add one."} for q in data]})
        with patch("sheet.ai.ask",side_effect=fake) as call:
            pdf_jobs.process(j)
        j.refresh_from_db();self.assertEqual(j.added,19);self.assertGreater(call.call_count,1)
        self.assertEqual(Mcq.objects.filter(source=j.source,ai=True).count(),19)

    def test_notes_generation_and_exports(self):
        raw="The fictional planet Luma has two moons. Their names are Solin and Wisp. The moons orbit Luma once per month."
        j=self.create(raw=raw,kind="auto",ai_solve="1")
        mocked={"notes":["Luma has two moons."],"questions":[{"question":"How many moons orbit Luma?","options":["One","Two","Three","Four"],"answer":1,"explanation":"The source describes two moons.","evidence":"Luma has two moons"}]}
        with patch("sheet.ai.ask",return_value=json.dumps(mocked)):
            pdf_jobs.process(j)
        j.refresh_from_db();self.assertEqual(j.added,1);self.assertEqual(j.report["generated_questions"],1)
        self.assertTrue((pdf_jobs.folder(j)/"study_notes.jsonl").read_text().strip())

    def test_cross_page_and_solution(self):
        with pymupdf.open() as doc:
            doc.new_page().insert_text((30,60),"1. Which number is even?\nA) 3 B) 5")
            doc.new_page().insert_text((30,60),"C) 6 D) 9\n2. Which is odd?\nA) 4 B) 5 C) 6 D) 8")
            doc.new_page().insert_text((30,60),"Solutions\n1. (c) Six is divisible by two.\n2. (b) Five is an odd number.")
            payload=doc.tobytes()
        j=self.create(pdf=payload)
        pdf_jobs.process(j);j.refresh_from_db()
        self.assertEqual(j.added,2)
        self.assertEqual(Mcq.objects.filter(source=j.source,answer=2).count(),1)
        self.assertIn("divisible",Mcq.objects.get(source=j.source,answer=2).explanation)

    def test_ai_failure_keeps_checkpoint(self):
        j=self.create(raw="1. What is 2+2? A) 3 B) 4 C) 5 D) 6",ai_solve="1")
        with patch("sheet.ai.ask",side_effect=Exception("offline")):
            with self.assertRaises(Exception): pdf_jobs.process(j)
        with closing(pp.open_state(pdf_jobs.folder(j))) as db:
            self.assertTrue(pp.meta(db,"extraction_complete"))
            self.assertTrue(pp.meta(db,"parsing_complete"))
        q={"answers":[{"id":1,"answer":1,"explanation":"Two plus two is four."}]}
        with patch("sheet.ai.ask",return_value=json.dumps(q)): pdf_jobs.process(j)
        j.refresh_from_db();self.assertEqual(j.added,1)
