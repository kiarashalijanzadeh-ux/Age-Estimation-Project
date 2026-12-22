from __future__ import annotations

import logging
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

LOGGER = logging.getLogger("aurel_age.eye_color")

BASE_DIR = Path(__file__).resolve().parent
MODEL_DIR = BASE_DIR / "models"
MODEL_PATH = MODEL_DIR / "face_landmarker.task"
MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "face_landmarker/face_landmarker/float16/latest/face_landmarker.task"
)
MODEL_MIN_BYTES = 1_000_000


def ensure_face_landmarker_model() -> Path:
    """Download the official Face Landmarker task model if it is not present."""
    if MODEL_PATH.is_file() and MODEL_PATH.stat().st_size >= MODEL_MIN_BYTES:
        return MODEL_PATH

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    temporary_path = MODEL_PATH.with_suffix(".task.download")
    request = urllib.request.Request(
        MODEL_URL,
        headers={"User-Agent": "Age-Estimation-Project/1.0"},
    )

    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            content_length = response.headers.get("Content-Length")
            if content_length and int(content_length) < MODEL_MIN_BYTES:
                raise RuntimeError("The Face Landmarker model download was incomplete.")
            with temporary_path.open("wb") as output:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    output.write(chunk)

        if temporary_path.stat().st_size < MODEL_MIN_BYTES:
            raise RuntimeError("The Face Landmarker model download was incomplete.")

        temporary_path.replace(MODEL_PATH)
        LOGGER.info("MediaPipe Face Landmarker model is ready.")
        return MODEL_PATH

    except Exception:
        try:
            temporary_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def correct_lighting(
    image: np.ndarray,
    marks: list[Any],
    width: int,
    height: int,
) -> np.ndarray:
    """Estimate illumination from sclera regions and apply a mild channel correction."""
    eye_regions = (
        (33, 133, 159, 145),
        (362, 263, 386, 374),
    )
    samples: list[np.ndarray] = []

    for a, b, top, bottom in eye_regions:
        p1, p2 = marks[a], marks[b]
        pt, pb = marks[top], marks[bottom]

        x1 = max(0, int(min(p1.x, p2.x) * width))
        x2 = min(width, int(max(p1.x, p2.x) * width))
        y1 = max(0, int(min(pt.y, pb.y) * height))
        y2 = min(height, int(max(pt.y, pb.y) * height))

        if x2 <= x1 or y2 <= y1:
            continue

        crop = image[y1:y2, x1:x2]
        hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
        valid = (
            (hsv[:, :, 2] > 115)
            & (hsv[:, :, 1] < 85)
            & (hsv[:, :, 2] < 250)
        )

        if np.count_nonzero(valid) > 10:
            samples.append(crop[valid])

    if not samples:
        return image.copy()

    whites = np.concatenate(samples, axis=0)
    means = np.median(whites.astype(np.float32), axis=0)
    target = float(np.mean(means))
    gains = np.clip(target / np.maximum(means, 1.0), 0.85, 1.15)

    corrected = np.clip(image.astype(np.float32) * gains, 0, 255)
    return corrected.astype(np.uint8)


def classify_iris(pixels: np.ndarray) -> tuple[str, dict[str, float]]:
    """Classify iris pixels using HSV and BGR color heuristics."""
    if pixels is None or len(pixels) < 35:
        return "Unknown", {}

    pixels = np.asarray(pixels, dtype=np.uint8).reshape(-1, 3)
    hsv = cv2.cvtColor(pixels.reshape(1, -1, 3), cv2.COLOR_BGR2HSV).reshape(-1, 3)

    b = pixels[:, 0].astype(np.float32)
    g = pixels[:, 1].astype(np.float32)
    r = pixels[:, 2].astype(np.float32)
    h, s, v = hsv[:, 0], hsv[:, 1], hsv[:, 2]

    valid = (v >= 45) & (v <= 235) & ~((s < 18) & (v > 175))
    if np.count_nonzero(valid) < 25:
        return "Unknown", {}

    b, g, r, h, s = b[valid], g[valid], r[valid], h[valid], s[valid]
    blue_difference = b - r

    blue = (
        (blue_difference > 9) & (b >= g - 8) & (h >= 85) & (h <= 135)
    )
    blue_gray = (
        (blue_difference > 4) & (b >= g - 12) & (h >= 80) & (h <= 140)
    )
    green = (
        (g > r + 5) & (g > b + 3) & (h >= 35) & (h <= 90)
    )
    brown = (
        (r > g + 12) & (g >= b) & (h <= 25) & (s > 55)
    )
    hazel = (
        (r > b + 8) & (g > b + 4) & (h >= 15) & (h <= 40) & (s > 35)
    )
    gray = (
        (s < 65) & (np.abs(b - r) < 14) & (np.abs(g - r) < 14)
    )

    scores = {
        "Blue": float(np.mean(blue)),
        "Grayish Blue": float(np.mean(blue_gray)),
        "Green": float(np.mean(green)),
        "Brown": float(np.mean(brown)),
        "Hazel": float(np.mean(hazel)),
        "Gray": float(np.mean(gray)),
    }

    if scores["Blue"] >= 0.40:
        label = "Blue"
    elif scores["Grayish Blue"] >= 0.35:
        label = "Grayish Blue"
    else:
        candidates = {
            "Green": scores["Green"],
            "Brown": scores["Brown"],
            "Hazel": scores["Hazel"],
            "Gray": scores["Gray"],
        }
        label = max(candidates, key=candidates.get)
        if candidates[label] < 0.30:
            label = "Uncertain"

    return label, {key: round(value * 100, 1) for key, value in scores.items()}


