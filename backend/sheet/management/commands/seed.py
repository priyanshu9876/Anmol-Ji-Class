import json
import re
from itertools import chain
from pathlib import Path

from django.core.management.base import BaseCommand

from sheet.models import CodingTask, Mcq, Problem, search_url

LEVEL = {"B": "Basic", "C": "Core", "P": "Pro", "T": "Theory"}
HERE = Path(__file__).resolve().parents[2]


def parse(text):
    module = section = None
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("## "):
            section = line[3:]
        elif line.startswith("# "):
            module = line[2:]
        else:
            for item in filter(None, (i.strip() for i in line.split(";"))):
                title, code = item.rsplit("|", 1)
                m = re.search(r"\{(\d+)\.\.(\d+)\}", title)
                titles = [re.sub(r"\{.*?\}", str(n), title) for n in range(int(m[1]), int(m[2]) + 1)] if m else [title]
                for t in titles:
                    yield module, section, t.strip(), LEVEL[code.strip()]


class Command(BaseCommand):
    help = "Load / refresh the DSA sheet, NQT syllabus, aptitude MCQs and coding tasks. Safe to re-run."

    def handle(self, *args, **opts):
        rows = chain(*(parse((HERE / f).read_text(encoding="utf-8")) for f in ("sheet_data.txt", "nqt_data.txt")))
        count = 0
        for i, (module, section, title, level) in enumerate(rows):
            Problem.objects.update_or_create(
                module=module, section=section, title=title,
                defaults={"level": level, "url": search_url(title), "order": i, "custom": False},
            )
            count += 1

        catalog = json.loads((HERE / "catalog.json").read_text(encoding="utf-8"))
        existing = set(Problem.objects.filter(module__startswith="LeetCode · ").values_list("url", flat=True))
        additions = []
        for number, title, slug, level, premium in catalog:
            url = f"https://leetcode.com/problems/{slug}/"
            if url in existing:
                continue
            start = (number - 1) // 200 * 200 + 1
            additions.append(Problem(module=f"LeetCode · {start}–{start+199}",
                section="Premium" if premium else "Free", title=f"{number}. {title}",
                level=["Basic","Core","Pro"][level-1], url=url, order=10000+number))
        Problem.objects.bulk_create(additions, batch_size=100)
        self.stdout.write(f"{len(catalog)} LeetCode links")
        mcqs = 0
        for line in (HERE / "mcq_data.txt").read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            area, topic, question, options, letter, why = [x.strip() for x in line.split(" | ")]
            Mcq.objects.update_or_create(question=question, owner=None, defaults={
                "area": area, "topic": topic, "options": [o.strip() for o in options.split(" ; ")],
                "answer": "ABCD".index(letter), "explanation": why, "ai": False})
            mcqs += 1

        tasks = json.loads((HERE / "coding_data.json").read_text(encoding="utf-8"))
        for t in tasks:
            CodingTask.objects.update_or_create(title=t["title"], defaults={k: t[k] for k in ("statement", "sample_input", "sample_output", "tests")})

        self.stdout.write(self.style.SUCCESS(f"Ready: {count} sheet/syllabus items, {mcqs} aptitude MCQs, {len(tasks)} coding tasks."))
