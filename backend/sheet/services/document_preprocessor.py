import cv2
import numpy as np
import pymupdf

from pathlib import Path


def preprocess_image(image):

    # Convert image to grayscale
    if image.ndim == 3:
        gray = cv2.cvtColor(
            image, cv2.COLOR_RGB2GRAY
        )
    else:
        gray = image.copy()

    # Remove image noise
    denoised = cv2.fastNlMeansDenoising(
        gray, None, 7, 7, 21
    )

    # Improve local contrast
    clahe = cv2.createCLAHE(
        clipLimit=2.0,
        tileGridSize=(8, 8)
    )

    enhanced = clahe.apply(denoised)

    # Generate optional binary image
    binary = cv2.adaptiveThreshold(
        enhanced,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31,
        11
    )

    return enhanced, binary


def preprocess_document(
    pdf_path,
    output_dir,
    dpi=300,
    start_page=1,
    end_page=None,
    password=""
):

    output_dir = Path(output_dir)

    original_dir = output_dir / "original_images"
    processed_dir = output_dir / "processed_images"
    binary_dir = output_dir / "binary_images"

    for folder in (
        original_dir,
        processed_dir,
        binary_dir
    ):
        folder.mkdir(
            parents=True,
            exist_ok=True
        )

    with pymupdf.open(pdf_path) as document:

        if not document.is_pdf:
            raise ValueError("Invalid PDF file")

        if document.needs_pass:
            if not document.authenticate(password):
                raise ValueError("Invalid PDF password")

        total_pages = len(document)

        end_page = (
            total_pages if end_page is None
            else min(end_page, total_pages)
        )

        if not 1 <= start_page <= end_page:
            raise ValueError("Invalid page range")

        for index in range(start_page - 1, end_page):

            page_number = index + 1
            page = document[index]

            # Limit unusually large page dimensions
            scale = min(
                dpi / 72,
                4000 / max(
                    page.rect.width,
                    page.rect.height
                )
            )

            pixmap = page.get_pixmap(
                matrix=pymupdf.Matrix(scale, scale),
                colorspace=pymupdf.csRGB,
                alpha=False
            )

            image = np.frombuffer(
                pixmap.samples,
                dtype=np.uint8
            ).reshape(
                pixmap.height,
                pixmap.width,
                3
            )

            original_path = (
                original_dir /
                f"page_{page_number:06d}.png"
            )

            processed_path = (
                processed_dir /
                f"page_{page_number:06d}.png"
            )

            binary_path = (
                binary_dir /
                f"page_{page_number:06d}.png"
            )

            enhanced, binary = preprocess_image(image)

            pixmap.save(str(original_path))

            if not cv2.imwrite(
                str(processed_path), enhanced
            ):
                raise IOError("Processed image save failed")

            if not cv2.imwrite(
                str(binary_path), binary
            ):
                raise IOError("Binary image save failed")

            del image, pixmap, enhanced, binary

            yield {
                "page": page_number,
                "total_pages": total_pages,
                "original_image": str(original_path),
                "processed_image": str(processed_path),
                "binary_image": str(binary_path),
                "status": "completed"
            }
