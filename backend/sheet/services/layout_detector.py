import cv2
import numpy as np

from pathlib import Path


def detect_columns(image):

    if image.ndim == 3:
        gray = cv2.cvtColor(
            image, cv2.COLOR_BGR2GRAY
        )
    else:
        gray = image.copy()

    height, width = gray.shape

    _, binary = cv2.threshold(
        gray, 0, 255,
        cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU
    )

    # Ignore header and footer during detection
    region = binary[
        int(height * 0.10):
        int(height * 0.90), :
    ]

    # Measure text density vertically
    projection = np.mean(region > 0, axis=0)

    kernel_size = max(3, int(width * 0.005))

    smoothed = np.convolve(
        projection,
        np.ones(kernel_size) / kernel_size,
        mode="same"
    )

    threshold = max(
        0.002,
        np.percentile(smoothed, 75) * 0.12
    )

    gaps = []
    start = None

    for x in range(
        int(width * 0.15),
        int(width * 0.85)
    ):

        if smoothed[x] < threshold:

            if start is None:
                start = x

        elif start is not None:

            if x - start >= width * 0.008:
                gaps.append((start, x))

            start = None

    if start is not None:
        end = int(width * 0.85)

        if end - start >= width * 0.008:
            gaps.append((start, end))

    gaps.sort(
        key=lambda gap: gap[1] - gap[0],
        reverse=True
    )

    cuts = []

    for left, right in gaps:

        center = (left + right) // 2

        if all(
            abs(center - c) > width * 0.20
            for c in cuts
        ):
            cuts.append(center)

        if len(cuts) == 2:
            break

    boundaries = [0] + sorted(cuts) + [width]

    columns = []

    for i in range(len(boundaries) - 1):

        left = boundaries[i]
        right = boundaries[i + 1]

        columns.append({
            "column": i + 1,
            "x1": left,
            "y1": 0,
            "x2": right,
            "y2": height
        })

    return columns


def extract_columns(image_path, output_dir):

    image_path = Path(image_path)
    output_dir = Path(output_dir)

    output_dir.mkdir(
        parents=True,
        exist_ok=True
    )

    image = cv2.imread(str(image_path))

    if image is None:
        raise ValueError("Unable to read image")

    columns = detect_columns(image)

    results = []

    for col in columns:

        cropped = image[
            col["y1"]:col["y2"],
            col["x1"]:col["x2"]
        ]

        path = output_dir / (
            f"{image_path.stem}_"
            f"column_{col['column']}.png"
        )

        if not cv2.imwrite(str(path), cropped):
            raise IOError("Column image save failed")

        results.append({
            **col,
            "image_path": str(path)
        })

    return {
        "total_columns": len(columns),
        "columns": results
    }
