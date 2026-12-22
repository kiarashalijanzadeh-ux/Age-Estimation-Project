"""AUREL AGE launcher with the celebrity look-alike endpoints.

backend.py stays untouched: this module imports its FastAPI app and adds two routes. run.bat starts it with
    python -m uvicorn backend_style:app --host 127.0.0.1 --port 8000
Everything runs locally (UniFace RetinaFace + ArcFace); the photo never leaves this computer.
"""
from __future__ import annotations

import threading
from functools import lru_cache
from typing import Any

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

import celebrity_index as index
from backend import LOGGER, MAX_DATA_URL_LENGTH, app, decode_image, load_models  # noqa: F401  (app is served by uvicorn)


class MatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    image: str = Field(..., min_length=32, max_length=MAX_DATA_URL_LENGTH)


@lru_cache(maxsize=1)
def load_recognizer() -> Any:
    try:
        from uniface import ArcFace
    except ImportError:
        from uniface.recognition import ArcFace
    return ArcFace()


def _models() -> tuple[Any, Any]:
    return load_models()[0], load_recognizer()  # reuse the detector that backend.py already loads


def _warm_up() -> None:
    timer = threading.Timer(3.0, lambda: index.ensure(_models))  # start preparing the index right after the server is up
    timer.daemon = True
    timer.start()


_warm_up()


@app.get("/api/celebrity-match/status", tags=["Celebrity Match"])
def match_status() -> dict[str, Any]:
    """Progress of the one-time celebrity index build (it also starts the build on first call)."""
    return dict(index.ensure(_models))


@app.post("/api/celebrity-match", tags=["Celebrity Match"])
def match_celebrities(request: MatchRequest) -> dict[str, Any]:
    state = index.ensure(_models)
    if not state["ready"]:
        raise HTTPException(status_code=503, detail=state["error"] or "The celebrity index is still being prepared.")

    image = decode_image(request.image)
    try:
        detector, recognizer = _models()
        vector = index.embed_face(image, detector, recognizer)
    except Exception as exc:
        LOGGER.exception("Celebrity look-alike embedding failed.")
        raise HTTPException(status_code=503, detail="The look-alike model could not run. See the server terminal.") from exc

    if vector is None:
        raise HTTPException(status_code=422, detail="No face was detected, so no look-alike could be computed.")
    return {"matches": index.top_matches(vector), "engine": "UniFace ArcFace", "processing": "local"}
