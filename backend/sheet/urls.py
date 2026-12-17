from . import exams
from django.urls import path

from . import views, pdf_jobs

urlpatterns = [
    path("study/", exams.study),
    path("study/tutor/", exams.tutor),
    path("study/pdf/", exams.export),
    path("register/", views.register),
    path("login/", views.login),
    path("sheet/", views.sheet),
    path("suggest/", views.suggest),
    path("problems/add/", views.add_problem),
    path("problems/<int:pid>/", views.detail),
    path("problems/<int:pid>/toggle/", views.toggle),
    path("problems/<int:pid>/question/", views.question),
    path("problems/<int:pid>/notes/", views.notes),
    path("problems/<int:pid>/submit/", views.submit),
    path("languages/", views.languages),
    path("run/", views.run_code),
    path("diagnose/", views.diagnose),
    path("coding/", views.coding),
    path("coding/<int:pid>/coach/", views.coach),
    path("coding/<int:pid>/submit/", views.coding_submit),
    path("mcq/", views.mcqs),
    path("mcq/generate/", views.mcq_generate),
    path("mcq/pdf/", views.mcq_pdf),
    path("mcq/pdf/jobs/", pdf_jobs.list_jobs),
    path("mcq/pdf/jobs/create/", pdf_jobs.create),
    path("mcq/pdf/jobs/<int:pid>/", pdf_jobs.status),
    path("mcq/pdf/jobs/<int:pid>/resume/", pdf_jobs.resume),
    path("mcq/pdf/jobs/<int:pid>/download/<str:kind>/", pdf_jobs.download),
    path("mcq/source/delete/", views.mcq_source_delete),
    path("mcq/<int:pid>/answer/", views.mcq_answer),
]
