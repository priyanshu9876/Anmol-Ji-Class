from urllib.parse import quote

from django.contrib.auth.models import User
from django.db import models


def search_url(title):
    return "https://www.google.com/search?q=" + quote(title + " practice problem")


class Problem(models.Model):
    module = models.CharField(max_length=100)
    section = models.CharField(max_length=100)
    title = models.CharField(max_length=200)
    level = models.CharField(max_length=10)  # Basic / Core / Pro / Theory
    url = models.URLField(max_length=500)
    order = models.PositiveIntegerField(default=0)
    custom = models.BooleanField(default=False)  # True = added through the AI suggestions
    question = models.JSONField(default=dict, blank=True)  # AI-written practice question, cached for everyone

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.title


class Progress(models.Model):
    """Everything one student has for one problem."""
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    problem = models.ForeignKey(Problem, on_delete=models.CASCADE)
    solved = models.BooleanField(default=False)
    notes = models.TextField(blank=True)
    code = models.TextField(blank=True)
    language = models.CharField(max_length=20, blank=True)
    feedback = models.TextField(blank=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("user", "problem")


AREAS = ("Numerical Ability", "Verbal Ability", "Reasoning Ability")
# Areas a student can pick when uploading a PDF (the three NQT ones plus DSA and general maths)
PDF_AREAS = AREAS + ("DSA / Technical", "Maths", "General")


class Mcq(models.Model):
    area = models.CharField(max_length=60)
    topic = models.CharField(max_length=100)
    question = models.TextField()
    options = models.JSONField(default=list)
    answer = models.PositiveSmallIntegerField()
    explanation = models.TextField(blank=True)
    ai = models.BooleanField(default=False)  # True = written by the local AI, may contain mistakes
    source = models.CharField(max_length=200, blank=True)  # PDF file name when imported from a PDF
    owner = models.ForeignKey(User, null=True, blank=True, on_delete=models.CASCADE)  # null = built-in question

    class Meta:
        ordering = ["id"]


class McqAttempt(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    mcq = models.ForeignKey(Mcq, on_delete=models.CASCADE)
    choice = models.PositiveSmallIntegerField()
    correct = models.BooleanField()

    class Meta:
        unique_together = ("user", "mcq")


class CodingTask(models.Model):
    title = models.CharField(max_length=200)
    statement = models.TextField()
    sample_input = models.TextField()
    sample_output = models.TextField()
    tests = models.JSONField(default=list)  # [[stdin, expected stdout], ...]  (hidden from students)

    class Meta:
        ordering = ["id"]


class CodingProgress(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    task = models.ForeignKey(CodingTask, on_delete=models.CASCADE)
    solved = models.BooleanField(default=False)

    class Meta:
        unique_together = ("user", "task")


class PdfImportJob(models.Model):
    """Persistent, student-owned background PDF import."""
    owner = models.ForeignKey(User, on_delete=models.CASCADE)
    filename = models.CharField(max_length=255)
    source = models.CharField(max_length=200, blank=True)
    area = models.CharField(max_length=60)
    options = models.JSONField(default=dict)
    status = models.CharField(max_length=24, default="queued", db_index=True)
    stage = models.CharField(max_length=100, default="Waiting for PDF worker")
    total_pages = models.PositiveIntegerField(default=0)
    processed_pages = models.PositiveIntegerField(default=0)
    progress = models.PositiveSmallIntegerField(default=0)
    added = models.PositiveIntegerField(default=0)
    skipped = models.PositiveIntegerField(default=0)
    report = models.JSONField(default=dict)
    error = models.TextField(blank=True)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)
