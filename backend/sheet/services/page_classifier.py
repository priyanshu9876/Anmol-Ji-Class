import re


QUESTION_PATTERN = re.compile(
    r"(?im)^\s*(?:Q(?:uestion)?\.?\s*)?\d{1,5}\s*[.):]\s*\S"
)

OPTION_PATTERN = re.compile(
    r"(?i)(?<!\w)\(?[a-e][.)]\s*"
)

KEY_PATTERN = re.compile(
    r"(?i)\b\d{1,5}\s*[.):\-]?\s*\(?[a-e]\)?(?=\s|,|$)"
)


def classify_page(text, page_number=1):

    text = text.strip()
    lower = text.lower()

    question_count = len(
        QUESTION_PATTERN.findall(text)
    )

    option_count = len(
        OPTION_PATTERN.findall(text)
    )

    answer_count = len(
        KEY_PATTERN.findall(text)
    )

    has_questions = (
        question_count >= 1
        and option_count >= 3
    )

    has_answer_key = bool(re.search(
        r"answer\s*key|correct\s*answers",
        lower
    ))

    has_solutions = bool(re.search(
        r"(?im)^\s*(solutions?|explanations?)\s*[:\-]?\s*$",
        text
    ))

    has_index = bool(re.search(
        r"(?im)^\s*(index|contents|table of contents)\s*$",
        text
    ))

    if not text:
        category = "blank"

    elif has_questions and (
        has_answer_key or has_solutions
    ):
        category = "mixed"

    elif has_questions:
        category = "questions"

    elif has_answer_key or answer_count >= 8:
        category = "answer_key"

    elif has_solutions:
        category = "solutions"

    elif has_index:
        category = "index"

    elif page_number <= 3 and len(text) < 500:
        category = "possible_cover"

    elif re.search(
        r"all rights reserved|isbn|copyright",
        lower
    ):
        category = "publication"

    elif re.search(
        r"(?im)^\s*(preface|introduction|foreword)\s*$",
        text
    ):
        category = "introduction"

    else:
        category = "unknown"

    return {
        "page": page_number,
        "category": category,
        "question_markers": question_count,
        "option_markers": option_count,
        "answer_markers": answer_count,
        "characters": len(text),
        "requires_review": category in (
            "unknown",
            "possible_cover",
            "blank"
        )
    }