def _iris_pixels(
    image: np.ndarray,
    marks: list[Any],
    indices: tuple[int, int, int, int],
) -> np.ndarray:
    """Extract a narrow iris ring while avoiding the pupil and outer iris edge."""
    height, width = image.shape[:2]
    points = np.array(
        [[marks[index].x * width, marks[index].y * height] for index in indices],
        dtype=np.float32,
    )
    center = np.mean(points, axis=0)
    radius = float(np.mean(np.linalg.norm(points - center, axis=1)))

    if radius < 3:
        return np.empty((0, 3), dtype=np.uint8)

    cx, cy = np.rint(center).astype(int)
    extent = int(np.ceil(radius)) + 2
    x0, x1 = max(0, cx - extent), min(width, cx + extent + 1)
    y0, y1 = max(0, cy - extent), min(height, cy + extent + 1)

    if x1 <= x0 or y1 <= y0:
        return np.empty((0, 3), dtype=np.uint8)

    yy, xx = np.mgrid[y0:y1, x0:x1]
    distance = np.sqrt((xx - center[0]) ** 2 + (yy - center[1]) ** 2)
    ring = (distance >= radius * 0.43) & (distance <= radius * 0.78)
    ring &= yy >= center[1] - radius * 0.10
    return image[y0:y1, x0:x1][ring]


def detect_eye_color(image: np.ndarray) -> dict[str, Any]:
    """Estimate eye color from an OpenCV BGR image using MediaPipe Face Landmarker."""
    unavailable = {"eye_color": "Unavailable", "eye_color_indicator": None}

    if image is None or not isinstance(image, np.ndarray) or image.ndim != 3:
        return {"eye_color": "Uncertain", "eye_color_indicator": None}

    try:
        model_path = ensure_face_landmarker_model()
        height, width = image.shape[:2]
        rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        rgb = np.ascontiguousarray(rgb)

        base_options = python.BaseOptions(model_asset_path=str(model_path))
        options = vision.FaceLandmarkerOptions(
            base_options=base_options,
            running_mode=vision.RunningMode.IMAGE,
            num_faces=1,
            output_face_blendshapes=False,
            output_facial_transformation_matrixes=False,
        )

        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

        with vision.FaceLandmarker.create_from_options(options) as landmarker:
            result = landmarker.detect(mp_image)

        if not result.face_landmarks:
            return {"eye_color": "Uncertain", "eye_color_indicator": None}

        marks = result.face_landmarks[0]
        if len(marks) < 478:
            LOGGER.warning(
                "Face Landmarker returned %s landmarks; iris landmarks are unavailable.",
                len(marks),
            )
            return {"eye_color": "Uncertain", "eye_color_indicator": None}

        corrected = correct_lighting(image, marks, width, height)
        iris_groups = ((469, 470, 471, 472), (474, 475, 476, 477))

        labels: list[str] = []
        all_scores: list[dict[str, float]] = []

        for indices in iris_groups:
            pixels = _iris_pixels(corrected, marks, indices)
            label, scores = classify_iris(pixels)
            if label not in ("Unknown", "Uncertain"):
                labels.append(label)
            if scores:
                all_scores.append(scores)

        if not all_scores:
            return {"eye_color": "Uncertain", "eye_color_indicator": None}

        average_scores = {
            color: sum(scores[color] for scores in all_scores) / len(all_scores)
            for color in all_scores[0]
        }
        indicator = round(
            average_scores[max(average_scores, key=average_scores.get)], 1
        )
        final_color = max(set(labels), key=labels.count) if labels else "Uncertain"

        return {
            "eye_color": final_color,
            "eye_color_indicator": indicator,
        }

    except (ImportError, ModuleNotFoundError):
        LOGGER.exception("MediaPipe Tasks is not installed correctly.")
        return unavailable
    except Exception:
        LOGGER.exception("MediaPipe Face Landmarker eye-color analysis failed.")
        return unavailable
