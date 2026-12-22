from __future__ import annotations

import base64
import binascii
import io
import logging
import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError
from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict, Field

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
STATIC_DIR = BASE_DIR / "static"

MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_PIXELS = 30_000_000
MAX_DATA_URL_LENGTH = 11_200_000
IMAGE_PREFIXES = (
    "data:image/jpeg;base64,",
    "data:image/png;base64,",
    "data:image/webp;base64,",
)

LOGGER = logging.getLogger("aurel_age")
logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="AUREL AGE API",
    description="Local facial attribute analysis powered by UniFace.",
    version="1.2.0",
)

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    image: str = Field(
        min_length=30,
        max_length=MAX_DATA_URL_LENGTH,
        description="A base64-encoded JPG, PNG, or WEBP data URL.",
    )


class StyleAnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    image: str = Field(
        min_length=30,
        max_length=MAX_DATA_URL_LENGTH,
        description="A base64-encoded JPG, PNG, or WEBP data URL.",
    )


@lru_cache(maxsize=1)
def load_models() -> tuple[Any, Any, Any]:
    """Initialize and cache the UniFace detection and attribute models."""
    from uniface.attribute import AgeGender, Emotion
    from uniface.constants import EmotionWeights
    from uniface.detection import RetinaFace

    detector = RetinaFace()
    age_gender_model = AgeGender()
    emotion_model = Emotion(model_name=EmotionWeights.AFFECNET7)

    LOGGER.info("UniFace models initialized successfully.")
    return detector, age_gender_model, emotion_model


def decode_image(data_url: str) -> np.ndarray:
    """Decode a supported image data URL into an OpenCV BGR array."""
    prefix = next(
        (candidate for candidate in IMAGE_PREFIXES if data_url.startswith(candidate)),
        None,
    )
    if prefix is None:
        raise HTTPException(
            status_code=415,
            detail="Unsupported image format. Use JPG, PNG, or WEBP.",
        )

    encoded_data = data_url[len(prefix):]

    try:
        image_bytes = base64.b64decode(encoded_data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image data is invalid.",
        ) from exc

    if not image_bytes:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")

    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image size must be 8 MB or less.",
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as source_image:
            if source_image.width * source_image.height > MAX_IMAGE_PIXELS:
                raise HTTPException(
                    status_code=413,
                    detail="Image dimensions are too large. Use a smaller image.",
                )

            normalized_image = ImageOps.exif_transpose(source_image).convert("RGB")
            normalized_image.thumbnail((1600, 1600))
            rgb_array = np.asarray(normalized_image)

    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail="The uploaded image could not be decoded.",
        ) from exc

    return cv2.cvtColor(rgb_array, cv2.COLOR_RGB2BGR)


def calculate_face_area(face: Any) -> float:
    """Return the area of a detected face bounding box."""
    try:
        x1, y1, x2, y2 = (float(value) for value in face.bbox[:4])
    except (AttributeError, TypeError, ValueError, IndexError):
        return 0.0

    return max(0.0, x2 - x1) * max(0.0, y2 - y1)


def normalize_label(value: Any) -> str:
    """Convert model labels and enum values into readable text."""
    if hasattr(value, "value"):
        value = value.value

    label = str(value).strip()

    if "." in label:
        label = label.rsplit(".", maxsplit=1)[-1]

    return label.replace("_", " ").title()


def normalize_confidence(value: Any) -> float:
    """Normalize a model confidence value to the [0, 1] interval."""
    confidence = float(value)

    if confidence > 1.0:
        confidence /= 100.0

    return max(0.0, min(1.0, confidence))


@app.get("/", include_in_schema=False)
def serve_homepage() -> FileResponse:
    """Serve the website entry point."""
    return FileResponse(BASE_DIR / "index.html")


@app.get("/api/health", tags=["System"])
def health_check() -> dict[str, str]:
    """Report whether the local API process is running."""
    return {
        "status": "ok",
        "engine": "UniFace",
        "processing": "local",
    }


