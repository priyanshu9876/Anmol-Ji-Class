import time
from django.core.management.base import BaseCommand
from sheet.models import PdfImportJob
from sheet.pdf_jobs import process, update


class Command(BaseCommand):
    help = "Run a single local PDF worker. Keep it running alongside runserver."

    def add_arguments(self, parser):
        parser.add_argument("--once",action="store_true")
        parser.add_argument("--recover",action="store_true",help="Requeue interrupted running jobs ONLY when the old worker has stopped.")

    def handle(self,*args,**opts):
        if opts["recover"]:
            PdfImportJob.objects.filter(status="running").update(status="queued",stage="Resuming interrupted job")
        self.stdout.write("PDF quiz worker ready")
        while True:
            job=PdfImportJob.objects.filter(status="queued").order_by("id").first()
            if not job:
                if opts["once"]: return
                time.sleep(2);continue
            if not PdfImportJob.objects.filter(pk=job.pk,status="queued").update(status="running"):
                continue
            job.refresh_from_db()
            try:
                self.stdout.write(f"Processing PDF job {job.pk}")
                process(job)
                self.stdout.write(f"Job {job.pk}: {job.status}, {job.added} questions")
            except KeyboardInterrupt:
                update(job,status="queued",stage="Paused; restart worker")
                raise
            except Exception as exc:
                update(job,status="failed",error=str(exc)[:1000],stage="Paused at checkpoint; fix error and resume")
                self.stderr.write(f"Job {job.pk}: {exc}")
            if opts["once"]: return
