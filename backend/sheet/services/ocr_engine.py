import pymupdf
import cv2
import json

from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "tessdata"


def extract_text(image_path):

    if not (DATA / "eng.traineddata").exists():
        raise FileNotFoundError(
            "English OCR language data missing"
        )

    image = cv2.imread(
        str(image_path),
        cv2.IMREAD_GRAYSCALE
    )

    if image is None:
        raise ValueError("Unable to read image")

    height, width = image.shape

    pixmap = pymupdf.Pixmap(
        pymupdf.csGRAY,
        width,
        height,
        image.tobytes(),
        False
    )

    pixmap.set_dpi(300, 300)

    pdf_bytes = pixmap.pdfocr_tobytes(
        language="eng",
        tessdata=str(DATA)
    )

    with pymupdf.open(
        stream=pdf_bytes,
        filetype="pdf"
    ) as document:

        text = document[0].get_text(sort=True)

    return text.strip()


def extract_page_columns(columns, page_number, output_dir):

    output_dir = Path(output_dir)

    output_dir.mkdir(
        parents=True,
        exist_ok=True
    )

    results = []

    for column in sorted(
        columns,
        key=lambda item: item["column"]
    ):

        text = extract_text(column["image_path"])

        results.append({
            "column": column["column"],
            "text": text,
            "characters": len(text)
        })

    combined_text = "\n\n".join(
        item["text"] for item in results
    )

    result = {
        "page": page_number,
        "total_columns": len(results),
        "total_characters": len(combined_text),
        "columns": results,
        "text": combined_text
    }

    json_path = output_dir / (
        f"page_{page_number:06d}.json"
    )

    txt_path = output_dir / (
        f"page_{page_number:06d}.txt"
    )

    json_path.write_text(
        json.dumps(
            result,
            indent=4,
            ensure_ascii=False
        ),
        encoding="utf-8"
    )

    txt_path.write_text(
        combined_text,
        encoding="utf-8"
    )

    return result