@app.post("/api/analyze", tags=["Analysis"])
def analyze_image(request: AnalysisRequest) -> dict[str, Any]:
    """Detect faces and estimate age, apparent sex, and facial expression."""
    image = decode_image(request.image)

    try:
        detector, age_gender_model, emotion_model = load_models()
        detected_faces = detector.detect(image)
    except Exception as exc:
        LOGGER.exception("UniFace initialization or face detection failed.")
        raise HTTPException(
            status_code=503,
            detail=(
                "The analysis models could not be initialized. On the first run, "
                "check your internet connection so model weights can be downloaded. "
                "See the server terminal for technical details."
            ),
        ) from exc

    if not detected_faces:
        raise HTTPException(
            status_code=422,
            detail=(
                "No face was detected. Please upload a clear photo showing "
                "one person only, facing the camera with good lighting."
            ),
        )

    if len(detected_faces) > 1:
        raise HTTPException(
            status_code=422,
            detail=(
                "More than one face was detected. AUREL AGE accepts photos "
                "of one person only. Please upload an image containing "
                "just one person."
            ),
        )

    selected_face = detected_faces[0]

    try:
        age_result = age_gender_model.predict(image, selected_face)
        emotion_result = emotion_model.predict(image, selected_face)

        estimated_age = int(round(float(age_result.age)))
        apparent_sex = normalize_label(age_result.sex)
        facial_expression = normalize_label(emotion_result.emotion)
        expression_confidence = normalize_confidence(emotion_result.confidence)

    except Exception as exc:
        LOGGER.exception("UniFace attribute prediction failed.")
        raise HTTPException(
            status_code=500,
            detail=(
                "The face was detected, but attribute prediction failed. "
                "See the server terminal for technical details."
            ),
        ) from exc

    try:
        from eye_color import detect_eye_color
        eye_result = detect_eye_color(image)
    except Exception:
        LOGGER.exception("Eye-color estimation failed.")
        eye_result = {"eye_color": "Unavailable", "eye_color_indicator": None}

    return {
        "age": estimated_age,
        "eye_color": eye_result["eye_color"],
        "eye_color_indicator": eye_result["eye_color_indicator"],
        "apparent_sex": apparent_sex,
        "emotion": facial_expression,
        "emotion_confidence": round(expression_confidence, 4),
        "engine": "UniFace",
        "processing": "local",
    }

STYLE_MODEL = os.getenv("GEMINI_STYLE_MODEL", "gemini-3.5-flash-lite")
STYLE_CATEGORIES = {
    "color_coordination": "Color coordination",
    "outfit_combination": "Outfit combination",
    "style_consistency": "Style consistency",
    "accessories": "Accessories",
    "outfit_presentation": "Outfit presentation",
}
ALLOWED_STYLE_TYPES = {
    "Casual", "Formal", "Streetwear", "Sporty", "Classic",
    "Minimalist", "Smart Casual", "Vintage", "Mixed",
}


def decode_style_image(data_url: str) -> Image.Image:
    """Decode and normalize a style-analysis image for Gemini."""
    image_array = decode_image(data_url)
    rgb_array = cv2.cvtColor(image_array, cv2.COLOR_BGR2RGB)
    return Image.fromarray(rgb_array)


def get_gemini_client() -> Any:
    """Create a Gemini client from the server-side environment only."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="Style analysis is not configured. Add GEMINI_API_KEY to the server-side .env file.",
        )
    try:
        from google import genai
        return genai.Client(api_key=api_key)
    except Exception as exc:
        LOGGER.exception("Gemini client initialization failed.")
        raise HTTPException(status_code=503, detail="The style-analysis service could not be initialized.") from exc


def validate_style_result(raw_text: str) -> dict[str, Any]:
    """Parse and validate Gemini's structured style-analysis response."""
    try:
        result = json.loads(raw_text)
    except (TypeError, json.JSONDecodeError) as exc:
        raise ValueError("The style model returned invalid JSON.") from exc

    if not isinstance(result, dict):
        raise ValueError("The style model response must be a JSON object.")

    style_type = str(result.get("style_type", "")).strip()
    if style_type not in ALLOWED_STYLE_TYPES:
        style_type = "Mixed"

    scores: dict[str, int | None] = {}
    for key in STYLE_CATEGORIES:
        value = result.get(key)
        if key == "accessories" and (value is None or result.get("accessories_applicable") is False):
            scores[key] = None
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 100:
            if key == "accessories":
                scores[key] = None
                continue
            raise ValueError(f"Invalid score returned for {key}.")
        scores[key] = int(round(value))

    applicable_scores = [score for score in scores.values() if score is not None]
    if not applicable_scores:
        raise ValueError("The style model did not return enough applicable criteria.")

    def clean_list(value: Any) -> list[str]:
        if not isinstance(value, list):
            return []
        return [str(item).strip()[:300] for item in value[:5] if str(item).strip()]

    strengths = clean_list(result.get("strengths"))
    improvements = clean_list(result.get("improvements"))
    description = str(result.get("description", "")).strip()[:1600]

    return {
        "style_type": style_type,
        "scores": scores,
        "accessories_applicable": scores["accessories"] is not None,
        "overall_score": int(round(sum(applicable_scores) / len(applicable_scores))),
        "scored_criteria": len(applicable_scores),
        "strengths": strengths,
        "improvements": improvements,
        "description": description,
        "engine": "Gemini",
        "model": STYLE_MODEL,
        "processing": "cloud_api",
    }


@app.post("/api/style-analyze", tags=["Style Analysis"])
def analyze_style(request: StyleAnalysisRequest) -> dict[str, Any]:
    """Evaluate a visible outfit with Gemini and omit unobservable accessories."""
    image = decode_style_image(request.image)
    prompt = """
You are a professional fashion stylist performing a careful visual assessment.
Analyze only the clothing and outfit details that are clearly visible in the supplied image.
Do not judge body shape, attractiveness, identity, gender, age, or personal worth.
Do not invent garments, colors, accessories, brands, materials, or details that cannot be seen.
If the image is cropped, blurry, or does not show enough of the outfit, explain the limitation
in the description and keep scores conservative based only on available evidence.

Evaluate these criteria from 0 to 100 when there is enough visible evidence:
- color_coordination: how well the visible clothing colors work together.
- outfit_combination: how well the visible clothing pieces work together.
- style_consistency: how coherent the visible fashion direction is.
- accessories: how well visible accessories complement the outfit.
- outfit_presentation: how coordinated and visually polished the visible outfit appears.

IMPORTANT ACCESSORY RULE:
If no accessories are clearly visible, or the image does not provide enough evidence to
assess accessories, set accessories_applicable to false and accessories to null.
Do NOT assign zero or a low score simply because accessories are absent.
Do NOT recommend adding accessories merely because none are visible.
The application will exclude a null accessories score from the overall average.
If one or more accessories are clearly visible, set accessories_applicable to true and
score how well those visible accessories complement the outfit.

Choose exactly one style_type from: Casual, Formal, Streetwear, Sporty, Classic,
Minimalist, Smart Casual, Vintage, Mixed.
Return concise, constructive strengths and improvements.

Return valid JSON only, using this exact schema:
{
  "style_type": "Smart Casual",
  "color_coordination": 85,
  "outfit_combination": 90,
  "style_consistency": 80,
  "accessories_applicable": false,
  "accessories": null,
  "outfit_presentation": 88,
  "strengths": ["Good color coordination"],
  "improvements": ["Consider a more balanced layering choice"],
  "description": "A concise explanation of the visible outfit and its overall style."
}
"""

    try:
        client = get_gemini_client()
        response = client.models.generate_content(
            model=STYLE_MODEL,
            contents=[prompt, image],
            config={"response_mime_type": "application/json", "temperature": 0.2},
        )
        response_text = getattr(response, "text", None)
        if not response_text:
            raise ValueError("The style model returned an empty response.")
        result = validate_style_result(response_text)
        return result
    except HTTPException:
        raise
    except ValueError as exc:
        LOGGER.warning("Gemini style response validation failed: %s", exc)
        raise HTTPException(status_code=502, detail="The style model returned an invalid result. Please try another image.") from exc
    except Exception as exc:
        LOGGER.exception("Gemini style analysis failed.")
        raise HTTPException(
            status_code=502,
            detail="Style analysis could not be completed. Check the Gemini API key, model access, internet connection, and API quota.",
        ) from exc

